// Operação da equipe (V2): o calendário da equipe (reunião, treinamento, folga, plantão) e o
// mural de avisos com "li e estou ciente". Vale para a unidade, a empresa ou a rede.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Archive, Building2, CalendarDays, MapPin, CalendarRange, Check, Clock3, Coffee, GraduationCap, Rows3, Users, ChevronLeft, ChevronRight, Megaphone, Pin, Plus, X } from 'lucide-react';
import { chamar } from '../lib/processos';
import { Avatar, Avatares, Kpi, KpiGrade } from './ui/Kit';

type Escopo = { escopo: 'unidade' | 'empresa' | 'rede'; alvoId: string; nome: string; gerencia: boolean };
type Contexto = { tipos: Record<string, { nome: string; cor: string }>; escopos: Escopo[]; pessoas: { id: string; nome: string }[] };
type Evento = {
  id: string;
  tipo: string;
  tipoNome: string;
  cor: string;
  escopo: string;
  onde: string;
  titulo: string;
  descricao: string;
  local: string;
  inicio: string;
  fim: string;
  diaInteiro: boolean;
  criadoPor: string;
  meu: boolean;
  cancelado: { em: string; motivo: string } | null;
  minhaResposta: string | null;
  pessoas: { id: string; nome: string; resposta: string }[];
  podeCancelar: boolean;
};
type Conflito = { userId: string; nome: string; titulo: string; tipo: string; inicio: string; fim: string };
type Post = {
  id: string;
  onde: string;
  titulo: string;
  texto: string;
  fixado: boolean;
  pedeCiencia: boolean;
  autor: string;
  criadoEm: string;
  expiraEm: string | null;
  lido: boolean;
  ciente: boolean;
  podeGerir: boolean;
  leitura?: { total: number; feitos: number; faltam: string[] };
};

const msg = (e: unknown, p = '操作失败。') => (e instanceof Error ? e.message : p);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const segunda = (d: Date) => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const hora = (s: string) => new Date(s).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
const DIAS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const RESP: Record<string, string> = { vou: '会参加', nao_vou: '不参加', talvez: '可能', pendente: '未回复' };
const nomeUnidade = (n: string) => (/^unidade\b/i.test(n) ? n : `门店 ${n}`);
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');

export function EquipeOperacao({ onToast }: { onToast?: (m: string) => void }) {
  const [aba, setAba] = useState<'calendario' | 'mural'>(() => (sessionStorage.getItem('zf-equipe-aba') === 'mural' ? 'mural' : 'calendario'));
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    chamar<Contexto>('/api/equipe/contexto').then(setCtx, (e) => setErro(msg(e, '加载失败。')));
  }, []);
  const trocar = (a: 'calendario' | 'mural') => {
    sessionStorage.setItem('zf-equipe-aba', a);
    setAba(a);
  };
  if (!ctx) return <p className="cab-vazio">{erro || '加载中…'}</p>;
  return (
    <div className="eqo">
      <div className="segmentado eqo-abas" role="tablist" aria-label="团队">
        <button type="button" role="tab" aria-selected={aba === 'calendario'} className={aba === 'calendario' ? 'active' : ''} onClick={() => trocar('calendario')}><CalendarDays size={14} /> 团队日历</button>
        <button type="button" role="tab" aria-selected={aba === 'mural'} className={aba === 'mural' ? 'active' : ''} onClick={() => trocar('mural')}><Megaphone size={14} /> 公告栏</button>
      </div>
      {aba === 'calendario' ? <Calendario ctx={ctx} onToast={onToast} /> : <Mural ctx={ctx} onToast={onToast} />}
    </div>
  );
}

// ─── Calendário ─────────────────────────────────────────────────────────────

