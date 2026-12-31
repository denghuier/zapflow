import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeDollarSign,
  CalendarClock,
  ConciergeBell,
  Headset,
  HeartHandshake,
  Inbox,
  LayoutGrid,
  MessageSquareText,
  Settings2,
  Shuffle,
  ShoppingBag,
  Stethoscope,
  Trash2,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';

// Central de atendimento das Conversas (inspirada no Pulso): setores, fila de cada
// um, quem espera há mais tempo e quem da equipe está online.

export type Pessoa = { id: string; nome: string; online: boolean };
export type CartaoSetor = {
  id: string | null;
  nome: string;
  cor: string;
  todos: boolean;
  membros: Pessoa[];
  esperando: number;
  emAtendimento: number;
  naFila: number;
  maiorEspera: string | null;
  lista: { id: string; nome: string; trecho: string; desde: string; atendente: string | null }[];
};
export type Central = {
  esperando: number;
  emAtendimento: number;
  naFila: number;
  maiorEspera: string | null;
  finalizadasHoje: number;
  equipe: Pessoa[];
  eu: { id: string; disponivel: boolean; setores: string[]; minhas: { id: string; nome: string }[] };
  distribuicao: Distribuicao;
  setores: CartaoSetor[];
  cores: string[];
  podeOrganizar: boolean;
};
export type Distribuicao = { ligada: boolean; limite: number; voltaParaQuem: boolean };
/** 'all' = todos os setores; 'none' = sem setor; senão, o id do setor. */
export type SetorFiltro = 'all' | 'none' | string;

const ESPERA_AVISO = 10;
const ESPERA_ATRASO = 30;

const ICONES: [RegExp, React.ComponentType<{ size?: number; strokeWidth?: number }>][] = [
  [/p[oó]s[- ]|relacionament|fideli|retorno/i, HeartHandshake],
  [/financ|caixa|cobran|pagament|boleto/i, Wallet],
  [/comerc|venda|or[cç]ament|proposta/i, BadgeDollarSign],
  [/agend|marca[cç]|hor[aá]rio/i, CalendarClock],
  [/recep|atendiment|balc/i, ConciergeBell],
  [/entrega|log[ií]stic|frete/i, Truck],
  [/pedido|loja|compra/i, ShoppingBag],
  [/m[eé]dic|cl[ií]nic|consult|triag|dentist/i, Stethoscope],
  [/suporte|sac|ouvid/i, Headset],
];
export const iconeDoSetor = (nome: string, semSetor = false) => (semSetor ? Inbox : ICONES.find(([re]) => re.test(nome))?.[1] || Users);

export function minutosDesde(iso: string | null | undefined) {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 60_000)) : null;
}
export function tempoDeEspera(min: number | null) {
  if (min === null) return '';
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}小时${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;
  return `${Math.floor(h / 24)} 天`;
}
const tomDaEspera = (min: number | null) => (min === null ? '' : min >= ESPERA_ATRASO ? 'is-atraso' : min >= ESPERA_AVISO ? 'is-aviso' : '');
const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

/** Busca a Central a cada 15 s enquanto as Conversas estão abertas (e marca a pessoa como online). */
export function useCentralAtendimento(ativo: boolean) {
  const [central, setCentral] = useState<Central | null>(null);
  const recarregar = useCallback(async () => {
    const r = await fetch('/api/conversas/central').catch(() => null);
    if (r?.ok) setCentral(await r.json());
  }, []);
  useEffect(() => {
    if (!ativo) return;
    void recarregar();
    const iv = setInterval(() => document.visibilityState === 'visible' && void recarregar(), 15_000);
    return () => clearInterval(iv);
  }, [ativo, recarregar]);
  return { central, recarregar };
}

