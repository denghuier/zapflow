// Entrada depois do login, para quem tem mais de uma unidade:
// - EscolhaEntrada: "Central" (só o dono) ou direto numa unidade.
// - CentralMultiempresa: o dono vê todas as unidades, um cartão por unidade,
//   agrupadas pela empresa. Clicou, entra no ambiente daquela unidade.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, LayoutGrid, LogOut, MessageCircle, Plus, Search } from 'lucide-react';
import { ZapFlowLogo } from './ZapFlowLogo';
import { useEntradaDaTela } from '../lib/animacoes';
import { abrirConversaNaUnidade, abrirUnidade, lembrarEntrada, useEu, useRede, type Unidade } from '../lib/rede';
import { Avatar } from './ui/Kit';
import { ChatInterno, useChatNaoLidas } from './ChatInterno';
import { FinanceiroRede } from './FinanceiroRede';
import { RelatoriosRede } from './RelatoriosRede';
import { WhatsAppRede } from './WhatsAppRede';
import { espera, FilaRede, PlacarRede, urgencia, type ItemFila, type LinhaPlacar } from './OperacaoRede';
import { MapaDaUnidade } from './MapaModule';
import { RedeModule } from './RedeModule';
import { GestaoModule } from './GestaoModule';
import { RegrasDaEmpresa } from './RegrasDaEmpresa';
import { ConexoesDaEmpresa } from './ConexoesDaEmpresa';
import { CatalogoEmpresa } from './CatalogoEmpresa';
import { InicioCentral } from './InicioCentral';
import { EquipeOperacao } from './EquipeOperacao';

const brl = (v: number) =>
  v >= 1_000_000
    ? `¥ ${(v / 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 百万`
    : v >= 10_000
      ? `¥ ${(v / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 0 })} 千`
      : v.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 });
const semAcento = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
const ondeFica = (u: { cidade?: string; uf?: string }) => [u.cidade, u.uf].filter(Boolean).join('/');

function Marca() {
  return (
    <span className="ct-marca">
      <ZapFlowLogo size={32} />
      <b>ZapFlow</b>
    </span>
  );
}

// ─── Escolha ─────────────────────────────────────────────────────────────────
export function EscolhaEntrada({ nome, onCentral, onSair }: { nome: string; onCentral: () => void; onSair: () => void }) {
  const rede = useRede();
  const entra = useEntradaDaTela();
  const [lembrar, setLembrar] = useState(false);
  const [indo, setIndo] = useState('');
  const [erro, setErro] = useState('');
  const [q, setQ] = useState('');
  const unidades = rede.empresas.flatMap((e) => e.unidades.filter((u) => u.status === 'ativa').map((u) => ({ ...u, empresa: e.nome, cor: e.cor })));
  const ultima = rede.unidadeAtual?.id;
  const lista = unidades
    .filter((u) => !q || semAcento(`${u.nome} ${u.empresa} ${u.cidade}`).includes(semAcento(q)))
    .sort((a, b) => Number(b.id === ultima) - Number(a.id === ultima) || a.empresa.localeCompare(b.empresa) || a.nome.localeCompare(b.nome));

  const entrar = async (id: string) => {
    if (lembrar) lembrarEntrada('empresa');
    setIndo(id);
    setErro('');
    try {
      await abrirUnidade(id);
    } catch (e) {
      setErro((e as Error).message);
      setIndo('');
    }
  };

  return (
    <div className={`ct-escolha ${entra ? 'entra' : ''}`}>
      <header className="ct-escolha-topo">
        <Marca />
        <button type="button" className="ct-sair" onClick={onSair}>
          <LogOut size={14} aria-hidden /> 退出
        </button>
      </header>
      <main className="ct-escolha-corpo">
        <h1>您好，{nome.split(' ')[0]}。您想进入哪里？</h1>

        {rede.dono && (
          <button
            type="button"
            className="ct-opcao is-central"
            onClick={() => {
              if (lembrar) lembrarEntrada('central');
              onCentral();
            }}
          >
            <span className="ct-opcao-ico" aria-hidden>
              <LayoutGrid size={20} />
            </span>
            <span className="ct-opcao-txt">
              <strong>多企业中心</strong>
              <small>
                共 {unidades.length} 家门店，分属 {rede.empresas.length} 家企业，一览无余。从这里可以进入任意门店。
              </small>
            </span>
            <ArrowRight size={18} aria-hidden />
          </button>
        )}

        <section className="ct-escolha-lista" aria-label="直接进入门店">
          <div className="ct-escolha-cab">
            <h2>{rede.dono ? '或者直接进入门店' : '您的门店'}</h2>
            {unidades.length > 6 && (
              <label className="pg-busca">
                <Search size={15} aria-hidden />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索门店" aria-label="搜索门店" />
              </label>
            )}
          </div>
          <ul>
            {lista.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => entrar(u.id)} disabled={!!indo}>
                  <i style={{ background: u.cor }} aria-hidden />
                  <span>
                    <strong>{u.nome}</strong>
                    <small>{[u.empresa, ondeFica(u)].filter(Boolean).join(' · ')}</small>
                  </span>
                  {u.id === ultima && <em>上次打开</em>}
                  <span className="ct-ir">{indo === u.id ? '正在打开…' : <ArrowRight size={15} aria-hidden />}</span>
                </button>
              </li>
            ))}
          </ul>
          {erro && <p className="pg-erro">{erro}</p>}
        </section>

        <label className="pg-check ct-lembrar">
          <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> 在此电脑上记住我的选择
        </label>
      </main>
    </div>
  );
}

