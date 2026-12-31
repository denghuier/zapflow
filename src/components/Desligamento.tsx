// Desligar uma pessoa (R14). Abre na linha dela em Pessoas: mostra o que está na mão dela em
// cada unidade (carteira, conversas, processos) e pede para quem vai cada coisa. Só desliga
// quando tudo tem destino; o acesso cai na hora e o histórico fica guardado.
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, MessageCircle, UsersRound } from 'lucide-react';
import { chamarRede } from '../lib/rede';

type Destino = { id: string; nome: string };
type Tipo = 'carteira' | 'conversas' | 'processos';
type Un = { id: string; nome: string; carteira: number; conversas: number; processos: number; podeMexer: boolean; destinos: Record<Tipo, Destino[]> };
type Resumo = { pessoa: { id: string; nome: string }; unidades: Un[]; total: number };
type Escolhas = Record<string, Partial<Record<Tipo, string>>>;

const TIPOS: { id: Tipo; icone: React.ReactNode; um: string; varios: string }[] = [
  { id: 'carteira', icone: <UsersRound size={14} />, um: '客户池中的客户', varios: '客户池中的客户' },
  { id: 'conversas', icone: <MessageCircle size={14} />, um: '进行中的对话', varios: '进行中的对话' },
  { id: 'processos', icone: <ClipboardList size={14} />, um: '流程或阶段', varios: '流程和阶段' },
];

export function Desligamento({ pessoaId, onFeito, onCancelar }: { pessoaId: string; onFeito: (msg: string) => void; onCancelar: () => void }) {
  const [r, setR] = useState<Resumo | null>(null);
  const [erro, setErro] = useState('');
  const [esc, setEsc] = useState<Escolhas>({});
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    fetch(`/api/rede/pessoas/${pessoaId}/desligamento`)
      .then(async (x) => {
        const j = await x.json();
        if (!x.ok) throw new Error(j.error || '加载失败。');
        setR(j);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : '加载失败。'));
  }, [pessoaId]);

  // "Passar tudo para": quem pode receber alguma coisa em alguma unidade.
  const todos = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of r?.unidades || []) for (const t of TIPOS) for (const d of u.destinos[t.id]) m.set(d.id, d.nome);
    return [...m].map(([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [r]);
  const passarTudo = (id: string) => {
    if (!r || !id) return;
    const novo: Escolhas = {};
    for (const u of r.unidades) {
      novo[u.id] = {};
      for (const t of TIPOS) if (u[t.id] && u.destinos[t.id].some((d) => d.id === id)) novo[u.id][t.id] = id;
    }
    setEsc(novo);
  };

  if (!r) return <div className="pg-linha-edicao">{erro ? <p className="proposal-error" role="alert">{erro}</p> : <span className="pg-mudo">正在查看该成员名下的事项…</span>}</div>;
  const nome = r.pessoa.nome.split(' ')[0];
  const bloqueada = r.unidades.find((u) => !u.podeMexer);
  const faltando = r.unidades.some((u) => TIPOS.some((t) => u[t.id] && !esc[u.id]?.[t.id]));
  const pronto = !bloqueada && !faltando && motivo.trim().length >= 3;

  const desligar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!pronto) return;
    setOcupado(true);
    setErro('');
    try {
      const out = await chamarRede<{ feito: { carteira: number; conversas: number; processos: number }[] }>(`/api/rede/pessoas/${pessoaId}/desligar`, 'POST', { destinos: esc, motivo: motivo.trim() });
      const soma = (k: Tipo) => out.feito.reduce((s, f) => s + f[k], 0);
      const partes = [soma('carteira') && `${soma('carteira')} 位客户`, soma('conversas') && `${soma('conversas')} 个对话`, soma('processos') && `${soma('processos')} 个流程/阶段`].filter(Boolean);
      onFeito(`${r.pessoa.nome} 已离职${partes.length ? `。已移交：${partes.join('、')}` : ''}。历史记录会保留。`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '无法执行离职。');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <form className="pg-linha-edicao dsl" onSubmit={desligar}>
      <div className="dsl-cab">
        <strong>办理 {r.pessoa.nome} 的离职</strong>
        <small>{r.total ? `在收回访问权限之前，${nome} 名下的事项需要移交他人。` : `${nome} 名下没有任何事项。访问权限将立即收回，历史记录会保留。`}</small>
      </div>

      {r.unidades.length > 0 && (
        <>
          {todos.length > 1 && (
            <label className="dsl-tudo">
              <span>全部移交给</span>
              <select className="input" defaultValue="" onChange={(e) => passarTudo(e.target.value)}>
                <option value="">按项选择…</option>
                {todos.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {r.unidades.map((u) => (
            <section key={u.id} className="dsl-un">
              <h4>{u.nome}</h4>
              {!u.podeMexer ? (
                <p className="dsl-aviso">你无权管理此门店。只有所有者才能移交这里的事项。</p>
              ) : (
                TIPOS.filter((t) => u[t.id]).map((t) => (
                  <label key={t.id} className="dsl-item">
                    <span className="dsl-qtd">
                      {t.icone}
                      <b className="num">{u[t.id]}</b> {u[t.id] === 1 ? t.um : t.varios}
                    </span>
                    <select
                      className="input"
                      aria-label={`${u.nome} 的${t.varios}移交给谁`}
                      value={esc[u.id]?.[t.id] || ''}
                      onChange={(e) => setEsc({ ...esc, [u.id]: { ...esc[u.id], [t.id]: e.target.value } })}
                    >
                      <option value="">移交给谁？</option>
                      {t.id === 'conversas' && <option value="fila">退回队列</option>}
                      {u.destinos[t.id].map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                ))
              )}
            </section>
          ))}
        </>
      )}

      <label className="dsl-motivo">
        <span>原因</span>
        <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="例如：主动辞职" maxLength={500} />
      </label>
      {erro && (
        <p className="proposal-error" role="alert">
          {erro}
        </p>
      )}
      <div className="pg-form-acoes">
        <button className="pg-btn" type="button" onClick={onCancelar}>
          取消
        </button>
        <button className="pg-btn is-perigo" type="submit" disabled={!pronto || ocupado} title={bloqueada ? '有些门店你无权管理' : faltando ? '请为每项选择接收人' : motivo.trim().length < 3 ? '请填写原因' : undefined}>
          离职并收回权限
        </button>
      </div>
    </form>
  );
}
