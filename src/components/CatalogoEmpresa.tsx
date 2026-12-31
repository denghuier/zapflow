// Central › Empresa › Catálogo (R19): o catálogo da empresa e o preço em cada unidade.
// Mesmo desenho das Conexões: uma tabela item × unidade. A empresa escolhe se as unidades podem
// ter preço próprio; nome e descrição são sempre da empresa.
import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Pencil, Plus, Store, Upload } from 'lucide-react';
import { chamar } from '../lib/processos';

type Empresa = { id: string; nome: string; cor: string; unidades: number };
type Item = { id: string; nome: string; categoria: string; tipo: string; preco: number; descricao: string; ativo: boolean; unidades: Record<string, { preco: number; proprio: boolean }> };
type Un = { id: string; nome: string; produtosProprios: number; precoProprioLiberado: boolean };
type Visao = { itens: Item[]; unidades: Un[] };
type Regra = { chave: string; empresa: unknown; travado: boolean };
type Form = { id?: string; nome: string; categoria: string; preco: string; tipo: string; descricao: string };

const brl = (v: number) => v.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
const vazio: Form = { nome: '', categoria: '', preco: '', tipo: 'service', descricao: '' };

export function CatalogoEmpresa({ onToast }: { onToast: (m: string) => void }) {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [visao, setVisao] = useState<Visao | null>(null);
  const [liberado, setLiberado] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [origem, setOrigem] = useState('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    chamar<{ empresas: Empresa[] }>('/api/rede/padroes').then(
      (r) => {
        setEmpresas(r.empresas);
        setEmpresa((e) => e || r.empresas.find((x) => x.unidades > 1)?.id || r.empresas[0]?.id || '');
      },
      (e) => setErro(e instanceof Error ? e.message : '加载失败。')
    );
  }, []);
  const carregar = useCallback(async () => {
    if (!empresa) return;
    try {
      const [v, r] = await Promise.all([chamar<Visao>(`/api/rede/catalogo/${empresa}`), chamar<{ ajustes: Regra[] }>(`/api/rede/regras/${empresa}`)]);
      setVisao(v);
      setLiberado(r.ajustes.find((a) => a.chave === 'catalogo.preco_proprio')?.empresa === true);
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, [empresa]);
  useEffect(() => {
    setVisao(null);
    setForm(null);
    void carregar();
  }, [carregar]);

  const agir = async (fn: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      onToast(ok);
      await carregar();
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : '操作失败。');
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const mudarRegra = (v: boolean) =>
    agir(
      () => chamar(`/api/rede/regras/${empresa}`, { method: 'PATCH', body: { 'catalogo.preco_proprio': { valor: v, travado: true } } }),
      v ? '各门店可以为企业商品自行定价。' : '所有门店均使用企业价格。'
    );
  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!form) return;
    const corpo = { nome: form.nome, categoria: form.categoria || '通用', preco: form.preco.replace(/\./g, '').replace(',', '.'), tipo: form.tipo, descricao: form.descricao };
    const feito = await agir(
      () => (form.id ? chamar(`/api/rede/catalogo/${empresa}/${form.id}`, { method: 'PATCH', body: corpo }) : chamar(`/api/rede/catalogo/${empresa}`, { method: 'POST', body: corpo })),
      form.id ? '商品已保存，各门店已同步。' : '已在所有门店创建该商品。'
    );
    if (feito) setForm(null);
  };

  if (!empresas) return <p className="cab-vazio">{erro || '加载中…'}</p>;
  if (!empresas.length) return <p className="cab-vazio">您不负责任何企业的商品目录。该目录由企业所有者或管理者负责。</p>;
  const emp = empresas.find((e) => e.id === empresa);
  const ativos = visao?.itens.filter((i) => i.ativo) || [];
  const proprios = ativos.reduce((n, i) => n + Object.values(i.unidades).filter((u) => u.proprio).length, 0);
  const comProprios = (visao?.unidades || []).filter((u) => u.produtosProprios > 0);

  const linhaForm = (
    <tr className="ce-form-linha">
      <td colSpan={3 + (visao?.unidades.length || 0)}>
        <form className="ce-form" onSubmit={salvar}>
          <input className="input" aria-label="商品名称" placeholder="商品名称" value={form?.nome || ''} onChange={(e) => setForm({ ...form!, nome: e.target.value })} autoFocus maxLength={120} />
          <input className="input" aria-label="分类" placeholder="分类" value={form?.categoria || ''} onChange={(e) => setForm({ ...form!, categoria: e.target.value })} maxLength={60} />
          <input className="input num" aria-label="企业价格" placeholder="价格（¥）" inputMode="decimal" value={form?.preco || ''} onChange={(e) => setForm({ ...form!, preco: e.target.value })} />
          <select className="input" aria-label="类型" value={form?.tipo || 'service'} onChange={(e) => setForm({ ...form!, tipo: e.target.value })}>
            <option value="service">服务</option>
            <option value="physical">商品</option>
            <option value="digital">数字商品</option>
          </select>
          <input className="input ce-desc" aria-label="描述" placeholder="描述（会用于提案和 AI）" value={form?.descricao || ''} onChange={(e) => setForm({ ...form!, descricao: e.target.value })} maxLength={2000} />
          <span className="ce-form-acoes">
            <button type="button" className="pg-btn" onClick={() => setForm(null)}>
              取消
            </button>
            <button type="submit" className="pg-btn is-primario" disabled={ocupado}>
              {form?.id ? '保存' : '在所有门店创建'}
            </button>
          </span>
        </form>
      </td>
    </tr>
  );

  return (
    <div className="rge pz ce">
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
        <div className="pz-acoes">
          <span className="pz-resumo">
            <b className="num">{ativos.length}</b> 件企业商品，覆盖 {emp?.unidades ?? 0} 家门店
            {liberado ? (
              <>
                {' '}
                · <b className="num">{proprios}</b> 使用自定义价格
              </>
            ) : null}
          </span>
          {comProprios.length > 0 && (
            <span className="ce-trazer">
              <select className="input" aria-label="从中引入商品的门店" value={origem} onChange={(e) => setOrigem(e.target.value)}>
                <option value="">从以下门店引入商品…</option>
                {comProprios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nome} ({u.produtosProprios})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn"
                disabled={!origem || ocupado}
                onClick={async () => (await agir(() => chamar(`/api/rede/catalogo/${empresa}/trazer`, { method: 'POST', body: { unidadeId: origem } }), '已将商品引入企业商品目录。')) && setOrigem('')}
              >
                <Upload size={14} /> 引入
              </button>
            </span>
          )}
        </div>
      </div>

      <div className="ce-regra" role="radiogroup" aria-label="门店定价">
        <span>门店定价</span>
        <button type="button" role="radio" aria-checked={!liberado} className={!liberado ? 'is-on' : ''} disabled={ocupado} onClick={() => liberado && mudarRegra(false)}>
          <Building2 size={13} /> 仅使用企业价格
        </button>
        <button type="button" role="radio" aria-checked={liberado} className={liberado ? 'is-on' : ''} disabled={ocupado} onClick={() => !liberado && mudarRegra(true)}>
          <Store size={13} /> 各门店可自行定价
        </button>
        <small>名称、分类和描述始终归企业。库存和成本仍由各门店自行管理。</small>
      </div>
      {erro && (
        <p className="proposal-error" role="alert">
          {erro}
        </p>
      )}

      {!visao ? (
        <p className="cab-vazio">加载中…</p>
      ) : (
        <section className="pz-mapa" aria-label="各门店的商品价格">
          <table>
            <thead>
              <tr>
                <th>商品</th>
                <th>企业价格</th>
                {visao.unidades.map((u) => (
                  <th key={u.id}>{u.nome}</th>
                ))}
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {visao.itens.map((i) =>
                form?.id === i.id ? (
                  <React.Fragment key={i.id}>{linhaForm}</React.Fragment>
                ) : (
                  <tr key={i.id} className={i.ativo ? '' : 'ce-inativo'}>
                    <th scope="row">
                      <span className="ce-item">
                        <strong>{i.nome}</strong>
                        <small>
                          {i.categoria}
                          {i.ativo ? '' : ' · 已停用'}
                        </small>
                      </span>
                    </th>
                    <td>
                      <b className="num">{brl(i.preco)}</b>
                    </td>
                    {visao.unidades.map((u) => {
                      const p = i.unidades[u.id];
                      return (
                        <td key={u.id}>
                          {!p ? (
                            <span className="pz-sem">—</span>
                          ) : p.proprio ? (
                            <span className="pz-uso" title="该门店的自定义价格">
                              <Store size={12} aria-hidden /> <span className="num">{brl(p.preco)}</span>
                            </span>
                          ) : (
                            <span className="pz-uso is-padrao" title="使用企业价格">
                              <Building2 size={12} aria-hidden /> 企业价格
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="pz-trava-cel">
                      <span className="ce-acoes">
                        {i.ativo && (
                          <button type="button" className="pg-icone" aria-label={`编辑 ${i.nome}`} onClick={() => setForm({ id: i.id, nome: i.nome, categoria: i.categoria, preco: String(i.preco).replace('.', ','), tipo: i.tipo, descricao: i.descricao })}>
                            <Pencil size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="pg-btn is-quieto"
                          disabled={ocupado}
                          onClick={() => agir(() => chamar(`/api/rede/catalogo/${empresa}/${i.id}`, { method: 'PATCH', body: { ativo: !i.ativo } }), i.ativo ? `${i.nome} 已从门店下架。` : `${i.nome} 已重新上架到门店。`)}
                        >
                          {i.ativo ? '停用' : '重新启用'}
                        </button>
                      </span>
                    </td>
                  </tr>
                )
              )}
              {form && !form.id ? linhaForm : null}
              {!visao.itens.length && !form && (
                <tr>
                  <td colSpan={3 + visao.unidades.length} className="pz-sem">
                    暂无商品。请新建商品，或从门店引入商品。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {!form && (
            <button type="button" className="pg-btn is-quieto ce-novo" onClick={() => setForm({ ...vazio })}>
              <Plus size={14} /> 新建企业商品
            </button>
          )}
        </section>
      )}
    </div>
  );
}
