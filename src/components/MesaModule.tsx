// Minha mesa (V2): a tela inicial de cada pessoa, montada pelo cargo. O servidor decide os blocos
// (e só manda o que o cargo pode ver). Mesmo visual do Início da Central:
//   palco    → saudação, resumo do dia e "Agora" (as 4 coisas mais urgentes, cada uma clicável);
//   medidores → até 4 cartões com gráfico, escolhidos pelo que o cargo faz (vendas, cobrança, atendimento…);
//   listas   → só as que têm o que mostrar, mais agenda e mural compactos.
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlarmClock,
  ArrowUpRight,
  CalendarDays,
  Check,
  CircleDollarSign,
  ClipboardList,
  ConciergeBell,
  FileText,
  HandCoins,
  Hourglass,
  Layers,
  Megaphone,
  MessageCircle,
  Pin,
  ReceiptText,
  RefreshCw,
  Timer,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { chamar, reais } from '../lib/processos';
import { useSegurarBoasVindas } from '../lib/animacoes';
import { Colunas, Pilula, Relogio, Semicirculo } from './ui/Medidores';

type ItemAgenda = { tipo: 'equipe' | 'cliente'; id: string; titulo: string; sub: string; inicio: string; fim: string | null; diaInteiro: boolean; cor: string; pendente?: boolean; clienteId?: string };
type Post = { id: string; titulo: string; texto: string; onde: string; autor: string; criadoEm: string; fixado: boolean; pedeCiencia: boolean; lido: boolean; ciente: boolean };
type Valor = number | null;
type Mesa = {
  hoje: string;
  pessoa: { id: string; nome: string; cargo: string };
  blocos: string[];
  dados: {
    agenda?: { itens: ItemAgenda[] };
    recepcao?: { itens: { id: string; titulo: string; inicio: string; cliente: string; telefone: string; clienteId: string; quem: string; chegou: string | null; feito: boolean }[]; total: number; chegaram: number };
    conversas?: { total: number; minhas: number; itens: { id: string; nome: string; desde: string; previa: string; quem: string | null }[] };
    etapas?: { itens: { id: string; nome: string; processoId: string; processo: string; cliente: string; prevista: string | null; situacao: string }[]; atrasadas: number; hoje: number; total: number };
    propostas?: { total: number; valor: number; itens: { id: string; titulo: string; valor: number; cliente: string; clienteId: string; desde: string }[] };
    comissoes?: { aPagarCents: number; pagasCents: number; quantas: number };
    caixa?: { aReceberCents: number; vencidoCents: number; recebidoMesCents: number; venceHojeCents: number; venceHojeQtd: number };
    equipe?: { pessoas: { id: string; nome: string; estado: 'online' | 'folga' | 'fora'; plantao: boolean; cronometro: { desde: string; descricao: string } | null; compromissos: number }[]; online: number; folga: number; trabalhando: number };
    gargalos?: { numeros: { ativos: number; emDia: number; emRisco: number; atrasados: number; travados: number; esperandoCliente: number }; itens: { ir: { tipo: string; id: string }; titulo: string; cliente?: string; texto: string }[]; gargalos: { nome: string; atrasos: number; travas: number; mediaDias: number }[] };
    mural?: { posts: Post[] };
    horas?: { hoje: { feito: number; esperado: number }; semana: { feito: number; extra: number; esperado: number }; cronometro: { inicio: string; descricao: string } | null };
    vendas?: {
      escopo: 'unidade' | 'minhas';
      mes: { qtd: number; valor: Valor };
      passadoAteHoje: { qtd: number; valor: Valor };
      passadoInteiro: { qtd: number; valor: Valor };
      meta: Valor;
      funil: { etapa: string; nome: string; qtd: number; valor: Valor }[];
      abertos: { qtd: number; valor: Valor };
    };
    cobranca?: {
      vencidoCents: number;
      faixas: { rotulo: string; qtd: number; valorCents: number }[];
      devedores: { clienteId: string | null; nome: string; valorCents: number; qtd: number; dias: number }[];
      proximos7: { dia: string; valorCents: number }[];
      mes: { previstoCents: number; recebidoCents: number };
      pagar: { vencidoCents: number; semanaCents: number; itens: { titulo: string; dia: string; valorCents: number }[] };
    };
    atendimento?: { escopo: 'unidade' | 'minhas'; comigo: number; finalizadasHoje: number; mensagensHoje: number; porHora: number[]; respostaMin: number | null };
  } & Record<string, { erro?: string } | undefined>;
};

export type IrDaMesa = {
  cliente: (id: string) => void;
  processo: (id: string) => void;
  conversa: (id: string) => void;
  aba: (tab: string) => void;
};

