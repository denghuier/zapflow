// Central › Conexões: o padrão de conexões de cada empresa (IA, voz, Pix, e-mail…).
// As unidades herdam o padrão; cada uma pode usar a própria, a não ser que a empresa trave.
// WhatsApp, MCP e Agenda (Google) são sempre de cada unidade.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Check, Lock, LockOpen, Store, Upload, X } from 'lucide-react';
import { chamar } from '../lib/processos';
import { ConnectionsHub } from './ConnectionsHub';
import type { BootstrapData } from '../types';

type Empresa = { id: string; nome: string; cor: string; unidades: number };
type UnidadeModo = { id: string; nome: string; modo: 'herdar' | 'propria'; temPropria: boolean; propria: string | null };
type Grupo = { id: string; nome: string; padrao: string | null; travado: boolean; unidades: UnidadeModo[] };
type Visao = { empresaId: string; grupos: Grupo[] };
type Nomes = Record<string, Record<string, string>>; // grupo → provedor → nome

async function carregarNomes(empresaId: string): Promise<Nomes> {
  const out = await chamar<{ groups: { id: string; provedores: { id: string; nome: string }[] }[] }>(`/api/system/connections?nivel=empresa&empresa=${encodeURIComponent(empresaId)}`);
  return Object.fromEntries((out.groups || []).map((g) => [g.id, Object.fromEntries(g.provedores.map((p) => [p.id, p.nome]))]));
}

/**
 * Assistente "padrões da empresa": o que uma unidade usa vira o padrão, e as unidades passam a herdar.
 * Abre sozinho quando a empresa ganha a 2ª unidade, e pela Central › Conexões.
 */
