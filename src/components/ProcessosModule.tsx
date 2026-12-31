// Processos (V2): a visão do gestor sobre todos os clientes, e os modelos que a empresa monta.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, Archive, Layers, Lock, Plus, Save, Trash2, UserRound, Wand2, Clock } from 'lucide-react';
import { Gantt } from './CabineCliente';
import { ProcessoPainel } from './ProcessoPainel';
import { PosVendaDoModelo } from './Carteira';
import { MontarComIA } from './IaV2';
import { HorasModule } from './Horas';
import { Avatar, Kpi, KpiGrade, Painel } from './ui/Kit';
import { Activity, Clock3, PauseCircle, ShieldAlert, Workflow } from 'lucide-react';
import { chamar, SAUDE, type EtapaDeModelo, type Modelo, type ProcessoResumo, type Saude } from '../lib/processos';
import type { ProductItem } from '../types';

type Filtro = 'todos' | 'travados' | Saude;

export function ProcessosModule({ products, abrirCliente, abrirProcessoId, onAbriuProcesso }: { products: ProductItem[]; abrirCliente: (clienteId: string) => void; abrirProcessoId?: string | null; onAbriuProcesso?: () => void }) {
  const [secao, setSecao] = useState<'andamento' | 'modelos' | 'horas'>('andamento');
  useEffect(() => {
    if (abrirProcessoId) setSecao('andamento');
  }, [abrirProcessoId]);
  return (
    <div className="miolo prc">
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label="流程">
          <button type="button" role="tab" aria-selected={secao === 'andamento'} className={secao === 'andamento' ? 'active' : ''} onClick={() => setSecao('andamento')}>进行中</button>
          <button type="button" role="tab" aria-selected={secao === 'modelos'} className={secao === 'modelos' ? 'active' : ''} onClick={() => setSecao('modelos')}><Layers size={14} /> 模板</button>
          <button type="button" role="tab" aria-selected={secao === 'horas'} className={secao === 'horas' ? 'active' : ''} onClick={() => setSecao('horas')}><Clock size={14} /> 工时</button>
        </div>
      </div>
      {secao === 'andamento' ? <Andamento abrirCliente={abrirCliente} abrirProcessoId={abrirProcessoId} onAbriuProcesso={onAbriuProcesso} /> : secao === 'horas' ? <HorasModule /> : <Modelos products={products} />}
    </div>
  );
}

