// A IA dentro da V2 (Fase 6), na tela:
// - ResumoDoProcesso: onde está, o que trava e o próximo passo (só para a equipe).
// - MontarComIA: "descreva sua empresa" → a IA sugere modelos; a pessoa revisa e cria (P10).
import React, { useState } from 'react';
import { Check, Sparkles, Wand2, X } from 'lucide-react';
import { chamar } from '../lib/processos';

const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);

export function ResumoDoProcesso({ processoId }: { processoId: string }) {
  const [r, setR] = useState<{ resumo: string; fonte: string; aviso: string | null } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const pedir = async () => {
    setOcupado(true);
    setErro('');
    try {
      setR(await chamar(`/api/processos/${processoId}/resumo-ia`, { method: 'POST' }));
    } catch (e) {
      setErro(msg(e, '无法生成摘要。'));
    } finally {
      setOcupado(false);
    }
  };
  if (!r)
    return (
      <div className="ia-resumo-botao">
        <button type="button" className="btn btn-quieto" disabled={ocupado} onClick={pedir}>
          <Sparkles size={14} /> {ocupado ? '摘要生成中…' : '摘要与下一步'}
        </button>
        {erro && <span className="proposal-error" role="alert">{erro}</span>}
      </div>
    );
  return (
    <div className="ia-resumo" role="status">
      <div className="ia-resumo-cabeca">
        <strong><Sparkles size={14} /> {r.fonte === 'ia' ? 'AI 摘要' : '自动摘要'}</strong>
        <button type="button" className="btn pp-icone" aria-label="关闭摘要" onClick={() => setR(null)}><X size={14} /></button>
      </div>
      {r.resumo.split('\n').map((l, i) => <p key={i}>{l}</p>)}
      {r.aviso && <small>{r.aviso}</small>}
    </div>
  );
}

type Sugestao = {
  nome: string;
  descricao: string;
  dias_uteis: boolean;
  etapas: { nome: string; duracao_dias: number; entregaveis: { nome: string }[] }[];
  pos_venda: { tipo: string; titulo: string; dias: number; mensagem: string }[];
};

export function MontarComIA({ onCriou, onFechar }: { onCriou: () => unknown; onFechar: () => void }) {
  const [desc, setDesc] = useState('');
  const [sug, setSug] = useState<Sugestao[] | null>(null);
  const [criados, setCriados] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const pedir = async () => {
    setOcupado(true);
    setErro('');
    setSug(null);
    setCriados({});
    try {
      setSug((await chamar<{ modelos: Sugestao[] }>('/api/construtor/ia-modelos', { method: 'POST', body: { descricao: desc } })).modelos);
    } catch (e) {
      setErro(msg(e, 'AI 未能生成方案。'));
    } finally {
      setOcupado(false);
    }
  };
  const criar = async (i: number) => {
    const m = sug![i];
    setOcupado(true);
    setErro('');
    try {
      const novo = await chamar<{ id: string }>('/api/processos/modelos', { method: 'POST', body: { nome: m.nome, descricao: m.descricao, dias_uteis: m.dias_uteis, etapas: m.etapas } });
      if (m.pos_venda.length) await chamar(`/api/processos/modelos/${novo.id}/pos-venda`, { method: 'PUT', body: { itens: m.pos_venda } });
      setCriados((c) => ({ ...c, [i]: novo.id }));
      await onCriou();
    } catch (e) {
      setErro(msg(e, '无法创建模板。'));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className="cab-bloco ia-montar" aria-label="用 AI 生成模板">
      <div className="cab-cabeca">
        <h3><Wand2 size={16} /> 用 AI 生成模板</h3>
        <button type="button" className="btn pp-icone" aria-label="关闭" onClick={onFechar}><X size={14} /></button>
      </div>
      <p className="ng-nota">请描述企业的销售内容以及从成交到交付的工作流程。AI 会给出建议，您审核后只创建需要的模板，之后所有内容都可以编辑。</p>
      <textarea className="input" rows={3} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={2000} placeholder="例如：我们是一家定制家具厂，主营定制家具：上门测量 → 3D 设计（最多 2 次修改）→ 确认 → 15 天生产 → 上门安装，并提供 1 年质保。" />
      <div className="pv-form-botoes">
        <button type="button" className="btn btn-acao" disabled={ocupado || desc.trim().length < 15} onClick={pedir}>
          <Sparkles size={14} /> {ocupado && !sug ? '生成中…' : sug ? '重新生成' : '生成'}
        </button>
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {sug && (
        <div className="ia-sugestoes">
          {sug.map((m, i) => (
            <article key={i} className="ia-sugestao">
              <div className="cab-cabeca">
                <div>
                  <strong>{m.nome}</strong>
                  {m.descricao && <small> · {m.descricao}</small>}
                </div>
                {criados[i] ? (
                  <span className="pc-saude ok"><Check size={12} /> 已创建</span>
                ) : (
                  <button type="button" className="btn btn-acao" disabled={ocupado} onClick={() => criar(i)}>创建此模板</button>
                )}
              </div>
              <ol className="ia-etapas">
                {m.etapas.map((e, k) => (
                  <li key={k}>
                    <strong>{e.nome}</strong> · {e.duracao_dias} 天{m.dias_uteis ? '（工作日）' : ''}
                    {e.entregaveis.length > 0 && <small> · 交付物：{e.entregaveis.map((x) => x.nome).join('、')}</small>}
                  </li>
                ))}
              </ol>
              {m.pos_venda.length > 0 && <p className="ng-nota">售后：{m.pos_venda.map((p) => `${p.titulo}（${p.dias} 天）`).join(' · ')}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
