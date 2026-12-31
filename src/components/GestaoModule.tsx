// Central de gestão (V2, Fase 6): as visões do dono e do gestor, e a pergunta em português.
// Todo número abre a lista de origem; cada item abre o processo ou o cliente (na unidade aberta).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Briefcase, Building2, CalendarClock, CircleDollarSign, Clock3, FileSignature, Hourglass, HeartPulse, Layers, Lock, MessageSquareWarning, Percent, PiggyBank, RefreshCcw, Repeat, Search, ShieldAlert, Sparkles, Star, ThumbsDown, TrendingUp, Truck, UserX, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Avatar, Distribuicao, Kpi, KpiGrade, Painel, Ranking, type Tom } from './ui/Kit';
import { chamar, reais } from '../lib/processos';
import { abrirUnidade } from '../lib/rede';
import { hm } from './Horas';

type Ir = { tipo: 'processo' | 'cliente'; id: string; clienteId?: string } | null;
type Item = { ir: Ir; titulo: string; cliente?: string; responsavel?: string; texto: string; unidadeId?: string; unidade?: string };
type Visao = { numeros: Record<string, number | null>; listas: Record<string, Item[]> };
type Gargalo = { modelo: string; etapa: string; vezes: number; atrasos: number; travas: number; mediaDias: number; taxa: number | null; exemplos: Item[] };
type Central = {
  escopo: 'unidade' | 'rede';
  unidades: { id: string; nome: string; empresa: string; visoes: string[] }[];
  executiva: Record<string, number | null>;
  operacional?: Visao & { gargalos: Gargalo[] };
  equipes?: Visao & { pessoas: { id: string; nome: string; unidade?: string; abertas: number; andamento: number; atrasadas: number; travadas: number; processos: number; horasSemana: number; extrasSemana: number; itens: Item[] }[] };
  contratual?: Visao;
  financeira?: Visao & { porUnidade?: (Record<string, number | null> & { unidade: string })[] };
  qualidade?: Visao & { porResponsavel: { nome: string; unidade?: string; notaMedia: number | null; entregas: number; nps: number | null; respostasNps: number }[] };
  carteira?: Visao & { porVendedor: { nome: string; unidade?: string; lead: number; ativo: number; em_risco: number; inativo: number; perdido: number }[] };
};
type Aba = 'operacional' | 'contratual' | 'financeira' | 'equipes' | 'qualidade' | 'carteira';

const ABAS: { id: Aba; nome: string; Icon: typeof BarChart3 }[] = [
  { id: 'operacional', nome: '运营', Icon: Briefcase },
  { id: 'contratual', nome: '合同', Icon: FileSignature },
  { id: 'financeira', nome: '财务', Icon: Wallet },
  { id: 'equipes', nome: '团队', Icon: Users },
  { id: 'qualidade', nome: '质量', Icon: Star },
  { id: 'carteira', nome: '客户池', Icon: HeartPulse },
];
const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);
const n = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('zh-CN'));
const pctTxt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);

/** Abre um processo/cliente de outra unidade: entra nela e abre ao carregar (App lê 'zf-abrir-depois'). */
export function abrirEmOutraUnidade(unidadeId: string, ir: NonNullable<Ir>) {
  sessionStorage.setItem('zf-abrir-depois', JSON.stringify({ tipo: ir.tipo, id: ir.id }));
  void abrirUnidade(unidadeId, ir.tipo === 'processo' ? 'processos' : 'customers').catch(() => sessionStorage.removeItem('zf-abrir-depois'));
}