// ─── Central ─────────────────────────────────────────────────────────────────
export type AbaCentral = 'inicio' | 'agenda' | 'unidades' | 'gestao' | 'placar' | 'filas' | 'whatsapp' | 'financeiro' | 'relatorios' | 'territorio' | 'chat' | 'pessoas' | 'cargos' | 'regras' | 'conexoes' | 'catalogo' | 'empresas' | 'auditoria';
type GrupoCentral = { id: 'inicio' | 'unidades' | 'resultados' | 'equipe' | 'empresa'; rotulo: string; abas: { id: AbaCentral; rotulo: string }[] };
/** Cinco portas, cada uma com as suas sub-abas. "Placar" virou a visão em tabela de Unidades. */
const GRUPOS: GrupoCentral[] = [
  { id: 'inicio', rotulo: '首页', abas: [{ id: 'inicio', rotulo: '首页' }] },
  {
    id: 'unidades',
    rotulo: '门店',
    abas: [
      { id: 'unidades', rotulo: '总览' },
      { id: 'filas', rotulo: '等待队列' },
      { id: 'whatsapp', rotulo: 'WhatsApp' },
      { id: 'territorio', rotulo: '地图' },
    ],
  },
  {
    id: 'resultados',
    rotulo: '业绩',
    abas: [
      { id: 'gestao', rotulo: '管理' },
      { id: 'financeiro', rotulo: '财务' },
      { id: 'relatorios', rotulo: '报表' },
    ],
  },
  {
    id: 'equipe',
    rotulo: '团队',
    abas: [
      { id: 'agenda', rotulo: '日程与公告栏' },
      { id: 'chat', rotulo: '聊天' },
      { id: 'pessoas', rotulo: '成员' },
      { id: 'cargos', rotulo: '职位' },
    ],
  },
  {
    id: 'empresa',
    rotulo: '企业',
    abas: [
      { id: 'empresas', rotulo: '企业与门店' },
      { id: 'regras', rotulo: '规则' },
      { id: 'conexoes', rotulo: '连接' },
      { id: 'catalogo', rotulo: '商品目录' },
      { id: 'auditoria', rotulo: '审计' },
    ],
  },
];
const ABAS = GRUPOS.flatMap((g) => g.abas);
const grupoDa = (a: AbaCentral) => GRUPOS.find((g) => g.abas.some((x) => x.id === a)) || GRUPOS[0];
const normalAba = (a: AbaCentral | null): AbaCentral => (a === 'placar' ? 'unidades' : a && ABAS.some((x) => x.id === a) ? a : 'inicio');

const TITULO: Record<AbaCentral, [string, string]> = {
  inicio: ['首页', ''],
  unidades: ['门店', '每家门店一行：谁在等待、成交多少、目标进度如何。需要关注的门店会排在最上面。'],
  placar: ['门店', ''],
  filas: ['等待队列', '按门店展示当前正在等待回复的客户。'],
  whatsapp: ['WhatsApp', '各门店的号码、等待的客户以及在线团队成员。'],
  territorio: ['地图', '客户在哪里，以及每家门店服务的区域。'],
  gestao: ['管理', '所有门店的流程、合同、资金、团队、质量与客户池。点击数字即可查看来源。'],
  financeiro: ['财务', '各门店资金并排对比：收入、支出、结余和未结项。'],
  relatorios: ['报表', '逐月对比：谁在增长、谁在下滑、谁领先。'],
  agenda: ['日程与公告栏', '企业或整个连锁网络的会议、培训、排班和通知。'],
  chat: ['聊天', '团队跨门店交流，不经过 WhatsApp。'],
  pessoas: ['成员', '谁可以登录系统、属于哪些门店、担任什么职位。'],
  cargos: ['职位', '每个职位可以查看和执行的操作。'],
  empresas: ['企业与门店', '打开企业与门店。每家门店都有独立的数据库、WhatsApp 和团队。'],
  regras: ['企业规则', '锁定的规则在所有门店统一生效；其余由各门店自行调整。'],
  conexoes: ['企业连接', 'AI、语音、收款码、邮箱和媒体只需配置一次，即可供所有门店使用。'],
  catalogo: ['企业商品目录', '所有门店销售的商品，以及各门店的价格。'],
  auditoria: ['审计', '团队的所有操作按顺序记录。此处内容不可修改或删除。'],
};

