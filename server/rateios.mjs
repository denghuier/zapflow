// Rateio de custo compartilhado (R18): o aluguel da matriz, o contador, o sistema… custos da
// empresa que não estão lançados em nenhuma unidade e precisam pesar no resultado de cada uma.
//
// - Cada rateio é da empresa: nome, valor por mês, quais unidades entram (vazio = todas as
//   ativas) e o critério: igual, proporcional ao que cada uma recebeu no período, ou percentual fixo.
// - No Financeiro da Central, o valor do período (mensal × dias/30) é dividido e entra no
//   resultado de cada unidade ("sobrou depois do rateio").
// - Quem define: o dono ou quem cuida da empresa inteira (o mesmo de Padrões e Regras).
import { uid } from './db.mjs';
import { redeDb, ehDono } from './rede.mjs';
import { podeEditarPadroes } from './padroes.mjs';

redeDb.exec(`
  CREATE TABLE IF NOT EXISTS rede_rateios (
    id TEXT PRIMARY KEY,
    empresa_id TEXT NOT NULL,
    nome TEXT NOT NULL,
    valor_mensal_cents INTEGER NOT NULL,
    criterio TEXT NOT NULL DEFAULT 'igual',
    unidades_json TEXT NOT NULL DEFAULT '[]',
    percentuais_json TEXT NOT NULL DEFAULT '{}',
    ativo INTEGER NOT NULL DEFAULT 1,
    criado_por TEXT,
    criado_em TEXT NOT NULL,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rateios_empresa ON rede_rateios(empresa_id);
`);

export const CRITERIOS = { igual: '平均分摊', receita: '按各单位收入比例', percentual: '固定百分比' };
const erro = (status, msg) => Object.assign(new Error(msg), { status });
const agora = () => new Date().toISOString();
const jsonOu = (v, f) => {
  try {
    return JSON.parse(v);
  } catch {
    return f;
  }
};

const unidadesAtivasDa = (empresaId) => redeDb.prepare("SELECT id, nome FROM rede_unidades WHERE empresa_id = ? AND status = 'ativa' ORDER BY principal DESC, criado_em").all(empresaId);

function formatar(r) {
  return {
    id: r.id,
    empresaId: r.empresa_id,
    nome: r.nome,
    valorMensal: r.valor_mensal_cents / 100,
    criterio: r.criterio,
    unidades: jsonOu(r.unidades_json, []),
    percentuais: jsonOu(r.percentuais_json, {}),
    ativo: Boolean(r.ativo),
  };
}
export const lerRateio = (id) => {
  const r = redeDb.prepare('SELECT * FROM rede_rateios WHERE id = ?').get(id);
  return r ? formatar(r) : null;
};
const rateiosDa = (empresaId) => redeDb.prepare('SELECT * FROM rede_rateios WHERE empresa_id = ? AND ativo = 1 ORDER BY criado_em').all(empresaId).map(formatar);

/** Quais unidades entram (as escolhidas que ainda estão ativas, ou todas). */
function participantes(r) {
  const ativas = unidadesAtivasDa(r.empresaId).map((u) => u.id);
  const escolhidas = r.unidades.filter((u) => ativas.includes(u));
  return escolhidas.length ? escolhidas : ativas;
}

/**
 * Quanto de cada rateio cai em cada unidade no período.
 * `recebido(unidadeId)` devolve quanto a unidade recebeu no período (para o critério "receita").
 * Devolve Map(unidadeId → [{ id, nome, valor }]).
 */
export function dividirRateios(empresaIds, dias, recebido) {
  const fatia = new Map();
  const somar = (u, item) => fatia.set(u, [...(fatia.get(u) || []), item]);
  for (const empresaId of empresaIds) {
    for (const r of rateiosDa(empresaId)) {
      const us = participantes(r);
      if (!us.length) continue;
      const total = (r.valorMensal * dias) / 30;
      let pesos;
      if (r.criterio === 'percentual') pesos = us.map((u) => Number(r.percentuais[u]) || 0);
      else if (r.criterio === 'receita') {
        pesos = us.map((u) => Math.max(0, recebido(u) || 0));
        // Ninguém recebeu nada: divide igual.
        if (!pesos.some((p) => p > 0)) pesos = us.map(() => 1);
      } else pesos = us.map(() => 1);
      const soma = pesos.reduce((a, b) => a + b, 0) || 1;
      us.forEach((u, i) => somar(u, { id: r.id, nome: r.nome, valor: Math.round(((total * pesos[i]) / soma) * 100) / 100 }));
    }
  }
  return fatia;
}

