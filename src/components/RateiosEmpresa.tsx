// Custos da empresa divididos entre as unidades (R18). Fica recolhido embaixo do Financeiro da
// Central; só aparece para quem define (dono ou quem cuida da empresa inteira).
import { useEffect, useState } from 'react';
import { Pencil, Plus, Split, Trash2 } from 'lucide-react';
import { chamarRede } from '../lib/rede';
import { reais } from './FinanceiroRede';

type Rateio = { id: string; empresaId: string; nome: string; valorMensal: number; criterio: 'igual' | 'receita' | 'percentual'; unidades: string[]; percentuais: Record<string, number> };
type Empresa = { id: string; nome: string; cor: string; unidades: { id: string; nome: string }[]; rateios: Rateio[] };
type Form = { id?: string; empresaId: string; nome: string; valorMensal: string; criterio: Rateio['criterio']; unidades: string[]; percentuais: Record<string, string> };

const CRITERIOS: { id: Rateio['criterio']; nome: string; ajuda: string }[] = [
  { id: 'igual', nome: '平均分摊', ajuda: '每个门店支付相同份额' },
  { id: 'receita', nome: '按收入分摊', ajuda: '期间收款更多的门店支付更多' },
  { id: 'percentual', nome: '固定比例', ajuda: '由你设定每个门店的份额' },
];

