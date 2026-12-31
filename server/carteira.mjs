// Carteira e continuidade (V2, Fase 5).
//
// - Vendedor dono: cada cliente tem um, diferente de quem atende a conversa. Trocar fica no
//   histórico; quem tem carteira não é desativado antes de passá-la adiante.
// - Ciclo (a saúde do cliente, separada da jornada): lead → ativo → em risco → inativo → perdido.
//   Calculado por regras com números da empresa (ajustes do grupo "Carteira"). Perdido é manual
//   e exige motivo; volta a ativo se o cliente comprar de novo.
// - Frequência de compra: passou da data esperada, o cliente vai para a lista de reativação.
// - Pós-venda: tarefas datadas para o vendedor (retorno, garantia, revisão, recompra, renovação),
//   com mensagem pronta. Vêm do modelo do processo (ao concluir), do item recorrente do catálogo
//   e dos contratos perto do fim (renovação com reajuste pelo índice do contrato).
import { db, uid, localDate, naUnidade, unidadeAtualId, aoAbrirUnidade } from './db.mjs';
import { redeDb, ehDono, idsDasUnidadesAtivas } from './rede.mjs';
import { registrarEvento, autorDaRequisicao, aoRegistrarEvento, ligar } from './rastro.mjs';
import { permissoesNaUnidade, pode, temEspecial } from './permissoes.mjs';
import { lerAjuste } from './ajustes.mjs';
import { apurarComissoes } from './comissoes.mjs';
import { criarAviso } from './avisos.mjs';
import { mandarAoCliente } from './cliente-links.mjs';
import { somarCorridos, dataValida } from './calendario.mjs';
import { salvarItens, aoCriarProposta } from './contratos.mjs';
import { antesDeDesativarPessoa } from './equipe-routes.mjs';