export function AssistentePadroes({
  empresaId,
  empresaNome,
  origemId,
  fechar,
  onFeito,
  onToast,
}: {
  empresaId: string;
  empresaNome: string;
  origemId?: string;
  fechar: () => void;
  onFeito?: () => void;
  onToast: (m: string) => void;
}) {
  const [visao, setVisao] = useState<Visao | null>(null);
  const [nomes, setNomes] = useState<Nomes>({});
  const [origem, setOrigem] = useState(origemId || '');
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    Promise.all([chamar<Visao>(`/api/padroes/empresa/${empresaId}`), carregarNomes(empresaId)]).then(
      ([v, n]) => {
        setVisao(v);
        setNomes(n);
        // Sem origem escolhida: a unidade com mais conexões próprias.
        if (!origemId) {
          const conta = new Map<string, number>();
          for (const g of v.grupos) for (const u of g.unidades) if (u.temPropria) conta.set(u.id, (conta.get(u.id) || 0) + 1);
          const melhor = [...conta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || v.grupos[0]?.unidades[0]?.id || '';
          setOrigem(melhor);
        }
      },
      (e) => setErro(e instanceof Error ? e.message : '加载失败。')
    );
  }, [empresaId, origemId]);

  const unidades = visao?.grupos[0]?.unidades || [];
  const disponiveis = useMemo(() => (visao?.grupos || []).filter((g) => g.unidades.find((u) => u.id === origem)?.temPropria), [visao, origem]);
  useEffect(() => setMarcados(new Set(disponiveis.filter((g) => !g.padrao).map((g) => g.id))), [disponiveis]);
  const nomeOrigem = unidades.find((u) => u.id === origem)?.nome || '该门店';

  const subir = async () => {
    setOcupado(true);
    setErro('');
    try {
      const r = await chamar<{ subidos: string[] }>(`/api/padroes/empresa/${empresaId}/subir`, { method: 'POST', body: { unidadeId: origem, grupos: [...marcados] } });
      const nomesSubidos = (visao?.grupos || []).filter((g) => r.subidos.includes(g.id)).map((g) => g.nome);
      onToast(nomesSubidos.length ? `${nomesSubidos.join(', ')}：已设为企业的默认配置` : '没有变化。');
      onFeito?.();
      fechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : '提交失败。');
    } finally {
      setOcupado(false);
    }
  };

  return (
    <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="企业默认配置" onClick={fechar}>
      <section className="proposal-drawer pz-assistente" onClick={(e) => e.stopPropagation()}>
        <div className="proposal-drawer-head">
          <div>
            <span className="proposal-kicker">企业默认配置</span>
            <h2>适用于 {empresaNome} 所有门店的配置</h2>
          </div>
          <button type="button" className="pg-icone" aria-label="关闭" onClick={fechar}>
            <X size={16} />
          </button>
        </div>
        <p className="pz-texto">
          选择 <strong>{nomeOrigem}</strong> 已在使用且应设为默认的配置。其他门店将自动沿用，无需重复配置。除非您锁定，否则各门店仍可使用自己的配置。
        </p>
        {unidades.length > 1 && (
          <label className="pz-origem">
            <span>来源门店</span>
            <select className="input" value={origem} onChange={(e) => setOrigem(e.target.value)}>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        {erro && <p className="proposal-error" role="alert">{erro}</p>}
        {!visao ? (
          <p className="cab-vazio">加载中…</p>
        ) : disponiveis.length === 0 ? (
          <p className="cab-vazio">{nomeOrigem} 暂无可设为默认的连接（AI、语音、收款、邮箱…）。WhatsApp 始终由各门店独立配置。</p>
        ) : (
          <ul className="pz-lista">
            {disponiveis.map((g) => {
              const u = g.unidades.find((x) => x.id === origem);
              const on = marcados.has(g.id);
              return (
                <li key={g.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setMarcados((m) => {
                          const n = new Set(m);
                          if (on) n.delete(g.id);
                          else n.add(g.id);
                          return n;
                        })
                      }
                    />
                    <span>
                      <strong>{g.nome}</strong>
                      <small>
                        {nomes[g.id]?.[u?.propria || ''] || u?.propria || '已配置'}
                        {g.padrao && <> · 替换当前默认配置（{nomes[g.id]?.[g.padrao] || g.padrao}）</>}
                      </small>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <p className="pz-nota">不包含：WhatsApp、日程（Google 登录）和 MCP，这些均由各门店独立配置。</p>
        <div className="pg-form-acoes">
          <button className="pg-btn" type="button" onClick={fechar}>
            暂不
          </button>
          <button className="pg-btn is-primario" type="button" disabled={ocupado || marcados.size === 0} onClick={subir}>
            <Upload size={14} /> 设为企业的默认配置
          </button>
        </div>
      </section>
    </aside>
  );
}

export function ConexoesDaEmpresa({ onToast }: { onToast: (m: string) => void }) {
  const [empresas, setEmpresas] = useState<Empresa[] | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [visao, setVisao] = useState<Visao | null>(null);
  const [nomes, setNomes] = useState<Nomes>({});
  const [assistente, setAssistente] = useState(false);
  const [versao, setVersao] = useState(0); // o assistente mudou o padrão: o editor recarrega
  const [erro, setErro] = useState('');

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
      const [v, n] = await Promise.all([chamar<Visao>(`/api/padroes/empresa/${empresa}`), carregarNomes(empresa)]);
      setVisao(v);
      setNomes(n);
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    }
  }, [empresa]);
  useEffect(() => {
    setVisao(null);
    void carregar();
  }, [carregar]);

  const travar = async (g: Grupo) => {
    try {
      setVisao(await chamar<Visao>(`/api/padroes/empresa/${empresa}/trava`, { method: 'PUT', body: { grupo: g.id, travado: !g.travado } }));
      onToast(g.travado ? `${g.nome}：各门店可使用自己的配置` : `${g.nome}：所有门店使用默认配置`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : '锁定失败。');
    }
  };

  const emp = empresas?.find((e) => e.id === empresa);
  const comPadrao = (visao?.grupos || []).filter((g) => g.padrao).length;
  const herdando = (visao?.grupos || []).reduce((n, g) => n + (g.padrao ? g.unidades.filter((u) => u.modo === 'herdar').length : 0), 0);
  const nomeDe = (gid: string, pid: string | null) => (pid ? nomes[gid]?.[pid] || pid : '');

  if (!empresas) return <p className="cab-vazio">{erro || '加载中…'}</p>;
  if (!empresas.length) return <p className="cab-vazio">您无权设置任何企业的默认配置。只有企业所有者或管理员可以设置。</p>;

  return (
    <div className="rge pz">
      <div className="rge-topo">
        {empresas.length > 1 && (
          <div className="rge-empresas" role="tablist" aria-label="企业">
            {empresas.map((e) => (
              <button key={e.id} type="button" role="tab" aria-selected={e.id === empresa} className={e.id === empresa ? 'active' : ''} onClick={() => setEmpresa(e.id)}>
                <i style={{ background: e.cor }} aria-hidden /> {e.nome} <small>{e.unidades} {e.unidades === 1 ? '个门店' : '个门店'}</small>
              </button>
            ))}
          </div>
        )}
        <div className="pz-acoes">
          <span className="pz-resumo">
            <b className="num">{comPadrao}</b> / {visao?.grupos.length ?? 0} 项连接已设默认 · <b className="num">{herdando}</b> 次沿用于 {emp?.unidades ?? 0} 个门店
          </span>
          <button type="button" className="btn" onClick={() => setAssistente(true)}>
            <Upload size={14} /> 从门店导入
          </button>
        </div>
      </div>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      {!visao ? (
        <p className="cab-vazio">加载中…</p>
      ) : (
        <section className="pz-mapa" aria-label="各门店配置情况">
          <table>
            <thead>
              <tr>
                <th>连接</th>
                <th>企业默认</th>
                {(visao.grupos[0]?.unidades || []).map((u) => (
                  <th key={u.id}>{u.nome}</th>
                ))}
                <th aria-label="锁定" />
              </tr>
            </thead>
            <tbody>
              {visao.grupos.map((g) => (
                <tr key={g.id} className={g.travado ? 'travada' : ''}>
                  <th scope="row">{g.nome}</th>
                  <td>{g.padrao ? <b>{nomeDe(g.id, g.padrao)}</b> : <span className="pz-sem">各门店使用自己的配置</span>}</td>
                  {g.unidades.map((u) => {
                    const usaPadrao = Boolean(g.padrao) && u.modo === 'herdar';
                    return (
                      <td key={u.id} title={usaPadrao ? '使用企业默认配置' : u.temPropria ? '使用独立配置' : '未配置'}>
                        {usaPadrao ? (
                          <span className="pz-uso is-padrao"><Building2 size={12} aria-hidden /> 默认</span>
                        ) : u.temPropria ? (
                          <span className="pz-uso"><Store size={12} aria-hidden /> {nomeDe(g.id, u.propria) || '独立配置'}</span>
                        ) : (
                          <span className="pz-sem">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="pz-trava-cel">
                    {g.padrao && (
                      <button
                        type="button"
                        className={`pz-trava ${g.travado ? 'on' : ''}`}
                        aria-pressed={g.travado}
                        title={g.travado ? '已锁定：所有门店使用默认配置。点击解锁。' : '已解锁：各门店自行选择。点击锁定。'}
                        onClick={() => travar(g)}
                      >
                        {g.travado ? <Lock size={13} /> : <LockOpen size={13} />} {g.travado ? '已锁定' : '已解锁'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="pz-editor">
        <h3>
          <Check size={15} aria-hidden /> 编辑 {emp?.nome || '企业'} 的默认配置
        </h3>
        <p className="pz-texto">您在此保存的配置会立即对所有沿用默认配置的门店生效。</p>
        {empresa && (
          <ConnectionsHub
            key={`${empresa}-${versao}`}
            nivelEmpresa={empresa}
            onPadraoSalvo={() => void carregar()}
            subTab="provedores"
            onSubTabChange={() => {}}
            data={{} as BootstrapData}
            mcpSnippet=""
            refreshBootstrap={async () => {}}
            onOpenOnboarding={() => {}}
            onToast={onToast}
          />
        )}
      </section>

      {assistente && emp && <AssistentePadroes empresaId={emp.id} empresaNome={emp.nome} fechar={() => setAssistente(false)} onFeito={() => { void carregar(); setVersao((v) => v + 1); }} onToast={onToast} />}
    </div>
  );
}
