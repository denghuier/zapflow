// Página pública /c/:token (V2, Fase 3): o cliente aprova, pede ajuste, aceita uma negociação ou dá a nota.
// Sem login: quem tem o link decide, uma vez, por 30 dias. Abrir (GET) nunca decide nada:
// pré-visualização de link do WhatsApp não aprova por engano. Só o botão (POST) decide.
import express from 'express';
import { db, getSetting, naUnidade } from './db.mjs';
import { redeDb } from './rede.mjs';
import { lerLink, usarLink, escapar } from './cliente-links.mjs';
import { decidirValidacao, responderAvaliacao } from './cliente-no-loop.mjs';
import { lerNegociacao, decidirNegociacao, efeitosEmTexto } from './negociacoes.mjs';

// Limite simples por IP: o token já é impossível de adivinhar; isto só corta abuso.
const acessos = new Map();
function limitar(req, res, next) {
  const ip = req.ip || 'x';
  const agora = Date.now();
  const lista = (acessos.get(ip) || []).filter((t) => agora - t < 10 * 60_000);
  lista.push(agora);
  acessos.set(ip, lista);
  if (acessos.size > 5000) acessos.clear();
  if (lista.length > 60) return res.status(429).type('html').send(pagina('尝试次数过多', '<p>请稍等几分钟后再试。</p>'));
  next();
}

const reais = (c) => (Number(c || 0) / 100).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });

