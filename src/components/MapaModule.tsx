// Mapa vivo da unidade (onde estão os clientes, de qual campanha vieram) e
// visão de águia do dono (todas as empresas e unidades num mapa só).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Building2, ChevronDown, MapPin, MapPinOff, Megaphone, Pause, Play, RefreshCw, Search, X } from 'lucide-react';
import { MapaVivo, type PontoMapa, type UnidadeMapa } from './MapaVivo';
import { carregarRede } from '../lib/rede';

const brl = (v: number) => v.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 });
const num = (v: number) => v.toLocaleString('zh-CN');
const PRECISAO: Record<string, string> = { endereco: '精确地址', rua: '按街道', manual: '手动标注', cep: '按邮编', cidade: '城市中心', estado: '按州/省', ddd: '按区号' };
const COR_ABERTO = '#f59e0b';
const COR_FECHADO = '#16a34a';

type ClienteMapa = {
  id: string; nome: string; etapa: string; fechado: boolean; valor: number; receita: number;
  campanha: string | null; numeroId: string | null; atendente: string | null;
  lat: number; lng: number; uf: string; cidade: string | null; precisao: string; endereco?: string | null;
};
type Campanha = { nome: string; clientes: number; fechados: number; receita: number; gasto: number; estados: Record<string, number> };
type PorEstado = Record<string, { clientes: number; fechados: number; receita: number; pipeline: number }>;
type UnidadeInfo = { id: string; nome: string; cor: string; raioKm: number; empresa: string; ponto: { lat: number; lng: number } | null };
type DadosMapa = { unidade: UnidadeInfo | null; clientes: ClienteMapa[]; porEstado: PorEstado; campanhas: Campanha[]; semLocal: number; total: number };

async function pegar<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || '无法加载地图。');
  return j as T;
}

type Foco = { lat: number; lng: number; zoom: number; seq: number; pitch?: number; bearing?: number; duracao?: number };
type UnidadeRede = UnidadeInfo & { clientes: number; receita30: number; novos30: number; conversas30: number; pipeline: number; cidade?: string; uf?: string };
type DadosRede = {
  unidades: UnidadeRede[];
  pontos: { id: string; campanha?: string | null; precisao?: string; lat: number; lng: number; uf: string; cidade: string | null; unidadeId: string; fechado: boolean; valor: number }[];
};

/**
 * Mapa de Sua Operação. Mostra a unidade aberta; o dono pode trocar para a rede
 * inteira (todas as empresas e unidades num mapa só) e fazer um passeio de
 * câmera de unidade em unidade.
 */
