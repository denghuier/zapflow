// A IA dentro da V2 (Fase 6): um só lugar para chamar o provedor da empresa (BYOK).
//
// - perguntarIA: texto livre (Central, resumo do processo).
// - montarModelos: "descreva sua empresa" → modelos de processo para a pessoa revisar.
//   A IA sugere, a pessoa decide (P10): nada aqui grava; a tela cria o que a pessoa aprovar.
//
// Em teste (NODE_ENV=test com ZAPFLOW_IA_FALSA=1) responde uma IA falsa, para testar o caminho
// todo sem chave nem internet. Fora de teste a variável é ignorada.
import { callBYOK } from './ai.mjs';

const falsa = () => process.env.NODE_ENV === 'test' && process.env.ZAPFLOW_IA_FALSA === '1';
const erro = (status, msg) => Object.assign(new Error(msg), { statusCode: status });

function respostaFalsa(recurso, pergunta) {
  if (recurso === 'modelos') {
    return JSON.stringify({
      modelos: [
        {
          nome: '空调安装',
          descricao: '从上门勘测到最终测试。',
          dias_uteis: true,
          etapas: [
            { nome: '上门勘测', duracao_dias: 1, entregaveis: ['现场照片'] },
            { nome: '材料采购', duracao_dias: 3, entregaveis: [] },
            { nome: '安装', duracao_dias: 1, entregaveis: ['安装确认单'] },
            { nome: '测试与交付', duracao_dias: 1, entregaveis: [] },
          ],
          pos_venda: [{ tipo: 'retorno', titulo: '致电确认制冷是否正常', dias: 7, mensagem: '你好 {primeiro_nome}！空调制冷是否正常？' }, { tipo: 'revisao', titulo: '推荐清洗服务', dias: 180 }],
        },
      ],
    });
  }
  const marcador = String(pergunta).match(/\[\[(processo|cliente):[^\]]+\]\]/);
  return `测试 AI：主要问题是 ${marcador ? marcador[0] : '无'}。下一步：解决卡点。`;
}

/** { ok, texto } ou { ok:false, motivo } (sem chave, provedor fora, etc.). */
export async function perguntarIA({ recurso, sistema, pergunta, maxTokens = 700, temperatura = 0.3 }) {
  if (falsa()) return { ok: true, texto: respostaFalsa(recurso, pergunta) };
  try {
    const r = await callBYOK({ system: sistema, messages: [{ role: 'user', content: pergunta }], maxTokens, temperature: temperatura, telemetry: { module: 'v2', feature: recurso } });
    if (r.ok && r.text) return { ok: true, texto: String(r.text).trim() };
    return { ok: false, motivo: r.noKey ? '未配置 AI（设置 › 连接）：已按规则回复。' : `AI 未响应（${r.error || '错误'}）：已按规则回复。` };
  } catch (e) {
    return { ok: false, motivo: `AI 未响应（${e.message}）：已按规则回复。` };
  }
}

function extrairJson(texto) {
  const t = String(texto || '').replace(/```(?:json)?/gi, '').trim();
  const i = t.indexOf('{');
  const f = t.lastIndexOf('}');
  if (i < 0 || f <= i) return null;
  try {
    return JSON.parse(t.slice(i, f + 1));
  } catch {
    return null;
  }
}

const TIPOS_PV = ['retorno', 'garantia', 'revisao', 'recompra', 'upsell', 'outro'];
const txt = (v, n) => String(v ?? '').trim().slice(0, n);

/** Limpa o que a IA devolveu para o formato do modelo (sem confiar em nada dela). */
export function limparSugestao(bruto) {
  const lista = Array.isArray(bruto?.modelos) ? bruto.modelos : [];
  return lista.slice(0, 6).map((m) => ({
    nome: txt(m?.nome, 120) || '未命名模板',
    descricao: txt(m?.descricao, 500),
    dias_uteis: m?.dias_uteis !== false,
    etapas: (Array.isArray(m?.etapas) ? m.etapas : [])
      .slice(0, 30)
      .map((e) => ({
        nome: txt(e?.nome, 120),
        duracao_dias: Math.min(365, Math.max(0, Math.round(Number(e?.duracao_dias) || 1))),
        paralela: false,
        entregaveis: (Array.isArray(e?.entregaveis) ? e.entregaveis : []).slice(0, 10).map((x) => ({ nome: txt(x?.nome ?? x, 160), obrigatorio: true })).filter((x) => x.nome),
      }))
      .filter((e) => e.nome),
    pos_venda: (Array.isArray(m?.pos_venda) ? m.pos_venda : [])
      .slice(0, 10)
      .map((p) => ({ tipo: TIPOS_PV.includes(p?.tipo) ? p.tipo : 'outro', titulo: txt(p?.titulo, 200), dias: Math.min(3650, Math.max(0, Math.round(Number(p?.dias) || 0))), mensagem: txt(p?.mensagem, 1000) }))
      .filter((p) => p.titulo),
  })).filter((m) => m.etapas.length);
}

export async function montarModelos(descricao) {
  const d = txt(descricao, 2000);
  if (d.length < 15) throw erro(400, '请再详细描述一下企业：销售什么，工作流程如何，从成交到交付。');
  const r = await perguntarIA({
    recurso: 'modelos',
    maxTokens: 1800,
    sistema:
      '你为 ZapFlow（一个不限行业的运营管理系统）生成流程模板。根据企业描述，提出 1 到 4 个模板' +
      '（每类其销售的工作一个）。每个模板：按顺序排列的阶段，含现实的工期天数与具体的交付物；以及售后（回访、保修、复查、复购），以结束后的天数表示。' +
      '只返回如下格式的 JSON：{"modelos":[{"nome":"","descricao":"","dias_uteis":true,"etapas":[{"nome":"","duracao_dias":1,"entregaveis":[""]}],"pos_venda":[{"tipo":"retorno|garantia|revisao|recompra|upsell|outro","titulo":"","dias":7,"mensagem":"可以使用 {primeiro_nome} 和 {processo}"}]}]}。使用简体中文。',
    pergunta: d,
  });
  if (!r.ok) throw erro(409, r.motivo.replace('：已按规则回复。', '。'));
  const modelos = limparSugestao(extrairJson(r.texto));
  if (!modelos.length) throw erro(502, 'AI 未返回可用的模板。请重新描述，并写明您现有的步骤。');
  return { modelos };
}
