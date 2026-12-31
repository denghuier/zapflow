// Itens, escopo e condições da proposta (V2, Fase 0) e o aceite que gera o contrato.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, FileCheck2, GitBranch, Package, Plus, Save, Trash2, X } from 'lucide-react';
import type { ProductItem } from '../types';

type Item = {
  id?: string;
  _k: string;
  product_id: string | null;
  nome: string;
  descricao: string;
  quantidade: number;
  preco_unit_cents: number;
  desconto_cents: number;
  total_cents?: number;
};

type Detalhe = {
  id: string;
  status: string;
  title: string;
  itens: Item[];
  total_cents: number;
  escopo_incluido: string;
  escopo_excluido: string;
  limite_ajustes: number | null;
  validade: string;
  cond_parcelas: number;
  cond_periodicidade: string;
  cond_dia_vencimento: number | null;
  prazo_entrega: string;
  vencida: boolean;
  aceite: { canal: string; quem: string; registradoPor: string; em: string } | null;
  contrato: { id: string; numero: string; title: string; status: string } | null;
};

type Contrato = {
  id: string;
  numero: string;
  total_cents: number;
  recebido_cents: number;
  parcelas: { id: string; title: string; status: string; amount_cents: number; paid_cents: number; due_date: string }[];
  escopos: { versao: number; incluido: string; excluido: string; limite_ajustes: number | null; prazo_comprometido: string }[];
  rastro: { veioDe: { tipo: string; tipoNome: string; rotulo: string; relacao: string }[]; gerou: { tipo: string; tipoNome: string; rotulo: string }[] };
};

const chave = () => Math.random().toString(36).slice(2, 10);
const reais = (c: number) => (Number(c || 0) / 100).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
const paraCentavos = (txt: string) => {
  const limpo = String(txt || '').replace(/[^\d,.-]/g, '');
  const n = Number(limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const comoTexto = (c: number) => (Number(c || 0) / 100).toFixed(2).replace('.', ',');
const dataBr = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

const CANAIS: { id: string; nome: string }[] = [
  { id: 'presencial', nome: '当面' },
  { id: 'whatsapp', nome: 'WhatsApp' },
  { id: 'telefone', nome: '电话' },
  { id: 'email', nome: '邮件' },
];
const PERIODOS: { id: string; nome: string }[] = [
  { id: 'once', nome: '一次性买断' },
  { id: 'monthly', nome: '按月' },
  { id: 'quarterly', nome: '按季度' },
  { id: 'yearly', nome: '按年' },
];
const STATUS_PARCELA: Record<string, string> = { pending: '待收款', overdue: '已逾期', partial: '部分收款', paid: '已支付', planned: '计划中' };

async function chamar<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || '无法完成操作。');
  return out as T;
}

