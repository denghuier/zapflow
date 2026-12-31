// Negociações e avaliações do cliente (V2, Fase 3).
// Negociação: tudo o que muda depois do fechamento (serviço a mais, prazo, desconto...). Vale quando o
// cliente aceita; aí o cronograma e o financeiro mudam sozinhos. Avaliações: notas das entregas e NPS.
import React, { useCallback, useEffect, useState } from 'react';
import { Check, Handshake, Plus, Send, Star, X } from 'lucide-react';
import { chamar, dataBr, reais } from '../lib/processos';

export type Negociacao = {
  id: string;
  numero: string;
  processo: { id: string; numero: string; titulo: string } | null;
  contrato: { id: string; numero: string } | null;
  tipo: string;
  tipoNome: string;
  titulo: string;
  descricao: string;
  valorCents: number;
  vencimento: string | null;
  novaEtapa: { nome: string; dias: number } | null;
  diasExtra: number;
  novoPrometido: string | null;
  tirarEtapas: { id: string; nome: string }[];
  status: 'rascunho' | 'enviada' | 'aceita' | 'recusada' | 'cancelada';
  statusNome: string;
  origem: string;
  criadoEm: string;
  canalDecisao: string | null;
  decididoPor: string | null;
  motivoRecusa: string | null;
  efeitos: { tipo: string; texto: string }[];
};
type ProcessoOpcao = { id: string; numero: string; titulo: string; etapas?: { id: string; nome: string; status: string }[] };

const TIPOS: Record<string, string> = {
  servico_extra: '额外服务',
  mudanca_escopo: '范围变更',
  prazo: '新期限',
  desconto: '折扣',
  cancelamento_parcial: '部分取消',
  outro: '其他',
};
const CANAL: Record<string, string> = { whatsapp: '通过 WhatsApp', link: '通过链接', equipe: '由团队登记' };

function resumoEfeitos(n: Negociacao) {
  const out: string[] = [];
  if (n.valorCents > 0) out.push(`+${reais(n.valorCents)}`);
  if (n.valorCents < 0) out.push(`折扣 ${reais(-n.valorCents)}`);
  if (n.novaEtapa) out.push(`阶段“${n.novaEtapa.nome}”`);
  if (n.diasExtra) out.push(`+${n.diasExtra} 天`);
  if (n.novoPrometido) out.push(`交付 ${dataBr(n.novoPrometido)}`);
  if (n.tirarEtapas.length) out.push(`移除：${n.tirarEtapas.map((e) => e.nome).join(', ')}`);
  return out.join(' · ');
}

