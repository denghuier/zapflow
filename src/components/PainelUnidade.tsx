// Painel da unidade: os números da unidade no mesmo desenho da Minha mesa e do Início da Central.
// Cada cargo vê os cartões dos módulos que abre (financeiro, funil, conversas, agenda) e nada
// além disso; valores em ¥ só para quem vê valores. A ordem e o tamanho não mudam de cargo para
// cargo: o que muda é quais cartões entram.
import React from 'react';
import { AlertTriangle, ArrowUpRight, Calendar, Layers, MessageSquare, Package, ShieldCheck, TrendingUp, Wallet } from 'lucide-react';
import type { BootstrapData, Contact } from '../types';
import { Colunas, Pilula, Semicirculo } from './ui/Medidores';

type Etapa = { id: string; label: string };
export type IrDoPainel = { aba: (tab: string) => void; conversa: (contactId: string) => void; estoque: () => void };

const brl = (v: number) => Number(v || 0).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 });
const curto = (v: number) => {
  const n = Math.abs(v || 0);
  if (n >= 1_000_000) return `¥ ${(v / 1_000_000).toFixed(1).replace('.', ',')} 百万`;
  if (n >= 10_000) return `¥ ${Math.round(v / 1000)} 千`;
  return brl(v);
};
const iniciais = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();

function Cabeca({ icone, titulo, ir }: { icone: React.ReactNode; titulo: string; ir?: () => void }) {
  return (
    <header>
      <span className="ci-redondo ci-redondo-claro" aria-hidden>
        {icone}
      </span>
      <h3>{titulo}</h3>
      {ir && (
        <button type="button" className="ci-seta" aria-label={`打开 ${titulo}`} onClick={ir}>
          <ArrowUpRight size={15} />
        </button>
      )}
    </header>
  );
}

