// Regras de trabalho (V2): cada decisão "depende" é um ajuste. A empresa define o padrão e pode travar; a unidade ajusta o resto.
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Lock, LockOpen, RotateCcw, Store } from 'lucide-react';
import { chamar } from '../lib/processos';

type Ajuste = {
  chave: string;
  nome: string;
  grupo: string;
  tipo: 'numero' | 'sim_nao';
  unidadeMedida: string | null;
  min: number | null;
  max: number | null;
  padrao: number | boolean;
  empresa: number | boolean | null;
  travado: boolean;
  unidade: number | boolean | null;
  valor: number | boolean;
  origem: 'padrao' | 'empresa' | 'unidade';
};
type Resposta = { ajustes: Ajuste[]; podeEmpresa: boolean; empresaNaCentral?: boolean };

const mostra = (a: Ajuste, v: number | boolean | null) => (v === null ? '—' : a.tipo === 'sim_nao' ? (v ? '是' : '否') : `${v}${a.unidadeMedida ? ` ${a.unidadeMedida}` : ''}`);
const ORIGEM = { padrao: 'ZapFlow 默认值', empresa: '企业设定', unidade: '本门店已调整' };

export function RegrasDeTrabalho({ onToast }: { onToast?: (m: string) => void }) {
  const [r, setR] = useState<Resposta | null>(null);
  const [erro, setErro] = useState('');
  const [camada, setCamada] = useState<'unidade' | 'empresa'>('unidade');

  const carregar = useCallback(async () => {
    try {
      setR(await chamar<Resposta>('/api/ajustes'));
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const salvar = async (url: string, body: unknown, ok: string) => {
    setErro('');
    try {
      setR(await chamar<Resposta>(url, { method: 'PATCH', body }));
      onToast?.(ok);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '无法保存。');
    }
  };
  const naUnidade = (a: Ajuste, v: number | boolean | null) => salvar('/api/ajustes', { [a.chave]: v }, v === null ? '已恢复遵循默认值。' : '门店设置已保存。');
  const naEmpresa = (a: Ajuste, valor: number | boolean | null, travado: boolean) => salvar('/api/ajustes/empresa', { [a.chave]: { valor, travado } }, '企业默认值已保存。');

  if (!r) return <p className="cab-vazio">{erro || '加载中…'}</p>;
  const grupos = [...new Set(r.ajustes.map((a) => a.grupo))];

  return (
    <div className="rdt">
      <div className="cab-cabeca">
        <p className="prc-explica">
          日常的每项决策都有一个设置。<strong>企业</strong>设定默认值并可<strong>锁定</strong>（所有门店统一生效）。<strong>门店</strong>调整未锁定的部分。
        </p>
        {r.empresaNaCentral ? (
          <div className="rdt-central">
            <Building2 size={15} aria-hidden />
            <span>企业默认值和锁定设置在 <strong>总部 › 规则</strong> 中，因为该企业有不止一家门店。</span>
            {r.podeEmpresa && (
              <button type="button" className="btn rdt-mini" onClick={() => { sessionStorage.setItem('zf-central-aba', 'regras'); window.dispatchEvent(new Event('zapflow:abrir-central')); }}>
                在总部打开
              </button>
            )}
          </div>
        ) : r.podeEmpresa && (
          <div className="segmentado" role="tablist" aria-label="层级">
            <button type="button" role="tab" aria-selected={camada === 'unidade'} className={camada === 'unidade' ? 'active' : ''} onClick={() => setCamada('unidade')}><Store size={14} /> 本门店</button>
            <button type="button" role="tab" aria-selected={camada === 'empresa'} className={camada === 'empresa' ? 'active' : ''} onClick={() => setCamada('empresa')}><Building2 size={14} /> 企业默认值</button>
          </div>
        )}
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {grupos.map((g) => (
        <section key={g} className="cab-bloco">
          <h3>{g}</h3>
          <ul className="rdt-lista">
            {r.ajustes.filter((a) => a.grupo === g).map((a) => {
              const travadoAqui = camada === 'unidade' && a.travado;
              const atual = camada === 'empresa' ? a.empresa ?? a.padrao : a.valor;
              const mudar = (v: number | boolean) => (camada === 'empresa' ? naEmpresa(a, v, a.travado) : naUnidade(a, v));
              return (
                <li key={a.chave} className={travadoAqui ? 'travado' : ''}>
                  <div className="rdt-texto">
                    <strong>{a.nome}</strong>
                    <small>
                      {camada === 'unidade' ? `生效值：${mostra(a, a.valor)} · ${ORIGEM[a.origem]}` : `ZapFlow 默认值：${mostra(a, a.padrao)}${a.empresa !== null ? ` · 企业：${mostra(a, a.empresa)}` : ''}`}
                    </small>
                  </div>
                  <div className="rdt-controle">
                    {a.tipo === 'sim_nao' ? (
                      <label className="pp-check">
                        <input type="checkbox" disabled={travadoAqui} checked={Boolean(atual)} onChange={(e) => mudar(e.target.checked)} aria-label={a.nome} />
                        {atual ? '是' : '否'}
                      </label>
                    ) : (
                      <input
                        key={`${camada}-${String(atual)}`}
                        className="input rdt-num"
                        type="number"
                        disabled={travadoAqui}
                        min={a.min ?? undefined}
                        max={a.max ?? undefined}
                        defaultValue={Number(atual)}
                        aria-label={a.nome}
                        onBlur={(e) => Number(e.target.value) !== Number(atual) && mudar(Number(e.target.value))}
                      />
                    )}
                    {travadoAqui && <span className="rdt-trava" title="企业已锁定此项设置"><Lock size={13} /> 企业已锁定</span>}
                    {camada === 'unidade' && !a.travado && a.origem === 'unidade' && (
                      <button type="button" className="btn btn-quieto rdt-mini" onClick={() => naUnidade(a, null)} title="恢复遵循默认值"><RotateCcw size={13} /> 默认</button>
                    )}
                    {camada === 'empresa' && (
                      <button
                        type="button"
                        className={`btn rdt-mini${a.travado ? ' btn-acao' : ''}`}
                        onClick={() => naEmpresa(a, a.empresa ?? a.valor, !a.travado)}
                        title={a.travado ? '解锁：门店重新可以调整' : '锁定：所有门店统一生效'}
                      >
                        {a.travado ? <><Lock size={13} /> 已锁定</> : <><LockOpen size={13} /> 锁定</>}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
