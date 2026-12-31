// Construtor (V2, Fase 2): a empresa monta o ZapFlow do jeito dela, sem programar.
// Calendário (dias de trabalho, feriados da cidade, recessos) · Campos próprios · Automações "quando → então".
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
const RegrasCanvas = lazy(() => import('./RegrasCanvas').then((m) => ({ default: m.RegrasCanvas })));
import { Archive, ArchiveRestore, Building2, CalendarDays, Check, ChevronDown, ChevronUp, History, Pencil, Play, Plus, SlidersHorizontal, Store, Trash2, Workflow, X, Zap } from 'lucide-react';
import { chamar, dataBr, type Modelo, type Pessoa } from '../lib/processos';
import type { Campo } from './CamposProprios';

type Aba = 'calendario' | 'campos' | 'regras';

export function Construtor({ onToast }: { onToast?: (m: string) => void }) {
  const [aba, setAba] = useState<Aba>('regras');
  return (
    <div className="rdt ctr">
      <div className="cab-cabeca">
        <p className="prc-explica">
          按贵公司的方式定制 ZapFlow：<strong>自动化</strong>自动执行，<strong>字段</strong>记录你们需要的信息，还有期限计算所遵循的<strong>日历</strong>。
        </p>
        <div className="segmentado" role="tablist" aria-label="构建器">
          <button type="button" role="tab" aria-selected={aba === 'regras'} className={aba === 'regras' ? 'active' : ''} onClick={() => setAba('regras')}><Zap size={14} /> 自动化</button>
          <button type="button" role="tab" aria-selected={aba === 'campos'} className={aba === 'campos' ? 'active' : ''} onClick={() => setAba('campos')}><SlidersHorizontal size={14} /> 字段</button>
          <button type="button" role="tab" aria-selected={aba === 'calendario'} className={aba === 'calendario' ? 'active' : ''} onClick={() => setAba('calendario')}><CalendarDays size={14} /> 日历</button>
        </div>
      </div>
      {aba === 'calendario' && <Calendario onToast={onToast} />}
      {aba === 'campos' && <Campos onToast={onToast} />}
      {aba === 'regras' && <Regras onToast={onToast} />}
    </div>
  );
}

// Só a primeira letra: "WhatsApp" continua WhatsApp no meio da frase.
const mi = (t?: string) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : '');
const msg = (e: unknown, p = '无法保存。') => (e instanceof Error ? e.message : p);

// ── Calendário ─────────────────────────────────────────────────────────
type Folga = { de: string; ate: string; nome: string; origem?: 'nacional' | 'empresa' | 'unidade' };
type Cal = { empresa: { semana: number[]; nacionais: boolean; folgas: Folga[] }; unidade: { folgas: Folga[] }; proximas: Folga[]; podeEmpresa: boolean; dias: string[]; processosRecalculados?: number };
const ORIGEM_FOLGA = { nacional: '全国', empresa: '企业', unidade: '本门店' };
const periodo = (f: Folga) => (f.ate && f.ate !== f.de ? `${dataBr(f.de)} 至 ${dataBr(f.ate)}` : dataBr(f.de));