function Andamento({ abrirCliente, abrirProcessoId, onAbriuProcesso }: { abrirCliente: (id: string) => void; abrirProcessoId?: string | null; onAbriuProcesso?: () => void }) {
  const [lista, setLista] = useState<ProcessoResumo[] | null>(null);
  const [erro, setErro] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [resp, setResp] = useState('');
  const [aberto, setAberto] = useState<string | null>(abrirProcessoId || null);
  useEffect(() => {
    if (!abrirProcessoId) return;
    setAberto(abrirProcessoId);
    onAbriuProcesso?.();
  }, [abrirProcessoId, onAbriuProcesso]);

  const carregar = useCallback(async () => {
    try {
      setLista((await chamar<{ processos: ProcessoResumo[] }>('/api/processos')).processos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todos: 0, travados: 0, atrasado: 0, em_risco: 0, pausado: 0, em_dia: 0 };
    for (const p of lista || []) {
      c.todos += 1;
      c[p.saude] = (c[p.saude] || 0) + 1;
      if (p.travas.length) c.travados += 1;
    }
    return c;
  }, [lista]);
  const responsaveis = useMemo(() => [...new Map((lista || []).filter((p) => p.responsavelId).map((p) => [p.responsavelId!, p.responsavel])).entries()], [lista]);
  const visiveis = (lista || [])
    .filter((p) => filtro === 'todos' || (filtro === 'travados' ? p.travas.length > 0 : p.saude === filtro))
    .filter((p) => !resp || p.responsavelId === resp)
    .sort((a, b) => ['atrasado', 'em_risco', 'pausado', 'em_dia'].indexOf(a.saude) - ['atrasado', 'em_risco', 'pausado', 'em_dia'].indexOf(b.saude));
  const travas = (lista || []).flatMap((p) => p.travas.map((t) => ({ ...t, cliente: p.cliente, clienteId: p.clienteId }))).sort((a, b) => b.dias - a.dias);

  if (!lista) return <p className="cab-vazio">{erro || '加载中…'}</p>;

  const FILTROS: { id: Filtro; nome: string }[] = [
    { id: 'todos', nome: '全部' },
    { id: 'atrasado', nome: '已逾期' },
    { id: 'em_risco', nome: '有风险' },
    { id: 'travados', nome: '已阻塞' },
    { id: 'pausado', nome: '已暂停' },
    { id: 'em_dia', nome: '正常' },
  ];

  return (
    <div className="prc-corpo">
      <KpiGrade>
        {([
          { id: 'todos', nome: '进行中的流程', icon: Workflow, tom: undefined },
          { id: 'em_dia', nome: '正常', icon: Activity, tom: undefined },
          { id: 'em_risco', nome: '有风险', icon: ShieldAlert, tom: 'alerta' },
          { id: 'atrasado', nome: '已逾期', icon: Clock3, tom: 'erro' },
          { id: 'travados', nome: '已阻塞', icon: Lock, tom: 'roxo' },
          { id: 'pausado', nome: '已暂停', icon: PauseCircle, tom: undefined },
        ] as const).map((f) => (
          <Kpi
            key={f.id}
            icon={f.icon}
            tom={contagem[f.id] ? f.tom : undefined}
            rotulo={f.nome}
            valor={contagem[f.id] || 0}
            sub={f.id === 'todos' ? `${lista.length ? Math.round(((contagem.em_dia || 0) / lista.length) * 100) : 0}% 按时` : undefined}
            sel={filtro === f.id && f.id !== 'todos'}
            onClick={() => setFiltro(filtro === f.id ? 'todos' : f.id)}
          />
        ))}
      </KpiGrade>

      {travas.length > 0 && (
        <Painel icon={Lock} titulo="阻塞位置" sub={`${travas.length} 项阻塞正在拖慢交付`}>
          <div className="prc-travas-grade">
            {travas.slice(0, 6).map((t) => (
              <button type="button" key={`${t.processoId}-${t.etapaId}`} className="prc-trava" onClick={() => setAberto(t.processoId)}>
                <span className="prc-trava-topo">
                  <Avatar nome={t.cliente} tamanho={30} />
                  <span>
                    <strong>{t.cliente}</strong>
                    <small>{t.processo} › {t.etapa}</small>
                  </span>
                  {t.dias > 0 && <em className="num">{t.dias}天</em>}
                </span>
                <span className="prc-trava-motivo"><b>{t.tipoNome}</b> {t.motivo}</span>
              </button>
            ))}
          </div>
        </Painel>
      )}

      <Painel
        icon={Workflow}
        titulo={`${FILTROS.find((f) => f.id === filtro)?.nome} · ${visiveis.length}`}
        sub="每一行是一个流程，每一根条是一个阶段。点击打开。"
        acoes={
          responsaveis.length > 0 ? (
            <select className="input prc-resp" value={resp} onChange={(e) => setResp(e.target.value)} aria-label="按负责人筛选">
              <option value="">全部负责人</option>
              {responsaveis.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
            </select>
          ) : undefined
        }
      >
        {visiveis.length ? (
          <Gantt processos={visiveis} abrir={setAberto} />
        ) : (
          <p className="cab-vazio">{lista.length ? '此筛选下暂无内容。' : '暂无进行中的流程。合同被接受时（关联了模板的商品）或客户的操作标签页中会生成流程。'}</p>
        )}
      </Painel>

      {aberto && <ProcessoPainel key={aberto} processoId={aberto} onFechar={() => setAberto(null)} onMudou={carregar} abrirProcesso={setAberto} />}
    </div>
  );
}

type EtapaRascunho = EtapaDeModelo & { _k: string };
type Rascunho = Partial<Omit<Modelo, 'etapas'>> & { etapas: EtapaRascunho[]; produtosIds: string[] };

const etapaVazia = (): EtapaRascunho => ({ _k: Math.random().toString(36).slice(2), nome: '', duracao_dias: 3, paralela: false, entregaveis: [] });

function Modelos({ products }: { products: ProductItem[] }) {
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [montando, setMontando] = useState(false);
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setModelos((await chamar<{ modelos: Modelo[] }>('/api/processos/modelos?arquivados=1')).modelos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const abrir = (m?: Modelo) =>
    setEditando(
      m
        ? { ...m, etapas: m.etapas.map((e) => ({ ...e, _k: Math.random().toString(36).slice(2) })), produtosIds: m.produtos.map((p) => p.id) }
        : { nome: '', descricao: '', dias_uteis: true, etapas: [etapaVazia()], produtosIds: [] }
    );

  const salvar = async (arquivar?: boolean) => {
    if (!editando) return;
    setOcupado(true);
    setErro('');
    setOk('');
    try {
      const corpo = {
        nome: editando.nome,
        descricao: editando.descricao,
        dias_uteis: editando.dias_uteis,
        arquivado: arquivar ?? editando.arquivado,
        produtos: editando.produtosIds,
        etapas: editando.etapas.map(({ _k, ...e }) => e),
      };
      const m = editando.id ? await chamar<Modelo>(`/api/processos/modelos/${editando.id}`, { method: 'PUT', body: corpo }) : await chamar<Modelo>('/api/processos/modelos', { method: 'POST', body: corpo });
      await carregar();
      if (arquivar) setEditando(null);
      else {
        abrir(m);
        setOk(editando.id ? `已保存（版本 ${m.versao}）。已打开的流程保持不变。` : '模板已创建。');
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : '无法保存。');
    } finally {
      setOcupado(false);
    }
  };

  if (!modelos) return <p className="cab-vazio">{erro || '加载中…'}</p>;

  if (editando) {
    const set = (patch: Partial<typeof editando>) => setEditando({ ...editando, ...patch });
    const setEtapa = (i: number, patch: Partial<EtapaDeModelo>) => set({ etapas: editando.etapas.map((e, k) => (k === i ? { ...e, ...patch } : e)) });
    const mover = (i: number, d: number) => {
      const l = [...editando.etapas];
      if (i + d < 0 || i + d >= l.length) return;
      [l[i], l[i + d]] = [l[i + d], l[i]];
      if (l[0]) l[0] = { ...l[0], paralela: false };
      set({ etapas: l });
    };
    const total = editando.etapas.reduce((s, e, i) => (e.paralela && i > 0 ? s : s + Number(e.duracao_dias || 0)), 0);
    return (
      <div className="prc-corpo">
        <section className="cab-bloco prc-editor">
          <div className="cab-cabeca">
            <h3>{editando.id ? `模板：${editando.nome}` : '新建模板'}</h3>
            <button type="button" className="btn" onClick={() => setEditando(null)}>返回</button>
          </div>
          {editando.versaoAntiga ? <p className="pp-alerta"><AlertTriangle size={14} /> {editando.versaoAntiga} 个已打开的流程使用的是此模板的旧版本。在此修改不会影响它们。</p> : null}
          <div className="pn-grade">
            <label className="pn-campo pn-largo"><span>名称（贵公司惯用的叫法）</span><input className="input" value={editando.nome || ''} onChange={(e) => set({ nome: e.target.value })} placeholder="例如：网站项目、正畸治疗、装修工程" /></label>
            <label className="pn-campo pn-largo"><span>描述</span><input className="input" value={editando.descricao || ''} onChange={(e) => set({ descricao: e.target.value })} /></label>
            <label className="pp-check pn-largo"><input type="checkbox" checked={editando.dias_uteis !== false} onChange={(e) => set({ dias_uteis: e.target.checked })} /> 期限按工作日计算（跳过周末和法定节假日）</label>
          </div>

          <ol className="prc-etapas">
            {editando.etapas.map((e, i) => (
              <li key={e._k}>
                <span className="prc-n mono">{i + 1}</span>
                <input className="input" aria-label="阶段名称" value={e.nome} placeholder="阶段名称" onChange={(ev) => setEtapa(i, { nome: ev.target.value })} />
                <label className="prc-dias"><input className="input" type="number" min={0} max={3650} aria-label="天数" value={e.duracao_dias} onChange={(ev) => setEtapa(i, { duracao_dias: Number(ev.target.value) })} /> 天</label>
                {i > 0 ? <label className="pp-check"><input type="checkbox" checked={Boolean(e.paralela)} onChange={(ev) => setEtapa(i, { paralela: ev.target.checked })} /> 与上一阶段并行</label> : <span aria-hidden />}
                <input
                  className="input prc-ent"
                  aria-label="交付物"
                  placeholder="交付物（用逗号分隔）"
                  defaultValue={e.entregaveis.map((x) => x.nome).join(', ')}
                  onBlur={(ev) => setEtapa(i, { entregaveis: ev.target.value.split(',').map((x) => x.trim()).filter(Boolean).map((nome) => ({ nome, obrigatorio: true })) })}
                />
                <span className="prc-botoes">
                  <button type="button" className="btn pp-icone" aria-label="上移" onClick={() => mover(i, -1)}><ArrowUp size={14} /></button>
                  <button type="button" className="btn pp-icone" aria-label="下移" onClick={() => mover(i, 1)}><ArrowDown size={14} /></button>
                  <button type="button" className="btn pp-icone" aria-label="移除阶段" onClick={() => set({ etapas: editando.etapas.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
                </span>
              </li>
            ))}
          </ol>
          <div className="pn-acoes prc-acoes-etapas">
            <span className="prc-total">约 {total} 个{editando.dias_uteis !== false ? '工作日' : '自然日'}（从开始到结束）</span>
            <button type="button" className="btn" onClick={() => set({ etapas: [...editando.etapas, etapaVazia()] })}><Plus size={14} /> 阶段</button>
          </div>

          {products.length > 0 && (
            <div className="prc-produtos">
              <small>当合同包含以下商品时自动创建此流程：</small>
              <div>
                {products.map((p) => (
                  <label key={p.id} className="pp-check">
                    <input type="checkbox" checked={editando.produtosIds.includes(p.id)} onChange={(e) => set({ produtosIds: e.target.checked ? [...editando.produtosIds, p.id] : editando.produtosIds.filter((x) => x !== p.id) })} />
                    {p.name}
                  </label>
                ))}
              </div>
            </div>
          )}

          {editando.id ? <PosVendaDoModelo modeloId={editando.id} /> : <p className="ng-nota">保存模板后即可配置售后。</p>}
          {(erro || ok) && <p className={erro ? 'proposal-error' : 'pn-ok'} role={erro ? 'alert' : 'status'}>{erro || ok}</p>}
          <div className="pn-acoes">
            {editando.id && !editando.arquivado && <button type="button" className="btn btn-quieto" disabled={ocupado} onClick={() => salvar(true)}><Archive size={14} /> 归档</button>}
            {editando.arquivado && <button type="button" className="btn" disabled={ocupado} onClick={() => salvar(false)}>取消归档</button>}
            <button type="button" className="btn btn-acao" disabled={ocupado} onClick={() => salvar()}><Save size={14} /> 保存模板</button>
          </div>
        </section>
      </div>
    );
  }

  const ativos = modelos.filter((m) => !m.arquivado);
  const arquivados = modelos.filter((m) => m.arquivado);
  return (
    <div className="prc-corpo">
      <div className="prc-mod-topo">
        <span className="prc-mod-conta"><b className="num">{ativos.length}</b> 个模板 · <b className="num">{ativos.reduce((t, m) => t + m.emUso, 0)}</b> 个流程运行中</span>
        <div className="prc-botoes-topo">
          {!montando && <button type="button" className="btn" onClick={() => setMontando(true)}><Wand2 size={14} /> 用 AI 生成</button>}
          <button type="button" className="btn btn-acao" onClick={() => abrir()}><Plus size={14} /> 新建模板</button>
        </div>
      </div>
      {montando && <MontarComIA onCriou={carregar} onFechar={() => setMontando(false)} />}
      {!ativos.length && <p className="cab-vazio">暂无模板。按贵公司的工作方式创建第一个模板及其阶段。</p>}
      <div className="prc-modelos">
        {ativos.map((m) => (
          <button type="button" key={m.id} className="prc-modelo" onClick={() => abrir(m)}>
            <span className="prc-mod-cab">
              <strong>{m.nome}</strong>
              <span className="k-pil">v{m.versao}</span>
            </span>
            <small>{m.etapas.length} 个阶段 · 约 {m.etapas.filter((e, i) => i === 0 || !e.paralela).reduce((t, e) => t + (Number(e.duracao_dias) || 0), 0)} {m.dias_uteis ? '个工作日' : '个自然日'}</small>
            <span className="prc-mod-barra" aria-hidden>
              {m.etapas.map((e, i) => <i key={i} style={{ flexGrow: Math.max(1, Number(e.duracao_dias) || 1) }} />)}
            </span>
            <span className="prc-mod-etapas">
              {m.etapas.map((e, i) => (
                <span key={i} className="prc-mod-etapa"><b className="num">{i + 1}</b>{e.nome}</span>
              ))}
            </span>
            <span className="prc-mod-pe">
              <span><b className="num">{m.emUso}</b> 使用中</span>
              {m.produtos.length > 0 && <span className="prc-mod-prod">随以下商品开启：{m.produtos.map((p) => p.name).join(', ')}</span>}
            </span>
          </button>
        ))}
      </div>
      {arquivados.length > 0 && (
        <p className="cab-vazio">已归档：{arquivados.map((m) => <button key={m.id} type="button" className="pp-link" onClick={() => abrir(m)}>{m.nome}</button>)}</p>
      )}
    </div>
  );
}