export function RateiosEmpresa({ empresaFiltro, onMudou }: { empresaFiltro: string; onMudou: () => void }) {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [aberto, setAberto] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [remover, setRemover] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = () =>
    fetch('/api/rede/rateios')
      .then((r) => (r.ok ? r.json() : { empresas: [] }))
      .then((j) => setEmpresas(j.empresas || []))
      .catch(() => setEmpresas([]));
  useEffect(() => {
    void carregar();
  }, []);

  if (!empresas || !empresas.length) return null;
  const visiveis = empresas.filter((e) => !empresaFiltro || e.id === empresaFiltro);
  const todos = visiveis.flatMap((e) => e.rateios);
  const porMes = todos.reduce((a, r) => a + r.valorMensal, 0);
  const nomeUn = (e: Empresa, id: string) => e.unidades.find((u) => u.id === id)?.nome || '?';

  const novo = (e: Empresa): Form => ({ empresaId: e.id, nome: '', valorMensal: '', criterio: 'igual', unidades: [], percentuais: {} });
  const editar = (r: Rateio): Form => ({ id: r.id, empresaId: r.empresaId, nome: r.nome, valorMensal: String(r.valorMensal).replace('.', ','), criterio: r.criterio, unidades: r.unidades, percentuais: Object.fromEntries(Object.entries(r.percentuais).map(([k, v]) => [k, String(v)])) });

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form) return;
    setOcupado(true);
    setErro('');
    try {
      const corpo = {
        empresaId: form.empresaId,
        nome: form.nome,
        valorMensal: Number(form.valorMensal.replace(/\./g, '').replace(',', '.')),
        criterio: form.criterio,
        unidades: form.unidades,
        percentuais: Object.fromEntries(Object.entries(form.percentuais).map(([k, v]) => [k, Number(String(v).replace(',', '.')) || 0])),
      };
      if (form.id) await chamarRede(`/api/rede/rateios/${form.id}`, 'PATCH', corpo);
      else await chamarRede('/api/rede/rateios', 'POST', corpo);
      setForm(null);
      await carregar();
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : '保存失败。');
    } finally {
      setOcupado(false);
    }
  };
  const apagar = async (id: string) => {
    setOcupado(true);
    try {
      await chamarRede(`/api/rede/rateios/${id}`, 'DELETE');
      setRemover(null);
      await carregar();
      onMudou();
    } catch (e) {
      setErro(e instanceof Error ? e.message : '删除失败。');
    } finally {
      setOcupado(false);
    }
  };

  const empresaDoForm = form ? empresas.find((e) => e.id === form.empresaId) : null;
  const participam = empresaDoForm ? (form!.unidades.length ? form!.unidades : empresaDoForm.unidades.map((u) => u.id)) : [];
  const somaPct = participam.reduce((a, u) => a + (Number(String(form?.percentuais[u] ?? '').replace(',', '.')) || 0), 0);

  return (
    <section className="ct-painel rt" aria-label="企业成本在各门店间的分摊">
      <button type="button" className="rt-cab" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        <span className="ci-redondo ci-redondo-claro" aria-hidden>
          <Split size={15} />
        </span>
        <span className="rt-tit">
          <strong>企业成本（分摊）</strong>
          <small>{todos.length ? `${todos.length} ${todos.length === 1 ? '项成本' : '项成本'} · ${reais(porMes)} 每月，已从各门店的“结余”中扣除` : '总部租金、会计、系统… 按门店分摊'}</small>
        </span>
        <span className="rt-abrir">{aberto ? '关闭' : todos.length ? '查看并修改' : '登记'}</span>
      </button>

      {aberto && (
        <div className="rt-corpo">
          {visiveis.map((e) => (
            <div key={e.id} className="rt-empresa">
              {visiveis.length > 1 && (
                <h4>
                  <i style={{ background: e.cor }} aria-hidden /> {e.nome}
                </h4>
              )}
              {e.rateios.map((r) =>
                form?.id === r.id ? null : (
                  <div key={r.id} className="rt-linha">
                    <span className="rt-nome">
                      <strong>{r.nome}</strong>
                      <small>
                        {CRITERIOS.find((c) => c.id === r.criterio)?.nome}
                        {' · '}
                        {r.criterio === 'percentual'
                          ? Object.entries(r.percentuais)
                              .map(([u, p]) => `${nomeUn(e, u)} ${p}%`)
                              .join(', ')
                          : r.unidades.length
                            ? r.unidades.map((u) => nomeUn(e, u)).join(', ')
                            : '全部门店'}
                      </small>
                    </span>
                    <b className="num">{reais(r.valorMensal)}/月</b>
                    {remover === r.id ? (
                      <span className="rt-acoes">
                        <button type="button" className="pg-btn" onClick={() => setRemover(null)}>
                          保留
                        </button>
                        <button type="button" className="pg-btn is-perigo" disabled={ocupado} onClick={() => apagar(r.id)}>
                          删除
                        </button>
                      </span>
                    ) : (
                      <span className="rt-acoes">
                        <button type="button" className="pg-icone" aria-label={`编辑 ${r.nome}`} onClick={() => (setForm(editar(r)), setErro(''))}>
                          <Pencil size={14} />
                        </button>
                        <button type="button" className="pg-icone" aria-label={`删除 ${r.nome}`} onClick={() => setRemover(r.id)}>
                          <Trash2 size={14} />
                        </button>
                      </span>
                    )}
                  </div>
                )
              )}
              {!form && (
                <button type="button" className="pg-btn is-quieto rt-novo" onClick={() => (setForm(novo(e)), setErro(''))}>
                  <Plus size={14} /> 新建成本{visiveis.length > 1 ? `（${e.nome}）` : ''}
                </button>
              )}
            </div>
          ))}

          {form && empresaDoForm && (
            <form className="rt-form" onSubmit={salvar}>
              <div className="rt-campos">
                <label>
                  <span>成本名称</span>
                  <input className="input" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} placeholder="总部租金" maxLength={80} autoFocus />
                </label>
                <label>
                  <span>每月金额（¥）</span>
                  <input className="input num" inputMode="decimal" value={form.valorMensal} onChange={(e) => setForm({ ...form, valorMensal: e.target.value })} placeholder="3,000.00" />
                </label>
              </div>
              <div className="rt-criterio" role="radiogroup" aria-label="分摊方式">
                {CRITERIOS.map((c) => (
                  <button key={c.id} type="button" role="radio" aria-checked={form.criterio === c.id} className={form.criterio === c.id ? 'is-on' : ''} onClick={() => setForm({ ...form, criterio: c.id })}>
                    <strong>{c.nome}</strong>
                    <small>{c.ajuda}</small>
                  </button>
                ))}
              </div>
              <fieldset className="rt-unidades">
                <legend>参与门店{form.unidades.length ? '' : '（未勾选则全部参与）'}</legend>
                {empresaDoForm.unidades.map((u) => {
                  const marcada = form.unidades.includes(u.id);
                  return (
                    <label key={u.id} className={`rt-un ${participam.includes(u.id) ? 'is-dentro' : ''}`}>
                      <input type="checkbox" checked={marcada} onChange={() => setForm({ ...form, unidades: marcada ? form.unidades.filter((x) => x !== u.id) : [...form.unidades, u.id] })} />
                      <span>{u.nome}</span>
                      {form.criterio === 'percentual' && participam.includes(u.id) && (
                        <input
                          className="input num rt-pct"
                          inputMode="decimal"
                          aria-label={`${u.nome} 的比例`}
                          value={form.percentuais[u.id] ?? ''}
                          onChange={(e) => setForm({ ...form, percentuais: { ...form.percentuais, [u.id]: e.target.value } })}
                          placeholder="%"
                        />
                      )}
                    </label>
                  );
                })}
                {form.criterio === 'percentual' && <small className={`rt-soma ${Math.abs(somaPct - 100) > 0.01 ? 'is-erro' : ''}`}>合计：{somaPct.toLocaleString('zh-CN')}%（共 100%）</small>}
              </fieldset>
              {erro && (
                <p className="proposal-error" role="alert">
                  {erro}
                </p>
              )}
              <div className="pg-form-acoes">
                <button type="button" className="pg-btn" onClick={() => setForm(null)}>
                  取消
                </button>
                <button type="submit" className="pg-btn is-primario" disabled={ocupado}>
                  {form.id ? '保存' : '登记成本'}
                </button>
              </div>
            </form>
          )}
          {erro && !form && (
            <p className="proposal-error" role="alert">
              {erro}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