const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, '0')}`;
const hora = (iso: string) => new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
const desde = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m} 分钟` : m < 1440 ? `${Math.floor(m / 60)}小时` : `${Math.floor(m / 1440)} ${Math.floor(m / 1440) === 1 ? '天' : '天'}`;
};
const curto = (v: number | null | undefined) => {
  if (v == null) return '—';
  if (Math.abs(v) >= 1_000_000) return `¥ ${(v / 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 1 })} 百万`;
  if (Math.abs(v) >= 10_000) return `¥ ${Math.round(v / 1000).toLocaleString('zh-CN')} 千`;
  return v.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 });
};
const curtoCents = (c: number) => curto(c / 100);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const diaCurto = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('zh-CN', { day: '2-digit', month: 'short' }).replace(' de ', ' ').replace('.', '');
const semana = (dia: string) => new Date(`${dia}T12:00:00`).toLocaleDateString('zh-CN', { weekday: 'short' }).replace('.', '');
function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好';
}

/** Variação contra o mesmo ponto do mês passado. */
function Variacao({ agora, antes }: { agora: number; antes: number }) {
  if (!antes) return agora ? <b className="is-sobe">新增</b> : <b className="is-neutro">±0</b>;
  const p = Math.round(((agora - antes) / antes) * 100);
  return <b className={p > 0 ? 'is-sobe' : p < 0 ? 'is-desce' : 'is-neutro'}>{p > 0 ? `+${p}%` : `${p}%`}</b>;
}

function Cabeca({ icone, titulo, ir, rotuloIr }: { icone: React.ReactNode; titulo: string; ir?: () => void; rotuloIr?: string }) {
  return (
    <header>
      <span className="ci-redondo ci-redondo-claro" aria-hidden>
        {icone}
      </span>
      <h3>{titulo}</h3>
      {ir && (
        <button type="button" className="ci-seta" aria-label={rotuloIr || `打开 ${titulo}`} onClick={ir}>
          <ArrowUpRight size={15} />
        </button>
      )}
    </header>
  );
}

type Foco = { id: string; icone: React.ReactNode; titulo: string; sub: string; tag?: string; quente?: boolean; onClick: () => void };