aoAbrirUnidade(() => {
  for (const sql of [
    'ALTER TABLE contacts ADD COLUMN vendedor_id TEXT',
    "ALTER TABLE contacts ADD COLUMN vendedor_nome TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE contacts ADD COLUMN ciclo TEXT NOT NULL DEFAULT 'lead'",
    "ALTER TABLE contacts ADD COLUMN ciclo_motivo TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE contacts ADD COLUMN ciclo_desde TEXT',
    "ALTER TABLE contacts ADD COLUMN perdido_motivo TEXT NOT NULL DEFAULT ''",
    'ALTER TABLE contacts ADD COLUMN perdido_em TEXT',
    'ALTER TABLE contacts ADD COLUMN frequencia_dias INTEGER',
    'ALTER TABLE contacts ADD COLUMN ultima_compra_em TEXT',
    "ALTER TABLE processo_modelos ADD COLUMN pos_venda_json TEXT NOT NULL DEFAULT '[]'",
  ]) {
    try {
      db.exec(sql);
    } catch {}
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS pos_venda (
      id TEXT PRIMARY KEY,
      chave TEXT UNIQUE,
      cliente_id TEXT NOT NULL,
      processo_id TEXT,
      contrato_id TEXT,
      tipo TEXT NOT NULL,
      titulo TEXT NOT NULL,
      data TEXT NOT NULL,
      mensagem TEXT NOT NULL DEFAULT '',
      dados_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'aberto',
      origem TEXT NOT NULL DEFAULT 'manual',
      proposta_id TEXT,
      feito_em TEXT,
      feito_por TEXT,
      nota TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pos_venda_data ON pos_venda (status, data);
    CREATE INDEX IF NOT EXISTS idx_pos_venda_cliente ON pos_venda (cliente_id);
    CREATE INDEX IF NOT EXISTS idx_contacts_vendedor ON contacts (vendedor_id);
  `);
});

export const CICLOS = { lead: '线索', ativo: '活跃', em_risco: '有风险', inativo: '不活跃', perdido: '已流失' };
export const TIPOS_POS_VENDA = { retorno: '回访', garantia: '保修', revisao: '复核', recompra: '复购', renovacao: '续约', upsell: '增购', outro: '其他' };
export const MOTIVOS_PERDA = ['价格', '选择了竞争对手', '不再需要', '不再回复', '不满意', '其他'];

const erro = (status, msg) => Object.assign(new Error(msg), { statusCode: status });
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const reais = (c) => (Number(c || 0) / 100).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
const primeiro = (n) => String(n || '').split(/\s+/)[0] || '';
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
const parse = (t, p) => {
  try {
    return JSON.parse(t);
  } catch {
    return p;
  }
};
const SISTEMA = { autorNome: 'ZapFlow', origem: 'sistema' };

// ── vendedores ───────────────────────────────────────────────────────────
/** Quem pode ser dono de cliente nesta unidade: quem vê clientes. */
export function vendedores(unidadeId = unidadeAtualId()) {
  return redeDb
    .prepare('SELECT id, name, dono FROM auth_users WHERE ativo = 1 ORDER BY name')
    .all()
    .filter((u) => u.dono || pode(permissoesNaUnidade(u.id, unidadeId), 'clientes', 'ver'))
    .map((u) => ({ id: u.id, nome: u.name }));
}

function podeVerTodaCarteira(req) {
  if (req?.authType !== 'session' || ehDono(req.authUser)) return true;
  return temEspecial(req.permissoes, 'ver_toda_carteira') || temEspecial(req.permissoes, 'gerenciar_equipe');
}

export function definirVendedor(clienteId, vendedorId, motivo = '', autor = {}) {
  const c = db.prepare('SELECT id, name, vendedor_id, vendedor_nome FROM contacts WHERE id = ?').get(clienteId);
  if (!c) throw erro(404, '未找到客户。');
  if (!vendedorId) throw erro(400, '每个客户都需要有归属销售：请选择负责人。');
  const v = vendedores().find((x) => x.id === vendedorId);
  if (!v) throw erro(400, '该用户在此门店没有客户查看权限。');
  if (c.vendedor_id === v.id) return c;
  db.prepare('UPDATE contacts SET vendedor_id = ?, vendedor_nome = ? WHERE id = ?').run(v.id, v.nome, c.id);
  // As tarefas de pós-venda em aberto vão junto para o novo dono (são do cliente).
  registrarEvento({
    clienteId: c.id,
    entidade: { tipo: 'cliente', id: c.id },
    tipo: 'cliente.vendedor',
    resumo: c.vendedor_id ? `归属销售：${c.vendedor_nome} → ${v.nome}` : `归属销售：${v.nome}`,
    antes: { vendedorId: c.vendedor_id || null },
    depois: { vendedorId: v.id },
    motivo: String(motivo || '').slice(0, 500) || null,
    autor,
  });
  return db.prepare('SELECT * FROM contacts WHERE id = ?').get(c.id);
}

export function transferirCarteira(deId, paraId, motivo, autor = {}) {
  if (!deId || !paraId || deId === paraId) throw erro(400, '请选择转出人和接收人。');
  const m = String(motivo || '').trim();
  if (!m) throw erro(400, '请说明转移原因（会记入每个客户的历史）。');
  const ids = db.prepare('SELECT id FROM contacts WHERE vendedor_id = ?').all(deId).map((x) => x.id);
  for (const id of ids) definirVendedor(id, paraId, m, autor);
  return { transferidos: ids.length };
}

/** Quantos clientes a pessoa tem como dona, em todas as unidades ativas. */
export function carteiraDaPessoa(userId) {
  let total = 0;
  for (const u of idsDasUnidadesAtivas()) {
    try {
      total += naUnidade(u, () => db.prepare('SELECT COUNT(*) n FROM contacts WHERE vendedor_id = ?').get(userId).n);
    } catch {}
  }
  return total;
}

antesDeDesativarPessoa((userId) => {
  const n = carteiraDaPessoa(userId);
  return n ? `该用户名下还有 ${n} 个客户。请先在“人员”中执行“离职”并先将其客户池转交他人。` : null;
});

// ── ciclo ────────────────────────────────────────────────────────────────
function ultimaCompra(clienteId) {
  const r = db
    .prepare(
      `SELECT MAX(d) d FROM (
         SELECT created_at d FROM fin_contracts WHERE contact_id = ? AND kind = 'client' AND status NOT IN ('draft','canceled')
         UNION ALL SELECT created_at FROM orders WHERE contact_id = ?
         UNION ALL SELECT criado_em FROM processos WHERE cliente_id = ? AND status != 'cancelado'
       )`
    )
    .get(clienteId, clienteId, clienteId);
  // O dia da compra no fuso da operação (cortar o ISO em UTC dava o dia seguinte depois das 21h).
  return r?.d ? localDate(r.d) : null;
}

/** O ciclo pelas regras, com o motivo. Perdido só muda se o cliente comprar de novo. */
export function calcularCiclo(c) {
  const hoje = localDate();
  const ultima = ultimaCompra(c.id);
  if (c.ciclo === 'perdido') {
    if (ultima && c.perdido_em && ultima > String(c.perdido_em).slice(0, 10)) return { ciclo: 'ativo', motivo: '已恢复购买', ultima };
    return { ciclo: 'perdido', motivo: c.ciclo_motivo || c.perdido_motivo, ultima };
  }
  if (!ultima) return { ciclo: 'lead', motivo: '尚未购买', ultima };

  const riscos = [];
  const xParcela = Number(lerAjuste('carteira.risco_parcela_dias'));
  const vencida = db
    .prepare("SELECT due_date, amount_cents - discount_cents - paid_cents v FROM fin_entries WHERE contact_id = ? AND entry_type = 'income' AND status IN ('pending','overdue','partial') AND due_date < ? ORDER BY due_date LIMIT 1")
    .get(c.id, somarCorridos(hoje, -xParcela));
  if (vencida) riscos.push(`${reais(vencida.v)} 的分期已逾期 ${diasEntre(vencida.due_date, hoje)} 天`);
  try {
    const nota = db.prepare('SELECT nota FROM avaliacoes WHERE cliente_id = ? AND nota IS NOT NULL AND respondido_em >= ? ORDER BY respondido_em DESC LIMIT 1').get(c.id, somarCorridos(hoje, -90));
    if (nota && nota.nota <= Number(lerAjuste('carteira.nota_risco'))) riscos.push(`给出评分 ${nota.nota}`);
  } catch {}
  const atrasado = db
    .prepare("SELECT p.numero FROM processos p JOIN processo_etapas e ON e.processo_id = p.id WHERE p.cliente_id = ? AND p.status IN ('planejado','execucao') AND e.status IN ('nao_iniciada','andamento') AND e.data_prevista < ? LIMIT 1")
    .get(c.id, hoje);
  if (atrasado) riscos.push(`${atrasado.numero} 因团队原因逾期`);
  const freq = Number(c.frequencia_dias || 0);
  if (freq > 0) {
    const esperada = somarCorridos(ultima, freq + Number(lerAjuste('carteira.recompra_tolerancia')));
    if (esperada < hoje) riscos.push(`recompra：已超过复购日期（预计至 ${dataBr(somarCorridos(ultima, freq))}）`);
  }
  if (riscos.length) return { ciclo: 'em_risco', motivo: riscos.join('; '), ultima };

  const temProcesso = db.prepare("SELECT 1 FROM processos WHERE cliente_id = ? AND status IN ('planejado','execucao','pausado') LIMIT 1").get(c.id);
  const temContrato = db.prepare("SELECT 1 FROM fin_contracts WHERE contact_id = ? AND kind = 'client' AND status IN ('active','expiring') AND (end_date = '' OR end_date >= ?) LIMIT 1").get(c.id, hoje);
  if (temProcesso) return { ciclo: 'ativo', motivo: '流程进行中', ultima };
  if (temContrato) return { ciclo: 'ativo', motivo: '合同有效', ultima };
  const nDias = Number(lerAjuste('carteira.inativo_dias'));
  const sem = diasEntre(ultima, hoje);
  if (sem > nDias) return { ciclo: 'inativo', motivo: `${sem} 天未购买`, ultima };
  return { ciclo: 'ativo', motivo: `购买于 ${dataBr(ultima)}`, ultima };
}

export function atualizarCiclo(clienteId, autor = SISTEMA) {
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(clienteId);
  if (!c) return null;
  const novo = calcularCiclo(c);
  const mudou = novo.ciclo !== c.ciclo;
  db.prepare('UPDATE contacts SET ciclo = ?, ciclo_motivo = ?, ultima_compra_em = ?, ciclo_desde = CASE WHEN ? THEN ? ELSE COALESCE(ciclo_desde, ?) END WHERE id = ?').run(
    novo.ciclo, novo.motivo || '', novo.ultima, mudou ? 1 : 0, new Date().toISOString(), new Date().toISOString(), c.id
  );
  if (mudou) {
    registrarEvento({ clienteId: c.id, entidade: { tipo: 'cliente', id: c.id }, tipo: 'cliente.ciclo', resumo: `状态：${CICLOS[c.ciclo] || c.ciclo} → ${CICLOS[novo.ciclo]}${novo.motivo ? `（${novo.motivo}）` : ''}`, antes: { ciclo: c.ciclo }, depois: { ciclo: novo.ciclo }, autor });
    if (['em_risco', 'inativo'].includes(novo.ciclo) && c.ciclo !== 'lead') {
      criarAviso({ chave: `ciclo:${c.id}:${novo.ciclo}:${localDate()}`, tipo: novo.ciclo === 'em_risco' ? 'cliente_em_risco' : 'cliente_inativo', titulo: `${CICLOS[novo.ciclo]}：${c.name}`, texto: novo.motivo, clienteId: c.id, responsavelId: c.vendedor_id || null });
    }
  }
  return novo;
}

let ultimaVarredura = new Map();
/** Recalcula a unidade inteira (no máximo a cada minuto, salvo forçado). */
export function recalcularCarteira({ forcar = false } = {}) {
  const u = unidadeAtualId() || 'principal';
  if (!forcar && Date.now() - (ultimaVarredura.get(u) || 0) < 60_000) return 0;
  ultimaVarredura.set(u, Date.now());
  let n = 0;
  for (const { id } of db.prepare('SELECT id FROM contacts LIMIT 20000').all()) {
    atualizarCiclo(id);
    n += 1;
  }
  return n;
}

export function marcarPerdido(clienteId, { motivo, detalhe = '' } = {}, autor = {}) {
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(clienteId);
  if (!c) throw erro(404, '未找到客户。');
  if (!MOTIVOS_PERDA.includes(motivo)) throw erro(400, '请选择流失原因。');
  const texto = [motivo, String(detalhe || '').trim().slice(0, 500)].filter(Boolean).join(': ');
  if (motivo === '其他' && !String(detalhe || '').trim()) throw erro(400, '请填写原因。');
  db.prepare("UPDATE contacts SET ciclo = 'perdido', ciclo_motivo = ?, perdido_motivo = ?, perdido_em = ?, ciclo_desde = ? WHERE id = ?").run(texto, texto, new Date().toISOString(), new Date().toISOString(), c.id);
  // Sai das automações de venda: as tarefas de pós-venda de venda (recompra, vender mais) são canceladas.
  db.prepare("UPDATE pos_venda SET status = 'cancelado', nota = 'cliente perdido' WHERE cliente_id = ? AND status = 'aberto' AND tipo IN ('recompra','upsell')").run(c.id);
  registrarEvento({ clienteId: c.id, entidade: { tipo: 'cliente', id: c.id }, tipo: 'cliente.ciclo', resumo: `状态：${CICLOS[c.ciclo] || c.ciclo} → 已流失（${texto}）`, antes: { ciclo: c.ciclo }, depois: { ciclo: 'perdido' }, motivo: texto, autor });
  return db.prepare('SELECT * FROM contacts WHERE id = ?').get(c.id);
}

export function reativarCliente(clienteId, autor = {}) {
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(clienteId);
  if (!c) throw erro(404, '未找到客户。');
  if (c.ciclo !== 'perdido') throw erro(409, '该客户未处于流失状态。');
  db.prepare("UPDATE contacts SET ciclo = 'lead', perdido_em = NULL WHERE id = ?").run(c.id);
  const novo = atualizarCiclo(c.id, autor);
  registrarEvento({ clienteId: c.id, entidade: { tipo: 'cliente', id: c.id }, tipo: 'cliente.reativado', resumo: `客户已重新激活（原流失原因：${c.perdido_motivo}）`, autor });
  return novo;
}

export function definirFrequencia(clienteId, dias, autor = {}) {
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(clienteId);
  if (!c) throw erro(404, '未找到客户。');
  const d = dias === null || dias === '' || dias === 0 ? null : Math.round(Number(dias));
  if (d !== null && (!Number.isInteger(d) || d < 1 || d > 3650)) throw erro(400, '复购频率：1 到 3650 天（或留空）。');
  db.prepare('UPDATE contacts SET frequencia_dias = ? WHERE id = ?').run(d, c.id);
  registrarEvento({ clienteId: c.id, entidade: { tipo: 'cliente', id: c.id }, tipo: 'cliente.frequencia', resumo: d ? `预计复购频率：每 ${d} 天` : '未设置预计复购频率', autor });
  return atualizarCiclo(c.id, autor);
}

// ── pós-venda ────────────────────────────────────────────────────────────
function formatarPV(r) {
  const c = db.prepare('SELECT name, phone, vendedor_id, vendedor_nome, ciclo FROM contacts WHERE id = ?').get(r.cliente_id);
  const proc = r.processo_id ? db.prepare('SELECT numero, titulo FROM processos WHERE id = ?').get(r.processo_id) : null;
  const hoje = localDate();
  return {
    id: r.id,
    clienteId: r.cliente_id,
    cliente: c?.name || '',
    vendedorId: c?.vendedor_id || null,
    vendedor: c?.vendedor_nome || '',
    tipo: r.tipo,
    tipoNome: TIPOS_POS_VENDA[r.tipo] || '其他',
    titulo: r.titulo,
    data: r.data,
    vencido: r.status === 'aberto' && r.data < hoje,
    hoje: r.status === 'aberto' && r.data === hoje,
    mensagem: r.mensagem,
    dados: parse(r.dados_json, {}),
    status: r.status,
    origem: r.origem,
    processo: proc ? { id: r.processo_id, numero: proc.numero, titulo: proc.titulo } : null,
    contratoId: r.contrato_id,
    propostaId: r.proposta_id,
    feitoEm: r.feito_em,
    feitoPor: r.feito_por,
    nota: r.nota,
  };
}

export function agendarPosVenda({ clienteId, processoId = null, contratoId = null, tipo = 'outro', titulo, data, mensagem = '', dados = {}, origem = 'manual', chave = null }, autor = SISTEMA) {
  if (!db.prepare('SELECT 1 FROM contacts WHERE id = ?').get(clienteId)) throw erro(400, '未找到客户。');
  const t = String(titulo || '').trim().slice(0, 200);
  if (!t) throw erro(400, '请填写要做的事项（例如：“打电话确认一切正常”）。');
  if (!dataValida(data)) throw erro(400, '日期无效。');
  const id = uid('pv');
  const r = db
    .prepare('INSERT OR IGNORE INTO pos_venda (id, chave, cliente_id, processo_id, contrato_id, tipo, titulo, data, mensagem, dados_json, origem, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, chave, clienteId, processoId, contratoId, TIPOS_POS_VENDA[tipo] ? tipo : 'outro', t, data, String(mensagem || '').slice(0, 2000), JSON.stringify(dados || {}), origem, new Date().toISOString());
  if (!r.changes) return null;
  if (processoId) ligar({ origem: { tipo: 'processo', id: processoId }, destino: { tipo: 'pos_venda', id }, relacao: 'gerou', autor });
  registrarEvento({ clienteId, entidade: { tipo: 'cliente', id: clienteId }, tipo: 'posvenda.agendado', resumo: `售后任务 ${dataBr(data)}：${t}`, autor });
  return formatarPV(db.prepare('SELECT * FROM pos_venda WHERE id = ?').get(id));
}

function lerPV(id) {
  const r = db.prepare('SELECT * FROM pos_venda WHERE id = ?').get(String(id || ''));
  if (!r) throw erro(404, '未找到售后任务。');
  return r;
}

export function concluirPosVenda(id, { nota = '' } = {}, autor = {}) {
  const r = lerPV(id);
  if (r.status !== 'aberto') throw erro(409, '该任务已结束。');
  db.prepare("UPDATE pos_venda SET status = 'feito', feito_em = ?, feito_por = ?, nota = ? WHERE id = ?").run(new Date().toISOString(), autor.autorNome || '', String(nota || '').slice(0, 1000), r.id);
  registrarEvento({ clienteId: r.cliente_id, entidade: { tipo: 'cliente', id: r.cliente_id }, tipo: 'posvenda.feito', resumo: `售后已完成：${r.titulo}${nota ? ` · ${String(nota).slice(0, 200)}` : ''}`, autor });
  return formatarPV(lerPV(r.id));
}

export async function mandarPosVenda(id, { texto = '' } = {}, autor = {}) {
  const r = lerPV(id);
  if (r.status !== 'aberto') throw erro(409, '该任务已结束。');
  const corpo = String(texto || r.mensagem || '').trim();
  if (!corpo) throw erro(400, '请填写消息内容。');
  const c = db.prepare('SELECT id, name, phone FROM contacts WHERE id = ?').get(r.cliente_id);
  const wa = await mandarAoCliente(c, corpo, { quem: `售后 · ${autor.autorNome || '团队'}`, meta: { posVendaId: r.id } });
  const pv = concluirPosVenda(r.id, { nota: wa?.sent ? '消息已通过 WhatsApp 发送' : '消息已保存在对话中（WhatsApp 未发送）' }, autor);
  return { posVenda: pv, enviado: Boolean(wa?.sent), motivo: wa?.reason || null };
}

export function adiarPosVenda(id, { data, motivo = '' } = {}, autor = {}) {
  const r = lerPV(id);
  if (r.status !== 'aberto') throw erro(409, '该任务已结束。');
  if (!dataValida(data) || data < localDate()) throw erro(400, '请选择今天或之后的日期。');
  db.prepare('UPDATE pos_venda SET data = ? WHERE id = ?').run(data, r.id);
  registrarEvento({ clienteId: r.cliente_id, entidade: { tipo: 'cliente', id: r.cliente_id }, tipo: 'posvenda.adiado', resumo: `售后已延期：${r.titulo}（${dataBr(r.data)} → ${dataBr(data)}）`, motivo: String(motivo || '').slice(0, 500) || null, autor });
  return formatarPV(lerPV(r.id));
}

export function cancelarPosVenda(id, { motivo = '' } = {}, autor = {}) {
  const r = lerPV(id);
  if (r.status !== 'aberto') throw erro(409, '该任务已结束。');
  db.prepare("UPDATE pos_venda SET status = 'cancelado', nota = ? WHERE id = ?").run(String(motivo || '').slice(0, 500), r.id);
  registrarEvento({ clienteId: r.cliente_id, entidade: { tipo: 'cliente', id: r.cliente_id }, tipo: 'posvenda.cancelado', resumo: `售后已取消：${r.titulo}`, motivo: String(motivo || '').slice(0, 500) || null, autor });
  return formatarPV(lerPV(r.id));
}

// Pós-venda do modelo de processo: [{ tipo, titulo, dias, mensagem }]
export function lerPosVendaDoModelo(modeloId) {
  const m = db.prepare('SELECT pos_venda_json FROM processo_modelos WHERE id = ?').get(modeloId);
  if (!m) throw erro(404, '未找到模板。');
  return parse(m.pos_venda_json, []);
}
export function salvarPosVendaDoModelo(modeloId, itens) {
  if (!db.prepare('SELECT 1 FROM processo_modelos WHERE id = ?').get(modeloId)) throw erro(404, '未找到模板。');
  if (!Array.isArray(itens) || itens.length > 20) throw erro(400, '每个模板最多 20 个售后任务。');
  const limpos = itens.map((i) => {
    const titulo = String(i.titulo || '').trim().slice(0, 200);
    const dias = Math.round(Number(i.dias));
    if (!titulo) throw erro(400, '每个任务都需要标题。');
    if (!Number.isInteger(dias) || dias < 0 || dias > 3650) throw erro(400, `“${titulo}”：天数为 0 到 3650。`);
    return { tipo: TIPOS_POS_VENDA[i.tipo] ? i.tipo : 'outro', titulo, dias, mensagem: String(i.mensagem || '').slice(0, 2000) };
  });
  db.prepare('UPDATE processo_modelos SET pos_venda_json = ? WHERE id = ?').run(JSON.stringify(limpos), modeloId);
  return limpos;
}

function preencher(texto, c, extra = {}) {
  return String(texto || '')
    .replace(/\{primeiro_nome\}/g, primeiro(c.name))
    .replace(/\{cliente\}/g, c.name)
    .replace(/\{processo\}/g, extra.processo || '')
    .replace(/\{item\}/g, extra.item || '');
}

function aoConcluirProcesso(processoId) {
  const p = db.prepare('SELECT * FROM processos WHERE id = ?').get(processoId);
  if (!p) return;
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(p.cliente_id);
  // Dia da conclusão no fuso da operação (cortar o ISO dava o dia seguinte depois das 21h).
  const base = localDate(p.concluido_em || new Date());
  if (p.modelo_id) {
    for (const [i, t] of lerPosVendaDoModelo(p.modelo_id).entries()) {
      agendarPosVenda({
        clienteId: p.cliente_id,
        processoId: p.id,
        tipo: t.tipo,
        titulo: t.titulo,
        data: somarCorridos(base, t.dias),
        mensagem: preencher(t.mensagem, c, { processo: p.titulo }),
        origem: 'modelo',
        chave: `modelo:${p.id}:${i}`,
      });
    }
  }
  // Item recorrente vendido: recompra na data e frequência esperada no cliente.
  const item = p.contrato_item_id ? db.prepare('SELECT ci.nome, pr.recorrente, pr.recorrencia_dias FROM contrato_itens ci LEFT JOIN products pr ON pr.id = ci.product_id WHERE ci.id = ?').get(p.contrato_item_id) : null;
  if (item?.recorrente && item.recorrencia_dias) agendarRecompra(c, item.nome, item.recorrencia_dias, base, { processoId: p.id, chave: `recompra:${p.id}` });
}

function agendarRecompra(c, nome, dias, base, { processoId = null, contratoId = null, chave }) {
  agendarPosVenda({
    clienteId: c.id,
    processoId,
    contratoId,
    tipo: 'recompra',
    titulo: `再次推荐：${nome}`,
    data: somarCorridos(base, dias),
    mensagem: `您好 ${primeiro(c.name)}！距上次购买${nome}已有一段时间了，需要我们准备下一次吗？`,
    origem: 'recorrente',
    chave,
  });
  if (!c.frequencia_dias) db.prepare('UPDATE contacts SET frequencia_dias = ? WHERE id = ?').run(dias, c.id);
}

function aoCriarContrato(contratoId) {
  const ctr = db.prepare('SELECT * FROM fin_contracts WHERE id = ?').get(contratoId);
  if (!ctr?.contact_id) return;
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(ctr.contact_id);
  // Itens recorrentes que não abrem processo: a recompra conta da venda.
  const itens = db.prepare('SELECT ci.id, ci.nome, pr.recorrente, pr.recorrencia_dias, pr.processo_modelo_id FROM contrato_itens ci LEFT JOIN products pr ON pr.id = ci.product_id WHERE ci.contrato_id = ?').all(ctr.id);
  for (const i of itens) {
    if (i.recorrente && i.recorrencia_dias && !i.processo_modelo_id) agendarRecompra(c, i.nome, i.recorrencia_dias, localDate(), { contratoId: ctr.id, chave: `recompra:${i.id}` });
  }
}

// ── renovação e reajuste ────────────────────────────────────────────────
const SERIES_BCB = { ipca: 433, igpm: 189, inpc: 188 };
const cacheIndice = new Map();
function qualIndice(texto) {
  const t = String(texto || '').toLowerCase().replace(/[^a-z0-9.,%]/g, '');
  if (!t) return null;
  if (t.includes('ipca')) return { tipo: 'ipca', nome: 'IPCA' };
  if (t.includes('igp')) return { tipo: 'igpm', nome: 'IGP-M' };
  if (t.includes('inpc')) return { tipo: 'inpc', nome: 'INPC' };
  const n = Number(t.replace('%', '').replace(',', '.'));
  if (Number.isFinite(n) && n >= 0 && n <= 100) return { tipo: 'fixo', nome: `固定 ${String(n).replace('.', ',')}%`, pct: n };
  return null;
}

/** Variação acumulada dos últimos 12 meses (Banco Central, SGS). null se não conseguiu. */
export async function indiceAcumulado(tipo) {
  if (!SERIES_BCB[tipo] || process.env.NODE_ENV === 'test') return null;
  const c = cacheIndice.get(tipo);
  if (c && Date.now() - c.em < 12 * 3600_000) return c.pct;
  try {
    const ctl = AbortSignal.timeout(8000);
    const r = await fetch(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${SERIES_BCB[tipo]}/dados/ultimos/12?formato=json`, { signal: ctl, headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    const dados = await r.json();
    if (!Array.isArray(dados) || dados.length < 12) return null;
    const fator = dados.reduce((f, x) => f * (1 + Number(String(x.valor).replace(',', '.')) / 100), 1);
    const pct = Math.round((fator - 1) * 10000) / 100;
    if (!Number.isFinite(pct)) return null;
    cacheIndice.set(tipo, { pct, em: Date.now() });
    return pct;
  } catch {
    return null;
  }
}

/** Cria a tarefa de renovação de um contrato (com o reajuste do índice). `agora`: na data de hoje. */
export async function tarefaDeRenovacao(ctr, { agora = false } = {}) {
  const hoje = localDate();
  const antecedencia = Number(lerAjuste('carteira.renovacao_dias'));
  const chave = `renovacao:${ctr.id}:${ctr.end_date || 'sem-fim'}`;
  const existente = db.prepare('SELECT * FROM pos_venda WHERE chave = ?').get(chave);
  if (existente) return { pv: formatarPV(existente), nova: false };
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(ctr.contact_id);
  if (!c) throw erro(400, '该合同没有关联客户。');
  const valorCents = Number(ctr.recurring_cents || 0) > 0 ? Number(ctr.recurring_cents) : Number(ctr.total_cents || 0);
  const ind = qualIndice(ctr.readjustment_index);
  let pct = null;
  if (ind?.tipo === 'fixo') pct = ind.pct;
  else if (ind) pct = await indiceAcumulado(ind.tipo);
  const novoCents = pct !== null ? Math.round(valorCents * (1 + pct / 100)) : valorCents;
  const vence = ctr.end_date ? `（到期 ${dataBr(ctr.end_date)}）` : '';
  const pv = agendarPosVenda({
    clienteId: c.id,
    contratoId: ctr.id,
    tipo: 'renovacao',
    titulo: `续约：${ctr.title}${vence}`,
    data: agora || !ctr.end_date || somarCorridos(ctr.end_date, -antecedencia) < hoje ? hoje : somarCorridos(ctr.end_date, -antecedencia),
    mensagem: `您好 ${primeiro(c.name)}！${ctr.end_date ? `您的合同“${ctr.title}”将于 ${dataBr(ctr.end_date)} 到期。` : `关于合同“${ctr.title}”：`}要续约吗？${pct !== null && pct > 0 ? ` 按 ${ind.nome} 调整 ${String(pct).replace('.', ',')}% 后，新金额为 ${reais(novoCents)}。` : ''}`,
    dados: { valorCents, indice: ind?.nome || null, pct, novoCents, fim: ctr.end_date, periodicidade: ctr.periodicity, autoRenova: Boolean(ctr.auto_renew) },
    origem: 'contrato',
    chave,
  });
  if (pv) {
    if (ctr.status === 'active') db.prepare("UPDATE fin_contracts SET status = 'expiring', updated_at = ? WHERE id = ?").run(new Date().toISOString(), ctr.id);
    criarAviso({ chave: `renovacao-aviso:${ctr.id}:${ctr.end_date}`, tipo: 'renovacao', titulo: `续约：${c.name}`, texto: `“${ctr.title}”${ctr.end_date ? ` 将于 ${dataBr(ctr.end_date)} 到期` : ''}。${pct !== null ? `${ind.nome} 调整：${String(pct).replace('.', ',')}% → ${reais(novoCents)}。` : ind ? `未能获取 ${ind.nome}：请核对调价。` : '合同未设置调价指数。'}`, clienteId: c.id, responsavelId: c.vendedor_id || null });
  }
  return { pv, nova: Boolean(pv) };
}

export async function verificarRenovacoes() {
  const hoje = localDate();
  const antecedencia = Number(lerAjuste('carteira.renovacao_dias'));
  const lista = db
    .prepare("SELECT * FROM fin_contracts WHERE kind = 'client' AND contact_id IS NOT NULL AND status IN ('active','expiring') AND end_date != '' AND end_date <= ? AND end_date >= ?")
    .all(somarCorridos(hoje, antecedencia), somarCorridos(hoje, -30));
  let n = 0;
  for (const ctr of lista) {
    const c = db.prepare('SELECT ciclo FROM contacts WHERE id = ?').get(ctr.contact_id);
    if (!c || c.ciclo === 'perdido') continue;
    if ((await tarefaDeRenovacao(ctr)).nova) n += 1;
  }
  return n;
}

/** Renovar agora, pela tela do contrato: tarefa de renovação + proposta em rascunho. */
export async function renovarContratoAgora(contratoId, autor = {}) {
  const ctr = db.prepare("SELECT * FROM fin_contracts WHERE id = ? AND kind = 'client'").get(String(contratoId || ''));
  if (!ctr) throw erro(404, '未找到合同。');
  if (ctr.status === 'canceled') throw erro(409, '已终止的合同无法续约：请新建提案。');
  const { pv } = await tarefaDeRenovacao(ctr, { agora: true });
  return gerarPropostaDeRenovacao(pv.id, autor);
}

/** Abre a proposta de renovação (rascunho) com o valor reajustado. */
export function gerarPropostaDeRenovacao(pvId, autor = {}) {
  const r = lerPV(pvId);
  if (r.tipo !== 'renovacao' || !r.contrato_id) throw erro(400, '只有续约任务可生成提案。');
  if (r.proposta_id) return { propostaId: r.proposta_id, jaExistia: true };
  const ctr = db.prepare('SELECT * FROM fin_contracts WHERE id = ?').get(r.contrato_id);
  const d = parse(r.dados_json, {});
  const id = uid('prop');
  const titulo = `续约：${ctr.title}`.slice(0, 200);
  const texto = [`合同“${ctr.title}”续约（有效期至 ${dataBr(ctr.end_date)}）。`, d.pct !== null && d.pct !== undefined ? `按 ${d.indice} 调整 ${String(d.pct).replace('.', ',')}%（从 ${reais(d.valorCents)} 调整为 ${reais(d.novoCents)}）。` : '金额不变。'].join('\n\n');
  db.prepare("INSERT INTO proposals (id, contact_id, product_id, doc_type, title, amount, content_md, status, created_at) VALUES (?, ?, NULL, 'proposta', ?, ?, ?, 'draft', ?)").run(id, r.cliente_id, titulo, (d.novoCents || d.valorCents || 0) / 100, texto, new Date().toISOString());
  try {
    salvarItens(id, [{ nome: ctr.title, descricao: `续约${d.periodicidade && d.periodicidade !== 'once' ? `（${d.periodicidade}）` : ''}`, quantidade: 1, preco_unit_cents: d.novoCents || d.valorCents || 0 }], autor);
  } catch (e) {
    db.prepare('DELETE FROM proposals WHERE id = ?').run(id);
    throw e;
  }
  db.prepare('UPDATE pos_venda SET proposta_id = ? WHERE id = ?').run(id, r.id);
  aoCriarProposta(id, autor);
  ligar({ origem: { tipo: 'contrato', id: ctr.id }, destino: { tipo: 'proposta', id }, relacao: 'renovacao', autor });
  registrarEvento({ clienteId: r.cliente_id, entidade: { tipo: 'proposta', id }, tipo: 'renovacao.proposta', resumo: `已创建续约提案：${titulo}（${reais(d.novoCents || d.valorCents)}）`, autor });
  return { propostaId: id };
}

// ── avisos do dia ────────────────────────────────────────────────────────
export function avisarPosVendaDoDia() {
  const hoje = localDate();
  let n = 0;
  for (const r of db.prepare("SELECT * FROM pos_venda WHERE status = 'aberto' AND data <= ?").all(hoje)) {
    const c = db.prepare('SELECT name, vendedor_id FROM contacts WHERE id = ?').get(r.cliente_id);
    criarAviso({ chave: `posvenda:${r.id}:${r.data}`, tipo: 'pos_venda', titulo: `${TIPOS_POS_VENDA[r.tipo] || '售后'}：${c?.name}`, texto: `${r.titulo}${r.data < hoje ? `（原定 ${dataBr(r.data)}）` : ''}`, clienteId: r.cliente_id, processoId: r.processo_id, responsavelId: c?.vendedor_id || null });
    n += 1;
  }
  return n;
}

// ── listas ───────────────────────────────────────────────────────────────
export function carteira({ vendedorId = null, semDono = false } = {}) {
  recalcularCarteira();
  const hoje = localDate();
  const filtro = semDono ? 'WHERE c.vendedor_id IS NULL' : vendedorId ? 'WHERE c.vendedor_id = ?' : '';
  const args = vendedorId && !semDono ? [vendedorId] : [];
  const clientes = db
    .prepare(`SELECT c.id, c.name, c.phone, c.ciclo, c.ciclo_motivo, c.vendedor_id, c.vendedor_nome, c.frequencia_dias, c.ultima_compra_em, c.last_message_at FROM contacts c ${filtro} ORDER BY c.name LIMIT 5000`)
    .all(...args)
    .map((c) => ({
      id: c.id,
      nome: c.name,
      telefone: c.phone,
      ciclo: c.ciclo,
      cicloMotivo: c.ciclo_motivo,
      vendedorId: c.vendedor_id,
      vendedor: c.vendedor_nome,
      frequenciaDias: c.frequencia_dias,
      ultimaCompra: c.ultima_compra_em,
      proximaCompra: c.frequencia_dias && c.ultima_compra_em ? somarCorridos(c.ultima_compra_em, c.frequencia_dias) : null,
      ultimaConversa: c.last_message_at,
    }));
  const ids = new Set(clientes.map((c) => c.id));
  const resumo = Object.fromEntries(Object.keys(CICLOS).map((k) => [k, clientes.filter((c) => c.ciclo === k).length]));
  const posVenda = db
    .prepare("SELECT * FROM pos_venda WHERE status = 'aberto' AND data <= ? ORDER BY data LIMIT 500")
    .all(somarCorridos(hoje, 14))
    .filter((r) => ids.has(r.cliente_id))
    .map(formatarPV);
  const reativacao = clientes
    .filter((c) => c.ciclo === 'inativo' || (c.ciclo === 'em_risco' && /recompra/.test(c.cicloMotivo)))
    .sort((a, b) => String(a.ultimaCompra || '').localeCompare(String(b.ultimaCompra || '')));
  return {
    resumo: { ...resumo, semDono: db.prepare('SELECT COUNT(*) n FROM contacts WHERE vendedor_id IS NULL').get().n },
    clientes,
    posVenda,
    reativacao,
    emRisco: clientes.filter((c) => c.ciclo === 'em_risco'),
  };
}

export function carteiraDoCliente(clienteId) {
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(clienteId);
  if (!c) throw erro(404, '未找到客户。');
  atualizarCiclo(c.id);
  const a = db.prepare('SELECT * FROM contacts WHERE id = ?').get(c.id);
  return {
    vendedorId: a.vendedor_id,
    vendedor: a.vendedor_nome,
    ciclo: a.ciclo,
    cicloNome: CICLOS[a.ciclo],
    cicloMotivo: a.ciclo_motivo,
    frequenciaDias: a.frequencia_dias,
    ultimaCompra: a.ultima_compra_em,
    proximaCompra: a.frequencia_dias && a.ultima_compra_em ? somarCorridos(a.ultima_compra_em, a.frequencia_dias) : null,
    posVenda: db.prepare("SELECT * FROM pos_venda WHERE cliente_id = ? AND (status = 'aberto' OR feito_em >= ?) ORDER BY status = 'aberto' DESC, data LIMIT 30").all(c.id, somarCorridos(localDate(), -60)).map(formatarPV),
    vendedores: vendedores(),
    motivosPerda: MOTIVOS_PERDA,
    tipos: TIPOS_POS_VENDA,
  };
}

// ── reações e rodada ─────────────────────────────────────────────────────
aoRegistrarEvento((ev) => {
  const tipos = ['contrato.criado', 'proposta.aceita', 'processo.criado', 'processo.concluido', 'processo.cancelado', 'avaliacao.respondida', 'etapa.concluida'];
  if (!tipos.includes(ev.tipo) || !ev.clienteId) return;
  const unidade = unidadeAtualId();
  setImmediate(() =>
    naUnidade(unidade, () => {
      try {
        // Quem fechou a venda vira o dono, se o cliente ainda não tem.
        if ((ev.tipo === 'proposta.aceita' || ev.tipo === 'contrato.criado') && ev.autor?.autorId) {
          const c = db.prepare('SELECT vendedor_id FROM contacts WHERE id = ?').get(ev.clienteId);
          if (c && !c.vendedor_id && vendedores().some((v) => v.id === ev.autor.autorId)) definirVendedor(ev.clienteId, ev.autor.autorId, '成交', SISTEMA);
        }
        if (ev.tipo === 'contrato.criado' && ev.entidade?.id) aoCriarContrato(ev.entidade.id);
        if (ev.tipo === 'processo.concluido' && ev.entidade?.id) aoConcluirProcesso(ev.entidade.id);
        atualizarCiclo(ev.clienteId);
      } catch (e) {
        console.warn('[carteira]', ev.tipo, e.message);
      }
    })
  );
});

export async function rodarCarteira() {
  recalcularCarteira({ forcar: true });
  await verificarRenovacoes();
  avisarPosVendaDoDia();
  try {
    apurarComissoes();
  } catch (e) {
    console.warn('[comissoes]', e.message);
  }
}

export function iniciarRodadaDaCarteira() {
  if (process.env.NODE_ENV === 'test') return;
  const rodar = async () => {
    for (const id of idsDasUnidadesAtivas()) await naUnidade(id, () => rodarCarteira()).catch((e) => console.warn('[carteira] unidade', id, e.message));
  };
  setTimeout(rodar, 120_000).unref?.();
  setInterval(rodar, 3 * 3600_000).unref?.();
}

// ── rotas ────────────────────────────────────────────────────────────────
export function registerCarteiraRoutes(app) {
  const responder = async (res, fn, status = 200) => {
    try {
      res.status(status).json(await fn());
    } catch (e) {
      res.status(e.statusCode || 500).json({ error: e.message || '客户池操作失败。' });
    }
  };
  const eu = (req) => (req.authType === 'session' ? req.authUser?.id : null);

  app.get('/api/carteira', (req, res) =>
    responder(res, () => {
      const todos = podeVerTodaCarteira(req);
      const pedido = String(req.query.vendedor || (todos ? 'todos' : 'eu'));
      // Quem não vê a carteira toda só vê a própria (R-CLI-32).
      const vendedorId = !todos ? eu(req) : pedido === 'eu' ? eu(req) : pedido === 'todos' || pedido === 'sem_dono' ? null : pedido;
      return { ...carteira({ vendedorId, semDono: todos && pedido === 'sem_dono' }), podeVerTodos: todos, vendedor: !todos ? 'eu' : pedido, vendedores: vendedores(), ciclos: CICLOS };
    })
  );
  app.post('/api/carteira/recalcular', (req, res) => responder(res, async () => ({ clientes: recalcularCarteira({ forcar: true }), renovacoes: await verificarRenovacoes(), avisos: avisarPosVendaDoDia() })));
  app.post('/api/carteira/transferir', (req, res) =>
    responder(res, () => {
      if (!podeVerTodaCarteira(req)) throw erro(403, '仅团队管理员可转移客户池。');
      return transferirCarteira(req.body?.de, req.body?.para, req.body?.motivo, autorDaRequisicao(req));
    })
  );

  app.get('/api/contacts/:id/carteira', (req, res) => responder(res, () => carteiraDoCliente(req.params.id)));
  app.post('/api/contacts/:id/vendedor', (req, res) => responder(res, () => (definirVendedor(req.params.id, req.body?.vendedor_id, req.body?.motivo, autorDaRequisicao(req)), carteiraDoCliente(req.params.id))));
  app.post('/api/contacts/:id/frequencia', (req, res) => responder(res, () => (definirFrequencia(req.params.id, req.body?.dias ?? null, autorDaRequisicao(req)), carteiraDoCliente(req.params.id))));
  app.post('/api/contacts/:id/perdido', (req, res) => responder(res, () => (marcarPerdido(req.params.id, req.body || {}, autorDaRequisicao(req)), carteiraDoCliente(req.params.id))));
  app.post('/api/contacts/:id/reativar', (req, res) => responder(res, () => (reativarCliente(req.params.id, autorDaRequisicao(req)), carteiraDoCliente(req.params.id))));

  app.post('/api/pos-venda', (req, res) =>
    responder(res, () => {
      const b = req.body || {};
      const pv = agendarPosVenda({ clienteId: b.cliente_id, tipo: b.tipo, titulo: b.titulo, data: b.data, mensagem: b.mensagem, origem: 'manual' }, autorDaRequisicao(req));
      return pv;
    }, 201)
  );
  app.post('/api/pos-venda/:id/feito', (req, res) => responder(res, () => concluirPosVenda(req.params.id, req.body || {}, autorDaRequisicao(req))));
  app.post('/api/pos-venda/:id/mandar', (req, res) => responder(res, () => mandarPosVenda(req.params.id, req.body || {}, autorDaRequisicao(req))));
  app.post('/api/pos-venda/:id/adiar', (req, res) => responder(res, () => adiarPosVenda(req.params.id, req.body || {}, autorDaRequisicao(req))));
  app.post('/api/pos-venda/:id/cancelar', (req, res) => responder(res, () => cancelarPosVenda(req.params.id, req.body || {}, autorDaRequisicao(req))));
  app.post('/api/contratos/:id/renovar', async (req, res) => {
    try {
      res.json(await renovarContratoAgora(req.params.id, autorDaRequisicao(req)));
    } catch (e) {
      res.status(e.statusCode || 500).json({ error: e.message || '续约失败。' });
    }
  });
  app.post('/api/pos-venda/:id/renovar', (req, res) => responder(res, () => gerarPropostaDeRenovacao(req.params.id, autorDaRequisicao(req))));

  app.get('/api/processos/modelos/:id/pos-venda', (req, res) => responder(res, () => ({ itens: lerPosVendaDoModelo(req.params.id), tipos: TIPOS_POS_VENDA })));
  app.put('/api/processos/modelos/:id/pos-venda', (req, res) => responder(res, () => ({ itens: salvarPosVendaDoModelo(req.params.id, req.body?.itens), tipos: TIPOS_POS_VENDA })));
}
