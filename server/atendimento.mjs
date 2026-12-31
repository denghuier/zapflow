// Multiatendimento: cada conversa pode ter um atendente responsável.
//
// - Quem responde uma conversa sem dono vira o responsável por ela.
// - Dá para assumir, transferir para outra pessoa da unidade ou devolver para a fila.
// - Sem a ação "ver as conversas de todos", a pessoa só abre as conversas dela
//   e as que estão na fila (sem dono). O servidor recusa o resto.
// - Cada mensagem enviada guarda quem escreveu.
import { db, uid } from './db.mjs';
import { sendWhatsAppTextUnified } from './whatsapp-dispatcher.mjs';
import { redeDb } from './rede.mjs';
import { formatarNumero, listarNumeros } from './wa-numeros.mjs';
import { permissoesNaUnidade, temEspecial } from './permissoes.mjs';
import { atendeFila } from './alcance.mjs';
import { atendentesDaUnidade, lerEncerramento, listarSetores, setorLiberaPara, textoDeEncerramento } from './setores.mjs';

const agora = () => new Date().toISOString();
const ROTA_DE_CONVERSA = [
  /^\/api\/contacts\/([^/]+)\/(messages|send|send-audio|audio-upload|image-upload|pix|followup|automation|notas)(\/|$)/i,
  /^\/api\/conversas\/([^/]+)\/atendimento$/i,
];

function ehDonoDaRede(userId) {
  return Boolean(redeDb.prepare('SELECT dono FROM auth_users WHERE id = ?').get(userId)?.dono);
}

/** A pessoa vê as conversas de todos (dono, integração ou cargo com a ação especial)? */
export function veTodasAsConversas(req) {
  if (req.authType !== 'session') return true;
  if (!req.authUser) return false;
  if (ehDonoDaRede(req.authUser.id)) return true;
  return temEspecial(req.permissoes || permissoesNaUnidade(req.authUser.id, req.unidadeId), 'ver_todas_conversas');
}

/** Quem escreveu a mensagem, para mostrar na conversa e na auditoria. */
export function autorDaMensagem(req) {
  if (req.authType === 'session' && req.authUser) return { autorId: req.authUser.id, autorNome: req.authUser.name };
  return { autorId: null, autorNome: '集成' };
}

/** Respondeu uma conversa sem dono: vira o responsável. */
export function assumirSeLivre(contactId, req) {
  if (req.authType !== 'session' || !req.authUser) return;
  db.prepare('UPDATE contacts SET atendente_id = ?, atendente_nome = ?, atendente_em = ? WHERE id = ? AND atendente_id IS NULL').run(req.authUser.id, req.authUser.name, agora(), contactId);
}

