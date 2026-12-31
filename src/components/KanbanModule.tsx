import React, { useMemo, useRef, useState } from 'react';
import { MaisItens } from './ui/AosPoucos';
import { BuscaCliente } from './ui/BuscaCliente';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  FileText,
  Flame,
  Globe,
  GripVertical,
  History,
  Inbox,
  Layers,
  MessageSquare,
  Package,
  PawPrint,
  Pencil,
  Plus,
  Scissors,
  Search,
  ShoppingBag,
  Stethoscope,
  Trash2,
  Truck,
  UtensilsCrossed,
  Wallet,
  Wrench,
  X,
  XCircle,
  Archive as ArchiveIcon,
  GitBranch,
} from 'lucide-react';
import type { BootstrapData, Contact, KanbanHistoryItem, OrderItem } from '../types';
import { EnergyBar, RingGauge, SegmentBlocks } from './BentoWidgets';
import { emitZapFlowSync } from '../lib/liveSync';
import { telefoneCasaComBusca } from '../lib/busca-telefone';

const KANBAN_MIME = 'application/x-zapflow-kanban';

const fmtMoney = (v: number) =>
  Number(v || 0).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 });

const fmtDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
};

interface Props {
  data: BootstrapData;
  setData: React.Dispatch<React.SetStateAction<BootstrapData | null>>;
  funnelMode: 'comercial' | 'operacional';
  setFunnelMode: (m: 'comercial' | 'operacional') => void;
  showNewOrder: boolean;
  setShowNewOrder: React.Dispatch<React.SetStateAction<boolean>>;
  ordCustomer: string;
  setOrdCustomer: (v: string) => void;
  ordProdId: string;
  setOrdProdId: (v: string) => void;
  ordQty: string;
  setOrdQty: (v: string) => void;
  ordNotes: string;
  setOrdNotes: (v: string) => void;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openChat: (contactId: string) => void;
  openFinance: () => void;
  openInbox: () => void;
}

