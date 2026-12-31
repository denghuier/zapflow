// Central › Regras: o padrão de cada empresa. O que está travado vale igual em todas as unidades
// dela; o resto cada unidade ajusta. Aqui também aparece quais unidades mudaram o quê.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Lock, LockOpen, RotateCcw, Search, Store } from 'lucide-react';
import { chamar } from '../lib/processos';

type AjusteEmpresa = {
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
  unidades: { id: string; nome: string; valor: number | boolean; valendo: boolean }[];
};
type Empresa = { id: string; nome: string; cor: string; unidades: number };

const mostra = (a: { tipo: string; unidadeMedida: string | null }, v: number | boolean | null) =>
  v === null ? '—' : a.tipo === 'sim_nao' ? (v ? '是' : '否') : `${v}${a.unidadeMedida ? ` ${a.unidadeMedida}` : ''}`;

export function RegrasDaEmpresa({ onToast }: { onToast?: (m: string) => void }) {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [ajustes, setAjustes] = useState<AjusteEmpresa[] | null>(null);
  const [busca, setBusca] = useState('');
  const [so, setSo] = useState<'todas' | 'travadas' | 'mudadas'>('todas');
  const [area, setArea] = useState('');
  const [erro, setErro] = useState('');

  useEffect(() => {
    chamar<{ empresas: Empresa[] }>('/api/rede/regras').then(
      (r) => {
        setEmpresas(r.empresas);
        setEmpresa((e) => e || r.empresas[0]?.id || '');
      },
      (e) => setErro(e instanceof Error ? e.message : '加载失败。')
    );
  }, []);
  const carregar = useCallback(async () => {
    if (!empresa) return;
    try {
      setAjustes((await chamar<{ ajustes: AjusteEmpresa[] }>(`/api/rede/regras/${empresa}`)).ajustes);
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, [empresa]);
  useEffect(() => {
    setAjustes(null);
    void carregar();
  }, [carregar]);

  const salvar = async (a: AjusteEmpresa, valor: number | boolean | null, travado: boolean, ok: string) => {
    setErro('');
    try {
      setAjustes((await chamar<{ ajustes: AjusteEmpresa[] }>(`/api/rede/regras/${empresa}`, { method: 'PATCH', body: { [a.chave]: { valor, travado } } })).ajustes);
      onToast?.(ok);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '无法保存。');
    }
  };

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (ajustes || []).filter(
      (a) => (!q || `${a.nome} ${a.grupo}`.toLowerCase().includes(q)) && (so === 'todas' || (so === 'travadas' ? a.travado : a.unidades.length > 0))
    );
  }, [ajustes, busca, so]);
  const grupos = [...new Set(visiveis.map((a) => a.grupo))];
  // Uma área por vez (índice à esquerda); procurando ou filtrando, mostra o que achou em todas.
  const todasAreas = [...new Set((ajustes || []).map((a) => a.grupo))];
  const areaAtual = todasAreas.includes(area) ? area : todasAreas[0] || '';
  const filtrando = Boolean(busca.trim()) || so !== 'todas';
  const mostrados = filtrando ? grupos : grupos.filter((g) => g === areaAtual);
  const emp = empresas?.find((e) => e.id === empresa);
  const nTravadas = (ajustes || []).filter((a) => a.travado).length;
  const nMudadas = (ajustes || []).filter((a) => a.unidades.length).length;

  if (!empresas) return <p className="cab-vazio">{erro || '加载中…'}</p>;
  if (!empresas.length) return <p className="cab-vazio">你没有管理任何企业的规则权限。由企业所有者或管理者进行设置。</p>;

  return (
    <div className="rge">
      <div className="rge-topo">
        {empresas.length > 1 && (
          <div className="rge-empresas" role="tablist" aria-label="企业">
            {empresas.map((e) => (
              <button key={e.id} type="button" role="tab" aria-selected={e.id === empresa} className={e.id === empresa ? 'active' : ''} onClick={() => setEmpresa(e.id)}>
                <i style={{ background: e.cor }} aria-hidden /> {e.nome} <small>{e.unidades} 家门店</small>
              </button>
            ))}
          </div>
        )}
        <div className="rge-resumo">
          <div><strong className="num">{nTravadas}</strong><span>已锁定：所有门店统一生效</span></div>
          <div><strong className="num">{nMudadas}</strong><span>有门店做了不同调整</span></div>
          <div><strong className="num">{emp?.unidades ?? 0}</strong><span>{emp?.unidades === 1 ? '家门店（也可在门店内修改规则）' : '家门店遵循此默认值'}</span></div>
        </div>
        <div className="rge-filtros">
          <label className="rge-busca"><Search size={14} aria-hidden /><input className="input" placeholder="搜索规则…" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
          <div className="segmentado" role="tablist" aria-label="显示">
            {(['todas', 'travadas', 'mudadas'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={so === k} className={so === k ? 'active' : ''} onClick={() => setSo(k)}>
                {{ todas: '全部', travadas: '已锁定', mudadas: '门店已调整' }[k]}
              </button>
            ))}
          </div>
        </div>
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {!ajustes ? (
        <p className="cab-vazio">加载中…</p>
      ) : (
        <div className="rge-corpo">
          <nav className="rge-indice" aria-label="规则分类">
            {todasAreas.map((g) => {
              const da = ajustes.filter((a) => a.grupo === g);
              const trav = da.filter((a) => a.travado).length;
              const sel = !filtrando && g === areaAtual;
              return (
                <button
                  key={g}
                  type="button"
                  className={sel ? 'is-on' : ''}
                  aria-current={sel ? 'true' : undefined}
                  onClick={() => {
                    setArea(g);
                    setBusca('');
                    setSo('todas');
                  }}
                >
                  <span>{g}</span>
                  <small className="num">
                    {da.length}
                    {trav ? ` · ${trav} 项已锁定` : ''}
                  </small>
                </button>
              );
            })}
          </nav>
          <div className="rge-lista">
        {mostrados.map((g) => (
          <section key={g} className="rge-grupo">
            <h3>{g}</h3>
            <ul>
              {visiveis.filter((a) => a.grupo === g).map((a) => {
                const atual = a.empresa ?? a.padrao;
                return (
                  <li key={a.chave} className={a.travado ? 'travada' : ''}>
                    <div className="rge-texto">
                      <strong>{a.nome}</strong>
                      <small>
                        ZapFlow：{mostra(a, a.padrao)}
                        {a.empresa !== null && <> · 企业：<b>{mostra(a, a.empresa)}</b></>}
                      </small>
                      {a.unidades.length > 0 && (
                        <span className="rge-unidades">
                          <Store size={12} aria-hidden />
                          {a.unidades.map((u) => (
                            <em key={u.id} className={u.valendo ? '' : 'ignorada'} title={u.valendo ? '该门店已调整并生效' : '该门店曾调整，但企业的锁定优先'}>
                              {u.nome}：{mostra(a, u.valor)}
                            </em>
                          ))}
                        </span>
                      )}
                    </div>
                    <div className="rge-controle">
                      {a.tipo === 'sim_nao' ? (
                        <button type="button" className={`rge-chave${atual ? ' ligada' : ''}`} role="switch" aria-checked={Boolean(atual)} aria-label={a.nome} onClick={() => salvar(a, !atual, a.travado, '企业默认值已保存。')}>
                          <i aria-hidden /> {atual ? '是' : '否'}
                        </button>
                      ) : (
                        <input
                          key={`${empresa}-${String(atual)}`}
                          className="input rdt-num"
                          type="number"
                          min={a.min ?? undefined}
                          max={a.max ?? undefined}
                          defaultValue={Number(atual)}
                          aria-label={a.nome}
                          onBlur={(e) => Number(e.target.value) !== Number(atual) && salvar(a, Number(e.target.value), a.travado, '企业默认值已保存。')}
                        />
                      )}
                      <button
                        type="button"
                        className={`rge-trava${a.travado ? ' ativa' : ''}`}
                        aria-pressed={a.travado}
                        onClick={() => salvar(a, a.empresa ?? a.padrao, !a.travado, a.travado ? '已解锁：门店可自行调整。' : '已锁定：所有门店统一生效。')}
                        title={a.travado ? '解锁：门店重新可以调整' : '锁定：所有门店统一生效'}
                      >
                        {a.travado ? <><Lock size={13} /> 已锁定</> : <><LockOpen size={13} /> 锁定</>}
                      </button>
                      {a.empresa !== null && !a.travado && (
                        <button type="button" className="btn btn-quieto rdt-mini" onClick={() => salvar(a, null, false, '已恢复为 ZapFlow 默认值。')} title="移除企业默认值"><RotateCcw size={13} /></button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
          </div>
        </div>
      )}
      {ajustes && !visiveis.length && <p className="cab-vazio"><Building2 size={14} /> 此筛选条件下没有规则。</p>}
    </div>
  );
}
