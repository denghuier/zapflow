import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEu, type Unidade } from '../lib/rede';

type Registro = {
  seq: number;
  em: string;
  tipo: 'escrita' | 'leitura' | 'acesso_negado' | 'login';
  user_id: string | null;
  user_nome: string | null;
  unidade_id: string | null;
  modulo: string | null;
  acao: string | null;
  metodo: string | null;
  caminho: string | null;
  status: number | null;
  entidade: string | null;
  entidade_id: string | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  detalhe: Record<string, unknown> | null;
  ip: string | null;
};

const POR_PAGINA = 25;
const TIPOS: Record<Registro['tipo'], string> = { escrita: '修改', leitura: '敏感读取', acesso_negado: '拒绝访问', login: '登录' };
const VERBO: Record<string, string> = { POST: '创建了', PATCH: '修改了', PUT: '修改了', DELETE: '删除了', GET: '打开了' };
const EVENTO_LOGIN: Record<string, string> = {
  login_ok: '登录了系统',
  login_fail: '密码输错了',
  logout: '退出了系统',
  setup_ok: '创建了所有者账号',
  password_change_ok: '修改了密码',
};

const ACAO: Record<string, string> = { ver: '查看', criar: '创建', editar: '编辑', apagar: '删除', exportar: '导出', conectar_whatsapp: '连接 WhatsApp' };

/** Nome legível do que foi mexido: "o cliente Ana", "um pedido". Nunca o caminho da API. */
function oQue(r: Registro) {
  const d = r.depois || r.antes;
  const nome = d && (d.name || d.nome || d.title || d.titulo);
  if (r.entidade) return nome ? `${r.entidade}“${String(nome)}”` : `一个${r.entidade}`;
  return null;
}

function frase(r: Registro, nomeModulo: (id: string | null) => string) {
  const c = r.caminho || '';
  if (r.tipo === 'login') return EVENTO_LOGIN[r.acao || ''] || '进行了登录操作';
  if (r.tipo === 'acesso_negado') return `尝试在 ${nomeModulo(r.modulo)} 中${ACAO[r.acao || ''] || '打开'}，但被拦截`;
  if (r.tipo === 'leitura') {
    if (/\/360$/.test(c)) return '打开了客户的完整档案';
    if (/\/messages$/.test(c)) return '打开了一个对话';
    if (/auditoria\.csv$/.test(c)) return '下载了 CSV 格式的审计记录';
    if (/\.csv$/.test(c)) return `导出了 ${nomeModulo(r.modulo)} 的数据`;
    if (/\/exportar$/.test(c)) return '下载了门店的完整备份';
    if (/auditoria\/verificar$/.test(c)) return '校验了审计记录的完整性';
    return `查询了 ${nomeModulo(r.modulo)}`;
  }
  const verbo = VERBO[r.metodo || ''] || '改动了';
  return `${verbo} ${oQue(r) || `${nomeModulo(r.modulo)} 中的内容`}`;
}

