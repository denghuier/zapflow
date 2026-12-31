// Comissões do vendedor (V2): nascem quando o cliente paga a parcela do contrato que a pessoa fechou.
// O gestor (financeiro ou quem gerencia a equipe) define o % de cada um e paga; o vendedor vê as dele.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgePercent, Check, X } from 'lucide-react';
import { chamar, dataBr, reais } from '../lib/processos';

const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);
type Item = { id: string; vendedorId: string; vendedor: string; contrato: { id: string; numero: string | null; titulo: string } | null; cliente: string | null; baseCents: number; pct: number; valorCents: number; status: 'a_pagar' | 'paga' | 'cancelada'; competencia: string; pagoEm: string | null; canceladoMotivo: string };
type Resp = {
  itens: Item[];
  porVendedor: { id: string; nome: string; aPagarCents: number; pagoCents: number; vendidoRecebidoCents: number }[];
  pctPadrao: number;
  gestor: boolean;
  meuPct: { pct: number; proprio: boolean } | null;
  equipe: { id: string; nome: string; pct: number; proprio: boolean; podeMudar?: boolean }[];
};
const STATUS = { a_pagar: '待支付', paga: '已支付', cancelada: '已取消' } as const;
const mesBr = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const pctBr = (n: number) => `${String(n).replace('.', ',')}%`;

function PctPessoa({ p, onSalvo }: { p: Resp['equipe'][number]; onSalvo: () => unknown }) {
  const [v, setV] = useState(p.proprio ? String(p.pct).replace('.', ',') : '');
  const [estado, setEstado] = useState('');
  return (
    <tr>
      <td>{p.nome}</td>
      <td>
        <input className="input com-pct" inputMode="decimal" value={v} disabled={p.podeMudar === false} onChange={(e) => setV(e.target.value)} placeholder={`默认 ${pctBr(p.pct)}`} aria-label={`${p.nome} 的提成`} />
      </td>
      <td>
        {p.podeMudar === false ? (
          <small className="ng-nota">由上级决定</small>
        ) : (
        <button
          type="button"
          className="btn btn-quieto"
          onClick={async () => {
            try {
              await chamar(`/api/comissoes/pessoa/${p.id}`, { method: 'PUT', body: { pct: v.trim() === '' ? null : v } });
              setEstado('已保存');
              await onSalvo();
            } catch (e) {
              setEstado(msg(e, '保存失败'));
            }
          }}
        >
          保存
        </button>
        )}
        {estado && <small className="ng-nota"> {estado}</small>}
      </td>
    </tr>
  );
}