/** Formulário de nova negociação (rascunho). No painel do processo, `processo` vem fixo. */
export function NegociacaoForm({
  clienteId,
  processos,
  processoFixo,
  inicial,
  onPronto,
  onCancelar,
}: {
  clienteId: string;
  processos: ProcessoOpcao[];
  processoFixo?: ProcessoOpcao;
  inicial?: Negociacao;
  onPronto: (n: Negociacao) => void;
  onCancelar: () => void;
}) {
  const [f, setF] = useState(() => ({
    tipo: inicial?.tipo || 'servico_extra',
    titulo: inicial?.titulo || '',
    descricao: inicial?.descricao || '',
    processo_id: processoFixo?.id || inicial?.processo?.id || '',
    sinal: (inicial?.valorCents || 0) < 0 ? '-' : '+',
    valor: inicial?.valorCents ? String(Math.abs(inicial.valorCents) / 100).replace('.', ',') : '',
    vencimento: inicial?.vencimento || '',
    etapaNome: inicial?.novaEtapa?.nome || '',
    etapaDias: String(inicial?.novaEtapa?.dias ?? 3),
    diasExtra: inicial?.diasExtra ? String(inicial.diasExtra) : '',
    novoPrometido: inicial?.novoPrometido || '',
    tirar: inicial?.tirarEtapas.map((e) => e.id) || ([] as string[]),
  }));
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const proc = processoFixo || processos.find((p) => p.id === f.processo_id);
  const etapasAbertas = (proc?.etapas || []).filter((e) => !['concluida', 'pulada'].includes(e.status));
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  // Sugestão de sinal pelo tipo: desconto é a menos, serviço a mais é a mais.
  const mudarTipo = (tipo: string) => setF((x) => ({ ...x, tipo, sinal: tipo === 'desconto' || tipo === 'cancelamento_parcial' ? '-' : x.sinal === '-' && tipo === 'servico_extra' ? '+' : x.sinal }));

  return (
    <form
      className="ng-form"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setErro('');
        const centavos = Math.round(Number(String(f.valor || '0').replace(/\./g, '').replace(',', '.')) * 100);
        if (!Number.isFinite(centavos)) return setErro('金额无效。');
        const corpo = {
          cliente_id: clienteId,
          tipo: f.tipo,
          titulo: f.titulo,
          descricao: f.descricao,
          processo_id: f.processo_id || null,
          valor_cents: f.sinal === '-' ? -centavos : centavos,
          vencimento: centavos && f.sinal === '+' ? f.vencimento || null : null,
          nova_etapa: f.etapaNome.trim() ? { nome: f.etapaNome, dias: Number(f.etapaDias) } : null,
          dias_extra: Number(f.diasExtra || 0),
          novo_prometido: f.novoPrometido || null,
          tirar_etapas: f.tirar,
        };
        setOcupado(true);
        try {
          onPronto(inicial ? await chamar<Negociacao>(`/api/negociacoes/${inicial.id}`, { method: 'PUT', body: corpo }) : await chamar<Negociacao>('/api/negociacoes', { method: 'POST', body: corpo }));
        } catch (e) {
          setErro(e instanceof Error ? e.message : '保存失败。');
        } finally {
          setOcupado(false);
        }
      }}
    >
      <div className="ng-linha">
        <label className="pn-campo"><span>类型</span>
          <select className="input" value={f.tipo} onChange={(e) => mudarTipo(e.target.value)}>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="pn-campo ng-largo"><span>内容</span><input className="input" required autoFocus maxLength={160} value={f.titulo} placeholder="例如：网站英文翻译" onChange={(e) => set('titulo', e.target.value)} /></label>
      </div>
      <label className="pn-campo"><span>给客户的详情（可选）</span><textarea className="input" rows={2} maxLength={2000} value={f.descricao} onChange={(e) => set('descricao', e.target.value)} /></label>
      {!processoFixo && processos.length > 0 && (
        <label className="pn-campo"><span>流程（用于调整进度计划）</span>
          <select className="input" value={f.processo_id} onChange={(e) => setF((x) => ({ ...x, processo_id: e.target.value, tirar: [] }))}>
            <option value="">暂无：仅金额</option>
            {processos.map((p) => <option key={p.id} value={p.id}>{p.numero} · {p.titulo}</option>)}
          </select>
        </label>
      )}

      <fieldset className="ng-efeitos">
        <legend>客户接受后的变更</legend>
        <div className="ng-linha">
          <label className="pn-campo"><span>金额</span>
            <span className="ng-valor">
              <select className="input" aria-label="增加或减少" value={f.sinal} onChange={(e) => set('sinal', e.target.value)}>
                <option value="+">增加</option>
                <option value="-">折扣</option>
              </select>
              <input className="input" inputMode="decimal" placeholder="0,00" value={f.valor} onChange={(e) => set('valor', e.target.value.replace(/[^\d,.]/g, ''))} aria-label="金额（元）" />
            </span>
          </label>
          {f.sinal === '+' && f.valor && <label className="pn-campo"><span>到期日</span><input className="input" type="date" value={f.vencimento} onChange={(e) => set('vencimento', e.target.value)} /></label>}
        </div>
        {f.sinal === '-' && f.valor && <small className="ng-nota">折扣将抵扣最后一个可容纳的未结分期。</small>}
        {proc ? (
          <>
            <div className="ng-linha">
              <label className="pn-campo ng-largo"><span>新增进度阶段</span><input className="input" maxLength={120} value={f.etapaNome} placeholder="例如：翻译" onChange={(e) => set('etapaNome', e.target.value)} /></label>
              {f.etapaNome.trim() && <label className="pn-campo"><span>天数</span><input className="input" type="number" min={0} max={3650} value={f.etapaDias} onChange={(e) => set('etapaDias', e.target.value)} /></label>}
            </div>
            <div className="ng-linha">
              <label className="pn-campo"><span>当前阶段延长天数</span><input className="input" type="number" min={0} max={3650} value={f.diasExtra} onChange={(e) => set('diasExtra', e.target.value)} /></label>
              <label className="pn-campo"><span>新承诺日期</span><input className="input" type="date" value={f.novoPrometido} onChange={(e) => set('novoPrometido', e.target.value)} /></label>
            </div>
            {etapasAbertas.length > 0 && (
              <div className="ng-tirar">
                <span>从进度计划移除</span>
                {etapasAbertas.map((e) => (
                  <label key={e.id} className="pp-check">
                    <input type="checkbox" checked={f.tirar.includes(e.id)} onChange={(ev) => set('tirar', ev.target.checked ? [...f.tirar, e.id] : f.tirar.filter((x) => x !== e.id))} /> {e.nome}
                  </label>
                ))}
              </div>
            )}
          </>
        ) : (
          <small className="ng-nota">选择一个流程以修改期限或阶段。</small>
        )}
      </fieldset>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      <div className="pp-nova-botoes">
        <button type="button" className="btn" onClick={onCancelar}>取消</button>
        <button type="submit" className="btn btn-acao" disabled={ocupado}>{inicial ? '保存草稿' : '创建草稿'}</button>
      </div>
    </form>
  );
}

