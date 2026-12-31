/**
 * "Hoje", "do dia" e "por hora" seguem o fuso da operação, não o UTC nem o relógio do servidor.
 * Relógio parado em 07/12/2026 às 22:00 de Brasília (= 08/12 01:00 UTC): o dia em UTC já virou.
 *   NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-datas-no-fuso.mjs
 */
import assert from 'node:assert/strict';

if (process.env.NODE_ENV !== 'test' || process.env.ZAPFLOW_TEST_MEMORY !== '1') {
  throw new Error('Execute com NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 para usar o banco isolado em memória.');
}

const RealDate = Date;
const fixed = RealDate.parse('2026-12-08T01:00:00Z');
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [fixed]));
  }
  static now() {
    return fixed;
  }
};

const { db, localDate, inicioDoDiaLocal, limitesDoDiaLocal, horaLocal } = await import('../server/db.mjs');

// --- Funções de base（时区已本地化为 Asia/Shanghai，UTC+8，无夏令时）---
assert.equal(localDate(), '2026-12-08', '上海时区的今天已是 12/08');
assert.equal(inicioDoDiaLocal(), '2026-12-07T16:00:00.000Z', '上海零点 = 前一天 16:00 UTC');
assert.deepEqual(limitesDoDiaLocal('2026-12-08'), ['2026-12-07T16:00:00.000Z', '2026-12-08T16:00:00.000Z']);
assert.equal(horaLocal('2026-12-08T01:00:00Z'), 9, '本地时间：9 点');
assert.equal(horaLocal('2026-12-07T16:00:00Z'), 0, '本地时间：零点');
// 中国无夏令时：全年零点都是前一天 16:00 UTC。
assert.equal(inicioDoDiaLocal('2018-11-04'), '2018-11-03T16:00:00.000Z', '全年零点固定为前一天 16:00 UTC');
assert.equal(inicioDoDiaLocal('2019-02-17'), '2019-02-16T16:00:00.000Z', '无夏令时切换');

// 测试时刻：今天（上海 12/08）深夜、昨天（上海 12/07）晚上、今天清晨（UTC 仍是 12/07）。
const HOJE_NOITE = '2026-12-08T00:30:00.000Z'; // 上海 12/08 08:30
const ONTEM_NOITE = '2026-12-07T02:00:00.000Z'; // 上海 12/07 10:00
const HOJE_MANHA = '2026-12-07T23:00:00.000Z'; // 上海 12/08 07:00：UTC 仍是 12/07

// --- Catálogo: relatório do dia e vendas de hoje ---
const { buildDailyOperationsReport, analyzeCatalogSales } = await import('../server/catalog-v3.mjs');
const pedido = db.prepare(
  "INSERT INTO orders (id, customer_name, item_name, quantity, total_amount, op_stage, created_at) VALUES (?, 'Cliente', ?, 1, ?, 'concluido', ?)"
);
pedido.run('o_hoje', 'Item de hoje', 100, HOJE_NOITE);
pedido.run('o_ontem', 'Item de ontem', 40, ONTEM_NOITE);
pedido.run('o_manha', 'Item da manha', 60, HOJE_MANHA);

const rel = buildDailyOperationsReport();
assert.equal(rel.date, '2026-12-08', '报表面向上海时区的当天');
assert.ok(JSON.stringify(rel).includes('Item de hoje'), '今天的订单进入今天的报表');
assert.ok(!JSON.stringify(rel).includes('Item de ontem'), '昨天的订单不进入今天的报表');
assert.ok(JSON.stringify(rel).includes('Item da manha'), '今天清晨（UTC 仍是昨天）的订单进入今天的报表');
const relOntem = buildDailyOperationsReport('2026-12-07');
assert.ok(JSON.stringify(relOntem).includes('Item de ontem'), '昨天的订单进入昨天的报表');

const vendas = analyzeCatalogSales({ days: 1 });
const nomes = JSON.stringify(vendas);
assert.ok(nomes.includes('Item de hoje') && nomes.includes('Item da manha') && !nomes.includes('Item de ontem'), '今日销售从上海零点开始计算');

// --- Rotas: um app falso guarda os handlers para chamar direto ---
function appFalso() {
  const rotas = new Map();
  const reg = (metodo) => (caminho, ...hs) => rotas.set(`${metodo} ${caminho}`, hs.at(-1));
  const app = new Proxy({}, { get: (_, k) => (['get', 'post', 'put', 'patch', 'delete'].includes(k) ? reg(k) : () => {}) });
  const chamar = (chave, req = {}) =>
    new Promise((ok, falha) => {
      const res = { status: () => res, json: ok, type: () => res, send: ok, set: () => res, setHeader: () => res };
      try {
        rotas.get(chave)({ query: {}, params: {}, body: {}, get: () => '', headers: {}, ...req }, res);
      } catch (e) {
        falha(e);
      }
    });
  return { app, chamar };
}