export function registerAtendimentoRoutes(app) {
  // Barra quem tenta abrir (ou responder) a conversa de outro atendente.
  app.use((req, res, next) => {
    if (req.authType !== 'session' || !req.authUser) return next();
    let id = null;
    for (const re of ROTA_DE_CONVERSA) {
      const m = req.path.replace(/\/+$/, '').match(re);
      if (m) {
        id = decodeURIComponent(m[1]);
        break;
      }
    }
    if (!id || veTodasAsConversas(req)) return next();
    const c = db.prepare('SELECT atendente_id, atendente_nome, setor_id, vendedor_id FROM contacts WHERE id = ?').get(id);
    // Conversa na fila (sem atendente e sem vendedor): só quem atende a fila pega.
    if (c && !c.atendente_id && !c.vendedor_id && !atendeFila(req)) {
      req.negadoPor = '无权领取队列';
      return res.status(403).json({ error: '此对话在队列中：由客服团队领取。', code: 'CONVERSA_DA_FILA' });
    }
    if (c && !c.atendente_id && !setorLiberaPara(c.setor_id, req.authUser.id)) {
      req.negadoPor = '其他分组的对话';
      return res.status(403).json({ error: '此对话位于您不在其服务的分组的队列中。', code: 'CONVERSA_DE_OUTRO_SETOR' });
    }
    if (!c || !c.atendente_id || c.atendente_id === req.authUser.id) return next();
    req.negadoPor = '其他客服的对话';
    return res.status(403).json({ error: `此对话由 ${c.atendente_nome || '其他客服'} 负责。`, code: 'CONVERSA_DE_OUTRO' });
  });

  // Para a caixa de entrada: os números (sem configuração) e quem pode atender.
  app.get('/api/conversas/numeros', (_req, res) => {
    res.json({ ok: true, numeros: listarNumeros().map((n) => { const f = formatarNumero(n); return { id: f.id, nome: f.nome, cor: f.cor, telefone: f.telefone, status: f.status, padrao: f.padrao }; }) });
  });

  app.get('/api/conversas/atendentes', (req, res) => {
    res.json({ ok: true, atendentes: atendentesDaUnidade(req.unidadeId), setores: listarSetores(), eu: req.authUser?.id || null, veTodas: veTodasAsConversas(req) });
  });

  app.post('/api/conversas/:id/atendimento', async (req, res) => {
    const c = db.prepare('SELECT id, name, phone, atendente_id, atendente_nome, setor_id, finalizada_em FROM contacts WHERE id = ?').get(req.params.id);
    if (!c) return res.status(404).json({ error: '未找到该对话。' });
    if (req.authType !== 'session' || !req.authUser) return res.status(403).json({ error: '仅登录用户可用。' });
    const acao = String(req.body?.acao || '');
    const todas = veTodasAsConversas(req);
    const minha = c.atendente_id === req.authUser.id;
    const t = agora();
    const definir = (u) => db.prepare('UPDATE contacts SET atendente_id = ?, atendente_nome = ?, atendente_em = ? WHERE id = ?').run(u?.id || null, u?.nome || null, u ? t : null, c.id);

    const daMinhaMao = !c.atendente_id ? todas || setorLiberaPara(c.setor_id, req.authUser.id) : minha || todas;
    if (acao === 'assumir') {
      if (c.atendente_id && !minha && !todas) return res.status(403).json({ error: '此对话已有客服负责。', code: 'CONVERSA_DE_OUTRO' });
      if (!daMinhaMao) return res.status(403).json({ error: '此对话位于其他分组的队列中。', code: 'CONVERSA_DE_OUTRO_SETOR' });
      definir({ id: req.authUser.id, nome: req.authUser.name });
    } else if (acao === 'transferir') {
      if (c.atendente_id && !minha && !todas) return res.status(403).json({ error: '只有负责该对话的客服可以转接。', code: 'CONVERSA_DE_OUTRO' });
      const destino = atendentesDaUnidade(req.unidadeId).find((a) => a.id === String(req.body?.userId || ''));
      if (!destino) return res.status(400).json({ error: '该人员不属于此门店的客服。' });
      definir(destino);
    } else if (acao === 'liberar') {
      if (c.atendente_id && !minha && !todas) return res.status(403).json({ error: '只有负责该对话的客服可以退回队列。', code: 'CONVERSA_DE_OUTRO' });
      definir(null);
    } else if (acao === 'setor') {
      // Mandar para um setor: a conversa vai para a fila dele.
      if (!daMinhaMao) return res.status(403).json({ error: '只有负责该对话的客服可以更改分组。', code: 'CONVERSA_DE_OUTRO' });
      const setorId = req.body?.setorId ? String(req.body.setorId) : null;
      if (setorId && !db.prepare('SELECT 1 FROM wa_setores WHERE id = ?').get(setorId)) return res.status(400).json({ error: '未找到该分组。' });
      db.prepare('UPDATE contacts SET setor_id = ?, finalizada_em = NULL WHERE id = ?').run(setorId, c.id);
      definir(null);
    } else if (acao === 'finalizar' || acao === 'reabrir') {
      if (!daMinhaMao) return res.status(403).json({ error: '只有负责该对话的客服可以结束会话。', code: 'CONVERSA_DE_OUTRO' });
      db.prepare('UPDATE contacts SET finalizada_em = ? WHERE id = ?').run(acao === 'finalizar' ? t : null, c.id);
      // Mensagem de encerramento: só na primeira vez que finaliza, e quem finaliza pode pular (semMensagem).
      const enc = lerEncerramento();
      if (acao === 'finalizar' && enc.ligada && !c.finalizada_em && req.body?.semMensagem !== true && c.phone) {
        const autor = autorDaMensagem(req);
        const texto = textoDeEncerramento(enc.texto, { cliente: c.name, atendente: c.atendente_nome || autor.autorNome });
        const wa = await sendWhatsAppTextUnified(c.phone, texto, { typing: false });
        db.prepare('INSERT INTO messages (id, contact_id, sender, agent_name, body, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
          uid('msg'),
          c.id,
          'human',
          autor.autorNome || '您',
          texto,
          JSON.stringify({ ...wa, ...autor, automatica: true, encerramento: true }),
          agora()
        );
        db.prepare('UPDATE contacts SET last_message_at = ? WHERE id = ?').run(agora(), c.id);
      }
    } else {
      return res.status(400).json({ error: '操作无效。' });
    }
    const depois = db.prepare('SELECT atendente_id, atendente_nome, atendente_em, setor_id, finalizada_em FROM contacts WHERE id = ?').get(c.id);
    res.json({ ok: true, atendenteId: depois.atendente_id, atendenteNome: depois.atendente_nome, atendenteEm: depois.atendente_em, setorId: depois.setor_id, finalizadaEm: depois.finalizada_em });
  });
}