/** Só os campos que mudaram entre o antes e o depois. */
function diferencas(antes: Record<string, unknown> | null, depois: Record<string, unknown> | null) {
  const chaves = new Set([...Object.keys(antes || {}), ...Object.keys(depois || {})]);
  return [...chaves]
    .filter((k) => !/updated_at|atualizado_em/.test(k) && JSON.stringify(antes?.[k]) !== JSON.stringify(depois?.[k]))
    .map((k) => ({ campo: k, de: antes?.[k], para: depois?.[k] }));
}
const mostrar = (v: unknown) => (v === undefined || v === null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function AuditoriaRede({ pessoas, unidades, unidadeFixa }: { pessoas: { id: string; nome: string }[]; unidades: Unidade[]; unidadeFixa?: string }) {
  const eu = useEu();
  const [filtro, setFiltro] = useState({ userId: '', unidadeId: unidadeFixa || '', tipo: '', de: '', ate: '', busca: '' });
  const [itens, setItens] = useState<Registro[]>([]);
  const [proximo, setProximo] = useState<number | null>(null);
  // Paginação por cursor: cada página guarda o "antes de" que a abriu.
  const [cursores, setCursores] = useState<(number | null)[]>([null]);
  const pagina = cursores.length;
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState<number | null>(null);
  const [corrente, setCorrente] = useState<null | { integra: boolean; total: number; quebradoEm?: number }>(null);

  const consulta = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filtro, ...extra })) if (v) q.set(k, v);
    return q.toString();
  };

  async function buscar(antesDe: number | null) {
    setCarregando(true);
    setErro('');
    setAberto(null);
    try {
      const r = await fetch(`/api/rede/auditoria?${consulta({ limite: String(POR_PAGINA), ...(antesDe ? { antesDe: String(antesDe) } : {}) })}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '无法加载审计记录。');
      setItens(j.itens);
      setProximo(j.proximo);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }
  const irPara = (lista: (number | null)[]) => {
    setCursores(lista);
    buscar(lista[lista.length - 1]);
  };

  useEffect(() => {
    irPara([null]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro]);

  async function verificar() {
    const r = await fetch('/api/rede/auditoria/verificar');
    if (r.ok) setCorrente(await r.json());
  }

  const nomeModulo = (id: string | null) => {
    if (id === 'rede') return '连锁网络';
    return eu.catalogo?.modulos.find((m) => m.id === id)?.nome || '系统';
  };
  const nomeUnidade = (id: string | null) => (id ? unidades.find((u) => u.id === id)?.nome || id : '—');
  const campo = (k: keyof typeof filtro) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFiltro({ ...filtro, [k]: e.target.value });

  return (
    <div className="pg-corpo">
      <div className="pg-barra">
        <label className="pg-busca">
          <Search size={14} aria-hidden />
          <input type="search" value={filtro.busca} placeholder="按名称、ID 或路径搜索" onChange={campo('busca')} />
        </label>
        <select className="pg-select" value={filtro.userId} onChange={campo('userId')} aria-label="成员">
          <option value="">全部成员</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <select hidden={Boolean(unidadeFixa)} className="pg-select" value={filtro.unidadeId} onChange={campo('unidadeId')} aria-label="门店">
          <option value="">全部门店</option>
          {unidades.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nome}
            </option>
          ))}
        </select>
        <select className="pg-select" value={filtro.tipo} onChange={campo('tipo')} aria-label="类型">
          <option value="">全部类型</option>
          {Object.entries(TIPOS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label className="pg-data">
          <span>从</span>
          <input type="date" value={filtro.de} onChange={campo('de')} />
        </label>
        <label className="pg-data">
          <span>至</span>
          <input type="date" value={filtro.ate} onChange={campo('ate')} />
        </label>
        <span className="pg-barra-fim">
          {eu.dono && (
            <button className="pg-btn is-quieto" type="button" onClick={verificar} title="检查是否有记录在系统外被篡改">
              <ShieldCheck size={15} /> 校验
            </button>
          )}
          <a className="pg-btn is-quieto" href={`/api/rede/auditoria.csv?${consulta()}`}>
            <Download size={15} /> CSV
          </a>
        </span>
      </div>

      {corrente && (
        <div className={`aud-corrente ${corrente.integra ? 'ok' : 'quebrada'}`} role="status">
          {corrente.integra ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}
          {corrente.integra
            ? `记录链完整：已校验 ${corrente.total.toLocaleString('zh-CN')} 条记录，均未被篡改。`
            : `记录链在第 ${corrente.quebradoEm} 条处断裂：从该处起有内容被系统外篡改。`}
        </div>
      )}

      {erro && (
        <div className="rede-erro" role="alert">
          {erro}
        </div>
      )}

      {!itens.length && !carregando ? (
        <div className="pg-vazio">此筛选条件下没有记录。</div>
      ) : (
        <div className={`pg-tabela is-auditoria ${carregando ? 'is-carregando' : ''}`} role="table" aria-label="审计记录">
          <div className="pg-linha is-cabeca" role="row">
            <span role="columnheader">时间</span>
            <span role="columnheader">类型</span>
            <span role="columnheader">发生了什么</span>
            <span role="columnheader">门店</span>
            <span role="columnheader" className="pg-sr">详情</span>
          </div>
          {itens.map((r) => {
            const mudancas = r.antes || r.depois ? diferencas(r.antes, r.depois) : [];
            const temDetalhe = mudancas.length > 0 || r.detalhe;
            return (
              <React.Fragment key={r.seq}>
                <div className={`pg-linha aud-${r.tipo}`} role="row">
                  <span role="cell" className="pg-mudo num">
                    <time dateTime={r.em}>{new Date(r.em).toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
                  </span>
                  <span role="cell">
                    <span className={`pg-tipo is-${r.tipo}`}>{TIPOS[r.tipo] || r.tipo}</span>
                  </span>
                  <span role="cell" className="pg-frase">
                    <strong>{r.user_nome || '未登录者'}</strong> {frase(r, nomeModulo)}
                  </span>
                  <span role="cell" className="pg-mudo">{nomeUnidade(r.unidade_id)}</span>
                  <span role="cell" className="pg-acoes">
                    {temDetalhe && (
                      <button className="pg-btn is-quieto" type="button" aria-expanded={aberto === r.seq} onClick={() => setAberto(aberto === r.seq ? null : r.seq)}>
                        {aberto === r.seq ? '关闭' : '查看'}
                      </button>
                    )}
                  </span>
                </div>
                {aberto === r.seq && (
                  <div className="aud-detalhe">
                    {mudancas.length > 0 && (
                      <table className="aud-diff">
                        <thead>
                          <tr>
                            <th scope="col">字段</th>
                            <th scope="col">之前</th>
                            <th scope="col">之后</th>
                          </tr>
                        </thead>
                        <tbody>
                          {mudancas.map((m) => (
                            <tr key={m.campo}>
                              <th scope="row" className="mono">
                                {m.campo}
                              </th>
                              <td>{mostrar(m.de)}</td>
                              <td>{mostrar(m.para)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {r.detalhe && <pre className="aud-json mono">{JSON.stringify(r.detalhe, null, 2)}</pre>}
                    <div className="aud-meta mono">
                      第 {r.seq} 条 · {r.metodo} {r.caminho} · {r.status ?? '—'} · IP {r.ip || '—'}
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      <nav className="pg-paginas" aria-label="审计分页">
        <span className="pg-mudo">
          第 {pagina} 页 · {itens.length ? `${(pagina - 1) * POR_PAGINA + 1}–${(pagina - 1) * POR_PAGINA + itens.length}` : '0'} 条记录
        </span>
        <button className="pg-btn" type="button" disabled={pagina === 1 || carregando} onClick={() => irPara([null])}>
          首页
        </button>
        <button className="pg-btn" type="button" disabled={pagina === 1 || carregando} onClick={() => irPara(cursores.slice(0, -1))}>
          <ChevronLeft size={15} /> 上一页
        </button>
        <button className="pg-btn" type="button" disabled={!proximo || carregando} onClick={() => proximo && irPara([...cursores, proximo])}>
          下一页 <ChevronRight size={15} />
        </button>
      </nav>
    </div>
  );
}