export function MesaModule({ ir, onToast }: { ir: IrDaMesa; onToast?: (m: string) => void }) {
  const [m, setM] = useState<Mesa | null>(null);
  const [erro, setErro] = useState('');
  useSegurarBoasVindas(!m && !erro);
  const [carregando, setCarregando] = useState(false);
  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setM(await chamar<Mesa>('/api/mesa'));
      setErro('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : '加载失败。');
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => {
    void carregar();
    const t = window.setInterval(() => void carregar(), 60_000);
    return () => window.clearInterval(t);
  }, [carregar]);

  if (!m) return <p className="cab-vazio">{erro || '正在布置您的工作台…'}</p>;
  const d = m.dados;
  const tem = (b: string) => m.blocos.includes(b) && d[b] && !(d[b] as { erro?: string }).erro;
  const chegou = async (id: string) => {
    try {
      await chamar(`/api/mesa/recepcao/${id}/chegou`, { method: 'POST' });
      onToast?.('已标记到达，接待人员已收到通知。');
      void carregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : '标记失败。');
    }
  };
  const ciente = async (p: Post) => {
    try {
      await chamar(`/api/equipe/mural/${p.id}/${p.pedeCiencia ? 'ciente' : 'lido'}`, { method: 'POST' });
      void carregar();
    } catch {}
  };
  const agoraH = new Date().getHours();

  // ── Agora: o que pede a pessoa primeiro ────────────────────────────────────
  const foco: Foco[] = [];
  if (tem('conversas') && d.conversas!.itens[0]) {
    const c = d.conversas!.itens[0];
    foco.push({ id: 'conv', icone: <MessageCircle size={15} />, titulo: c.nome, sub: d.conversas!.total > 1 ? `等待回复 · 队列中还有 ${d.conversas!.total - 1} 个` : '等待回复', tag: desde(c.desde), quente: true, onClick: () => ir.conversa(c.id) });
  }
  const proxChegada = tem('recepcao') ? d.recepcao!.itens.find((i) => !i.chegou && !i.feito) : undefined;
  if (proxChegada) foco.push({ id: 'rec', icone: <ConciergeBell size={15} />, titulo: proxChegada.cliente, sub: `${proxChegada.titulo}${proxChegada.quem ? ` · 接待 ${proxChegada.quem}` : ''}`, tag: hora(proxChegada.inicio), onClick: () => ir.cliente(proxChegada.clienteId) });
  const atrasada = tem('etapas') ? d.etapas!.itens.find((e) => e.situacao === 'atrasada' || e.situacao === 'travada' || e.situacao === 'hoje') : undefined;
  if (atrasada)
    foco.push({ id: 'eta', icone: <ClipboardList size={15} />, titulo: atrasada.nome, sub: `${atrasada.cliente} · ${atrasada.processo}`, tag: atrasada.situacao === 'hoje' ? '今天' : atrasada.situacao === 'atrasada' ? '已逾期' : '受阻', quente: atrasada.situacao !== 'hoje', onClick: () => ir.processo(atrasada.processoId) });
  const devedor = tem('cobranca') ? d.cobranca!.devedores[0] : undefined;
  if (devedor) foco.push({ id: 'dev', icone: <ReceiptText size={15} />, titulo: devedor.clienteId ? `催收 ${devedor.nome}` : '无客户的逾期分期', sub: `${curtoCents(devedor.valorCents)} · ${plural(devedor.qtd, '期', '期')}`, tag: `${devedor.dias} 天`, quente: devedor.dias > 7, onClick: () => (devedor.clienteId ? ir.cliente(devedor.clienteId) : ir.aba('cash')) });
  const proposta = tem('propostas') ? d.propostas!.itens[d.propostas!.itens.length - 1] : undefined;
  if (proposta) foco.push({ id: 'pro', icone: <FileText size={15} />, titulo: `跟进 ${proposta.cliente}`, sub: `${proposta.titulo} · ${curto(proposta.valor)}`, tag: `${desde(proposta.desde)}前`, onClick: () => ir.cliente(proposta.clienteId) });
  const garg = tem('gargalos') ? d.gargalos!.itens[0] : undefined;
  if (garg) foco.push({ id: 'gar', icone: <AlarmClock size={15} />, titulo: garg.titulo, sub: garg.texto, quente: true, onClick: () => ir.processo(garg.ir.id) });
  const proxEvento = tem('agenda') ? d.agenda!.itens.find((i) => i.pendente || (!i.diaInteiro && Date.parse(i.inicio) > Date.now())) : undefined;
  if (proxEvento) foco.push({ id: 'age', icone: <CalendarDays size={15} />, titulo: proxEvento.titulo, sub: proxEvento.pendente ? '请回复是否参加' : proxEvento.sub, tag: proxEvento.diaInteiro ? '今天' : hora(proxEvento.inicio), onClick: () => (proxEvento.clienteId ? ir.cliente(proxEvento.clienteId) : ir.aba('equipe')) });

  // ── Resumo numa frase ──────────────────────────────────────────────────────
  const partes: string[] = [];
  if (tem('conversas')) partes.push(d.conversas!.total ? plural(d.conversas!.total, '位客户等待回复', '位客户等待回复') : '无人等待回复');
  if (tem('recepcao') && d.recepcao!.total) partes.push(`${d.recepcao!.chegaram} / ${d.recepcao!.total} 位客户已到达`);
  if (tem('etapas') && d.etapas!.atrasadas) partes.push(plural(d.etapas!.atrasadas, '个逾期环节', '个逾期环节'));
  if (tem('cobranca') && d.cobranca!.vencidoCents) partes.push(`待催收逾期 ${curtoCents(d.cobranca!.vencidoCents)}`);
  if (tem('vendas') && d.vendas!.mes.qtd) partes.push(`${plural(d.vendas!.mes.qtd, '笔', '笔')}本月销售`);
  const resumo = partes.length ? `${partes[0][0].toUpperCase()}${partes[0].slice(1)}${partes.length > 1 ? `, ${partes.slice(1).join(', ')}` : ''}.` : '这里一切正常。';

  // ── Medidores: até 4, na ordem do que o cargo mais usa ─────────────────────
  const medidores: React.ReactNode[] = [];
  if (tem('vendas')) {
    const v = d.vendas!;
    const minhas = v.escopo === 'minhas';
    const comValor = v.mes.valor !== null;
    const alvo = v.meta ?? (comValor ? v.passadoInteiro.valor : v.passadoInteiro.qtd) ?? 0;
    const feito = comValor ? v.mes.valor || 0 : v.mes.qtd;
    medidores.push(
      <article key="vendas" className="ci-cartao">
        <Cabeca icone={<TrendingUp size={15} />} titulo={minhas ? '我的本月销售' : '门店销售'} ir={() => ir.aba('kanban')} />
        <p className="ci-numero">
          <strong className="num">{comValor ? curto(v.mes.valor) : plural(v.mes.qtd, '笔', '笔')}</strong>
          <span>
            <Variacao agora={comValor ? v.mes.valor || 0 : v.mes.qtd} antes={comValor ? v.passadoAteHoje.valor || 0 : v.passadoAteHoje.qtd} /> / 上月同日
          </span>
        </p>
        <Semicirculo
          valor={alvo ? pct(feito, alvo) : null}
          rotulo={v.meta ? '月度目标完成' : '上月全月'}
          centro={alvo ? `${pct(feito, alvo)}%` : '—'}
          sub={alvo ? `${comValor ? curto(feito) : feito} / ${comValor ? curto(alvo) : alvo}` : '无对比基准'}
        />
        <div className="ci-legenda">
          <span>{plural(v.mes.qtd, '笔成交', '笔成交')}</span>
        </div>
      </article>
    );
    if (v.funil.length) {
      const nomes = v.funil.map((f) => { const p = f.nome.split(/\s+/); return (p[0].length <= 3 && p[1] ? p[1] : p[0]).slice(0, 10); });
      const eixo = nomes.length <= 5 ? nomes : [nomes[0], nomes[Math.floor(nomes.length / 2)], nomes[nomes.length - 1]];
      medidores.push(
        <article key="funil" className="ci-cartao">
          <Cabeca icone={<Layers size={15} />} titulo={minhas ? '我的销售漏斗' : '门店销售漏斗'} ir={() => ir.aba('kanban')} />
          <p className="ci-numero">
            <strong className="num">{v.abertos.qtd}</strong>
            <span>进行中{v.abertos.valor !== null ? ` · 在谈 ${curto(v.abertos.valor)}` : ''}</span>
          </p>
          <Colunas valores={v.funil.map((f) => f.qtd)} eixo={eixo} titulo={(i, n) => `${v.funil[i].nome}: ${n}${v.funil[i].valor !== null ? ` · ${curto(v.funil[i].valor)}` : ''}`} />
        </article>
      );
    }
  }
  if (tem('cobranca')) {
    const c = d.cobranca!;
    medidores.push(
      <article key="recebido" className="ci-cartao">
        <Cabeca icone={<Wallet size={15} />} titulo="本月已收" ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curtoCents(c.mes.recebidoCents)}</strong>
          <span>预计 {curtoCents(c.mes.previstoCents)}</span>
        </p>
        <Semicirculo valor={pct(c.mes.recebidoCents, c.mes.previstoCents)} rotulo="本月预计完成" centro={c.mes.previstoCents ? `${pct(c.mes.recebidoCents, c.mes.previstoCents)}%` : '—'} sub={`还差 ${curtoCents(Math.max(0, c.mes.previstoCents - c.mes.recebidoCents))}`} />
      </article>,
      <article key="vencido" className="ci-cartao">
        <Cabeca icone={<Hourglass size={15} />} titulo="按账龄逾期" ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curtoCents(c.vencidoCents)}</strong>
          <span>{plural(c.faixas.reduce((s, f) => s + f.qtd, 0), '笔', '笔')}逾期</span>
        </p>
        <Colunas valores={c.faixas.map((f) => f.valorCents)} eixo={c.faixas.map((f) => f.rotulo)} titulo={(i) => `${c.faixas[i].rotulo}: ${curtoCents(c.faixas[i].valorCents)} (${c.faixas[i].qtd})`} />
      </article>,
      <article key="entra" className="ci-cartao">
        <Cabeca icone={<CircleDollarSign size={15} />} titulo="未来 7 天进账" ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curtoCents(c.proximos7.reduce((s, x) => s + x.valorCents, 0))}</strong>
          <span>待收 · 待付 {curtoCents(c.pagar.semanaCents + c.pagar.vencidoCents)}</span>
        </p>
        <Colunas valores={c.proximos7.map((x) => x.valorCents)} eixo={c.proximos7.map((x, i) => (i === 0 ? '今天' : semana(x.dia)))} agora={0} destaque="nenhum" titulo={(i) => `${diaCurto(c.proximos7[i].dia)}: ${curtoCents(c.proximos7[i].valorCents)}`} />
      </article>
    );
  }
  if (tem('atendimento')) {
    const a = d.atendimento!;
    const horas = Array.from({ length: 17 }, (_, i) => i + 6);
    medidores.push(
      <article key="resposta" className="ci-cartao">
        <Cabeca icone={<Timer size={15} />} titulo="我的响应时长" ir={() => ir.aba('inbox')} />
        <p className="ci-numero">
          <strong className="num">{a.respostaMin == null ? '—' : `${Math.round(a.respostaMin)} 分钟`}</strong>
          <span>
            <b className={a.respostaMin == null ? 'is-neutro' : a.respostaMin > 10 ? 'is-desce' : 'is-sobe'}>中位数</b> / 近 7 天
          </span>
        </p>
        <div className="ci-relogio-caixa">
          <Relogio minutos={a.respostaMin} />
          <div className="ci-relogio-centro">
            <small>当前在我这里</small>
            <strong className="num">{a.comigo}</strong>
          </div>
        </div>
      </article>,
      <article key="hoje" className="ci-cartao">
        <Cabeca icone={<MessageCircle size={15} />} titulo={a.escopo === 'minhas' ? '我今日的对话' : '今日对话'} ir={() => ir.aba('inbox')} />
        <p className="ci-numero">
          <strong className="num">{a.mensagensHoje}</strong>
          <span>
            {a.mensagensHoje === 1 ? '条' : '条'}客户消息 · 已完成 <b className="is-neutro">{a.finalizadasHoje}</b>
          </span>
        </p>
        <Colunas valores={horas.map((h) => a.porHora[h] || 0)} eixo={['6h', '10h', '14h', '18h', '22h']} agora={agoraH - 6} titulo={(i, n) => `${horas[i]}h: ${n}`} />
      </article>
    );
  }
  if (tem('recepcao') && d.recepcao!.total) {
    const r = d.recepcao!;
    medidores.push(
      <article key="recepcao" className="ci-cartao">
        <Cabeca icone={<ConciergeBell size={15} />} titulo="今日来访" ir={() => ir.aba('meetings')} />
        <p className="ci-numero">
          <strong className="num">{r.total}</strong>
          <span>{r.total === 1 ? '个预约' : '个预约'}</span>
        </p>
        <Pilula valor={pct(r.chegaram, r.total)} rotulo="已到达" centro={`${r.chegaram} / ${r.total}`} />
      </article>
    );
  }
  if (tem('caixa') && !tem('cobranca')) {
    const c = d.caixa!;
    medidores.push(
      <article key="caixa" className="ci-cartao">
        <Cabeca icone={<CircleDollarSign size={15} />} titulo="资金" ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curtoCents(c.recebidoMesCents)}</strong>
          <span>{c.vencidoCents ? <b className="is-desce">{curtoCents(c.vencidoCents)} 已逾期</b> : '无逾期'}</span>
        </p>
        <Pilula valor={pct(c.recebidoMesCents, c.recebidoMesCents + c.aReceberCents)} rotulo="待收" centro={curtoCents(c.aReceberCents)} />
      </article>
    );
  }
  if (tem('gargalos')) {
    const n = d.gargalos!.numeros;
    const tot = n.emDia + n.emRisco + n.atrasados + n.travados;
    medidores.push(
      <article key="prazo" className="ci-cartao">
        <Cabeca icone={<ClipboardList size={15} />} titulo="按期流程" ir={() => ir.aba('gestao')} />
        <p className="ci-numero">
          <strong className="num">{tot ? `${pct(n.emDia, tot)}%` : '—'}</strong>
          <span>
            <b className={n.atrasados ? 'is-desce' : 'is-sobe'}>{n.atrasados}</b> 个逾期，共 {tot} 个
          </span>
        </p>
        <Pilula valor={tot ? pct(n.emDia, tot) : null} rotulo="有风险" centro={String(n.emRisco)} />
        <div className="ci-legenda">
          <span><i className="is-ok" /> {n.emDia} 正常</span>
          <span><i className="is-atencao" /> {n.emRisco} 有风险</span>
          <span><i className="is-critica" /> {n.atrasados + n.travados} 已逾期</span>
        </div>
      </article>
    );
  }
  if (tem('equipe')) {
    const e = d.equipe!;
    medidores.push(
      <article key="equipe" className="ci-cartao">
        <Cabeca icone={<Users size={15} />} titulo="团队当前状态" ir={() => ir.aba('equipe')} />
        <p className="ci-numero">
          <strong className="num">{e.online}</strong>
          <span>在线 / 共 {e.pessoas.length} 人{e.folga ? ` · ${e.folga} 人休假` : ''}</span>
        </p>
        <Pilula valor={pct(e.online, e.pessoas.length)} rotulo="当前工作中" centro={String(e.trabalhando)} />
      </article>
    );
  }
  if (tem('horas')) {
    const h = d.horas!;
    medidores.push(
      <article key="horas" className="ci-cartao">
        <Cabeca icone={<Timer size={15} />} titulo="我的工时" ir={() => ir.aba('processos')} />
        <p className="ci-numero">
          <strong className="num">{hm(h.hoje.feito)}</strong>
          <span>今天{h.semana.extra ? <> · 本周加班 <b className="is-desce">{hm(h.semana.extra)}</b></> : ''}</span>
        </p>
        <Semicirculo valor={pct(h.hoje.feito, h.hoje.esperado)} rotulo="今日完成" centro={h.hoje.esperado ? `${pct(h.hoje.feito, h.hoje.esperado)}%` : '—'} sub={h.cronometro ? `⏱ 自 ${hora(h.cronometro.inicio)}` : `目标 ${hm(h.hoje.esperado)}`} />
      </article>
    );
  }
  if (tem('comissoes')) {
    const c = d.comissoes!;
    medidores.push(
      <article key="comissoes" className="ci-cartao">
        <Cabeca icone={<HandCoins size={15} />} titulo="我的提成" ir={() => ir.aba('customers')} />
        <p className="ci-numero">
          <strong className="num">{curtoCents(c.aPagarCents)}</strong>
          <span>待收 · 已收 {curtoCents(c.pagasCents)}</span>
        </p>
        <Pilula valor={pct(c.pagasCents, c.pagasCents + c.aPagarCents)} rotulo="已收款" centro={c.quantas ? `${pct(c.pagasCents, c.pagasCents + c.aPagarCents) ?? 0}%` : '—'} />
      </article>
    );
  }
  const cartoes = medidores.slice(0, 4);
  // Bento: o primeiro gráfico de barras vai largo, em cima das listas; os medidores redondos
  // ficam empilhados na coluna da direita (o tempo de resposta embaixo das horas).
  const chave = (n: React.ReactNode) => String((n as React.ReactElement).key);
  const BARRAS = ['hoje', 'funil', 'vencido', 'entra'];
  const iLargo = cartoes.findIndex((n) => BARRAS.includes(chave(n)));
  const largo = iLargo >= 0 ? React.cloneElement(cartoes[iLargo] as React.ReactElement<{ className?: string }>, { className: 'ci-cartao is-largo' }) : null;
  const resto = cartoes.filter((_, i) => i !== iLargo).sort((a, b) => Number(chave(a) === 'resposta') - Number(chave(b) === 'resposta'));
  const lado = resto;
  const extras: React.ReactNode[] = [];

  // ── Listas: só as que têm o que mostrar ────────────────────────────────────
  const listas: React.ReactNode[] = [];
  if (tem('conversas') && d.conversas!.itens.length)
    listas.push(
      <section key="conversas" className="ci-bloco">
        <Cabeca icone={<MessageCircle size={15} />} titulo="等待回复" ir={() => ir.aba('inbox')} />
        <ul className="ci-alertas mz-lista">
          {d.conversas!.itens.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => ir.conversa(c.id)}>
                <span className="mz-av">{c.nome.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}</span>
                <span>
                  <strong>{c.nome}</strong>
                  <small>{c.previa || '…'}</small>
                </span>
                <em className="mz-tag is-quente num">{desde(c.desde)}</em>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('recepcao'))
    listas.push(
      <section key="recepcao" className="ci-bloco">
        <Cabeca icone={<ConciergeBell size={15} />} titulo="接待" ir={() => ir.aba('meetings')} />
        {!d.recepcao!.itens.length && <p className="ci-vazio">今日门店暂无预约。</p>}
        <ul className="ci-agenda">
          {d.recepcao!.itens.map((i) => (
            <li key={i.id} className="mz-rec">
              <span className="ci-agenda-hora num">{hora(i.inicio)}</span>
              <i style={{ background: i.chegou ? 'var(--ok)' : 'var(--tinta-3)' }} />
              <span>
                <strong>{i.cliente}</strong>
                <small>
                  {i.titulo}
                  {i.quem ? ` · 接待 ${i.quem}` : ''}
                </small>
              </span>
              {i.chegou ? (
                <em className="mz-tag is-ok">
                  <Check size={11} /> {hora(i.chegou)}
                </em>
              ) : (
                <button type="button" className="mz-botao" onClick={() => chegou(i.id)}>
                  已到达
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('cobranca') && d.cobranca!.devedores.length)
    listas.push(
      <section key="devedores" className="ci-bloco">
        <Cabeca icone={<ReceiptText size={15} />} titulo="欠款最多" ir={() => ir.aba('cash')} />
        <ul className="ci-unidades mz-devedores">
          {d.cobranca!.devedores.map((c) => (
            <li key={c.clienteId || c.nome}>
              <button type="button" onClick={() => (c.clienteId ? ir.cliente(c.clienteId) : ir.aba('cash'))}>
                <span className={`ci-saude ${c.dias > 30 ? 'is-critica' : 'is-atencao'}`} aria-hidden />
                <span className="ci-un-nome">
                  <strong>{c.nome}</strong>
                  <small>{plural(c.qtd, '期', '期')} · {c.dias} 天前</small>
                </span>
                <span className="ci-un-num num">{curtoCents(c.valorCents)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('cobranca') && d.cobranca!.pagar.itens.length)
    listas.push(
      <section key="pagar" className="ci-bloco">
        <Cabeca icone={<Wallet size={15} />} titulo="下周前待付" ir={() => ir.aba('cash')} />
        <ul className="ci-agenda">
          {d.cobranca!.pagar.itens.map((p, k) => (
            <li key={k}>
              <span className="ci-agenda-hora num">{diaCurto(p.dia)}</span>
              <i style={{ background: p.dia < m.hoje ? 'var(--ci-acento)' : 'var(--tinta-3)' }} />
              <span>
                <strong>{p.titulo}</strong>
                <small>{p.dia < m.hoje ? '已逾期' : p.dia === m.hoje ? '今天到期' : '即将到期'}</small>
              </span>
              <em className="mz-valor num">{curtoCents(p.valorCents)}</em>
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('etapas') && d.etapas!.itens.length)
    listas.push(
      <section key="etapas" className="ci-bloco">
        <Cabeca icone={<ClipboardList size={15} />} titulo="我的环节" ir={() => ir.aba('processos')} />
        <ul className="ci-alertas mz-lista">
          {d.etapas!.itens.slice(0, 6).map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => ir.processo(e.processoId)}>
                <span className={`ci-saude ${e.situacao === 'atrasada' || e.situacao === 'travada' ? 'is-critica' : e.situacao === 'hoje' ? 'is-atencao' : ''}`} aria-hidden />
                <span>
                  <strong>{e.nome}</strong>
                  <small>
                    {e.cliente} · {e.processo}
                  </small>
                </span>
                <em className={`mz-tag ${e.situacao === 'atrasada' || e.situacao === 'travada' ? 'is-quente' : ''}`}>{e.situacao === 'travada' ? '受阻' : e.prevista ? diaCurto(e.prevista) : '无日期'}</em>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('propostas') && d.propostas!.itens.length)
    listas.push(
      <section key="propostas" className="ci-bloco">
        <Cabeca icone={<FileText size={15} />} titulo="等待客户确认的提案" ir={() => ir.aba('proposals')} />
        <ul className="ci-alertas mz-lista">
          {d.propostas!.itens.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => ir.cliente(p.clienteId)}>
                <span className="mz-av">{p.cliente.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>
                <span>
                  <strong>{p.cliente}</strong>
                  <small>
                    {p.titulo} · {desde(p.desde)}前
                  </small>
                </span>
                <em className="mz-valor num">{curto(p.valor)}</em>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('equipe') && d.equipe!.pessoas.length)
    listas.push(
      <section key="equipe" className="ci-bloco">
        <Cabeca icone={<Users size={15} />} titulo="今日团队" ir={() => ir.aba('equipe')} />
        <ul className="ci-alertas mz-lista">
          {d.equipe!.pessoas.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => ir.aba('equipe')}>
                <span className={`mz-av ${p.estado === 'online' ? 'is-online' : ''}`}>{p.nome.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase()}</span>
                <span>
                  <strong>{p.nome}</strong>
                  <small>
                    {p.estado === 'folga' ? '休假' : p.estado === 'online' ? '在线' : '不在线'}
                    {p.plantao ? ' · 值班' : ''}
                    {p.cronometro ? ` · ⏱ ${p.cronometro.descricao || '工作中'}` : ''}
                    {p.compromissos ? ` · ${plural(p.compromissos, '个预约', '个预约')}` : ''}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  if (tem('gargalos') && (d.gargalos!.itens.length || d.gargalos!.gargalos.length))
    listas.push(
      <section key="gargalos" className="ci-bloco">
        <Cabeca icone={<AlarmClock size={15} />} titulo="正在阻塞的事项" ir={() => ir.aba('gestao')} />
        <ul className="ci-alertas">
          {d.gargalos!.itens.map((i, k) => (
            <li key={k}>
              <button type="button" onClick={() => ir.processo(i.ir.id)}>
                <AlarmClock size={15} />
                <span>
                  <strong>{i.titulo}</strong>
                  <small>{i.texto}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {d.gargalos!.gargalos.length > 0 && <p className="ci-vazio">最常延误的环节：{d.gargalos!.gargalos.map((g) => g.nome).join(' · ')}</p>}
      </section>
    );
  // Agenda + mural sempre fecham a página, compactos.
  const agenda = tem('agenda') ? d.agenda!.itens : [];
  const posts = tem('mural') ? d.mural!.posts : [];
  if (tem('agenda') || tem('mural'))
    listas.push(
      <section key="agenda" className="ci-bloco">
        <Cabeca icone={<CalendarDays size={15} />} titulo="我的今日日程" ir={() => ir.aba('equipe')} rotuloIr="打开日历" />
        {agenda.length ? (
          <ul className="ci-agenda">
            {agenda.slice(0, 5).map((i) => (
              <li key={`${i.tipo}-${i.id}`}>
                <span className="ci-agenda-hora num">{i.diaInteiro ? '全天' : hora(i.inicio)}</span>
                <i style={{ background: i.cor }} />
                <span>
                  {i.clienteId ? (
                    <button type="button" className="mz-link" onClick={() => ir.cliente(i.clienteId!)}>
                      {i.titulo}
                    </button>
                  ) : (
                    <strong>{i.titulo}</strong>
                  )}
                  <small>{i.pendente ? <b className="mz-pede">请回复是否参加</b> : i.sub}</small>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ci-vazio">今日暂无日程。</p>
        )}
        {posts.length > 0 && (
          <div className="ci-mural">
            <h4>
              <Megaphone size={13} /> 公告栏
            </h4>
            {posts.slice(0, 3).map((p) => {
              const visto = p.pedeCiencia ? p.ciente : p.lido;
              return (
                <div key={p.id} className="mz-post">
                  <span>
                    <strong>
                      {p.fixado && <Pin size={11} aria-label="已置顶" />} {p.titulo}
                    </strong>
                    <small>
                      {p.autor} · {p.onde}
                    </small>
                  </span>
                  {visto ? (
                    <em className="mz-tag is-ok">
                      <Check size={11} /> {p.pedeCiencia ? '已确认' : '已读'}
                    </em>
                  ) : (
                    <button type="button" className={`mz-botao ${p.pedeCiencia ? 'is-pede' : ''}`} onClick={() => ciente(p)} title={p.texto}>
                      {p.pedeCiencia ? '我已知晓' : '已读'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    );

  // Na ordem que o cargo escolheu os blocos; agenda e mural sempre por último.
  const BLOCO_DA_LISTA: Record<string, string> = { devedores: 'cobranca', pagar: 'cobranca', agenda: '~' };
  const posicao = (k: string) => {
    const b = BLOCO_DA_LISTA[k] ?? k;
    const i = m.blocos.indexOf(b);
    return b === '~' ? 999 : i < 0 ? 500 : i;
  };
  const ordenadas = [...listas].sort((a, b) => posicao(String((a as React.ReactElement).key)) - posicao(String((b as React.ReactElement).key)));

  return (
    <div className="ci mz">
      <section className="mz-palco">
        <div className="mz-esq">
          <p className="ci-kicker">
            {(() => {
              const t = new Date(`${m.hoje}T12:00:00`).toLocaleDateString('zh-CN', { weekday: 'long', day: 'numeric', month: 'long' });
              return t.charAt(0).toUpperCase() + t.slice(1);
            })()}
            {m.pessoa.cargo && <span className="mz-cargo">{m.pessoa.cargo}</span>}
            <button type="button" className="mz-atualizar" onClick={() => void carregar()} disabled={carregando} aria-label="刷新" title="刷新">
              <RefreshCw size={13} className={carregando ? 'gira' : ''} />
            </button>
          </p>
          <h1 className="ci-titulo">
            {saudacao()}, {m.pessoa.nome.split(' ')[0] || '您'}
          </h1>
          <p className="ci-sub">{resumo}</p>
        </div>
        <div className="ci-vidro mz-agora">
          <header>
            <strong>现在</strong>
            <small>{foco.length ? '最需要您先处理的事项' : '暂无紧急事项'}</small>
          </header>
          {foco.length ? (
            <ul>
              {foco.slice(0, 4).map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={f.onClick}>
                    <span className="ci-redondo ci-redondo-claro" aria-hidden>
                      {f.icone}
                    </span>
                    <span className="mz-agora-txt">
                      <strong>{f.titulo}</strong>
                      <small>{f.sub}</small>
                    </span>
                    {f.tag && <em className={`mz-tag ${f.quente ? 'is-quente' : ''}`}>{f.tag}</em>}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ci-vazio">一切正常。可以提前处理接下来的事项。</p>
          )}
        </div>
      </section>
      {erro && <p className="proposal-error" role="alert">{erro}</p>}

      {(cartoes.length > 0 || listas.length > 0) && (
        <div className={`mz-grade ${lado.length ? '' : 'sem-lado'}`}>
          <div className="mz-principal">
            {largo}
            {extras.length > 0 && <div className="mz-extras">{extras}</div>}
            {listas.length > 0 && <div className="mz-listas">{ordenadas}</div>}
          </div>
          {lado.length > 0 && <div className="mz-lado">{lado}</div>}
        </div>
      )}
    </div>
  );
}
