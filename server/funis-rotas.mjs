// Rotas dos funis: criar/editar funis e passar um cliente para outro funil.
import { db } from './db.mjs';
import { listarFunis, lerFunil, criarFunil, editarFunil, PRINCIPAL } from './funis.mjs';
import { moveKanbanCard } from './kanban.mjs';
import { registrarEvento, autorDaRequisicao } from './rastro.mjs';

const erro = (status, msg) => Object.assign(new Error(msg), { statusCode: status });

/** Passa o cliente para outro funil (na etapa escolhida ou na primeira). */
export function mudarDeFunil(clienteId, { funilId, etapa }, req) {
  const c = db.prepare('SELECT id, name, stage, funil_id FROM contacts WHERE id = ?').get(String(clienteId || ''));
  if (!c) throw erro(404, '未找到该客户。');
  const funil = lerFunil(funilId || PRINCIPAL);
  if (funil.arquivado) throw erro(400, '该销售漏斗已归档。');
  const destino = etapa ? funil.etapas.find((e) => e.id === etapa) : funil.etapas[0];
  if (!destino) throw erro(400, `该阶段不属于销售漏斗"${funil.nome}"。`);
  const de = lerFunil(c.funil_id || PRINCIPAL);
  if (de.id === funil.id && c.stage === destino.id) return { ok: true, funil: { id: funil.id, nome: funil.nome }, etapa: destino };
  const autor = autorDaRequisicao(req);
  moveKanbanCard({ board: 'commercial', entityId: c.id, toStage: destino.id, actor: autor.autorNome || 'owner', note: de.id !== funil.id ? `销售漏斗：${de.nome} → ${funil.nome}` : '' });
  if (de.id !== funil.id)
    registrarEvento({
      clienteId: c.id,
      entidade: { tipo: 'cliente', id: c.id },
      tipo: 'cliente.funil',
      resumo: `已从销售漏斗 ${de.nome} 移至 ${funil.nome}（阶段 ${destino.label}）`,
      motivo: String(req?.body?.motivo || '').slice(0, 300) || null,
      antes: { funil: de.id, etapa: c.stage },
      depois: { funil: funil.id, etapa: destino.id },
      autor,
    });
  return { ok: true, funil: { id: funil.id, nome: funil.nome }, etapa: destino };
}

export function registerFunisRoutes(app) {
  const responder = (res, fn, status = 200) => {
    try {
      res.status(status).json(fn());
    } catch (e) {
      res.status(e.statusCode || 500).json({ error: e.message || '销售漏斗操作失败。' });
    }
  };
  app.get('/api/funis', (req, res) => responder(res, () => ({ funis: listarFunis({ arquivados: req.query.arquivados === '1' }) })));
  app.post('/api/funis', (req, res) => responder(res, () => criarFunil(req.body || {}), 201));
  app.put('/api/funis/:id', (req, res) => responder(res, () => editarFunil(req.params.id, req.body || {})));
  app.post('/api/contacts/:id/funil', (req, res) => responder(res, () => mudarDeFunil(req.params.id, { funilId: req.body?.funil_id, etapa: req.body?.etapa }, req)));
}
