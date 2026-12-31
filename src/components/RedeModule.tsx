import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArchiveRestore, BriefcaseBusiness, Eye, Building2, Download, LogIn, Pencil, Plus, Search, UserCheck, UserPlus, UserX, UsersRound, X } from 'lucide-react';
import { Avatar, Distribuicao, Kpi, KpiGrade, Painel } from './ui/Kit';
import { Desligamento } from './Desligamento';
import { abrirUnidade, carregarEu, carregarRede, chamarRede, iniciarVerComo, useEu, useRede, type Empresa, type Unidade } from '../lib/rede';
import { EquipeCargos, useCargos, type Cargo } from './EquipeCargos';
import { IconeCargo } from './IconeCargo';
import { buscarCep, digitosDoCep, mascaraCep, podeTrocar, type EnderecoDoCep } from '../lib/cep';
import { AuditoriaRede } from './AuditoriaRede';
import { AssistentePadroes } from './ConexoesDaEmpresa';

type Props = { onToast: (msg: string) => void; secao: 'empresas' | 'pessoas' | 'cargos' | 'auditoria'; /** Dentro da unidade: só a equipe e a auditoria dela. */ soDaUnidade?: boolean };

type Pessoa = {
  id: string;
  nome: string;
  email: string;
  dono: boolean;
  ativo: boolean;
  editavel: boolean;
  acessos: Acesso[];
};
type Acesso = { tipo: 'empresa' | 'unidade'; alvoId: string; cargoId: string | null };

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
// Cores das empresas são dado (identificam cada empresa no mapa e na troca de unidade).
const CORES = ['#16a34a', '#2563eb', '#9333ea', '#ea580c', '#db2777', '#0891b2', '#ca8a04', '#475569'];

type FormUnidade = { nome: string; cep: string; endereco: string; cidade: string; uf: string; raioKm: string; copiarDe: string };
const unidadeVazia: FormUnidade = { nome: '', cep: '', endereco: '', cidade: '', uf: '', raioKm: '10', copiarDe: '' };