/** Linha de uma negociação com as ações do momento (enviar, registrar resposta, cancelar). */
export function NegociacaoItem({ n, onMudou, onEditar }: { n: Negociacao; onMudou: (n: Negociacao, aviso?: string) => void; onEditar?: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [registrar, setRegistrar] = useState<{ decisao: 'aceita' | 'recusada'; quem: string; motivo: string } | null>(null);
  const fazer = async (url: string, body: unknown, aviso?: (r: any) => string) => {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamar<any>(url, { method: 'POST', body });
      onMudou(r.negociacao || r, aviso?.(r));
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : '操作失败。');
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const aberta = n.status === 'rascunho' || n.status === 'enviada';
  return (
    <li className={`ng-item ${n.status}`}>
      <div className="ng-item-topo">
        <span className="mono">{n.numero}</span>
        <strong>{n.titulo}</strong>
        <span className={`ng-status ${n.status}`}>{n.statusNome}</span>
      </div>
      <small className="ng-item-meta">
        {n.tipoNome}
        {n.processo ? ` · ${n.processo.numero}` : ''}
        {resumoEfeitos(n) ? ` · ${resumoEfeitos(n)}` : ''}
        {n.origem === 'ajuste_excedente' && n.status === 'rascunho' ? ' · 因超出调整轮次而创建：请设定金额和期限' : ''}
      </small>
      {n.status === 'aceita' && n.efeitos.length > 0 && <small className="ng-item-efeitos"><Check size={12} /> {CANAL[n.canalDecisao || 'equipe']}{n.decididoPor && n.canalDecisao === 'equipe' ? ` (${n.decididoPor})` : ''}: {n.efeitos.map((e) => e.texto).join('; ')}</small>}
      {n.status === 'recusada' && <small className="ng-item-efeitos">已拒绝 {CANAL[n.canalDecisao || 'equipe']}{n.motivoRecusa ? `: “${n.motivoRecusa}”` : ''}</small>}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {aberta && !registrar && (
        <div className="ng-item-acoes">
          {n.status === 'rascunho' && onEditar && <button type="button" className="btn rdt-mini" disabled={ocupado} onClick={onEditar}>编辑</button>}
          <button type="button" className="btn btn-acao rdt-mini" disabled={ocupado} onClick={() => fazer(`/api/negociacoes/${n.id}/enviar`, {}, (r) => (r.enviado ? '已通过 WhatsApp 发送。' : `仅留在对话中：WhatsApp 未发送${r.motivo ? `（${r.motivo}）` : ''}。`))}>
            <Send size={13} /> {n.status === 'enviada' ? '重新发送' : '发送给客户'}
          </button>
          <button type="button" className="btn rdt-mini" disabled={ocupado} onClick={() => setRegistrar({ decisao: 'aceita', quem: '', motivo: '' })}>登记回复</button>
          <button type="button" className="btn btn-quieto rdt-mini" disabled={ocupado} onClick={() => fazer(`/api/negociacoes/${n.id}/decidir`, { decisao: 'cancelada' }, (r: Negociacao) => `${r.numero} 已取消。`)}><X size={13} /> 取消</button>
        </div>
      )}
      {registrar && (
        <form
          className="ng-registrar"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (await fazer(`/api/negociacoes/${n.id}/decidir`, registrar, (r: Negociacao) => (r.status === 'aceita' ? `${r.numero} 已接受${r.efeitos.length ? `：${r.efeitos.map((e) => e.texto).join('; ')}` : ''}。` : `${r.numero} 已拒绝。`))) setRegistrar(null);
          }}
        >
          <div className="pp-virar-opcoes" role="radiogroup" aria-label="客户回复">
            <label className="pp-check"><input type="radio" name={`dec-${n.id}`} checked={registrar.decisao === 'aceita'} onChange={() => setRegistrar({ ...registrar, decisao: 'aceita' })} /> 已接受</label>
            <label className="pp-check"><input type="radio" name={`dec-${n.id}`} checked={registrar.decisao === 'recusada'} onChange={() => setRegistrar({ ...registrar, decisao: 'recusada' })} /> 已拒绝</label>
          </div>
          <input className="input" aria-label="沟通方式" placeholder="如何沟通？例如：电话、会议" value={registrar.quem} onChange={(e) => setRegistrar({ ...registrar, quem: e.target.value })} />
          {registrar.decisao === 'recusada' && <input className="input" aria-label="原因" placeholder="原因（可选）" value={registrar.motivo} onChange={(e) => setRegistrar({ ...registrar, motivo: e.target.value })} />}
          <div className="pp-nova-botoes">
            <button type="button" className="btn rdt-mini" onClick={() => setRegistrar(null)}>返回</button>
            <button type="submit" className="btn btn-acao rdt-mini" disabled={ocupado}>{registrar.decisao === 'aceita' ? '登记接受并生效' : '登记拒绝'}</button>
          </div>
        </form>
      )}
    </li>
  );
}