function lerCorpo(body, empresaId, atual = null) {
  const nome = String(body?.nome ?? atual?.nome ?? '').trim().slice(0, 80);
  if (nome.length < 2) throw erro(400, '请为成本填写名称（例如：总部房租）。');
  const valor = Number(String(body?.valorMensal ?? atual?.valorMensal ?? '').toString().replace(',', '.'));
  if (!Number.isFinite(valor) || valor <= 0 || valor > 100_000_000) throw erro(400, '请填写每月金额。');
  const criterio = String(body?.criterio ?? atual?.criterio ?? 'igual');
  if (!CRITERIOS[criterio]) throw erro(400, '分摊方式无效。');
  const ativas = unidadesAtivasDa(empresaId).map((u) => u.id);
  const unidades = [...new Set((Array.isArray(body?.unidades) ? body.unidades : atual?.unidades || []).map(String))];
  if (unidades.some((u) => !ativas.includes(u))) throw erro(400, '只有该企业下已启用的门店可参与分摊。');
  const us = unidades.length ? unidades : ativas;
  if (us.length < 1) throw erro(400, '该企业没有已启用的门店。');
  let percentuais = {};
  if (criterio === 'percentual') {
    const p = body?.percentuais ?? atual?.percentuais ?? {};
    percentuais = Object.fromEntries(us.map((u) => [u, Math.round((Number(p[u]) || 0) * 100) / 100]));
    if (Object.values(percentuais).some((x) => x < 0)) throw erro(400, '百分比不能为负数。');
    const soma = Object.values(percentuais).reduce((a, b) => a + b, 0);
    if (Math.abs(soma - 100) > 0.01) throw erro(400, `百分比合计必须为 100%（当前为 ${soma.toLocaleString('zh-CN')}%）。`);
  }
  return { nome, valorCents: Math.round(valor * 100), criterio, unidades, percentuais };
}

export function registerRateiosRoutes(app) {
  const so = (req) => {
    if (req.authType !== 'session' || !req.authUser) throw erro(403, '仅登录用户可用。');
  };
  const responder = (res, fn) => {
    try {
      res.json({ ok: true, ...fn() });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message || '分摊操作失败。' });
    }
  };
  const exigirEmpresa = (req, empresaId) => {
    if (!redeDb.prepare("SELECT 1 FROM rede_empresas WHERE id = ? AND status = 'ativa'").get(empresaId)) throw erro(404, '未找到企业。');
    if (!podeEditarPadroes(req.authUser, empresaId)) throw erro(403, '仅所有者或企业管理员可设置分摊。');
  };

  // As empresas cujos rateios a pessoa define, com as unidades de cada uma.
  app.get('/api/rede/rateios', (req, res) =>
    responder(res, () => {
      so(req);
      const empresas = redeDb
        .prepare("SELECT id, nome, cor FROM rede_empresas WHERE status = 'ativa' ORDER BY nome")
        .all()
        .filter((e) => ehDono(req.authUser) || podeEditarPadroes(req.authUser, e.id))
        .map((e) => ({ ...e, unidades: unidadesAtivasDa(e.id), rateios: rateiosDa(e.id) }));
      return { empresas, criterios: CRITERIOS };
    })
  );
  app.post('/api/rede/rateios', (req, res) =>
    responder(res, () => {
      so(req);
      const empresaId = String(req.body?.empresaId || '');
      exigirEmpresa(req, empresaId);
      const c = lerCorpo(req.body, empresaId);
      const id = uid('rat');
      const t = agora();
      redeDb
        .prepare('INSERT INTO rede_rateios (id, empresa_id, nome, valor_mensal_cents, criterio, unidades_json, percentuais_json, ativo, criado_por, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)')
        .run(id, empresaId, c.nome, c.valorCents, c.criterio, JSON.stringify(c.unidades), JSON.stringify(c.percentuais), req.authUser.id, t, t);
      return { rateio: lerRateio(id) };
    })
  );
  app.patch('/api/rede/rateios/:id', (req, res) =>
    responder(res, () => {
      so(req);
      const atual = lerRateio(req.params.id);
      if (!atual || !atual.ativo) throw erro(404, '未找到分摊规则。');
      exigirEmpresa(req, atual.empresaId);
      const c = lerCorpo(req.body, atual.empresaId, atual);
      redeDb
        .prepare('UPDATE rede_rateios SET nome = ?, valor_mensal_cents = ?, criterio = ?, unidades_json = ?, percentuais_json = ?, atualizado_em = ? WHERE id = ?')
        .run(c.nome, c.valorCents, c.criterio, JSON.stringify(c.unidades), JSON.stringify(c.percentuais), agora(), atual.id);
      return { rateio: lerRateio(atual.id) };
    })
  );
  // Apagar só desliga (a auditoria e o histórico continuam apontando para ele).
  app.delete('/api/rede/rateios/:id', (req, res) =>
    responder(res, () => {
      so(req);
      const atual = lerRateio(req.params.id);
      if (!atual || !atual.ativo) throw erro(404, '未找到分摊规则。');
      exigirEmpresa(req, atual.empresaId);
      redeDb.prepare('UPDATE rede_rateios SET ativo = 0, atualizado_em = ? WHERE id = ?').run(agora(), atual.id);
      return {};
    })
  );
}
