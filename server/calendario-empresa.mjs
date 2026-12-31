// Calendário da empresa e da unidade (V2, Fase 2: Construtor).
//
// - Empresa: em que dias da semana trabalha, se para nos feriados nacionais, e recessos (férias coletivas…).
// - Unidade: feriados da cidade dela e recessos só dela.
// O motor de prazos (calendario.mjs) pergunta aqui, pela unidade da requisição.
// Mudou o calendário: as previsões dos processos abertos andam; as datas planejadas nunca mudam.
import { getSetting, setSetting, unidadeAtualId, naUnidade } from './db.mjs';
import { redeDb, idsDasUnidadesAtivas } from './rede.mjs';
import { definirFonteDoCalendario, dataValida, somarCorridos, feriadosNacionais } from './calendario.mjs';
import { podeDefinirPelaEmpresa } from './ajustes.mjs';
import { recalcularAbertos } from './processos.mjs';

redeDb.exec(`
  CREATE TABLE IF NOT EXISTS rede_calendario (
    empresa_id TEXT PRIMARY KEY,
    semana_json TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
    nacionais INTEGER NOT NULL DEFAULT 1,
    folgas_json TEXT NOT NULL DEFAULT '[]',
    atualizado_em TEXT NOT NULL,
    atualizado_por TEXT NOT NULL DEFAULT ''
  );
`);

const erro = (status, msg) => Object.assign(new Error(msg), { statusCode: status });
const MAX_FOLGAS = 200;
const MAX_DIAS_POR_FOLGA = 366;
const DIAS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function empresaDaUnidade(unidadeId) {
  return redeDb.prepare('SELECT empresa_id FROM rede_unidades WHERE id = ?').get(unidadeId)?.empresa_id || null;
}

/** Folgas: [{ de, ate, nome }] (ate opcional = um dia só). Lança 400 com a explicação. */
function limparFolgas(lista) {
  if (!Array.isArray(lista)) throw erro(400, '请提交休息日列表。');
  if (lista.length > MAX_FOLGAS) throw erro(400, `最多 ${MAX_FOLGAS} 个休息日。`);
  return lista.map((f, i) => {
    const de = String(f?.de || '').slice(0, 10);
    const ate = String(f?.ate || f?.de || '').slice(0, 10);
    const nome = String(f?.nome || '').trim().slice(0, 80);
    if (!dataValida(de) || !dataValida(ate)) throw erro(400, `休息日 ${i + 1}：日期无效。`);
    if (ate < de) throw erro(400, `休息日 ${i + 1}：结束日期早于开始日期。`);
    if (!nome) throw erro(400, `休息日 ${i + 1}：请填写名称（例如"城市纪念日"、"集体休假"）。`);
    let n = 0;
    for (let d = de; d <= ate; d = somarCorridos(d, 1)) if (++n > MAX_DIAS_POR_FOLGA) throw erro(400, `休息日 ${i + 1}：最多 ${MAX_DIAS_POR_FOLGA} 天。`);
    return { de, ate, nome };
  });
}

function lerEmpresa(empresaId) {
  const r = empresaId ? redeDb.prepare('SELECT * FROM rede_calendario WHERE empresa_id = ?').get(empresaId) : null;
  const parse = (t, padrao) => {
    try {
      return JSON.parse(t);
    } catch {
      return padrao;
    }
  };
  return {
    semana: r ? parse(r.semana_json, [1, 2, 3, 4, 5]) : [1, 2, 3, 4, 5],
    nacionais: r ? Boolean(r.nacionais) : true,
    folgas: r ? parse(r.folgas_json, []) : [],
    definido: Boolean(r),
  };
}

function lerUnidade() {
  const c = getSetting('calendario_unidade', {}) || {};
  return { folgas: Array.isArray(c.folgas) ? c.folgas : [] };
}

function expandir(folgas) {
  const set = new Set();
  for (const f of folgas) for (let d = f.de; d <= (f.ate || f.de); d = somarCorridos(d, 1)) set.add(d);
  return set;
}

// Cache por unidade: o motor pergunta muitas vezes por recálculo.
const cache = new Map();
function calendarioDaUnidade(unidadeId) {
  const c = cache.get(unidadeId);
  if (c && Date.now() - c.em < 15_000) return c.cal;
  const emp = lerEmpresa(empresaDaUnidade(unidadeId));
  const un = naUnidade(unidadeId, () => lerUnidade());
  const cal = { semana: new Set(emp.semana), nacionais: emp.nacionais, folgas: expandir([...emp.folgas, ...un.folgas]) };
  cache.set(unidadeId, { em: Date.now(), cal });
  return cal;
}