export function MapaDaUnidade({
  onEntrar,
  onEntrarOutra,
  toda = false,
  soRede = false,
  saindo = false,
  onAbrirCliente,
}: { onEntrar?: () => void; onEntrarOutra?: (id: string) => void; toda?: boolean; soRede?: boolean; saindo?: boolean; onAbrirCliente?: (id: string) => void } = {}) {
  const [dados, setDados] = useState<DadosMapa | null>(null);
  const [dadosRede, setDadosRede] = useState<DadosRede | null>(null);
  const [escopo, setEscopo] = useState<'unidade' | 'rede'>(() => (toda && localStorage.getItem('zf-mapa-escopo') === 'rede' ? 'rede' : 'unidade'));
  const [erro, setErro] = useState('');
  const [campanha, setCampanha] = useState<string | null>(null);
  const [soUnidade, setSoUnidade] = useState<string | null>(null);
  const [so, setSo] = useState<'todos' | 'fechados' | 'abertos'>('todos');
  const [focar, setFocar] = useState<Foco | null>(null);
  const [aberto, setAberto] = useState<null | 'cidades' | 'campanhas' | 'unidades'>(null);
  const [enquadrar, setEnquadrar] = useState(0);
  const [passeio, setPasseio] = useState<number | null>(null);
  const rede = soRede || (escopo === 'rede' && toda);

  const carregar = useCallback(() => {
    pegar<DadosMapa>('/api/mapa').then(setDados, (e) => setErro((e as Error).message));
    if (soRede || (toda && localStorage.getItem('zf-mapa-escopo') === 'rede')) pegar<DadosRede>('/api/rede/aguia').then(setDadosRede, (e) => soRede && setErro((e as Error).message));
  }, [toda, soRede]);
  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, [carregar]);
  const trocarEscopo = (e: 'unidade' | 'rede') => {
    localStorage.setItem('zf-mapa-escopo', e);
    setEscopo(e);
    setCampanha(null);
    setSoUnidade(null);
    setPasseio(null);
    setAberto(null);
    if (e === 'rede' && !dadosRede) pegar<DadosRede>('/api/rede/aguia').then(setDadosRede, (x) => setErro((x as Error).message));
    setEnquadrar((n) => n + 1);
  };

  // Uma lista só de clientes, venha da unidade ou da rede inteira.
  const todos: (ClienteMapa & { unidadeId?: string })[] = useMemo(() => {
    if (!rede) return dados?.clientes || [];
    return (dadosRede?.pontos || []).map((p) => ({
      id: p.id,
      nome: p.fechado ? '客户' : '商机中', // nomes ficam dentro da unidade
      etapa: '',
      fechado: p.fechado,
      valor: p.valor,
      receita: p.fechado ? p.valor : 0,
      campanha: p.campanha || null,
      numeroId: null,
      atendente: null,
      lat: p.lat,
      lng: p.lng,
      uf: p.uf,
      cidade: p.cidade,
      precisao: p.precisao || 'cidade',
      unidadeId: p.unidadeId,
    }));
  }, [rede, dados, dadosRede]);
  const unidadesRede = dadosRede?.unidades || [];
  const nomeUnidade = useMemo(() => new Map(unidadesRede.map((u) => [u.id, u.nome])), [unidadesRede]);

  const visiveis = useMemo(
    () => todos.filter((c) => (!campanha || c.campanha === campanha) && (!soUnidade || c.unidadeId === soUnidade) && (so === 'todos' || (so === 'fechados') === c.fechado)),
    [todos, campanha, soUnidade, so]
  );
  const pontos: PontoMapa[] = useMemo(
    () =>
      visiveis.map((c) => ({
        id: c.id,
        lat: c.lat,
        lng: c.lng,
        status: c.fechado ? 'cliente' : 'negociando',
        valor: c.fechado ? c.receita || c.valor : c.valor,
        unidadeId: c.unidadeId || dados?.unidade?.id,
        local: [c.cidade, c.uf].filter(Boolean).join('/'),
        titulo: c.nome,
        linhas: [
          ...(c.endereco ? [c.endereco] : []),
          [c.cidade, c.uf].filter(Boolean).join(' · ') + `（${PRECISAO[c.precisao] || '约略位置'}）`,
          c.fechado ? `客户${c.receita ? ` · ${brl(c.receita)}` : ''}` : `商机中${c.valor ? ` · ${brl(c.valor)}` : ''}`,
          ...(c.campanha ? [`营销活动：${c.campanha}`] : []),
          ...(rede && c.unidadeId ? [`门店：${nomeUnidade.get(c.unidadeId) || '—'}`] : []),
          ...(c.atendente ? [`负责人：${c.atendente}`] : []),
        ],
      })),
    [visiveis, dados, rede, nomeUnidade]
  );
  const unidades: UnidadeMapa[] = useMemo(() => {
    if (rede) return unidadesRede.filter((u) => u.ponto).map((u) => ({ id: u.id, lat: u.ponto!.lat, lng: u.ponto!.lng, nome: u.nome, cor: u.cor, raioKm: u.raioKm, atual: u.id === dados?.unidade?.id }));
    const u = dados?.unidade;
    return u?.ponto ? [{ id: u.id, lat: u.ponto.lat, lng: u.ponto.lng, nome: u.nome, cor: u.cor, raioKm: u.raioKm, atual: true }] : [];
  }, [rede, unidadesRede, dados]);

  // Números de cada unidade contados do que está no mapa.
  const porUnidade = useMemo(() => {
    const m = new Map<string, { fechado: number; clientes: number; negociando: number; aberto: number }>();
    for (const p of dadosRede?.pontos || []) {
      const x = m.get(p.unidadeId) || { fechado: 0, clientes: 0, negociando: 0, aberto: 0 };
      if (p.fechado) { x.fechado += p.valor; x.clientes += 1; } else { x.negociando += 1; x.aberto += p.valor; }
      m.set(p.unidadeId, x);
    }
    return m;
  }, [dadosRede]);

  // Passeio: a câmera visita cada unidade, com os números dela na tela.
  const roteiro = useMemo(() => [...unidadesRede].filter((u) => u.ponto).sort((a, b) => (porUnidade.get(b.id)?.fechado || 0) - (porUnidade.get(a.id)?.fechado || 0)), [unidadesRede, porUnidade]);
  useEffect(() => {
    if (passeio === null || !roteiro.length) return;
    const u = roteiro[passeio % roteiro.length];
    setFocar({ lat: u.ponto!.lat, lng: u.ponto!.lng, zoom: 10.2, pitch: 58, bearing: -20 + ((passeio * 47) % 80), duracao: 3200, seq: Date.now() });
    const t = setTimeout(() => setPasseio((p) => (p === null ? null : p + 1)), 6500);
    return () => clearTimeout(t);
  }, [passeio, roteiro]);
  useEffect(() => {
    if (passeio === null) return;
    const parar = (e: KeyboardEvent) => e.key === 'Escape' && setPasseio(null);
    window.addEventListener('keydown', parar);
    return () => window.removeEventListener('keydown', parar);
  }, [passeio]);

  if (erro) return <div className="rede-vazio">{erro}</div>;
  if (!dados || (soRede && !dadosRede)) return <div className="ms ms-carregando">加载地图中…</div>;

  const nClientes = todos.filter((c) => c.fechado).length;
  const contagem = { todos: todos.length, abertos: todos.length - nClientes, fechados: nClientes };
  const u = dados.unidade;
  const escolher = (nome: string | null) => {
    setCampanha(nome);
    setAberto(null);
    setEnquadrar((n) => n + 1);
  };
  const entrarEm = (id: string) => {
    setPasseio(null);
    if (id === u?.id) onEntrar?.();
    else onEntrarOutra?.(id);
  };
  const daVez = passeio !== null && roteiro.length ? roteiro[passeio % roteiro.length] : null;
  const unidadeFiltrada = soUnidade ? unidadesRede.find((x) => x.id === soUnidade) : null;

  return (
    <div className="ms">
      <MapaVivo
        preencher
        pontos={pontos}
        unidades={unidades}
        focar={focar}
        enquadrarSeq={enquadrar}
        onEntrarUnidade={onEntrar || onEntrarOutra ? entrarEm : undefined}
        saindoDe={saindo && u?.ponto ? u.ponto : null}
        // A ficha só existe dentro da unidade: na visão da rede os nomes nem vêm para cá.
        onAbrirPonto={onAbrirCliente && !rede ? (p) => onAbrirCliente(p.id) : undefined}
      >
        <div className="ms-barra" role="toolbar" aria-label="地图筛选">
          {toda && !soRede && (
            <div className="ms-seg" role="radiogroup" aria-label="地图显示内容">
              <button type="button" role="radio" aria-checked={!rede} className={!rede ? 'is-on' : ''} onClick={() => trocarEscopo('unidade')}>
                此门店
              </button>
              <button type="button" role="radio" aria-checked={rede} className={rede ? 'is-on' : ''} onClick={() => trocarEscopo('rede')}>
                整个连锁网络
              </button>
            </div>
          )}
          <div className="ms-seg" role="radiogroup" aria-label="显示对象">
            {(['todos', 'abertos', 'fechados'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={so === k} className={so === k ? 'is-on' : ''} onClick={() => setSo(k)}>
                {k !== 'todos' && <i style={{ background: k === 'abertos' ? COR_ABERTO : COR_FECHADO }} />}
                {k === 'todos' ? '全部' : k === 'abertos' ? '商机中' : '客户'}
                <b className="num">{num(contagem[k])}</b>
              </button>
            ))}
          </div>
          {rede && (
            <div className="ms-gaveta">
              <button type="button" className={`ms-botao ${aberto === 'unidades' || soUnidade ? 'is-on' : ''}`} aria-expanded={aberto === 'unidades'} onClick={() => setAberto(aberto === 'unidades' ? null : 'unidades')}>
                <Building2 size={14} aria-hidden /> {unidadeFiltrada ? <span className="ms-botao-valor">{unidadeFiltrada.nome}</span> : `门店 · ${unidadesRede.length}`} <ChevronDown size={13} aria-hidden />
              </button>
              {aberto === 'unidades' && (
                <PainelUnidades
                  unidades={unidadesRede}
                  numeros={porUnidade}
                  atual={soUnidade}
                  aberta={u?.id || null}
                  onVer={(x) => {
                    setSoUnidade(x?.id || null);
                    setAberto(null);
                    if (x?.ponto) setFocar({ lat: x.ponto.lat, lng: x.ponto.lng, zoom: 9.5, seq: Date.now() });
                    else setEnquadrar((n) => n + 1);
                  }}
                  onEntrar={(id) => entrarEm(id)}
                  onFechar={() => setAberto(null)}
                />
              )}
            </div>
          )}
          <div className="ms-gaveta">
            <button type="button" className={`ms-botao ${aberto === 'cidades' ? 'is-on' : ''}`} aria-expanded={aberto === 'cidades'} onClick={() => setAberto(aberto === 'cidades' ? null : 'cidades')}>
              <MapPin size={14} aria-hidden /> 城市 <ChevronDown size={13} aria-hidden />
            </button>
            {aberto === 'cidades' && <PainelCidades clientes={visiveis} onIr={(c) => setFocar({ lat: c.lat, lng: c.lng, zoom: 10.5, seq: Date.now() })} onFechar={() => setAberto(null)} />}
          </div>
          <div className="ms-gaveta">
            <button type="button" className={`ms-botao ${aberto === 'campanhas' || campanha ? 'is-on' : ''}`} aria-expanded={aberto === 'campanhas'} onClick={() => setAberto(aberto === 'campanhas' ? null : 'campanhas')}>
              <Megaphone size={14} aria-hidden /> {campanha ? <span className="ms-botao-valor">{campanha}</span> : '营销活动'} <ChevronDown size={13} aria-hidden />
            </button>
            {aberto === 'campanhas' && <PainelCampanhas clientes={soUnidade ? todos.filter((c) => c.unidadeId === soUnidade) : todos} atual={campanha} onEscolher={escolher} onFechar={() => setAberto(null)} />}
          </div>
          {(campanha || soUnidade) && (
            <button
              type="button"
              className="ms-limpar"
              onClick={() => {
                setSoUnidade(null);
                escolher(null);
              }}
              aria-label="清除筛选"
            >
              <X size={13} /> 清除
            </button>
          )}
          <span className="ms-barra-fim">
            {rede && roteiro.length > 1 && (
              <button type="button" className={`ms-botao ${passeio !== null ? 'is-on' : ''}`} onClick={() => setPasseio(passeio === null ? 0 : null)} title="镜头依次访问每个门店">
                {passeio === null ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />} {passeio === null ? '巡览' : '停止'}
              </button>
            )}
            <button type="button" className="ms-botao ms-so-icone" onClick={carregar} aria-label="刷新地图" title="每 30 秒自动刷新">
              <RefreshCw size={14} />
            </button>
          </span>
        </div>

        {daVez && (
          <div className="ms-passeio" key={daVez.id} role="status" aria-live="polite">
            <span className="ms-passeio-n num">
              {(passeio! % roteiro.length) + 1}/{roteiro.length}
            </span>
            <div className="ms-passeio-nome">
              <i style={{ background: daVez.cor }} aria-hidden />
              <strong>{daVez.nome}</strong>
              <small>{[daVez.empresa, [daVez.cidade, daVez.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')}</small>
            </div>
            <dl>
              <div>
                <dt>已成交</dt>
                <dd className="num">{brl(porUnidade.get(daVez.id)?.fechado || 0)}</dd>
              </div>
              <div>
                <dt>客户</dt>
                <dd className="num">{num(porUnidade.get(daVez.id)?.clientes || 0)}</dd>
              </div>
              <div>
                <dt>商机中</dt>
                <dd className="num">{num(porUnidade.get(daVez.id)?.negociando || 0)}</dd>
              </div>
              <div>
                <dt>在谈</dt>
                <dd className="num">{brl(porUnidade.get(daVez.id)?.aberto || 0)}</dd>
              </div>
            </dl>
            <button type="button" className="ms-passeio-entrar" onClick={() => entrarEm(daVez.id)}>
              进入 <ArrowRight size={14} />
            </button>
          </div>
        )}

        {!rede && dados.semLocal > 0 && (
          <p className="ms-nota">
            <MapPinOff size={12} aria-hidden /> {plural(dados.semLocal, '位联系人无位置信息', '位联系人无位置信息')}
          </p>
        )}

        {!rede && u && !u.ponto && <ColocarNoMapa unidade={u} onPronto={carregar} />}
      </MapaVivo>
    </div>
  );
}

function PainelUnidades({
  unidades,
  numeros,
  atual,
  aberta,
  onVer,
  onEntrar,
  onFechar,
}: {
  unidades: UnidadeRede[];
  numeros: Map<string, { fechado: number; clientes: number; negociando: number }>;
  atual: string | null;
  aberta: string | null;
  onVer: (u: UnidadeRede | null) => void;
  onEntrar: (id: string) => void;
  onFechar: () => void;
}) {
  const ref = useFecharFora(onFechar);
  const [q, setQ] = useState('');
  const f = (id: string) => numeros.get(id)?.fechado || 0;
  const lista = [...unidades].sort((a, b) => f(b.id) - f(a.id)).filter((u) => !q || semAcento(`${u.nome} ${u.empresa} ${u.cidade || ''}`).includes(semAcento(q)));
  const max = Math.max(1, ...unidades.map((u) => f(u.id)));
  return (
    <div className="ms-pop is-largo" ref={ref} role="dialog" aria-label="门店">
      <Busca valor={q} aoMudar={setQ} placeholder={`在 ${unidades.length} 个门店中搜索`} />
      <ul className="ms-lista">
        {atual && (
          <li>
            <button type="button" className="ms-lista-todas" onClick={() => onVer(null)}>
              <span className="ms-lista-nome">全部门店</span>
            </button>
          </li>
        )}
        {lista.map((u) => (
          <li key={u.id} className="ms-unidade">
            <button type="button" className={atual === u.id ? 'is-on' : ''} onClick={() => onVer(u)}>
              <span className="ms-lista-nome">
                <i className="ms-cor" style={{ background: u.cor }} aria-hidden /> {u.nome}
              </span>
              <span className="ms-lista-n num">{brl(f(u.id))}</span>
              <span className="ms-lista-sub">
                {[u.empresa, [u.cidade, u.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')} · {num(numeros.get(u.id)?.clientes || 0)} 个客户
                {u.id === aberta ? ' · 当前已打开' : ''}
              </span>
              <span className="ms-lista-barra" aria-hidden>
                <span style={{ width: `${(f(u.id) / max) * 100}%`, background: u.cor }} />
              </span>
            </button>
            <button type="button" className="ms-unidade-entrar" onClick={() => onEntrar(u.id)} aria-label={`进入 ${u.nome}`} title="进入此门店的运营">
              <ArrowRight size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Grupo = { nome: string; n: number; fechados: number; valor: number; lat: number; lng: number; ufs: Set<string>; cidades: Map<string, number> };

function agrupar(clientes: ClienteMapa[], chave: (c: ClienteMapa) => string | null) {
  const m = new Map<string, Grupo>();
  for (const c of clientes) {
    const k = chave(c);
    if (!k) continue;
    let g = m.get(k);
    if (!g) m.set(k, (g = { nome: k, n: 0, fechados: 0, valor: 0, lat: c.lat, lng: c.lng, ufs: new Set(), cidades: new Map() }));
    g.n += 1;
    g.fechados += c.fechado ? 1 : 0;
    g.valor += c.fechado ? c.receita || c.valor : c.valor;
    if (c.uf) g.ufs.add(c.uf);
    const cid = c.cidade ? `${c.cidade}/${c.uf}` : c.uf;
    if (cid) g.cidades.set(cid, (g.cidades.get(cid) || 0) + 1);
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const LIMITE = 60;

/** Fecha com Esc e com clique fora. */
function useFecharFora(onFechar: () => void) {
  const ref = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (ref.current && !ref.current.parentElement?.contains(alvo)) onFechar();
    };
    document.addEventListener('keydown', tecla);
    document.addEventListener('pointerdown', fora);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('pointerdown', fora);
    };
  }, [onFechar]);
  return ref;
}

function Busca({ valor, aoMudar, placeholder }: { valor: string; aoMudar: (v: string) => void; placeholder: string }) {
  return (
    <label className="ms-busca">
      <Search size={14} aria-hidden />
      <input autoFocus value={valor} placeholder={placeholder} onChange={(e) => aoMudar(e.target.value)} />
    </label>
  );
}

function PainelCidades({ clientes, onIr, onFechar }: { clientes: ClienteMapa[]; onIr: (g: Grupo) => void; onFechar: () => void }) {
  const ref = useFecharFora(onFechar);
  const [q, setQ] = useState('');
  const grupos = useMemo(() => agrupar(clientes, (c) => (c.cidade ? `${c.cidade}/${c.uf}` : c.uf ? `${c.uf} · 无城市` : null)), [clientes]);
  const achados = q ? grupos.filter((g) => semAcento(g.nome).includes(semAcento(q))) : grupos;
  const max = Math.max(1, ...grupos.map((g) => g.n));
  return (
    <div className="ms-pop" ref={ref} role="dialog" aria-label="城市">
      <Busca valor={q} aoMudar={setQ} placeholder={`在 ${num(grupos.length)} 个城市中搜索`} />
      <ul className="ms-lista">
        {achados.slice(0, LIMITE).map((g) => (
          <li key={g.nome}>
            <button type="button" onClick={() => onIr(g)}>
              <span className="ms-lista-nome">{g.nome}</span>
              <span className="ms-lista-n num">{num(g.n)}</span>
              <span className="ms-lista-barra" aria-hidden>
                <span style={{ width: `${(g.n / max) * 100}%` }}>
                  <span style={{ width: `${(g.fechados / g.n) * 100}%` }} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {achados.length === 0 && <p className="ms-pop-vazio">未找到该名称的城市。</p>}
      {achados.length > LIMITE && <p className="ms-pop-mais">还有 {num(achados.length - LIMITE)} 个。请缩小搜索范围。</p>}
    </div>
  );
}

function PainelCampanhas({ clientes, atual, onEscolher, onFechar }: { clientes: ClienteMapa[]; atual: string | null; onEscolher: (n: string | null) => void; onFechar: () => void }) {
  const ref = useFecharFora(onFechar);
  const [q, setQ] = useState('');
  const [uf, setUf] = useState('');
  const [ordem, setOrdem] = useState<'clientes' | 'conversao' | 'valor'>('clientes');
  const grupos = useMemo(() => agrupar(clientes, (c) => c.campanha), [clientes]);
  const ufs = useMemo(() => [...new Set(grupos.flatMap((g) => [...g.ufs]))].sort(), [grupos]);
  const achados = useMemo(() => {
    const t = semAcento(q);
    const lista = grupos.filter((g) => (!t || semAcento(g.nome).includes(t) || [...g.cidades.keys()].some((c) => semAcento(c).includes(t))) && (!uf || g.ufs.has(uf)));
    if (ordem === 'conversao') return [...lista].sort((a, b) => b.fechados / b.n - a.fechados / a.n || b.n - a.n);
    if (ordem === 'valor') return [...lista].sort((a, b) => b.valor - a.valor);
    return lista;
  }, [grupos, q, uf, ordem]);
  const alcance = (g: Grupo) => {
    if (g.cidades.size === 1) return [...g.cidades.keys()][0];
    if (g.ufs.size === 1) return `${g.cidades.size} cidades · ${[...g.ufs][0]}`;
    return `${g.ufs.size} estados · ${g.cidades.size} cidades`;
  };
  if (!grupos.length)
    return (
      <div className="ms-pop" ref={ref} role="dialog" aria-label="营销活动">
        <p className="ms-pop-vazio">尚无客户来自已标记的营销活动。当联系人带有 UTM 或营销活动标签时，会显示在此处。</p>
      </div>
    );
  return (
    <div className="ms-pop is-largo" ref={ref} role="dialog" aria-label="营销活动">
      <Busca valor={q} aoMudar={setQ} placeholder={`在 ${num(grupos.length)} 个营销活动中搜索，或按城市搜索`} />
      <div className="ms-pop-filtros">
        <select value={uf} onChange={(e) => setUf(e.target.value)} aria-label="州/省">
          <option value="">全国</option>
          {ufs.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
        <select value={ordem} onChange={(e) => setOrdem(e.target.value as typeof ordem)} aria-label="排序">
          <option value="clientes">客户最多</option>
          <option value="conversao">转化最高</option>
          <option value="valor">金额最高</option>
        </select>
      </div>
      <ul className="ms-lista">
        {atual && (
          <li>
            <button type="button" className="ms-lista-todas" onClick={() => onEscolher(null)}>
              <span className="ms-lista-nome">全部营销活动</span>
            </button>
          </li>
        )}
        {achados.slice(0, LIMITE).map((g) => (
          <li key={g.nome}>
            <button type="button" className={atual === g.nome ? 'is-on' : ''} aria-pressed={atual === g.nome} onClick={() => onEscolher(g.nome)}>
              <span className="ms-lista-nome">{g.nome}</span>
              <span className="ms-lista-n num">{num(g.n)}</span>
              <span className="ms-lista-sub">
                {alcance(g)} · {Math.round((g.fechados / g.n) * 100)}% 成交
              </span>
            </button>
          </li>
        ))}
      </ul>
      {achados.length === 0 && <p className="ms-pop-vazio">没有符合该筛选的营销活动。</p>}
      {achados.length > LIMITE && <p className="ms-pop-mais">还有 {num(achados.length - LIMITE)} 个。请缩小搜索范围。</p>}
    </div>
  );
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('zh-CN')} ${n === 1 ? um : varios}`;

/** A unidade ainda não tem endereço: sem ele não existe empresa no mapa para entrar. */
function ColocarNoMapa({ unidade, onPronto }: { unidade: UnidadeInfo; onPronto: () => void }) {
  const [cep, setCep] = useState('');
  const [achado, setAchado] = useState<null | { cep: string; endereco: string; cidade: string; uf: string; lat: number | null; lng: number | null }>(null);
  const [estado, setEstado] = useState<'livre' | 'buscando' | 'salvando'>('livre');
  const [erro, setErro] = useState('');
  const digitos = cep.replace(/\D/g, '').slice(0, 8);
  const mascara = digitos.length > 5 ? `${digitos.slice(0, 5)}-${digitos.slice(5)}` : digitos;

  const buscar = async (d: string) => {
    setEstado('buscando');
    setErro('');
    try {
      setAchado(await pegar(`/api/mapa/cep/${d}`));
    } catch (e) {
      setAchado(null);
      setErro((e as Error).message);
    } finally {
      setEstado('livre');
    }
  };
  const salvar = async () => {
    if (!achado) return;
    setEstado('salvando');
    setErro('');
    try {
      const r = await fetch(`/api/rede/unidades/${unidade.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cep: achado.cep, endereco: achado.endereco, cidade: achado.cidade, uf: achado.uf, lat: achado.lat, lng: achado.lng, raioKm: unidade.raioKm || 15 }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || '无法保存地址。');
      await carregarRede().catch(() => {});
      onPronto();
    } catch (e) {
      setErro((e as Error).message);
      setEstado('livre');
    }
  };

  return (
    <form
      className="ms-colocar"
      onSubmit={(e) => {
        e.preventDefault();
        if (achado) salvar();
        else if (digitos.length === 8) buscar(digitos);
      }}
    >
      <span className="ms-colocar-pino" aria-hidden>
        <MapPin size={22} />
      </span>
      <h3>{unidade.empresa || unidade.nome} 在哪里？</h3>
      <p>填写邮编后，您的企业就会显示在地图上，并展示周边客户。之后点击地图上的企业即可进入运营。</p>
      <div className="ms-colocar-linha">
        <input
          inputMode="numeric"
          autoComplete="postal-code"
          aria-label="企业邮编"
          placeholder="00000-000"
          value={mascara}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, '').slice(0, 8);
            setCep(d);
            setAchado(null);
            if (d.length === 8) buscar(d);
          }}
        />
        <button type="submit" disabled={estado !== 'livre' || (!achado && digitos.length !== 8)}>
          {estado === 'buscando' ? '搜索中…' : estado === 'salvando' ? '放置中…' : achado ? '放到地图上' : '搜索'}
        </button>
      </div>
      {achado && (
        <p className="ms-colocar-achado">
          <MapPin size={13} aria-hidden /> {[achado.endereco, [achado.cidade, achado.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ')}
        </p>
      )}
      {erro && <p className="ms-colocar-erro" role="alert">{erro}</p>}
    </form>
  );
}
