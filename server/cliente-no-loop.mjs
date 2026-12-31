// Cliente no loop (V2, Fase 3): aprovação de entregas, nota e NPS, status do processo.
//
// Aprovação:
// - A equipe manda o entregável ao cliente (WhatsApp, com link se o ZapFlow tem endereço público).
// - Enquanto espera, a etapa fica travada "esperando o cliente": o prazo da equipe não corre.
// - APROVO: entrega validada; se tudo da etapa está aprovado, a etapa conclui sozinha (ajuste).
// - AJUSTE: conta a rodada; acima do limite (do escopo do contrato, ou do ajuste da empresa),
//   abre uma negociação de mudança de escopo em rascunho e avisa o responsável.
// - A equipe também pode registrar a resposta (ex.: o cliente aprovou por telefone), com o canal.
// Nota e NPS: pedidos pelo WhatsApp (resposta de 0 a 10) ou link; ficam na cabine do cliente.
// Status: um resumo honesto do processo (feito, agora, próximo, o que depende do cliente, entrega).
import { db, uid, localDate, naUnidade } from './db.mjs';
import { idsDasUnidadesAtivas } from './rede.mjs';
import { registrarEvento, autorDaRequisicao, aoRegistrarEvento } from './rastro.mjs';
import { lerProcesso, acaoNaEtapa } from './processos.mjs';
import { lerAjuste } from './ajustes.mjs';
import { criarAviso } from './avisos.mjs';
import { criarNegociacao } from './negociacoes.mjs';
import { criarLink, urlDoLink, mandarAoCliente, encerrarLinksDe, normalizar } from './cliente-links.mjs';
import { aoResponderAoSistema } from './inbound.mjs';
import { somarCorridos } from './calendario.mjs';

db.exec(`
  CREATE TABLE IF NOT EXISTS validacoes (
    id TEXT PRIMARY KEY,
    entregavel_id TEXT NOT NULL,
    processo_id TEXT NOT NULL,
    etapa_id TEXT NOT NULL,
    cliente_id TEXT NOT NULL,
    rodada INTEGER NOT NULL DEFAULT 1,
    link TEXT NOT NULL DEFAULT '',
    pedido_em TEXT NOT NULL,
    pedido_por TEXT NOT NULL DEFAULT '',
    etapa_travada INTEGER NOT NULL DEFAULT 0,
    decisao TEXT NOT NULL DEFAULT '',
    comentario TEXT NOT NULL DEFAULT '',
    canal TEXT,
    decidido_em TEXT,
    decidido_por TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_validacoes_cliente ON validacoes (cliente_id, decisao);
  CREATE TABLE IF NOT EXISTS avaliacoes (
    id TEXT PRIMARY KEY,
    cliente_id TEXT NOT NULL,
    processo_id TEXT,
    ref TEXT NOT NULL DEFAULT '',
    tipo TEXT NOT NULL,
    pergunta TEXT NOT NULL,
    pedido_em TEXT NOT NULL,
    nota INTEGER,
    comentario TEXT NOT NULL DEFAULT '',
    canal TEXT,
    respondido_em TEXT,
    UNIQUE (tipo, ref)
  );
  CREATE INDEX IF NOT EXISTS idx_avaliacoes_cliente ON avaliacoes (cliente_id, pedido_em);
  CREATE TABLE IF NOT EXISTS status_enviados (
    processo_id TEXT NOT NULL,
    semana TEXT NOT NULL,
    enviado_em TEXT NOT NULL,
    PRIMARY KEY (processo_id, semana)
  );
`);

const erro = (status, msg) => Object.assign(new Error(msg), { statusCode: status });
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const primeiro = (nome) => String(nome || '').split(/\s+/)[0] || '';
const CANAIS = { whatsapp: 'WhatsApp', link: '链接', equipe: '由团队登记' };
const MOTIVO_TRAVA = 'Esperando a aprovação do cliente';
const DIAS_PARA_RESPONDER = 15;

function cliente(id) {
  return db.prepare('SELECT id, name, phone FROM contacts WHERE id = ?').get(id);
}

