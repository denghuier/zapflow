// A fachada da Sua Operação: quem é a empresa, se está viva agora e os
// números que importam, em cima de tudo. Embaixo, a navegação da sala.
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle, Bot, AlertTriangle } from 'lucide-react';
import type { BootstrapData } from '../types';
import { useRede } from '../lib/rede';

export type AbaSala = 'mapa' | 'planta';

const brl = (v: number) =>
  v >= 100000
    ? `¥ ${(v / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 0 })} 千`
    : `¥ ${Math.round(v).toLocaleString('zh-CN')}`;

const semMovimento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Número que sobe até o valor (só na primeira vez e quando muda). */
function useContagem(alvo: number, dur = 1100) {
  const [v, setV] = useState(() => (semMovimento() ? alvo : 0));
  const de = useRef(v);
  useEffect(() => {
    if (semMovimento()) {
      setV(alvo);
      return;
    }
    const ini = performance.now();
    const origem = de.current;
    let raf = 0;
    const passo = (t: number) => {
      const k = Math.min(1, (t - ini) / dur);
      const e = 1 - Math.pow(1 - k, 4);
      const atual = origem + (alvo - origem) * e;
      de.current = atual;
      setV(atual);
      if (k < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [alvo, dur]);
  return v;
}

function Relogio() {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setAgora(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return <time className="op-relogio">{agora.toLocaleTimeString('zh-CN')}</time>;
}

function Numero({ rotulo, valor, formato, sub, alerta, serie, onClick, atraso }: {
  rotulo: string;
  valor: number;
  formato: (n: number) => string;
  sub: React.ReactNode;
  alerta?: boolean;
  serie?: number[];
  onClick?: () => void;
  atraso: number;
}) {
  const n = useContagem(valor);
  const max = serie ? Math.max(1, ...serie) : 1;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`op-num ${alerta ? 'is-alerta' : ''}`} style={{ animationDelay: `${atraso}ms` }} {...(onClick ? { type: 'button' as const, onClick } : {})}>
      <span className="op-num-rotulo">{rotulo}</span>
      <strong className="op-num-valor">{formato(n)}</strong>
      <span className="op-num-sub">{sub}</span>
      {serie && (
        <svg className="op-num-serie" viewBox={`0 0 ${serie.length * 10} 24`} preserveAspectRatio="none" aria-hidden>
          {serie.map((s, i) => {
            const h = Math.max(2, (s / max) * 22);
            return <rect key={i} x={i * 10 + 1.5} y={24 - h} width="7" height={h} rx="1.5" className={i === serie.length - 1 ? 'is-hoje' : ''} />;
          })}
        </svg>
      )}
    </Tag>
  );
}

export function OperacaoFachada({
  data,
  aba,
  temMapa,
  agentesAtivos,
  alertas,
  onVoltarAoMapa,
  onIr,
}: {
  data: BootstrapData;
  aba: AbaSala;
  temMapa: boolean;
  agentesAtivos: number;
  alertas: number;
  onVoltarAoMapa: () => void;
  onIr: (tab: string) => void;
}) {
  const rede = useRede();
  const perfil = data.companyProfile;
  const nome = (perfil?.companyName || rede.empresaAtual?.nome || '您的企业').trim();
  const iniciais = nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || 'Z';
  const un = rede.unidadeAtual;
  const ondeFica = un?.cidade ? `${un.cidade}${un.uf ? `/${un.uf}` : ''}` : '';
  const linha = [perfil?.segment, un?.nome, ondeFica, perfil?.businessHours].filter(Boolean).join(' · ');
  const um = data.unifiedMetrics;
  const wa = data.whatsapp?.status === 'connected';
  const aguardando = um?.conversations.awaitingReplyCount ?? 0;
  const serie = um?.finance.activitySeries7d?.map((d) => d.receivedBrl) || [];
  const recebido7 = serie.reduce((s, v) => s + v, 0);
  const conv = um?.commercial.conversionRatePct;
  const totalAgentes = data.agents.length;

  return (
    <header className="op-fachada">
      <div className="op-id">
        <div className="op-monograma" aria-hidden>
          <span>{iniciais}</span>
        </div>
        <div className="op-id-texto">
          <h2 className="op-nome">{nome}</h2>
          {linha && <p className="op-linha">{linha}</p>}
        </div>
        <ul className="op-estado" aria-label="当前状态">
          <li className="op-estado-vivo">
            <i aria-hidden /> 实时 <Relogio />
          </li>
          <li>
            <button type="button" className={wa ? '' : 'is-ruim'} onClick={() => onIr('connections')} title="打开连接">
              <MessageCircle size={13} aria-hidden /> {wa ? 'WhatsApp 已连接' : 'WhatsApp 未连接'}
            </button>
          </li>
          <li>
            <Bot size={13} aria-hidden /> {agentesAtivos} / {totalAgentes} 个智能体启用
          </li>
          {alertas > 0 && (
            <li className="is-atencao">
              <AlertTriangle size={13} aria-hidden /> {alertas} 条告警
            </li>
          )}
        </ul>
      </div>

      {aba === 'planta' && temMapa ? (
        <nav className="op-trilha" aria-label="您所在的位置">
          <button type="button" onClick={onVoltarAoMapa}>
            <ArrowLeft size={14} /> 地图
          </button>
          <span aria-hidden>/</span>
          <strong>{nome} 内</strong>
        </nav>
      ) : (
        <div className="op-numeros">
          <Numero
            atraso={0}
            rotulo="今日成交"
            valor={um?.commercial.closedDealsValueBrl ?? 0}
            formato={brl}
            sub={<>{um?.commercial.closedDealsCount ?? 0} 笔成交{conv != null ? <> · <b>{Math.round(conv)}%</b> 转化率</> : null}</>}
          />
          <Numero atraso={0} rotulo="商机中" valor={um?.commercial.negotiationValueBrl ?? 0} formato={brl} sub={<>{um?.commercial.negotiationCount ?? 0} 个进行中的对话</>} onClick={() => onIr('kanban')} />
          <Numero
            atraso={0}
            rotulo="等待回复"
            valor={aguardando}
            formato={(n) => String(Math.round(n))}
            sub={aguardando > 0 ? '立即回复 →' : '无人等待'}
            alerta={aguardando > 0}
            onClick={() => onIr('inbox')}
          />
          <Numero atraso={0} rotulo="进行中的订单" valor={um?.orders.activeCount ?? 0} formato={(n) => String(Math.round(n))} sub={<>{um?.orders.todayCount ?? 0} 今日新增</>} onClick={() => onIr('kanban')} />
          <Numero
            atraso={0}
            rotulo="入账 · 7 天"
            valor={recebido7}
            formato={brl}
            sub={recebido7 > 0 ? `今天 ${brl(serie[serie.length - 1] || 0)}` : '本周暂无入账'}
            serie={serie.some((v) => v > 0) ? serie : undefined}
            onClick={() => onIr('cash')}
          />
        </div>
      )}
    </header>
  );
}