function pagina(titulo, corpo, empresa = '') {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>${escapar(titulo)}</title>
<style>
:root{color-scheme:light dark;--f:#f6f7f9;--s:#fff;--t:#14161a;--t2:#4b5160;--l:#e3e6ea;--a:#14161a;--at:#fff;--ok:#0f9d58;--er:#c0392b}
@media (prefers-color-scheme:dark){:root{--f:#111215;--s:#1a1c20;--t:#f2f3f5;--t2:#a6abb5;--l:#2b2e34;--a:#f2f3f5;--at:#111215}}
*{box-sizing:border-box}body{margin:0;background:var(--f);color:var(--t);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:520px;margin:0 auto;padding:28px 18px 48px}.marca{font-size:13px;color:var(--t2);margin:0 0 14px}
.card{background:var(--s);border:1px solid var(--l);border-radius:16px;padding:22px}
h1{font-size:21px;line-height:1.25;margin:0 0 6px}p{margin:0 0 12px}.sub{color:var(--t2);font-size:14px}
ul{padding-left:20px;margin:8px 0 16px}a{color:inherit}
textarea{width:100%;min-height:90px;padding:12px;border:1px solid var(--l);border-radius:10px;background:var(--f);color:var(--t);font:inherit;resize:vertical}
.botoes{display:grid;gap:10px;margin-top:16px}button{min-height:48px;border-radius:12px;border:1px solid var(--l);background:var(--s);color:var(--t);font:inherit;font-weight:600;cursor:pointer}
button.principal{background:var(--a);color:var(--at);border-color:var(--a)}
.notas{display:grid;grid-template-columns:repeat(11,1fr);gap:4px;margin:12px 0}.notas label{display:grid;place-items:center;min-height:42px;border:1px solid var(--l);border-radius:8px;font-weight:600;cursor:pointer;font-variant-numeric:tabular-nums}
.notas input{position:absolute;opacity:0;pointer-events:none}.notas input:checked+span{color:var(--at)}.notas label:has(input:checked){background:var(--a);border-color:var(--a)}
.legenda{display:flex;justify-content:space-between;font-size:12px;color:var(--t2)}
details{margin-top:10px}summary{cursor:pointer;color:var(--t2);font-size:14px}.ok{color:var(--ok)}.er{color:var(--er)}
@media (max-width:380px){.notas{grid-template-columns:repeat(6,1fr)}}
</style></head><body><main>${empresa ? `<p class="marca">${escapar(empresa)}</p>` : ''}<div class="card">${corpo}</div></main></body></html>`;
}

function nomeDaEmpresa(unidadeId) {
  const u = redeDb.prepare('SELECT u.nome, e.nome empresa FROM rede_unidades u LEFT JOIN rede_empresas e ON e.id = u.empresa_id WHERE u.id = ?').get(unidadeId);
  const perfil = naUnidade(unidadeId, () => getSetting('company_profile', {}) || {});
  return perfil.businessName || u?.empresa || u?.nome || '';
}

function conteudo(link, token, mensagem = '') {
  const aviso = mensagem ? `<p class="${mensagem.startsWith('✓') ? 'ok' : 'er'}">${escapar(mensagem)}</p>` : '';
  const acao = `/c/${encodeURIComponent(token)}`;
  if (link.tipo === 'validacao') {
    const v = db.prepare('SELECT * FROM validacoes WHERE id = ?').get(link.refId);
    if (!v) return null;
    const x = db.prepare('SELECT nome FROM processo_entregaveis WHERE id = ?').get(v.entregavel_id);
    const p = db.prepare('SELECT numero, titulo FROM processos WHERE id = ?').get(v.processo_id);
    if (v.decisao) return `<h1>${escapar(x?.nome)}</h1><p class="ok">✓ 已记录回复：${v.decisao === 'aprovado' ? '已批准' : v.decisao === 'ajuste' ? '已请求修改' : '团队已取消请求'}。</p><p class="sub">可以关闭此页面。</p>`;
    return `${aviso}<h1>${escapar(x?.nome)}</h1><p class="sub">${escapar(p?.titulo)} · ${escapar(p?.numero)}${v.rodada > 1 ? ` · 第 ${v.rodada} 轮` : ''}</p>
${/^https?:\/\//i.test(v.link) ? `<p><a href="${escapar(v.link)}" target="_blank" rel="noopener noreferrer nofollow">查看交付 ↗</a></p>` : ''}
<form method="post" action="${acao}"><input type="hidden" name="decisao" value="aprovado"><div class="botoes"><button class="principal" type="submit">✓ 批准</button></div></form>
<details><summary>我想请求修改</summary><form method="post" action="${acao}"><input type="hidden" name="decisao" value="ajuste"><p class="sub">你想修改什么？</p><textarea name="comentario" required maxlength="1000"></textarea><div class="botoes"><button type="submit">请求修改</button></div></form></details>`;
  }
  if (link.tipo === 'negociacao') {
    let n;
    try {
      n = lerNegociacao(link.refId);
    } catch {
      return null;
    }
    if (n.status !== 'enviada') return `<h1>${escapar(n.titulo)}</h1><p class="ok">✓ ${n.status === 'aceita' ? '已接受' : n.status === 'recusada' ? '已拒绝' : '此提案已失效'}。</p><p class="sub">可以关闭此页面。</p>`;
    return `${aviso}<h1>${escapar(n.titulo)}</h1><p class="sub">${escapar(n.numero)} · ${escapar(n.tipoNome)}${n.processo ? ` · ${escapar(n.processo.titulo)}` : ''}</p>
${n.descricao ? `<p>${escapar(n.descricao).replace(/\n/g, '<br>')}</p>` : ''}<ul>${efeitosEmTexto(n).map((e) => `<li>${escapar(e)}</li>`).join('')}</ul>
${n.valorCents > 0 ? `<p><strong>金额：${reais(n.valorCents)}</strong></p>` : ''}
<form method="post" action="${acao}"><input type="hidden" name="decisao" value="aceita"><div class="botoes"><button class="principal" type="submit">✓ 接受</button></div></form>
<details><summary>不接受</summary><form method="post" action="${acao}"><input type="hidden" name="decisao" value="recusada"><p class="sub">想说明原因吗？（可选）</p><textarea name="motivo" maxlength="500"></textarea><div class="botoes"><button type="submit">拒绝</button></div></form></details>`;
  }
  if (link.tipo === 'avaliacao') {
    const a = db.prepare('SELECT * FROM avaliacoes WHERE id = ?').get(link.refId);
    if (!a) return null;
    if (a.respondido_em) return `<h1>谢谢！</h1><p class="ok">✓ 你的评分（${a.nota}）已记录。</p>`;
    return `${aviso}<h1>${escapar(a.pergunta.split('\n')[0])}</h1><form method="post" action="${acao}"><div class="notas" role="radiogroup" aria-label="评分 0 到 10">${Array.from({ length: 11 }, (_, i) => `<label><input type="radio" name="nota" value="${i}" required><span>${i}</span></label>`).join('')}</div>
<div class="legenda"><span>完全不可能</span><span>非常可能</span></div><p class="sub" style="margin-top:14px">想说明原因吗？（可选）</p><textarea name="comentario" maxlength="1000"></textarea><div class="botoes"><button class="principal" type="submit">提交评分</button></div></form>`;
  }
  return null;
}

function decidir(link, corpo) {
  const cliente = { autorNome: '客户 (链接)', origem: 'cliente' };
  if (link.tipo === 'validacao') {
    const decisao = corpo.decisao === 'ajuste' ? 'ajuste' : corpo.decisao === 'aprovado' ? 'aprovado' : null;
    if (!decisao) throw Object.assign(new Error('请选择批准或请求修改。'), { statusCode: 400 });
    if (decisao === 'ajuste' && !String(corpo.comentario || '').trim()) throw Object.assign(new Error('请说明你想修改的内容。'), { statusCode: 400 });
    decidirValidacao(link.refId, { decisao, comentario: corpo.comentario, canal: 'link', quem: 'cliente' }, cliente);
  } else if (link.tipo === 'negociacao') {
    const decisao = corpo.decisao === 'aceita' ? 'aceita' : corpo.decisao === 'recusada' ? 'recusada' : null;
    if (!decisao) throw Object.assign(new Error('请选择接受或拒绝。'), { statusCode: 400 });
    decidirNegociacao(link.refId, { decisao, canal: 'link', quem: 'cliente', motivo: corpo.motivo }, cliente);
  } else if (link.tipo === 'avaliacao') {
    responderAvaliacao(link.refId, { nota: Number(corpo.nota), comentario: corpo.comentario, canal: 'link' });
  }
}

export function registerClientePaginaRoutes(app) {
  const naoAchou = (res) => res.status(404).type('html').send(pagina('链接无效', '<h1>链接无效</h1><p class="sub">此链接不存在或输入有误。请向团队索取新链接。</p>'));
  const expirou = (res) => res.status(410).type('html').send(pagina('链接已过期', '<h1>此链接已过期</h1><p class="sub">请向团队索取新链接，或通过 WhatsApp 回复。</p>'));
  const sem = (res) => res.set('Cache-Control', 'no-store');

  app.get('/c/:token', limitar, (req, res) => {
    sem(res);
    const link = lerLink(req.params.token);
    if (!link) return naoAchou(res);
    const html = naUnidade(link.unidadeId, () => conteudo(link, req.params.token));
    if (!html) return naoAchou(res);
    // Já decidido mostra o resultado; ainda aberto e vencido mostra "expirou".
    if (link.expirado && !link.usado) return expirou(res);
    res.type('html').send(pagina('ZapFlow', html, nomeDaEmpresa(link.unidadeId)));
  });

  app.post('/c/:token', limitar, express.urlencoded({ extended: false, limit: '20kb' }), (req, res) => {
    sem(res);
    const link = lerLink(req.params.token);
    if (!link) return naoAchou(res);
    if (link.expirado) return expirou(res);
    let msg = '';
    try {
      naUnidade(link.unidadeId, () => decidir(link, req.body || {}));
      usarLink(req.params.token);
    } catch (e) {
      msg = e.statusCode === 409 ? '✓ 此回复已登记过。' : e.message || '登记失败，请重试。';
    }
    const html = naUnidade(link.unidadeId, () => conteudo(link, req.params.token, msg));
    res.type('html').send(pagina('ZapFlow', html || '<p>谢谢！</p>', nomeDaEmpresa(link.unidadeId)));
  });
}