/** Placar e fila da rede, lidos juntos e renovados a cada 30 s. */
function useRedeAoVivo() {
  const [placar, setPlacar] = useState<LinhaPlacar[] | null>(null);
  const [fila, setFila] = useState<ItemFila[] | null>(null);
  const [agora, setAgora] = useState(Date.now());
  const carregar = useCallback(() => {
    Promise.all([
      fetch('/api/rede/operacao/placar?periodo=hoje').then((r) => (r.ok ? r.json() : { unidades: [] })),
      fetch('/api/rede/operacao/fila').then((r) => (r.ok ? r.json() : { itens: [] })),
    ])
      .then(([p, f]) => {
        setPlacar(p.unidades);
        setFila(f.itens);
        setAgora(Date.now());
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    carregar();
    const t = setInterval(carregar, 30000);
    return () => clearInterval(t);
  }, [carregar]);
  return { placar, fila, agora, carregar };
}

export function CentralMultiempresa({
  nome,
  onSair,
  onToast,
  onAbrirConversaAqui,
  onEntrarAqui,
  onPerfil,
}: {
  nome: string;
  onPerfil?: () => void;
  onSair: () => void;
  onToast: (m: string) => void;
  onAbrirConversaAqui: (contatoId: string) => void;
  onEntrarAqui: () => void;
}) {
  const rede = useRede();
  const eu = useEu();
  const entra = useEntradaDaTela();
  const [aba, setAbaCru] = useState<AbaCentral>(() => normalAba(sessionStorage.getItem('zf-central-aba') as AbaCentral));
  const [visaoUn, setVisaoUn] = useState<'tabela' | 'cartoes'>(() => (localStorage.getItem('zf-central-visao-unidades') === 'cartoes' ? 'cartoes' : 'tabela'));
  const [empresaAberta, setEmpresaAberta] = useState<string | null>(() => sessionStorage.getItem('zf-central-empresa'));
  const [filaUnidade, setFilaUnidade] = useState<string | undefined>();
  const vivo = useRedeAoVivo();
  const chatNaoLidas = useChatNaoLidas();
  const ir = (destino: AbaCentral, unidade?: string) => {
    if (destino === 'placar') {
      localStorage.setItem('zf-central-visao-unidades', 'tabela');
      setVisaoUn('tabela');
    }
    const a = normalAba(destino);
    sessionStorage.setItem('zf-central-aba', a);
    sessionStorage.setItem(`zf-central-sub-${grupoDa(a).id}`, a);
    setFilaUnidade(unidade);
    setAbaCru(a);
    if (a !== 'unidades') abrirEmpresa(null);
  };
  const abrirEmpresa = (id: string | null) => {
    if (id) sessionStorage.setItem('zf-central-empresa', id);
    else sessionStorage.removeItem('zf-central-empresa');
    setEmpresaAberta(id);
    window.scrollTo({ top: 0 });
  };
  const entrar = async (id: string) => {
    if (id === rede.unidadeAtual?.id) return onEntrarAqui();
    try {
      await abrirUnidade(id);
    } catch (e) {
      onToast((e as Error).message);
    }
  };
  const iniciais =
    nome
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || '?';

  const empresa = empresaAberta ? rede.empresas.find((e) => e.id === empresaAberta) : null;
  const grupo = grupoDa(aba);
  const abrirGrupo = (g: GrupoCentral) => {
    const ultima = sessionStorage.getItem(`zf-central-sub-${g.id}`) as AbaCentral | null;
    ir(ultima && g.abas.some((x) => x.id === ultima) ? ultima : g.abas[0].id);
  };
  const trocarVisao = (v: 'tabela' | 'cartoes') => {
    localStorage.setItem('zf-central-visao-unidades', v);
    setVisaoUn(v);
  };
  const seletorVisao = (
    <div className="pg-seg" role="radiogroup" aria-label="门店视图">
      {(['tabela', 'cartoes'] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={visaoUn === v} className={visaoUn === v ? 'is-on' : ''} onClick={() => trocarVisao(v)}>
          {v === 'tabela' ? '表格' : '卡片'}
        </button>
      ))}
    </div>
  );
  const novaUnidade = (
    <button type="button" className="pg-btn" onClick={() => ir('empresas')}>
      <Plus size={14} aria-hidden /> 新建门店
    </button>
  );

  return (
    <div className={`ct ${entra ? 'entra' : ''}`}>
      <header className="ct-topo">
        <Marca />
        <nav className="ct-pilulas" aria-label="中心">
          {GRUPOS.map((g) => (
            <button key={g.id} type="button" className={grupo.id === g.id ? 'is-on' : ''} aria-current={grupo.id === g.id ? 'page' : undefined} onClick={() => abrirGrupo(g)}>
              {g.rotulo}
              {g.id === 'equipe' && chatNaoLidas > 0 && <em className="ct-pilula-num num" title="聊天中的未读消息">{chatNaoLidas > 99 ? '99+' : chatNaoLidas}</em>}
            </button>
          ))}
        </nav>
        <span className="ct-topo-fim">
          {onPerfil ? (
            <button type="button" className="ct-perfil" onClick={onPerfil} aria-label="打开我的资料" title="我的资料：头像、姓名、邮箱和密码">
              <Avatar nome={eu.pessoa?.nome || nome} foto={eu.pessoa?.foto ?? null} id={eu.pessoa?.id} tamanho={34} />
              <span>{(eu.pessoa?.nome || nome).split(' ')[0]}</span>
            </button>
          ) : (
            <span className="ct-avatar" title={nome}>
              {iniciais}
            </span>
          )}
          <button type="button" className="ct-redondo" onClick={onSair} aria-label="退出" title="退出">
            <LogOut size={16} aria-hidden />
          </button>
        </span>
      </header>

      <main className={`ct-corpo ${aba === 'territorio' ? 'is-cheio' : ''} ${aba === 'chat' ? 'is-chat' : ''}`}>
        {aba === 'inicio' ? (
          <InicioCentral
            nome={nome}
            placar={vivo.placar}
            fila={vivo.fila}
            agora={vivo.agora}
            empresas={rede.empresas.map((e) => ({ id: e.id, nome: e.nome, cor: e.cor }))}
            onEntrar={entrar}
            ir={(a, u) => ir(a, u)}
          />
        ) : (
          <section className={`cp ${aba === 'territorio' || aba === 'chat' ? 'is-alto' : ''}`} aria-labelledby="cp-titulo">
            <header className="cp-cab">
              <div className="cp-tit">
                <h1 id="cp-titulo">{empresa && aba === 'unidades' ? empresa.nome : TITULO[aba][0]}</h1>
                {!(empresa && aba === 'unidades') && <p>{TITULO[aba][1]}</p>}
              </div>
              {grupo.abas.length > 1 && (
                <nav className="cp-sub" aria-label={grupo.rotulo}>
                  {grupo.abas.map((x) => (
                    <button key={x.id} type="button" className={`ci-chip ${x.id === aba ? 'is-on' : ''}`} aria-current={x.id === aba ? 'page' : undefined} onClick={() => ir(x.id)}>
                      {x.rotulo}
                      {x.id === 'chat' && chatNaoLidas > 0 && <em className="cp-sub-num num">{chatNaoLidas > 99 ? '99+' : chatNaoLidas}</em>}
                    </button>
                  ))}
                </nav>
              )}
            </header>

            <div className="cp-corpo">
              {aba === 'unidades' &&
                (empresa ? (
                  <VisaoEmpresa
                    empresaId={empresa.id}
                    nome={empresa.nome}
                    segmento={empresa.segmento}
                    cor={empresa.cor}
                    unidades={empresa.unidades.filter((u) => u.status === 'ativa')}
                    vivo={vivo}
                    onVoltar={() => abrirEmpresa(null)}
                    onEntrar={entrar}
                    onVerFila={(u) => ir('filas', u)}
                    onAbrirConversaAqui={onAbrirConversaAqui}
                  />
                ) : visaoUn === 'tabela' ? (
                  <PlacarRede onVerFila={(u) => ir('filas', u)} onAbrirAqui={onEntrarAqui} extra={<>{seletorVisao}{novaUnidade}</>} />
                ) : (
                  <Unidades vivo={vivo} onAbrirEmpresa={abrirEmpresa} onEntrar={entrar} onVerFila={(u) => ir('filas', u)} extra={<>{seletorVisao}{novaUnidade}</>} />
                ))}
              {aba === 'filas' && <Filas vivo={vivo} unidadeInicial={filaUnidade} onAbrirConversaAqui={onAbrirConversaAqui} />}
              {aba === 'whatsapp' && <WhatsAppRede onToast={onToast} />}
              {aba === 'territorio' && (
                <div className="rede-territorio">
                  <MapaDaUnidade soRede onEntrar={onEntrarAqui} onEntrarOutra={(id) => entrar(id)} />
                </div>
              )}
              {aba === 'gestao' && <GestaoModule unidadeAtualId={null} multi abrir={() => {}} naCentral={{ empresas: rede.empresas.map((e) => ({ id: e.id, nome: e.nome })) }} />}
              {aba === 'financeiro' && <FinanceiroRede onEntrar={(id) => abrirUnidade(id, 'cash').catch((e) => onToast((e as Error).message))} />}
              {aba === 'relatorios' && <RelatoriosRede />}
              {aba === 'agenda' && <EquipeOperacao onToast={onToast} />}
              {aba === 'chat' && <ChatInterno className="is-central" />}
              {aba === 'regras' && <RegrasDaEmpresa onToast={onToast} />}
              {aba === 'conexoes' && <ConexoesDaEmpresa onToast={onToast} />}
              {aba === 'catalogo' && <CatalogoEmpresa onToast={onToast} />}
              {(['empresas', 'pessoas', 'cargos', 'auditoria'] as AbaCentral[]).includes(aba) && (
                <div className="ct-gestao">
                  <RedeModule key={aba} secao={aba as 'empresas' | 'pessoas' | 'cargos' | 'auditoria'} onToast={onToast} />
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

type Vivo = ReturnType<typeof useRedeAoVivo>;

// ─── Unidades: um cartão por unidade, agrupadas pela empresa ─────────────────
function Unidades({
  vivo,
  onAbrirEmpresa,
  onEntrar,
  onVerFila,
  extra,
}: {
  vivo: Vivo;
  onAbrirEmpresa: (id: string) => void;
  onEntrar: (id: string) => Promise<void> | void;
  onVerFila: (unidade: string) => void;
  extra?: React.ReactNode;
}) {
  const rede = useRede();
  const [q, setQ] = useState('');
  const [indo, setIndo] = useState('');
  const porId = useMemo(() => new Map((vivo.placar || []).map((l) => [l.id, l])), [vivo.placar]);
  const grupos = useMemo(
    () =>
      rede.empresas
        .map((e) => ({ ...e, unidades: e.unidades.filter((u) => u.status === 'ativa' && (!q || semAcento(`${e.nome} ${u.nome} ${u.cidade} ${u.uf}`).includes(semAcento(q)))) }))
        .filter((e) => e.unidades.length),
    [rede.empresas, q]
  );
  const total = rede.empresas.reduce((n, e) => n + e.unidades.filter((u) => u.status === 'ativa').length, 0);

  return (
    <>
      <div className="ct-barra">
        <label className="ct-busca">
          <Search size={16} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`在 ${total} 家门店中搜索`} aria-label="搜索门店" />
        </label>
        <span className="ct-barra-fim">{extra}</span>
      </div>

      {grupos.map((e) => {
        const ls = e.unidades.map((u) => porId.get(u.id)).filter(Boolean) as LinhaPlacar[];
        const soma = (f: (l: LinhaPlacar) => number) => ls.reduce((s, l) => s + f(l), 0);
        return (
          <section key={e.id} className="ct-linha-empresa" aria-label={e.nome} style={{ ['--n' as string]: Math.min(3, Math.max(1, e.unidades.length)), ['--r' as string]: Math.ceil(Math.max(1, e.unidades.length) / 3) }}>
            <button type="button" className="ct-cartao-empresa" style={{ ['--cor' as string]: e.cor }} onClick={() => onAbrirEmpresa(e.id)}>
              <span className="ct-cartao-empresa-topo">
                <small>{e.segmento || '企业'}</small>
                <span className="ct-seta" aria-hidden>
                  <ArrowUpRight size={16} />
                </span>
              </span>
              <strong>{e.nome}</strong>
              <span className="ct-cartao-empresa-num num">{brl(soma((l) => l.fechadoValor || 0))}</span>
              <span className="ct-cartao-empresa-sub">
                今日成交 · {soma((l) => l.esperando)} 个等待
              </span>
              <span className="ct-cartao-empresa-pe">
                查看这 {e.unidades.length} 家门店的汇总
              </span>
            </button>
            {e.unidades.map((u) => (
              <CartaoUnidade
                key={u.id}
                u={u}
                l={porId.get(u.id)}
                agora={vivo.agora}
                aberta={u.id === rede.unidadeAtual?.id}
                indo={indo === u.id}
                onEntrar={async () => {
                  setIndo(u.id);
                  await onEntrar(u.id);
                  setIndo('');
                }}
                onVerFila={() => onVerFila(u.id)}
              />
            ))}
          </section>
        );
      })}
      {grupos.length === 0 && <div className="pg-vazio">没有找到该名称的门店。</div>}
    </>
  );
}

function CartaoUnidade({ u, l, agora, aberta, indo, onEntrar, onVerFila }: { u: Unidade; l?: LinhaPlacar; agora: number; aberta: boolean; indo: boolean; onEntrar: () => void; onVerFila: () => void }) {
  const minEspera = l?.maisAntigo ? (agora - Date.parse(l.maisAntigo)) / 60000 : 0;
  const pct = l?.meta ? Math.round(((l.fechadoMes || 0) / l.meta) * 100) : null;
  const waOk = l ? l.whatsapp.total > 0 && l.whatsapp.conectados === l.whatsapp.total : false;
  return (
    <article className="ct-cartao">
      <header className="ct-cartao-cab">
        <span>
          <strong>{u.nome}</strong>
          <small>
            {ondeFica(u) || '无地址'}
            {aberta ? ' · 上次打开' : ''}
          </small>
        </span>
        <button type="button" className="ct-redondo" onClick={onEntrar} disabled={indo} aria-label={`进入 ${u.nome}`} title="进入门店">
          {indo ? '…' : <ArrowUpRight size={16} />}
        </button>
      </header>
      <div className="ct-cartao-grande num">{l ? (l.fechadoValor !== null ? brl(l.fechadoValor) : `${l.fechados} 笔销售`) : '–'}</div>
      <small className="ct-cartao-legenda">今日成交{l && l.fechadoValor !== null ? ` · ${l.fechados} 笔销售` : ''}</small>
      {pct !== null && (
        <div className="ct-meta">
          <span className="ct-meta-trilho" aria-hidden>
            <span style={{ width: `${Math.min(100, pct)}%` }} className={pct >= 100 ? 'is-batida' : ''} />
          </span>
          <small className="num">{pct}% 目标完成</small>
        </div>
      )}
      <div className="ct-cartao-pe">
        <button type="button" className={`ct-tag ${!l?.esperando ? '' : minEspera > 60 ? 'is-grave' : minEspera > 15 ? 'is-alerta' : 'is-leve'}`} onClick={onVerFila} disabled={!l?.esperando}>
          {l ? (l.esperando ? `${l.esperando} 个等待 · ${espera(l.maisAntigo, agora)}` : '无人等待') : '…'}
        </button>
        <span className={`ct-wa ${waOk ? 'is-ok' : ''}`} title={waOk ? 'WhatsApp 在线' : 'WhatsApp 离线或未配置号码'}>
          <MessageCircle size={13} aria-hidden /> {!l ? '' : l.whatsapp.total === 0 ? '未配置号码' : waOk ? '在线' : '离线'}
        </span>
      </div>
    </article>
  );
}

// ─── Uma empresa com todas as unidades lado a lado ──────────────────────────
function VisaoEmpresa({
  empresaId,
  nome,
  segmento,
  cor,
  unidades,
  vivo,
  onVoltar,
  onEntrar,
  onVerFila,
  onAbrirConversaAqui,
}: {
  empresaId: string;
  nome: string;
  segmento: string;
  cor: string;
  unidades: Unidade[];
  vivo: Vivo;
  onVoltar: () => void;
  onEntrar: (id: string) => Promise<void> | void;
  onVerFila: (unidade: string) => void;
  onAbrirConversaAqui: (contatoId: string) => void;
}) {
  const porId = useMemo(() => new Map((vivo.placar || []).map((l) => [l.id, l])), [vivo.placar]);
  const ls = unidades.map((u) => porId.get(u.id)).filter(Boolean) as LinhaPlacar[];
  const soma = (f: (l: LinhaPlacar) => number) => ls.reduce((s, l) => s + f(l), 0);
  const meta = soma((l) => l.meta || 0);
  const mes = soma((l) => l.fechadoMes || 0);
  const cidades = [...new Set(unidades.map((u) => u.cidade).filter(Boolean))];
  const maxDia = Math.max(1, ...ls.flatMap((l) => (l.serie14 || []).map((d) => d.valor || 0)));
  const maxEtapa = Math.max(1, ...ls.flatMap((l) => (l.etapas || []).map((e) => e.qtd)));
  const maxFechado = Math.max(1, ...ls.map((l) => l.fechadoValor || 0));
  const filaDe = (id: string) => (vivo.fila || []).filter((i) => i.unidadeId === id);
  void empresaId;

  return (
    <div className="ct-empresa-visao" style={{ ['--cor' as string]: cor }}>
      <div className="ct-heroi">
        <div>
          <button type="button" className="ct-redondo ct-voltar" onClick={onVoltar} aria-label="返回连锁网络">
            <ArrowLeft size={18} />
          </button>
          <h1>{nome}</h1>
          <div className="ct-chips">
            {segmento && <span>{segmento}</span>}
            <span>
              {unidades.length} 家门店
            </span>
            {cidades.length > 0 && <span>{cidades.slice(0, 4).join(', ')}{cidades.length > 4 ? '…' : ''}</span>}
          </div>
        </div>
        <dl className="ct-kpis">
          <div>
            <dd className="num">{brl(soma((l) => l.fechadoValor || 0))}</dd>
            <dt>今日成交 · {soma((l) => l.fechados)} 笔销售</dt>
          </div>
          <div>
            <dd className="num">{brl(soma((l) => l.mesaValor || 0))}</dd>
            <dt>当前在谈</dt>
          </div>
          <div>
            <dd className="num">
              {soma((l) => l.esperando)}
              {soma((l) => l.esperando) > 0 && <em className="ct-tag is-alerta">等待中</em>}
            </dd>
            <dt>未回复客户</dt>
          </div>
          {meta > 0 && (
            <div>
              <dd className="num">{Math.round((mes / meta) * 100)}%</dd>
              <dt>月度目标完成（{brl(meta)}）</dt>
            </div>
          )}
        </dl>
      </div>

      <section className="ct-colunas" style={{ ['--n' as string]: Math.min(unidades.length, 4) }} aria-label={`${nome} 的门店`}>
        {unidades.map((u) => {
          const l = porId.get(u.id);
          const pct = l?.meta ? Math.round(((l.fechadoMes || 0) / l.meta) * 100) : null;
          const waOk = l ? l.whatsapp.total > 0 && l.whatsapp.conectados === l.whatsapp.total : false;
          const fila = filaDe(u.id);
          const etapas = l?.etapas || [];
          return (
            <article key={u.id} className="ct-coluna">
              <header className="ct-cartao-cab">
                <span>
                  <strong>{u.nome}</strong>
                  <small>{ondeFica(u) || '无地址'}</small>
                </span>
                <button type="button" className="ct-redondo is-escuro" onClick={() => onEntrar(u.id)} aria-label={`进入 ${u.nome}`} title="进入门店">
                  <ArrowUpRight size={16} />
                </button>
              </header>

              <div className="ct-coluna-num">
                <div>
                  <b className="num">{l ? brl(l.fechadoValor || 0) : '–'}</b>
                  <small>今日成交</small>
                </div>
                {pct !== null && <Anel pct={pct} />}
              </div>

              <div className="ct-bloco">
                <span className="ct-bloco-titulo">近 14 天</span>
                <div className="ct-barras" aria-label="每日成交">
                  {(l?.serie14 || []).map((d) => (
                    <span key={d.dia} title={`${d.dia.split('-').reverse().slice(0, 2).join('/')}: ${brl(d.valor || 0)}`}>
                      <i style={{ height: `${Math.max(4, ((d.valor || 0) / maxDia) * 100)}%` }} className={d.valor ? 'is-cheia' : ''} />
                    </span>
                  ))}
                </div>
              </div>

              <div className="ct-bloco">
                <span className="ct-bloco-titulo">当前销售漏斗</span>
                <ul className="ct-funil">
                  {etapas.map((e) => (
                    <li key={e.etapa}>
                      <span>{e.nome}</span>
                      <span className="ct-funil-trilho" aria-hidden>
                        <i style={{ width: `${(e.qtd / maxEtapa) * 100}%` }} />
                      </span>
                      <b className="num">{e.qtd}</b>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="ct-bloco">
                <span className="ct-bloco-titulo">
                  等待回复
                  {fila.length > 0 && <em className="ct-tag is-alerta">{fila.length}</em>}
                </span>
                {fila.length === 0 ? (
                  <p className="ct-vazio">无人等待。</p>
                ) : (
                  <ul className="ct-mini-fila">
                    {fila.slice(0, 4).map((i) => (
                      <li key={i.contatoId}>
                        <button type="button" onClick={() => abrirConversaNaUnidade(i.unidadeId, i.contatoId, onAbrirConversaAqui)}>
                          <span className="ct-iniciais" aria-hidden>
                            {i.nome
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((p) => p[0])
                              .join('')
                              .toUpperCase()}
                          </span>
                          <span>
                            <strong>{i.nome}</strong>
                            <small>{i.trecho}</small>
                          </span>
                          <em className={`num ${urgencia(i.desde, vivo.agora)}`}>{espera(i.desde, vivo.agora)}</em>
                        </button>
                      </li>
                    ))}
                    {fila.length > 4 && (
                      <li>
                        <button type="button" className="ct-mais" onClick={() => onVerFila(u.id)}>
                          查看队列中的 {fila.length} 个
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </div>

              <footer className="ct-coluna-pe">
                <span>
                  <small>响应</small>
                  <b className="num">{l?.respostaMin == null ? '—' : l.respostaMin < 1 ? '< 1 分钟' : `${Math.round(l.respostaMin)} 分钟`}</b>
                </span>
                <span>
                  <small>转化率</small>
                  <b className="num">{l?.conversao == null ? '—' : `${l.conversao}%`}</b>
                </span>
                <span>
                  <small>WhatsApp</small>
                  <b className={waOk ? 'is-ok' : 'is-ruim'}>{!l ? '…' : l.whatsapp.total === 0 ? '未配置号码' : waOk ? '在线' : '离线'}</b>
                </span>
              </footer>
            </article>
          );
        })}
      </section>

      {ls.length > 1 && (
        <section className="ct-painel" aria-label="门店对比">
          <header>
            <h2>今日成交排行</h2>
          </header>
          <ul className="ct-comparar">
            {[...unidades]
              .sort((a, b) => (porId.get(b.id)?.fechadoValor || 0) - (porId.get(a.id)?.fechadoValor || 0))
              .map((u) => {
                const l = porId.get(u.id);
                return (
                  <li key={u.id}>
                    <span>{u.nome}</span>
                    <span className="ct-comparar-trilho" aria-hidden>
                      <i style={{ width: `${((l?.fechadoValor || 0) / maxFechado) * 100}%` }} />
                    </span>
                    <b className="num">{brl(l?.fechadoValor || 0)}</b>
                  </li>
                );
              })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Anel({ pct }: { pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <span className="ct-anel" title={`${pct}% 月度目标完成`}>
      <svg viewBox="0 0 64 64" aria-hidden>
        <circle cx="32" cy="32" r={r} className="ct-anel-fundo" />
        <circle cx="32" cy="32" r={r} className={`ct-anel-valor ${pct >= 100 ? 'is-batida' : ''}`} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, pct / 100))} />
      </svg>
      <b className="num">{pct}%</b>
      <small>目标</small>
    </span>
  );
}

// ─── Filas: uma coluna por unidade ───────────────────────────────────────────
function Filas({ vivo, unidadeInicial, onAbrirConversaAqui }: { vivo: Vivo; unidadeInicial?: string; onAbrirConversaAqui: (id: string) => void }) {
  const rede = useRede();
  const [modo, setModo] = useState<'colunas' | 'lista'>(() => (localStorage.getItem('zf-filas-modo') as 'colunas' | 'lista') || 'colunas');
  const [empresa, setEmpresa] = useState<string>(() => (unidadeInicial ? rede.empresas.find((e) => e.unidades.some((u) => u.id === unidadeInicial))?.id || '' : ''));
  const [abrindo, setAbrindo] = useState('');
  const trocarModo = (m: 'colunas' | 'lista') => {
    localStorage.setItem('zf-filas-modo', m);
    setModo(m);
  };
  const unidades = rede.empresas
    .filter((e) => !empresa || e.id === empresa)
    .flatMap((e) => e.unidades.filter((u) => u.status === 'ativa').map((u) => ({ ...u, empresa: e.nome, cor: e.cor })));
  const porUnidade = new Map<string, ItemFila[]>();
  for (const i of vivo.fila || []) porUnidade.set(i.unidadeId, [...(porUnidade.get(i.unidadeId) || []), i]);
  const ordenadas = [...unidades].sort((a, b) => (porUnidade.get(b.id)?.length || 0) - (porUnidade.get(a.id)?.length || 0));

  return (
    <>
      <div className="ct-barra">
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="企业">
          <button type="button" role="radio" aria-checked={!empresa} className={!empresa ? 'is-on' : ''} onClick={() => setEmpresa('')}>
            全部
          </button>
          {rede.empresas.map((e) => (
            <button key={e.id} type="button" role="radio" aria-checked={empresa === e.id} className={empresa === e.id ? 'is-on' : ''} onClick={() => setEmpresa(e.id)}>
              <i style={{ background: e.cor }} aria-hidden /> {e.nome}
            </button>
          ))}
        </div>
        <div className="ct-pilulas is-filtro" role="radiogroup" aria-label="显示方式">
          <button type="button" role="radio" aria-checked={modo === 'colunas'} className={modo === 'colunas' ? 'is-on' : ''} onClick={() => trocarModo('colunas')}>
            按门店
          </button>
          <button type="button" role="radio" aria-checked={modo === 'lista'} className={modo === 'lista' ? 'is-on' : ''} onClick={() => trocarModo('lista')}>
            单列表
          </button>
        </div>
      </div>

      {modo === 'lista' ? (
        <FilaRede unidadeInicial={unidadeInicial} onAbrirAqui={onAbrirConversaAqui} />
      ) : (
        <div className="ct-kanban">
          {ordenadas.map((u) => {
            const itens = porUnidade.get(u.id) || [];
            return (
              <section key={u.id} className={`ct-kanban-col ${u.id === unidadeInicial ? 'is-destaque' : ''}`} aria-label={`${u.nome} 的队列`}>
                <header>
                  <i style={{ background: u.cor }} aria-hidden />
                  <span>
                    <strong>{u.nome}</strong>
                    <small>{u.empresa}</small>
                  </span>
                  <em className={`ct-tag ${itens.length ? 'is-alerta' : ''}`}>{itens.length}</em>
                </header>
                {itens.length === 0 ? (
                  <p className="ct-vazio">无人等待。</p>
                ) : (
                  <ul>
                    {itens.map((i) => (
                      <li key={i.contatoId}>
                        <button
                          type="button"
                          disabled={abrindo === i.contatoId}
                          onClick={async () => {
                            setAbrindo(i.contatoId);
                            try {
                              await abrirConversaNaUnidade(i.unidadeId, i.contatoId, onAbrirConversaAqui);
                            } finally {
                              setAbrindo('');
                            }
                          }}
                        >
                          <span className="ct-kanban-topo">
                            <strong>{i.nome}</strong>
                            <em className={`num ${urgencia(i.desde, vivo.agora)}`}>{espera(i.desde, vivo.agora)}</em>
                          </span>
                          <span className="ct-kanban-msg">{i.trecho}</span>
                          <span className="ct-kanban-pe">
                            <small className={i.atendente ? '' : 'is-sem'}>{i.meu ? '由您接待' : i.atendente ? `由 ${i.atendente} 接待` : '无接待人员'}</small>
                            <span>{abrindo === i.contatoId ? '正在打开…' : '回复'}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
