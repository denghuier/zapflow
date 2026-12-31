// Painel de um processo: etapas com as 4 datas, ações, prazo com impacto e o cronograma deste cliente.
import { ResumoDoProcesso } from './IaV2';
import { HorasDoProcesso } from './Horas';
import { DependenciasDoProcesso } from './Dependencias';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  BookmarkPlus,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  CirclePause,
  CirclePlay,
  History,
  Handshake,
  MessageSquareText,
  ThumbsUp,
  Lock,
  LockOpen,
  Play,
  Plus,
  SkipForward,
  X,
} from 'lucide-react';
import {
  chamar,
  dataBr,
  SAUDE,
  STATUS_ETAPA,
  TRAVAS,
  type Etapa,
  type Impacto,
  type Pessoa,
  type Processo,
  type Validacao,
} from '../lib/processos';
import { NegociacaoForm, NegociacaoItem, type Negociacao } from './Negociacoes';
import { CamposProprios } from './CamposProprios';
import { RecursosDoProcesso } from './RecursosDoProcesso';

type Pedido =
  | { tipo: 'pular' | 'cancelar'; etapa?: Etapa }
  | { tipo: 'travar' | 'pausar'; etapa?: Etapa }
  | { tipo: 'prazo'; etapa: Etapa; campo: 'prevista' | 'comprometida' };

const quando = (iso: string) => new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' });

