// Contratos (V2): a lista de contratos de clientes com a situação (vigente, vencendo, vencido,
// encerrado) e a ficha de cada um: itens fotografados no aceite, escopo com as versões, parcelas,
// processos, a renovação e o histórico. Encerrar exige motivo; renovar abre a proposta em rascunho.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarClock, CalendarRange, CircleDollarSign, FileSignature, History, ListChecks, Package, Repeat, RefreshCw, ScrollText, Search, Wallet, Workflow, XCircle } from 'lucide-react';
import { Avatar, Distribuicao, Kpi, KpiGrade, Painel } from './ui/Kit';
import { chamar, dataBr, reais } from '../lib/processos';

const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);
type Situacao = 'vigente' | 'vencendo' | 'vencido' | 'encerrado' | 'rascunho';
const SITUACOES: { id: Situacao | 'todos'; nome: string }[] = [
  { id: 'todos', nome: '全部' },
  { id: 'vigente', nome: '生效中' },
  { id: 'vencendo', nome: '即将到期' },
  { id: 'vencido', nome: '已过期' },
  { id: 'encerrado', nome: '已终止' },
];
const TOM: Record<Situacao, string> = { vigente: 'ok', vencendo: 'risco', vencido: 'atrasado', encerrado: 'neutro', rascunho: 'neutro' };
const NOME: Record<Situacao, string> = { vigente: '生效中', vencendo: '即将到期', vencido: '已过期', encerrado: '已终止', rascunho: '草稿' };
const PERIODO: Record<string, string> = { once: '一次性 / 分期', monthly: '月度', quarterly: '季度', yearly: '年度' };

type Linha = {
  id: string;
  numero: string | null;
  title: string;
  contact_id: string | null;
  counterpartyName: string;
  total_cents: number;
  recurring_cents: number;
  periodicity: string;
  start_date: string;
  end_date: string;
  situacao: Situacao;
  vendedorNome: string | null;
  processos: number;
  processosAbertos: number;
  paidBrl: number;
  openBrl: number;
  nextDueDate: string | null;
};
type Detalhe = Linha & {
  object: string;
  readjustment_index: string;
  auto_renew: number;
  prazo_comprometido: string;
  notes: string;
  aceite: { canal?: string; quem?: string; em?: string } | null;
  cliente: { id: string; name: string; phone: string } | null;
  itens: { id: string; nome: string; descricao: string; quantidade: number; unidade: string; preco_unit_cents: number; desconto_cents: number; total_cents: number }[];
  escopos: { id: string; versao: number; incluido: string; excluido: string; limite_ajustes: number | null; prazo_comprometido: string; motivo: string; autor_nome: string; criado_em: string }[];
  parcelas: { id: string; title: string; status: string; amount_cents: number; paid_cents: number; due_date: string; installment_no: number; installment_total: number }[];
  recebido_cents: number;
  processos: { id: string; numero: string; titulo: string; status: string; inicio: string; concluido_em: string | null }[];
  renovacao: { id: string; data: string; status: string; proposta_id: string | null } | null;
  eventos: { id: string; tipo: string; resumo: string; motivo?: string; autor: { nome: string }; em: string }[];
};

function Pill({ s }: { s: Situacao }) {
  return <span className={`pc-saude ${TOM[s]}`}>{NOME[s]}</span>;
}

const STATUS_PARCELA: Record<string, string> = { planned: '计划中', pending: '待收款', partial: '部分收款', paid: '已支付', overdue: '已逾期', canceled: '已取消', refunded: '已退款' };