export function GestaoModule({ unidadeAtualId, multi, abrir, naCentral }: { unidadeAtualId: string | null; multi: boolean; abrir: (ir: NonNullable<Ir>) => void; naCentral?: { empresas: { id: string; nome: string }[] } }) {
  const [escopo, setEscopo] = useState<'unidade' | 'rede'>(naCentral ? 'rede' : 'unidade');
  const [empresa, setEmpresa] = useState('');
  const [resp, setResp] = useState('');
  const [c, setC] = useState<Central | null>(null);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<Aba>('operacional');
  const [lista, setLista] = useState<{ titulo: string; itens: Item[] } | null>(null);

  const carregar = useCallback(async () => {
    try {
      const q = new URLSearchParams({ escopo, ...(resp ? { responsavel: resp } : {}), ...(empresa ? { empresa } : {}) });
      const r = await chamar<Central>(`/api/gestao?${q}`);
      setC(r);
      setErro('');
      if (!r[aba]) setAba((ABAS.find((a) => r[a.id]) || ABAS[0]).id);
    } catch (e) {
      setErro(msg(e, '加载管理中心失败。'));
    }
  }, [escopo, resp, aba, empresa]);
  useEffect(() => {
    void carregar();
  }, [escopo, resp, empresa]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setLista(null), [aba, escopo, resp]);

  const pessoas = useMemo(() => (c?.equipes?.pessoas || []).filter((p) => p.id !== 'ninguem'), [c]);
  if (!c) return <div className="miolo"><p className="cab-vazio">{erro || '正在组装管理中心…'}</p></div>;
  const e = c.executiva;
  const abrirItem = (i: Item) => {
    if (!i.ir) return;
    if (i.unidadeId && i.unidadeId !== unidadeAtualId) return abrirEmOutraUnidade(i.unidadeId, i.ir);
    abrir(i.ir);
  };
  const Num = ({ rotulo, valor, tom, itens, titulo, dica, icon, pastel, destaque }: { rotulo: string; valor: string; tom?: string; itens?: Item[]; titulo?: string; dica?: string; icon?: LucideIcon; pastel?: boolean; destaque?: boolean }) => {
    if (valor === '0' && (tom === 'erro' || tom === 'alerta')) tom = '';
    const sel = Boolean(lista && titulo && lista.titulo === titulo);
    const t: Tom = tom === 'erro' ? 'erro' : tom === 'alerta' ? 'alerta' : tom === 'ok' ? 'ok' : (tom as Tom) || 'neutro';
    return (
      <Kpi
        icon={icon}
        tom={t}
        rotulo={rotulo.charAt(0).toUpperCase() + rotulo.slice(1)}
        valor={valor}
        pastel={pastel}
        destaque={destaque}
        sel={sel}
        title={dica || (itens ? '查看来源' : undefined)}
        onClick={itens ? () => setLista(sel ? null : { titulo: titulo || rotulo, itens: itens || [] }) : undefined}
      />
    );
  };

  const abasNav = (
    <div className="segmentado gst-abas" role="tablist" aria-label="视图">
      {ABAS.filter((a) => c[a.id]).map(({ id, nome, Icon }) => (
        <button key={id} type="button" role="tab" aria-selected={aba === id} className={aba === id ? 'active' : ''} onClick={() => setAba(id)}>
          <Icon size={14} /> {nome}
        </button>
      ))}
    </div>
  );

  return (
    <div className={`miolo gst ${naCentral ? 'is-central' : 'ci mz gst-ci'}`}>
      <div className="trk-toolbar gst-topo">
        {naCentral && abasNav}
        {naCentral && naCentral.empresas.length > 1 && (
          <label className="gst-resp">
            <span>企业</span>
            <select className="input" value={empresa} onChange={(ev) => setEmpresa(ev.target.value)}>
              <option value="">全部</option>
              {naCentral.empresas.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          </label>
        )}
        {multi && !naCentral && (
          <div className="segmentado" role="tablist" aria-label="范围">
            <button type="button" role="tab" aria-selected={escopo === 'unidade'} className={escopo === 'unidade' ? 'active' : ''} onClick={() => setEscopo('unidade')}>当前门店</button>
            <button type="button" role="tab" aria-selected={escopo === 'rede'} className={escopo === 'rede' ? 'active' : ''} onClick={() => setEscopo('rede')}>我的全部门店{c.escopo === 'rede' ? ` (${c.unidades.length})` : ''}</button>
          </div>
        )}
        {pessoas.length > 0 && (
          <label className="gst-resp">
            <span>负责人</span>
            <select className="input" value={resp} onChange={(ev) => setResp(ev.target.value)}>
              <option value="">全部</option>
              {pessoas.map((p) => <option key={`${p.unidade || ''}${p.id}`} value={p.id}>{p.nome}{p.unidade && c.escopo === 'rede' ? ` (${p.unidade})` : ''}</option>)}
            </select>
          </label>
        )}
      </div>

      <Pergunta escopo={escopo} unidadeAtualId={unidadeAtualId} abrir={abrir} compacta={Boolean(naCentral)} />

      {!naCentral && (
      <section className="gst-exec" aria-label="经营概览">
        <KpiGrade min={200}>
        {c.escopo === 'rede' && <Num icon={Building2} rotulo={`门店数（${e.empresas} 家企业）`} valor={n(e.unidades)} />}
        {e.processosAtivos !== undefined && <Num icon={Layers} rotulo="进行中流程" valor={n(e.processosAtivos)} />}
        {e.atrasados !== undefined && <Num icon={Clock3} rotulo="已逾期" valor={n(e.atrasados)} tom={e.atrasados ? 'erro' : undefined} itens={c.operacional?.listas.atrasados} titulo="已逾期" />}
        {e.esperandoCliente !== undefined && <Num icon={Hourglass} rotulo="等待客户" valor={n(e.esperandoCliente)} tom={e.esperandoCliente ? 'alerta' : ''} itens={c.operacional?.listas.esperandoCliente} titulo="等待客户" />}
        {e.contratadoCents !== undefined && <Num icon={FileSignature} rotulo="已签约（有效）" valor={reais(e.contratadoCents || 0)} />}
        {e.recebidoMesCents !== undefined && <Num icon={CircleDollarSign} rotulo="本月已收" valor={reais(e.recebidoMesCents || 0)} />}
        {e.margemPct !== undefined && <Num icon={Percent} rotulo="实际利润率" valor={pctTxt(e.margemPct)} tom={e.margemPct !== null && (e.margemPct as number) < 20 ? 'alerta' : ''} itens={c.financeira?.listas.margens} titulo="按流程利润率（从低到高）" />}
        {e.nps !== undefined && <Num icon={Star} rotulo="NPS" valor={n(e.nps)} />}
        {e.clientesEmRisco !== undefined && <Num icon={HeartPulse} rotulo="有风险客户" valor={n(e.clientesEmRisco)} tom={e.clientesEmRisco ? 'alerta' : ''} itens={c.carteira?.listas.emRisco} titulo="有风险客户" />}
        </KpiGrade>
      </section>
      )}

      {!naCentral && abasNav}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      {aba === 'operacional' && c.operacional && (() => {
        const o = c.operacional!;
        const nn = (k: string) => Number(o.numeros[k] || 0);
        const ver = (titulo: string, itens?: Item[]) => () => setLista(lista?.titulo === titulo ? null : { titulo, itens: itens || [] });
        return (
          <>
            <KpiGrade min={170}>
              <Num icon={Activity} rotulo="正常" valor={n(o.numeros.emDia)} />
              <Num icon={ShieldAlert} tom={nn('emRisco') ? 'alerta' : undefined} rotulo="有风险" valor={n(o.numeros.emRisco)} itens={o.listas.emRisco} titulo="有风险" />
              <Num icon={Clock3} tom={nn('atrasados') ? 'erro' : undefined} rotulo="已逾期" valor={n(o.numeros.atrasados)} itens={o.listas.atrasados} titulo="已逾期" />
              <Num icon={Lock} tom={nn('travados') ? 'erro' : undefined} rotulo="受阻" valor={n(o.numeros.travados)} itens={o.listas.travados} titulo="受阻" dica="因供应商、团队或其他依赖受阻" />
              <Num icon={Hourglass} rotulo="等待客户" valor={n(o.numeros.esperandoCliente)} itens={o.listas.esperandoCliente} titulo="等待客户" />
              <Num icon={Truck} rotulo="7 天内交付" valor={n(o.numeros.entregasSemana)} itens={o.listas.entregasSemana} titulo="未来 7 天交付" />
            </KpiGrade>
            <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
            <div className="k-grade-paineis">
              <Painel icon={Activity} tom="escuro" titulo="运营健康度" sub="当前进行中流程的状况" span={1}>
                <Distribuicao
                  partes={[
                    { rotulo: '正常', valor: nn('emDia'), tom: 'ok' },
                    { rotulo: '有风险', valor: nn('emRisco'), tom: 'alerta', onClick: ver('有风险', o.listas.emRisco) },
                    { rotulo: '已逾期', valor: nn('atrasados'), tom: 'erro', onClick: ver('已逾期', o.listas.atrasados) },
                    { rotulo: '受阻', valor: nn('travados'), tom: 'roxo', onClick: ver('受阻', o.listas.travados) },
                  ]}
                />
                <p className="gst-saude">
                  {(() => {
                    const tot = nn('emDia') + nn('emRisco') + nn('atrasados') + nn('travados');
                    if (!tot) return '暂无进行中流程。';
                    const ok = Math.round((nn('emDia') / tot) * 100);
                    return <><strong>{ok}%</strong> 的流程按期进行。</>;
                  })()}
                </p>
              </Painel>
              <Painel icon={AlertTriangle} titulo="瓶颈" sub="工作最常延误或受阻的环节（180 天）" span={2}>
                {o.gargalos.length ? (
                  <Ranking
                    fmt={(v) => `${v}×`}
                    itens={o.gargalos.map((g) => ({
                      rotulo: <>{g.etapa}</>,
                      sub: `${g.modelo} · ${g.atrasos} 次延误，${g.travas} 次受阻${g.mediaDias ? ` · 平均 ${String(g.mediaDias).replace('.', ',')} 天` : ''}`,
                      valor: g.atrasos + g.travas,
                      cor: 'var(--tinta-1)',
                      onClick: () => setLista({ titulo: `${g.modelo} › ${g.etapa}`, itens: g.exemplos }),
                    }))}
                  />
                ) : (
                  <p className="cab-vazio">近 180 天没有延误或受阻的环节。</p>
                )}
              </Painel>
            </div>
          </>
        );
      })()}

      {aba === 'contratual' && c.contratual && (
        <>
          <KpiGrade min={180}>
            <Num icon={FileSignature} rotulo="有效合同" valor={n(c.contratual.numeros.vigentes)} />
            <Num icon={Activity} rotulo="执行中" valor={n(c.contratual.numeros.emExecucao)} />
            <Num icon={CalendarClock} rotulo="即将到期（60 天）" valor={n(c.contratual.numeros.vencendo)} tom="alerta" itens={c.contratual.listas.vencendo} titulo="60 天内到期" />
            <Num icon={RefreshCcw} rotulo="待续约" valor={n(c.contratual.numeros.aRenovar)} itens={c.contratual.listas.aRenovar} titulo="待续约" />
            <Num icon={UserX} rotulo={`欠款客户（${reais(c.contratual.numeros.inadimplenciaCents || 0)}）`} valor={n(c.contratual.numeros.inadimplentes)} tom="erro" itens={c.contratual.listas.inadimplentes} titulo="欠款客户" />
            <Num icon={Repeat} rotulo="本月范围变更" valor={n(c.contratual.numeros.mudancasMes)} itens={c.contratual.listas.mudancas} titulo="本月已接受的商机" />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
        </>
      )}

      {aba === 'financeira' && c.financeira && (
        <>
          <KpiGrade min={180}>
            <Num icon={FileSignature} destaque rotulo="已签约（有效）" valor={reais(c.financeira.numeros.contratadoCents || 0)} />
            <Num icon={CircleDollarSign} rotulo="本月已收" valor={reais(c.financeira.numeros.recebidoMesCents || 0)} />
            <Num icon={PiggyBank} rotulo="待收" valor={reais(c.financeira.numeros.aReceberCents || 0)} dica={`含 ${reais(c.financeira.numeros.planejadoCents || 0)} 等待环节`} />
            <Num icon={AlertTriangle} rotulo="已逾期" valor={reais(c.financeira.numeros.vencidoCents || 0)} tom={c.financeira.numeros.vencidoCents ? 'erro' : ''} />
            <Num icon={TrendingUp} rotulo="经常性收入（MRR）" valor={reais(c.financeira.numeros.mrrCents || 0)} />
            <Num icon={Percent} rotulo={`实际利润率（预计 ${pctTxt(c.financeira.numeros.margemPrevistaPct)}）`} valor={pctTxt(c.financeira.numeros.margemPct)} itens={c.financeira.listas.margens} titulo="按流程利润率（从低到高）" />
            <Num icon={Truck} rotulo="逾期供应商" valor={n(c.financeira.listas.fornecedores?.length)} tom={c.financeira.listas.fornecedores?.length ? 'alerta' : ''} itens={c.financeira.listas.fornecedores} titulo="延误最多的供应商（180 天）" />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          {c.escopo === 'rede' && c.financeira.porUnidade && c.financeira.porUnidade.length > 1 && (
            <section className="k-painel">
              <h3>按门店</h3>
              <table className="k-tabela">
                <thead><tr><th>门店</th><th>已签约</th><th>本月已收</th><th>已逾期</th><th>MRR</th><th>利润率</th></tr></thead>
                <tbody>
                  {c.financeira.porUnidade.map((u) => (
                    <tr key={u.unidade}><td>{u.unidade}</td><td>{reais(u.contratadoCents || 0)}</td><td>{reais(u.recebidoMesCents || 0)}</td><td>{reais(u.vencidoCents || 0)}</td><td>{reais(u.mrrCents || 0)}</td><td>{pctTxt(u.margemPct)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}

      {aba === 'equipes' && c.equipes && (
        <>
          <KpiGrade min={180}>
            <Num icon={Users} rotulo="有待办环节的人数" valor={n(c.equipes.numeros.pessoas)} />
            <Num icon={Clock3} rotulo="有延误" valor={n(c.equipes.numeros.comAtraso)} tom={c.equipes.numeros.comAtraso ? 'erro' : 'ok'} />
            <Num icon={UserX} rotulo="无负责人环节" valor={n(c.equipes.numeros.semResponsavel)} tom={c.equipes.numeros.semResponsavel ? 'alerta' : ''} />
            <Num icon={Clock3} rotulo={`本周工时（加班 ${hm(Number(c.equipes.numeros.extrasSemana || 0))}）`} valor={hm(Number(c.equipes.numeros.horasSemana || 0))} tom={c.equipes.numeros.extrasSemana ? 'alerta' : ''} />
            <Num icon={CalendarClock} rotulo="今日会议" valor={n(c.equipes.numeros.reunioesHoje)} itens={c.equipes.listas.agendaHoje} titulo="今日日程" />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          <section className="k-painel">
            <h3><Users size={16} /> 个人工作量</h3>
            {c.equipes.pessoas.length ? (
              <table className="k-tabela">
                <thead><tr><th>成员</th><th>待办环节</th><th>进行中</th><th>已逾期</th><th>受阻</th><th>流程</th><th>本周工时</th><th>加班</th></tr></thead>
                <tbody>
                  {c.equipes.pessoas.map((p) => (
                    <tr key={`${p.unidade || ''}${p.id}`} className="is-clic" onClick={() => setLista({ titulo: p.nome, itens: p.itens })}>
                      <td><span className="k-pessoa"><Avatar nome={p.nome} tamanho={30} /><span><strong>{p.nome}</strong>{p.unidade && c.escopo === 'rede' ? <small>{p.unidade}</small> : null}</span></span></td>
                      <td>
                        <span className="k-mini" aria-hidden><i style={{ width: `${Math.min(100, p.abertas * 10)}%` }} /></span> {p.abertas}
                      </td>
                      <td>{p.andamento}</td>
                      <td className={p.atrasadas ? 'gst-erro' : ''}>{p.atrasadas}</td>
                      <td>{p.travadas}</td>
                      <td>{p.processos}</td>
                      <td>{p.horasSemana ? hm(p.horasSemana) : '—'}</td>
                      <td className={p.extrasSemana ? 'gst-alerta' : ''}>{p.extrasSemana ? hm(p.extrasSemana) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="cab-vazio">暂无有待办环节的成员。</p>
            )}
          </section>
        </>
      )}

      {aba === 'qualidade' && c.qualidade && (
        <>
          <KpiGrade min={180}>
            <Num icon={Star} rotulo="交付平均评分" valor={n(c.qualidade.numeros.notaMedia)} />
            <Num icon={TrendingUp} rotulo={`NPS（${n(c.qualidade.numeros.npsN)} 份回复）`} valor={n(c.qualidade.numeros.nps)} />
            <Num icon={ThumbsDown} rotulo="低分（≤ 6）" valor={n(c.qualidade.listas.notasBaixas?.length)} tom={c.qualidade.listas.notasBaixas?.length ? 'erro' : 'ok'} itens={c.qualidade.listas.notasBaixas} titulo="低分" />
            <Num icon={Repeat} rotulo={`返工请求（每个流程 ${n(c.qualidade.numeros.ajustesPorProcesso)} 次）`} valor={n(c.qualidade.numeros.ajustes)} itens={c.qualidade.listas.retrabalho} titulo="按流程返工" />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          {c.qualidade.porResponsavel.length > 0 && (
            <section className="k-painel">
              <h3>按负责人（180 天）</h3>
              <table className="k-tabela">
                <thead><tr><th>负责人</th><th>平均评分</th><th>已评估交付</th><th>NPS</th></tr></thead>
                <tbody>{c.qualidade.porResponsavel.map((p) => <tr key={`${p.unidade || ''}${p.nome}`}><td>{p.nome}{p.unidade && c.escopo === 'rede' ? <small> · {p.unidade}</small> : null}</td><td>{n(p.notaMedia)}</td><td>{p.entregas}</td><td>{p.nps === null ? '—' : `${p.nps} (${p.respostasNps})`}</td></tr>)}</tbody>
              </table>
            </section>
          )}
        </>
      )}

      {aba === 'carteira' && c.carteira && (
        <>
          <KpiGrade min={180}>
            <Num icon={HeartPulse} rotulo="活跃" valor={n(c.carteira.numeros.ativo)} />
            <Num icon={ShieldAlert} rotulo="有风险" valor={n(c.carteira.numeros.em_risco)} tom="alerta" itens={c.carteira.listas.emRisco} titulo="有风险客户" />
            <Num icon={Clock3} tom="neutro" rotulo="不活跃" valor={n(c.carteira.numeros.inativo)} />
            <Num icon={UserX} rotulo="已流失" valor={n(c.carteira.numeros.perdido)} tom="erro" />
            <Num icon={MessageSquareWarning} rotulo="逾期售后" valor={n(c.carteira.numeros.posVendaAtrasado)} tom={c.carteira.numeros.posVendaAtrasado ? 'erro' : ''} itens={c.carteira.listas.posVendaAtrasado} titulo="逾期售后" />
            <Num icon={FileSignature} rotulo={`本月提案（已接受 ${n(c.carteira.numeros.aceitasMes)}）`} valor={n(c.carteira.numeros.propostasMes)} />
          </KpiGrade>
          <Lista lista={lista} abrir={abrirItem} unidadeAtualId={unidadeAtualId} />
          <section className="k-painel">
            <h3>按销售</h3>
            <table className="k-tabela">
              <thead><tr><th>销售</th><th>活跃</th><th>有风险</th><th>不活跃</th><th>已流失</th><th>线索</th></tr></thead>
              <tbody>{c.carteira.porVendedor.map((v) => <tr key={`${v.unidade || ''}${v.nome}`}><td>{v.nome}{v.unidade && c.escopo === 'rede' ? <small> · {v.unidade}</small> : null}</td><td>{v.ativo}</td><td className={v.em_risco ? 'gst-alerta' : ''}>{v.em_risco}</td><td>{v.inativo}</td><td>{v.perdido}</td><td>{v.lead}</td></tr>)}</tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

function Lista({ lista, abrir, unidadeAtualId }: { lista: { titulo: string; itens: Item[] } | null; abrir: (i: Item) => void; unidadeAtualId: string | null }) {
  if (!lista) return <p className="gst-dica">点击数字即可查看其来源。</p>;
  return (
    <section className="cab-bloco gst-lista" aria-label={lista.titulo}>
      <h3><Search size={15} /> {lista.titulo} ({lista.itens.length})</h3>
      {lista.itens.length ? (
        <ul>
          {lista.itens.map((i, k) => {
            const fora = Boolean(i.unidadeId && i.unidadeId !== unidadeAtualId);
            return (
              <li key={k}>
                <button type="button" disabled={!i.ir} onClick={() => abrir(i)} title={fora ? `进入门店${i.unidade ? ` ${i.unidade}` : ''}并打开` : i.ir ? (i.ir.tipo === 'processo' ? '打开流程' : '打开客户') : ''}>
                  <strong>{i.titulo}</strong>
                  <span>
                    {[i.cliente, i.texto, i.responsavel && `负责人：${i.responsavel}`, i.unidade].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cab-vazio">暂无内容。</p>
      )}
    </section>
  );
}

/** Texto com [[tipo:id]] ou [[tipo:id@unidade]] → links que abrem a origem. Negrito com **. */
export function TextoComOrigens({ texto, abrir, unidadeAtualId }: { texto: string; abrir: (ir: NonNullable<Ir>) => void; unidadeAtualId: string | null }) {
  return (
    <div className="gst-resposta">
      {texto.split('\n').map((linha, i) => (
        <p key={i}>
          {linha.split(/(\[\[(?:processo|cliente):[^\]]+\]\]|\*\*[^*]+\*\*)/g).map((parte, j) => {
            const m = parte.match(/^\[\[(processo|cliente):([^@\]]+)(?:@([^\]]+))?\]\]$/);
            if (m) {
              const fora = Boolean(m[3] && m[3] !== unidadeAtualId);
              const ir = { tipo: m[1] as 'processo' | 'cliente', id: m[2] };
              return (
                <button key={j} type="button" className="gst-origem" title={fora ? '进入其他门店并打开' : '打开来源'} onClick={() => (fora ? abrirEmOutraUnidade(m[3], ir) : abrir(ir))}>
                  {m[1] === 'processo' ? '打开流程' : '打开客户'}
                </button>
              );
            }
            if (/^\*\*[^*]+\*\*$/.test(parte)) return <strong key={j}>{parte.slice(2, -2)}</strong>;
            return <React.Fragment key={j}>{parte}</React.Fragment>;
          })}
        </p>
      ))}
    </div>
  );
}

function Pergunta({ escopo, unidadeAtualId, abrir, compacta }: { escopo: 'unidade' | 'rede'; unidadeAtualId: string | null; abrir: (ir: NonNullable<Ir>) => void; compacta?: boolean }) {
  const [q, setQ] = useState('');
  const [r, setR] = useState<{ resposta: string; fonte: string; aviso: string | null } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const perguntar = async (texto = q) => {
    if (!texto.trim()) return;
    setOcupado(true);
    setErro('');
    try {
      setR(await chamar('/api/gestao/perguntar', { method: 'POST', body: { pergunta: texto, escopo } }));
    } catch (e) {
      setErro(msg(e, '无法回答。'));
    } finally {
      setOcupado(false);
    }
  };
  const sugestoes = ['什么在阻塞？', '谁延误了？', '利润率如何？', '哪些合同即将到期？', '哪些客户有风险？'];
  return (
    <section className={`cab-bloco gst-pergunta ${compacta ? 'is-compacta' : ''}`} aria-label="向管理中心提问">
      <form
        className="gst-pergunta-linha"
        onSubmit={(ev) => {
          ev.preventDefault();
          void perguntar();
        }}
      >
        <Sparkles size={16} aria-hidden />
        <input className="input" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={compacta ? '向 AI 提问：什么在阻塞？谁延误了？利润率如何？' : '用中文提问：是什么阻塞了运营？'} aria-label="问题" maxLength={500} />
        <button type="submit" className="btn btn-acao" disabled={ocupado || !q.trim()}>{ocupado ? '思考中…' : '提问'}</button>
      </form>
      {!r && !compacta && (
        <div className="gst-sugestoes">
          {sugestoes.map((s) => <button key={s} type="button" className="btn btn-quieto" onClick={() => (setQ(s), void perguntar(s))}>{s}</button>)}
        </div>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {r && (
        <>
          <TextoComOrigens texto={r.resposta} abrir={abrir} unidadeAtualId={unidadeAtualId} />
          <p className="gst-fonte">{r.fonte === 'ia' ? '由 AI 根据管理中心数据回答。' : r.aviso || '由规则引擎回答。'} <button type="button" className="cart-link" onClick={() => setR(null)}>清除</button></p>
        </>
      )}
    </section>
  );
}