function Rostos({ pessoas, max = 4 }: { pessoas: Pessoa[]; max?: number }) {
  const online = pessoas.filter((p) => p.online).length;
  const ordem = [...pessoas].sort((a, b) => Number(b.online) - Number(a.online));
  return (
    <div className="ca-rostos">
      <span className="ca-rostos-pilha">
        {ordem.slice(0, max).map((p) => (
          <span key={p.id} className={`ca-rosto ${p.online ? 'is-online' : ''}`} title={`${p.nome}${p.online ? ' · 在线' : ''}`}>
            {iniciais(p.nome)}
          </span>
        ))}
        {ordem.length > max && <span className="ca-rosto is-mais">+{ordem.length - max}</span>}
      </span>
      <span>
        {online} / {pessoas.length} 在线
      </span>
    </div>
  );
}

/** Coluna de setores, à esquerda da lista de conversas. */
export function TrilhoDeSetores({
  central,
  filtro,
  mudar,
  centralAberta,
  abrirCentral,
  abrirSetores,
}: {
  central: Central | null;
  filtro: SetorFiltro;
  mudar: (f: SetorFiltro) => void;
  centralAberta: boolean;
  abrirCentral: () => void;
  abrirSetores: () => void;
}) {
  const setores = central?.setores || [];
  return (
    <nav className="ca-trilho" aria-label="部门">
      <button type="button" className={`ca-trilho-item ${filtro === 'all' ? 'on' : ''}`} onClick={() => (mudar('all'), abrirCentral())} aria-pressed={filtro === 'all' && centralAberta}>
        <span className={`ca-trilho-icone ${centralAberta ? 'is-central' : ''}`}>
          <LayoutGrid size={17} />
          {central && central.esperando > 0 && <b className="ca-badge">{central.esperando}</b>}
        </span>
        <small>中心</small>
      </button>
      {setores.map((s) => {
        const I = iconeDoSetor(s.nome, s.id === null);
        const chave = s.id ?? 'none';
        return (
          <button key={chave} type="button" className={`ca-trilho-item ${filtro === chave ? 'on' : ''}`} onClick={() => mudar(chave)} aria-pressed={filtro === chave} title={s.nome}>
            <span className="ca-trilho-icone" style={{ '--cor': s.cor } as React.CSSProperties}>
              <I size={17} />
              {s.esperando > 0 && <b className="ca-badge">{s.esperando}</b>}
            </span>
            <small>{s.nome}</small>
          </button>
        );
      })}
      {central?.podeOrganizar && (
        <button type="button" className="ca-trilho-item ca-trilho-fim" onClick={abrirSetores}>
          <span className="ca-trilho-icone">
            <Settings2 size={16} />
          </span>
          <small>部门</small>
        </button>
      )}
    </nav>
  );
}