export function ProcessoPainel({ processoId, onFechar, onMudou, abrirProcesso }: { processoId: string; onFechar: () => void; onMudou: () => void; abrirProcesso?: (id: string) => void }) {
  const [p, setP] = useState<Processo | null>(null);
  const [equipe, setEquipe] = useState<Pessoa[]>([]);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const [novaEtapa, setNovaEtapa] = useState<{ nome: string; duracao: string; depois: string } | null>(null);
  const [verHistorico, setVerHistorico] = useState(false);
  const [virarModelo, setVirarModelo] = useState<{ modo: 'novo' | 'atualizar'; nome: string } | null>(null);
  const [aviso, setAviso] = useState('');
  const [validacoes, setValidacoes] = useState<Validacao[]>([]);
  const [aprovar, setAprovar] = useState<{ entregavelId: string; link: string; mensagem: string } | null>(null);
  const [resposta, setResposta] = useState<{ validacaoId: string; decisao: 'aprovado' | 'ajuste' | 'cancelado'; comentario: string; quem: string } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [negociar, setNegociar] = useState(false);
  const [negociacoes, setNegociacoes] = useState<Negociacao[]>([]);

  const carregar = useCallback(async () => {
    try {
      setP(await chamar<Processo>(`/api/processos/${processoId}`));
      chamar<{ validacoes: Validacao[] }>(`/api/processos/${processoId}/validacoes`).then((r) => setValidacoes(r.validacoes)).catch(() => setValidacoes([]));
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, [processoId]);

  useEffect(() => {
    void carregar();
    chamar<{ pessoas: Pessoa[] }>('/api/processos/equipe')
      .then((r) => setEquipe(r.pessoas))
      .catch(() => setEquipe([]));
  }, [carregar]);

  const clienteDoProcesso = p?.cliente_id;
  const carregarNegociacoes = useCallback(async () => {
    if (!clienteDoProcesso) return;
    try {
      const r = await chamar<{ negociacoes: Negociacao[] }>(`/api/negociacoes?cliente=${encodeURIComponent(clienteDoProcesso)}`);
      setNegociacoes(r.negociacoes.filter((n) => n.processo?.id === processoId));
    } catch {
      setNegociacoes([]);
    }
  }, [clienteDoProcesso, processoId]);
  useEffect(() => {
    void carregarNegociacoes();
  }, [carregarNegociacoes]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !pedido && onFechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onFechar, pedido]);

  const agir = async (url: string, body: unknown, method: 'POST' | 'PATCH' = 'POST') => {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamar<Processo | { processo: Processo }>(url, { method, body });
      setP('processo' in r ? r.processo : r);
      onMudou();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : '操作失败。');
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const acaoEtapa = (e: Etapa, acao: string, extra: Record<string, string> = {}) => agir(`/api/processos/${processoId}/etapas/${e.id}/acao`, { acao, ...extra });
  const editar = (e: Etapa, corpo: Record<string, unknown>) => agir(`/api/processos/${processoId}/etapas/${e.id}`, corpo, 'PATCH');
  const mover = (idx: number, delta: number) => {
    if (!p) return;
    const ids = p.etapas.map((x) => x.id);
    const alvo = idx + delta;
    if (alvo < 0 || alvo >= ids.length) return;
    [ids[idx], ids[alvo]] = [ids[alvo], ids[idx]];
    void agir(`/api/processos/${processoId}/reordenar`, { ordem: ids });
  };

  if (!p) {
    return (
      <div className="pp-fundo" role="presentation" onClick={onFechar}>
        <aside className="pp" role="dialog" aria-modal="true" aria-label="流程" onClick={(e) => e.stopPropagation()}>
          <p className="pp-vazio">{erro || '加载中…'}</p>
        </aside>
      </div>
    );
  }

  const aberto = p.status !== 'concluido' && p.status !== 'cancelado';
  const saude = SAUDE[p.resumo.saude];
  const atrasoFinal = p.resumo.fimPrevisto > p.resumo.fimPlanejado;

  return (
    <div className="pp-fundo" role="presentation" onClick={onFechar}>
      <aside className="pp" role="dialog" aria-modal="true" aria-labelledby="pp-titulo" onClick={(e) => e.stopPropagation()}>
        <header className="pp-topo">
          <div className="pp-topo-texto">
            <span className="pp-num mono">{p.numero}</span>
            <h2 id="pp-titulo">{p.titulo}</h2>
            <p>
              {p.cliente?.name}
              {p.contrato && <> · 合同 {p.contrato.numero || p.contrato.title}</>}
              {p.modelo && <> · 模板 “{p.modelo.nome}”{p.modelo.desatualizado ? '（旧版本）' : ''}</>}
              {' · '}
              {p.dias_uteis ? '工作日' : '自然日'}
            </p>
          </div>
          <span className={`pc-saude ${saude.tom}`}>{saude.nome}</span>
          <button type="button" className="btn pp-icone" aria-label="关闭" onClick={onFechar}>
            <X size={18} />
          </button>
        </header>

        <div className="pp-datas">
          <div><small>开始</small><strong>{dataBr(p.inicio)}</strong></div>
          <div><small>计划结束</small><strong>{dataBr(p.resumo.fimPlanejado)}</strong></div>
          <div className={atrasoFinal ? 'alerta' : ''}><small>预计结束</small><strong>{dataBr(p.resumo.fimPrevisto)}</strong></div>
          <div className={p.resumo.prometido && p.resumo.fimPrevisto > p.resumo.prometido ? 'alerta' : ''}><small>对客户承诺</small><strong>{dataBr(p.resumo.prometido)}</strong></div>
          <div><small>进度</small><strong>{p.resumo.progresso}%</strong></div>
        </div>

        {p.status === 'pausado' && (
          <div className="pp-faixa pausa">
            <CirclePause size={16} /> 已暂停（{TRAVAS.find((t) => t.id === p.pausa_tipo)?.nome || '其他'}）：{p.pausa_motivo}。恢复前期限不计时。
          </div>
        )}
        {erro && <p className="proposal-error pp-erro" role="alert">{erro}</p>}

        <ResumoDoProcesso key={p.id} processoId={p.id} />
        <div className="pp-acoes-topo">
          {aberto && p.status !== 'pausado' && (
            <button type="button" className="btn" disabled={ocupado} onClick={() => setPedido({ tipo: 'pausar' })}><CirclePause size={14} /> 暂停</button>
          )}
          {p.status === 'pausado' && (
            <button type="button" className="btn btn-acao" disabled={ocupado} onClick={() => agir(`/api/processos/${p.id}/acao`, { acao: 'retomar' })}><CirclePlay size={14} /> 恢复</button>
          )}
          {aberto && (
            <button type="button" className="btn" disabled={ocupado} onClick={() => setNovaEtapa({ nome: '', duracao: '3', depois: p.etapas.at(-1)?.id || '' })}><Plus size={14} /> 阶段</button>
          )}
          {aberto && (
            <button
              type="button"
              className="btn"
              disabled={ocupado}
              title="流程摘要，可通过 WhatsApp 发给客户"
              onClick={async () => {
                try {
                  setStatus((await chamar<{ texto: string }>(`/api/processos/${p.id}/status-cliente`)).texto);
                } catch (e) {
                  setErro(e instanceof Error ? e.message : '无法生成进度状态。');
                }
              }}
            >
              <MessageSquareText size={14} /> 给客户的进度
            </button>
          )}
          {aberto && <button type="button" className="btn" disabled={ocupado} title="额外服务、新期限、折扣：客户接受后才生效" onClick={() => setNegociar(true)}><Handshake size={14} /> 协商</button>}
          <button type="button" className="btn" onClick={() => setVerHistorico((v) => !v)}><History size={14} /> 历史记录（{p.eventos.length}）</button>
          <button type="button" className="btn" disabled={ocupado} title="这个客户的时间安排效果不错？保存为模板。" onClick={() => setVirarModelo({ modo: 'novo', nome: '' })}><BookmarkPlus size={14} /> 保存为模板</button>
          {aberto && (
            <button type="button" className="btn btn-quieto pp-cancelar" disabled={ocupado} onClick={() => setPedido({ tipo: 'cancelar' })}><Ban size={14} /> 取消流程</button>
          )}
        </div>

        {aviso && <p className="pp-ok" role="status">{aviso}</p>}

        {status !== null && (
          <form
            className="pp-nova pp-status"
            onSubmit={async (ev) => {
              ev.preventDefault();
              setOcupado(true);
              try {
                const r = await chamar<{ enviado: boolean; motivo: string | null }>(`/api/processos/${p.id}/status-cliente`, { method: 'POST', body: { texto: status } });
                setStatus(null);
                setAviso(r.enviado ? '进度状态已通过 WhatsApp 发送。' : `进度状态已保存在对话中：WhatsApp 未发送${r.motivo ? `（${r.motivo}）` : ''}。`);
                onMudou();
              } catch (e) {
                setErro(e instanceof Error ? e.message : '无法发送。');
              } finally {
                setOcupado(false);
              }
            }}
          >
            <label className="pn-campo pp-largo"><span>给客户的进度状态（发送前可编辑）</span><textarea className="input" rows={8} value={status} onChange={(e) => setStatus(e.target.value)} /></label>
            <div className="pp-nova-botoes">
              <button type="button" className="btn" onClick={() => setStatus(null)}>取消</button>
              <button type="submit" className="btn btn-acao" disabled={ocupado || !status.trim()}>通过 WhatsApp 发送</button>
            </div>
          </form>
        )}

        {negociar && (
          <div className="pp-nova pp-negociar">
            <strong className="pp-largo">此流程的新商机</strong>
            <NegociacaoForm
              clienteId={p.cliente_id}
              processos={[]}
              processoFixo={{ id: p.id, numero: p.numero, titulo: p.titulo, etapas: p.etapas }}
              onCancelar={() => setNegociar(false)}
              onPronto={() => {
                setNegociar(false);
                setAviso('草稿已创建。请发送给客户：时间安排和财务仅在客户接受后才会变更。');
                void carregarNegociacoes();
              }}
            />
          </div>
        )}
        {negociacoes.some((n) => n.status === 'rascunho' || n.status === 'enviada') && (
          <ul className="ng-lista pp-negociacoes" aria-label="此流程的商机">
            {negociacoes
              .filter((n) => n.status === 'rascunho' || n.status === 'enviada')
              .map((n) => (
                <NegociacaoItem
                  key={n.id}
                  n={n}
                  onMudou={(_, a) => {
                    setAviso(a || '');
                    void carregarNegociacoes();
                    void carregar();
                    onMudou();
                  }}
                />
              ))}
          </ul>
        )}
        {virarModelo && (
          <form
            className="pp-nova pp-virar"
            onSubmit={async (ev) => {
              ev.preventDefault();
              setErro('');
              setOcupado(true);
              try {
                const m = await chamar<{ nome: string; versao: number }>(`/api/processos/${p.id}/salvar-como-modelo`, { method: 'POST', body: virarModelo });
                setVirarModelo(null);
                setAviso(virarModelo.modo === 'atualizar' ? `模板 “${m.nome}” 已更新（版本 ${m.versao}）。之后新建的流程将沿用此模板。` : `模板 “${m.nome}” 已创建。请在 流程 › 模板 中关联商品。`);
                await carregar();
                onMudou();
              } catch (e) {
                setErro(e instanceof Error ? e.message : '无法保存模板。');
              } finally {
                setOcupado(false);
              }
            }}
          >
            <div className="pp-largo pp-virar-opcoes" role="radiogroup" aria-label="保存方式">
              <label className="pp-check"><input type="radio" name="virar" checked={virarModelo.modo === 'novo'} onChange={() => setVirarModelo({ ...virarModelo, modo: 'novo' })} /> 新建模板</label>
              {p.modelo && (
                <label className="pp-check"><input type="radio" name="virar" checked={virarModelo.modo === 'atualizar'} onChange={() => setVirarModelo({ ...virarModelo, modo: 'atualizar' })} /> 更新 “{p.modelo.nome}” <small>（其他客户已打开的流程不变）</small></label>
              )}
            </div>
            {virarModelo.modo === 'novo' && (
              <label className="pn-campo pp-largo"><span>模板名称</span><input className="input" autoFocus value={virarModelo.nome} placeholder={`${p.titulo}（来自 ${p.numero}）`} onChange={(e) => setVirarModelo({ ...virarModelo, nome: e.target.value })} /></label>
            )}
            <small className="pp-largo pp-virar-nota">未被移除的阶段会纳入，包含约定的工期、顺序、负责人和交付物。等待和暂停不计入。</small>
            <div className="pp-nova-botoes">
              <button type="button" className="btn" onClick={() => setVirarModelo(null)}>取消</button>
              <button type="submit" className="btn btn-acao" disabled={ocupado}>{virarModelo.modo === 'atualizar' ? '更新模板' : '创建模板'}</button>
            </div>
          </form>
        )}

        {novaEtapa && (
          <form
            className="pp-nova"
            onSubmit={async (ev) => {
              ev.preventDefault();
              if (await agir(`/api/processos/${p.id}/etapas`, { nome: novaEtapa.nome, duracao_dias: Number(novaEtapa.duracao), depois_de: novaEtapa.depois || undefined })) setNovaEtapa(null);
            }}
          >
            <label className="pn-campo pp-largo"><span>仅此客户的阶段</span><input className="input" autoFocus required value={novaEtapa.nome} onChange={(e) => setNovaEtapa({ ...novaEtapa, nome: e.target.value })} placeholder="例如：翻译成英文" /></label>
            <label className="pn-campo"><span>天数</span><input className="input" type="number" min={0} max={3650} value={novaEtapa.duracao} onChange={(e) => setNovaEtapa({ ...novaEtapa, duracao: e.target.value })} /></label>
            <label className="pn-campo"><span>在此之后</span>
              <select className="input" value={novaEtapa.depois} onChange={(e) => setNovaEtapa({ ...novaEtapa, depois: e.target.value })}>
                {p.etapas.filter((e) => e.status !== 'pulada').map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            </label>
            <div className="pp-nova-botoes">
              <button type="button" className="btn" onClick={() => setNovaEtapa(null)}>取消</button>
              <button type="submit" className="btn btn-acao" disabled={ocupado}>加入时间安排</button>
            </div>
          </form>
        )}

        <ol className="pp-etapas">
          {p.etapas.map((e, idx) => {
            const encerrada = e.status === 'concluida' || e.status === 'pulada';
            const podeEditar = aberto && !encerrada && p.status !== 'pausado';
            const aberta = abertas[e.id] ?? (e.status === 'andamento' || e.status === 'bloqueada');
            const entregue = e.entregaveis.filter((x) => x.status === 'entregue').length;
            return (
              <li key={e.id} className={`pp-etapa s-${e.status}${e.atrasada ? ' atrasada' : ''}`}>
                <div className="pp-etapa-linha">
                  <span className="pp-marca" aria-hidden>
                    {e.status === 'concluida' ? <CheckCircle2 size={18} /> : e.status === 'bloqueada' ? <Lock size={16} /> : e.status === 'pulada' ? <SkipForward size={16} /> : e.status === 'andamento' ? <Play size={15} /> : <Circle size={16} />}
                  </span>
                  <button type="button" className="pp-etapa-nome" onClick={() => setAbertas((a) => ({ ...a, [e.id]: !aberta }))} aria-expanded={aberta}>
                    <strong>{e.nome}</strong>
                    <small>
                      {STATUS_ETAPA[e.status]}
                      {e.paralela ? ' · 并行' : ''}
                      {e.responsavel_nome ? ` · ${e.responsavel_nome}` : ''}
                      {e.entregaveis.length ? ` · 已交付 ${entregue}/${e.entregaveis.length}` : ''}
                    </small>
                  </button>
                  <div className="pp-etapa-datas">
                    <span title="预计"><CalendarClock size={12} /> {dataBr(e.status === 'concluida' ? e.data_realizada : e.data_prevista)}</span>
                    {e.atrasada && <em className="pp-flag atraso">已逾期</em>}
                    {e.estouraPromessa && <em className="pp-flag risco">超出承诺</em>}
                  </div>
                  <ChevronDown size={16} className={`pp-seta${aberta ? ' aberta' : ''}`} aria-hidden />
                </div>

                {aberta && (
                  <div className="pp-etapa-corpo">
                    {e.status === 'bloqueada' && (
                      <div className="pp-faixa trava">
                        <Lock size={14} /> 被 <strong>{TRAVAS.find((t) => t.id === e.bloqueio_tipo)?.nome}</strong> 阻塞，自 {e.bloqueado_em ? quando(e.bloqueado_em) : '—'} 起：{e.bloqueio_motivo}
                        {e.bloqueio_tipo === 'cliente' && <small> · 解除阻塞后，停滞的天数会顺延期限（不算团队逾期）。</small>}
                      </div>
                    )}
                    {e.status === 'pulada' && <p className="pp-nota">已从时间安排中移除：{e.pular_motivo}</p>}

                    <div className="pp-quatro">
                      <div><small>计划</small><strong>{dataBr(e.data_planejada)}</strong></div>
                      <div className={e.atrasada ? 'alerta' : ''}>
                        <small>预计{e.prevista_fixada ? '（已调整）' : ''}</small>
                        <strong>{dataBr(e.data_prevista)}</strong>
                        {podeEditar && <button type="button" className="pp-link" onClick={() => setPedido({ tipo: 'prazo', etapa: e, campo: 'prevista' })}>修改</button>}
                      </div>
                      <div><small>实际完成</small><strong>{dataBr(e.data_realizada)}</strong></div>
                      <div className={e.estouraPromessa ? 'alerta' : ''}>
                        <small>对客户承诺</small>
                        <strong>{dataBr(e.data_comprometida)}</strong>
                        {aberto && !encerrada && <button type="button" className="pp-link" onClick={() => setPedido({ tipo: 'prazo', etapa: e, campo: 'comprometida' })}>{e.data_comprometida ? '修改' : '设定'}</button>}
                      </div>
                    </div>
                    {e.espera_cliente_dias > 0 && <p className="pp-nota">等待客户 {e.espera_cliente_dias} 天：期限已顺延。</p>}

                    {podeEditar && (
                      <div className="pp-config">
                        <label className="pn-campo"><span>名称</span><input className="input" defaultValue={e.nome} onBlur={(ev) => ev.target.value.trim() && ev.target.value.trim() !== e.nome && editar(e, { nome: ev.target.value })} /></label>
                        <label className="pn-campo"><span>天数（{p.dias_uteis ? '工作日' : '自然日'}）</span><input className="input" type="number" min={0} max={3650} defaultValue={e.duracao_dias} onBlur={(ev) => Number(ev.target.value) !== e.duracao_dias && editar(e, { duracao_dias: Number(ev.target.value) })} /></label>
                        <label className="pn-campo"><span>负责人</span>
                          <select className="input" value={e.responsavel_id || ''} onChange={(ev) => editar(e, { responsavel_id: ev.target.value || null })}>
                            <option value="">无</option>
                            {equipe.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                          </select>
                        </label>
                        {idx > 0 && (
                          <label className="pp-check"><input type="checkbox" checked={e.paralela} onChange={(ev) => editar(e, { paralela: ev.target.checked })} /> 与上一阶段并行</label>
                        )}
                      </div>
                    )}

                    {(e.entregaveis.length > 0 || podeEditar) && (
                      <div className="pp-entregas">
                        <small>交付物</small>
                        {e.entregaveis.map((x) => {
                          const pedidoAberto = validacoes.find((v) => v.entregavelId === x.id && !v.decisao);
                          const ultimo = validacoes.find((v) => v.entregavelId === x.id && v.decisao && v.decisao !== 'cancelado');
                          const podePedir = aberto && !encerrada && p.status !== 'pausado' && x.aprovacao !== 'aguardando' && x.aprovacao !== 'aprovado';
                          return (
                            <div key={x.id} className="pp-entregavel">
                              <label className={`pp-check${x.status === 'entregue' && x.aprovacao !== 'aguardando' ? ' feito' : ''}`}>
                                <input type="checkbox" disabled={!podeEditar || ocupado || x.aprovacao === 'aguardando'} checked={x.status === 'entregue'} onChange={(ev) => agir(`/api/processos/${p.id}/entregaveis/${x.id}`, { entregue: ev.target.checked })} />
                                {x.nome}
                                {x.obrigatorio && <em className="pp-flag">必需</em>}
                                {x.aprovacao === 'aguardando' && <em className="pp-aprov aguardando">等待客户{x.rodadas ? ` · 第 ${x.rodadas + 1} 轮` : ''}</em>}
                                {x.aprovacao === 'aprovado' && <em className="pp-aprov aprovado"><ThumbsUp size={11} /> 已通过{ultimo?.canal ? `（${ultimo.canal === 'equipe' ? ultimo.decididoPor || '团队' : ultimo.canal === 'whatsapp' ? 'WhatsApp' : '链接'}）` : ''}</em>}
                                {x.aprovacao === 'ajuste' && <em className="pp-aprov ajuste" title={ultimo?.comentario || ''}>要求调整{x.rodadas ? ` · ${x.rodadas} 轮` : ''}{ultimo?.comentario ? `：“${ultimo.comentario}”` : ''}</em>}
                                {x.entregue_em && <small>{x.entregue_por ? `${x.entregue_por}, ` : ''}{quando(x.entregue_em)}</small>}
                              </label>
                              {podePedir && aprovar?.entregavelId !== x.id && (
                                <button type="button" className="pp-link" onClick={() => setAprovar({ entregavelId: x.id, link: x.evidencia || '', mensagem: '' })}>{x.aprovacao === 'ajuste' ? '重新发送' : '请求审批'}</button>
                              )}
                              {pedidoAberto && resposta?.validacaoId !== pedidoAberto.id && (
                                <button type="button" className="pp-link" onClick={() => setResposta({ validacaoId: pedidoAberto.id, decisao: 'aprovado', comentario: '', quem: '' })}>登记回复</button>
                              )}
                              {aprovar?.entregavelId === x.id && (
                                <form
                                  className="pp-aprovar"
                                  onSubmit={async (ev) => {
                                    ev.preventDefault();
                                    setOcupado(true);
                                    setErro('');
                                    try {
                                      const r = await chamar<{ enviado: boolean; motivo: string | null; link: string | null; processo: Processo }>(`/api/processos/${p.id}/entregaveis/${x.id}/aprovacao`, { method: 'POST', body: { link: aprovar.link, mensagem: aprovar.mensagem } });
                                      setP(r.processo);
                                      setAprovar(null);
                                      setAviso(`${r.enviado ? '请求已通过 WhatsApp 发送。' : `请求已保存在对话中：WhatsApp 未发送${r.motivo ? `（${r.motivo}）` : ''}。`} 该阶段正在等待客户：团队期限不计时。${r.link ? '' : ' 没有公开链接时，客户可通过 WhatsApp 回复 APROVO（通过）或 AJUSTE（调整）。'}`);
                                      void carregar();
                                      onMudou();
                                    } catch (err) {
                                      setErro(err instanceof Error ? err.message : '无法发起请求。');
                                    } finally {
                                      setOcupado(false);
                                    }
                                  }}
                                >
                                  <input className="input" type="url" placeholder="交付链接（Drive、Figma…）— 可选" aria-label="交付链接" value={aprovar.link} onChange={(ev) => setAprovar({ ...aprovar, link: ev.target.value })} />
                                  <textarea className="input" rows={2} placeholder={`消息（可选）。默认：“${x.nome} 已准备好，请查看。”`} aria-label="消息" value={aprovar.mensagem} onChange={(ev) => setAprovar({ ...aprovar, mensagem: ev.target.value })} />
                                  <div className="pp-nova-botoes">
                                    <button type="button" className="btn rdt-mini" onClick={() => setAprovar(null)}>取消</button>
                                    <button type="submit" className="btn btn-acao rdt-mini" disabled={ocupado}>发送审批请求</button>
                                  </div>
                                </form>
                              )}
                              {pedidoAberto && resposta?.validacaoId === pedidoAberto.id && (
                                <form
                                  className="pp-aprovar"
                                  onSubmit={async (ev) => {
                                    ev.preventDefault();
                                    setOcupado(true);
                                    setErro('');
                                    try {
                                      const r = await chamar<{ processo: Processo; concluiuEtapa: boolean; negociacaoSugerida: Negociacao | null }>(`/api/processos/${p.id}/validacoes/${resposta.validacaoId}/decidir`, { method: 'POST', body: resposta });
                                      setP(r.processo);
                                      setResposta(null);
                                      setAviso(r.negociacaoSugerida ? `超出了包含的轮次：商机 ${r.negociacaoSugerida.numero} 已存为草稿。请设定金额和期限并发送。` : r.concluiuEtapa ? '已通过。该阶段的所有交付物均已通过：阶段已完成。' : '回复已登记。');
                                      void carregar();
                                      void carregarNegociacoes();
                                      onMudou();
                                    } catch (err) {
                                      setErro(err instanceof Error ? err.message : '无法登记。');
                                    } finally {
                                      setOcupado(false);
                                    }
                                  }}
                                >
                                  <div className="pp-virar-opcoes" role="radiogroup" aria-label="客户回复">
                                    <label className="pp-check"><input type="radio" name={`r-${x.id}`} checked={resposta.decisao === 'aprovado'} onChange={() => setResposta({ ...resposta, decisao: 'aprovado' })} /> 已通过</label>
                                    <label className="pp-check"><input type="radio" name={`r-${x.id}`} checked={resposta.decisao === 'ajuste'} onChange={() => setResposta({ ...resposta, decisao: 'ajuste' })} /> 要求调整</label>
                                    <label className="pp-check"><input type="radio" name={`r-${x.id}`} checked={resposta.decisao === 'cancelado'} onChange={() => setResposta({ ...resposta, decisao: 'cancelado' })} /> 取消请求</label>
                                  </div>
                                  {resposta.decisao !== 'cancelado' && <input className="input" placeholder="通过什么方式？例如：电话" aria-label="通过方式" value={resposta.quem} onChange={(ev) => setResposta({ ...resposta, quem: ev.target.value })} />}
                                  <textarea className="input" rows={2} required={resposta.decisao === 'ajuste'} placeholder={resposta.decisao === 'ajuste' ? '客户要求修改什么？' : '备注（可选）'} aria-label="评论" value={resposta.comentario} onChange={(ev) => setResposta({ ...resposta, comentario: ev.target.value })} />
                                  <div className="pp-nova-botoes">
                                    <button type="button" className="btn rdt-mini" onClick={() => setResposta(null)}>返回</button>
                                    <button type="submit" className="btn btn-acao rdt-mini" disabled={ocupado}>登记</button>
                                  </div>
                                </form>
                              )}
                            </div>
                          );
                        })}
                        {podeEditar && (
                          <form
                            className="pp-add-ent"
                            onSubmit={async (ev) => {
                              ev.preventDefault();
                              const f = ev.currentTarget;
                              const nome = (f.elements.namedItem('nome') as HTMLInputElement).value;
                              if (nome.trim() && (await agir(`/api/processos/${p.id}/etapas/${e.id}/entregaveis`, { nome, obrigatorio: true }))) f.reset();
                            }}
                          >
                            <input className="input" name="nome" placeholder="+ 交付物" aria-label="新交付物" />
                          </form>
                        )}
                      </div>
                    )}

                    {aberto && !encerrada && (
                      <div className="pp-etapa-acoes">
                        {e.status === 'nao_iniciada' && <button type="button" className="btn" disabled={ocupado || p.status === 'pausado'} onClick={() => acaoEtapa(e, 'iniciar')}><Play size={14} /> 开始</button>}
                        {(e.status === 'nao_iniciada' || e.status === 'andamento') && <button type="button" className="btn btn-acao" disabled={ocupado || p.status === 'pausado'} onClick={() => acaoEtapa(e, 'concluir')}><Check size={14} /> 完成</button>}
                        {(e.status === 'nao_iniciada' || e.status === 'andamento') && <button type="button" className="btn" disabled={ocupado || p.status === 'pausado'} onClick={() => setPedido({ tipo: 'travar', etapa: e })}><Lock size={14} /> 阻塞</button>}
                        {e.status === 'bloqueada' && e.bloqueio_tipo !== 'dependencia' && <button type="button" className="btn btn-acao" disabled={ocupado || p.status === 'pausado'} onClick={() => acaoEtapa(e, 'desbloquear')}><LockOpen size={14} /> 解除阻塞</button>}
                        <button type="button" className="btn btn-quieto" disabled={ocupado} onClick={() => setPedido({ tipo: 'pular', etapa: e })}><SkipForward size={14} /> 从时间安排中移除</button>
                        <span className="pp-mover">
                          <button type="button" className="btn pp-icone" aria-label="上移阶段" disabled={ocupado || idx === 0} onClick={() => mover(idx, -1)}><ArrowUp size={14} /></button>
                          <button type="button" className="btn pp-icone" aria-label="下移阶段" disabled={ocupado || idx === p.etapas.length - 1} onClick={() => mover(idx, 1)}><ArrowDown size={14} /></button>
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {!p.etapas.length && <li className="pp-vazio">流程为空。使用“+ 阶段”为此客户安排时间。</li>}
        </ol>

        <DependenciasDoProcesso processoId={p.id} etapas={p.etapas} aberto={aberto} onMudou={async () => (await carregar(), onMudou())} abrirProcesso={abrirProcesso} />
        <HorasDoProcesso processoId={p.id} etapas={p.etapas} aberto={aberto} />
        <RecursosDoProcesso
          p={p}
          onMudou={() => {
            void carregar();
            onMudou();
          }}
        />
        <CamposProprios entidade="processo" id={p.id} titulo="流程字段" />

        {verHistorico && (
          <ol className="pp-historico">
            {[...p.eventos].reverse().map((ev) => (
              <li key={ev.id}>
                <strong>{ev.resumo}</strong>
                {ev.motivo && <span>原因：{ev.motivo}</span>}
                <small>{ev.autor.nome || '系统'} · {quando(ev.em)}</small>
              </li>
            ))}
          </ol>
        )}

        {pedido && (
          <PedidoModal
            pedido={pedido}
            processo={p}
            onFechar={() => setPedido(null)}
            enviar={async (dados) => {
              let ok = false;
              if (pedido.tipo === 'prazo') ok = await agir(`/api/processos/${p.id}/etapas/${pedido.etapa.id}/prazo`, { campo: pedido.campo, data: dados.data, motivo: dados.motivo });
              else if (pedido.tipo === 'pular') ok = await acaoEtapa(pedido.etapa!, 'pular', { motivo: dados.motivo });
              else if (pedido.tipo === 'travar') ok = await acaoEtapa(pedido.etapa!, 'bloquear', { motivo: dados.motivo, tipo: dados.tipo });
              else if (pedido.tipo === 'pausar') ok = await agir(`/api/processos/${p.id}/acao`, { acao: 'pausar', motivo: dados.motivo, tipo: dados.tipo });
              else if (pedido.tipo === 'cancelar') ok = await agir(`/api/processos/${p.id}/acao`, { acao: 'cancelar', motivo: dados.motivo });
              if (ok) setPedido(null);
              return ok;
            }}
            erro={erro}
            ocupado={ocupado}
          />
        )}
      </aside>
    </div>
  );
}

function PedidoModal({
  pedido,
  processo,
  onFechar,
  enviar,
  erro,
  ocupado,
}: {
  pedido: Pedido;
  processo: Processo;
  onFechar: () => void;
  enviar: (d: { motivo: string; tipo: string; data: string }) => Promise<boolean>;
  erro: string;
  ocupado: boolean;
}) {
  const etapa = 'etapa' in pedido ? pedido.etapa : undefined;
  const ehPrazo = pedido.tipo === 'prazo';
  const campo = ehPrazo ? pedido.campo : null;
  const [motivo, setMotivo] = useState('');
  const [tipo, setTipo] = useState('cliente');
  const [data, setData] = useState(ehPrazo ? (campo === 'prevista' ? etapa?.data_prevista : etapa?.data_comprometida) || '' : '');
  const [impacto, setImpacto] = useState<{ impacto: Impacto[]; estouraPromessa: Impacto[] } | null>(null);
  const [erroSim, setErroSim] = useState('');

  useEffect(() => {
    if (!ehPrazo || !etapa || !data || data.length !== 10) return;
    let vivo = true;
    chamar<{ impacto: Impacto[]; estouraPromessa: Impacto[] }>(`/api/processos/${processo.id}/etapas/${etapa.id}/prazo`, { method: 'POST', body: { campo, data, simular: true } })
      .then((r) => vivo && (setImpacto(r), setErroSim('')))
      .catch((e) => vivo && (setImpacto(null), setErroSim(e instanceof Error ? e.message : '')));
    return () => {
      vivo = false;
    };
  }, [data, ehPrazo, etapa, campo, processo.id]);

  const titulo = useMemo(() => {
    if (pedido.tipo === 'prazo') return pedido.campo === 'prevista' ? `“${pedido.etapa.nome}” 的新预计日期` : `“${pedido.etapa.nome}” 对客户承诺的期限`;
    if (pedido.tipo === 'pular') return `从时间安排中移除 “${pedido.etapa?.nome}”`;
    if (pedido.tipo === 'travar') return `是什么阻塞了 “${pedido.etapa?.nome}”？`;
    if (pedido.tipo === 'pausar') return `暂停 ${processo.numero}`;
    return `取消 ${processo.numero}`;
  }, [pedido, processo.numero]);

  const precisaTipo = pedido.tipo === 'travar' || pedido.tipo === 'pausar';
  return (
    <div className="pn-modal-fundo" role="presentation" onClick={onFechar}>
      <form
        className="pn-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pp-pedido-titulo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void enviar({ motivo, tipo, data });
        }}
      >
        <div className="pn-modal-topo">
          <h3 id="pp-pedido-titulo">{titulo}</h3>
          <button type="button" className="btn pn-icone" aria-label="关闭" onClick={onFechar}><X size={16} /></button>
        </div>
        {ehPrazo && (
          <label className="pn-campo">
            <span>日期</span>
            <input className="input" type="date" required={campo === 'prevista'} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
        )}
        {ehPrazo && impacto && impacto.impacto.length > 0 && (
          <div className="pp-impacto">
            <small>时间安排的变化</small>
            <ul>
              {impacto.impacto.map((x) => (
                <li key={x.etapaId} className={x.comprometida && x.para > x.comprometida ? 'alerta' : ''}>
                  <span>{x.nome}</span>
                  <span className="mono">{dataBr(x.de)} → {dataBr(x.para)}</span>
                </li>
              ))}
            </ul>
            {impacto.estouraPromessa.length > 0 && (
              <p className="pp-alerta"><AlertTriangle size={14} /> 超出对客户承诺的日期：流程将变为“有风险”。</p>
            )}
          </div>
        )}
        {ehPrazo && erroSim && <p className="pp-alerta">{erroSim}</p>}
        {precisaTipo && (
          <label className="pn-campo">
            <span>谁在拖延</span>
            <div className="pp-tipos" role="radiogroup">
              {TRAVAS.map((t) => (
                <button type="button" role="radio" aria-checked={tipo === t.id} key={t.id} className={`pp-tipo${tipo === t.id ? ' ativo' : ''}`} onClick={() => setTipo(t.id)}>
                  {t.nome}
                </button>
              ))}
            </div>
            {tipo === 'cliente' && pedido.tipo === 'travar' && <small>等待客户的天数不算团队逾期。</small>}
          </label>
        )}
        <label className="pn-campo">
          <span>原因</span>
          <textarea className="input" rows={2} required value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={pedido.tipo === 'prazo' ? '例如：客户要求换一套配色' : '会记录在客户历史中'} />
        </label>
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        <div className="pn-acoes">
          <button type="button" className="btn" onClick={onFechar}>返回</button>
          <button type="submit" className={`btn ${pedido.tipo === 'cancelar' ? 'btn-perigo' : 'btn-acao'}`} disabled={ocupado || !motivo.trim()}>
            {pedido.tipo === 'cancelar' ? '取消流程' : '确认'}
          </button>
        </div>
      </form>
    </div>
  );
}