function Calendario({ onToast }: { onToast?: (m: string) => void }) {
  const [c, setC] = useState<Cal | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    chamar<Cal>('/api/calendario').then(setC, (e) => setErro(msg(e, '加载失败。')));
  }, []);
  if (!c) return <p className="cab-vazio">{erro || '加载中…'}</p>;

  const salvar = async (url: string, body: unknown) => {
    setErro('');
    try {
      const r = await chamar<Cal>(url, { method: 'PUT', body });
      setC(r);
      onToast?.(r.processosRecalculados ? `日历已保存。已重新计算 ${r.processosRecalculados} 个流程。` : '日历已保存。');
    } catch (e) {
      setErro(msg(e));
    }
  };
  const empresa = (mudar: Partial<Cal['empresa']>) => salvar('/api/calendario/empresa', { ...c.empresa, ...mudar });
  const unidade = (folgas: Folga[]) => salvar('/api/calendario/unidade', { folgas });

  return (
    <>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      <section className="cab-bloco">
        <h3><Building2 size={15} /> 企业工作周</h3>
        <p className="cmp-ajuda">按工作日计算的期限只计入这些天。在此修改后：已打开流程的预计日期会变化；计划日期始终不变。</p>
        <div className="ctr-semana" role="group" aria-label="工作日">
          {c.dias.map((d, i) => {
            const on = c.empresa.semana.includes(i);
            return (
              <button key={d} type="button" className={`ctr-dia${on ? ' on' : ''}`} aria-pressed={on} disabled={!c.podeEmpresa} onClick={() => empresa({ semana: on ? c.empresa.semana.filter((x) => x !== i) : [...c.empresa.semana, i] })}>
                {d.slice(0, 3)}
              </button>
            );
          })}
        </div>
        <label className="pp-check">
          <input type="checkbox" disabled={!c.podeEmpresa} checked={c.empresa.nacionais} onChange={(e) => empresa({ nacionais: e.target.checked })} />
          在法定节假日休息
        </label>
        {!c.podeEmpresa && <small className="cmp-ajuda">只有企业所有者或管理者才能修改企业的工作周和休假。</small>}
      </section>
      <div className="ctr-duas">
        <ListaDeFolgas titulo="企业休假" icone={<Building2 size={15} />} dica="例如：集体休假、年末休假。适用于所有门店。" folgas={c.empresa.folgas} pode={c.podeEmpresa} onSalvar={(folgas) => empresa({ folgas })} />
        <ListaDeFolgas titulo="本门店节假日" icone={<Store size={15} />} dica="例如：城市纪念日、州节假日。" folgas={c.unidade.folgas} pode onSalvar={unidade} />
      </div>
      <section className="cab-bloco">
        <h3><CalendarDays size={15} /> 即将到来的休息日</h3>
        {c.proximas.length ? (
          <ul className="ctr-proximas">
            {c.proximas.map((f, i) => (
              <li key={i}><strong>{periodo(f)}</strong><span>{f.nome}</span><small className={`ctr-origem ${f.origem}`}>{ORIGEM_FOLGA[f.origem || 'unidade']}</small></li>
            ))}
          </ul>
        ) : (
          <p className="cab-vazio">暂无即将到来的休息日。</p>
        )}
      </section>
    </>
  );
}