function Calendario({ ctx, onToast }: { ctx: Contexto; onToast?: (m: string) => void }) {
  const [inicio, setInicio] = useState(() => segunda(new Date()));
  const [so, setSo] = useState<'tudo' | 'meus'>('tudo');
  const [visao, setVisaoCru] = useState<'semana' | 'escala'>(() => (sessionStorage.getItem('zf-eqc-visao') as 'semana' | 'escala') || 'semana');
  const setVisao = (v: 'semana' | 'escala') => (sessionStorage.setItem('zf-eqc-visao', v), setVisaoCru(v));
  const [dados, setDados] = useState<{ eventos: Evento[]; feriados: string[] } | null>(null);
  const [erro, setErro] = useState('');
  const [novo, setNovo] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Evento | null>(null);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(inicio.getTime() + i * 86400000)), [inicio]);
  const hoje = iso(new Date());

  const carregar = useCallback(async () => {
    const de = new Date(`${iso(dias[0])}T00:00:00`).toISOString();
    const ate = new Date(`${iso(dias[6])}T23:59:59`).toISOString();
    try {
      setDados(await chamar(`/api/equipe/agenda?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}&so=${so}`));
      setErro('');
    } catch (e) {
      setErro(msg(e));
    }
  }, [dias, so]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const doDia = (d: Date) => {
    const a = new Date(`${iso(d)}T00:00:00`).getTime();
    const b = a + 86400000;
    return (dados?.eventos || []).filter((e) => Date.parse(e.inicio) < b && Date.parse(e.fim) > a).sort((x, y) => Number(y.diaInteiro) - Number(x.diaInteiro) || x.inicio.localeCompare(y.inicio));
  };
  const pendentes = (dados?.eventos || []).filter((e) => e.minhaResposta === 'pendente' && !e.cancelado);
  const ativos = (dados?.eventos || []).filter((e) => !e.cancelado);
  const minutosReuniao = ativos.filter((e) => !e.diaInteiro && (e.tipo === 'reuniao' || e.tipo === 'treinamento')).reduce((a, e) => a + (Date.parse(e.fim) - Date.parse(e.inicio)) / 60000 * Math.max(1, e.pessoas.length), 0);
  const folgas = ativos.filter((e) => e.tipo === 'folga').reduce((a, e) => a + e.pessoas.length, 0);
  const treinos = ativos.filter((e) => e.tipo === 'treinamento').length;
  const titulo = `${dias[0].toLocaleDateString('zh-CN', { day: 'numeric', month: 'short' })} – ${dias[6].toLocaleDateString('zh-CN', { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div className="eqc">
      <div className="eqc-topo">
        <div className="eqc-nav">
          <button type="button" className="btn btn-quieto" aria-label="上一周" onClick={() => setInicio(new Date(inicio.getTime() - 7 * 86400000))}><ChevronLeft size={16} /></button>
          <button type="button" className="btn btn-quieto" onClick={() => setInicio(segunda(new Date()))}>今天</button>
          <button type="button" className="btn btn-quieto" aria-label="下一周" onClick={() => setInicio(new Date(inicio.getTime() + 7 * 86400000))}><ChevronRight size={16} /></button>
          <h3>{titulo}</h3>
        </div>
        <div className="eqc-acoes">
          <div className="segmentado" role="tablist" aria-label="视图">
            <button type="button" role="tab" aria-selected={visao === 'semana'} className={visao === 'semana' ? 'active' : ''} onClick={() => setVisao('semana')}><CalendarRange size={14} /> 周</button>
            <button type="button" role="tab" aria-selected={visao === 'escala'} className={visao === 'escala' ? 'active' : ''} onClick={() => setVisao('escala')}><Rows3 size={14} /> 排班</button>
          </div>
          <div className="segmentado" role="tablist" aria-label="显示">
            <button type="button" role="tab" aria-selected={so === 'tudo'} className={so === 'tudo' ? 'active' : ''} onClick={() => setSo('tudo')}>全团队</button>
            <button type="button" role="tab" aria-selected={so === 'meus'} className={so === 'meus' ? 'active' : ''} onClick={() => setSo('meus')}>仅我的</button>
          </div>
          <button type="button" className="btn btn-acao" onClick={() => setNovo(iso(new Date()))}><Plus size={14} /> 添加</button>
        </div>
      </div>
      <KpiGrade>
        <Kpi icon={CalendarDays} rotulo="本周预约" valor={ativos.length} sub={`${ativos.filter((e) => e.tipo === 'reuniao').length} 个会议`} />
        <Kpi icon={Clock3} rotulo="会议时长（按人累计）" valor={`${Math.round(minutosReuniao / 60)}h`} />
        <Kpi icon={GraduationCap} rotulo="培训" valor={treinos} />
        <Kpi icon={Coffee} rotulo="调休与假期" valor={folgas} sub="本周人日数" />
        <Kpi icon={AlertTriangle} tom={pendentes.length ? 'alerta' : 'neutro'} rotulo="等待你回复" valor={pendentes.length} />
      </KpiGrade>
      <div className="eqc-legenda">
        {Object.entries(ctx.tipos).map(([id, t]) => (
          <span key={id}><i style={{ background: t.cor }} aria-hidden /> {t.nome}</span>
        ))}
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {pendentes.length > 0 && (
        <div className="eqc-pendentes" role="status">
          <AlertTriangle size={15} /> 你被邀请参加 {pendentes.length} 个活动，尚未回复。
          {pendentes.slice(0, 3).map((e) => <button key={e.id} type="button" className="pp-link" onClick={() => setAberto(e)}>{e.titulo}</button>)}
        </div>
      )}
      {visao === 'escala' ? (
        <Escala dias={dias} hoje={hoje} pessoas={ctx.pessoas} eventos={ativos} feriados={dados?.feriados || []} abrir={setAberto} />
      ) : (
      <div className="eqc-semana">
        {dias.map((d, i) => {
          const s = iso(d);
          const feriado = dados?.feriados.includes(s);
          return (
            <div key={s} className={`eqc-dia${s === hoje ? ' hoje' : ''}${i >= 5 ? ' fds' : ''}`}>
              <button type="button" className="eqc-dia-topo" onClick={() => setNovo(s)} title="在这一天添加">
                <span>{DIAS[i]}</span>
                <strong className="num">{d.getDate()}</strong>
                {feriado && <em>节假日</em>}
              </button>
              <div className="eqc-eventos">
                {doDia(d).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className={`eqc-ev${e.cancelado ? ' cancelado' : ''}${e.minhaResposta === 'pendente' ? ' pendente' : ''}${e.minhaResposta === 'nao_vou' ? ' recusado' : ''}`}
                    style={{ ['--ev' as string]: e.cor }}
                    onClick={() => setAberto(e)}
                  >
                    <small>{e.diaInteiro ? e.tipoNome : `${hora(e.inicio)}–${hora(e.fim)}`}</small>
                    <strong>{e.titulo}</strong>
                    {e.local && <small className="eqc-ev-local">{e.local}</small>}
                    {e.pessoas.length > 0 && <Avatares nomes={e.pessoas.map((p) => p.nome)} max={3} tamanho={22} />}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      )}
      {novo && (
        <NovoEvento
          ctx={ctx}
          dia={novo}
          onFechar={() => setNovo(null)}
          onCriado={(conflitos) => {
            setNovo(null);
            onToast?.(conflitos.length ? `已添加。注意：有 ${conflitos.length} 个时间冲突。` : '已添加。被邀请人已收到通知。');
            void carregar();
          }}
        />
      )}
      {aberto && (
        <DetalheEvento
          e={aberto}
          onFechar={() => setAberto(null)}
          onMudou={(ev) => {
            setAberto(ev);
            void carregar();
          }}
        />
      )}
    </div>
  );
}

function Escala({ dias, hoje, pessoas, eventos, feriados, abrir }: { dias: Date[]; hoje: string; pessoas: { id: string; nome: string }[]; eventos: Evento[]; feriados: string[]; abrir: (e: Evento) => void }) {
  const doDia = (pid: string, d: Date) => {
    const a = new Date(`${iso(d)}T00:00:00`).getTime();
    const b = a + 86400000;
    return eventos.filter((e) => e.pessoas.some((p) => p.id === pid) && Date.parse(e.inicio) < b && Date.parse(e.fim) > a).sort((x, y) => x.inicio.localeCompare(y.inicio));
  };
  const minutos = (pid: string) => eventos.filter((e) => !e.diaInteiro && e.pessoas.some((p) => p.id === pid)).reduce((t, e) => t + (Date.parse(e.fim) - Date.parse(e.inicio)) / 60000, 0);
  if (!pessoas.length) return <p className="cab-vazio">团队中还没有成员。</p>;
  return (
    <div className="eqc-escala" role="table" aria-label="团队排班">
      <div className="eqc-esc-linha is-cab" role="row">
        <span role="columnheader"><Users size={14} /> 人员</span>
        {dias.map((d, i) => (
          <span key={i} role="columnheader" className={`${iso(d) === hoje ? 'hoje' : ''}${feriados.includes(iso(d)) ? ' feriado' : ''}`}>
            <small>{DIAS[i]}</small>
            <b className="num">{d.getDate()}</b>
          </span>
        ))}
      </div>
      {pessoas.map((p) => (
        <div key={p.id} className="eqc-esc-linha" role="row">
          <span role="rowheader" className="eqc-esc-pessoa">
            <Avatar nome={p.nome} tamanho={32} />
            <span>
              <strong>{p.nome}</strong>
              <small>{Math.round(minutos(p.id) / 60 * 10) / 10}h 在预约中</small>
            </span>
          </span>
          {dias.map((d, i) => {
            const evs = doDia(p.id, d);
            const folga = evs.find((e) => e.tipo === 'folga');
            return (
              <span key={i} role="cell" className={`eqc-esc-cel${iso(d) === hoje ? ' hoje' : ''}${i >= 5 ? ' fds' : ''}`}>
                {folga ? (
                  <button type="button" className="eqc-esc-folga" onClick={() => abrir(folga)}>{folga.titulo || '调休'}</button>
                ) : evs.length ? (
                  evs.slice(0, 3).map((e) => (
                    <button key={e.id} type="button" className="eqc-esc-ev" style={{ ['--ev' as string]: e.cor }} onClick={() => abrir(e)} title={e.titulo}>
                      <small>{e.diaInteiro ? '全天' : hora(e.inicio)}</small>
                      <span>{e.titulo}</span>
                    </button>
                  ))
                ) : (
                  <i className="eqc-esc-livre">空闲</i>
                )}
                {evs.length > 3 && !folga && <em className="eqc-esc-mais">+{evs.length - 3}</em>}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function NovoEvento({ ctx, dia, onFechar, onCriado }: { ctx: Contexto; dia: string; onFechar: () => void; onCriado: (c: Conflito[]) => void }) {
  const podeGerirAlgum = ctx.escopos.some((e) => e.gerencia);
  const [f, setF] = useState({ tipo: 'reuniao', titulo: '', dia, de: '09:00', ate: '10:00', diaInteiro: false, local: '', descricao: '', escopo: 'unidade', pessoas: [] as string[] });
  const [conflitos, setConflitos] = useState<Conflito[]>([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const deGestor = f.tipo === 'folga' || f.tipo === 'plantao';
  const escopos = ctx.escopos.filter((e) => e.escopo === 'unidade' ? !deGestor || e.gerencia : e.gerencia);
  const esc = escopos.find((e) => e.escopo === f.escopo) || escopos[0];
  const corpo = () => ({
    tipo: f.tipo,
    titulo: f.titulo,
    escopo: esc?.escopo,
    alvoId: esc?.alvoId,
    diaInteiro: f.diaInteiro || deGestor,
    inicio: f.diaInteiro || deGestor ? f.dia : new Date(`${f.dia}T${f.de}:00`).toISOString(),
    fim: f.diaInteiro || deGestor ? f.dia : new Date(`${f.dia}T${f.ate}:00`).toISOString(),
    local: f.local,
    descricao: f.descricao,
    pessoas: f.pessoas,
  });
  // Confere o horário de quem foi chamado enquanto a pessoa preenche.
  useEffect(() => {
    if (!esc) return;
    const t = window.setTimeout(() => {
      chamar<{ conflitos: Conflito[] }>('/api/equipe/eventos/conflitos', { method: 'POST', body: corpo() }).then((r) => setConflitos(r.conflitos), () => setConflitos([]));
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, esc?.alvoId]);
  const salvar = async () => {
    setSalvando(true);
    setErro('');
    try {
      const r = await chamar<{ conflitos: Conflito[] }>('/api/equipe/eventos', { method: 'POST', body: corpo() });
      onCriado(r.conflitos);
    } catch (e) {
      setErro(msg(e));
    } finally {
      setSalvando(false);
    }
  };
  const tipos = Object.entries(ctx.tipos).filter(([id]) => podeGerirAlgum || (id !== 'folga' && id !== 'plantao'));
  return (
    <div className="pp-fundo" role="presentation" onClick={onFechar}>
      <div className="pp-painel eqc-form" role="dialog" aria-modal="true" aria-labelledby="eqc-novo" onClick={(e) => e.stopPropagation()}>
        <div className="pp-topo">
          <h3 id="eqc-novo">在团队日程中添加</h3>
          <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={onFechar}><X size={16} /></button>
        </div>
        <div className="eqc-tipos" role="radiogroup" aria-label="类型">
          {tipos.map(([id, t]) => (
            <button key={id} type="button" role="radio" aria-checked={f.tipo === id} className={f.tipo === id ? 'ativo' : ''} style={{ ['--ev' as string]: t.cor }} onClick={() => setF({ ...f, tipo: id })}>{t.nome}</button>
          ))}
        </div>
        <label className="eqc-campo"><span>标题</span><input className="input" value={f.titulo} placeholder={ctx.tipos[f.tipo]?.nome} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></label>
        <div className="eqc-linha">
          <label className="eqc-campo"><span>日期</span><input className="input" type="date" value={f.dia} onChange={(e) => setF({ ...f, dia: e.target.value })} /></label>
          {!deGestor && !f.diaInteiro && (
            <>
              <label className="eqc-campo"><span>开始</span><input className="input" type="time" value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} /></label>
              <label className="eqc-campo"><span>结束</span><input className="input" type="time" value={f.ate} onChange={(e) => setF({ ...f, ate: e.target.value })} /></label>
            </>
          )}
          {!deGestor && <label className="pp-check"><input type="checkbox" checked={f.diaInteiro} onChange={(e) => setF({ ...f, diaInteiro: e.target.checked })} /> 全天</label>}
        </div>
        {escopos.length > 1 && (
          <label className="eqc-campo">
            <span>适用</span>
            <select className="input" value={esc?.escopo} onChange={(e) => setF({ ...f, escopo: e.target.value })}>
              {escopos.map((e) => <option key={e.escopo} value={e.escopo}>{e.escopo === 'unidade' ? nomeUnidade(e.nome) : e.escopo === 'empresa' ? `企业 ${e.nome}` : e.nome}</option>)}
            </select>
          </label>
        )}
        <div className="eqc-campo">
          <span>{deGestor ? (f.tipo === 'folga' ? '谁调休' : '谁值班') : '邀请人员'}</span>
          <div className="eqc-pessoas">
            {ctx.pessoas.map((p) => {
              const on = f.pessoas.includes(p.id);
              const c = conflitos.find((x) => x.userId === p.id);
              return (
                <button key={p.id} type="button" aria-pressed={on} className={`${on ? 'on' : ''}${c && on ? ' conflito' : ''}`} onClick={() => setF({ ...f, pessoas: on ? f.pessoas.filter((x) => x !== p.id) : [...f.pessoas, p.id] })} title={c && on ? `已有：${c.titulo}` : ''}>
                  <i>{iniciais(p.nome)}</i> {p.nome}
                </button>
              );
            })}
            {!ctx.pessoas.length && <small>门店中没有其他人员。</small>}
          </div>
        </div>
        {!deGestor && <label className="eqc-campo"><span>地点</span><input className="input" value={f.local} placeholder="会议室、通话链接…" onChange={(e) => setF({ ...f, local: e.target.value })} /></label>}
        <label className="eqc-campo"><span>详情</span><textarea className="input" rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></label>
        {conflitos.length > 0 && (
          <div className="eqc-conflitos" role="status">
            <AlertTriangle size={14} />
            <ul>
              {conflitos.map((c, i) => (
                <li key={i}><strong>{c.nome}</strong> 已有“{c.titulo}”（{new Date(c.inicio).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })}）</li>
              ))}
            </ul>
          </div>
        )}
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        <div className="pp-acoes">
          <button type="button" className="btn btn-quieto" onClick={onFechar}>取消</button>
          <button type="button" className="btn btn-acao" disabled={salvando} onClick={salvar}><Check size={14} /> {conflitos.length ? '仍然添加' : '添加'}</button>
        </div>
      </div>
    </div>
  );
}

function DetalheEvento({ e, onFechar, onMudou }: { e: Evento; onFechar: () => void; onMudou: (e: Evento) => void }) {
  const [motivo, setMotivo] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState('');
  const agir = async (url: string, body: unknown) => {
    setErro('');
    try {
      onMudou((await chamar<{ evento: Evento }>(url, { method: 'POST', body })).evento);
    } catch (x) {
      setErro(msg(x));
    }
  };
  return (
    <div className="pp-fundo" role="presentation" onClick={onFechar}>
      <div className="pp-painel eqc-detalhe" role="dialog" aria-modal="true" aria-labelledby="eqc-det" onClick={(x) => x.stopPropagation()} style={{ ['--ev' as string]: e.cor }}>
        <div className="eqd-topo">
          <span className="eqd-tipo"><i aria-hidden /> {e.tipoNome}</span>
          <button type="button" className="eqd-fechar" aria-label="关闭" onClick={onFechar}><X size={16} /></button>
        </div>
        <h3 id="eqc-det" className="eqd-titulo">{e.titulo}</h3>
        {e.cancelado && <p className="eqc-cancelado-aviso">已取消：{e.cancelado.motivo}</p>}
        <dl className="eqd-info">
          <div>
            <dt><CalendarDays size={14} /> 时间</dt>
            <dd>
              {new Date(e.inicio).toLocaleDateString('zh-CN', { weekday: 'long', day: 'numeric', month: 'long', ...(e.diaInteiro ? { timeZone: 'UTC' } : {}) })}
              <small>{e.diaInteiro ? '全天' : `${hora(e.inicio)} 至 ${hora(e.fim)}`}</small>
            </dd>
          </div>
          {e.local && (
            <div>
              <dt><MapPin size={14} /> 地点</dt>
              <dd>{e.local}</dd>
            </div>
          )}
          <div>
            <dt><Building2 size={14} /> 适用于</dt>
            <dd>{e.onde}</dd>
          </div>
        </dl>
        {e.descricao && <p className="eqc-desc">{e.descricao}</p>}
        {e.pessoas.length > 0 && (
          <section className="eqd-pessoas">
            <header>
              <span>人员</span>
              <small>已确认 {e.pessoas.filter((p) => p.resposta === 'vou').length}/{e.pessoas.length}</small>
            </header>
            <ul>
              {e.pessoas.map((p) => (
                <li key={p.id}>
                  <Avatar nome={p.nome} tamanho={32} />
                  <span>{p.nome}</span>
                  <em className={`eqd-resp r-${p.resposta}`}>{RESP[p.resposta] || p.resposta}</em>
                </li>
              ))}
            </ul>
          </section>
        )}
        <small className="eqc-por">由 {e.criadoPor} 添加</small>
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        {!e.cancelado && (
          <div className="pp-acoes">
            {e.minhaResposta && !['folga', 'plantao'].includes(e.tipo) && (
              <div className="segmentado" role="group" aria-label="你的回复">
                {(['vou', 'talvez', 'nao_vou'] as const).map((r) => (
                  <button key={r} type="button" className={e.minhaResposta === r ? 'active' : ''} aria-pressed={e.minhaResposta === r} onClick={() => agir(`/api/equipe/eventos/${e.id}/responder`, { resposta: r })}>
                    {{ vou: '会参加', talvez: '可能', nao_vou: '不参加' }[r]}
                  </button>
                ))}
              </div>
            )}
            {e.podeCancelar &&
              (cancelando ? (
                <span className="eqc-cancelar">
                  <input className="input" autoFocus placeholder="取消原因" value={motivo} onChange={(x) => setMotivo(x.target.value)} />
                  <button type="button" className="btn ctr-perigo" disabled={!motivo.trim()} onClick={() => agir(`/api/equipe/eventos/${e.id}/cancelar`, { motivo })}>取消活动</button>
                </span>
              ) : (
                <button type="button" className="eqd-cancelar" onClick={() => setCancelando(true)}><X size={14} /> 取消活动</button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Mural ──────────────────────────────────────────────────────────────────

function Mural({ ctx, onToast }: { ctx: Contexto; onToast?: (m: string) => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [erro, setErro] = useState('');
  const publicaveis = ctx.escopos.filter((e) => e.gerencia);
  const [f, setF] = useState({ titulo: '', texto: '', escopo: publicaveis[0]?.escopo || 'unidade', fixado: false, pedeCiencia: true, expiraEm: '' });
  const [escrevendo, setEscrevendo] = useState(false);
  const carregar = useCallback(() => chamar<{ posts: Post[] }>('/api/equipe/mural').then((r) => setPosts(r.posts), (e) => setErro(msg(e))), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  const agir = async (fn: () => Promise<unknown>, ok?: string) => {
    setErro('');
    try {
      await fn();
      await carregar();
      if (ok) onToast?.(ok);
      return true;
    } catch (e) {
      setErro(msg(e));
      return false;
    }
  };
  const publicar = async () => {
    const esc = publicaveis.find((e) => e.escopo === f.escopo) || publicaveis[0];
    const ok = await agir(
      () => chamar('/api/equipe/mural', { method: 'POST', body: { ...f, escopo: esc.escopo, alvoId: esc.alvoId, expiraEm: f.expiraEm ? new Date(`${f.expiraEm}T23:59:00`).toISOString() : null } }),
      '已发布到公告栏。'
    );
    if (ok) {
      setF({ ...f, titulo: '', texto: '' });
      setEscrevendo(false);
    }
  };
  return (
    <div className="mur">
      {publicaveis.length > 0 &&
        (escrevendo ? (
          <section className="mur-form">
            <input className="input mur-titulo" autoFocus placeholder="通知标题" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} />
            <textarea className="input" rows={4} placeholder="团队需要了解的内容" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} />
            <div className="mur-opcoes">
              {publicaveis.length > 1 && (
                <select className="input" value={f.escopo} onChange={(e) => setF({ ...f, escopo: e.target.value as Escopo['escopo'] })} aria-label="发布范围">
                  {publicaveis.map((e) => <option key={e.escopo} value={e.escopo}>{e.escopo === 'unidade' ? nomeUnidade(e.nome) : e.escopo === 'empresa' ? `企业 ${e.nome}（所有门店）` : '整个连锁网络'}</option>)}
                </select>
              )}
              <label className="pp-check"><input type="checkbox" checked={f.pedeCiencia} onChange={(e) => setF({ ...f, pedeCiencia: e.target.checked })} /> 要求“已阅读并知悉”</label>
              <label className="pp-check"><input type="checkbox" checked={f.fixado} onChange={(e) => setF({ ...f, fixado: e.target.checked })} /> 置顶</label>
              <label className="pp-check">有效期至 <input className="input" type="date" value={f.expiraEm} onChange={(e) => setF({ ...f, expiraEm: e.target.value })} /></label>
            </div>
            <div className="pp-acoes">
              <button type="button" className="btn btn-quieto" onClick={() => setEscrevendo(false)}>取消</button>
              <button type="button" className="btn btn-acao" disabled={!f.titulo.trim()} onClick={publicar}><Megaphone size={14} /> 发布</button>
            </div>
          </section>
        ) : (
          <button type="button" className="mur-novo" onClick={() => setEscrevendo(true)}><Plus size={15} /> 在公告栏发布</button>
        ))}
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {!posts ? (
        <p className="cab-vazio">加载中…</p>
      ) : posts.length ? (
        <ul className="mur-lista">
          {posts.map((p) => {
            const feito = p.pedeCiencia ? p.ciente : p.lido;
            return (
              <li key={p.id} className={`${p.fixado ? 'fixado' : ''}${feito ? ' visto' : ''}`}>
                <div className="mur-cabeca">
                  {p.fixado && <span className="mur-fix"><Pin size={12} /> 置顶</span>}
                  <span className="mur-onde">{p.onde}</span>
                  <time>{new Date(p.criadoEm).toLocaleDateString('zh-CN', { day: 'numeric', month: 'short' })}</time>
                </div>
                <h3>{p.titulo}</h3>
                {p.texto && <p>{p.texto}</p>}
                <div className="mur-pe">
                  <small>{p.autor}{p.expiraEm ? ` · 有效期至 ${new Date(p.expiraEm).toLocaleDateString('zh-CN')}` : ''}</small>
                  {feito ? (
                    <span className="mesa-chip ok"><Check size={12} /> {p.pedeCiencia ? '已知悉' : '已读'}</span>
                  ) : (
                    <button type="button" className="btn rdt-mini btn-acao" onClick={() => agir(() => chamar(`/api/equipe/mural/${p.id}/${p.pedeCiencia ? 'ciente' : 'lido'}`, { method: 'POST' }))}>
                      {p.pedeCiencia ? '我已阅读并知悉' : '标记为已读'}
                    </button>
                  )}
                </div>
                {p.leitura && (
                  <div className="mur-leitura">
                    <div className="mur-barra"><i style={{ width: `${p.leitura.total ? (p.leitura.feitos / p.leitura.total) * 100 : 0}%` }} /></div>
                    <small><b className="num">{p.leitura.feitos}/{p.leitura.total}</b> {p.pedeCiencia ? '已确认' : '已读'}</small>
                    {p.leitura.faltam.length > 0 && (
                      <span className="mur-faltam" title={`待确认：${p.leitura.faltam.join(', ')}`}>
                        <span>待确认</span>
                        <Avatares nomes={p.leitura.faltam} max={5} tamanho={24} />
                      </span>
                    )}
                    {p.podeGerir && <button type="button" className="btn btn-quieto rdt-mini" onClick={() => agir(() => chamar(`/api/equipe/mural/${p.id}/arquivar`, { method: 'POST' }), '已从公告栏移除。')}><Archive size={13} /> 移出公告栏</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cab-vazio">公告栏暂无内容。{publicaveis.length ? '' : '团队管理者可在此发布。'}</p>
      )}
    </div>
  );
}