export function ComissoesPainel() {
  const [r, setR] = useState<Resp | null>(null);
  const [vendedor, setVendedor] = useState('');
  const [status, setStatus] = useState<'a_pagar' | 'paga' | ''>('a_pagar');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [verPct, setVerPct] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const carregar = useCallback(async () => {
    try {
      setR(await chamar<Resp>(`/api/comissoes?${new URLSearchParams({ ...(vendedor ? { vendedor } : {}), ...(status ? { status } : {}) })}`));
      setErro('');
    } catch (e) {
      setErro(msg(e, '加载提成失败。'));
    }
  }, [vendedor, status]);
  useEffect(() => {
    void carregar();
    setMarcados(new Set());
  }, [carregar]);
  const selecionados = useMemo(() => (r?.itens || []).filter((i) => marcados.has(i.id)), [r, marcados]);
  if (!r) return <p className="cab-vazio">{erro || '正在加载提成…'}</p>;
  const umaPessoa = new Set(selecionados.map((i) => i.vendedorId)).size === 1;
  const totalSel = selecionados.reduce((s, i) => s + i.valorCents, 0);
  return (
    <div className="com">
      {!r.gestor && r.meuPct && <p className="ng-nota">你的提成：所签合同客户实际付款部分的 {pctBr(r.meuPct.pct)}。</p>}
      {r.porVendedor.length > 0 && (
        <section className="gst-nums">
          {r.porVendedor.map((v) => (
            <button key={v.id} type="button" className={`gst-num ${vendedor === v.id ? 'on' : ''}`} onClick={() => r.gestor && setVendedor(vendedor === v.id ? '' : v.id)}>
              <strong>{reais(v.aPagarCents)}</strong>
              <span>{r.gestor ? `${v.nome} · 待支付` : '待收提成'}{v.pagoCents ? ` · 已支付 ${reais(v.pagoCents)}` : ''}</span>
            </button>
          ))}
        </section>
      )}
      <div className="ctr-filtros">
        <div className="segmentado" role="tablist" aria-label="提成状态">
          {(['a_pagar', 'paga', ''] as const).map((s) => (
            <button key={s || 'todas'} type="button" role="tab" aria-selected={status === s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
              {s ? STATUS[s] : '全部'}
            </button>
          ))}
        </div>
        {r.gestor && (
          <div className="pv-form-botoes">
            {vendedor && <button type="button" className="btn btn-quieto" onClick={() => setVendedor('')}>全部销售</button>}
            <button type="button" className="btn btn-quieto" onClick={() => setVerPct(!verPct)}><BadgePercent size={14} /> {verPct ? '收起比例' : '各人提成比例'}</button>
          </div>
        )}
      </div>
      {verPct && r.gestor && (
        <section className="cab-bloco">
          <p className="ng-nota">企业默认：{pctBr(r.pctPadrao)}（可在 设置 › 调整 中修改）。留空则使用默认值。修改比例仅对之后的提成生效。</p>
          <table className="gst-tabela">
            <thead><tr><th>人员</th><th>提成</th><th /></tr></thead>
            <tbody>{r.equipe.map((p) => <PctPessoa key={p.id} p={p} onSalvo={carregar} />)}</tbody>
          </table>
        </section>
      )}
      {r.gestor && selecionados.length > 0 && (
        <div className="com-barra" role="status">
          <span>已选 {selecionados.length} 项 · {reais(totalSel)}</span>
          {umaPessoa ? (
            <button
              type="button"
              className="btn btn-acao"
              disabled={totalSel < 0}
              onClick={async () => {
                try {
                  const x = await chamar<{ pagas: number; totalCents: number }>('/api/comissoes/pagar', { method: 'POST', body: { ids: [...marcados] } });
                  setAviso(`已支付 ${x.pagas} 笔提成：${reais(x.totalCents)}。支出已记入财务。`);
                  setMarcados(new Set());
                  await carregar();
                } catch (e) {
                  setErro(msg(e, '支付失败。'));
                }
              }}
            >
              <Check size={14} /> 标记为已支付并记入支出
            </button>
          ) : (
            <small className="ng-nota">请每次只支付一人的提成。</small>
          )}
        </div>
      )}
      {aviso && <p className="pv-aviso" role="status">{aviso}</p>}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {r.itens.length ? (
        <table className="gst-tabela">
          <thead>
            <tr>
              {r.gestor && <th aria-label="选择" />}
              <th>月份</th>
              {r.gestor && <th>销售</th>}
              <th>合同</th>
              <th>已收款</th>
              <th>%</th>
              <th>提成</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {r.itens.map((i) => (
              <React.Fragment key={i.id}>
                <tr className={i.status === 'cancelada' ? 'com-cancelada' : ''}>
                  {r.gestor && (
                    <td>
                      {i.status === 'a_pagar' && (
                        <input type="checkbox" aria-label="选择提成" checked={marcados.has(i.id)} onChange={(e) => setMarcados((m) => { const n = new Set(m); if (e.target.checked) n.add(i.id); else n.delete(i.id); return n; })} />
                      )}
                    </td>
                  )}
                  <td>{mesBr(i.competencia)}</td>
                  {r.gestor && <td>{i.vendedor}</td>}
                  <td>{i.contrato ? `${i.contrato.numero || ''} ${i.contrato.titulo}`.trim() : '—'}<small className="ctr-sub">{i.cliente}</small></td>
                  <td>{reais(i.baseCents)}</td>
                  <td>{pctBr(i.pct)}</td>
                  <td className={i.valorCents < 0 ? 'gst-alerta' : ''}>{reais(i.valorCents)}{i.valorCents < 0 && <small className="ctr-sub">客户退款</small>}</td>
                  <td>
                    {STATUS[i.status]}
                    {i.pagoEm && <small className="ctr-sub">于 {dataBr(i.pagoEm.slice(0, 10))}</small>}
                    {i.canceladoMotivo && <small className="ctr-sub">{i.canceladoMotivo}</small>}
                    {r.gestor && i.status === 'a_pagar' && cancelando !== i.id && (
                      <button type="button" className="btn pp-icone" aria-label="取消提成" title="取消提成" onClick={() => (setCancelando(i.id), setMotivo(''))}><X size={12} /></button>
                    )}
                  </td>
                </tr>
                {cancelando === i.id && (
                  <tr>
                    <td colSpan={8}>
                      <div className="pv-form pv-form-linha">
                        <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="原因（将被保存）" autoFocus />
                        <button type="button" className="btn btn-perigo" disabled={!motivo.trim()} onClick={async () => { try { await chamar(`/api/comissoes/${i.id}/cancelar`, { method: 'POST', body: { motivo } }); setCancelando(null); await carregar(); } catch (e) { setErro(msg(e, '取消失败。')); } }}>取消提成</button>
                        <button type="button" className="btn" onClick={() => setCancelando(null)}>返回</button>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="cab-vazio">{status === 'a_pagar' ? '暂无待支付的提成。' : '暂无提成。'} 提成在客户支付带有销售和比例的合同分期款时产生。</p>
      )}
    </div>
  );
}