// --- Garimpo: travas contam as mensagens de hoje ---
db.prepare('DELETE FROM messages').run(); // o banco de teste já traz mensagens de exemplo criadas "agora"
const contato = db.prepare("INSERT INTO contacts (id, name, phone, created_at) VALUES ('c_fuso', 'Fulano', '5511999990000', ?)");
contato.run(ONTEM_NOITE);
const msg = db.prepare("INSERT INTO messages (id, contact_id, sender, body, created_at) VALUES (?, 'c_fuso', ?, 'oi', ?)");
msg.run('m1', 'ai', HOJE_NOITE);
msg.run('m2', 'human', HOJE_NOITE);
msg.run('m3', 'ai', ONTEM_NOITE);
msg.run('m4', 'human', HOJE_MANHA);
{
  const { registerSystemRoutes } = await import('../server/garimpo-system.mjs');
  const { app, chamar } = appFalso();
  registerSystemRoutes(app, {});
  const r = await chamar('get /api/system/guardrails');
  assert.equal(r.metrics.sentToday, 3, '今天发送：两次 08:30 和一次 07:00，不含昨天的');
  assert.equal(r.metrics.aiToday, 1, '今天 AI 发送的只有一次');
}

// --- Rastreamento: a série diária termina hoje e põe cada clique no dia de Brasília ---
{
  const { registerTrackingRoutes } = await import('../server/tracking.mjs');
  const { app, chamar } = appFalso();
  registerTrackingRoutes(app, {});
  const clique = db.prepare("INSERT INTO tracking_clicks (id, link_id, ref, created_at) VALUES (?, 'l1', ?, ?)");
  clique.run('k1', 'ref1', HOJE_NOITE);
  clique.run('k2', 'ref2', ONTEM_NOITE);
  clique.run('k3', 'ref3', HOJE_MANHA);
  const r = await chamar('get /api/tracking/overview', { query: { days: '7' } });
  assert.equal(r.series.length, 7);
  assert.equal(r.series.at(-1).date, '2026-12-08', '序列最后一天是上海时区的今天');
  assert.equal(r.series.at(-1).clicks, 2, '今天 07:00 和 08:30 的点击落在 12/08');
  assert.equal(r.series.at(-2).clicks, 1, '昨天(12/07)的点击落在 12/07');
  assert.equal(r.since, '2026-12-01T16:00:00.000Z', '窗口从上海零点开始');
}

// --- Rastreamento 3.0: comparação de semanas usa o dia local ---
{
  const { campaignChanges } = await import('../server/tracking-v3.mjs');
  const dias = (de, n) => Array.from({ length: n }, (_, i) => new RealDate(RealDate.parse(`${de}T12:00:00Z`) + i * 86400000).toISOString().slice(0, 10));
  const linha = (metric_date, spend) => ({ campaign_id: 'camp', currency: 'CNY', metric_date, spend, clicks: 10, conversions: 1 });
  // 今天(12/08)往前 14 天：上周 11/24–11/30（每天 ¥10）、本周 12/01–12/07（每天 ¥20）。
  const serie = [...dias('2026-11-24', 7).map((d) => linha(d, 10)), ...dias('2026-12-01', 7).map((d) => linha(d, 20))];
  const mudancas = campaignChanges(serie);
  assert.ok(mudancas.some((m) => m.metric === 'spend' && m.changePct === 100), 'gasto dobrou de uma semana para a outra');
}

// --- Rede e Minha mesa: marcos do mês no fuso ---
{
  const { marcosDoMes } = await import('../server/db.mjs');
  assert.deepEqual(marcosDoMes(), {
    iniMes: '2026-11-30T16:00:00.000Z',
    iniPassado: '2026-10-31T16:00:00.000Z',
    fimPassado: '2026-11-08T01:00:00.000Z', // 上海 11/08 09:00，对应现在的偏移
    fimDiaPassado: '2026-11-08T16:00:00.000Z', // 上海 11/08 结束（即 11/09 零点前）
    meiaNoite: '2026-12-07T16:00:00.000Z',
  });
  // 31/03: o mês passado tem 28 dias, o "mesmo dia" vira 28/02.
  assert.equal(marcosDoMes(RealDate.parse('2026-03-31T15:00:00Z')).fimPassado, '2026-02-28T15:00:00.000Z');
  // Virada do ano: janeiro compara com dezembro do ano anterior.
  assert.equal(marcosDoMes(RealDate.parse('2027-01-10T12:00:00Z')).iniPassado, '2026-11-30T16:00:00.000Z');
}

console.log('✅ Datas do catálogo, travas, rastreamento e rede seguem o fuso da operação.');