export function KanbanModule({
  data,
  setData,
  funnelMode,
  setFunnelMode,
  showNewOrder,
  setShowNewOrder,
  ordCustomer,
  setOrdCustomer,
  ordProdId,
  setOrdProdId,
  ordQty,
  setOrdQty,
  ordNotes,
  setOrdNotes,
  reloadBootstrap,
  toast,
  openChat,
  openFinance,
  openInbox,
}: Props) {
  const [editingStages, setEditingStages] = useState(false);
  // Vários funis (V2): o Principal é o de sempre; os outros vêm de /api/funis.
  const [funilAtual, setFunilAtual] = useState('principal');
  const [novoFunil, setNovoFunil] = useState<string | null>(null);
  const funisExtras = (data.funis || []).filter((f) => !f.principal && !f.arquivado);
  const funilExtra = funisExtras.find((f) => f.id === funilAtual) || null;
  const etapasDeFunisExtras = useMemo(() => new Set((data.funis || []).filter((f) => !f.principal).flatMap((f) => f.etapas.map((e) => e.id))), [data.funis]);
  const doFunilAtual = (c: Contact) => (funilExtra ? c.funil_id === funilExtra.id : !c.funil_id || !(data.funis || []).some((f) => f.id === c.funil_id && !f.principal));
  const [newStageLabel, setNewStageLabel] = useState('');
  const [sortMode, setSortMode] = useState<'manual' | 'value_desc' | 'recent'>('manual');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCanceledOrders, setShowCanceledOrders] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<KanbanHistoryItem[]>(data.kanbanHistory || []);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [ordContactId, setOrdContactId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Estado + Ref de drag para confiabilidade total entre Safari/Chrome/WebKit
  const dragRef = useRef<{ board: 'commercial' | 'operational'; id: string } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Cada coluna desenha 30 cartões e traz mais ao rolar (10 mil leads travavam o Funil).
  const PASSO_RAIA = 30;
  const [limiteRaia, setLimiteRaia] = useState<Record<string, number>>({});
  const maisNaRaia = (id: string) => setLimiteRaia((m) => ({ ...m, [id]: (m[id] || PASSO_RAIA) + PASSO_RAIA }));
  const [dropTarget, setDropTarget] = useState<{ stageId: string; index: number | null } | null>(null);

  const commercialStages = useMemo(() => {
    const base = funilExtra
      ? funilExtra.etapas
      : data.commercialStages?.length
      ? data.commercialStages
      : [
          { id: 'novo', label: '新建' },
          { id: 'qualificacao', label: '分析中' },
          { id: 'proposta', label: '提案' },
          { id: 'reuniao', label: '会议' },
          { id: 'fechado', label: '已成交' },
        ];
    const known = new Set(base.map((s) => s.id));
    const extras: { id: string; label: string }[] = [];
    // Cliente numa etapa que não é deste funil (ex.: "Perdido") ganha a coluna "Outros", sem sumir do quadro.
    for (const c of data.contacts) {
      if (!doFunilAtual(c)) continue;
      if (c.stage && !known.has(c.stage) && !etapasDeFunisExtras.has(c.stage)) {
        known.add(c.stage);
        extras.push({ id: c.stage, label: `其他（${c.stage}）` });
      }
    }
    return [...base, ...extras];
  }, [data.commercialStages, data.contacts, funilExtra, etapasDeFunisExtras]);

  const operationalStages = useMemo(() => {
    const base = data.operationalStages?.length
      ? data.operationalStages
      : [
          { id: 'recebido', label: '已接收' },
          { id: 'preparo', label: '进行中' },
          { id: 'entrega', label: '待发货 / 配送' },
          { id: 'concluido', label: '已完成' },
        ];
    const known = new Set(base.map((s) => s.id));
    const extras: { id: string; label: string }[] = [];
    for (const o of data.orders) {
      if (o.op_stage && o.op_stage !== 'cancelado' && !known.has(o.op_stage)) {
        known.add(o.op_stage);
        extras.push({ id: o.op_stage, label: `其他（${o.op_stage}）` });
      }
    }
    if (showCanceledOrders) {
      extras.push({ id: 'cancelado', label: '已取消' });
    }
    return [...base, ...extras];
  }, [data.operationalStages, data.orders, showCanceledOrders]);

  const um = data.unifiedMetrics;
  const byContactFin = um?.byContactFinancial || {};
  const byOrderFin = um?.byOrderFinancial || {};

  // Métricas 100% reais da fonte unificada (fallback calculado de forma idêntica ao backend)
  const closedIds = new Set(['fechado', 'ganho', 'won', 'concluido']);
  const lostIds = new Set(['perdido', 'lost', 'cancelado', 'descartado']);
  const activeNegotiationContacts = data.contacts.filter((c) => !closedIds.has(c.stage) && !lostIds.has(c.stage));
  const negotiationCount = um?.commercial.negotiationCount ?? activeNegotiationContacts.length;
  const negotiationValue =
    um?.commercial.negotiationValueBrl ??
    activeNegotiationContacts.reduce((s, c) => s + (Number(c.deal_value) || 0), 0);
  const closedCount = um?.commercial.closedDealsCount ?? data.contacts.filter((c) => closedIds.has(c.stage)).length;
  const conversionPct = um?.commercial.conversionRatePct ?? (data.contacts.length > 0 ? Math.round((closedCount / data.contacts.length) * 100) : null);

  const validOrders = data.orders.filter((o) => o.op_stage !== 'cancelado');
  const activeOrdersCount = um?.orders.activeCount ?? validOrders.filter((o) => o.op_stage !== 'concluido').length;
  const completedOrdersCount = um?.orders.completedCount ?? validOrders.filter((o) => o.op_stage === 'concluido').length;
  const completionPct = um?.orders.completionRatePct ?? (validOrders.length > 0 ? Math.round((completedOrdersCount / validOrders.length) * 100) : null);

  const finResult = um?.finance.operatingResultBrl ?? 0;
  const finBalance = um?.finance.accountsBalanceBrl ?? 0;
  const finMarginPct = um?.finance.operatingMarginPct ?? null;

  const totalBoardCommercialValue = data.contacts.reduce((sum, c) => sum + (Number(c.deal_value) || 0), 0);
  const totalBoardOperationalValue = validOrders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

  const loadHistory = async () => {
    setHistoryLoading(true);
    try {
      const boardParam = funnelMode === 'comercial' ? 'commercial' : 'operational';
      const r = await fetch(`/api/kanban/history?board=${boardParam}&limit=60`);
      const out = await r.json();
      if (out.ok) setHistoryItems(out.history || []);
    } catch {
      toast('加载看板历史失败。');
    } finally {
      setHistoryLoading(false);
    }
  };

  const sortContacts = (list: Contact[]) => {
    const arr = [...list];
    if (sortMode === 'value_desc') return arr.sort((a, b) => (Number(b.deal_value) || 0) - (Number(a.deal_value) || 0));
    if (sortMode === 'recent') return arr.sort((a, b) => String(b.last_message_at || b.created_at).localeCompare(String(a.last_message_at || a.created_at)));
    return arr.sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) || String(b.last_message_at || b.created_at).localeCompare(String(a.last_message_at || a.created_at)));
  };

  const sortOrders = (list: OrderItem[]) => {
    const arr = [...list];
    if (sortMode === 'value_desc') return arr.sort((a, b) => (Number(b.total_amount) || 0) - (Number(a.total_amount) || 0));
    if (sortMode === 'recent') return arr.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return arr.sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0) || String(b.created_at).localeCompare(String(a.created_at)));
  };

  // Movimentação atômica com atualização otimista + rollback em erro
  const moveCard = async (
    board: 'commercial' | 'operational',
    entityId: string,
    toStage: string,
    toIndex: number | null = null
  ) => {
    const snapshotContacts = data.contacts;
    const snapshotOrders = data.orders;
    setBusyId(entityId);

    // Atualização otimista imediata (preserva fluidez visual)
    if (board === 'commercial') {
      setData((prev) => {
        if (!prev) return prev;
        const moving = prev.contacts.find((c) => c.id === entityId);
        if (!moving) return prev;
        const dest = sortContacts(prev.contacts.filter((c) => c.stage === toStage && c.id !== entityId));
        const pos = toIndex === null ? dest.length : Math.max(0, Math.min(dest.length, toIndex));
        dest.splice(pos, 0, { ...moving, stage: toStage });
        const orderMap = new Map(dest.map((item, idx) => [item.id, idx]));
        return {
          ...prev,
          contacts: prev.contacts.map((c) =>
            c.id === entityId
              ? { ...c, stage: toStage, sort_order: pos }
              : orderMap.has(c.id)
                ? { ...c, sort_order: orderMap.get(c.id) }
                : c
          ),
        };
      });
    } else {
      setData((prev) => {
        if (!prev) return prev;
        const moving = prev.orders.find((o) => o.id === entityId);
        if (!moving) return prev;
        const dest = sortOrders(prev.orders.filter((o) => o.op_stage === toStage && o.id !== entityId));
        const pos = toIndex === null ? dest.length : Math.max(0, Math.min(dest.length, toIndex));
        dest.splice(pos, 0, { ...moving, op_stage: toStage });
        const orderMap = new Map(dest.map((item, idx) => [item.id, idx]));
        return {
          ...prev,
          orders: prev.orders.map((o) =>
            o.id === entityId
              ? { ...o, op_stage: toStage, sort_order: pos }
              : orderMap.has(o.id)
                ? { ...o, sort_order: orderMap.get(o.id) }
                : o
          ),
        };
      });
    }

    try {
      const res = await fetch('/api/kanban/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board, entityId, toStage, toIndex }),
      });
      const out = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || !out.ok) {
        throw new Error(out.error || '无法移动该记录。');
      }
      await reloadBootstrap();
      emitZapFlowSync(['kanban', 'finance', 'customers', 'dashboard']);
      if (historyOpen) await loadHistory();

      if (out.paymentNotice) {
        toast(out.paymentNotice);
      } else {
        const stages = board === 'commercial' ? commercialStages : operationalStages;
        const label = stages.find((s) => s.id === toStage)?.label || (toStage === 'cancelado' ? '已取消' : toStage);
        toast(board === 'commercial' ? `线索已移至 ${label}` : `订单已移至 ${label}`);
      }
    } catch (err: any) {
      // Reversão visual completa em erro!
      setData((prev) => (prev ? { ...prev, contacts: snapshotContacts, orders: snapshotOrders } : prev));
      toast(`移动失败：${err?.message || '通信失败'} — 已恢复原位置。`);
    } finally {
      setBusyId(null);
    }
  };

  const saveStagesList = async (kind: 'commercial' | 'operational', nextList: { id: string; label: string }[], msg: string) => {
    try {
      const extra = kind === 'commercial' && funilExtra;
      const r = extra
        ? await fetch(`/api/funis/${funilExtra.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ etapas: nextList }) })
        : await fetch('/api/settings/stages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ kind, stages: nextList }),
          });
      const out = await r.json();
      if (!r.ok || (!extra && !out.ok)) {
        toast(out.error || '无法保存阶段。');
        return;
      }
      await reloadBootstrap();
      emitZapFlowSync(['kanban']);
      toast(msg);
    } catch {
      toast('保存阶段失败。');
    }
  };

  const getStageIcon = (id: string) => {
    if (id === 'novo') return Inbox;
    if (id === 'qualificacao') return Search;
    if (id === 'proposta') return FileText;
    if (id === 'reuniao') return Calendar;
    if (id === 'fechado') return CheckCircle2;
    return Layers;
  };

  const getLeadVisual = (c: Contact) => {
    const text = `${(c.dossier?.tags || []).join(' ')} ${c.dossier?.pain || ''} ${c.niche || ''}`.toLowerCase();
    if (/restaurante|card[aá]pio|delivery/.test(text)) return { Icon: UtensilsCrossed, label: '餐饮', tone: 'warm' };
    if (/academia|suplemento|pilates|fitness/.test(text)) return { Icon: Dumbbell, label: '健身', tone: 'blue' };
    if (/im[oó]v|imobili/.test(text)) return { Icon: Building2, label: '房地产', tone: 'slate' };
    if (/cl[ií]nica|odonto|est[eé]tica/.test(text)) return { Icon: Stethoscope, label: '医疗', tone: 'teal' };
    if (/barbearia|sal[aã]o/.test(text)) return { Icon: Scissors, label: '理发店', tone: 'warm' };
    if (/pet|banho|tosa/.test(text)) return { Icon: PawPrint, label: '宠物护理', tone: 'violet' };
    if (/roupa|loja|e-commerce|cat[aá]logo/.test(text)) return { Icon: ShoppingBag, label: '零售', tone: 'blue' };
    if (/site|landing/.test(text)) return { Icon: Globe, label: '数字', tone: 'slate' };
    return { Icon: Briefcase, label: '服务', tone: 'slate' };
  };

  const finBadgeLabel = (status?: string) => {
    if (status === 'paid') return { text: '已付款', tone: 'ok' };
    if (status === 'partial') return { text: '部分付款', tone: 'warn' };
    if (status === 'overdue') return { text: '已逾期', tone: 'alerta' };
    if (status === 'pending') return { text: '待收款', tone: 'warn' };
    if (status === 'canceled') return { text: '已取消', tone: 'muted' };
    return null;
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredContacts = useMemo(
    () =>
      data.contacts.filter((c) => {
        if (!doFunilAtual(c)) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').includes(q) ||
          telefoneCasaComBusca(c.phone, q) ||
          (c.dossier?.pain || '').toLowerCase().includes(q)
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.contacts, q, funilAtual, data.funis]
  );

  const filteredOrders = useMemo(
    () =>
      data.orders.filter((o) => {
        if (!showCanceledOrders && o.op_stage === 'cancelado') return false;
        if (!q) return true;
        return (
          o.customer_name.toLowerCase().includes(q) ||
          o.item_name.toLowerCase().includes(q) ||
          (o.notes || '').toLowerCase().includes(q)
        );
      }),
    [data.orders, q, showCanceledOrders]
  );

  const populatedCommercialStages = commercialStages.filter((s) => data.contacts.some((c) => c.stage === s.id)).length;

  return (
    <div className="miolo" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* KPIs 100% reais sincronizados com a fonte unificada e Financeiro 3.0 */}
      <div className="bento-grid-4">
        <article className="bento-card bento-dark-accent">
          <div className="bento-head">
            <div>
              <div className="bento-title">进行中的商机</div>
              <div className="bento-sub">
                {closedCount} 已成交 · 共 {data.contacts.length}
              </div>
            </div>
            <button className="bento-arrow" type="button" onClick={openInbox} aria-label="打开对话">
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="bento-big">{negotiationCount}</div>
          <div className="bento-meta-row">
            <div>
              <span className="bento-meta-k">成交率</span>
              <span className="bento-meta-v mono">{conversionPct !== null ? `${conversionPct}%` : '—'}</span>
            </div>
            <div>
              <span className="bento-meta-k">待回复</span>
              <span className="bento-meta-v mono">{um?.conversations.awaitingReplyCount ?? 0}</span>
            </div>
          </div>
        </article>

        <article className="bento-card">
          <div className="bento-head">
            <div>
              <div className="bento-title">进行中的销售漏斗</div>
              <div className="bento-sub">进行中的阶段（不含已成交）</div>
            </div>
            <button className="bento-arrow" type="button" onClick={() => setFunnelMode('comercial')} aria-label="查看销售漏斗">
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="bento-big mono">{fmtMoney(negotiationValue)}</div>
          <SegmentBlocks
            filled={Math.min(5, populatedCommercialStages)}
            total={5}
            color="var(--azul-eletrico)"
          />
        </article>

        <article className="bento-card">
          <div className="bento-head">
            <div>
              <div className="bento-title">订单流水线</div>
              <div className="bento-sub">运营执行</div>
            </div>
            <button className="bento-arrow" type="button" onClick={() => setFunnelMode('operacional')} aria-label="查看订单">
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="bento-main-row">
            <div className="bento-big">{validOrders.length}</div>
            <RingGauge
              percent={completionPct ?? 0}
              label={completionPct !== null ? `${completionPct}%` : '—'}
              color="var(--azul-eletrico)"
            />
          </div>
          <div className="bento-meta-row">
            <div><span className="bento-meta-k">进行中</span><span className="bento-meta-v">{activeOrdersCount}</span></div>
            <div><span className="bento-meta-k">已完成</span><span className="bento-meta-v">{completedOrdersCount}</span></div>
          </div>
        </article>

        <article className="bento-card bento-dark-accent">
          <div className="bento-head">
            <div>
              <div className="bento-title">经营成果（30天）</div>
              <div className="bento-sub">现金余额：{fmtMoney(finBalance)}</div>
            </div>
            <button className="bento-arrow" type="button" onClick={openFinance} aria-label="打开财务">
              <ArrowUpRight size={15} />
            </button>
          </div>
          <div className="bento-big mono">{fmtMoney(finResult)}</div>
          <EnergyBar
            percent={finMarginPct !== null ? Math.max(0, Math.min(100, Math.round(finMarginPct))) : 0}
            color="var(--lima)"
          />
        </article>
      </div>

      {/* Barra de controle do Kanban */}
      <div className="kb-toolbar">
        <div className="segmentado" role="tablist" aria-label="漏斗类型">
          <button
            type="button"
            role="tab"
            aria-selected={funnelMode === 'comercial'}
            className={funnelMode === 'comercial' ? 'active' : ''}
            onClick={() => setFunnelMode('comercial')}
          >
            销售 ({data.contacts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={funnelMode === 'operacional'}
            className={funnelMode === 'operacional' ? 'active' : ''}
            onClick={() => setFunnelMode('operacional')}
          >
            运营 · 订单（{validOrders.length}）
          </button>
        </div>

        <div className="kb-toolbar-right">
          <label className="kb-search">
            <Search size={14} />
            <input
              type="search"
              placeholder={funnelMode === 'comercial' ? '搜索线索...' : '搜索订单...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>
          <select
            className="trk-assign-select"
            aria-label="列排序"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as any)}
          >
            <option value="manual">手动排序</option>
            <option value="value_desc">金额最高</option>
            <option value="recent">最新</option>
          </select>
          {funnelMode === 'operacional' && (
            <button
              type="button"
              className={`btn ${showCanceledOrders ? 'btn-acao' : ''}`}
              onClick={() => setShowCanceledOrders((v) => !v)}
            >
              已取消（{data.orders.filter((o) => o.op_stage === 'cancelado').length}）
            </button>
          )}
          <button
            className="btn"
            type="button"
            onClick={() => {
              setHistoryOpen(true);
              loadHistory();
            }}
          >
            <History size={14} /> 历史记录
          </button>
          <button className="btn" type="button" onClick={() => setEditingStages((v) => !v)}>
            <Pencil size={14} /> 阶段
          </button>
          <button className="btn btn-acao" type="button" onClick={() => setShowNewOrder((v) => !v)}>
            <Plus size={15} /> 登记订单
          </button>
        </div>
      </div>

      {/* Editor de etapas com reordenação e proteção contra órfãos */}
      {editingStages && (
        <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="folha-titulo">
            <span>自定义阶段（{funnelMode === 'comercial' ? `漏斗 ${funilExtra ? funilExtra.nome : '主漏斗'}` : '运营漏斗'}）</span>
            <button className="btn btn-quieto" type="button" onClick={() => setEditingStages(false)}>关闭</button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {(funnelMode === 'comercial' ? (funilExtra ? funilExtra.etapas : data.commercialStages) : data.operationalStages).map((st, idx, arr) => (
              <div key={st.id} className="kb-stage-chip">
                <input
                  className="input"
                  style={{ width: 150 }}
                  defaultValue={st.label}
                  onBlur={async (e) => {
                    const label = e.target.value.trim();
                    if (!label || label === st.label) return;
                    const list = [...arr];
                    list[idx] = { ...list[idx], label };
                    await saveStagesList(funnelMode === 'comercial' ? 'commercial' : 'operational', list, '阶段名称已更新');
                  }}
                />
                {idx > 0 && (
                  <button
                    type="button"
                    className="lead-btn"
                    title="将阶段左移"
                    onClick={() => {
                      const list = [...arr];
                      [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
                      saveStagesList(funnelMode === 'comercial' ? 'commercial' : 'operational', list, '阶段顺序已更新');
                    }}
                  >
                    <ChevronLeft size={13} />
                  </button>
                )}
                {idx < arr.length - 1 && (
                  <button
                    type="button"
                    className="lead-btn"
                    title="将阶段右移"
                    onClick={() => {
                      const list = [...arr];
                      [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
                      saveStagesList(funnelMode === 'comercial' ? 'commercial' : 'operational', list, '阶段顺序已更新');
                    }}
                  >
                    <ChevronRight size={13} />
                  </button>
                )}
                {arr.length > 2 && (
                  <button
                    type="button"
                    className="lead-btn"
                    title="删除阶段（仅限空阶段）"
                    onClick={() => {
                      const list = arr.filter((_, i) => i !== idx);
                      saveStagesList(funnelMode === 'comercial' ? 'commercial' : 'operational', list, '阶段已删除');
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, maxWidth: 420 }}>
            <input
              className="input"
              placeholder="新阶段（例如：等待资料、配送中...）"
              value={newStageLabel}
              onChange={(e) => setNewStageLabel(e.target.value)}
            />
            <button
              className="btn"
              type="button"
              onClick={async () => {
                if (!newStageLabel.trim()) return;
                const base = funnelMode === 'comercial' ? (funilExtra ? funilExtra.etapas : data.commercialStages) : data.operationalStages;
                const id = newStageLabel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_');
                const list = [...base, { id: id || `etapa_${base.length + 1}`, label: newStageLabel.trim() }];
                setNewStageLabel('');
                await saveStagesList(funnelMode === 'comercial' ? 'commercial' : 'operational', list, '阶段已添加');
              }}
            >
              <Plus size={15} /> 添加
            </button>
          </div>
        </section>
      )}

      {/* Formulário de Novo Pedido com vínculo opcional de cliente */}
      {showNewOrder && (
        <section className="folha kb-new-order">
          <div>
            <label className="rotulo">已登记客户（可选）</label>
            <BuscaCliente
              clientes={data.contacts}
              valor={ordContactId}
              rotuloVazio="散客"
              onChange={(cid, found) => {
                setOrdContactId(cid);
                if (found) setOrdCustomer(found.name);
              }}
            />
          </div>
          <div>
            <label className="rotulo">订单客户名</label>
            <input className="input" placeholder="客户姓名" value={ordCustomer} onChange={(e) => setOrdCustomer(e.target.value)} />
          </div>
          <div>
            <label className="rotulo">商品 / 项目</label>
            <select className="select" value={ordProdId} onChange={(e) => setOrdProdId(e.target.value)}>
              <option value="">请选择项目...</option>
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({fmtMoney(p.price)} · {p.stock < 0 ? '不限' : `库存：${p.stock}`})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="rotulo">数量</label>
            <input className="input mono" type="number" min={1} value={ordQty} onChange={(e) => setOrdQty(e.target.value)} />
          </div>
          <div>
            <label className="rotulo">备注</label>
            <input className="input" placeholder="期限、配送或详情" value={ordNotes} onChange={(e) => setOrdNotes(e.target.value)} />
          </div>
          <button
            className="btn btn-acao"
            type="button"
            onClick={async () => {
              const r = await fetch('/api/orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contact_id: ordContactId || null,
                  customer_name: ordCustomer || '散客',
                  product_id: ordProdId || null,
                  quantity: Number(ordQty) || 1,
                  notes: ordNotes,
                }),
              });
              const out = await r.json();
              if (out.ok) {
                setOrdContactId('');
                setOrdCustomer('');
                setOrdNotes('');
                setOrdQty('1');
                setShowNewOrder(false);
                setFunnelMode('operacional');
                await reloadBootstrap();
                emitZapFlowSync(['kanban', 'finance', 'catalog', 'dashboard']);
                if (out.lowStockAlert) {
                  toast(`库存不足：${out.lowStockAlert.name}（${out.lowStockAlert.stock} 件）— 已在财务中生成待收款记录。`);
                } else {
                  toast('订单已创建并进入流水线，已在财务中生成待收款记录（待处理）。');
                }
              } else {
                toast(out.error || '创建订单失败。');
              }
            }}
          >
            提交订单
          </button>
        </section>
      )}

      {/* Vários funis: cada cliente anda no dele */}
      {funnelMode === 'comercial' && (
        <div className="kb-funis" role="tablist" aria-label="漏斗">
          <GitBranch size={14} className="kb-funis-icone" aria-hidden />
          {[{ id: 'principal', nome: '主漏斗', clientes: (data.funis || []).find((f) => f.principal)?.clientes ?? data.contacts.length }, ...funisExtras].map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={funilAtual === f.id} className={`kb-funil${funilAtual === f.id ? ' ativo' : ''}`} onClick={() => setFunilAtual(f.id)}>
              {f.nome} <small>{f.clientes}</small>
            </button>
          ))}
          {novoFunil === null ? (
            <button type="button" className="kb-funil novo" onClick={() => setNovoFunil('')}><Plus size={13} /> 漏斗</button>
          ) : (
            <form
              className="kb-funil-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await fetch('/api/funis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: novoFunil }) });
                const out = await r.json();
                if (!r.ok) return toast(out.error || '无法创建漏斗。');
                setNovoFunil(null);
                await reloadBootstrap();
                setFunilAtual(out.id);
                setEditingStages(true);
                toast(`漏斗“${out.nome}”已创建。请调整其阶段。`);
              }}
            >
              <input className="input" autoFocus required maxLength={60} placeholder="例如：企业客户、快速" value={novoFunil} onChange={(e) => setNovoFunil(e.target.value)} />
              <button type="submit" className="btn btn-acao">创建</button>
              <button type="button" className="btn btn-quieto" onClick={() => setNovoFunil(null)}>取消</button>
            </form>
          )}
          {funilExtra && (
            <button
              type="button"
              className="kb-funil arquivar"
              title="归档此漏斗（仅当没有客户时）"
              onClick={async () => {
                const r = await fetch(`/api/funis/${funilExtra.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ arquivado: true }) });
                const out = await r.json();
                if (!r.ok) return toast(out.error || '无法归档。');
                setFunilAtual('principal');
                await reloadBootstrap();
                toast(`漏斗“${funilExtra.nome}”已归档。`);
              }}
            >
              <ArchiveIcon size={13} /> 归档
            </button>
          )}
        </div>
      )}

      {/* QUADRO COMERCIAL */}
      {funnelMode === 'comercial' ? (
        <div className="funil-grade">
          {commercialStages.map((st, stageIdx) => {
            const list = sortContacts(filteredContacts.filter((c) => c.stage === st.id));
            const total = list.reduce((sum, c) => sum + (Number(c.deal_value) || 0), 0);
            const share = totalBoardCommercialValue > 0 ? Math.round((total / totalBoardCommercialValue) * 100) : 0;
            const prevStage = commercialStages[stageIdx - 1];
            const nextStage = commercialStages[stageIdx + 1];
            const StageIcon = getStageIcon(st.id);
            const isDropTarget = dragRef.current?.board === 'commercial' && dropTarget?.stageId === st.id;

            return (
              <section
                key={st.id}
                className={`raia raia-editorial cor-${stageIdx % 5} ${isDropTarget ? 'is-drop-target' : ''}`}
                data-stage-id={st.id}
                onDragOver={(e) => {
                  if (dragRef.current?.board !== 'commercial') return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTarget?.stageId !== st.id) {
                    setDropTarget({ stageId: st.id, index: list.length });
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDropTarget((cur) => (cur?.stageId === st.id ? null : cur));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const payloadRaw = e.dataTransfer.getData(KANBAN_MIME) || e.dataTransfer.getData('text/plain');
                  let id = dragRef.current?.id || '';
                  if (!id && payloadRaw) {
                    try { id = JSON.parse(payloadRaw).id; } catch { id = payloadRaw; }
                  }
                  const targetIdx = dropTarget?.stageId === st.id ? dropTarget.index : list.length;
                  dragRef.current = null;
                  setDraggingId(null);
                  setDropTarget(null);
                  if (id) {
                    moveCard('commercial', id, st.id, targetIdx);
                  }
                }}
              >
                <header className="raia-ed-topo">
                  <div className="raia-ed-linha">
                    <div className="raia-ed-id">
                      <span className="raia-ed-ico" aria-hidden="true">
                        <StageIcon size={14} strokeWidth={2.1} />
                      </span>
                      <span className="raia-ed-nome">{st.label}</span>
                      <span className="raia-ed-qtd">{list.length}</span>
                    </div>
                    <span className="raia-ed-pct">{share}%</span>
                  </div>
                  <div className="raia-ed-total">{fmtMoney(total)}</div>
                  <div className="raia-ed-trilho" aria-hidden="true">
                    <span style={{ width: `${list.length ? Math.max(share, 4) : 0}%` }} />
                  </div>
                </header>

                <div className="raia-itens">
                  {list.length === 0 ? (
                    <div className="raia-vazia">将线索拖放到此处</div>
                  ) : (
                    list.slice(0, limiteRaia[st.id] || PASSO_RAIA).map((c, cardIdx) => {
                      const displayName = c.name.replace(/\s*\(Exemplo\)\s*$/i, '');
                      const { Icon: NicheIcon, label: nicheLabel, tone } = getLeadVisual(c);
                      const isHot = (c.dossier?.urgency || '').toLowerCase().includes('alta') || (c.dossier?.tags || []).includes('quente');
                      const fin = byContactFin[c.id];
                      const finTag = finBadgeLabel(fin?.paymentStatus);
                      const isDragging = draggingId === c.id;
                      const showInsertBefore =
                        isDropTarget && dropTarget?.index === cardIdx && draggingId !== c.id;

                      return (
                        <React.Fragment key={c.id}>
                          {showInsertBefore && <div className="kb-drop-line" />}
                          <article
                            draggable={busyId !== c.id}
                            data-entity-id={c.id}
                            onDragStart={(e) => {
                              dragRef.current = { board: 'commercial', id: c.id };
                              setDraggingId(c.id);
                              e.dataTransfer.setData(KANBAN_MIME, JSON.stringify({ board: 'commercial', id: c.id }));
                              e.dataTransfer.setData('text/plain', c.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              if (dragRef.current?.board !== 'commercial' || dragRef.current.id === c.id) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const before = e.clientY < rect.top + rect.height / 2;
                              const nextIdx = before ? cardIdx : cardIdx + 1;
                              if (dropTarget?.stageId !== st.id || dropTarget.index !== nextIdx) {
                                setDropTarget({ stageId: st.id, index: nextIdx });
                              }
                            }}
                            onDragEnd={() => {
                              dragRef.current = null;
                              setDraggingId(null);
                              setDropTarget(null);
                            }}
                            className={`lead-card ${isDragging ? 'is-dragging' : ''} ${busyId === c.id ? 'is-busy' : ''}`}
                          >
                            <div className="lead-card-head">
                              <span className={`lead-tile tone-${tone}`} aria-hidden="true">
                                <NicheIcon size={16} strokeWidth={1.9} />
                              </span>
                              <div className="lead-ident">
                                <strong title={displayName}>{displayName}</strong>
                                <span>{nicheLabel}</span>
                              </div>
                              <span className="lead-grip" title="拖动以移动或重新排序" aria-hidden="true">
                                <GripVertical size={14} />
                              </span>
                            </div>

                            <p className="lead-desc">{c.dossier?.pain || '尚未记录痛点。'}</p>

                            <div className="kb-card-meta">
                              {finTag ? (
                                <button type="button" className={`fin-status-dot tone-${finTag.tone} kb-fin-pill`} onClick={openFinance}>
                                  {finTag.text}
                                </button>
                              ) : st.id === 'fechado' ? (
                                <button
                                  type="button"
                                  className="kb-fin-pill-link"
                                  onClick={() => {
                                    setOrdContactId(c.id);
                                    setOrdCustomer(c.name);
                                    setShowNewOrder(true);
                                  }}
                                >
                                  <Wallet size={11} /> 无订单 · 生成
                                </button>
                              ) : null}
                            </div>

                            <div className="lead-foot">
                              <div className="lead-metrica">
                                <span className="lead-valor">{fmtMoney(c.deal_value || 0)}</span>
                                {isHot && (
                                  <span className="lead-prio" title="高紧急度">
                                    <Flame size={11} /> 高
                                  </span>
                                )}
                              </div>
                              <div className="lead-acoes">
                                {sortMode === 'manual' && cardIdx > 0 && (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title="在列中上移"
                                    aria-label={`上移 ${displayName}`}
                                    onClick={() => moveCard('commercial', c.id, st.id, cardIdx - 1)}
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                )}
                                {sortMode === 'manual' && cardIdx < list.length - 1 && (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title="在列中下移"
                                    aria-label={`下移 ${displayName}`}
                                    onClick={() => moveCard('commercial', c.id, st.id, cardIdx + 1)}
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                )}
                                {prevStage && (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title={`返回 ${prevStage.label}`}
                                    aria-label={`将 ${displayName} 返回 ${prevStage.label}`}
                                    onClick={() => moveCard('commercial', c.id, prevStage.id)}
                                  >
                                    <ChevronLeft size={14} />
                                  </button>
                                )}
                                <button
                                  className="lead-btn"
                                  type="button"
                                  title="打开对话"
                                  aria-label={`与 ${displayName} 打开对话`}
                                  onClick={() => openChat(c.id)}
                                >
                                  <MessageSquare size={13} />
                                </button>
                                {nextStage && (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title={`推进到 ${nextStage.label}`}
                                    aria-label={`将 ${displayName} 推进到 ${nextStage.label}`}
                                    onClick={() => moveCard('commercial', c.id, nextStage.id)}
                                  >
                                    <ChevronRight size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        </React.Fragment>
                      );
                    })
                  )}
                  <MaisItens compacto resta={Math.max(0, list.length - (limiteRaia[st.id] || PASSO_RAIA))} total={list.length} passo={PASSO_RAIA} onMais={() => maisNaRaia(st.id)} />
                  {isDropTarget && <div className="raia-drop-hint">放置到 {st.label}</div>}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* QUADRO OPERACIONAL (PEDIDOS) */
        <div className="funil-op-grade">
          {operationalStages.map((st, stageIdx) => {
            const list = sortOrders(filteredOrders.filter((o) => o.op_stage === st.id));
            const total = list.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
            const share = totalBoardOperationalValue > 0 && st.id !== 'cancelado' ? Math.round((total / totalBoardOperationalValue) * 100) : 0;
            const prevOpStage = stageIdx > 0 && operationalStages[stageIdx - 1]?.id !== 'cancelado' ? operationalStages[stageIdx - 1] : null;
            const nextOpStage = operationalStages[stageIdx + 1]?.id !== 'cancelado' ? operationalStages[stageIdx + 1] : null;
            const OpIcon = st.id === 'cancelado' ? XCircle : stageIdx === 0 ? Clock : stageIdx === 1 ? Wrench : stageIdx === 2 ? Truck : CheckCircle2;
            const isDropTarget = dragRef.current?.board === 'operational' && dropTarget?.stageId === st.id;

            return (
              <section
                key={st.id}
                className={`raia raia-editorial cor-${stageIdx % 5} ${isDropTarget ? 'is-drop-target' : ''}`}
                data-stage-id={st.id}
                onDragOver={(e) => {
                  if (dragRef.current?.board !== 'operational') return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTarget?.stageId !== st.id) {
                    setDropTarget({ stageId: st.id, index: list.length });
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDropTarget((cur) => (cur?.stageId === st.id ? null : cur));
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const payloadRaw = e.dataTransfer.getData(KANBAN_MIME) || e.dataTransfer.getData('text/plain');
                  let id = dragRef.current?.id || '';
                  if (!id && payloadRaw) {
                    try { id = JSON.parse(payloadRaw).id; } catch { id = payloadRaw; }
                  }
                  const targetIdx = dropTarget?.stageId === st.id ? dropTarget.index : list.length;
                  dragRef.current = null;
                  setDraggingId(null);
                  setDropTarget(null);
                  if (id) {
                    moveCard('operational', id, st.id, targetIdx);
                  }
                }}
              >
                <header className="raia-ed-topo">
                  <div className="raia-ed-linha">
                    <div className="raia-ed-id">
                      <span className="raia-ed-ico" aria-hidden="true">
                        <OpIcon size={14} strokeWidth={2.1} />
                      </span>
                      <span className="raia-ed-nome">{st.label}</span>
                      <span className="raia-ed-qtd">{list.length}</span>
                    </div>
                    <span className="raia-ed-pct">{share}%</span>
                  </div>
                  <div className="raia-ed-total">{fmtMoney(total)}</div>
                  <div className="raia-ed-trilho" aria-hidden="true">
                    <span style={{ width: `${list.length ? Math.max(share, 4) : 0}%` }} />
                  </div>
                </header>

                <div className="raia-itens">
                  {list.length === 0 ? (
                    <div className="raia-vazia">将订单拖放到此处</div>
                  ) : (
                    list.slice(0, limiteRaia[`op:${st.id}`] || PASSO_RAIA).map((o, cardIdx) => {
                      const fin = byOrderFin[o.id];
                      const finTag = finBadgeLabel(fin?.status);
                      const isDragging = draggingId === o.id;
                      const showInsertBefore = isDropTarget && dropTarget?.index === cardIdx && draggingId !== o.id;

                      return (
                        <React.Fragment key={o.id}>
                          {showInsertBefore && <div className="kb-drop-line" />}
                          <article
                            draggable={busyId !== o.id}
                            data-entity-id={o.id}
                            onDragStart={(e) => {
                              dragRef.current = { board: 'operational', id: o.id };
                              setDraggingId(o.id);
                              e.dataTransfer.setData(KANBAN_MIME, JSON.stringify({ board: 'operational', id: o.id }));
                              e.dataTransfer.setData('text/plain', o.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              if (dragRef.current?.board !== 'operational' || dragRef.current.id === o.id) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const before = e.clientY < rect.top + rect.height / 2;
                              const nextIdx = before ? cardIdx : cardIdx + 1;
                              if (dropTarget?.stageId !== st.id || dropTarget.index !== nextIdx) {
                                setDropTarget({ stageId: st.id, index: nextIdx });
                              }
                            }}
                            onDragEnd={() => {
                              dragRef.current = null;
                              setDraggingId(null);
                              setDropTarget(null);
                            }}
                            className={`lead-card ${isDragging ? 'is-dragging' : ''} ${busyId === o.id ? 'is-busy' : ''}`}
                          >
                            <div className="lead-card-head">
                              <span className="lead-tile tone-slate" aria-hidden="true">
                                <Package size={16} strokeWidth={1.9} />
                              </span>
                              <div className="lead-ident">
                                <strong title={o.customer_name}>{o.customer_name}</strong>
                                <span>{o.quantity}× {o.item_name}</span>
                              </div>
                              <span className="lead-grip" aria-hidden="true">
                                <GripVertical size={14} />
                              </span>
                            </div>

                            {o.notes && <p className="lead-desc">{o.notes}</p>}

                            {finTag && (
                              <div className="kb-card-meta">
                                <button type="button" className={`fin-status-dot tone-${finTag.tone} kb-fin-pill`} onClick={openFinance}>
                                  财务：{finTag.text}
                                </button>
                              </div>
                            )}

                            <div className="lead-foot">
                              <span className="lead-valor">{fmtMoney(o.total_amount || 0)}</span>
                              <div className="lead-acoes">
                                {prevOpStage && st.id !== 'cancelado' && (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title={`返回 ${prevOpStage.label}`}
                                    onClick={() => moveCard('operational', o.id, prevOpStage.id)}
                                  >
                                    <ChevronLeft size={14} />
                                  </button>
                                )}
                                {nextOpStage && st.id !== 'cancelado' && (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title={`推进到 ${nextOpStage.label}`}
                                    onClick={() => moveCard('operational', o.id, nextOpStage.id)}
                                  >
                                    <ChevronRight size={14} />
                                  </button>
                                )}
                                {st.id !== 'cancelado' ? (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title="取消订单（取消未结应收并退回库存）"
                                    onClick={() => moveCard('operational', o.id, 'cancelado')}
                                  >
                                    <XCircle size={13} />
                                  </button>
                                ) : (
                                  <button
                                    className="lead-btn"
                                    type="button"
                                    title="重新打开订单至已接收"
                                    onClick={() => moveCard('operational', o.id, 'recebido')}
                                  >
                                    <ChevronLeft size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        </React.Fragment>
                      );
                    })
                  )}
                  <MaisItens compacto resta={Math.max(0, list.length - (limiteRaia[`op:${st.id}`] || PASSO_RAIA))} total={list.length} passo={PASSO_RAIA} onMais={() => maisNaRaia(`op:${st.id}`)} />
                  {isDropTarget && <div className="raia-drop-hint">放置到 {st.label}</div>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Drawer de Histórico de Movimentações do Kanban */}
      {historyOpen && (
        <aside className="proposal-drawer-backdrop" role="dialog" aria-modal="true" aria-label="看板历史" onClick={() => setHistoryOpen(false)}>
          <section className="proposal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="proposal-drawer-head">
              <div>
                <span className="proposal-kicker">漏斗审计</span>
                <h3>移动历史记录</h3>
              </div>
              <button type="button" className="btn btn-quieto" aria-label="关闭" onClick={() => setHistoryOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="proposal-fields">
              {historyLoading ? (
                <p className="cli-d-muted">正在加载历史...</p>
              ) : historyItems.length === 0 ? (
                <p className="cli-d-muted">此看板尚无移动记录。</p>
              ) : (
                <div className="trk-flat-list">
                  {historyItems.map((h) => (
                    <div key={h.id} className="trk-flat-item" style={{ alignItems: 'flex-start' }}>
                      <div className="trk-flat-main">
                        <strong>{h.entity_name}</strong>
                        <span>
                          {h.from_stage ? `${h.from_stage} → ${h.to_stage}` : `创建于 ${h.to_stage}`} · {h.actor}
                        </span>
                        {h.note && <span style={{ color: 'var(--tinta-2)' }}>{h.note}</span>}
                      </div>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--tinta-3)', whiteSpace: 'nowrap' }}>
                        {fmtDateTime(h.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>
      )}
    </div>
  );
}
