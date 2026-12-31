// Pacotes de sessões (V2): no cliente (usar sessão, desfazer, pacote à mão) e no catálogo (o item é um pacote).
import React, { useCallback, useEffect, useState } from 'react';
import { Package, Plus, Undo2, X } from 'lucide-react';
import { chamar, dataBr, hojeIso } from '../lib/processos';

const msg = (e: unknown, p: string) => (e instanceof Error ? e.message : p);
type Pacote = { id: string; nome: string; total: number; usadas: number; restantes: number; validade: string | null; status: 'ativo' | 'esgotado' | 'vencido' | 'cancelado'; usos: { id: string; data: string; nota: string; autor: string; status: string; desfeitoMotivo: string }[] };
const TOM = { ativo: 'ok', esgotado: 'neutro', vencido: 'atrasado', cancelado: 'neutro' } as const;

function UmPacote({ p, onMudou }: { p: Pacote; onMudou: (x: Pacote) => void }) {
  const [usar, setUsar] = useState(false);
  const [data, setData] = useState(hojeIso());
  const [nota, setNota] = useState('');
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [verUsos, setVerUsos] = useState(false);
  const [erro, setErro] = useState('');
  const agir = async (url: string, body: unknown) => {
    setErro('');
    try {
      onMudou((await chamar<{ pacote: Pacote }>(url, { method: 'POST', body })).pacote);
      return true;
    } catch (e) {
      setErro(msg(e, '操作未成功。'));
      return false;
    }
  };
  return (
    <li className="pac">
      <div className="pac-linha">
        <strong>{p.nome}</strong>
        <span className={`pc-saude mini ${TOM[p.status]}`}>{p.status === 'ativo' ? `剩余 ${p.restantes} / ${p.total}` : p.status === 'esgotado' ? '已用完' : p.status === 'vencido' ? '已过期' : '已取消'}</span>
        {p.validade && <small className="ng-nota">有效期至 {dataBr(p.validade)}</small>}
      </div>
      <div className="pac-barra" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.usadas} aria-label={`${p.total} 次中已使用 ${p.usadas} 次`}>
        {Array.from({ length: Math.min(p.total, 40) }, (_, i) => <i key={i} className={i < p.usadas ? 'usada' : ''} />)}
      </div>
      <div className="pv-form-botoes">
        {p.status === 'ativo' && !usar && <button type="button" className="btn btn-acao" onClick={() => setUsar(true)}>使用一次</button>}
        {p.usos.length > 0 && <button type="button" className="cart-link" onClick={() => setVerUsos(!verUsos)}>{verUsos ? '隐藏使用记录' : `查看 ${p.usos.length} 条使用记录`}</button>}
      </div>
      {usar && (
        <div className="pv-form pv-form-linha">
          <input className="input" type="date" max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} aria-label="使用日期" />
          <input className="input pv-novo-titulo" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="备注（可选）" />
          <button type="button" className="btn btn-acao" onClick={async () => (await agir(`/api/pacotes/${p.id}/usar`, { data, nota })) && (setUsar(false), setNota(''))}>登记</button>
          <button type="button" className="btn" onClick={() => setUsar(false)}>返回</button>
        </div>
      )}
      {verUsos && (
        <ul className="hr-lista">
          {p.usos.map((u) => (
            <li key={u.id} className={u.status !== 'ok' ? 'cancelado' : ''}>
              <div className="hr-linha">
                <span className="hr-dia">{dataBr(u.data)}</span>
                <span className="hr-o-que">{u.nota || '本次使用'}{u.autor ? ` · ${u.autor}` : ''}{u.status !== 'ok' ? ` · 已撤销：${u.desfeitoMotivo}` : ''}</span>
                {u.status === 'ok' && desfazendo !== u.id && <button type="button" className="btn pp-icone" aria-label="撤销本次使用" title="撤销本次使用" onClick={() => (setDesfazendo(u.id), setMotivo(''))}><Undo2 size={13} /></button>}
              </div>
              {desfazendo === u.id && (
                <div className="pv-form pv-form-linha">
                  <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="原因（将被保存）" autoFocus />
                  <button type="button" className="btn btn-perigo" disabled={!motivo.trim()} onClick={async () => (await agir(`/api/pacotes/usos/${u.id}/desfazer`, { motivo })) && setDesfazendo(null)}>撤销</button>
                  <button type="button" className="btn" onClick={() => setDesfazendo(null)}><X size={13} /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
    </li>
  );
}

/** Bloco "Pacotes" na cabine do cliente. Some quando o cliente não tem pacote (e mostra o botão de criar). */
export function PacotesDoCliente({ clienteId }: { clienteId: string }) {
  const [lista, setLista] = useState<Pacote[] | null>(null);
  const [novo, setNovo] = useState(false);
  const [f, setF] = useState({ nome: '', total: '10', validade: '' });
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => chamar<{ pacotes: Pacote[] }>(`/api/contacts/${clienteId}/pacotes`).then((r) => setLista(r.pacotes), () => setLista(null)), [clienteId]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  if (!lista) return null;
  const visiveis = lista.filter((p) => p.status !== 'cancelado');
  return (
    <section className="cab-bloco" aria-label="次数套餐">
      <div className="cab-cabeca">
        <h3><Package size={15} /> 套餐</h3>
        {!novo && <button type="button" className="btn btn-quieto" onClick={() => setNovo(true)}><Plus size={13} /> 手动新建套餐</button>}
      </div>
      {novo && (
        <div className="pv-form pv-form-linha">
          <input className="input pv-novo-titulo" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder='名称（例如“10 次理疗”）' aria-label="套餐名称" />
          <input className="input hr-tempo" type="number" min={1} max={1000} value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} aria-label="次数" />
          <input className="input" type="date" value={f.validade} onChange={(e) => setF({ ...f, validade: e.target.value })} aria-label="有效期（可选）" title="有效期（可选）" />
          <button
            type="button"
            className="btn btn-acao"
            disabled={!f.nome.trim()}
            onClick={async () => {
              try {
                await chamar(`/api/contacts/${clienteId}/pacotes`, { method: 'POST', body: { nome: f.nome, total: Number(f.total), validade: f.validade || null } });
                setNovo(false);
                setF({ nome: '', total: '10', validade: '' });
                await carregar();
              } catch (e) {
                setErro(msg(e, '创建失败。'));
              }
            }}
          >
            创建
          </button>
          <button type="button" className="btn" onClick={() => setNovo(false)}>返回</button>
        </div>
      )}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {visiveis.length ? (
        <ul className="pac-lista">{visiveis.map((p) => <UmPacote key={p.id} p={p} onMudou={(x) => setLista((l) => (l || []).map((y) => (y.id === x.id ? x : y)))} />)}</ul>
      ) : (
        !novo && <p className="cab-vazio">暂无套餐。商品目录中标记为套餐的商品售出后会自动创建套餐。</p>
      )}
    </section>
  );
}

/** No "Quando é vendido" do catálogo: o item é um pacote de N sessões. */
export function PacoteDoItem({ productId }: { productId: string }) {
  const [v, setV] = useState<{ sessoes: string; validade: string } | null>(null);
  const [estado, setEstado] = useState('');
  useEffect(() => {
    chamar<{ sessoes: number | null; validadeDias: number | null }>(`/api/catalog/pacote/${productId}`).then((r) => setV({ sessoes: r.sessoes ? String(r.sessoes) : '', validade: r.validadeDias ? String(r.validadeDias) : '' }), () => setV(null));
  }, [productId]);
  if (!v) return null;
  const salvar = async (n: { sessoes: string; validade: string }) => {
    try {
      await chamar(`/api/catalog/pacote/${productId}`, { method: 'PUT', body: { sessoes: n.sessoes ? Number(n.sessoes) : null, validade_dias: n.validade ? Number(n.validade) : null } });
      setEstado(n.sessoes ? `套餐包含 ${n.sessoes} 次${n.validade ? `，有效期 ${n.validade} 天` : ''}。` : '不是套餐。');
    } catch (e) {
      setEstado(msg(e, '保存失败。'));
    }
  };
  return (
    <div className="qv-linha">
      <span><Package size={12} /> 套餐</span>
      <span className="qv-rec">
        <input className="input qv-dias" type="number" min={0} max={1000} aria-label="套餐次数" value={v.sessoes} placeholder="—" onChange={(e) => setV({ ...v, sessoes: e.target.value })} onBlur={() => salvar(v)} />
        次，有效期
        <input className="input qv-dias" type="number" min={0} max={3650} aria-label="有效天数" value={v.validade} placeholder="—" disabled={!v.sessoes} onChange={(e) => setV({ ...v, validade: e.target.value })} onBlur={() => salvar(v)} />
        天
        {estado && <small className="ng-nota">{estado}</small>}
      </span>
    </div>
  );
}