export function PropostaNegocio({
  propostaId,
  status,
  products,
  aceiteAberto,
  abrirAceite,
  fecharAceite,
  onMudou,
}: {
  propostaId: string;
  status: string;
  products: ProductItem[];
  aceiteAberto: boolean;
  abrirAceite: () => void;
  fecharAceite: () => void;
  onMudou: () => Promise<void>;
}) {
  const [det, setDet] = useState<Detalhe | null>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [cond, setCond] = useState({ escopo_incluido: '', escopo_excluido: '', limite_ajustes: '', validade: '', cond_parcelas: '1', cond_periodicidade: 'once', cond_dia_vencimento: '', prazo_entrega: '' });
  const [sujo, setSujo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [contrato, setContrato] = useState<Contrato | null>(null);
  const [aceite, setAceite] = useState({ canal: status === 'sent' ? 'whatsapp' : 'presencial', quem: '', observacao: '' });
  const editavel = status === 'draft';

  const carregar = useCallback(async () => {
    try {
      const d = await chamar<Detalhe>(`/api/proposals/${propostaId}/detalhe`);
      setDet(d);
      setItens(d.itens.map((i) => ({ ...i, _k: i.id || chave(), product_id: i.product_id || null })));
      setCond({
        escopo_incluido: d.escopo_incluido || '',
        escopo_excluido: d.escopo_excluido || '',
        limite_ajustes: d.limite_ajustes === null || d.limite_ajustes === undefined ? '' : String(d.limite_ajustes),
        validade: d.validade || '',
        cond_parcelas: String(d.cond_parcelas || 1),
        cond_periodicidade: d.cond_periodicidade || 'once',
        cond_dia_vencimento: d.cond_dia_vencimento ? String(d.cond_dia_vencimento) : '',
        prazo_entrega: d.prazo_entrega || '',
      });
      setSujo(false);
      if (d.contrato) setContrato(await chamar<Contrato>(`/api/contratos/${d.contrato.id}`).catch(() => null));
      else setContrato(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, [propostaId]);

  useEffect(() => {
    void carregar();
  }, [carregar, status]);

  const total = useMemo(() => itens.reduce((s, i) => s + Math.max(0, Math.round(i.preco_unit_cents * i.quantidade) - i.desconto_cents), 0), [itens]);
  const mudarItem = (n: number, patch: Partial<Item>) => {
    setItens((lista) => lista.map((i, k) => (k === n ? { ...i, ...patch } : i)));
    setSujo(true);
  };
  const mudarCond = (patch: Partial<typeof cond>) => {
    setCond((c) => ({ ...c, ...patch }));
    setSujo(true);
  };
  const addCatalogo = (productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    setItens((l) => [...l, { _k: chave(), product_id: p.id, nome: p.name, descricao: '', quantidade: 1, preco_unit_cents: Math.round(Number(p.price || 0) * 100), desconto_cents: 0 }]);
    setSujo(true);
  };
  const addAvulso = () => {
    setItens((l) => [...l, { _k: chave(), product_id: null, nome: '', descricao: '', quantidade: 1, preco_unit_cents: 0, desconto_cents: 0 }]);
    setSujo(true);
  };

  const salvar = async () => {
    setOcupado(true);
    setErro('');
    setOk('');
    try {
      await chamar(`/api/proposals/${propostaId}/itens`, {
        method: 'PUT',
        body: JSON.stringify({ itens: itens.map(({ product_id, nome, descricao, quantidade, preco_unit_cents, desconto_cents }) => ({ product_id, nome, descricao, quantidade, preco_unit_cents, desconto_cents })) }),
      });
      await chamar(`/api/proposals/${propostaId}/condicoes`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...cond,
          limite_ajustes: cond.limite_ajustes === '' ? null : Number(cond.limite_ajustes),
          cond_parcelas: Number(cond.cond_parcelas || 1),
          cond_dia_vencimento: cond.cond_dia_vencimento === '' ? null : Number(cond.cond_dia_vencimento),
        }),
      });
      await carregar();
      await onMudou();
      setOk('已保存。');
    } catch (e) {
      setErro(e instanceof Error ? e.message : '保存失败。');
    } finally {
      setOcupado(false);
    }
  };

  const aceitar = async () => {
    setOcupado(true);
    setErro('');
    try {
      if (sujo && editavel) await salvar();
      await chamar(`/api/proposals/${propostaId}/aceitar`, { method: 'POST', body: JSON.stringify(aceite) });
      fecharAceite();
      setOk('');
      await onMudou();
      await carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : '登记接受失败。');
    } finally {
      setOcupado(false);
    }
  };

  if (!det) return erro ? <p className="proposal-error" role="alert">{erro}</p> : null;

  return (
    <section className="pn" aria-label="商品项、范围与条件">
      {contrato && det.contrato && (
        <div className="pn-contrato">
          <div className="pn-contrato-topo">
            <span className="pn-contrato-icone"><FileCheck2 size={18} /></span>
            <div>
              <strong>已生成合同 {contrato.numero}</strong>
              <small>
                接受{det.aceite?.quem ? `人：${det.aceite.quem} ` : ''}（{CANAIS.find((c) => c.id === det.aceite?.canal)?.nome || det.aceite?.canal || '手动'}）
                {det.aceite?.em ? ` 于 ${new Date(det.aceite.em).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })}` : ''}
                {det.aceite?.registradoPor ? ` · 由 ${det.aceite.registradoPor} 登记` : ''}
              </small>
            </div>
            <span className="pn-contrato-total">{reais(contrato.total_cents)}<small>已收 {reais(contrato.recebido_cents)}</small></span>
          </div>
          <ol className="pn-parcelas">
            {contrato.parcelas.map((p) => (
              <li key={p.id} className={`pn-parcela ${p.status}`}>
                <span>{dataBr(p.due_date)}</span>
                <strong>{reais(p.amount_cents)}</strong>
                <em>{STATUS_PARCELA[p.status] || p.status}</em>
              </li>
            ))}
          </ol>
          {contrato.escopos[0]?.prazo_comprometido && <p className="pn-prazo">向客户承诺的期限：<strong>{dataBr(contrato.escopos[0].prazo_comprometido)}</strong></p>}
          <p className="pn-rastro">
            <GitBranch size={13} />
            {contrato.rastro.veioDe.filter((r) => r.tipo === 'proposta').map((r) => <span key={r.rotulo}>提案“{r.rotulo}”</span>)}
            <span>→ {contrato.numero}</span>
            <span>→ {contrato.rastro.gerou.filter((g) => g.tipo === 'parcela').length} 笔分期</span>
            {contrato.rastro.veioDe.some((r) => r.tipo === 'produto') && (
              <span className="pn-rastro-cat">来自商品目录：{contrato.rastro.veioDe.filter((r) => r.tipo === 'produto').map((r) => r.rotulo).join(', ')}</span>
            )}
          </p>
        </div>
      )}

      <div className="pn-cabeca">
        <h3><Package size={16} /> 商品项</h3>
        <strong className="mono">{reais(editavel ? total : det.total_cents)}</strong>
      </div>

      {itens.length === 0 && !editavel && <p className="pn-vazio">无明细：合同将使用提案的标题和金额。</p>}
      {itens.length > 0 && (
        <div className="pn-tabela" role="table">
          <div className="pn-linha pn-linha-titulo" role="row">
            <span>商品项</span><span>数量</span><span>单价</span><span>折扣</span><span>合计</span><span />
          </div>
          {itens.map((i, n) => (
            <div className="pn-linha" role="row" key={i._k}>
              <span className="pn-item">
                {editavel ? (
                  <>
                    <input className="input" value={i.nome} placeholder="商品项名称" aria-label="商品项名称" onChange={(e) => mudarItem(n, { nome: e.target.value })} />
                    <input value={i.descricao} placeholder="描述（可选）" aria-label="描述" className="pn-desc" onChange={(e) => mudarItem(n, { descricao: e.target.value })} />
                  </>
                ) : (
                  <>
                    <strong>{i.nome}</strong>
                    {i.descricao && <small>{i.descricao}</small>}
                  </>
                )}
                {i.product_id && <em className="pn-tag">商品目录</em>}
              </span>
              <span>{editavel ? <input className="input" type="number" min={0.01} step="any" aria-label="数量" value={i.quantidade} onChange={(e) => mudarItem(n, { quantidade: Number(e.target.value) })} /> : i.quantidade}</span>
              <span>{editavel ? <input className="input" inputMode="decimal" aria-label="单价" defaultValue={comoTexto(i.preco_unit_cents)} onBlur={(e) => mudarItem(n, { preco_unit_cents: paraCentavos(e.target.value) })} /> : reais(i.preco_unit_cents)}</span>
              <span>{editavel ? <input className="input" inputMode="decimal" aria-label="折扣" defaultValue={comoTexto(i.desconto_cents)} onBlur={(e) => mudarItem(n, { desconto_cents: paraCentavos(e.target.value) })} /> : i.desconto_cents ? reais(i.desconto_cents) : '—'}</span>
              <span className="mono">{reais(Math.max(0, Math.round(i.preco_unit_cents * i.quantidade) - i.desconto_cents))}</span>
              <span>
                {editavel && (
                  <button type="button" className="btn pn-icone" aria-label="移除商品项" onClick={() => { setItens((l) => l.filter((_, k) => k !== n)); setSujo(true); }}>
                    <Trash2 size={14} />
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {editavel && (
        <div className="pn-add">
          <select className="input" value="" aria-label="添加商品目录中的商品项" onChange={(e) => addCatalogo(e.target.value)}>
            <option value="">+ 从商品目录添加…</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} · {Number(p.price || 0).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' })}</option>
            ))}
          </select>
          <button type="button" className="btn" onClick={addAvulso}><Plus size={14} /> 手动添加商品项</button>
        </div>
      )}

      <div className="pn-grade">
        <label className="pn-campo pn-largo">
          <span>包含内容</span>
          <textarea className="input" rows={3} disabled={!editavel} value={cond.escopo_incluido} onChange={(e) => mudarCond({ escopo_incluido: e.target.value })} placeholder="例如：标志、品牌手册、最多 5 个页面的网站" />
        </label>
        <label className="pn-campo pn-largo">
          <span>不包含内容</span>
          <textarea className="input" rows={2} disabled={!editavel} value={cond.escopo_excluido} onChange={(e) => mudarCond({ escopo_excluido: e.target.value })} placeholder="例如：照片、文案、印刷" />
        </label>
        <label className="pn-campo">
          <span>调整轮次</span>
          <input className="input" type="number" min={0} max={100} disabled={!editavel} value={cond.limite_ajustes} onChange={(e) => mudarCond({ limite_ajustes: e.target.value })} placeholder="不限" />
        </label>
        <label className="pn-campo">
          <span>承诺期限</span>
          <input className="input" type="date" disabled={!editavel} value={cond.prazo_entrega} onChange={(e) => mudarCond({ prazo_entrega: e.target.value })} />
        </label>
        <label className="pn-campo">
          <span>付款方式</span>
          <select className="input" disabled={!editavel} value={cond.cond_periodicidade} onChange={(e) => mudarCond({ cond_periodicidade: e.target.value })}>
            {PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        <label className="pn-campo">
          <span>{cond.cond_periodicidade === 'once' ? '分期数' : '期数'}</span>
          <input className="input" type="number" min={1} max={60} disabled={!editavel} value={cond.cond_parcelas} onChange={(e) => mudarCond({ cond_parcelas: e.target.value })} />
        </label>
        <label className="pn-campo">
          <span>到期日</span>
          <input className="input" type="number" min={1} max={28} disabled={!editavel} value={cond.cond_dia_vencimento} onChange={(e) => mudarCond({ cond_dia_vencimento: e.target.value })} placeholder="默认" />
        </label>
        <label className="pn-campo">
          <span>提案有效期</span>
          <input className="input" type="date" disabled={!editavel} value={cond.validade} onChange={(e) => mudarCond({ validade: e.target.value })} />
          {!cond.validade && editavel && <small>留空：从发送之日起计算。</small>}
          {det.vencida && <small className="pn-alerta">已过期：请在接受前续期。</small>}
        </label>
      </div>

      {(erro || ok) && <p className={erro ? 'proposal-error' : 'pn-ok'} role={erro ? 'alert' : 'status'}>{erro || ok}</p>}

      <div className="pn-acoes">
        {editavel && (
          <button type="button" className="btn" disabled={ocupado || !sujo} onClick={salvar}>
            <Save size={14} /> {sujo ? '保存商品项与条件' : '已全部保存'}
          </button>
        )}
        {editavel && (
          <button type="button" className="btn btn-acao" disabled={ocupado} onClick={abrirAceite}>
            <Check size={14} /> 客户已接受
          </button>
        )}
      </div>

      {aceiteAberto && (
        <div className="pn-modal-fundo" role="presentation" onClick={fecharAceite}>
          <div className="pn-modal" role="dialog" aria-modal="true" aria-labelledby="pn-aceite-titulo" onClick={(e) => e.stopPropagation()}>
            <div className="pn-modal-topo">
              <h3 id="pn-aceite-titulo">登记接受</h3>
              <button type="button" className="btn pn-icone" aria-label="关闭" onClick={fecharAceite}><X size={16} /></button>
            </div>
            <p className="pn-modal-texto">
              将按当前商品项、范围创建合同，并在财务中生成 {cond.cond_parcelas || 1} 笔分期。客户将进入销售漏斗的<strong>已成交</strong>阶段。
            </p>
            <label className="pn-campo">
              <span>客户接受方式</span>
              <select className="input" value={aceite.canal} onChange={(e) => setAceite((a) => ({ ...a, canal: e.target.value }))}>
                {CANAIS.filter((c) => status === 'sent' || c.id !== 'whatsapp').map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </label>
            <label className="pn-campo">
              <span>接受人</span>
              <input className="input" value={aceite.quem} onChange={(e) => setAceite((a) => ({ ...a, quem: e.target.value }))} placeholder="例如：张总，合伙人" />
            </label>
            <label className="pn-campo">
              <span>备注（可选）</span>
              <input className="input" value={aceite.observacao} onChange={(e) => setAceite((a) => ({ ...a, observacao: e.target.value }))} />
            </label>
            {erro && <p className="proposal-error" role="alert">{erro}</p>}
            <div className="pn-acoes">
              <button type="button" className="btn" onClick={fecharAceite}>取消</button>
              <button type="button" className="btn btn-acao" disabled={ocupado} onClick={aceitar}>
                <FileCheck2 size={14} /> 接受并生成合同 <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
