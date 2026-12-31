// Central de gestão (V2, Fase 6).
//
// As visões do dono e do gestor, de uma unidade ou somando todas as que a pessoa abre:
//   executiva, operacional (com gargalos), contratual, equipes, financeira, qualidade e carteira.
// Regra: a Central não só soma, ela investiga. Todo número vem com a lista de origem, e cada item
// tem um "ir" (cliente ou processo) para abrir a ficha. Cada visão só vem para quem tem o módulo do
// cargo naquela unidade (o servidor corta; a tela só esconde o que veio vazio).
//
// "Perguntar à Central": a pergunta em português vai para a IA com os números e as listas (com ids);
// a resposta cita a origem como [[processo:ID]] ou [[cliente:ID]], que a tela vira link. Sem IA
// configurada, responde por regras (atrasos, travas, margem, renovações, risco).
import { db, localDate, naUnidade, unidadeAtualId } from './db.mjs';
import { ehDono, obterUnidade, unidadesPermitidas } from './rede.mjs';
import { permissoesNaUnidade, pode, temEspecial } from './permissoes.mjs';
import { pessoasNoAlcanceDe } from './alcance.mjs';
import { unidadeFormatada } from './mapa.mjs';
import { listarProcessos, lerProcesso } from './processos.mjs';
import { dinheiroDoProcesso } from './recursos.mjs';
import { somarCorridos } from './calendario.mjs';
import { perguntarIA, montarModelos } from './ia-v2.mjs';
import { horasDaSemanaPorPessoa } from './horas.mjs';

const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const reais = (c) => (Number(c || 0) / 100).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
const diasEntre = (a, b) => Math.round((Date.parse(`${String(b).slice(0, 10)}T12:00:00Z`) - Date.parse(`${String(a).slice(0, 10)}T12:00:00Z`)) / 86400000);
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const pctBr = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
const erro = (status, msg) => Object.assign(new Error(msg), { statusCode: status });
const temTabela = (nome) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nome));

// ── por unidade ──────────────────────────────────────────────────────────
// Filtro por pessoas: null = todos; senão a lista de ids (a pessoa escolhida e/ou o alcance do cargo).
const marcas = (R) => R.map(() => '?').join(', ');

function operacional(processos, { responsavelId: R }) {
  const hoje = localDate();
  const em7 = somarCorridos(hoje, 7);
  const lista = R ? processos.filter((p) => R.includes(p.responsavelId) || p.etapasResp?.some((x) => R.includes(x))) : processos;
  const ir = (p) => ({ tipo: 'processo', id: p.id, clienteId: p.clienteId });
  const linha = (p, texto) => ({ ir: ir(p), titulo: `${p.numero} · ${p.titulo}`, cliente: p.cliente, responsavel: p.responsavel, texto });
  const atrasados = lista.filter((p) => p.saude === 'atrasado').map((p) => linha(p, p.atrasadas.length ? `${p.atrasadas[0].nome}：比计划晚 ${p.atrasadas[0].dias} 天` : '已超过承诺日期'));
  const emRisco = lista.filter((p) => p.saude === 'em_risco').map((p) => linha(p, p.falta.proxima ? `下一项：${p.falta.proxima.nome}（${dataBr(p.falta.proxima.prevista)}）` : '余量不足'));
  const travas = lista.flatMap((p) => p.travas.map((t) => ({ ...linha(p, `${t.etapa}：${t.tipoNome}${t.dias ? ` 已 ${t.dias} 天` : ' 自今天起'}：${t.motivo}`), tipo: t.tipo, dias: t.dias })));
  const esperandoCliente = travas.filter((t) => t.tipo === 'cliente');
  const travados = travas.filter((t) => t.tipo !== 'cliente');
  const entregasSemana = lista
    .flatMap((p) => p.etapas.filter((e) => !['concluida', 'pulada'].includes(e.status) && e.fim && e.fim >= hoje && e.fim <= em7).map((e) => ({ ...linha(p, `${e.nome} 截至 ${dataBr(e.fim)}`), data: e.fim })))
    .sort((a, b) => a.data.localeCompare(b.data));

  // Gargalos: em qual etapa (de qual modelo) o trabalho mais atrasa ou trava, olhando abertos e os
  // concluídos dos últimos 180 dias (a etapa terminou depois do previsto).
  const desde = somarCorridos(hoje, -180);
  const rows = db
    .prepare(
      `SELECT e.nome etapa, e.status, e.data_prevista, e.data_planejada, e.concluida_em, e.bloqueio_tipo, p.id pid, p.numero, p.titulo, p.cliente_id, COALESCE(m.nome, '无模板') modelo
       FROM processo_etapas e JOIN processos p ON p.id = e.processo_id LEFT JOIN processo_modelos m ON m.id = p.modelo_id
       WHERE p.status != 'cancelado' AND (p.status != 'concluido' OR p.concluido_em >= ?) ${R ? `AND (e.responsavel_id IN (${marcas(R)}) OR p.responsavel_id IN (${marcas(R)}))` : ''}`
    )
    .all(...[desde, ...(R ? [...R, ...R] : [])]);
  const mapa = new Map();
  for (const r of rows) {
    const chave = `${r.modelo}›${r.etapa}`;
    const g = mapa.get(chave) || { modelo: r.modelo, etapa: r.etapa, vezes: 0, atrasos: 0, diasAtraso: 0, travas: 0, exemplos: [] };
    g.vezes += 1;
    let dias = 0;
    if (r.status === 'concluida' && r.concluida_em && r.data_planejada) dias = Math.max(0, diasEntre(r.data_planejada, r.concluida_em));
    else if (!['concluida', 'pulada'].includes(r.status) && r.data_prevista && r.data_prevista < hoje) dias = diasEntre(r.data_prevista, hoje);
    if (dias > 0) {
      g.atrasos += 1;
      g.diasAtraso += dias;
    }
    if (r.status === 'bloqueada') g.travas += 1;
    if ((dias > 0 || r.status === 'bloqueada') && g.exemplos.length < 5) g.exemplos.push({ ir: { tipo: 'processo', id: r.pid, clienteId: r.cliente_id }, titulo: `${r.numero} · ${r.titulo}`, texto: r.status === 'bloqueada' ? `已卡住（${r.bloqueio_tipo}）` : `逾期 ${dias} 天` });
    mapa.set(chave, g);
  }
  const gargalos = [...mapa.values()]
    .filter((g) => g.atrasos || g.travas)
    .map((g) => ({ ...g, mediaDias: g.atrasos ? Math.round((g.diasAtraso / g.atrasos) * 10) / 10 : 0, taxa: pct(g.atrasos + g.travas, g.vezes) }))
    .sort((a, b) => b.atrasos + b.travas - (a.atrasos + a.travas) || b.diasAtraso - a.diasAtraso)
    .slice(0, 8);

  return {
    numeros: { ativos: lista.length, emDia: lista.filter((p) => p.saude === 'em_dia').length, emRisco: emRisco.length, atrasados: atrasados.length, travados: travados.length, esperandoCliente: esperandoCliente.length, entregasSemana: entregasSemana.length },
    listas: { atrasados, emRisco, travados, esperandoCliente, entregasSemana },
    gargalos,
  };
}