definirFonteDoCalendario(() => {
  try {
    return calendarioDaUnidade(unidadeAtualId());
  } catch {
    return null;
  }
});

/** O calendário mudou: limpa o cache e anda as previsões das unidades afetadas. */
function aplicar(unidades) {
  cache.clear();
  let processos = 0;
  for (const id of unidades) processos += naUnidade(id, () => recalcularAbertos());
  return processos;
}

/** Próximas folgas (feriados nacionais, da empresa, da unidade), para a tela. */
function proximas(unidadeId, limite = 12) {
  const emp = lerEmpresa(empresaDaUnidade(unidadeId));
  const un = lerUnidade();
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
  const ate = somarCorridos(hoje, 400);
  const itens = [];
  if (emp.nacionais) {
    const nomes = { '01-01': '元旦', '04-21': '蒂拉登特斯纪念日', '05-01': '劳动节', '09-07': '独立日', '10-12': '阿帕雷西达圣母日', '11-02': '万灵节', '11-15': '共和国日', '11-20': '黑人意识日', '12-25': '圣诞节' };
    for (const ano of [Number(hoje.slice(0, 4)), Number(hoje.slice(0, 4)) + 1])
      for (const d of feriadosNacionais(ano)) if (d >= hoje && d <= ate) itens.push({ de: d, ate: d, nome: nomes[d.slice(5)] || '耶稣受难日', origem: 'nacional' });
  }
  for (const f of emp.folgas) if ((f.ate || f.de) >= hoje) itens.push({ ...f, origem: 'empresa' });
  for (const f of un.folgas) if ((f.ate || f.de) >= hoje) itens.push({ ...f, origem: 'unidade' });
  return itens.sort((a, b) => a.de.localeCompare(b.de)).slice(0, limite);
}

export function registerCalendarioRoutes(app) {
  const responder = (res, fn) => {
    try {
      res.json(fn());
    } catch (e) {
      res.status(e.statusCode || 500).json({ error: e.message || '日历操作失败。' });
    }
  };
  const unidadeDe = (req) => req.unidadeId || unidadeAtualId();
  const podeEmpresa = (req) => req.authType !== 'session' || podeDefinirPelaEmpresa(req.authUser, unidadeDe(req));
  const tudo = (req) => {
    const emp = lerEmpresa(empresaDaUnidade(unidadeDe(req)));
    return { empresa: { semana: emp.semana, nacionais: emp.nacionais, folgas: emp.folgas }, unidade: lerUnidade(), proximas: proximas(unidadeDe(req)), podeEmpresa: podeEmpresa(req), dias: DIAS };
  };
  app.get('/api/calendario', (req, res) => responder(res, () => tudo(req)));
  app.put('/api/calendario/unidade', (req, res) =>
    responder(res, () => {
      setSetting('calendario_unidade', { folgas: limparFolgas(req.body?.folgas || []) });
      const processos = aplicar([unidadeDe(req)]);
      return { ...tudo(req), processosRecalculados: processos };
    })
  );
  app.put('/api/calendario/empresa', (req, res) =>
    responder(res, () => {
      if (!podeEmpresa(req)) throw erro(403, '只有企业所有者或企业管理者可以修改企业日历。');
      const semana = [...new Set((Array.isArray(req.body?.semana) ? req.body.semana : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
      if (!semana.length) throw erro(400, '请至少勾选一个工作日。');
      const folgas = limparFolgas(req.body?.folgas || []);
      const empresaId = empresaDaUnidade(unidadeDe(req));
      redeDb
        .prepare(
          `INSERT INTO rede_calendario (empresa_id, semana_json, nacionais, folgas_json, atualizado_em, atualizado_por) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(empresa_id) DO UPDATE SET semana_json = excluded.semana_json, nacionais = excluded.nacionais, folgas_json = excluded.folgas_json, atualizado_em = excluded.atualizado_em, atualizado_por = excluded.atualizado_por`
        )
        .run(empresaId, JSON.stringify(semana), req.body?.nacionais === false ? 0 : 1, JSON.stringify(folgas), new Date().toISOString(), String(req.authUser?.name || '').slice(0, 120));
      const unidades = redeDb.prepare("SELECT id FROM rede_unidades WHERE empresa_id = ? AND status = 'ativa'").all(empresaId).map((r) => r.id);
      const processos = aplicar(unidades.filter((id) => idsDasUnidadesAtivas().includes(id)));
      return { ...tudo(req), processosRecalculados: processos };
    })
  );
}