/** Os cartões dos setores, no lugar da conversa. */
export function PainelCentral({
  central,
  abrirConversa,
  mudarDisponivel,
  abrirSetores,
}: {
  central: Central | null;
  abrirConversa: (id: string) => void;
  mudarDisponivel: (v: boolean) => void;
  abrirSetores: () => void;
}) {
  if (!central) return <div className="ca-painel ca-carregando">正在加载中心…</div>;
  const maior = minutosDesde(central.maiorEspera);
  const souOnline = central.eu.disponivel;
  return (
    <div className="ca-painel">
      <header className="ca-topo">
        <div>
          <span className="ca-olho">客服中心</span>
          <h2>{central.esperando ? `${central.esperando} ${central.esperando === 1 ? '位客户等待回复' : '位客户等待回复'}` : '当前无人等待回复 👌'}</h2>
          <p>
            {central.emAtendimento} 接待中 · {central.naFila} 排队中 · 今日已完成 {central.finalizadasHoje}
            {maior !== null && central.esperando > 0 && <span className={tomDaEspera(maior)}> · 最长等待 {tempoDeEspera(maior)}</span>}
          </p>
          {central.distribuicao.ligada && (
            <button type="button" className="ca-selo-auto" onClick={central.podeOrganizar ? abrirSetores : undefined} disabled={!central.podeOrganizar} title="新对话会自动分配给在线且当前对话最少的成员。">
              <Shuffle size={13} /> 自动分配
              {central.distribuicao.limite ? ` · 每人最多 ${central.distribuicao.limite} 个` : ''}
            </button>
          )}
        </div>
        <div className="ca-topo-acoes">
          <button type="button" className={`ca-disponivel ${souOnline ? 'on' : ''}`} onClick={() => mudarDisponivel(!souOnline)} aria-pressed={souOnline}>
            <i aria-hidden="true" />
            {souOnline ? '在线' : '离开'}
          </button>
          <Rostos pessoas={central.equipe} max={6} />
        </div>
      </header>
      {central.setores.length <= 1 && central.podeOrganizar && (
        <div className="ca-dica">
          <span>按部门划分对话（销售、财务、售后…）。每个部门有独立的队列，只有该部门的接待人员会从中接单。</span>
          <button type="button" className="btn btn-acao" onClick={abrirSetores}>
            创建部门
          </button>
        </div>
      )}
      <div className="ca-grade">
        {central.setores.map((s) => {
          const I = iconeDoSetor(s.nome, s.id === null);
          return (
            <section key={s.id ?? 'none'} className={`ca-cartao ${s.esperando ? 'tem-espera' : ''}`} style={{ '--cor': s.cor } as React.CSSProperties}>
              <header>
                <span className="ca-cartao-icone">
                  <I size={17} />
                </span>
                <strong>{s.nome}</strong>
              </header>
              <div className="ca-numeros">
                <div className={s.esperando ? 'is-quente' : ''}>
                  <b>{s.esperando}</b>
                  <small>等待中</small>
                </div>
                <div>
                  <b>{s.emAtendimento}</b>
                  <small>接待中</small>
                </div>
                <div>
                  <b>{s.naFila}</b>
                  <small>排队中</small>
                </div>
              </div>
              <ul className="ca-lista">
                {s.lista.length ? (
                  s.lista.map((c) => {
                    const m = minutosDesde(c.desde);
                    return (
                      <li key={c.id}>
                        <button type="button" onClick={() => abrirConversa(c.id)}>
                          <strong>{c.nome}</strong>
                          <span>{c.trecho}</span>
                          <em className={tomDaEspera(m)}>{tempoDeEspera(m)}</em>
                        </button>
                      </li>
                    );
                  })
                ) : (
                  <li className="ca-vazio">暂无等待。👌</li>
                )}
              </ul>
              <footer>
                <Rostos pessoas={s.membros} />
                {s.todos && s.id !== null && <small className="ca-todos">任何人</small>}
              </footer>
            </section>
          );
        })}
      </div>
    </div>
  );
}

type SetorCru = { id: string; nome: string; cor: string; membros: string[] };