/** Bloco da cabine: negociações do cliente. */
export function Negociacoes({ clienteId, processos, onMudou, sinal }: { clienteId: string; processos: ProcessoOpcao[]; onMudou?: () => void; /** muda quando a cabine recarrega */ sinal?: unknown }) {
  const [lista, setLista] = useState<Negociacao[] | null>(null);
  const [pode, setPode] = useState(true);
  const [form, setForm] = useState<{ editar?: Negociacao } | null>(null);
  const [aviso, setAviso] = useState('');
  const [verTodas, setVerTodas] = useState(false);
  const carregar = useCallback(async () => {
    try {
      setLista((await chamar<{ negociacoes: Negociacao[] }>(`/api/negociacoes?cliente=${encodeURIComponent(clienteId)}`)).negociacoes);
    } catch (e) {
      if ((e as { status?: number }).status === 403) setPode(false);
    }
  }, [clienteId]);
  useEffect(() => {
    void carregar();
  }, [carregar, sinal]);
  if (!pode || !lista) return null;
  const abertas = lista.filter((n) => n.status === 'rascunho' || n.status === 'enviada');
  const fechadas = lista.filter((n) => !(n.status === 'rascunho' || n.status === 'enviada'));
  const mostrar = verTodas ? lista : abertas.concat(fechadas.slice(0, 3));
  return (
    <section className="cab-bloco ng" aria-label="商机">
      <div className="cab-cabeca">
        <h3><Handshake size={15} /> 商机</h3>
        {!form && <button type="button" className="btn rdt-mini" onClick={() => setForm({})}><Plus size={13} /> 商机</button>}
      </div>
      {aviso && <p className="pp-ok" role="status">{aviso}</p>}
      {form && (
        <NegociacaoForm
          clienteId={clienteId}
          processos={processos}
          inicial={form.editar}
          onCancelar={() => setForm(null)}
          onPronto={() => {
            setForm(null);
            setAviso('草稿已保存。请检查并发送给客户：客户接受后才生效。');
            void carregar();
          }}
        />
      )}
      {mostrar.length ? (
        <ul className="ng-lista">
          {mostrar.map((n) => (
            <NegociacaoItem
              key={n.id}
              n={n}
              onEditar={() => setForm({ editar: n })}
              onMudou={(_, a) => {
                setAviso(a || '');
                void carregar();
                onMudou?.();
              }}
            />
          ))}
        </ul>
      ) : (
        !form && <p className="cab-vazio">暂无成交后的变更。额外服务、新期限或折扣都在这里登记，客户接受后进度计划和财务会自动更新。</p>
      )}
      {fechadas.length > 3 && <button type="button" className="btn btn-quieto cab-mais" onClick={() => setVerTodas((v) => !v)}>{verTodas ? '收起' : `查看全部（${lista.length}）`}</button>}
    </section>
  );
}