function ListaDeFolgas({ titulo, icone, dica, folgas, pode, onSalvar }: { titulo: string; icone: React.ReactNode; dica: string; folgas: Folga[]; pode: boolean; onSalvar: (f: Folga[]) => void }) {
  const [nova, setNova] = useState<Folga | null>(null);
  return (
    <section className="cab-bloco">
      <h3>{icone} {titulo}</h3>
      {folgas.length ? (
        <ul className="ctr-folgas">
          {folgas.map((f, i) => (
            <li key={`${f.de}-${i}`}>
              <span><strong>{periodo(f)}</strong> {f.nome}</span>
              {pode && <button type="button" className="btn btn-quieto rdt-mini" aria-label={`移除 ${f.nome}`} onClick={() => onSalvar(folgas.filter((_, j) => j !== i))}><X size={13} /></button>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="cab-vazio">暂无。</p>
      )}
      {pode && !nova && <button type="button" className="btn rdt-mini ctr-add" onClick={() => setNova({ de: '', ate: '', nome: '' })}><Plus size={13} /> 添加</button>}
      {nova && (
        <form
          className="ctr-folga-form"
          onSubmit={(e) => {
            e.preventDefault();
            onSalvar([...folgas, { ...nova, ate: nova.ate || nova.de }].sort((a, b) => a.de.localeCompare(b.de)));
            setNova(null);
          }}
        >
          <label className="pn-campo ctr-largo"><span>名称</span><input className="input" required autoFocus value={nova.nome} placeholder={dica} onChange={(e) => setNova({ ...nova, nome: e.target.value })} /></label>
          <label className="pn-campo"><span>从</span><input className="input" type="date" required value={nova.de} onChange={(e) => setNova({ ...nova, de: e.target.value })} /></label>
          <label className="pn-campo"><span>至 <small>（可选）</small></span><input className="input" type="date" min={nova.de} value={nova.ate} onChange={(e) => setNova({ ...nova, ate: e.target.value })} /></label>
          <div className="pp-nova-botoes">
            <button type="button" className="btn" onClick={() => setNova(null)}>取消</button>
            <button type="submit" className="btn btn-acao">保存</button>
          </div>
        </form>
      )}
    </section>
  );
}

// ── Campos ─────────────────────────────────────────────────────────────
type CamposResp = { campos: Campo[]; tipos: Record<string, string>; entidades: Record<string, string> };

function Campos({ onToast }: { onToast?: (m: string) => void }) {
  const [r, setR] = useState<CamposResp | null>(null);
  const [erro, setErro] = useState('');
  const [opcoes, setOpcoes] = useState<{ id: string; texto: string } | null>(null);
  const [novo, setNovo] = useState<{ entidade: string; nome: string; tipo: string; opcoes: string; ajuda: string; obrigatorio: boolean } | null>(null);
  const carregar = useCallback(() => chamar<CamposResp>('/api/construtor/campos').then(setR, (e) => setErro(msg(e, '加载失败。'))), []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  if (!r) return <p className="cab-vazio">{erro || '加载中…'}</p>;

  const agir = async (fn: () => Promise<unknown>, ok: string) => {
    setErro('');
    try {
      await fn();
      await carregar();
      onToast?.(ok);
      return true;
    } catch (e) {
      setErro(msg(e));
      return false;
    }
  };
  const editar = (c: Campo, body: Record<string, unknown>, ok: string) => agir(() => chamar(`/api/construtor/campos/${c.id}`, { method: 'PUT', body }), ok);
  const mover = (ent: string, lista: Campo[], i: number, d: number) => {
    const ids = lista.map((c) => c.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    void agir(() => chamar('/api/construtor/campos-ordem', { method: 'POST', body: { entidade: ent, ordem: ids } }), '顺序已保存。');
  };

  return (
    <>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {Object.entries(r.entidades).map(([ent, nomeEnt]) => {
        const ativos = r.campos.filter((c) => c.entidade === ent && !c.arquivado);
        const arquivados = r.campos.filter((c) => c.entidade === ent && c.arquivado);
        return (
          <section key={ent} className="cab-bloco">
            <div className="cab-cabeca">
              <h3>在 {nomeEnt.toLowerCase()} 中</h3>
              <button type="button" className="btn rdt-mini" onClick={() => setNovo({ entidade: ent, nome: '', tipo: 'texto', opcoes: '', ajuda: '', obrigatorio: false })}><Plus size={13} /> 字段</button>
            </div>
            {novo?.entidade === ent && (
              <form
                className="ctr-campo-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const body = { ...novo, opcoes: novo.opcoes.split(',').map((o) => o.trim()).filter(Boolean) };
                  if (await agir(() => chamar('/api/construtor/campos', { method: 'POST', body }), `字段“${novo.nome}”已创建。`)) setNovo(null);
                }}
              >
                <label className="pn-campo"><span>名称</span><input className="input" required autoFocus value={novo.nome} placeholder={ent === 'cliente' ? '例如：套餐、审批人' : ent === 'processo' ? '例如：面积、工程地址' : '例如：调价系数'} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
                <label className="pn-campo"><span>类型</span>
                  <select className="input" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })}>
                    {Object.entries(r.tipos).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                {novo.tipo === 'lista' && <label className="pn-campo ctr-largo"><span>选项 <small>（用逗号分隔）</small></span><input className="input" required value={novo.opcoes} placeholder="基础版, 高级版, 尊享版" onChange={(e) => setNovo({ ...novo, opcoes: e.target.value })} /></label>}
                <label className="pn-campo ctr-largo"><span>帮助说明 <small>（可选，显示在字段下方）</small></span><input className="input" value={novo.ajuda} onChange={(e) => setNovo({ ...novo, ajuda: e.target.value })} /></label>
                <label className="pp-check"><input type="checkbox" checked={novo.obrigatorio} onChange={(e) => setNovo({ ...novo, obrigatorio: e.target.checked })} /> 必填（为空时提醒）</label>
                <div className="pp-nova-botoes">
                  <button type="button" className="btn" onClick={() => setNovo(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">创建字段</button>
                </div>
              </form>
            )}
            {ativos.length ? (
              <ul className="rdt-lista">
                {ativos.map((c, i) => (
                  <li key={c.id}>
                    <div className="rdt-texto">
                      <strong>{c.nome}{c.obrigatorio && <span className="cmp-obr"> *</span>}</strong>
                      {opcoes?.id === c.id ? (
                        <form
                          className="ctr-opcoes"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (await editar(c, { opcoes: opcoes.texto.split(',').map((o) => o.trim()).filter(Boolean) }, '选项已保存。')) setOpcoes(null);
                          }}
                        >
                          <input className="input" autoFocus aria-label="选项，用逗号分隔" value={opcoes.texto} onChange={(e) => setOpcoes({ ...opcoes, texto: e.target.value })} />
                          <button type="submit" className="btn btn-acao rdt-mini">保存</button>
                          <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setOpcoes(null)}>取消</button>
                        </form>
                      ) : (
                        <small>{r.tipos[c.tipo]}{c.tipo === 'lista' ? `：${c.opcoes.join('、')}` : ''}{c.ajuda ? ` · ${c.ajuda}` : ''}</small>
                      )}
                    </div>
                    <div className="rdt-controle">
                      <label className="pp-check"><input type="checkbox" checked={c.obrigatorio} onChange={(e) => editar(c, { obrigatorio: e.target.checked }, e.target.checked ? '现已设为必填。' : '已取消必填。')} /> 必填</label>
                      {c.tipo === 'lista' && opcoes?.id !== c.id && (
                        <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setOpcoes({ id: c.id, texto: c.opcoes.join(', ') })}><Pencil size={13} /> 选项</button>
                      )}
                      <button type="button" className="btn btn-quieto rdt-mini" disabled={i === 0} aria-label="上移" onClick={() => mover(ent, ativos, i, -1)}><ChevronUp size={13} /></button>
                      <button type="button" className="btn btn-quieto rdt-mini" disabled={i === ativos.length - 1} aria-label="下移" onClick={() => mover(ent, ativos, i, 1)}><ChevronDown size={13} /></button>
                      <button type="button" className="btn btn-quieto rdt-mini" title="归档：从表单中移除；已填写的内容保留在历史中" onClick={() => editar(c, { arquivado: true }, `“${c.nome}”已归档。`)}><Archive size={13} /> 归档</button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="cab-vazio">暂无字段。</p>
            )}
            {arquivados.length > 0 && (
              <p className="cmp-ajuda">
                已归档：{' '}
                {arquivados.map((c) => (
                  <button key={c.id} type="button" className="pp-link" title="恢复使用" onClick={() => editar(c, { arquivado: false }, `“${c.nome}”已恢复。`)}><ArchiveRestore size={12} /> {c.nome}</button>
                ))}
              </p>
            )}
          </section>
        );
      })}
    </>
  );
}

// ── Regras ─────────────────────────────────────────────────────────────
type Gatilho = { tipo: string; modelo_id?: string; etapa?: string; trava?: string; campo_id?: string; valor?: string; dias?: number };
type Acao = { tipo: string; para?: string; texto?: string; etapa?: string; modelo_id?: string };
type Regra = { id: string; nome: string; ativa: boolean; gatilho: Gatilho; acoes: Acao[]; execucoes: number; ultimaEm: string | null };
type RegrasResp = {
  regras: Regra[];
  gatilhos: Record<string, { nome: string; params: string[]; tempo: boolean }>;
  acoes: Record<string, { nome: string; params: string[] }>;
  variaveis: string[];
  funil: { id: string; nome: string }[];
};
type Execucao = { id: string; resumo: string; em: string; resultado: { acao: string; ok: boolean; detalhe: string }[] };
const TRAVAS_GATILHO: Record<string, string> = { cliente: '等待客户', fornecedor: '等待供应商', interno: '内部问题', outro: '其他' };
const quando = (iso: string) => new Date(iso).toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const MODELOS_PRONTOS: { nome: string; gatilho: Gatilho; acoes: Acao[] }[] = [
  { nome: '阶段完成时通知客户', gatilho: { tipo: 'etapa.concluida' }, acoes: [{ tipo: 'mensagem', texto: '您好 {primeiro_nome}！您的 {processo} 的“{etapa}”阶段已完成。如有任何疑问，欢迎随时联系。' }] },
  { nome: '期限前 2 天提醒负责人', gatilho: { tipo: 'prazo.chegando', dias: 2 }, acoes: [{ tipo: 'avisar', para: 'responsavel', texto: '{cliente} 的“{etapa}”将于 {data} 到期。' }] },
  { nome: '逾期 3 天的分期温和催收', gatilho: { tipo: 'parcela.vencida', dias: 3 }, acoes: [{ tipo: 'avisar', para: 'gestores', texto: '{cliente} 自 {data} 起有 {valor} 未结清。' }, { tipo: 'atividade', texto: '致电 {primeiro_nome} 了解 {data} 到期的分期' }] },
  { nome: '唤回 90 天未购买的客户', gatilho: { tipo: 'cliente.sem_comprar', dias: 90 }, acoes: [{ tipo: 'atividade', texto: '联系 {primeiro_nome}：自 {data} 起未购买' }] },
];

function Regras({ onToast }: { onToast?: (m: string) => void }) {
  const [r, setR] = useState<RegrasResp | null>(null);
  const [modelos, setModelos] = useState<Modelo[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [campos, setCampos] = useState<Campo[]>([]);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<Partial<Regra> | null>(null);
  const [historico, setHistorico] = useState<{ regra: Regra; itens: Execucao[] } | null>(null);
  const [apagar, setApagar] = useState<string | null>(null);
  const [desenho, setDesenho] = useState(false);

  const carregar = useCallback(() => chamar<RegrasResp>('/api/construtor/regras').then(setR, (e) => setErro(msg(e, '加载失败。'))), []);
  useEffect(() => {
    void carregar();
    chamar<{ modelos: Modelo[] }>('/api/processos/modelos').then((x) => setModelos(x.modelos), () => {});
    chamar<{ pessoas: Pessoa[] }>('/api/processos/equipe').then((x) => setPessoas(x.pessoas), () => {});
    chamar<{ campos: Campo[] }>('/api/construtor/campos').then((x) => setCampos(x.campos.filter((c) => !c.arquivado)), () => {});
  }, [carregar]);
  if (!r) return <p className="cab-vazio">{erro || '加载中…'}</p>;

  const agir = async (fn: () => Promise<unknown>, ok: string) => {
    setErro('');
    try {
      await fn();
      await carregar();
      onToast?.(ok);
      return true;
    } catch (e) {
      setErro(msg(e));
      return false;
    }
  };
  const salvar = (x: Partial<Regra>) => agir(() => chamar(x.id ? `/api/construtor/regras/${x.id}` : '/api/construtor/regras', { method: x.id ? 'PUT' : 'POST', body: x }), x.id ? '自动化已保存。' : '自动化已创建。');
  const descrever = (g: Gatilho) => {
    const def = r.gatilhos[g.tipo];
    const partes = [def?.nome || g.tipo];
    if (g.modelo_id) partes.push(`在“${modelos.find((m) => m.id === g.modelo_id)?.nome || '模板'}”中`);
    if (g.etapa) partes.push(`（阶段名含“${g.etapa}”）`);
    if (g.trava) partes.push(`因为 ${TRAVAS_GATILHO[g.trava]?.toLowerCase()}`);
    if (g.campo_id) partes.push(`：${campos.find((c) => c.id === g.campo_id)?.nome || '字段'}${g.valor ? ` = ${g.valor === 'sim' ? '是' : g.valor === 'nao' ? '否' : g.valor}` : ''}`);
    if (g.dias !== undefined) partes.push(g.tipo === 'prazo.chegando' ? `（提前 ${g.dias} 天）` : `（${g.dias} 天）`);
    return partes.join(' ');
  };

  return (
    <>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}
      {editando ? (
        <EditorDeRegra r={r} regra={editando} modelos={modelos} pessoas={pessoas} campos={campos} onCancelar={() => setEditando(null)} onSalvar={async (x) => (await salvar(x)) && setEditando(null)} />
      ) : (
        <>
          <div className="cab-cabeca">
            <span className="cmp-ajuda">每条自动化在每个事件中运行一次。自动化不会触发另一条自动化。定时类每 30 分钟运行一次。</span>
            <div className="pp-acoes-topo">
              {r.regras.length > 0 && <button type="button" className={`btn${desenho ? ' btn-acao' : ''}`} aria-pressed={desenho} onClick={() => setDesenho(!desenho)}><Workflow size={14} /> {desenho ? '以列表查看' : '以图示查看'}</button>}
              <button type="button" className="btn" onClick={() => agir(() => chamar('/api/construtor/regras-rodar', { method: 'POST', body: {} }), '已立即检查定时自动化。')}><Play size={14} /> 立即运行</button>
              <button type="button" className="btn btn-acao" onClick={() => setEditando({ nome: '', ativa: true, gatilho: { tipo: 'etapa.concluida' }, acoes: [{ tipo: 'avisar', para: 'responsavel', texto: '' }] })}><Plus size={14} /> 新建自动化</button>
            </div>
          </div>
          {r.regras.length && desenho ? (
            <Suspense fallback={<p className="cab-vazio">绘制中…</p>}>
              <RegrasCanvas
                regras={r.regras}
                nomeGatilho={descrever}
                nomeAcao={(a) => `${mi(r.acoes[a.tipo]?.nome)}${a.tipo === 'processo' ? `：${modelos.find((m) => m.id === a.modelo_id)?.nome || '模板'}` : a.tipo === 'avisar' ? `（${a.para === 'responsavel' ? '负责人' : pessoas.find((p) => p.id === a.para)?.nome || a.para}）` : a.texto ? `：${a.texto.slice(0, 40)}${a.texto.length > 40 ? '…' : ''}` : a.etapa ? `：${a.etapa}` : ''}`}
                nomeModelo={(id) => modelos.find((m) => m.id === id)?.nome || '模板'}
                onAbrir={(id) => setEditando(r.regras.find((x) => x.id === id) || null)}
                escuro={document.documentElement.dataset.theme === 'dark' || document.body.classList.contains('dark')}
              />
            </Suspense>
          ) : r.regras.length ? (
            <ul className="ctr-regras">
              {r.regras.map((x) => (
                <li key={x.id} className={x.ativa ? '' : 'desligada'}>
                  <div className="ctr-regra-texto">
                    <strong>{x.nome}</strong>
                    <span><b>当</b> {mi(descrever(x.gatilho))}</span>
                    <span><b>则</b> {x.acoes.map((a) => mi(r.acoes[a.tipo]?.nome)).join(' · ')}</span>
                    <small>{x.execucoes ? `已运行 ${x.execucoes} 次 · 最近 ${quando(x.ultimaEm!)}` : '尚未运行'}</small>
                  </div>
                  <div className="rdt-controle">
                    <label className="pp-check"><input type="checkbox" checked={x.ativa} onChange={(e) => salvar({ ...x, ativa: e.target.checked })} /> {x.ativa ? '已启用' : '已停用'}</label>
                    <button type="button" className="btn btn-quieto rdt-mini" onClick={async () => setHistorico({ regra: x, itens: (await chamar<{ execucoes: Execucao[] }>(`/api/construtor/regras/${x.id}/execucoes`)).execucoes })}><History size={13} /> 执行记录</button>
                    <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setEditando(x)}><Pencil size={13} /> 编辑</button>
                    {apagar === x.id ? (
                      <>
                        <button type="button" className="btn rdt-mini ctr-perigo" onClick={() => agir(() => chamar(`/api/construtor/regras/${x.id}`, { method: 'DELETE' }), '自动化已删除。').then(() => setApagar(null))}><Check size={13} /> 确认删除</button>
                        <button type="button" className="btn btn-quieto rdt-mini" onClick={() => setApagar(null)}>否</button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-quieto rdt-mini" aria-label={`删除 ${x.nome}`} onClick={() => setApagar(x.id)}><Trash2 size={13} /></button>
                    )}
                  </div>
                  {historico?.regra.id === x.id && (
                    <ol className="pp-historico ctr-execucoes">
                      {historico.itens.length ? historico.itens.map((ex) => (
                        <li key={ex.id}>
                          <strong>{ex.resumo}</strong>
                          {ex.resultado.map((rr, i) => <span key={i} className={rr.ok ? '' : 'ctr-falhou'}>{rr.ok ? '✓' : '✗'} {rr.detalhe}</span>)}
                          <small>{quando(ex.em)}</small>
                        </li>
                      )) : <li>尚未运行。</li>}
                      <li><button type="button" className="pp-link" onClick={() => setHistorico(null)}>关闭</button></li>
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <section className="cab-bloco">
              <h3><Workflow size={15} /> 从以下任意一项开始</h3>
              <div className="prc-modelos">
                {MODELOS_PRONTOS.map((m) => (
                  <button key={m.nome} type="button" className="prc-modelo" onClick={() => setEditando({ nome: m.nome, ativa: true, gatilho: m.gatilho, acoes: m.acoes })}>
                    <strong>{m.nome}</strong>
                    <small>当：{mi(r.gatilhos[m.gatilho.tipo]?.nome)} · 则：{m.acoes.map((a) => mi(r.acoes[a.tipo]?.nome)).join('、')}</small>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

function EditorDeRegra({ r, regra, modelos, pessoas, campos, onCancelar, onSalvar }: { r: RegrasResp; regra: Partial<Regra>; modelos: Modelo[]; pessoas: Pessoa[]; campos: Campo[]; onCancelar: () => void; onSalvar: (x: Partial<Regra>) => void }) {
  const [x, setX] = useState<Partial<Regra>>(regra);
  const g = x.gatilho || { tipo: 'etapa.concluida' };
  const def = r.gatilhos[g.tipo];
  const acoes = x.acoes || [];
  const setG = (m: Partial<Gatilho>) => setX({ ...x, gatilho: { ...g, ...m } });
  const setA = (i: number, m: Partial<Acao>) => setX({ ...x, acoes: acoes.map((a, j) => (j === i ? { ...a, ...m } : a)) });
  const campo = useMemo(() => campos.find((c) => c.id === g.campo_id), [campos, g.campo_id]);
  const modelosAtivos = modelos.filter((m) => !m.arquivado);

  return (
    <form
      className="cab-bloco ctr-editor"
      onSubmit={(e) => {
        e.preventDefault();
        onSalvar(x);
      }}
    >
      <label className="pn-campo"><span>自动化名称</span><input className="input" required autoFocus value={x.nome || ''} placeholder="例如：页面稿完成后通知客户" onChange={(e) => setX({ ...x, nome: e.target.value })} /></label>

      <fieldset className="ctr-bloco quando">
        <legend>当</legend>
        <select className="input" value={g.tipo} onChange={(e) => setX({ ...x, gatilho: { tipo: e.target.value, ...(r.gatilhos[e.target.value]?.params.includes('dias') ? { dias: e.target.value === 'prazo.chegando' ? 2 : 30 } : {}) } })}>
          <optgroup label="事件发生时">
            {Object.entries(r.gatilhos).filter(([, d]) => !d.tempo).map(([k, d]) => <option key={k} value={k}>{d.nome}</option>)}
          </optgroup>
          <optgroup label="随时间推移">
            {Object.entries(r.gatilhos).filter(([, d]) => d.tempo).map(([k, d]) => <option key={k} value={k}>{d.nome}</option>)}
          </optgroup>
        </select>
        <div className="ctr-params">
          {def?.params.includes('modelo_id') && (
            <label className="pn-campo"><span>仅限模板</span>
              <select className="input" value={g.modelo_id || ''} onChange={(e) => setG({ modelo_id: e.target.value || undefined })}>
                <option value="">任意流程</option>
                {modelosAtivos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </label>
          )}
          {def?.params.includes('etapa') && <label className="pn-campo"><span>仅限名称包含以下内容的阶段</span><input className="input" value={g.etapa || ''} placeholder="例如：排版（留空 = 任意）" onChange={(e) => setG({ etapa: e.target.value || undefined })} /></label>}
          {def?.params.includes('trava') && (
            <label className="pn-campo"><span>阻塞原因</span>
              <select className="input" value={g.trava || ''} onChange={(e) => setG({ trava: e.target.value || undefined })}>
                <option value="">任意原因</option>
                {Object.entries(TRAVAS_GATILHO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          )}
          {def?.params.includes('campo_id') && (
            <>
              <label className="pn-campo"><span>字段</span>
                <select className="input" required value={g.campo_id || ''} onChange={(e) => setG({ campo_id: e.target.value, valor: undefined })}>
                  <option value="">请选择…</option>
                  {campos.map((c) => <option key={c.id} value={c.id}>{c.nome} ({c.entidade})</option>)}
                </select>
              </label>
              <label className="pn-campo"><span>值等于</span>
                {campo?.tipo === 'lista' || campo?.tipo === 'sim_nao' ? (
                  <select className="input" value={g.valor || ''} onChange={(e) => setG({ valor: e.target.value || undefined })}>
                    <option value="">任意变更</option>
                    {(campo.tipo === 'lista' ? campo.opcoes.map((o) => [o, o]) : [['sim', '是'], ['nao', '否']]).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                ) : (
                  <input className="input" value={g.valor || ''} placeholder="留空 = 任意变更" onChange={(e) => setG({ valor: e.target.value || undefined })} />
                )}
              </label>
            </>
          )}
          {def?.params.includes('dias') && (
            <label className="pn-campo ctr-dias"><span>{g.tipo === 'prazo.chegando' ? '提前多少天' : '多少天前'}</span><input className="input" type="number" min={0} max={3650} value={g.dias ?? 0} onChange={(e) => setG({ dias: Number(e.target.value) })} /></label>
          )}
        </div>
      </fieldset>

      <fieldset className="ctr-bloco entao">
        <legend>则</legend>
        {acoes.map((a, i) => (
          <div key={i} className="ctr-acao">
            <div className="ctr-acao-topo">
              <span className="ctr-num">{i + 1}</span>
              <select className="input" value={a.tipo} onChange={(e) => setA(i, { tipo: e.target.value, ...(e.target.value === 'avisar' ? { para: 'responsavel' } : {}) })}>
                {Object.entries(r.acoes).map(([k, d]) => <option key={k} value={k}>{d.nome}</option>)}
              </select>
              <button type="button" className="btn btn-quieto rdt-mini" disabled={acoes.length === 1} aria-label="移除动作" onClick={() => setX({ ...x, acoes: acoes.filter((_, j) => j !== i) })}><X size={13} /></button>
            </div>
            {a.tipo === 'avisar' && (
              <label className="pn-campo"><span>接收人</span>
                <select className="input" value={a.para || 'responsavel'} onChange={(e) => setA(i, { para: e.target.value })}>
                  <option value="responsavel">流程负责人</option>
                  <option value="gestores">管理者（接收通知的人）</option>
                  {pessoas.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </label>
            )}
            {(a.tipo === 'avisar' || a.tipo === 'mensagem' || a.tipo === 'atividade') && (
              <label className="pn-campo"><span>{a.tipo === 'mensagem' ? '发给客户的消息' : a.tipo === 'atividade' ? '活动' : '通知内容'}</span>
                {a.tipo === 'mensagem' ? (
                  <textarea className="input" required rows={3} value={a.texto || ''} onChange={(e) => setA(i, { texto: e.target.value })} />
                ) : (
                  <input className="input" required={a.tipo === 'atividade'} value={a.texto || ''} onChange={(e) => setA(i, { texto: e.target.value })} />
                )}
                {a.tipo === 'mensagem' && <small>通过门店的 WhatsApp 发送。若已有客服接管该对话，则不会发送（但会记录）。</small>}
              </label>
            )}
            {a.tipo === 'funil' && (
              <label className="pn-campo"><span>目标阶段</span>
                <select className="input" required value={a.etapa || ''} onChange={(e) => setA(i, { etapa: e.target.value })}>
                  <option value="">请选择…</option>
                  {r.funil.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              </label>
            )}
            {a.tipo === 'processo' && (
              <label className="pn-campo"><span>流程模板</span>
                <select className="input" required value={a.modelo_id || ''} onChange={(e) => setA(i, { modelo_id: e.target.value })}>
                  <option value="">请选择…</option>
                  {modelosAtivos.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </select>
              </label>
            )}
          </div>
        ))}
        {acoes.length < 5 && <button type="button" className="btn rdt-mini ctr-add" onClick={() => setX({ ...x, acoes: [...acoes, { tipo: 'atividade', texto: '' }] })}><Plus size={13} /> 并且…</button>}
        <p className="cmp-ajuda">文本中可使用：{r.variaveis.map((v) => <code key={v}>{v}</code>)}</p>
      </fieldset>

      <div className="pp-nova-botoes">
        <button type="button" className="btn" onClick={onCancelar}>取消</button>
        <button type="submit" className="btn btn-acao">{x.id ? '保存' : '创建自动化'}</button>
      </div>
    </form>
  );
}