/** Criar, editar e apagar setores, e escolher quem atende em cada um. */
export function GerenciarSetores({
  atendentes,
  cores,
  fechar,
  mudou,
  onToast,
}: {
  atendentes: { id: string; nome: string }[];
  cores: string[];
  fechar: () => void;
  mudou: () => void;
  onToast: (m: string) => void;
}) {
  const [setores, setSetores] = useState<SetorCru[]>([]);
  const [rasc, setRasc] = useState<{ id?: string; nome: string; cor: string; membros: string[] } | null>(null);
  const [dist, setDist] = useState<Distribuicao | null>(null);
  const [enc, setEnc] = useState<{ ligada: boolean; texto: string } | null>(null);
  const [encTexto, setEncTexto] = useState('');
  useEffect(() => {
    fetch('/api/conversas/encerramento')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        setEnc(j.encerramento);
        setEncTexto(j.encerramento.texto);
      })
      .catch(() => {});
  }, []);
  async function mudarEnc(parte: Partial<{ ligada: boolean; texto: string }>, aviso: string) {
    const r = await fetch('/api/conversas/encerramento', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parte) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return onToast(j.error || '保存结束语失败。');
    setEnc(j.encerramento);
    setEncTexto(j.encerramento.texto);
    onToast(aviso);
  }
  useEffect(() => {
    fetch('/api/conversas/distribuicao')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setDist(j.distribuicao))
      .catch(() => {});
  }, []);
  async function mudarDist(parte: Partial<Distribuicao>) {
    const r = await fetch('/api/conversas/distribuicao', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parte) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return onToast(j.error || '修改分配设置失败。');
    setDist(j.distribuicao);
    if (parte.ligada !== undefined)
      onToast(parte.ligada ? `已开启自动分配${j.entregues ? `：${j.entregues} 个排队中的对话已分配` : ''}。` : '已关闭自动分配。新对话将留在队列中。');
    mudou();
  }
  const carregar = useCallback(async () => {
    const r = await fetch('/api/conversas/setores');
    if (r.ok) setSetores((await r.json()).setores);
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar]);

  async function salvar() {
    if (!rasc) return;
    const r = await fetch(rasc.id ? `/api/conversas/setores/${rasc.id}` : '/api/conversas/setores', {
      method: rasc.id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: rasc.nome, cor: rasc.cor, membros: rasc.membros }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return onToast(j.error || '保存部门失败。');
    onToast(rasc.id ? '部门已保存。' : `部门 ${rasc.nome} 已创建。`);
    setRasc(null);
    await carregar();
    mudou();
  }
  async function apagar(s: SetorCru) {
    const r = await fetch(`/api/conversas/setores/${s.id}`, { method: 'DELETE' });
    if (!r.ok) return onToast('删除部门失败。');
    onToast(`部门 ${s.nome} 已删除。其对话已移至“未分配部门”。`);
    await carregar();
    mudou();
  }
  const sugestoes = ['销售', '财务', '售后', '预约', '支持'].filter((n) => !setores.some((s) => s.nome.toLowerCase() === n.toLowerCase()));

  return (
    <div className="ca-modal-fundo" onClick={fechar}>
      <div className="ca-modal" role="dialog" aria-modal="true" aria-label="接待部门" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h3>部门与分配</h3>
            <p>每个部门有独立的队列。若未指定人员，门店内任何成员都可以接待。</p>
          </div>
          <button type="button" className="bento-arrow" onClick={fechar} aria-label="关闭">
            <X size={16} />
          </button>
        </header>
        {!rasc && dist && (
          <section className={`ca-dist ${dist.ligada ? 'on' : ''}`}>
            <label className="ca-dist-topo">
              <span className="ca-cartao-icone">
                <Shuffle size={16} />
              </span>
              <div>
                <strong>自动分配</strong>
                <small>每个新对话会自动分配给该部门内在线且当前对话最少的成员。若无人在线，则留在队列中直到有人上线。</small>
              </div>
              <input type="checkbox" role="switch" className="ca-chave" checked={dist.ligada} onChange={(e) => mudarDist({ ligada: e.target.checked })} aria-label="自动分配" />
            </label>
            {dist.ligada && (
              <div className="ca-dist-opcoes">
                <label>
                  <span>每人最多同时进行的对话数</span>
                  <select className="input" value={dist.limite} onChange={(e) => mudarDist({ limite: Number(e.target.value) })}>
                    <option value={0}>不限</option>
                    {[3, 5, 8, 10, 15, 20].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ca-dist-check">
                  <input type="checkbox" checked={dist.voltaParaQuem} onChange={(e) => mudarDist({ voltaParaQuem: e.target.checked })} />
                  <span>客户再次发消息时，优先分配给之前接待过他的成员（若其在线）</span>
                </label>
              </div>
            )}
          </section>
        )}
        {!rasc && enc && (
          <section className={`ca-dist ca-enc ${enc.ligada ? 'on' : ''}`}>
            <label className="ca-dist-topo">
              <span className="ca-cartao-icone">
                <MessageSquareText size={16} />
              </span>
              <div>
                <strong>结束语</strong>
                <small>点击“完成”后，客户会通过该对话的 WhatsApp 收到这条消息。仅在对话首次完成时发送。</small>
              </div>
              <input
                type="checkbox"
                role="switch"
                className="ca-chave"
                checked={enc.ligada}
                onChange={(e) => mudarEnc({ ligada: e.target.checked }, e.target.checked ? '已开启结束语。' : '已关闭结束语。')}
                aria-label="结束语"
              />
            </label>
            {enc.ligada && (
              <div className="ca-dist-opcoes">
                <textarea className="input ca-enc-texto" rows={3} maxLength={1000} value={encTexto} onChange={(e) => setEncTexto(e.target.value)} aria-label="结束语内容" />
                <div className="ca-enc-rodape">
                  <small>
                    <code>{'{nome}'}</code> 会替换为客户的名字，<code>{'{atendente}'}</code> 会替换为接待人员的名字。
                  </small>
                  <button type="button" className="btn" disabled={encTexto.trim() === enc.texto} onClick={() => mudarEnc({ texto: encTexto }, '结束语已保存。')}>
                    保存文本
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
        {rasc ? (
          <div className="ca-form">
            <label className="rede-campo">
              <span>名称</span>
              <input className="input" autoFocus value={rasc.nome} maxLength={40} placeholder="例如：财务" onChange={(e) => setRasc({ ...rasc, nome: e.target.value })} />
            </label>
            <div className="rede-campo">
              <span>颜色</span>
              <div className="ca-cores">
                {cores.map((c) => (
                  <button key={c} type="button" className={rasc.cor === c ? 'on' : ''} style={{ background: c }} onClick={() => setRasc({ ...rasc, cor: c })} aria-label={`颜色 ${c}`} aria-pressed={rasc.cor === c} />
                ))}
              </div>
            </div>
            <div className="rede-campo">
              <span>该部门的接待人员</span>
              <div className="ca-membros">
                {atendentes.map((a) => {
                  const on = rasc.membros.includes(a.id);
                  return (
                    <label key={a.id} className={on ? 'on' : ''}>
                      <input type="checkbox" checked={on} onChange={() => setRasc({ ...rasc, membros: on ? rasc.membros.filter((m) => m !== a.id) : [...rasc.membros, a.id] })} />
                      <span className="ca-rosto">{iniciais(a.nome)}</span>
                      {a.nome}
                    </label>
                  );
                })}
              </div>
              <small className="ca-ajuda">{rasc.membros.length ? `已选 ${rasc.membros.length} 人。只有他们会接手该部门的队列。` : '未指定人员：门店内任何人都可以接手该队列。'}</small>
            </div>
            <div className="ca-form-acoes">
              <button type="button" className="btn btn-quieto" onClick={() => setRasc(null)}>
                取消
              </button>
              <button type="button" className="btn btn-acao" disabled={!rasc.nome.trim()} onClick={salvar}>
                {rasc.id ? '保存' : '创建部门'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="ca-setores">
              {setores.map((s) => {
                const I = iconeDoSetor(s.nome);
                const nomes = s.membros.map((m) => atendentes.find((a) => a.id === m)?.nome).filter(Boolean);
                return (
                  <li key={s.id} style={{ '--cor': s.cor } as React.CSSProperties}>
                    <span className="ca-cartao-icone">
                      <I size={16} />
                    </span>
                    <div>
                      <strong>{s.nome}</strong>
                      <small>{nomes.length ? nomes.join(', ') : '门店内任何人'}</small>
                    </div>
                    <button type="button" className="btn btn-quieto" onClick={() => setRasc({ id: s.id, nome: s.nome, cor: s.cor, membros: s.membros })}>
                      编辑
                    </button>
                    <button type="button" className="bento-arrow" aria-label={`删除 ${s.nome}`} onClick={() => apagar(s)}>
                      <Trash2 size={14} />
                    </button>
                  </li>
                );
              })}
              {!setores.length && <li className="ca-vazio">暂无部门。所有对话都在同一个队列中。</li>}
            </ul>
            <div className="ca-form-acoes">
              {sugestoes.slice(0, 3).map((n) => (
                <button key={n} type="button" className="btn btn-quieto" onClick={() => setRasc({ nome: n, cor: cores[(setores.length + 1) % cores.length], membros: [] })}>
                  + {n}
                </button>
              ))}
              <button type="button" className="btn btn-acao" onClick={() => setRasc({ nome: '', cor: cores[(setores.length + 1) % cores.length], membros: [] })}>
                新建部门
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