function equipes(processos, { responsavelId: R }) {
  const hoje = localDate();
  const pessoas = new Map();
  const etapas = db
    .prepare(
      `SELECT e.responsavel_id, e.responsavel_nome, e.status, e.data_prevista, e.nome, p.id pid, p.numero, p.titulo, p.cliente_id, p.responsavel_id prid, p.responsavel_nome prnome
       FROM processo_etapas e JOIN processos p ON p.id = e.processo_id
       WHERE p.status IN ('planejado','execucao','pausado') AND e.status IN ('nao_iniciada','andamento','bloqueada')`
    )
    .all();
  for (const e of etapas) {
    const id = e.responsavel_id || e.prid || 'ninguem';
    const nome = e.responsavel_id ? e.responsavel_nome : e.prid ? e.prnome : '无负责人';
    if (R && !R.includes(id)) continue;
    const x = pessoas.get(id) || { id, nome, abertas: 0, andamento: 0, atrasadas: 0, travadas: 0, processos: new Set(), itens: [] };
    x.abertas += 1;
    if (e.status === 'andamento') x.andamento += 1;
    if (e.status === 'bloqueada') x.travadas += 1;
    const atrasada = e.status !== 'bloqueada' && e.data_prevista && e.data_prevista < hoje;
    if (atrasada) x.atrasadas += 1;
    x.processos.add(e.pid);
    if ((atrasada || e.status === 'andamento') && x.itens.length < 8) x.itens.push({ ir: { tipo: 'processo', id: e.pid, clienteId: e.cliente_id }, titulo: `${e.numero} · ${e.nome}`, texto: atrasada ? `已逾期 ${diasEntre(e.data_prevista, hoje)} 天` : `进行中，计划 ${dataBr(e.data_prevista)}` });
    pessoas.set(id, x);
  }
  // Horas e extras da semana (apontamentos desta unidade).
  for (const h of horasDaSemanaPorPessoa()) {
    if (R && !R.includes(h.id)) continue;
    const x = pessoas.get(h.id) || { id: h.id, nome: h.nome, abertas: 0, andamento: 0, atrasadas: 0, travadas: 0, processos: new Set(), itens: [] };
    x.horasSemana = h.minutos;
    x.extrasSemana = h.extra;
    pessoas.set(h.id, x);
  }
  const lista = [...pessoas.values()].map((x) => ({ ...x, horasSemana: x.horasSemana || 0, extrasSemana: x.extrasSemana || 0, processos: x.processos.size })).sort((a, b) => b.atrasadas - a.atrasadas || b.abertas - a.abertas);
  const agenda = db
    .prepare("SELECT m.id, m.title, m.scheduled_at, m.contact_id, c.name FROM meetings m LEFT JOIN contacts c ON c.id = m.contact_id WHERE m.status = 'scheduled' AND substr(m.scheduled_at, 1, 10) = ? ORDER BY m.scheduled_at LIMIT 50")
    .all(hoje)
    .map((m) => ({ ir: { tipo: 'cliente', id: m.contact_id }, titulo: m.title, cliente: m.name || '', texto: new Date(m.scheduled_at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai' }) }));
  void processos;
  return { pessoas: lista, agendaHoje: agenda, numeros: { horasSemana: lista.reduce((t, p) => t + p.horasSemana, 0), extrasSemana: lista.reduce((t, p) => t + p.extrasSemana, 0), pessoas: lista.filter((p) => p.id !== 'ninguem').length, comAtraso: lista.filter((p) => p.atrasadas).length, semResponsavel: pessoas.get('ninguem')?.abertas || 0, reunioesHoje: agenda.length } };
}

function contratual({ vendedores = null } = {}) {
  const hoje = localDate();
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  const contratos = db
    .prepare("SELECT c.*, ct.name cliente, ct.vendedor_id cliente_vendedor FROM fin_contracts c LEFT JOIN contacts ct ON ct.id = c.contact_id WHERE c.kind = 'client' AND c.status NOT IN ('draft','canceled')")
    .all()
    // Alcance do cargo: só os contratos dele (ou da equipe), pelo vendedor do contrato ou do cliente.
    .filter((c) => !vendedores || vendedores.includes(c.vendedor_id) || vendedores.includes(c.cliente_vendedor));
  const vigentes = contratos.filter((c) => ['active', 'expiring'].includes(c.status) && (!c.end_date || c.end_date >= hoje));
  const emExecucao = new Set(db.prepare("SELECT DISTINCT contrato_id FROM processos WHERE status IN ('planejado','execucao','pausado') AND contrato_id IS NOT NULL").all().map((r) => r.contrato_id));
  const vencendo = vigentes
    .filter((c) => c.end_date && c.end_date <= somarCorridos(hoje, 60))
    .sort((a, b) => a.end_date.localeCompare(b.end_date))
    .map((c) => ({ ir: { tipo: 'cliente', id: c.contact_id }, titulo: c.title, cliente: c.cliente || '', texto: `到期 ${dataBr(c.end_date)}${c.readjustment_index ? ` · 调价 ${c.readjustment_index}` : ''}` }));
  const devedores = db
    .prepare(
      `SELECT f.contact_id, ct.name, SUM(f.amount_cents - f.discount_cents - f.paid_cents) v, MIN(f.due_date) desde, COUNT(*) n
       FROM fin_entries f LEFT JOIN contacts ct ON ct.id = f.contact_id
       WHERE f.entry_type = 'income' AND f.status IN ('pending','overdue','partial') AND f.due_date < ? AND f.contact_id IS NOT NULL
       GROUP BY f.contact_id ORDER BY v DESC LIMIT 50`
    )
    .all(hoje);
  const inadimplentes = devedores.map((d) => ({ ir: { tipo: 'cliente', id: d.contact_id }, titulo: d.name || '客户', texto: `${reais(d.v)}，共 ${d.n} 期，最早一期于 ${dataBr(d.desde)} 到期（已 ${diasEntre(d.desde, hoje)} 天）`, valorCents: d.v }));
  const mudancas = temTabela('negociacoes')
    ? db
        .prepare("SELECT n.*, ct.name cliente FROM negociacoes n LEFT JOIN contacts ct ON ct.id = n.cliente_id WHERE n.status = 'aceita' AND n.decidida_em >= ? ORDER BY n.decidida_em DESC LIMIT 50")
        .all(inicioMes)
        .map((n) => ({ ir: n.processo_id ? { tipo: 'processo', id: n.processo_id, clienteId: n.cliente_id } : { tipo: 'cliente', id: n.cliente_id }, titulo: `${n.numero} · ${n.titulo}`, cliente: n.cliente || '', texto: n.valor_cents ? `${n.valor_cents > 0 ? '+' : ''}${reais(n.valor_cents)}` : '无金额' }))
    : [];
  const aRenovar = temTabela('pos_venda')
    ? db
        .prepare("SELECT pv.*, ct.name cliente FROM pos_venda pv LEFT JOIN contacts ct ON ct.id = pv.cliente_id WHERE pv.tipo = 'renovacao' AND pv.status = 'aberto' ORDER BY pv.data LIMIT 50")
        .all()
        .map((r) => ({ ir: { tipo: 'cliente', id: r.cliente_id }, titulo: r.titulo, cliente: r.cliente || '', texto: r.proposta_id ? '已创建续约提案' : `${dataBr(r.data)} 的任务` }))
    : [];
  return {
    numeros: { vigentes: vigentes.length, emExecucao: vigentes.filter((c) => emExecucao.has(c.id)).length, vencendo: vencendo.length, aRenovar: aRenovar.length, inadimplentes: inadimplentes.length, inadimplenciaCents: devedores.reduce((s, d) => s + Number(d.v || 0), 0), mudancasMes: mudancas.length },
    listas: { vencendo, aRenovar, inadimplentes, mudancas },
  };
}

function financeira() {
  const hoje = localDate();
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  const q = (sql, ...a) => Number(db.prepare(sql).get(...a)?.v || 0);
  const contratadoCents = q("SELECT COALESCE(SUM(total_cents), 0) v FROM fin_contracts WHERE kind = 'client' AND status IN ('active','expiring')");
  const recebidoMesCents = q("SELECT COALESCE(SUM(paid_cents - refunded_cents), 0) v FROM fin_entries WHERE entry_type = 'income' AND paid_at >= ? AND status != 'canceled'", inicioMes);
  const aReceberCents = q("SELECT COALESCE(SUM(amount_cents - discount_cents - paid_cents), 0) v FROM fin_entries WHERE entry_type = 'income' AND status IN ('pending','partial','overdue','planned')");
  const vencidoCents = q("SELECT COALESCE(SUM(amount_cents - discount_cents - paid_cents), 0) v FROM fin_entries WHERE entry_type = 'income' AND status IN ('pending','partial','overdue') AND due_date < ?", hoje);
  const planejadoCents = q("SELECT COALESCE(SUM(amount_cents - discount_cents - paid_cents), 0) v FROM fin_entries WHERE entry_type = 'income' AND status = 'planned'");
  const mrrCents = db
    .prepare("SELECT periodicity, recurring_cents FROM fin_contracts WHERE kind = 'client' AND status IN ('active','expiring') AND periodicity != 'once' AND (end_date = '' OR end_date >= ?)")
    .all(hoje)
    .reduce((s, c) => s + Math.round(Number(c.recurring_cents || 0) / ({ monthly: 1, quarterly: 3, yearly: 12 }[c.periodicity] || 1)), 0);

  // Margem por processo: abertos e concluídos nos últimos 90 dias (até 120).
  const procs = db
    .prepare("SELECT id, numero, titulo, cliente_id FROM processos WHERE status IN ('planejado','execucao','pausado') OR (status = 'concluido' AND concluido_em >= ?) ORDER BY criado_em DESC LIMIT 120")
    .all(somarCorridos(hoje, -90));
  const margens = [];
  for (const p of procs) {
    try {
      const d = dinheiroDoProcesso(p.id);
      if (!d.vendidoCents) continue;
      margens.push({ ir: { tipo: 'processo', id: p.id, clienteId: p.cliente_id }, titulo: `${p.numero} · ${p.titulo}`, vendidoCents: d.vendidoCents, custoPrevistoCents: d.custoPrevistoCents ?? null, custoRealCents: d.custoRealCents, margemPct: d.margemPct, margemPrevistaPct: d.margemPrevistaPct ?? null, texto: `已售 ${reais(d.vendidoCents)} · 成本 ${reais(d.custoRealCents)} · 毛利率 ${pctBr(d.margemPct)}` });
    } catch {}
  }
  margens.sort((a, b) => (a.margemPct ?? 999) - (b.margemPct ?? 999));
  const vendidoSoma = margens.reduce((s, m) => s + m.vendidoCents, 0);
  const custoSoma = margens.reduce((s, m) => s + m.custoRealCents, 0);
  const custoPrevSoma = margens.reduce((s, m) => s + Number(m.custoPrevistoCents || 0), 0);

  // Fornecedores que mais atrasam: compras recebidas depois do previsto ou abertas com a data passada.
  let fornecedores = [];
  try {
    fornecedores = db
      .prepare(
        `SELECT s.id, s.name, COUNT(*) total,
                SUM(CASE WHEN po.previsto_em IS NOT NULL AND ((po.status = 'received' AND substr(po.received_at, 1, 10) > po.previsto_em) OR (po.status NOT IN ('received','canceled') AND po.previsto_em < ?)) THEN 1 ELSE 0 END) atrasos
         FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.status != 'canceled' AND po.created_at >= ? GROUP BY s.id ORDER BY atrasos DESC, total DESC LIMIT 10`
      )
      .all(hoje, somarCorridos(hoje, -180))
      .filter((f) => f.atrasos > 0)
      .map((f) => ({ ir: null, titulo: f.name, texto: `${f.total} 次采购中有 ${f.atrasos} 次逾期`, atrasos: f.atrasos, total: f.total }));
  } catch {}

  return {
    numeros: { contratadoCents, recebidoMesCents, aReceberCents, vencidoCents, planejadoCents, mrrCents, vendidoCents: vendidoSoma, custoRealCents: custoSoma, custoPrevistoCents: custoPrevSoma, processosComMargem: margens.length },
    listas: { margens: margens.slice(0, 30), fornecedores },
  };
}

function qualidade({ responsavelId: R }) {
  if (!temTabela('avaliacoes')) return { numeros: { respostas: 0 }, listas: { notasBaixas: [], retrabalho: [] }, porResponsavel: [] };
  const desde = somarCorridos(localDate(), -180);
  const notas = db
    .prepare(
      `SELECT a.tipo, a.nota, a.comentario, a.respondido_em, a.cliente_id, a.processo_id, ct.name cliente, p.numero, p.titulo, COALESCE(p.responsavel_nome, '') resp, p.responsavel_id rid
       FROM avaliacoes a LEFT JOIN contacts ct ON ct.id = a.cliente_id LEFT JOIN processos p ON p.id = a.processo_id
       WHERE a.nota IS NOT NULL AND a.respondido_em >= ?`
    )
    .all(desde)
    .filter((n) => !R || R.includes(n.rid));
  const entregas = notas.filter((n) => n.tipo !== 'nps');
  const nps = notas.filter((n) => n.tipo === 'nps');
  const prom = nps.filter((n) => n.nota >= 9).length;
  const det = nps.filter((n) => n.nota <= 6).length;
  const porResp = new Map();
  for (const n of notas) {
    const k = n.resp || '无负责人';
    const x = porResp.get(k) || { nome: k, soma: 0, n: 0, prom: 0, det: 0, nps: 0 };
    if (n.tipo === 'nps') {
      x.nps += 1;
      if (n.nota >= 9) x.prom += 1;
      if (n.nota <= 6) x.det += 1;
    } else {
      x.soma += n.nota;
      x.n += 1;
    }
    porResp.set(k, x);
  }
  const retrabalho = temTabela('validacoes')
    ? db
        .prepare(
          `SELECT v.processo_id, p.numero, p.titulo, p.cliente_id, MAX(v.rodada) rodadas, SUM(CASE WHEN v.decisao = 'ajuste' THEN 1 ELSE 0 END) ajustes
           FROM validacoes v JOIN processos p ON p.id = v.processo_id WHERE v.pedido_em >= ? ${R ? `AND p.responsavel_id IN (${marcas(R)})` : ''} GROUP BY v.processo_id ORDER BY ajustes DESC LIMIT 30`
        )
        .all(...[desde, ...(R || [])])
    : [];
  return {
    numeros: {
      respostas: notas.length,
      notaSoma: entregas.reduce((s, n) => s + n.nota, 0),
      notaN: entregas.length,
      npsProm: prom,
      npsDet: det,
      npsN: nps.length,
      ajustes: retrabalho.reduce((s, r) => s + Number(r.ajustes || 0), 0),
      processosValidados: retrabalho.length,
    },
    listas: {
      notasBaixas: notas
        .filter((n) => n.nota <= 6)
        .sort((a, b) => String(b.respondido_em).localeCompare(String(a.respondido_em)))
        .slice(0, 30)
        .map((n) => ({ ir: n.processo_id ? { tipo: 'processo', id: n.processo_id, clienteId: n.cliente_id } : { tipo: 'cliente', id: n.cliente_id }, titulo: `${n.cliente || '客户'}：评分 ${n.nota}（${n.tipo === 'nps' ? 'NPS' : '交付'}）`, texto: n.comentario ? `"${String(n.comentario).slice(0, 140)}"` : n.numero ? `${n.numero} · ${n.titulo}` : '' })),
      retrabalho: retrabalho.filter((r) => r.ajustes > 0).map((r) => ({ ir: { tipo: 'processo', id: r.processo_id, clienteId: r.cliente_id }, titulo: `${r.numero} · ${r.titulo}`, texto: `${r.ajustes} 次调整请求` })),
    },
    porResponsavel: [...porResp.values()].map((x) => ({ nome: x.nome, notaMedia: x.n ? Math.round((x.soma / x.n) * 10) / 10 : null, entregas: x.n, nps: x.nps ? Math.round(((x.prom - x.det) / x.nps) * 100) : null, respostasNps: x.nps })),
  };
}

function carteira({ soDe = null }) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('contacts') WHERE name = 'ciclo'").get()) return { numeros: {}, porVendedor: [], listas: { emRisco: [], posVendaAtrasado: [] } };
  const where = soDe ? `WHERE vendedor_id IN (${marcas(soDe)})` : '';
  const args = soDe ? [...soDe] : [];
  const linhas = db.prepare(`SELECT COALESCE(vendedor_nome, '') vendedor, vendedor_id, ciclo, COUNT(*) n FROM contacts ${where} GROUP BY vendedor_id, ciclo`).all(...args);
  const numeros = { lead: 0, ativo: 0, em_risco: 0, inativo: 0, perdido: 0, semDono: 0 };
  const vend = new Map();
  for (const l of linhas) {
    numeros[l.ciclo] = (numeros[l.ciclo] || 0) + l.n;
    if (!l.vendedor_id) numeros.semDono += l.n;
    const k = l.vendedor_id || 'sem';
    const x = vend.get(k) || { nome: l.vendedor_id ? l.vendedor || '—' : '无归属', lead: 0, ativo: 0, em_risco: 0, inativo: 0, perdido: 0 };
    x[l.ciclo] = (x[l.ciclo] || 0) + l.n;
    vend.set(k, x);
  }
  const hoje = localDate();
  const emRisco = db
    .prepare(`SELECT id, name, ciclo_motivo, vendedor_nome FROM contacts WHERE ciclo = 'em_risco' ${soDe ? `AND vendedor_id IN (${marcas(soDe)})` : ''} ORDER BY name LIMIT 50`)
    .all(...args)
    .map((c) => ({ ir: { tipo: 'cliente', id: c.id }, titulo: c.name, texto: `${c.ciclo_motivo}${c.vendedor_nome ? ` · ${c.vendedor_nome}` : ''}` }));
  const posVendaAtrasado = temTabela('pos_venda')
    ? db
        .prepare(`SELECT pv.*, c.name, c.vendedor_nome FROM pos_venda pv JOIN contacts c ON c.id = pv.cliente_id WHERE pv.status = 'aberto' AND pv.data < ? ${soDe ? `AND c.vendedor_id IN (${marcas(soDe)})` : ''} ORDER BY pv.data LIMIT 50`)
        .all(hoje, ...args)
        .map((r) => ({ ir: { tipo: 'cliente', id: r.cliente_id }, titulo: `${r.name}: ${r.titulo}`, texto: `原定 ${dataBr(r.data)}${r.vendedor_nome ? ` · ${r.vendedor_nome}` : ''}` }))
    : [];
  // Funil: propostas do mês e conversão.
  const inicioMes = `${hoje.slice(0, 7)}-01`;
  const prop = db.prepare("SELECT COUNT(*) n, SUM(CASE WHEN status = 'accepted' OR contrato_id IS NOT NULL THEN 1 ELSE 0 END) aceitas FROM proposals WHERE created_at >= ? AND doc_type = 'proposta'").get(inicioMes);
  return { numeros: { ...numeros, propostasMes: Number(prop?.n || 0), aceitasMes: Number(prop?.aceitas || 0), posVendaAtrasado: posVendaAtrasado.length }, porVendedor: [...vend.values()].sort((a, b) => b.ativo - a.ativo), listas: { emRisco, posVendaAtrasado } };
}

/** Todas as visões de uma unidade, cortadas pelo cargo (perm null = vê tudo). */
export function gestaoDaUnidade({ perm = null, userId = null, responsavelId = null } = {}) {
  const ver = (m) => !perm || pode(perm, m, 'ver');
  // Cargos 2.0: alcance do cargo em cada módulo (null = a unidade toda).
  const alcance = (m) => {
    if (!perm || !userId) return null;
    const set = pessoasNoAlcanceDe(userId, unidadeAtualId(), perm, m);
    return set ? [...set] : null;
  };
  // A pessoa escolhida no filtro, dentro do alcance (fora dele, não aparece ninguém).
  const comFiltro = (lista) => (!responsavelId ? lista : !lista || lista.includes(responsavelId) ? [responsavelId] : ['__ninguem__']);
  const out = {};
  if (ver('processos')) {
    const processos = listarProcessos();
    const R = comFiltro(alcance('processos'));
    out.operacional = operacional(processos, { responsavelId: R });
    out.equipes = equipes(processos, { responsavelId: R });
    out.qualidade = qualidade({ responsavelId: R });
  }
  if (ver('contratos')) out.contratual = contratual({ vendedores: alcance('contratos') });
  if (ver('financeiro')) out.financeira = financeira();
  if (ver('clientes')) {
    const todos = !perm || temEspecial(perm, 'ver_toda_carteira') || temEspecial(perm, 'gerenciar_equipe');
    out.carteira = carteira({ soDe: todos ? alcance('clientes') : [userId] });
  }
  return out;
}

// ── somar unidades ───────────────────────────────────────────────────────
const somaNumeros = (lista) => {
  const r = {};
  for (const n of lista) for (const [k, v] of Object.entries(n || {})) if (typeof v === 'number') r[k] = (r[k] || 0) + v;
  return r;
};
let variasUnidades = false;
const marcar = (itens, u) => (itens || []).map((i) => ({ ...i, unidadeId: u.id, ...(variasUnidades ? { unidade: u.nome } : {}) }));

export function juntar(porUnidade) {
  const visoes = ['operacional', 'equipes', 'contratual', 'financeira', 'qualidade', 'carteira'];
  variasUnidades = porUnidade.length > 1;
  const out = { unidades: porUnidade.map(({ u, v }) => ({ ...u, visoes: Object.keys(v) })) };
  for (const nome of visoes) {
    const comVisao = porUnidade.filter(({ v }) => v[nome]);
    if (!comVisao.length) continue;
    const listas = {};
    for (const { u, v } of comVisao) for (const [k, itens] of Object.entries(v[nome].listas || {})) listas[k] = [...(listas[k] || []), ...marcar(itens, u)];
    const x = { numeros: somaNumeros(comVisao.map(({ v }) => v[nome].numeros)), listas };
    if (nome === 'operacional') {
      const g = new Map();
      for (const { u, v } of comVisao)
        for (const item of v.operacional.gargalos) {
          const k = `${item.modelo}›${item.etapa}`;
          const a = g.get(k) || { ...item, vezes: 0, atrasos: 0, diasAtraso: 0, travas: 0, exemplos: [] };
          a.vezes += item.vezes;
          a.atrasos += item.atrasos;
          a.diasAtraso += item.diasAtraso;
          a.travas += item.travas;
          a.exemplos = [...a.exemplos, ...marcar(item.exemplos, u)].slice(0, 5);
          g.set(k, a);
        }
      x.gargalos = [...g.values()].map((a) => ({ ...a, mediaDias: a.atrasos ? Math.round((a.diasAtraso / a.atrasos) * 10) / 10 : 0, taxa: pct(a.atrasos + a.travas, a.vezes) })).sort((a, b) => b.atrasos + b.travas - (a.atrasos + a.travas)).slice(0, 8);
    }
    if (nome === 'equipes') {
      x.pessoas = comVisao.flatMap(({ u, v }) => v.equipes.pessoas.map((p) => ({ ...p, ...(variasUnidades ? { unidade: u.nome } : {}), itens: marcar(p.itens, u) })));
      x.listas.agendaHoje = comVisao.flatMap(({ u, v }) => marcar(v.equipes.agendaHoje, u));
    }
    if (nome === 'qualidade') {
      const n = x.numeros;
      n.notaMedia = n.notaN ? Math.round((n.notaSoma / n.notaN) * 10) / 10 : null;
      n.nps = n.npsN ? Math.round(((n.npsProm - n.npsDet) / n.npsN) * 100) : null;
      n.ajustesPorProcesso = n.processosValidados ? Math.round((n.ajustes / n.processosValidados) * 10) / 10 : null;
      x.porResponsavel = comVisao.flatMap(({ u, v }) => v.qualidade.porResponsavel.map((p) => ({ ...p, unidade: u.nome })));
    }
    if (nome === 'financeira') {
      const n = x.numeros;
      n.margemPct = n.vendidoCents ? pct(n.vendidoCents - n.custoRealCents, n.vendidoCents) : null;
      n.margemPrevistaPct = n.vendidoCents && n.custoPrevistoCents ? pct(n.vendidoCents - n.custoPrevistoCents, n.vendidoCents) : null;
      x.listas.margens = (x.listas.margens || []).sort((a, b) => (a.margemPct ?? 999) - (b.margemPct ?? 999)).slice(0, 30);
      x.porUnidade = comVisao.map(({ u, v }) => ({ unidade: u.nome, ...v.financeira.numeros, margemPct: v.financeira.numeros.vendidoCents ? pct(v.financeira.numeros.vendidoCents - v.financeira.numeros.custoRealCents, v.financeira.numeros.vendidoCents) : null }));
    }
    if (nome === 'carteira') x.porVendedor = comVisao.flatMap(({ u, v }) => v.carteira.porVendedor.map((p) => ({ ...p, unidade: u.nome })));
    out[nome] = x;
  }
  // Executiva: o resumo de cima, só com o que a pessoa vê.
  const ex = { unidades: porUnidade.length, empresas: new Set(porUnidade.map(({ u }) => u.empresaId)).size };
  if (out.operacional) Object.assign(ex, { processosAtivos: out.operacional.numeros.ativos, atrasados: out.operacional.numeros.atrasados, esperandoCliente: out.operacional.numeros.esperandoCliente });
  if (out.financeira) Object.assign(ex, { contratadoCents: out.financeira.numeros.contratadoCents, recebidoMesCents: out.financeira.numeros.recebidoMesCents, mrrCents: out.financeira.numeros.mrrCents, margemPct: out.financeira.numeros.margemPct, vencidoCents: out.financeira.numeros.vencidoCents });
  if (out.qualidade) Object.assign(ex, { nps: out.qualidade.numeros.nps, notaMedia: out.qualidade.numeros.notaMedia });
  if (out.carteira) Object.assign(ex, { clientesAtivos: out.carteira.numeros.ativo || 0, clientesEmRisco: out.carteira.numeros.em_risco || 0 });
  if (out.contratual) Object.assign(ex, { contratosVigentes: out.contratual.numeros.vigentes, renovacoes: out.contratual.numeros.aRenovar });
  out.executiva = ex;
  return out;
}

/** A Central para quem pediu: a unidade aberta ou todas as que a pessoa abre (escopo 'rede'). */
export function centralPara(req, { escopo = 'unidade', empresaId = null, responsavelId = null } = {}) {
  const sessao = req.authType === 'session' && req.authUser;
  const dono = !sessao || ehDono(req.authUser);
  const ids = escopo === 'rede' && sessao ? unidadesPermitidas(req.authUser) : [req.unidadeId || unidadeAtualId()];
  const porUnidade = [];
  for (const id of ids) {
    const u0 = obterUnidade(id);
    if (!u0) continue;
    const u = unidadeFormatada(u0);
    if (empresaId && u.empresaId !== empresaId) continue;
    const perm = dono ? null : permissoesNaUnidade(req.authUser.id, id);
    if (perm && !pode(perm, 'painel', 'ver')) continue;
    const v = naUnidade(id, () => gestaoDaUnidade({ perm, userId: sessao ? req.authUser.id : null, responsavelId }));
    porUnidade.push({ u: { id: u.id, nome: u.nome, empresaId: u.empresaId, empresa: u.empresa }, v });
  }
  if (!porUnidade.length) throw erro(403, '你的职位无法在任何门店查看中心。');
  return { escopo, ...juntar(porUnidade) };
}

// ── perguntar ────────────────────────────────────────────────────────────
const SEM_ACENTO = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fmtItem = (i) => `- ${i.titulo}${i.cliente ? ` (${i.cliente})` : ''}${i.unidade ? ` [${i.unidade}]` : ''}: ${i.texto}${i.ir ? ` [[${i.ir.tipo}:${i.ir.id}${i.unidadeId ? `@${i.unidadeId}` : ''}]]` : ''}`;

/** Resposta por regras, sem IA: acha o tema da pergunta e devolve a lista certa. */
export function responderPorRegras(pergunta, c) {
  const q = SEM_ACENTO(pergunta);
  const blocos = [];
  const add = (titulo, itens, vazio) => blocos.push(itens?.length ? `**${titulo}** (${itens.length})\n${itens.slice(0, 10).map(fmtItem).join('\n')}` : `**${titulo}**: ${vazio}`);
  const op = c.operacional?.listas;
  const tema = (re) => re.test(q);
  if (op && tema(/trav|parad|bloque|esperando|gargal/)) {
    add('卡住（供应商、团队、付款）', op.travados, '没有卡住的事项。');
    add('等待客户', op.esperandoCliente, '无。');
    if (c.operacional.gargalos.length) blocos.push(`**瓶颈**\n${c.operacional.gargalos.slice(0, 5).map((g) => `- ${g.modelo} › ${g.etapa}：逾期 ${g.atrasos} 次、卡住 ${g.travas} 次，平均 ${g.mediaDias} 天`).join('\n')}`);
  }
  if (op && tema(/atras|prazo|venc.*semana|entrega|risco.*process|semana/)) {
    add('已逾期', op.atrasados, '没有逾期流程。');
    add('有风险', op.emRisco, '无。');
    add('未来 7 天的交付', op.entregasSemana, '无。');
  }
  if (c.financeira && tema(/margem|lucro|custo|dinheiro|receb|fatur|mrr|receita|inadimpl|devendo|deve/)) {
    const n = c.financeira.numeros;
    blocos.push(`**资金**：已签约 ${reais(n.contratadoCents)}，本月已收 ${reais(n.recebidoMesCents)}，应收 ${reais(n.aReceberCents)}（逾期 ${reais(n.vencidoCents)}），MRR ${reais(n.mrrCents)}，毛利率 ${pctBr(n.margemPct)}。`);
    add('最低毛利率', c.financeira.listas.margens?.slice(0, 5), '没有已售出金额的流程。');
    if (c.contratual) add('欠款客户', c.contratual.listas.inadimplentes, '无。');
  }
  if (c.contratual && tema(/contrat|renov|reajust|vencendo/)) {
    add('即将到期合同（60 天）', c.contratual.listas.vencendo, '无。');
    add('待续约', c.contratual.listas.aRenovar, '无。');
  }
  if (c.carteira && tema(/client|carteira|risco|perd|inativ|reativ|vendedor|pos.?venda/)) {
    add('有风险客户', c.carteira.listas.emRisco, '无。');
    add('逾期售后', c.carteira.listas.posVendaAtrasado, '无。');
  }
  if (c.qualidade && tema(/nota|nps|qualidade|reclam|ajuste|retrabalho|satisf/)) {
    const n = c.qualidade.numeros;
    blocos.push(`**质量**：平均评分 ${n.notaMedia ?? '—'}，NPS ${n.nps ?? '—'}（${n.npsN} 份回复），${n.ajustes} 次调整请求。`);
    add('低分', c.qualidade.listas.notasBaixas, '无。');
  }
  if (c.equipes && tema(/equipe|pessoa|quem|carga|sobrecarreg|agenda|hoje/)) {
    blocos.push(`**团队**\n${c.equipes.pessoas.slice(0, 10).map((p) => `- ${p.nome}${p.unidade ? ` [${p.unidade}]` : ''}：${p.abertas} 个进行中阶段，${p.atrasadas} 个逾期，${p.travadas} 个卡住`).join('\n') || '没有人有进行中的阶段。'}`);
  }
  if (!blocos.length) {
    const e = c.executiva;
    blocos.push(
      [
        '**摘要**',
        e.processosAtivos !== undefined && `- ${e.processosAtivos} 个进行中流程，${e.atrasados} 个逾期，${e.esperandoCliente} 个等待客户`,
        e.contratadoCents !== undefined && `- 已签约 ${reais(e.contratadoCents)}，本月已收 ${reais(e.recebidoMesCents)}，毛利率 ${pctBr(e.margemPct)}`,
        e.clientesAtivos !== undefined && `- ${e.clientesAtivos} 个活跃客户，${e.clientesEmRisco} 个有风险`,
        e.nps !== undefined && e.nps !== null && `- NPS ${e.nps}`,
        '',
        '可以问逾期、卡点、毛利率、合同、续约、有风险客户、质量或团队。',
      ]
        .filter((x) => x !== false)
        .join('\n')
    );
  }
  return blocos.join('\n\n');
}

function contextoParaIA(c) {
  const partes = [`范围：${c.unidades.map((u) => u.nome).join(', ')}`, `执行摘要：${JSON.stringify(c.executiva)}`];
  const listas = (nome, x) => {
    if (!x) return;
    partes.push(`\n## ${nome}\n指标：${JSON.stringify(x.numeros)}`);
    for (const [k, itens] of Object.entries(x.listas || {})) if (itens?.length) partes.push(`${k}:\n${itens.slice(0, 15).map(fmtItem).join('\n')}`);
  };
  listas('运营', c.operacional);
  if (c.operacional?.gargalos?.length) partes.push(`瓶颈：\n${c.operacional.gargalos.map((g) => `- ${g.modelo} › ${g.etapa}：逾期 ${g.atrasos} 次，卡住 ${g.travas} 次，平均 ${g.mediaDias} 天，共 ${g.vezes} 次`).join('\n')}`);
  listas('合同', c.contratual);
  listas('财务', c.financeira);
  listas('质量', c.qualidade);
  listas('客户池', c.carteira);
  if (c.equipes) partes.push(`\n## 团队\n${c.equipes.pessoas.map((p) => `- ${p.nome}${p.unidade ? ` [${p.unidade}]` : ''}：${p.abertas} 个进行中，${p.atrasadas} 个逾期，${p.travadas} 个卡住`).join('\n')}`);
  return partes.join('\n').slice(0, 24000);
}

export async function perguntarCentral(req, { pergunta, escopo = 'unidade', empresaId = null } = {}) {
  const q = String(pergunta || '').trim().slice(0, 500);
  if (!q) throw erro(400, '请填写问题。');
  const c = centralPara(req, { escopo, empresaId });
  const porRegras = responderPorRegras(q, c);
  const ia = await perguntarIA({
    recurso: 'central',
    sistema:
      '你是 ZapFlow 的运营分析师。用简体中文回答，简短直接，只依据给出的数据。' +
      '每次提到流程或客户时，在名称后原样附上数据里的标记 [[类型:id]]（或 [[类型:id@门店]]）。' +
      '如果数据能看出原因（阶段、卡点、供应商、客户），说明原因。不要编造数字。最后给出建议的下一步。',
    pergunta: `问题：${q}\n\n运营数据：\n${contextoParaIA(c)}`,
    maxTokens: 700,
  });
  return { resposta: ia.ok ? ia.texto : porRegras, fonte: ia.ok ? 'ia' : 'regras', aviso: ia.ok ? null : ia.motivo };
}

// ── resumo do processo ───────────────────────────────────────────────────
/** Resumo do andamento e o próximo passo. Só lê: a pessoa decide o que fazer com ele. */
export function resumoPorRegras(p) {
  const hoje = localDate();
  const feitas = p.etapas.filter((e) => e.status === 'concluida');
  const abertas = p.etapas.filter((e) => !['concluida', 'pulada'].includes(e.status));
  const atual = abertas.find((e) => e.status === 'andamento') || abertas.find((e) => e.status === 'bloqueada') || abertas[0];
  const linhas = [`${p.numero} · ${p.titulo}（${p.cliente?.name || '客户'}）：已完成 ${feitas.length}/${feitas.length + abertas.length} 个阶段（${p.resumo.progresso}%）。`];
  if (p.status === 'concluido') linhas.push(`已于 ${dataBr(p.concluido_em)} 完成。`);
  else if (atual) linhas.push(`当前：${atual.nome}${atual.data_prevista ? `，计划于 ${dataBr(atual.data_prevista)}` : ''}${atual.responsavel_nome ? `（${atual.responsavel_nome}）` : ''}。`);
  for (const t of p.resumo.travas) linhas.push(`卡住：${t.etapa}，${t.tipoNome.toLowerCase()}${t.dias ? ` 已 ${t.dias} 天` : ''}：${t.motivo}。`);
  for (const a of p.resumo.atrasadas) linhas.push(`逾期：${a.nome}，比计划晚 ${a.dias} 天。`);
  const pend = p.resumo.falta.entregaveisObrigatorios;
  if (pend) linhas.push(`还缺 ${pend} 项必需交付物。`);
  const ult = (p.eventos || []).slice(-3).map((e) => `${dataBr(e.em || e.criado_em)}: ${e.resumo}`);
  if (ult.length) linhas.push(`最近动态：${ult.join('; ')}。`);
  let passo = '按时间表推进。';
  const t = p.resumo.travas[0];
  if (t?.tipo === 'cliente') passo = `通过 WhatsApp 催促客户（${t.motivo}）。`;
  else if (t?.tipo === 'fornecedor') passo = `联系供应商（${t.motivo}）。`;
  else if (t) passo = `解除“${t.etapa}”的卡点（${t.motivo}）。`;
  else if (p.resumo.atrasadas.length) passo = `与负责人重新评估“${p.resumo.atrasadas[0].nome}”的期限，或通知客户。`;
  else if (atual && atual.status === 'nao_iniciada' && atual.data_inicio_prevista && atual.data_inicio_prevista <= hoje) passo = `开始“${atual.nome}”（早就该开始了）。`;
  else if (pend) passo = '登记缺少的交付物。';
  linhas.push(`下一步：${passo}`);
  return linhas.join('\n');
}

export async function resumoDoProcesso(processoId) {
  const p = lerProcesso(processoId);
  const base = resumoPorRegras(p);
  const ia = await perguntarIA({
    recurso: 'resumo_processo',
    sistema: '用简体中文为团队总结这个流程的进展，不超过 6 行：进行到哪一步、卡在什么或拖延了什么以及原因、建议的下一步。只依据数据。不要对客户说话。',
    pergunta: `${base}\n\n阶段：${JSON.stringify(p.etapas.map((e) => ({ nome: e.nome, status: e.status, prevista: e.data_prevista, prometida: e.data_comprometida, trava: e.bloqueio_motivo || undefined })))}\n事件：${JSON.stringify((p.eventos || []).slice(-12).map((e) => `${String(e.em || e.criado_em).slice(0, 10)} ${e.resumo}`))}`,
    maxTokens: 400,
  });
  return { resumo: ia.ok ? ia.texto : base, fonte: ia.ok ? 'ia' : 'regras', aviso: ia.ok ? null : ia.motivo };
}

// ── rotas ────────────────────────────────────────────────────────────────
export function registerCentralGestaoRoutes(app) {
  const responder = async (res, fn) => {
    try {
      res.json(await fn());
    } catch (e) {
      res.status(e.statusCode || 500).json({ error: e.message || '中心加载失败。' });
    }
  };
  const opcoes = (q) => ({ escopo: q.escopo === 'rede' ? 'rede' : 'unidade', empresaId: q.empresa ? String(q.empresa) : null, responsavelId: q.responsavel ? String(q.responsavel) : null });
  app.get('/api/gestao', (req, res) => responder(res, () => centralPara(req, opcoes(req.query))));
  app.post('/api/processos/:id/resumo-ia', (req, res) => responder(res, () => resumoDoProcesso(req.params.id)));
  app.post('/api/construtor/ia-modelos', (req, res) => responder(res, () => montarModelos(req.body?.descricao)));
  app.post('/api/gestao/perguntar', (req, res) => responder(res, () => perguntarCentral(req, { pergunta: req.body?.pergunta, ...opcoes(req.body || {}) })));
}