/** Quantas rodadas de ajuste estão incluídas: do entregável, do escopo do contrato ou do ajuste da empresa. */
export function limiteDeRodadas(entregavel, processo) {
  if (entregavel.limite_rodadas !== null && entregavel.limite_rodadas !== undefined) return Number(entregavel.limite_rodadas);
  if (processo.contrato_id) {
    const esc = db.prepare('SELECT limite_ajustes FROM contrato_escopos WHERE contrato_id = ? ORDER BY versao DESC LIMIT 1').get(processo.contrato_id);
    if (esc && esc.limite_ajustes !== null && esc.limite_ajustes !== undefined) return Number(esc.limite_ajustes);
  }
  return Number(lerAjuste('validacao.limite_rodadas'));
}

function formatarValidacao(v) {
  const x = db.prepare('SELECT nome FROM processo_entregaveis WHERE id = ?').get(v.entregavel_id);
  return { id: v.id, entregavelId: v.entregavel_id, entregavel: x?.nome || '', processoId: v.processo_id, rodada: v.rodada, link: v.link, pedidoEm: v.pedido_em, pedidoPor: v.pedido_por, decisao: v.decisao, comentario: v.comentario, canal: v.canal, decididoEm: v.decidido_em, decididoPor: v.decidido_por };
}

export function validacoesDoProcesso(processoId) {
  return db.prepare('SELECT * FROM validacoes WHERE processo_id = ? ORDER BY pedido_em DESC').all(processoId).map(formatarValidacao);
}