export function PainelUnidade({
  data,
  dias,
  onDias,
  pode,
  veValores,
  atendeFila,
  ehDono,
  etapas,
  ir,
}: {
  data: BootstrapData;
  dias: number;
  onDias: (d: number) => void;
  /** O cargo abre o módulo? */
  pode: (modulo: string) => boolean;
  veValores: boolean;
  atendeFila: boolean;
  ehDono: boolean;
  etapas: Etapa[];
  ir: IrDoPainel;
}) {
  const um = data.unifiedMetrics;
  const fin = um?.finance;
  const comm = um?.commercial;
  const sys = um?.system;
  const R = (v: number) => (veValores ? curto(v) : '—');

  const cartoes: React.ReactNode[] = [];
  if (pode('financeiro') && veValores) {
    const margem = fin?.operatingMarginPct ?? null;
    cartoes.push(
      <article key="saldo" className="ci-cartao">
        <Cabeca icone={<Wallet size={15} />} titulo="可用余额" ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curto(fin?.accountsBalanceBrl ?? 0)}</strong>
          <span>
            近 {dias} 天业绩 <b className={(fin?.operatingResultBrl ?? 0) >= 0 ? 'is-sobe' : 'is-desce'}>{curto(fin?.operatingResultBrl ?? 0)}</b>
          </span>
        </p>
        <Pilula valor={margem == null ? null : Math.max(0, margem)} rotulo="利润率" centro={margem == null ? '—' : `${margem.toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`} />
      </article>
    );
    const serie = fin?.activitySeries7d || [];
    cartoes.push(
      <article key="receita" className="ci-cartao">
        <Cabeca icone={<TrendingUp size={15} />} titulo={`近 ${dias} 天已收`} ir={() => ir.aba('cash')} />
        <p className="ci-numero">
          <strong className="num">{curto(fin?.receivedBrl ?? 0)}</strong>
          <span>
            待收 <b className="is-neutro">{curto(fin?.arOpenBrl ?? 0)}</b>
          </span>
        </p>
        <Colunas valores={serie.map((d) => Math.max(d.receivedBrl, 0))} eixo={serie.map((d) => d.label.slice(0, 2))} agora={serie.length ? serie.length - 1 : undefined} titulo={(i, n) => `${serie[i]?.label}: ${brl(n)}`} />
      </article>
    );
  }
  if (pode('funil')) {
    const porEtapa = etapas.map((e) => data.contacts.filter((c) => c.stage === e.id).length);
    const nomes = etapas.map((e) => {
      const p = e.label.split(/\s+/);
      const n = (p[0].length <= 3 && p[1] ? p[1] : p[0]).slice(0, 9);
      return n.charAt(0).toUpperCase() + n.slice(1);
    });
    cartoes.push(
      <article key="funil" className="ci-cartao">
        <Cabeca icone={<Layers size={15} />} titulo="销售漏斗" ir={() => ir.aba('kanban')} />
        <p className="ci-numero">
          <strong className="num">{comm?.negotiationCount ?? 0}</strong>
          <span>
            进行中{veValores ? ` · 在谈 ${R(comm?.negotiationValueBrl ?? 0)}` : ''} · <b className="is-sobe">{comm?.closedDealsCount ?? 0}</b> 已成交
          </span>
        </p>
        <Colunas valores={porEtapa} eixo={nomes.length > 6 ? nomes.map((n, i) => (i === 0 || i === nomes.length - 1 ? n : '')) : nomes} titulo={(i, n) => `${etapas[i]?.label}: ${n}`} />
      </article>
    );
  }
  if (pode('conversas')) {
    const conv = comm?.conversionRatePct ?? null;
    cartoes.push(
      <article key="atendimento" className="ci-cartao">
        <Cabeca icone={<MessageSquare size={15} />} titulo="接待" ir={() => ir.aba('inbox')} />
        <p className="ci-numero">
          <strong className="num">{um?.conversations.awaitingReplyCount ?? 0}</strong>
          <span>等待回复 · 今日 {um?.conversations.messagesToday ?? 0} 条消息</span>
        </p>
        <Semicirculo valor={conv} rotulo="转化率" centro={conv == null ? '—' : `${conv.toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`} sub={`${um?.orders.activeCount ?? 0} 个进行中的订单`} />
      </article>
    );
  }
  if (pode('agenda') && cartoes.length < 4) {
    cartoes.push(
      <article key="agenda" className="ci-cartao">
        <Cabeca icone={<Calendar size={15} />} titulo="日程" ir={() => ir.aba('meetings')} />
        <p className="ci-numero">
          <strong className="num">{um?.agenda.todayCount ?? 0}</strong>
          <span>今天 · 未来几天 {um?.agenda.upcomingCount ?? 0} 个</span>
        </p>
        <Pilula
          valor={um?.agenda.total ? Math.round(((um.agenda.doneCount || 0) / Math.max(1, um.agenda.total - (um.agenda.canceledCount || 0))) * 100) : null}
          rotulo="期内已完成"
          centro={`${um?.agenda.doneCount ?? 0}`}
        />
      </article>
    );
  }

  // Fila: quem atende a fila vê as conversas mais recentes da unidade; os outros, as suas.
  const fila: Contact[] = pode('conversas')
    ? [...data.contacts].sort((a, b) => String(b.last_message_at || b.created_at || '').localeCompare(String(a.last_message_at || a.created_at || ''))).slice(0, 7)
    : [];
  const nomeEtapa = (id: string) => etapas.find((e) => e.id === id)?.label || id;

  const pendencias: { id: string; icone: React.ReactNode; titulo: string; sub: string; onClick: () => void }[] = [];
  if (pode('financeiro') && (fin?.arOverdueCount || 0) > 0)
    pendencias.push({ id: 'venc', icone: <AlertTriangle size={15} />, titulo: `${fin!.arOverdueCount} ${fin!.arOverdueCount === 1 ? '笔逾期应收' : '笔逾期应收'}`, sub: veValores ? curto(fin!.arOverdueBrl) : '在财务模块查看', onClick: () => ir.aba('cash') });
  if ((pode('catalogo') || pode('financeiro')) && (um?.catalog.lowStockCount || 0) > 0)
    pendencias.push({ id: 'estoque', icone: <Package size={15} />, titulo: `${um!.catalog.lowStockCount} ${um!.catalog.lowStockCount === 1 ? '个商品库存不足' : '个商品库存不足'}`, sub: '商品目录与库存', onClick: ir.estoque });
  if (pode('conversas') && (um?.conversations.awaitingReplyCount || 0) > 0)
    pendencias.push({ id: 'resp', icone: <MessageSquare size={15} />, titulo: `${um!.conversations.awaitingReplyCount} ${um!.conversations.awaitingReplyCount === 1 ? '个对话等待回复' : '个对话等待回复'}`, sub: '立即回复', onClick: () => ir.aba('inbox') });
  if (pode('agenda') && (um?.agenda.todayCount || 0) > 0)
    pendencias.push({ id: 'agenda', icone: <Calendar size={15} />, titulo: `${um!.agenda.todayCount} ${um!.agenda.todayCount === 1 ? '个今日预约' : '个今日预约'}`, sub: '日程', onClick: () => ir.aba('meetings') });

  return (
    <div className="miolo">
      <section className="ci mz pu" aria-label="门店面板">
        <div className="pu-topo">
          <p className="ci-sub">按您职位可见范围展示门店近 {dias} 天的数据。</p>
          <div className="ci-filtros" role="group" aria-label="时间范围">
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className={`ci-chip ${dias === d ? 'is-on' : ''}`} aria-pressed={dias === d} onClick={() => onDias(d)}>
                {d} 天
              </button>
            ))}
          </div>
        </div>

        {cartoes.length > 0 && (
          <div className="ci-cartoes mz-cartoes" style={{ ['--n' as string]: cartoes.length }}>
            {cartoes}
          </div>
        )}

        <div className="pu-baixo">
          {fila.length > 0 && (
            <section className="ci-bloco pu-fila">
              <Cabeca icone={<MessageSquare size={15} />} titulo={atendeFila ? '门店最近对话' : '您最近的对话'} ir={() => ir.aba('inbox')} />
              <ul className="ci-alertas mz-lista">
                {fila.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => ir.conversa(c.id)}>
                      <span className="mz-av">{iniciais(c.name)}</span>
                      <span>
                        <strong>{c.name}</strong>
                        <small>{c.dossier?.pain || c.phone}</small>
                      </span>
                      <em className="mz-tag">{nomeEtapa(c.stage)}</em>
                      {veValores && (c.deal_value || 0) > 0 && <em className="mz-valor num">{curto(c.deal_value || 0)}</em>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="pu-lado">
            <section className="ci-bloco">
              <Cabeca icone={<AlertTriangle size={15} />} titulo="需要关注" />
              {pendencias.length ? (
                <ul className="ci-alertas mz-lista">
                  {pendencias.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={p.onClick}>
                        <span className="mz-av">{p.icone}</span>
                        <span>
                          <strong>{p.titulo}</strong>
                          <small>{p.sub}</small>
                        </span>
                        <ArrowUpRight size={14} aria-hidden className="pu-ir" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="ci-vazio">您职位可见范围内暂无待办，一切正常。</p>
              )}
            </section>

            {ehDono && sys && (
              <section className="ci-bloco">
                <Cabeca icone={<ShieldCheck size={15} />} titulo="系统健康状态" ir={() => ir.aba('connections')} />
                <dl className="pu-saude">
                  {(
                    [
                      ['WhatsApp', sys.whatsappConnected, '已连接', '未连接'],
                      ['IA', sys.aiConfigured, '已启用', '未配置密钥'],
                      ['Voz', sys.voiceReady, '已就绪', '不可用'],
                      ['Agenda', sys.googleCalendarConnected, 'Google', '本地'],
                    ] as const
                  ).map(([nome, ok, sim, nao]) => (
                    <div key={nome}>
                      <dt>
                        <i className={`ci-saude ${ok ? '' : 'is-atencao'}`} aria-hidden /> {nome}
                      </dt>
                      <dd>{ok ? sim : nao}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
