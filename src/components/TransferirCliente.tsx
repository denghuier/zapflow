// Transferir a demanda do cliente para outra unidade (a mais perto aparece primeiro).
import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, Check, MapPin, Store, X } from 'lucide-react';
import { chamar } from '../lib/processos';

type Opcoes = {
  permitido: boolean;
  copiaConversa: boolean;
  jaTransferido: { unidade: string; em: string; motivo: string } | null;
  cliente: { nome: string; cidade: string | null; uf: string | null; precisao: string | null };
  origem: { nome: string; distanciaKm: number | null };
  maisPerto: string | null;
  unidades: { id: string; nome: string; empresa: string; mesmaEmpresa: boolean; cidade: string; uf: string; distanciaKm: number | null; dentroDoRaio: boolean }[];
  pendencias: { processosAbertos: number; contratosAtivos: number };
};

const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

export function TransferirCliente({ clienteId, onFechar, onFeito }: { clienteId: string; onFechar: () => void; onFeito: (msg: string) => void }) {
  const [op, setOp] = useState<Opcoes | null>(null);
  const [destino, setDestino] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // A cena: o cartão do cliente viaja da unidade de origem até a de destino.
  const [cena, setCena] = useState<null | { destino: string; chegou: boolean }>(null);

  useEffect(() => {
    chamar<Opcoes>(`/api/contacts/${clienteId}/transferir`)
      .then((r) => {
        setOp(r);
        setDestino(r.maisPerto || r.unidades.find((u) => u.mesmaEmpresa)?.id || '');
      })
      .catch((e) => setErro(e instanceof Error ? e.message : '加载失败。'));
  }, [clienteId]);

  const de = (u: Opcoes['unidades'][number]) => [u.cidade && `${u.cidade}${u.uf ? `/${u.uf}` : ''}`, u.distanciaKm !== null && `距客户约 ${u.distanciaKm} km`, !u.mesmaEmpresa && `其他企业：${u.empresa}`].filter(Boolean).join(' · ');

  return (
    <div className="pn-modal-fundo" role="presentation" onClick={() => !cena && onFechar()}>
      <form
        className="pn-modal trf"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trf-titulo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setOcupado(true);
          setErro('');
          const semMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          const nomeDestino = op?.unidades.find((u) => u.id === destino)?.nome || '';
          setCena({ destino: nomeDestino, chegou: false });
          const espera = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
          try {
            const [r] = await Promise.all([
              chamar<{ destino: { nome: string }; juntou: boolean }>(`/api/contacts/${clienteId}/transferir`, { method: 'POST', body: { unidade_id: destino, motivo } }),
              espera(semMovimento ? 0 : 1250),
            ]);
            setCena({ destino: r.destino.nome, chegou: true });
            await espera(semMovimento ? 400 : 850);
            onFeito(r.juntou ? `${r.destino.nome} 门店已有此客户：历史记录已合并到该门店。` : `客户已转移到 ${r.destino.nome}。`);
          } catch (err) {
            setCena(null);
            setErro(err instanceof Error ? err.message : '无法转移。');
          } finally {
            setOcupado(false);
          }
        }}
      >
        <div className="pn-modal-topo">
          <h3 id="trf-titulo">转移到其他门店</h3>
          <button type="button" className="btn pn-icone" aria-label="关闭" onClick={onFechar}><X size={16} /></button>
        </div>
        {cena && op ? (
          <div className={`trf-cena${cena.chegou ? ' chegou' : ''}`} role="status" aria-live="polite">
            <div className="trf-palco" aria-hidden>
              <span className="trf-ponto origem"><Store size={18} /></span>
              <span className="trf-trilha">
                <i className="trf-linha" />
                <span className="trf-pista">
                  <span className="trf-viajante">{iniciais(op.cliente.nome)}</span>
                </span>
              </span>
              <span className="trf-ponto destino">{cena.chegou ? <Check size={20} strokeWidth={3} /> : <Store size={18} />}</span>
            </div>
            <div className="trf-rotulos" aria-hidden>
              <small>{op.origem.nome}</small>
              <small>{cena.destino}</small>
            </div>
            <p className="trf-status">{cena.chegou ? `${op.cliente.nome} 已到达 ${cena.destino}。` : `正在传送数据、备注${op.copiaConversa ? '和对话' : ''}…`}</p>
          </div>
        ) : !op ? (
          <p className="pn-modal-texto">{erro || '加载中…'}</p>
        ) : op.jaTransferido ? (
          <p className="pn-modal-texto">此客户已转移到 <strong>{op.jaTransferido.unidade}</strong>。原因：{op.jaTransferido.motivo}</p>
        ) : !op.permitido ? (
          <p className="pn-modal-texto">本门店不允许转移客户。由 设置 › 工作规则 中的“转移”选项决定。</p>
        ) : !op.unidades.length ? (
          <p className="pn-modal-texto">没有其他启用的门店可以接收该客户。</p>
        ) : (
          <>
            <p className="pn-modal-texto">
              <MapPin size={13} /> {op.cliente.nome}
              {op.cliente.cidade ? ` 位于 ${op.cliente.cidade}${op.cliente.uf ? `/${op.cliente.uf}` : ''}` : op.cliente.uf ? ` 位于 ${op.cliente.uf}` : '：无地址，无法显示距离'}
              {op.origem.distanciaKm !== null ? `，距此处约 ${op.origem.distanciaKm} km（${op.origem.nome}）。` : '。'}
            </p>
            <div className="trf-lista" role="radiogroup" aria-label="目标门店">
              {op.unidades.map((u) => (
                <label key={u.id} className={`trf-opcao${destino === u.id ? ' ativo' : ''}`}>
                  <input type="radio" name="destino" value={u.id} checked={destino === u.id} onChange={() => setDestino(u.id)} />
                  <span>
                    <strong>{u.nome}{u.id === op.maisPerto && <em className="pp-flag ok">最近</em>}</strong>
                    <small>{de(u) || '未登记地址'}</small>
                  </span>
                </label>
              ))}
            </div>
            <label className="pn-campo">
              <span>原因</span>
              <textarea className="input" rows={2} required value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="例如：住在另一家门店附近" />
            </label>
            <p className="trf-nota">
              一并转移：数据、内部备注{op.copiaConversa ? '和对话' : ''}。此处的客户会被标记为已转移，并保留历史记录。
              {(op.pendencias.processosAbertos > 0 || op.pendencias.contratosAtivos > 0) && (
                <> 未结的 {op.pendencias.contratosAtivos} 份合同和 {op.pendencias.processosAbertos} 个流程仍留在本门店。</>
              )}
            </p>
          </>
        )}
        {erro && op && <p className="proposal-error" role="alert">{erro}</p>}
        <div className="pn-acoes" hidden={Boolean(cena)}>
          <button type="button" className="btn" onClick={onFechar}>返回</button>
          {op?.permitido && !op.jaTransferido && op.unidades.length > 0 && (
            <button type="submit" className="btn btn-acao" disabled={ocupado || !destino || !motivo.trim()}><ArrowRightLeft size={14} /> 转移</button>
          )}
        </div>
      </form>
    </div>
  );
}