// ── pedir aprovação ──────────────────────────────────────────────────────
export async function pedirAprovacao(processoId, entregavelId, { link = '', mensagem = '' } = {}, req = null) {
  const autor = autorDaRequisicao(req);
  const p = db.prepare('SELECT * FROM processos WHERE id = ?').get(String(processoId || ''));
  if (!p) throw erro(404, '未找到流程。');
  if (['concluido', 'cancelado'].includes(p.status)) throw erro(409, '流程已结束。');
  if (p.status === 'pausado') throw erro(409, '流程已暂停：请先恢复后再请求审批。');
  const x = db.prepare('SELECT * FROM processo_entregaveis WHERE id = ? AND processo_id = ?').get(String(entregavelId || ''), p.id);
  if (!x) throw erro(404, '未找到交付物。');
  if (x.aprovacao === 'aguardando') throw erro(409, '已在等待客户回复。');
  if (x.aprovacao === 'aprovado') throw erro(409, '客户已批准此交付物。');
  const e = db.prepare('SELECT * FROM processo_etapas WHERE id = ?').get(x.etapa_id);
  if (['concluida', 'pulada'].includes(e.status)) throw erro(409, '阶段已结束。');
  const l = String(link || x.evidencia || '').trim().slice(0, 1000);
  if (l && !/^https?:\/\//i.test(l)) throw erro(400, '交付链接必须以 http:// 或 https:// 开头。');
  const c = cliente(p.cliente_id);
  const rodada = Number(x.rodadas || 0) + 1;
  const id = uid('val');
  const t = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  let travou = false;
  try {
    db.prepare("UPDATE processo_entregaveis SET status = 'entregue', evidencia = ?, entregue_em = COALESCE(entregue_em, ?), entregue_por = ?, aprovacao = 'aguardando' WHERE id = ?").run(l, t, autor.autorNome || '', x.id);
    // A etapa espera o cliente: o prazo da equipe não corre (o desbloqueio devolve os dias).
    if (['nao_iniciada', 'andamento'].includes(e.status)) {
      // Já tem entrega para o cliente ver: a etapa começou.
      if (e.status === 'nao_iniciada') acaoNaEtapa(p.id, e.id, { acao: 'iniciar' }, autor);
      acaoNaEtapa(p.id, e.id, { acao: 'bloquear', tipo: 'cliente', motivo: `${MOTIVO_TRAVA}: ${x.nome}` }, autor);
      travou = true;
    }
    db.prepare('INSERT INTO validacoes (id, entregavel_id, processo_id, etapa_id, cliente_id, rodada, link, pedido_em, pedido_por, etapa_travada) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, x.id, p.id, e.id, p.cliente_id, rodada, l, t, autor.autorNome || '', travou ? 1 : 0);
    registrarEvento({ clienteId: p.cliente_id, entidade: { tipo: 'processo', id: p.id }, tipo: 'validacao.pedida', resumo: `${p.numero} · "${x.nome}" 已发送给客户审批${rodada > 1 ? `（第 ${rodada} 轮）` : ''}`, depois: { entregavelId: x.id, link: l || null }, autor });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  const token = criarLink({ tipo: 'validacao', refId: id, clienteId: p.cliente_id });
  const url = urlDoLink(token, req);
  const texto = [
    String(mensagem || '').trim() || `你好 ${primeiro(c.name)}！“${x.nome}”（${p.titulo}）已准备好，请查看。`,
    l ? `👉 ${l}` : '',
    url ? `\n如需批准或提出修改：${url}` : '',
    '或者直接在此回复：*APROVO* 或 *AJUSTE*（并说明需要修改的内容）。',
  ]
    .filter(Boolean)
    .join('\n');
  const wa = await mandarAoCliente(c, texto, { quem: `审批 · ${autor.autorNome || '团队'}`, meta: { validacaoId: id } });
  return { validacao: formatarValidacao(db.prepare('SELECT * FROM validacoes WHERE id = ?').get(id)), enviado: Boolean(wa?.sent), motivo: wa?.reason || null, link: url, processo: lerProcesso(p.id) };
}

// ── decisão ──────────────────────────────────────────────────────────────
/** decisao: aprovado | ajuste | cancelado (só a equipe). canal: whatsapp | link | equipe. */
export function decidirValidacao(validacaoId, { decisao, comentario = '', canal = 'equipe', quem = '' } = {}, autor = {}) {
  const v = db.prepare('SELECT * FROM validacoes WHERE id = ?').get(String(validacaoId || ''));
  if (!v) throw erro(404, '未找到审批请求。');
  if (v.decisao) throw erro(409, '此请求已回复。');
  if (!['aprovado', 'ajuste', 'cancelado'].includes(decisao)) throw erro(400, '无效的决定。');
  if (decisao === 'cancelado' && canal !== 'equipe') throw erro(400, '只有团队可以取消请求。');
  const coment = String(comentario || '').trim().slice(0, 1000);
  if (decisao === 'ajuste' && canal === 'equipe' && !coment) throw erro(400, '请说明客户要求修改的内容。');
  const p = db.prepare('SELECT * FROM processos WHERE id = ?').get(v.processo_id);
  const x = db.prepare('SELECT * FROM processo_entregaveis WHERE id = ?').get(v.entregavel_id);
  const t = new Date().toISOString();
  const quemDecidiu = String(quem || autor.autorNome || '').slice(0, 120);
  let sugestao = null;
  let concluiuEtapa = false;

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE validacoes SET decisao = ?, comentario = ?, canal = ?, decidido_em = ?, decidido_por = ? WHERE id = ?').run(decisao, coment, canal, t, quemDecidiu, v.id);
    // Destrava a etapa (o tempo esperando o cliente vira dias a mais para a equipe).
    const e = db.prepare('SELECT * FROM processo_etapas WHERE id = ?').get(v.etapa_id);
    const outraEsperando = db.prepare("SELECT 1 FROM validacoes WHERE etapa_id = ? AND decisao = '' AND id != ?").get(v.etapa_id, v.id);
    if (e.status === 'bloqueada' && e.bloqueio_tipo === 'cliente' && String(e.bloqueio_motivo).startsWith(MOTIVO_TRAVA) && !outraEsperando && p.status !== 'pausado')
      acaoNaEtapa(p.id, e.id, { acao: 'desbloquear' }, autor);

    if (decisao === 'aprovado') {
      db.prepare("UPDATE processo_entregaveis SET aprovacao = 'aprovado' WHERE id = ?").run(x.id);
      registrarEvento({ clienteId: p.cliente_id, entidade: { tipo: 'processo', id: p.id }, tipo: 'entregavel.aprovado', resumo: `${p.numero} · "${x.nome}" 已由客户批准（${CANAIS[canal]}${canal === 'equipe' && quemDecidiu ? `: ${quemDecidiu}` : ''}）`, motivo: coment || null, depois: { entregavelId: x.id, rodada: v.rodada }, autor });
      // Tudo da etapa entregue e nada esperando o cliente: conclui (se o ajuste deixar).
      const etapa = db.prepare('SELECT * FROM processo_etapas WHERE id = ?').get(v.etapa_id);
      const pendente = db.prepare("SELECT 1 FROM processo_entregaveis WHERE etapa_id = ? AND ((obrigatorio = 1 AND status = 'pendente') OR aprovacao IN ('aguardando','ajuste'))").get(v.etapa_id);
      if (lerAjuste('validacao.concluir_etapa') && !pendente && ['nao_iniciada', 'andamento'].includes(etapa.status) && p.status !== 'pausado') {
        // Pode haver outro impedimento (ex.: compra que não chegou): a aprovação vale mesmo assim.
        try {
          acaoNaEtapa(p.id, etapa.id, { acao: 'concluir' }, autor);
          concluiuEtapa = true;
        } catch (err) {
          if (err.statusCode !== 409) throw err;
        }
      }
    } else if (decisao === 'ajuste') {
      const rodadas = Number(x.rodadas || 0) + 1;
      db.prepare("UPDATE processo_entregaveis SET aprovacao = 'ajuste', status = 'pendente', entregue_em = NULL, entregue_por = '', rodadas = ? WHERE id = ?").run(rodadas, x.id);
      const limite = limiteDeRodadas(x, p);
      registrarEvento({ clienteId: p.cliente_id, entidade: { tipo: 'processo', id: p.id }, tipo: 'entregavel.ajuste', resumo: `${p.numero} · 客户要求修改 "${x.nome}"（第 ${rodadas} 轮，共包含 ${limite} 轮）`, motivo: coment || null, depois: { entregavelId: x.id, rodadas, limite }, autor });
      if (rodadas > limite) {
        sugestao = criarNegociacao(
          {
            cliente_id: p.cliente_id,
            processo_id: p.id,
            tipo: 'mudanca_escopo',
            titulo: `"${x.nome}" 额外修改（第 ${rodadas} 轮）`,
            descricao: `范围包含 ${limite} 轮修改，客户已要求第 ${rodadas} 轮${coment ? `："${coment}"` : '。'}发送前请确定金额和期限。`,
            dias_extra: 2,
          },
          { autorNome: 'ZapFlow', origem: 'sistema' },
          { origem: 'ajuste_excedente' }
        );
      }
    } else {
      db.prepare("UPDATE processo_entregaveis SET aprovacao = '' WHERE id = ?").run(x.id);
      registrarEvento({ clienteId: p.cliente_id, entidade: { tipo: 'processo', id: p.id }, tipo: 'validacao.cancelada', resumo: `${p.numero} · "${x.nome}" 的审批请求已取消`, motivo: coment || null, autor });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  encerrarLinksDe('validacao', v.id);

  const c = cliente(p.cliente_id);
  if (decisao !== 'cancelado')
    criarAviso({
      chave: `validacao:${v.id}`,
      tipo: decisao === 'aprovado' ? 'aprovacao' : 'ajuste',
      titulo: `${decisao === 'aprovado' ? '已批准' : '要求修改'}: ${c.name} › ${x.nome}`,
      texto: `${p.numero} · ${p.titulo}${coment ? `: "${coment}"` : ''}${sugestao ? ` · 超出修改轮次限制：商机 ${sugestao.numero} 已存为草稿` : ''}${concluiuEtapa ? ' · 阶段已完成' : ''}`,
      clienteId: c.id,
      processoId: p.id,
      responsavelId: p.responsavel_id || null,
    });
  return { validacao: formatarValidacao(db.prepare('SELECT * FROM validacoes WHERE id = ?').get(v.id)), negociacaoSugerida: sugestao, concluiuEtapa, processo: lerProcesso(p.id) };
}

// ── nota e NPS ───────────────────────────────────────────────────────────
export function formatarAvaliacao(a) {
  return { id: a.id, tipo: a.tipo, pergunta: a.pergunta, processoId: a.processo_id, pedidoEm: a.pedido_em, nota: a.nota, comentario: a.comentario, canal: a.canal, respondidoEm: a.respondido_em };
}

/** Pede a nota (uma vez por ref). Devolve a avaliação criada ou null se já existia. */
export async function pedirAvaliacao({ clienteId, processoId = null, tipo, ref, pergunta }, req = null) {
  const id = uid('ava');
  const r = db.prepare('INSERT OR IGNORE INTO avaliacoes (id, cliente_id, processo_id, ref, tipo, pergunta, pedido_em) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, clienteId, processoId, ref, tipo, pergunta, new Date().toISOString());
  if (!r.changes) return null;
  const c = cliente(clienteId);
  const url = urlDoLink(criarLink({ tipo: 'avaliacao', refId: id, clienteId }), req);
  await mandarAoCliente(c, `${pergunta}\n请回复 *0 到 10* 的数字${url ? `，或在此处填写：${url}` : ''}。如果愿意，可以在同一条消息里说明原因。`, { quem: '评价', meta: { avaliacaoId: id } });
  registrarEvento({ clienteId, entidade: { tipo: 'cliente', id: clienteId }, tipo: 'avaliacao.pedida', resumo: tipo === 'nps' ? '已向客户请求 NPS' : '已向客户请求交付评分', autor: { autorNome: 'ZapFlow', origem: 'sistema' } });
  return formatarAvaliacao(db.prepare('SELECT * FROM avaliacoes WHERE id = ?').get(id));
}

export function responderAvaliacao(avaliacaoId, { nota, comentario = '', canal = 'whatsapp' } = {}) {
  const a = db.prepare('SELECT * FROM avaliacoes WHERE id = ?').get(String(avaliacaoId || ''));
  if (!a) throw erro(404, '未找到评价。');
  if (a.respondido_em) throw erro(409, '此评价已回复。');
  const n = Number(nota);
  if (!Number.isInteger(n) || n < 0 || n > 10) throw erro(400, '评分范围为 0 到 10。');
  const coment = String(comentario || '').trim().slice(0, 1000);
  db.prepare('UPDATE avaliacoes SET nota = ?, comentario = ?, canal = ?, respondido_em = ? WHERE id = ?').run(n, coment, canal, new Date().toISOString(), a.id);
  registrarEvento({ clienteId: a.cliente_id, entidade: { tipo: 'cliente', id: a.cliente_id }, tipo: 'avaliacao.respondida', resumo: `${a.tipo === 'nps' ? 'NPS' : '交付评分'}: ${n}/10${coment ? ` · "${coment}"` : ''}`, depois: { nota: n, tipo: a.tipo }, autor: { autorNome: '客户', origem: 'cliente' } });
  encerrarLinksDe('avaliacao', a.id);
  if (n <= 6) {
    const p = a.processo_id ? db.prepare('SELECT responsavel_id, numero FROM processos WHERE id = ?').get(a.processo_id) : null;
    const c = cliente(a.cliente_id);
    criarAviso({ chave: `nota:${a.id}`, tipo: 'nota_baixa', titulo: `评分 ${n}: ${c.name}`, texto: `${a.tipo === 'nps' ? 'NPS' : '交付'}${p ? ` · ${p.numero}` : ''}${coment ? `: "${coment}"` : ''}. 值得打个电话。`, clienteId: a.cliente_id, processoId: a.processo_id, responsavelId: p?.responsavel_id || null });
  }
  return formatarAvaliacao(db.prepare('SELECT * FROM avaliacoes WHERE id = ?').get(a.id));
}

export function avaliacoesDoCliente(clienteId) {
  const lista = db.prepare('SELECT * FROM avaliacoes WHERE cliente_id = ? ORDER BY pedido_em DESC LIMIT 50').all(clienteId).map(formatarAvaliacao);
  const nps = lista.filter((a) => a.tipo === 'nps' && a.nota !== null);
  const entregas = lista.filter((a) => a.tipo === 'entrega' && a.nota !== null);
  const media = (l) => (l.length ? Math.round((l.reduce((s, a) => s + a.nota, 0) / l.length) * 10) / 10 : null);
  return { avaliacoes: lista, ultimoNps: nps[0]?.nota ?? null, mediaEntregas: media(entregas) };
}

// Depois que a decisão grava, pede a nota (fora da transação: manda mensagem).
aoRegistrarEvento((ev) => {
  if (ev.tipo === 'entregavel.aprovado' && lerAjuste('avaliacao.nota_entrega')) {
    const entregavelId = ev.depois?.entregavelId;
    const processoId = ev.entidade?.id;
    setImmediate(() => {
      const x = db.prepare('SELECT nome FROM processo_entregaveis WHERE id = ?').get(entregavelId);
      if (!x) return;
      pedirAvaliacao({ clienteId: ev.clienteId, processoId, tipo: 'entrega', ref: `entrega:${entregavelId}`, pergunta: `感谢你批准 "${x.nome}"！0 到 10 分，你对这次交付有多满意？` }).catch((e) => console.warn('[avaliacao]', e.message));
    });
  }
  if (ev.tipo === 'processo.concluido' && lerAjuste('avaliacao.nps')) {
    const processoId = ev.entidade?.id;
    setImmediate(() => {
      const p = db.prepare('SELECT titulo FROM processos WHERE id = ?').get(processoId);
      if (!p) return;
      pedirAvaliacao({ clienteId: ev.clienteId, processoId, tipo: 'nps', ref: `nps:${processoId}`, pergunta: `“${p.titulo}” 已完成！🎉 0 到 10 分，你会把我们推荐给朋友吗？` }).catch((e) => console.warn('[nps]', e.message));
    });
  }
});

// ── respostas pelo WhatsApp ──────────────────────────────────────────────
const recente = (iso) => iso && Date.parse(iso) > Date.now() - DIAS_PARA_RESPONDER * 86400_000;

aoResponderAoSistema(({ contactId, texto }) => {
  const t = normalizar(texto);
  // APROVO / AJUSTE (o pedido mais recente que espera resposta).
  const aprova = /^(aprovo|aprovado|aprovada|aprovamos|aprovei|pode seguir|ta aprovado|esta aprovado)\b/.test(t);
  const ajuste = /^(ajuste|ajustes|ajustar|quero ajuste|pedir ajuste|preciso de ajuste)\b/.test(t);
  if (aprova || ajuste) {
    const v = db.prepare("SELECT * FROM validacoes WHERE cliente_id = ? AND decisao = '' ORDER BY pedido_em DESC LIMIT 1").get(contactId);
    if (v && recente(v.pedido_em)) {
      const comentario = String(texto).replace(/^\s*(aprovo|aprovado|aprovada|aprovamos|aprovei|pode seguir|ajustes?|ajustar|quero ajuste|pedir ajuste|preciso de ajuste)[\s,.:;!-]*/i, '').trim();
      const x = db.prepare('SELECT nome FROM processo_entregaveis WHERE id = ?').get(v.entregavel_id);
      try {
        const r = decidirValidacao(v.id, { decisao: aprova ? 'aprovado' : 'ajuste', comentario, canal: 'whatsapp', quem: 'cliente' }, { autorNome: '客户 (WhatsApp)', origem: 'cliente' });
        return {
          tipo: aprova ? 'validacao.aprovado' : 'validacao.ajuste',
          resposta: aprova
            ? `太好了！"${x?.nome}" 已批准。✅`
            : comentario
              ? `已记录！团队会修改 "${x?.nome}" 并重新发给你。${r.negociacaoSugerida ? ' 由于超出了包含的轮次，我们会为这次额外修改发送一份提案。' : ''}`
              : `已记录！请在此告诉我们你想修改 "${x?.nome}" 的哪些内容。`,
        };
      } catch (e) {
        return { tipo: 'validacao.erro', resposta: `我们已收到你关于 "${x?.nome}" 的回复，但无法自动登记（${e.message}）。团队会进行确认。` };
      }
    }
  }
  // Nota de 0 a 10 (a avaliação mais recente sem resposta). "9", "9 adorei", "nota 9".
  const m = t.match(/^(?:nota\s*)?(10|[0-9])(?:\s*\/\s*10)?(?:[\s,.!:-]+(.*))?$/);
  if (m) {
    const a = db.prepare('SELECT * FROM avaliacoes WHERE cliente_id = ? AND respondido_em IS NULL ORDER BY pedido_em DESC LIMIT 1').get(contactId);
    if (a && recente(a.pedido_em)) {
      const comentario = String(texto).replace(/^\s*(nota\s*)?(10|[0-9])(\s*\/\s*10)?[\s,.!:-]*/i, '').trim();
      responderAvaliacao(a.id, { nota: Number(m[1]), comentario, canal: 'whatsapp' });
      return { tipo: 'avaliacao', resposta: Number(m[1]) >= 9 ? '非常感谢！💚' : Number(m[1]) >= 7 ? '感谢评分！我们会继续改进。' : '感谢你的反馈。团队会有人联系你，了解我们可以改进的地方。' };
    }
  }
  return null;
});

// ── status do processo para o cliente ────────────────────────────────────
export function statusParaCliente(processoId) {
  const p = lerProcesso(processoId);
  const hoje = localDate();
  const semanaPassada = somarCorridos(hoje, -7);
  const etapas = p.etapas.filter((e) => e.status !== 'pulada');
  const feitas = etapas.filter((e) => e.status === 'concluida' && e.data_realizada && e.data_realizada >= semanaPassada);
  const agora = etapas.filter((e) => ['andamento', 'bloqueada'].includes(e.status));
  const proxima = etapas.find((e) => e.status === 'nao_iniciada');
  const doCliente = etapas.filter((e) => e.status === 'bloqueada' && e.bloqueio_tipo === 'cliente');
  const fim = p.resumo.prometido && p.resumo.fimPrevisto <= p.resumo.prometido ? { rotulo: '约定交付', data: p.resumo.prometido } : { rotulo: '预计交付', data: p.resumo.fimPrevisto };
  const linhas = [
    `你好 ${primeiro(p.cliente?.name)}！“${p.titulo}”（${dataBr(hoje)}）进展如下：`,
    feitas.length ? `✅ 本周已完成：${feitas.map((e) => e.nome).join(', ')}` : '',
    agora.length ? `🔨 进行中：${agora.map((e) => `${e.nome}${e.data_prevista ? `（截至 ${dataBr(e.data_prevista)}）` : ''}`).join(', ')}` : '',
    proxima ? `⏭️ 下一步：${proxima.nome}${proxima.data_inicio_prevista ? `（自 ${dataBr(proxima.data_inicio_prevista)} 起）` : ''}` : '',
    doCliente.length ? `⏳ 需要你处理：${doCliente.map((e) => String(e.bloqueio_motivo || e.nome).replace(/^Esperando a aprovação do cliente: /, '审批 ')).join('; ')}` : '',
    p.status === 'pausado' ? `⏸️ 当前已暂停：${p.pausa_motivo}` : '',
    fim.data && p.status !== 'concluido' ? `📅 ${fim.rotulo}：${dataBr(fim.data)}` : '',
    p.status === 'concluido' ? '🎉 已完成！' : '',
  ];
  return linhas.filter(Boolean).join('\n');
}

export async function enviarStatus(processoId, { texto = '' } = {}, req = null, { auto = false } = {}) {
  const p = db.prepare('SELECT * FROM processos WHERE id = ?').get(String(processoId || ''));
  if (!p) throw erro(404, '未找到流程。');
  const corpo = String(texto || '').trim().slice(0, 3000) || statusParaCliente(p.id);
  const autor = auto ? { autorNome: 'ZapFlow（每周状态）', origem: 'sistema' } : autorDaRequisicao(req);
  const wa = await mandarAoCliente(cliente(p.cliente_id), corpo, { quem: auto ? '每周状态' : `状态 · ${autor.autorNome || '团队'}`, meta: { statusProcessoId: p.id } });
  registrarEvento({ clienteId: p.cliente_id, entidade: { tipo: 'processo', id: p.id }, tipo: 'status.enviado', resumo: `${p.numero} · 已向客户发送状态${auto ? '（自动）' : ''}${wa?.sent ? '' : '（WhatsApp 未发送：已保留在对话中）'}`, autor });
  return { enviado: Boolean(wa?.sent), motivo: wa?.reason || null, texto: corpo };
}

/** Segunda-feira: manda o status dos processos em execução (uma vez por semana, se o ajuste estiver ligado). */
export async function rodarStatusSemanal({ forcar = false } = {}) {
  if (!lerAjuste('status.semanal')) return 0;
  const agora = new Date();
  const dia = new Date(agora.toLocaleString('en-US', { timeZone: 'Asia/Shanghai' }));
  if (!forcar && (dia.getDay() !== 1 || dia.getHours() < 9)) return 0;
  const inicioSemana = somarCorridos(localDate(), -((dia.getDay() + 6) % 7));
  let n = 0;
  for (const p of db.prepare("SELECT p.id, c.ai_paused_until FROM processos p JOIN contacts c ON c.id = p.cliente_id WHERE p.status IN ('execucao','pausado')").all()) {
    // Atendente na conversa: o automático não fala por cima.
    if (p.ai_paused_until && p.ai_paused_until > new Date().toISOString()) continue;
    const r = db.prepare('INSERT OR IGNORE INTO status_enviados (processo_id, semana, enviado_em) VALUES (?, ?, ?)').run(p.id, inicioSemana, new Date().toISOString());
    if (!r.changes) continue;
    await enviarStatus(p.id, {}, null, { auto: true }).catch((e) => console.warn('[status]', e.message));
    n += 1;
  }
  return n;
}

export function iniciarRodadaDoClienteNoLoop() {
  if (process.env.NODE_ENV === 'test') return;
  const rodar = async () => {
    for (const id of idsDasUnidadesAtivas()) await naUnidade(id, () => rodarStatusSemanal()).catch((e) => console.warn('[status] unidade', id, e.message));
  };
  setTimeout(rodar, 60_000).unref?.();
  setInterval(rodar, 30 * 60_000).unref?.();
}

export function registerClienteNoLoopRoutes(app) {
  const responder = async (res, fn) => {
    try {
      res.json(await fn());
    } catch (e) {
      res.status(e.statusCode || 500).json({ error: e.message || '失败。' });
    }
  };
  app.post('/api/processos/:id/entregaveis/:eid/aprovacao', (req, res) => responder(res, () => pedirAprovacao(req.params.id, req.params.eid, { link: req.body?.link, mensagem: req.body?.mensagem }, req)));
  app.get('/api/processos/:id/validacoes', (req, res) => responder(res, () => ({ validacoes: validacoesDoProcesso(req.params.id) })));
  app.post('/api/processos/:id/validacoes/:vid/decidir', (req, res) =>
    responder(res, () => {
      const v = db.prepare('SELECT processo_id FROM validacoes WHERE id = ?').get(req.params.vid);
      if (!v || v.processo_id !== req.params.id) throw erro(404, '未找到审批请求。');
      return decidirValidacao(req.params.vid, { decisao: req.body?.decisao, comentario: req.body?.comentario, canal: 'equipe', quem: req.body?.quem }, autorDaRequisicao(req));
    })
  );
  app.get('/api/processos/:id/status-cliente', (req, res) => responder(res, () => ({ texto: statusParaCliente(req.params.id) })));
  app.post('/api/processos/:id/status-cliente', (req, res) => responder(res, () => enviarStatus(req.params.id, { texto: req.body?.texto }, req)));
  app.post('/api/processos/:id/nps', (req, res) =>
    responder(res, async () => {
      const p = db.prepare('SELECT id, cliente_id, titulo FROM processos WHERE id = ?').get(req.params.id);
      if (!p) throw erro(404, '未找到流程。');
      const a = await pedirAvaliacao({ clienteId: p.cliente_id, processoId: p.id, tipo: 'nps', ref: `nps:${p.id}`, pergunta: `关于“${p.titulo}”：0 到 10 分，你会把我们推荐给朋友吗？` }, req);
      if (!a) throw erro(409, '此流程的 NPS 已请求过。');
      return a;
    })
  );
  app.get('/api/contacts/:id/avaliacoes', (req, res) => responder(res, () => avaliacoesDoCliente(req.params.id)));
}