function CamposUnidade({ v, set, unidades, comCopia }: { v: FormUnidade; set: (v: FormUnidade) => void; unidades?: Unidade[]; comCopia?: boolean }) {
  // CEP com 8 dígitos: preenche endereço, cidade e UF (só o que está vazio ou veio do CEP anterior).
  const atual = useRef({ v, set });
  atual.current = { v, set };
  const doCep = useRef<(EnderecoDoCep & { cep: string }) | null>(null);
  const [cepAviso, setCepAviso] = useState<{ tipo: 'buscando' | 'ok' | 'erro'; texto: string } | null>(null);
  async function mudarCep(valor: string) {
    const cep = mascaraCep(valor);
    set({ ...v, cep });
    const d = digitosDoCep(cep);
    if (d.length !== 8) return setCepAviso(null);
    if (doCep.current?.cep === d) return;
    setCepAviso({ tipo: 'buscando', texto: '正在查询地址…' });
    try {
      const e = await buscarCep(d);
      const antes = doCep.current;
      doCep.current = { ...e, cep: d };
      const { v: agora, set: gravar } = atual.current;
      if (digitosDoCep(agora.cep) !== d) return;
      gravar({
        ...agora,
        endereco: e.endereco && podeTrocar(agora.endereco, antes?.endereco) ? e.endereco : agora.endereco,
        cidade: e.cidade && podeTrocar(agora.cidade, antes?.cidade) ? e.cidade : agora.cidade,
        uf: e.uf && UFS.includes(e.uf) && podeTrocar(agora.uf, antes?.uf) ? e.uf : agora.uf,
      });
      setCepAviso({ tipo: 'ok', texto: [e.cidade, e.uf].filter(Boolean).join(' / ') || '已找到邮编' });
    } catch (err) {
      setCepAviso({ tipo: 'erro', texto: err instanceof Error ? err.message : '未找到此邮编。' });
    }
  }
  return (
    <div className="rede-form-grade">
      <label className="rede-campo rede-campo-3">
        <span>门店名称</span>
        <input className="input" value={v.nome} placeholder="例如：中心店" onChange={(e) => set({ ...v, nome: e.target.value })} />
      </label>
      <label className="rede-campo">
        <span>邮编</span>
        <input className="input mono" inputMode="numeric" autoComplete="postal-code" value={v.cep} placeholder="00000-000" onChange={(e) => mudarCep(e.target.value)} />
        {cepAviso && <small className={`cli360-cep-status ${cepAviso.tipo}`} aria-live="polite">{cepAviso.texto}</small>}
      </label>
      <label className="rede-campo rede-campo-largo">
        <span>地址</span>
        <input className="input" value={v.endereco} placeholder="街道、门牌号、区" onChange={(e) => set({ ...v, endereco: e.target.value })} />
      </label>
      <label className="rede-campo rede-campo-2">
        <span>城市</span>
        <input className="input" value={v.cidade} onChange={(e) => set({ ...v, cidade: e.target.value })} />
      </label>
      <label className="rede-campo">
        <span>州</span>
        <select className="input" value={v.uf} onChange={(e) => set({ ...v, uf: e.target.value })}>
          <option value="">—</option>
          {UFS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </label>
      <label className="rede-campo">
        <span>半径（公里）</span>
        <input className="input mono" inputMode="decimal" value={v.raioKm} onChange={(e) => set({ ...v, raioKm: e.target.value })} />
      </label>
      {comCopia && unidades && (
        <label className="rede-campo rede-campo-largo">
          <span>初始配置来源</span>
          <select className="input" value={v.copiarDe} onChange={(e) => set({ ...v, copiarDe: e.target.value })}>
            <option value="">无（空白门店）</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
          <small>复制企业资料、销售漏斗阶段、智能体、流程和文档模板。不会复制密码、令牌和连接配置。</small>
        </label>
      )}
    </div>
  );
}

function corpoUnidade(v: FormUnidade) {
  return { nome: v.nome, cep: v.cep, endereco: v.endereco, cidade: v.cidade, uf: v.uf, raioKm: Number(v.raioKm.replace(',', '.')) || 10 };
}

export function RedeModule({ onToast, secao, soDaUnidade = false }: Props) {
  const rede = useRede();
  const eu = useEu();
  const { cargos, recarregar: recarregarCargos } = useCargos(soDaUnidade);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [assistente, setAssistente] = useState<{ empresaId: string; empresaNome: string; origemId: string } | null>(null);
  const [erro, setErro] = useState('');
  const [novaEmpresa, setNovaEmpresa] = useState<null | { nome: string; segmento: string; cor: string; unidade: FormUnidade }>(null);
  const [novaUnidadeEm, setNovaUnidadeEm] = useState<string>('');
  const [formUnidade, setFormUnidade] = useState<FormUnidade>(unidadeVazia);
  const [editando, setEditando] = useState<null | { id: string; v: FormUnidade }>(null);
  const [editandoEmpresa, setEditandoEmpresa] = useState<null | { id: string; nome: string; segmento: string; cor: string }>(null);
  const [novaPessoa, setNovaPessoa] = useState<null | { nome: string; email: string; senha: string; acessos: Pessoa['acessos'] }>(null);
  const [acessosDe, setAcessosDe] = useState<null | { id: string; acessos: Pessoa['acessos'] }>(null);
  const [desligarDe, setDesligarDe] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  const todasUnidades = useMemo(() => rede.empresas.flatMap((e) => e.unidades), [rede.empresas]);
  const nomeDoAlvo = (a: Pessoa['acessos'][number]) =>
    a.tipo === 'empresa' ? `${rede.empresas.find((e) => e.id === a.alvoId)?.nome || '?'} · 全部门店` : todasUnidades.find((u) => u.id === a.alvoId)?.nome || '?';

  async function recarregarPessoas() {
    const r = await fetch(`/api/rede/pessoas${soDaUnidade ? '?escopo=unidade' : ''}`);
    if (r.ok) setPessoas((await r.json()).pessoas || []);
  }

  useEffect(() => {
    carregarRede().catch(() => {});
    carregarEu().catch(() => {});
    recarregarPessoas().catch(() => {});
  }, []);

  async function agir(fn: () => Promise<unknown>, ok: string) {
    setOcupado(true);
    setErro('');
    try {
      await fn();
      await carregarRede();
      onToast(ok);
      return true;
    } catch (e) {
      setErro((e as Error).message);
      return false;
    } finally {
      setOcupado(false);
    }
  }

  if (!rede.carregado || !eu.carregado) return <div className="pg-vazio">加载中…</div>;
  // Gestor só oferece as unidades que gerencia; o dono oferece todas.
  // Dentro da unidade, a pessoa nova entra nesta unidade; o resto é na Central.
  const empresasParaAcesso = (
    rede.dono ? rede.empresas : rede.empresas.map((e) => ({ ...e, unidades: e.unidades.filter((u) => eu.unidadesGeridas.includes(u.id)) }))
  )
    .map((e) => (soDaUnidade ? { ...e, unidades: e.unidades.filter((u) => u.id === rede.unidadeAtual?.id) } : e))
    .filter((e) => e.unidades.length);
  const cargoPorId = (id: string | null) => cargos.find((c) => c.id === id);
  const avisoErro = erro && (
    <div className="pg-erro" role="alert">
      <span>{erro}</span>
      <button type="button" onClick={() => setErro('')} aria-label="关闭提示">
        <X size={14} />
      </button>
    </div>
  );

  if (secao === 'cargos') return <EquipeCargos cargos={cargos} recarregar={recarregarCargos} onToast={onToast} soDaUnidade={soDaUnidade} />;
  if (secao === 'auditoria') return <AuditoriaRede pessoas={pessoas} unidades={todasUnidades} unidadeFixa={soDaUnidade ? rede.unidadeAtual?.id : undefined} />;

  if (secao === 'pessoas') {
    const t = busca.trim().toLowerCase();
    const lista = pessoas.filter((p) => !t || p.nome.toLowerCase().includes(t) || p.email.toLowerCase().includes(t));
    const ativas = pessoas.filter((p) => p.ativo).length;
    const porCargo = new Map<string, number>();
    const cobertas = new Set<string>();
    for (const p of pessoas.filter((x) => x.ativo && !x.dono))
      for (const a of p.acessos) {
        const nomeC = cargoPorId(a.cargoId)?.nome || '无职位';
        porCargo.set(nomeC, (porCargo.get(nomeC) || 0) + 1);
        if (a.tipo === 'empresa') rede.empresas.find((e) => e.id === a.alvoId)?.unidades.forEach((u) => cobertas.add(u.id));
        else cobertas.add(a.alvoId);
      }
    const semAcesso = pessoas.filter((p) => p.ativo && !p.dono && !p.acessos.length).length;
    const donos = pessoas.filter((p) => p.dono).length;
    return (
      <div className="pg-corpo">
        <KpiGrade min={190}>
          <Kpi icon={UsersRound} destaque rotulo="启用人员" valor={ativas} sub={`${pessoas.length - ativas} 位已停用 · ${donos} 位所有者`} />
          <Kpi icon={Building2} rotulo="已配置团队的门店" valor={`${cobertas.size}/${todasUnidades.filter((u) => u.status === 'ativa').length}`} meta={todasUnidades.length ? cobertas.size / Math.max(1, todasUnidades.filter((u) => u.status === 'ativa').length) : null} sub="至少有一人" />
          <Kpi icon={BriefcaseBusiness} rotulo="使用中的职位" valor={porCargo.size} sub={`已创建 ${cargos.length} 个职位`} />
          <Kpi icon={UserX} tom={semAcesso ? 'alerta' : 'ok'} rotulo="无权限" valor={semAcesso} sub={semAcesso ? '已启用但无所属门店' : '所有人都有可进入的门店'} />
        </KpiGrade>
        {porCargo.size > 0 && (
          <Painel icon={BriefcaseBusiness} titulo="各职位人员" sub="每个职位在连锁网络的权限数量">
            <Distribuicao partes={[...porCargo.entries()].sort((a, b) => b[1] - a[1]).map(([rotulo, valor], i) => ({ rotulo, valor, tom: (['escuro', 'info', 'roxo', 'ok', 'sol', 'rosa', 'alerta'] as const)[i % 7] }))} />
          </Painel>
        )}
        <div className="pg-barra">
          <label className="pg-busca">
            <Search size={14} aria-hidden />
            <input type="search" placeholder={`在 ${pessoas.length} 位人员中搜索`} value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <span className="pg-conta">{ativas} 位启用</span>
          {!novaPessoa && (
            <button className="pg-btn is-primario" type="button" onClick={() => setNovaPessoa({ nome: '', email: '', senha: '', acessos: [] })}>
              <UserPlus size={15} /> 新建人员
            </button>
          )}
        </div>
        {avisoErro}

        {novaPessoa && (
          <form
            className="pg-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await agir(() => chamarRede('/api/rede/pessoas', 'POST', novaPessoa), '人员已创建。请将邮箱和临时密码交给对方。');
              if (ok) {
                setNovaPessoa(null);
                recarregarPessoas();
              }
            }}
          >
            <h3>新建人员</h3>
            <div className="rede-form-grade">
              <label className="rede-campo">
                <span>名称</span>
                <input className="input" autoFocus value={novaPessoa.nome} onChange={(e) => setNovaPessoa({ ...novaPessoa, nome: e.target.value })} />
              </label>
              <label className="rede-campo rede-campo-2">
                <span>登录邮箱</span>
                <input className="input" type="email" value={novaPessoa.email} onChange={(e) => setNovaPessoa({ ...novaPessoa, email: e.target.value })} />
              </label>
              <label className="rede-campo">
                <span>临时密码</span>
                <input className="input mono" value={novaPessoa.senha} placeholder="至少 8 位，包含字母和数字" onChange={(e) => setNovaPessoa({ ...novaPessoa, senha: e.target.value })} />
              </label>
            </div>
            <EscolhaDeAcessos empresas={empresasParaAcesso} cargos={cargos} podeEmpresa={rede.dono} valor={novaPessoa.acessos} mudar={(acessos) => setNovaPessoa({ ...novaPessoa, acessos })} />
            <div className="pg-form-acoes">
              <button className="pg-btn" type="button" onClick={() => setNovaPessoa(null)}>
                取消
              </button>
              <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                创建人员
              </button>
            </div>
          </form>
        )}

        <div className="pg-tabela" role="table" aria-label="人员">
          <div className="pg-linha is-cabeca" role="row">
            <span role="columnheader">人员</span>
            <span role="columnheader">所属门店</span>
            <span role="columnheader">状态</span>
            <span role="columnheader" className="pg-sr">操作</span>
          </div>
          {lista.map((p) =>
            desligarDe === p.id ? (
              <Desligamento
                key={p.id}
                pessoaId={p.id}
                onCancelar={() => setDesligarDe(null)}
                onFeito={(msg) => {
                  setDesligarDe(null);
                  onToast(msg);
                  recarregarPessoas();
                }}
              />
            ) : acessosDe?.id === p.id ? (
              <form
                key={p.id}
                className="pg-linha-edicao"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await agir(() => chamarRede(`/api/rede/pessoas/${p.id}/acessos`, 'PUT', { acessos: acessosDe.acessos }), `${p.nome} 的权限已保存。`);
                  if (ok) {
                    setAcessosDe(null);
                    recarregarPessoas();
                  }
                }}
              >
                <strong>{p.nome} 的权限</strong>
                <EscolhaDeAcessos empresas={empresasParaAcesso} cargos={cargos} podeEmpresa={rede.dono} valor={acessosDe.acessos} mudar={(acessos) => setAcessosDe({ id: p.id, acessos })} />
                <div className="pg-form-acoes">
                  <button className="pg-btn" type="button" onClick={() => setAcessosDe(null)}>
                    取消
                  </button>
                  <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                    保存权限
                  </button>
                </div>
              </form>
            ) : (
              <div key={p.id} className={`pg-linha ${p.ativo ? '' : 'is-apagada'}`} role="row">
                <span role="cell" className="pg-pessoa">
                  <Avatar nome={p.nome} tamanho={38} />
                  <span>
                    <strong>{p.nome}</strong>
                    <small>{p.email}</small>
                  </span>
                </span>
                <span role="cell" className="pg-acessos">
                  {p.dono ? (
                    <span className="pg-mudo">整个连锁网络</span>
                  ) : p.acessos.length ? (
                    p.acessos.map((a) => {
                      const c = cargoPorId(a.cargoId);
                      return (
                        <span key={`${a.tipo}:${a.alvoId}`} className="pg-acesso">
                          {c && <IconeCargo icone={c.icone} cor={c.cor} tamanho={18} />}
                          <b>{c?.nome || '无职位'}</b> <span>{nomeDoAlvo(a)}</span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="pg-mudo">无权访问任何门店</span>
                  )}
                </span>
                <span role="cell">
                  <span className={`pg-status ${p.dono ? 'is-dono' : p.ativo ? 'is-ok' : ''}`}>{p.dono ? '所有者' : p.ativo ? '已启用' : '已停用'}</span>
                </span>
                <span role="cell" className="pg-acoes">
                  {!p.dono && p.editavel && (
                    <>
                      {p.ativo && p.acessos.length > 0 && (
                        <button className="pg-icone" type="button" title="以该用户身份查看（只读）" aria-label={`以 ${p.nome} 身份查看`} disabled={ocupado} onClick={() => iniciarVerComo(p.id).catch((e) => setErro((e as Error).message))}>
                          <Eye size={15} />
                        </button>
                      )}
                      <button className="pg-btn is-quieto" type="button" onClick={() => setAcessosDe({ id: p.id, acessos: p.acessos })}>
                        权限
                      </button>
                      {p.ativo ? (
                        <button className="pg-icone" type="button" title="停用（转移其名下事项并回收权限）" aria-label={`停用 ${p.nome}`} disabled={ocupado} onClick={() => setDesligarDe(p.id)}>
                          <UserX size={15} />
                        </button>
                      ) : (
                        <button className="pg-icone" type="button" title="重新启用" aria-label={`重新启用 ${p.nome}`} disabled={ocupado} onClick={async () => (await agir(() => chamarRede(`/api/rede/pessoas/${p.id}/reativar`, 'POST'), `已重新启用 ${p.nome}。`)) && recarregarPessoas()}>
                          <UserCheck size={15} />
                        </button>
                      )}
                    </>
                  )}
                </span>
              </div>
            )
          )}
          {!lista.length && <div className="pg-vazio">没有匹配该名称的人员。</div>}
        </div>
      </div>
    );
  }

  // Empresas e unidades
  const unidadesAtivas = rede.empresas.reduce((n, e) => n + e.unidades.filter((u) => u.status === 'ativa').length, 0);
  return (
    <div className="pg-corpo">
      <div className="pg-barra">
        <span className="pg-conta">
          {rede.empresas.length} 个企业 · {unidadesAtivas} 个启用门店
        </span>
        {!novaEmpresa && (
          <button className="pg-btn is-primario" type="button" data-guia="nova-empresa" onClick={() => setNovaEmpresa({ nome: '', segmento: '', cor: CORES[0], unidade: { ...unidadeVazia, nome: '总部' } })}>
            <Plus size={15} /> 新建企业
          </button>
        )}
      </div>
      {avisoErro}

      {novaEmpresa && (
        <form
          className="pg-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await agir(
              () => chamarRede('/api/rede/empresas', 'POST', { nome: novaEmpresa.nome, segmento: novaEmpresa.segmento, cor: novaEmpresa.cor, unidade: corpoUnidade(novaEmpresa.unidade) }),
              '企业已创建。'
            );
            if (ok) setNovaEmpresa(null);
          }}
        >
          <h3>新建企业</h3>
          <div className="rede-form-grade">
            <label className="rede-campo">
              <span>企业名称</span>
              <input className="input" autoFocus value={novaEmpresa.nome} onChange={(e) => setNovaEmpresa({ ...novaEmpresa, nome: e.target.value })} />
            </label>
            <label className="rede-campo">
              <span>行业</span>
              <input className="input" value={novaEmpresa.segmento} placeholder="例如：牙科" onChange={(e) => setNovaEmpresa({ ...novaEmpresa, segmento: e.target.value })} />
            </label>
            <div className="rede-campo rede-campo-largo">
              <span>地图颜色</span>
              <Cores valor={novaEmpresa.cor} mudar={(cor) => setNovaEmpresa({ ...novaEmpresa, cor })} />
            </div>
          </div>
          <h4>首个门店</h4>
          <CamposUnidade v={novaEmpresa.unidade} set={(u) => setNovaEmpresa({ ...novaEmpresa, unidade: u })} />
          <div className="pg-form-acoes">
            <button className="pg-btn" type="button" onClick={() => setNovaEmpresa(null)}>
              取消
            </button>
            <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
              创建企业
            </button>
          </div>
        </form>
      )}

      {rede.empresas.map((emp: Empresa) => (
        <section key={emp.id} className="pg-grupo" aria-label={emp.nome}>
          {editandoEmpresa?.id === emp.id ? (
            <form
              className="pg-form is-embutido"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await agir(() => chamarRede(`/api/rede/empresas/${emp.id}`, 'PATCH', editandoEmpresa), '企业已更新。');
                if (ok) setEditandoEmpresa(null);
              }}
            >
              <div className="rede-form-grade">
                <label className="rede-campo">
                  <span>名称</span>
                  <input className="input" value={editandoEmpresa.nome} onChange={(e) => setEditandoEmpresa({ ...editandoEmpresa, nome: e.target.value })} />
                </label>
                <label className="rede-campo">
                  <span>行业</span>
                  <input className="input" value={editandoEmpresa.segmento} onChange={(e) => setEditandoEmpresa({ ...editandoEmpresa, segmento: e.target.value })} />
                </label>
                <div className="rede-campo rede-campo-largo">
                  <span>地图颜色</span>
                  <Cores valor={editandoEmpresa.cor} mudar={(cor) => setEditandoEmpresa({ ...editandoEmpresa, cor })} />
                </div>
              </div>
              <div className="pg-form-acoes">
                <button className="pg-btn" type="button" onClick={() => setEditandoEmpresa(null)}>
                  取消
                </button>
                <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                  保存
                </button>
              </div>
            </form>
          ) : (
            <header className="pg-grupo-topo">
              <i className="pg-cor" style={{ background: emp.cor }} aria-hidden />
              <div>
                <h2>{emp.nome}</h2>
                <small>
                  {emp.segmento ? `${emp.segmento} · ` : ''}
                  {emp.unidades.length} 个门店
                </small>
              </div>
              <button className="pg-btn is-quieto" type="button" onClick={() => setEditandoEmpresa({ id: emp.id, nome: emp.nome, segmento: emp.segmento, cor: emp.cor })}>
                <Pencil size={14} /> 编辑
              </button>
              <button
                className="pg-btn"
                type="button"
                data-guia="nova-unidade"
                onClick={() => {
                  setNovaUnidadeEm(emp.id);
                  setFormUnidade({ ...unidadeVazia, copiarDe: rede.unidadeAtual?.id || '' });
                }}
              >
                <Plus size={14} /> 门店
              </button>
            </header>
          )}

          <div className="pg-tabela is-unidades" role="table" aria-label={`${emp.nome} 的门店`}>
            <div className="pg-linha is-cabeca" role="row">
              <span role="columnheader">门店</span>
              <span role="columnheader">地址</span>
              <span role="columnheader">半径</span>
              <span role="columnheader" className="pg-sr">操作</span>
            </div>
            {emp.unidades.map((u) =>
              editando?.id === u.id ? (
                <form
                  key={u.id}
                  className="pg-linha-edicao"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await agir(() => chamarRede(`/api/rede/unidades/${u.id}`, 'PATCH', corpoUnidade(editando.v)), '门店已更新。');
                    if (ok) setEditando(null);
                  }}
                >
                  <CamposUnidade v={editando.v} set={(v) => setEditando({ id: u.id, v })} />
                  <div className="pg-form-acoes">
                    <button className="pg-btn" type="button" onClick={() => setEditando(null)}>
                      取消
                    </button>
                    <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                      保存
                    </button>
                  </div>
                </form>
              ) : (
                <div key={u.id} className={`pg-linha ${u.status === 'arquivada' ? 'is-apagada' : ''}`} role="row">
                  <span role="cell" className="pg-unidade">
                    <strong>{u.nome}</strong>
                    {u.principal && <span className="pg-etiqueta" title="ZapFlow 的原始数据库。扫码连接的 WhatsApp 固定在此门店。">默认</span>}
                    {u.id === rede.unidadeAtual?.id && <span className="pg-etiqueta is-verde">当前已打开</span>}
                    {u.status === 'arquivada' && <span className="pg-etiqueta">已归档</span>}
                  </span>
                  <span role="cell" className="pg-mudo">
                    {[u.endereco, [u.cidade, u.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ') || '无地址'}
                    {u.cep && <span className="mono"> · {u.cep.replace(/^(\d{5})(\d{3})$/, '$1-$2')}</span>}
                  </span>
                  <span role="cell" className="pg-mudo num">{u.raioKm ? `${u.raioKm.toLocaleString('zh-CN')} km` : '—'}</span>
                  <span role="cell" className="pg-acoes">
                    {u.status === 'ativa' && u.id !== rede.unidadeAtual?.id && (
                      <button className="pg-btn is-quieto" type="button" disabled={ocupado} onClick={() => abrirUnidade(u.id).catch((e) => setErro(e.message))}>
                        <LogIn size={14} /> 进入
                      </button>
                    )}
                    <button
                      className="pg-icone"
                      type="button"
                      aria-label={`编辑 ${u.nome}`}
                      title="编辑"
                      onClick={() => setEditando({ id: u.id, v: { nome: u.nome, cep: u.cep, endereco: u.endereco, cidade: u.cidade, uf: u.uf, raioKm: String(u.raioKm), copiarDe: '' } })}
                    >
                      <Pencil size={15} />
                    </button>
                    <a className="pg-icone" href={`/api/rede/unidades/${u.id}/exportar`} aria-label={`下载 ${u.nome} 的数据`} title="下载此门店数据库（备份 / 《个人信息保护法》）">
                      <Download size={15} />
                    </a>
                    {!u.principal &&
                      (u.status === 'ativa' ? (
                        <button className="pg-icone" type="button" aria-label={`归档 ${u.nome}`} title="归档：成员将无法再进入，且不会删除任何数据" disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/rede/unidades/${u.id}/arquivar`, 'POST'), `${u.nome} 已归档。`)}>
                          <Archive size={15} />
                        </button>
                      ) : (
                        <button className="pg-icone" type="button" aria-label={`重新启用 ${u.nome}`} title="重新启用" disabled={ocupado} onClick={() => agir(() => chamarRede(`/api/rede/unidades/${u.id}/reativar`, 'POST'), `${u.nome} 已重新启用。`)}>
                          <ArchiveRestore size={15} />
                        </button>
                      ))}
                  </span>
                </div>
              )
            )}
          </div>

          {novaUnidadeEm === emp.id && (
            <form
              className="pg-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const ativasAntes = emp.unidades.filter((u) => u.status === 'ativa');
                const ok = await agir(() => chamarRede('/api/rede/unidades', 'POST', { empresaId: emp.id, ...corpoUnidade(formUnidade), copiarDe: formUnidade.copiarDe || undefined }), '门店已创建。');
                if (ok) setNovaUnidadeEm('');
                // 2ª unidade: o assistente mostra o que vira padrão da empresa (R2).
                if (ok && ativasAntes.length === 1) setAssistente({ empresaId: emp.id, empresaNome: emp.nome, origemId: formUnidade.copiarDe || ativasAntes[0].id });
              }}
            >
              <h3>在 {emp.nome} 中新建门店</h3>
              <CamposUnidade v={formUnidade} set={setFormUnidade} unidades={todasUnidades.filter((u) => u.status === 'ativa')} comCopia />
              <div className="pg-form-acoes">
                <button className="pg-btn" type="button" onClick={() => setNovaUnidadeEm('')}>
                  取消
                </button>
                <button className="pg-btn is-primario" type="submit" disabled={ocupado}>
                  创建门店
                </button>
              </div>
            </form>
          )}
        </section>
      ))}
      {assistente && (
        <AssistentePadroes
          empresaId={assistente.empresaId}
          empresaNome={assistente.empresaNome}
          origemId={assistente.origemId}
          fechar={() => setAssistente(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}

function Cores({ valor, mudar }: { valor: string; mudar: (c: string) => void }) {
  return (
    <div className="rede-cores" role="radiogroup" aria-label="颜色">
      {CORES.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={valor === c} aria-label={c} className={`rede-cor ${valor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => mudar(c)} />
      ))}
    </div>
  );
}

function EscolhaDeAcessos({
  empresas,
  cargos,
  podeEmpresa,
  valor,
  mudar,
}: {
  empresas: Empresa[];
  cargos: Cargo[];
  podeEmpresa: boolean;
  valor: Acesso[];
  mudar: (v: Acesso[]) => void;
}) {
  const achar = (tipo: Acesso['tipo'], id: string) => valor.find((a) => a.tipo === tipo && a.alvoId === id);
  // Cada empresa só oferece os cargos da rede e os dela.
  const empresaDe = (tipo: Acesso['tipo'], id: string) => (tipo === 'empresa' ? id : empresas.find((e) => e.unidades.some((u) => u.id === id))?.id);
  const cargosDe = (tipo: Acesso['tipo'], id: string) => cargos.filter((c) => !c.empresaId || c.empresaId === empresaDe(tipo, id));
  const alternar = (tipo: Acesso['tipo'], id: string) =>
    mudar(achar(tipo, id) ? valor.filter((a) => !(a.tipo === tipo && a.alvoId === id)) : [...valor, { tipo, alvoId: id, cargoId: cargosDe(tipo, id)[0]?.id || null }]);
  const trocarCargo = (tipo: Acesso['tipo'], id: string, cargoId: string) => mudar(valor.map((a) => (a.tipo === tipo && a.alvoId === id ? { ...a, cargoId } : a)));
  const escolhaDeCargo = (tipo: Acesso['tipo'], id: string, nome: string) => {
    const a = achar(tipo, id);
    if (!a) return null;
    return (
      <select className="input rede-cargo-select" aria-label={`${nome} 的职位`} value={a.cargoId || ''} onChange={(e) => trocarCargo(tipo, id, e.target.value)}>
        {!a.cargoId && <option value="">选择职位</option>}
        {cargosDe(tipo, id).map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
            {c.empresaId ? ' · 本企业专属' : ''}
          </option>
        ))}
      </select>
    );
  };
  return (
    <fieldset className="rede-acessos">
      <legend>工作范围与职位</legend>
      {empresas.map((e) => (
        <div key={e.id} className="rede-acessos-empresa">
          {podeEmpresa ? (
            <div className="rede-acesso-linha">
              <label className="rede-check">
                <input type="checkbox" checked={Boolean(achar('empresa', e.id))} onChange={() => alternar('empresa', e.id)} />
                <span>
                  <strong>{e.nome}</strong> · 所有门店，包括之后新建的门店
                </span>
              </label>
              {escolhaDeCargo('empresa', e.id, e.nome)}
            </div>
          ) : (
            <strong className="rede-acessos-titulo">{e.nome}</strong>
          )}
          {!achar('empresa', e.id) && (
            <div className="rede-acessos-unidades">
              {e.unidades
                .filter((u) => u.status === 'ativa')
                .map((u) => (
                  <div key={u.id} className="rede-acesso-linha">
                    <label className="rede-check">
                      <input type="checkbox" checked={Boolean(achar('unidade', u.id))} onChange={() => alternar('unidade', u.id)} />
                      <span>{u.nome}</span>
                    </label>
                    {escolhaDeCargo('unidade', u.id, u.nome)}
                  </div>
                ))}
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