type Avaliacao = { id: string; tipo: 'entrega' | 'nps'; pergunta: string; pedidoEm: string; nota: number | null; comentario: string; canal: string | null; respondidoEm: string | null };

/** Bloco da cabine: notas das entregas e NPS. Só aparece se já pediu alguma. */
export function Avaliacoes({ clienteId, sinal }: { clienteId: string; sinal?: unknown }) {
  const [r, setR] = useState<{ avaliacoes: Avaliacao[]; ultimoNps: number | null; mediaEntregas: number | null } | null>(null);
  useEffect(() => {
    chamar<typeof r>(`/api/contacts/${clienteId}/avaliacoes`).then(setR).catch(() => setR(null));
  }, [clienteId, sinal]);
  if (!r || !r.avaliacoes.length) return null;
  const tom = (n: number | null) => (n === null ? '' : n >= 9 ? 'ok' : n >= 7 ? 'risco' : 'atraso');
  return (
    <section className="cab-bloco av" aria-label="客户评价">
      <div className="cab-cabeca">
        <h3><Star size={15} /> 评价</h3>
        <span className="av-resumo">
          {r.ultimoNps !== null && <span className={`pc-saude ${tom(r.ultimoNps)}`}>NPS {r.ultimoNps}</span>}
          {r.mediaEntregas !== null && <span className={`pc-saude ${tom(r.mediaEntregas)}`}>交付评分 {String(r.mediaEntregas).replace('.', ',')}</span>}
        </span>
      </div>
      <ul className="av-lista">
        {r.avaliacoes.slice(0, 6).map((a) => (
          <li key={a.id}>
            <span className={`av-nota ${tom(a.nota)}`}>{a.nota ?? '…'}</span>
            <span className="av-texto">
              <strong>{a.tipo === 'nps' ? 'NPS' : '交付'}</strong> · {a.nota === null ? '等待客户回复' : a.comentario ? `“${a.comentario}”` : '无评论'}
            </span>
            <small>{dataBr((a.respondidoEm || a.pedidoEm).slice(0, 10))}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