function Ficha({ id, voltar, abrirCliente, abrirProcesso, abrirPropostas, onMudou }: { id: string; voltar: () => void; abrirCliente: (id: string) => void; abrirProcesso: (id: string) => void; abrirPropostas: () => void; onMudou: () => unknown }) {
  const [c, setC] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState('');
  const [encerrando, setEncerrando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [cancelarParcelas, setCancelarParcelas] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [verEscopos, setVerEscopos] = useState(false);
  const carregar = useCallback(() => chamar<Detalhe>(`/api/contratos/${id}`).then(setC, (e) => setErro(msg(e, '无法打开合同。'))), [id]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  if (!c) return <p className="cab-vazio">{erro || '正在打开合同…'}</p>;
  const escopo = c.escopos[0];
  const aberto = c.parcelas.filter((p) => !['paid', 'canceled', 'refunded'].includes(p.status)).reduce((s, p) => s + Math.max(0, p.amount_cents - p.paid_cents), 0);
  const agir = async (fn: () => Promise<unknown>) => {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      await carregar();
      await onMudou();
    } catch (e) {
      setErro(msg(e, '操作未成功。'));
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="ctr-ficha">
      <button type="button" className="btn btn-quieto ctr-voltar" onClick={voltar}><ArrowLeft size={14} /> 合同</button>
      <header className="ctr-cabeca">
        <div>
          <small className="ctr-num">{c.numero || '无编号'}</small>
          <h2>{c.title}</h2>
          <p>
            {c.cliente ? <button type="button" className="cart-link" onClick={() => abrirCliente(c.cliente!.id)}>{c.cliente.name}</button> : c.counterpartyName}
            {c.vendedorNome && ` · 由 ${c.vendedorNome} 销售`}
            {c.aceite?.canal && ` · 由 ${c.aceite.canal} 接受${c.aceite.em ? `（${dataBr(c.aceite.em.slice(0, 10))}）` : ''}`}
          </p>
        </div>
        <Pill s={c.situacao} />
      </header>

      <KpiGrade>
        <Kpi destaque icon={FileSignature} rotulo="合同金额" valor={reais(c.total_cents)} sub={c.periodicity === 'once' && c.parcelas.length > 1 ? `${c.parcelas.length} 期，每期 ${reais(c.parcelas[0].amount_cents)}` : undefined} />
        {c.recurring_cents > 0 && c.periodicity !== 'once' && <Kpi icon={Repeat} rotulo={`周期性（${PERIODO[c.periodicity] || c.periodicity}）`} valor={reais(c.recurring_cents)} />}
        <Kpi icon={Wallet} rotulo="已收款" valor={reais(c.recebido_cents)} meta={c.recebido_cents + aberto > 0 ? c.recebido_cents / (c.recebido_cents + aberto) : null} />
        <Kpi icon={CircleDollarSign} tom={c.parcelas.some((p) => p.status === 'overdue') ? 'erro' : undefined} rotulo="待收款" valor={reais(aberto)} sub={c.parcelas.some((p) => p.status === 'overdue') ? '有逾期分期' : undefined} />
        <Kpi icon={CalendarRange} rotulo={c.end_date ? '有效期' : '开始（无结束）'} valor={dataBr(c.start_date)} sub={c.end_date ? `至 ${dataBr(c.end_date)}` : undefined} />
      </KpiGrade>

      <div className="pv-form-botoes">
        {c.situacao !== 'encerrado' && (
          c.renovacao?.proposta_id ? (
            <button type="button" className="btn" onClick={abrirPropostas}><RefreshCw size={14} /> 查看续约提案</button>
          ) : (
            <button type="button" className="btn btn-acao" disabled={ocupado} onClick={() => agir(async () => (await chamar(`/api/contratos/${c.id}/renovar`, { method: 'POST' }), setAviso('续约提案草稿已创建（如有指数调整则已包含）。请在提案中检查并发送。')))}>
              <RefreshCw size={14} /> 续约
            </button>
          )
        )}
        {c.situacao !== 'encerrado' && !encerrando && (
          <button type="button" className="btn btn-quieto" onClick={() => (setEncerrando(true), setMotivo(''))}><XCircle size={14} /> 终止合同</button>
        )}
        {c.readjustment_index && <span className="ng-nota">调整：{c.readjustment_index}{c.auto_renew ? ' · 自动续约' : ''}</span>}
      </div>
      {aviso && <p className="pv-aviso" role="status">{aviso}</p>}
      {encerrando && (
        <div className="pv-form">
          <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="终止原因？（将被保存）" autoFocus />
          <label className="pp-check"><input type="checkbox" checked={cancelarParcelas} onChange={(e) => setCancelarParcelas(e.target.checked)} /> 取消尚未支付的分期</label>
          <div className="pv-form-botoes">
            <button type="button" className="btn btn-perigo" disabled={ocupado || !motivo.trim()} onClick={() => agir(async () => (await chamar(`/api/contratos/${c.id}/encerrar`, { method: 'POST', body: { motivo, cancelar_parcelas: cancelarParcelas } }), setEncerrando(false)))}>
              终止
            </button>
            <button type="button" className="btn" onClick={() => setEncerrando(false)}>返回</button>
          </div>
        </div>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      <div className="ctr-grade">
        <Painel icon={Package} titulo="商品项" sub="接受时的成交明细">
          {c.itens.length ? (
            <table className="k-tabela">
              <thead><tr><th>商品项</th><th>数量</th><th>单价</th><th>合计</th></tr></thead>
              <tbody>
                {c.itens.map((i) => (
                  <tr key={i.id}>
                    <td>{i.nome}{i.descricao && <small className="ctr-sub">{i.descricao}</small>}</td>
                    <td>{String(i.quantidade).replace('.', ',')} {i.unidade}</td>
                    <td>{reais(i.preco_unit_cents)}</td>
                    <td>{reais(i.total_cents)}{i.desconto_cents > 0 && <small className="ctr-sub">−{reais(i.desconto_cents)}</small>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="cab-vazio">{c.object || '合同无明细（直接从财务创建）。'}</p>
          )}
        </Painel>

        <Painel
          icon={ScrollText}
          titulo="范围"
          sub={escopo ? `版本 ${escopo.versao}` : undefined}
          acoes={c.escopos.length > 1 ? <button type="button" className="k-link" onClick={() => setVerEscopos(!verEscopos)}>{verEscopos ? '仅当前版本' : `查看全部 ${c.escopos.length} 个版本`}</button> : undefined}
        >
          {escopo ? (
            (verEscopos ? c.escopos : [escopo]).map((e) => (
              <div key={e.id} className="ctr-escopo">
                {verEscopos && <strong>版本 {e.versao} · {dataBr(e.criado_em.slice(0, 10))}{e.autor_nome ? ` · ${e.autor_nome}` : ''}{e.motivo ? ` · ${e.motivo}` : ''}</strong>}
                {e.incluido && <p><b>包含：</b> {e.incluido}</p>}
                {e.excluido && <p><b>不包含：</b> {e.excluido}</p>}
                <p className="ng-nota">
                  {e.limite_ajustes !== null ? `最多 ${e.limite_ajustes} 次调整。` : '调整次数不限。'}
                  {e.prazo_comprometido && ` 承诺期限：${dataBr(e.prazo_comprometido)}。`}
                </p>
              </div>
            ))
          ) : (
            <p className="cab-vazio">暂无范围记录。</p>
          )}
        </Painel>

        <Painel icon={CalendarClock} titulo="分期" sub={c.parcelas.length ? `已支付 ${c.parcelas.filter((p) => p.status === 'paid').length} / ${c.parcelas.length}` : undefined}>
          {c.parcelas.length ? (
            <>
              <Distribuicao
                partes={[
                  { rotulo: '已支付', valor: c.parcelas.filter((p) => p.status === 'paid').length, tom: 'ok' },
                  { rotulo: '未结', valor: c.parcelas.filter((p) => !['paid', 'overdue', 'canceled', 'refunded'].includes(p.status)).length, tom: 'neutro' },
                  { rotulo: '已逾期', valor: c.parcelas.filter((p) => p.status === 'overdue').length, tom: 'erro' },
                ]}
              />
              <ul className="ctr-parcelas">
                {c.parcelas.map((p) => (
                  <li key={p.id} className={`s-${p.status}`}>
                    <span className="ctr-parc-n num">{p.installment_total > 1 ? `${p.installment_no}/${p.installment_total}` : '1'}</span>
                    <span className="ctr-parc-data">{dataBr(p.due_date)}</span>
                    <strong className="num">{reais(p.amount_cents)}</strong>
                    <span className={`gtt-saude ${p.status === 'paid' ? 's-em_dia' : p.status === 'overdue' ? 's-atrasado' : ''}`}>{STATUS_PARCELA[p.status] || p.status}{p.paid_cents > 0 && p.status !== 'paid' ? ` · 已付 ${reais(p.paid_cents)}` : ''}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="cab-vazio">暂无分期。</p>
          )}
        </Painel>

        <Painel icon={Workflow} titulo="流程">
          {c.processos.length ? (
            <ul className="hr-lista">
              {c.processos.map((p) => (
                <li key={p.id}>
                  <div className="hr-linha">
                    <button type="button" className="cart-link" onClick={() => abrirProcesso(p.id)}>{p.numero} · {p.titulo}</button>
                    <span className="hr-o-que">{p.status.replace('_', ' ')}{p.concluido_em ? ` 于 ${dataBr(p.concluido_em.slice(0, 10))}` : ''}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cab-vazio">该合同暂无流程。</p>
          )}
        </Painel>
      </div>

      <Painel icon={History} titulo="历史记录">
        <ul className="ctr-eventos">
          {[...c.eventos].reverse().map((e) => (
            <li key={e.id}>
              <span className="hr-dia">{dataBr(e.em.slice(0, 10))}</span>
              <span>{e.resumo}{e.motivo ? ` · ${e.motivo}` : ''}</span>
              <small>{e.autor?.nome}</small>
            </li>
          ))}
        </ul>
        {c.notes && <p className="ng-nota ctr-notas">{c.notes}</p>}
      </Painel>
    </div>
  );
}

export function ContratosModule({ abrirCliente, abrirProcesso, abrirPropostas }: { abrirCliente: (id: string) => void; abrirProcesso: (id: string) => void; abrirPropostas: () => void }) {
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [filtro, setFiltro] = useState<Situacao | 'todos'>('todos');
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => chamar<{ contratos: Linha[] }>('/api/contratos').then((r) => setLista(r.contratos), (e) => setErro(msg(e, '加载合同失败。'))), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const contagem = useMemo(() => {
    const m: Record<string, number> = { todos: lista?.length || 0 };
    for (const c of lista || []) m[c.situacao] = (m[c.situacao] || 0) + 1;
    return m;
  }, [lista]);
  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (lista || []).filter((c) => (filtro === 'todos' || c.situacao === filtro) && (!q || `${c.numero || ''} ${c.title} ${c.counterpartyName}`.toLowerCase().includes(q)));
  }, [lista, filtro, busca]);

  if (aberto) return <Ficha id={aberto} voltar={() => setAberto(null)} abrirCliente={abrirCliente} abrirProcesso={abrirProcesso} abrirPropostas={abrirPropostas} onMudou={carregar} />;
  if (!lista) return <p className="cab-vazio">{erro || '正在加载合同…'}</p>;
  const vigentes = lista.filter((c) => ['vigente', 'vencendo'].includes(c.situacao));
  const mensal = vigentes.reduce((s, c) => s + (c.periodicity === 'monthly' ? c.recurring_cents : c.periodicity === 'quarterly' ? c.recurring_cents / 3 : c.periodicity === 'yearly' ? c.recurring_cents / 12 : 0), 0);
  return (
    <div className="ctr">
      <KpiGrade>
        <Kpi destaque icon={FileSignature} rotulo="已签约（生效中）" valor={reais(vigentes.reduce((s, c) => s + c.total_cents, 0))} sub={`${vigentes.length} 份生效中的合同`} />
        <Kpi icon={Repeat} rotulo="每月经常性收入" valor={reais(Math.round(mensal))} sub={`每年 ${reais(Math.round(mensal * 12))}`} />
        <Kpi icon={Wallet} rotulo="已收款" valor={reais(Math.round(lista.reduce((s, c) => s + (c.paidBrl || 0), 0) * 100))} meta={(() => { const pg = lista.reduce((s, c) => s + (c.paidBrl || 0), 0); const ab = lista.reduce((s, c) => s + (c.openBrl || 0), 0); return pg + ab > 0 ? pg / (pg + ab) : null; })()} />
        <Kpi icon={CalendarClock} tom={contagem.vencendo ? 'alerta' : undefined} rotulo="即将到期" valor={contagem.vencendo || 0} sub="未来 60 天" onClick={() => setFiltro('vencendo')} />
        <Kpi icon={ListChecks} tom={contagem.vencido ? 'erro' : undefined} rotulo="已过期未续约" valor={contagem.vencido || 0} onClick={() => setFiltro('vencido')} />
      </KpiGrade>
      {lista.length > 0 && (
        <Painel icon={ListChecks} titulo="合同池">
          <Distribuicao
            partes={[
              { rotulo: '生效中', valor: contagem.vigente || 0, tom: 'ok', onClick: () => setFiltro('vigente') },
              { rotulo: '即将到期', valor: contagem.vencendo || 0, tom: 'alerta', onClick: () => setFiltro('vencendo') },
              { rotulo: '已过期', valor: contagem.vencido || 0, tom: 'erro', onClick: () => setFiltro('vencido') },
              { rotulo: '已终止', valor: contagem.encerrado || 0, tom: 'neutro', onClick: () => setFiltro('encerrado') },
            ]}
          />
        </Painel>
      )}
      <div className="ctr-filtros">
        <div className="segmentado" role="tablist" aria-label="状态">
          {SITUACOES.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={filtro === s.id} className={filtro === s.id ? 'active' : ''} onClick={() => setFiltro(s.id)}>
              {s.nome} ({contagem[s.id] || 0})
            </button>
          ))}
        </div>
        <label className="ctr-busca">
          <Search size={14} aria-hidden />
          <input className="input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="按编号、标题或客户搜索" aria-label="搜索合同" />
        </label>
      </div>
      {visiveis.length ? (
        <section className="k-painel ctr-lista">
        <table className="k-tabela ctr-tabela">
          <thead><tr><th>合同</th><th>客户</th><th>金额</th><th>有效期</th><th>流程</th><th>状态</th></tr></thead>
          <tbody>
            {visiveis.map((c) => (
              <tr key={c.id} className="is-clic" onClick={() => setAberto(c.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setAberto(c.id)}>
                <td><strong>{c.title}</strong><small className="ctr-sub">{c.numero || '无编号'}{c.vendedorNome ? ` · ${c.vendedorNome}` : ''}</small></td>
                <td><span className="ctr-cliente"><Avatar nome={c.counterpartyName} tamanho={28} /> {c.counterpartyName}</span></td>
                <td>{reais(c.total_cents)}{c.recurring_cents > 0 && <small className="ctr-sub">{c.periodicity === 'once' ? `每期 ${reais(c.recurring_cents)}` : `${reais(c.recurring_cents)} ${PERIODO[c.periodicity] || ''}`}</small>}</td>
                <td>{dataBr(c.start_date)}{c.end_date ? ` → ${dataBr(c.end_date)}` : ''}</td>
                <td>{c.processos ? `${c.processos} 个中 ${c.processosAbertos} 个进行中` : '—'}</td>
                <td><Pill s={c.situacao} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        </section>
      ) : (
        <div className="cab-vazio ctr-vazio">
          <FileSignature size={22} aria-hidden />
          <p>{lista.length ? '该筛选条件下暂无合同。' : '暂无合同。客户接受提案后会自动生成合同。'}</p>
        </div>
      )}
    </div>
  );
}
