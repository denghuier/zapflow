import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BuscaCliente } from './ui/BuscaCliente';
import { useAosPoucos, MaisItens } from './ui/AosPoucos';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileText,
  Landmark,
  Layers,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { CashflowPillChart, HorizontalRankBars, RadialSegmentedGauge } from './FinanceCharts';
import { emitZapFlowSync, subscribeZapFlowSync } from '../lib/liveSync';
import { copyToClipboard } from '../lib/clipboard';

type FinSubTab = 'visao' | 'fluxo' | 'lancamentos' | 'contratos' | 'ia' | 'rentabilidade' | 'fechamento';
type DrawerKind =
  | null
  | 'entry'
  | 'entry_detail'
  | 'transfer'
  | 'import'
  | 'contract'
  | 'contract_detail'
  | 'project'
  | 'budget'
  | 'prices'
  | 'price_add'
  | 'ai_call_detail'
  | 'prof_detail'
  | 'pix_config'
  | 'pix_charge'
  | 'supplier'
  | 'pay_entry'
  | 'refund_entry';

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return s;
  return `${d}/${m}/${y}`;
}

function fmtMoney(v: number | null | undefined, digits = 2) {
  if (v == null || !Number.isFinite(Number(v))) return '不可用';
  return Number(v).toLocaleString('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function dueBadge(dueDate?: string | null, status?: string) {
  if (!dueDate) return null;
  if (status === 'paid') return { label: '已结清', tone: 'ok' };
  if (status === 'refunded') return { label: '已退款', tone: 'muted' };
  if (status === 'canceled') return { label: '已取消', tone: 'muted' };
  const today = new Date().toISOString().slice(0, 10);
  const diff = Math.round((new Date(`${dueDate.slice(0, 10)}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400_000);
  if (diff < 0) return { label: `已逾期 ${Math.abs(diff)} 天`, tone: 'alerta' };
  if (diff === 0) return { label: '今天到期', tone: 'alerta' };
  if (diff <= 5) return { label: `${diff} 天后到期`, tone: 'warn' };
  return { label: status === 'partial' ? '部分已付' : '未结', tone: 'muted' };
}

const ORIGIN_LABELS: Record<string, string> = {
  order: '订单',
  contract: '合同',
  campaign: '活动',
  agent: '智能体',
  ai_usage: 'AI 消耗',
  supplier: '供应商',
  api: 'API',
  project: '项目',
  manual: '手动',
  import: '对账单',
  pix: 'Pix EMVCo',
  restock: '补货',
  legacy_expense: '支出',
  transfer: '转账',
};

const PROVIDER_NAMES: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  grok: 'xAI Grok',
  openrouter: 'OpenRouter',
  ollama: 'Ollama（本地）',
};

export function FinanceModule({
  bootstrapData,
  marketPulse,
  loadMarketPulse,
  reloadBootstrap,
  toast,
  openConsult,
  openConnections,
  openExecutiveReport,
}: {
  bootstrapData: any;
  marketPulse: { loading?: boolean; usd?: string; selic?: string };
  loadMarketPulse: () => void;
  reloadBootstrap: () => Promise<void>;
  toast: (msg: string) => void;
  openConsult: (prompt: string) => void;
  openConnections?: () => void;
  openExecutiveReport: () => void;
}) {
  const [sub, setSub] = useState<FinSubTab>('visao');
  const [days, setDays] = useState(30);
  const [ov, setOv] = useState<any>(null);
  const [prof, setProf] = useState<any>(null);
  const [aiPrices, setAiPrices] = useState<any[]>([]);
  const [fxRates, setFxRates] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Controles visuais
  const [chartMode, setChartMode] = useState<'both' | 'realized' | 'forecast'>('both');
  const [chartStyle, setChartStyle] = useState<'bars' | 'line'>('bars');
  const [fluxAccountFilter, setFluxAccountFilter] = useState('all');

  // Receitas & Despesas
  const [lancSection, setLancSection] = useState<'ledger' | 'pix' | 'stock'>('ledger');
  const [entryFilter, setEntryFilter] = useState<'all' | 'ar' | 'ap' | 'paid' | 'overdue'>('all');
  const [entrySearch, setEntrySearch] = useState('');
  const [entryAccountFilter, setEntryAccountFilter] = useState('all');
  const [entryOriginFilter, setEntryOriginFilter] = useState('all');
  const [entrySort, setEntrySort] = useState<'due_desc' | 'due_asc' | 'amount_desc' | 'amount_asc'>('due_desc');
  const [selectedEntryIds, setSelectedEntryIds] = useState<string[]>([]);
  const [showAdvancedEntry, setShowAdvancedEntry] = useState(false);

  // IA & Rentabilidade
  const [aiInvestigateTab, setAiInvestigateTab] = useState<'agents' | 'models' | 'providers' | 'modules' | 'consult' | 'projects' | 'clients'>('agents');
  const [aiDrillKey, setAiDrillKey] = useState<string | null>(null);
  const [profTab, setProfTab] = useState<'clients' | 'agents' | 'campaigns' | 'projects'>('clients');

  // Drawers & entidades em foco
  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [targetEntry, setTargetEntry] = useState<any>(null);
  const [targetContract, setTargetContract] = useState<any>(null);
  const [selectedAiCall, setSelectedAiCall] = useState<any>(null);
  const [selectedProfEntity, setSelectedProfEntity] = useState<{ kind: string; item: any } | null>(null);

  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payMethod, setPayMethod] = useState('pix');

  // Forms
  const [entryForm, setEntryForm] = useState({
    entry_type: 'expense',
    title: '',
    category_name: 'Administrativo & Operacional',
    cost_type: 'fixed',
    amount: '',
    due_date: new Date().toISOString().slice(0, 10),
    account_id: 'acc_main',
    project_id: '',
    installments: '1',
    recurrence_rule: 'none',
    recurrence_count: '3',
    status: 'pending',
    is_shared: false,
  });

  const [transferForm, setTransferForm] = useState({ fromAccountId: 'acc_main', toAccountId: 'acc_cash', amount: '', note: '' });

  const [contractForm, setContractForm] = useState({
    kind: 'client',
    title: '',
    object: '',
    contact_id: '',
    supplier_id: '',
    project_id: '',
    total: '',
    installments: '12',
    periodicity: 'monthly',
    start_date: new Date().toISOString().slice(0, 10),
    due_day: '10',
    auto_renew: false,
    readjustment_index: 'IPCA',
    owner_name: '',
    generate_entries: true,
  });

  const [projectForm, setProjectForm] = useState({
    name: '',
    kind: 'project',
    contact_id: '',
    budget: '',
    allocation_rule: 'direct',
    shared_expense_share_pct: '0',
    notes: '',
  });

  const [budgetForm, setBudgetForm] = useState({
    scope_type: 'ai',
    scope_id: '*',
    scope_label: '每月 AI 消耗',
    period: 'monthly',
    limitBrl: '200',
    enforce_block: false,
  });

  const [priceForm, setPriceForm] = useState({
    provider: 'openai',
    model_pattern: '',
    version: `v${new Date().toISOString().slice(0, 10)}`,
    currency: 'USD',
    input_per_1m: '',
    output_per_1m: '',
    cache_read_per_1m: '',
    billing_mode: 'token',
    infra_cost_per_call_brl: '0',
  });

  const [pixCfg, setPixCfg] = useState({
    key: bootstrapData?.pixConfig?.key || '',
    merchantName: bootstrapData?.pixConfig?.merchantName || 'ZAPFLOW',
    city: bootstrapData?.pixConfig?.city || 'SAO PAULO',
  });
  const [pixChargeForm, setPixChargeForm] = useState({ amount: '', description: '', contact_id: '', due_date: new Date().toISOString().slice(0, 10) });
  const [lastGeneratedPix, setLastGeneratedPix] = useState<any>(null);
  const [supForm, setSupForm] = useState({ name: '', phone: '', category: '耗材' });

  // Importador CSV/XLSX/OFX
  const [impFile, setImpFile] = useState<{ filename: string; contentBase64: string } | null>(null);
  const [impPreview, setImpPreview] = useState<any>(null);
  const [impBusy, setImpBusy] = useState(false);

  // Fechamento WhatsApp
  const [closePhone, setClosePhone] = useState('');

  const loadAll = useCallback(async (propagate = false) => {
    setLoading(true);
    try {
      // A visão geral abre a tela; o resto (rentabilidade, preços de IA, auditoria) chega por trás.
      const json = (u: string) => fetch(u).then((r) => r.json()).catch(() => ({ ok: false }));
      const pOv = json(`/api/finance/v3/overview?days=${days}`);
      const pProf = json(`/api/finance/v3/profitability?days=${days}`);
      const pPrices = json('/api/finance/v3/ai/prices');
      const pAudit = json('/api/finance/v3/audit');
      const rOv = await pOv;
      if (!rOv.ok) throw new Error('加载财务数据失败。');
      setLoadError('');
      setOv(rOv);
      setLoading(false);
      const [rProf, rPrices, rAudit] = await Promise.all([pProf, pPrices, pAudit]);
      if (rProf.ok) setProf(rProf);
      if (rPrices.ok) {
        setAiPrices(rPrices.prices || []);
        setFxRates(rPrices.fx || []);
      }
      if (rAudit.ok) setAuditLogs(rAudit.logs || []);
      if (propagate) {
        await reloadBootstrap();
        emitZapFlowSync(['finance', 'dashboard', 'kanban']);
      }
    } catch {
      setLoadError('无法加载财务数据。');
    } finally {
      setLoading(false);
    }
  }, [days, reloadBootstrap]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    return subscribeZapFlowSync(({ domains }) => {
      if (domains.includes('all') || domains.includes('kanban') || domains.includes('orders') || domains.includes('proposals')) {
        loadAll(false);
      }
    });
  }, [loadAll]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  useEffect(() => {
    if (bootstrapData?.pixConfig) {
      setPixCfg({
        key: bootstrapData.pixConfig.key || '',
        merchantName: bootstrapData.pixConfig.merchantName || 'ZAPFLOW',
        city: bootstrapData.pixConfig.city || 'SAO PAULO',
      });
    }
  }, [bootstrapData?.pixConfig]);

  // Lançamentos filtrados e ordenados (Central Operacional)
  const filteredEntries = useMemo(() => {
    const list: any[] = ov?.entries || [];
    const q = entrySearch.trim().toLowerCase();
    const out = list.filter((e) => {
      if (entryFilter === 'ar' && !(e.entry_type === 'income' && !['paid', 'refunded', 'canceled'].includes(e.status))) return false;
      if (entryFilter === 'ap' && !(e.entry_type === 'expense' && !['paid', 'refunded', 'canceled'].includes(e.status))) return false;
      if (entryFilter === 'paid' && e.status !== 'paid') return false;
      if (entryFilter === 'overdue' && e.status !== 'overdue') return false;
      if (entryAccountFilter !== 'all' && e.account_id !== entryAccountFilter) return false;
      if (entryOriginFilter !== 'all' && e.origin_type !== entryOriginFilter) return false;
      if (q && !`${e.title} ${e.category_name} ${e.description || ''} ${e.origin_type}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return out.sort((a, b) => {
      if (entrySort === 'due_asc') return String(a.due_date).localeCompare(String(b.due_date));
      if (entrySort === 'amount_desc') return Number(b.amount_cents || 0) - Number(a.amount_cents || 0);
      if (entrySort === 'amount_asc') return Number(a.amount_cents || 0) - Number(b.amount_cents || 0);
      return String(b.due_date).localeCompare(String(a.due_date));
    });
  }, [ov, entryFilter, entrySearch, entryAccountFilter, entryOriginFilter, entrySort]);

  const filteredTotals = useMemo(() => {
    let total = 0;
    let paid = 0;
    let open = 0;
    let overdue = 0;
    for (const e of filteredEntries) {
      if (!['income', 'expense'].includes(e.entry_type)) continue;
      const sign = e.entry_type === 'income' ? 1 : -1;
      total += (e.amountBrl || 0) * sign;
      paid += (e.paidBrl || 0) * sign;
      open += e.openBrl || 0;
      if (e.status === 'overdue') overdue += e.openBrl || 0;
    }
    return { total, paid, open, overdue };
  }, [filteredEntries]);

  // Extrato cronológico do fluxo de caixa (por conta)
  const chronologicalLedger = useMemo(() => {
    const accounts: any[] = ov?.accounts || [];
    const initialCents =
      fluxAccountFilter === 'all'
        ? accounts.reduce((sum, a) => sum + Number(a.initial_balance_cents || 0), 0)
        : Number(accounts.find((a) => a.id === fluxAccountFilter)?.initial_balance_cents || 0);

    const list: any[] = (ov?.entries || [])
      .filter((e: any) => fluxAccountFilter === 'all' || e.account_id === fluxAccountFilter)
      .filter((e: any) => {
        if (chartMode === 'realized') return e.status === 'paid' || e.status === 'partial';
        if (chartMode === 'forecast') return ['pending', 'partial', 'overdue', 'planned'].includes(e.status);
        return true;
      })
      .slice()
      .sort((a: any, b: any) => String(a.paid_at || a.due_date).localeCompare(String(b.paid_at || b.due_date)));

    let runningCents = initialCents;
    const rows = list.map((e: any) => {
      const valCents =
        chartMode === 'forecast'
          ? Math.max(0, Number(e.amount_cents || 0) - Number(e.discount_cents || 0) - Number(e.paid_cents || 0))
          : e.status === 'paid' || e.status === 'partial'
            ? Math.max(0, Number(e.paid_cents || 0) - Number(e.refunded_cents || 0))
            : Number(e.amount_cents || 0);
      const signed = e.entry_type === 'income' || e.entry_type === 'transfer_in' ? valCents : -valCents;
      runningCents += signed;
      return { ...e, flowAmountBrl: signed / 100, runningBalanceBrl: runningCents / 100 };
    });

    return { initialBrl: initialCents / 100, finalBrl: runningCents / 100, rows: rows.reverse() };
  }, [ov, fluxAccountFilter, chartMode]);

  // Métricas resumidas de contratos
  const contractStats = useMemo(() => {
    const list: any[] = ov?.contracts || [];
    const active = list.filter((c) => c.status === 'active');
    return {
      totalContracted: list.reduce((s, c) => s + (c.totalBrl || 0), 0),
      recurringMonthly: active.filter((c) => c.periodicity === 'monthly' && c.kind === 'client').reduce((s, c) => s + (c.recurringBrl || 0), 0),
      activeCount: active.length,
      expiringCount: list.filter((c) => c.expiringSoon).length,
      openTotal: list.reduce((s, c) => s + (c.openBrl || 0), 0),
    };
  }, [ov]);

  // Chamadas de IA filtradas por drill-down
  const aiCallsFiltered = useMemo(() => {
    const list: any[] = ov?.ai?.recentCalls || [];
    if (!aiDrillKey) return list;
    return list.filter((c) => {
      if (aiInvestigateTab === 'agents') return c.agentId === aiDrillKey || c.agentName === aiDrillKey;
      if (aiInvestigateTab === 'models') return `${c.provider}/${c.usedModel}` === aiDrillKey;
      if (aiInvestigateTab === 'providers') return c.provider === aiDrillKey;
      if (aiInvestigateTab === 'modules') return c.module === aiDrillKey;
      if (aiInvestigateTab === 'consult') return c.module === 'consult' && (c.feature === aiDrillKey || c.investigationId === aiDrillKey);
      if (aiInvestigateTab === 'projects') return c.projectId === aiDrillKey;
      if (aiInvestigateTab === 'clients') return c.contactId === aiDrillKey;
      return true;
    });
  }, [ov, aiDrillKey, aiInvestigateTab]);

  const handleImportFile = async (file: File | null) => {
    if (!file || impBusy) return;
    setImpBusy(true);
    setImpPreview(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const contentBase64 = btoa(bin);
      setImpFile({ filename: file.name, contentBase64 });
      const r = await fetch('/api/finance/v3/imports/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, contentBase64 }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '读取对账单失败。');
      setImpPreview(out);
    } catch (err) {
      toast(err instanceof Error ? err.message : '分析文件失败。');
    } finally {
      setImpBusy(false);
    }
  };

  const commitImport = async () => {
    if (!impFile || impBusy) return;
    setImpBusy(true);
    try {
      const r = await fetch('/api/finance/v3/imports/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...impFile, accountId: fluxAccountFilter !== 'all' ? fluxAccountFilter : 'acc_main' }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '导入失败。');
      toast(`已导入 ${out.inserted} 条账目（忽略 ${out.duplicatesSkipped} 条重复）。`);
      setImpFile(null);
      setImpPreview(null);
      setDrawer(null);
      await loadAll(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : '导入失败。');
    } finally {
      setImpBusy(false);
    }
  };

  const batchPaySelected = async () => {
    const eligible = filteredEntries.filter(
      (e) => selectedEntryIds.includes(e.id) && ['pending', 'partial', 'overdue', 'planned'].includes(e.status) && ['income', 'expense'].includes(e.entry_type)
    );
    if (!eligible.length) return toast('请选择未结账目进行结算。');
    let okCount = 0;
    for (const e of eligible) {
      const r = await fetch(`/api/finance/v3/entries/${e.id}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'pix', note: '批量结算' }),
      });
      if (r.ok) okCount += 1;
    }
    setSelectedEntryIds([]);
    toast(`已结算 ${okCount} 条账目。`);
    await loadAll();
  };

  // Rentabilidade por cliente: com milhares de clientes, desenha aos poucos.
  const paginaRentab = useAosPoucos<any>(prof?.clients || [], 60, [prof, profTab]);

  if (loadError) {
    return (
      <section className="trk-panel" role="alert">
        <div className="trk-empty">
          <strong>{loadError}</strong>
          <button type="button" className="btn btn-acao" onClick={() => loadAll(false)}>
            重试
          </button>
        </div>
      </section>
    );
  }

  if (loading && !ov) {
    return (
      <div className="miolo trk fin3">
        <div className="bento-grid-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bento-card fin-skeleton" />
          ))}
        </div>
        <div className="fin-skeleton fin-skeleton-lg" />
      </div>
    );
  }

  const s = ov?.summary || {};
  const dre = ov?.dre || {};
  const cmp = ov?.comparison || {};
  const ai = ov?.ai || { summary: {}, byModel: [], byProvider: [], byModule: [], byAgent: [], byProject: [], byContact: [], contextBreakdown: { parts: [] }, wasteFindings: [], recentCalls: [] };
  const contacts: any[] = bootstrapData?.contacts || [];
  const suppliers: any[] = bootstrapData?.suppliers || [];
  const lowStock: any[] = bootstrapData?.dailyClose?.lowStock || [];
  const projectsList: any[] = prof?.projects || [];
  const accountsList: any[] = ov?.accounts || [];
  const cashSeries: any[] = ov?.cashflowSeries || [];
  const aiCfg = bootstrapData?.aiConfig || {};
  const hasAiKey = Boolean(aiCfg.apiKey || aiCfg.provider === 'ollama');
  const pendingReceivables = (ov?.entries || []).filter((e: any) => e.entry_type === 'income' && !['paid', 'refunded', 'canceled'].includes(e.status));
  const pendingPayables = (ov?.entries || []).filter((e: any) => e.entry_type === 'expense' && !['paid', 'refunded', 'canceled'].includes(e.status));
  const expiringContracts = (ov?.contracts || []).filter((c: any) => c.expiringSoon || c.expired);
  const cashRisk = ov?.forecast && Number(ov.forecast.projectedEndBalanceBrl) < 0;

  // Itens de ranking para Nível 2 do Consumo de IA
  const aiRankItems = (() => {
    const mapList = (arr: any[]) =>
      (arr || []).slice(0, 10).map((x) => ({
        key: x.key,
        label: x.label,
        sub: `${x.calls} 次调用 · ${(x.inputTokens + x.outputTokens).toLocaleString('zh-CN')} tokens`,
        value: x.costBrl || x.calls,
        display: x.unavailableCalls === x.calls ? '不可用' : fmtMoney(x.costBrl, 4),
        tone: 'azul' as const,
      }));
    if (aiInvestigateTab === 'agents') return mapList(ai.byAgent);
    if (aiInvestigateTab === 'models') return mapList(ai.byModel);
    if (aiInvestigateTab === 'providers') return mapList(ai.byProvider);
    if (aiInvestigateTab === 'modules') return mapList(ai.byModule);
    if (aiInvestigateTab === 'projects') return mapList(ai.byProject);
    if (aiInvestigateTab === 'clients') return mapList(ai.byContact);
    if (aiInvestigateTab === 'consult') {
      return (ai.byFeature || [])
        .filter((f: any) => String(f.key).startsWith('consult:'))
        .map((x: any) => ({
          key: String(x.key).replace('consult:', ''),
          label: x.label,
          sub: `${x.calls} 次调用 · ${(x.inputTokens + x.outputTokens).toLocaleString('zh-CN')} tokens`,
          value: x.costBrl || x.calls,
          display: fmtMoney(x.costBrl, 4),
          tone: 'ink' as const,
        }));
    }
    return [];
  })();

  return (
    <div className="miolo trk fin3">
      {/* Toolbar limpa e estável com 7 sub-abas + período + CTA principal */}
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label="财务分区">
          {(
            [
              ['visao', '概览'],
              ['fluxo', '现金流'],
              ['lancamentos', '收支'],
              ['contratos', `合同${(ov?.contracts || []).length ? `（${ov.contracts.length}）` : ''}`],
              ['ia', 'AI 消耗'],
              ['rentabilidade', '盈利能力'],
              ['fechamento', '结账'],
            ] as [FinSubTab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="trk-toolbar-right">
          <div className="trk-period" role="group" aria-label="财务周期">
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
                {d} 天
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-acao"
            onClick={() => {
              setShowAdvancedEntry(false);
              setDrawer('entry');
            }}
          >
            <Plus size={15} /> 新建账目
          </button>
        </div>
      </div>

      {/* ================================================================ */}
      {/* ABA 1: VISÃO GERAL — HIERARQUIA EXECUTIVA + GRÁFICO + OPERACIONAL */}
      {/* ================================================================ */}
      {sub === 'visao' && (
        <>
          <div className="bento-grid-4">
            {/* 1. Saldo Disponível (Protagonista) */}
            <article className="bento-card trk-kpi trk-kpi-ink">
              <div className="bento-head">
                <div>
                  <div className="bento-title">可用余额</div>
                  <div className="bento-sub">{accountsList.length} 个账号 · {days} 天净现金</div>
                </div>
                <span className="trk-kpi-ico"><Landmark size={15} /></span>
              </div>
              <div className="bento-big mono">{fmtMoney(s.accountsBalanceBrl ?? 0)}</div>
              <div className="trk-roas">
                <span>已实现流水（{days} 天）</span>
                <strong className="mono">{fmtMoney(s.cashFlowNetBrl ?? 0)}</strong>
              </div>
            </article>

            {/* 2. Receita Recebida (Caixa) vs Competência */}
            <article className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">已收收入</div>
                  <div className="bento-sub">实际现金 · 最近 {days} 天</div>
                </div>
                {cmp.deltasPct?.received != null && (
                  <span className={`fin-delta mono ${cmp.deltasPct.received >= 0 ? 'is-up' : 'is-down'}`}>
                    {cmp.deltasPct.received >= 0 ? '+' : ''}
                    {cmp.deltasPct.received}%
                  </span>
                )}
              </div>
              <div className="bento-big mono">{fmtMoney(s.receivedBrl ?? 0)}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">已开票（权责发生）</span>
                <span className="bento-meta-v mono">{fmtMoney(s.billedBrl ?? 0)}</span>
              </div>
            </article>

            {/* 3. Compromissos (A Receber & A Pagar) */}
            <article className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">待收款</div>
                  <div className="bento-sub">
                    {s.arOverdueBrl > 0 ? `已逾期 ${fmtMoney(s.arOverdueBrl)}` : `${s.arOpenCount || 0} 笔未结款项`}
                  </div>
                </div>
                <button type="button" className="trk-icon-btn" aria-label="打开应收款" onClick={() => { setEntryFilter('ar'); setSub('lancamentos'); }}>
                  <ArrowUpRight size={14} />
                </button>
              </div>
              <div className="bento-big mono">{fmtMoney(s.arOpenBrl ?? 0)}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">未结应付款</span>
                <span className="bento-meta-v mono">{fmtMoney(s.apOpenBrl ?? 0)}</span>
              </div>
            </article>

            {/* 4. Resultado Gerencial (Competência) + Despesas */}
            <article className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">管理结果</div>
                  <div className="bento-sub">
                    利润率：{s.operatingMarginPct != null ? `${s.operatingMarginPct}%` : '不可用'}
                  </div>
                </div>
                <span className="trk-kpi-ico"><Wallet size={15} /></span>
              </div>
              <div className="bento-big mono">{fmtMoney(s.operatingResultBrl ?? 0)}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">支出（{days} 天）</span>
                <span className="bento-meta-v mono">{fmtMoney(s.competenceExpensesBrl ?? 0)}</span>
              </div>
            </article>
          </div>

          {/* Grid Principal 8/4: Gráfico Financeiro Realizado×Previsto + Saúde & Atenção Operacional */}
          <div className="fin-main-grid">
            <section className="trk-panel">
              <div className="trk-panel-head trk-jr-toolbar">
                <div>
                  <h3>资金流水（{days} 天）</h3>
                  <p>实收以实心显示，预计应收以斜纹显示，已付支出已列出——不虚构数据序列。</p>
                </div>
                <div className="trk-inline-actions">
                  <div className="trk-period" role="group" aria-label="图表模式">
                    <button type="button" className={chartStyle === 'bars' ? 'on' : ''} onClick={() => setChartStyle('bars')}>柱状</button>
                    <button type="button" className={chartStyle === 'line' ? 'on' : ''} onClick={() => setChartStyle('line')}>曲线</button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-quieto"
                    onClick={() => openConsult(`请分析最近 ${days} 天的财务情况：可用余额、待收款、支出和管理结果。`)}
                  >
                    <Bot size={13} /> 分析该期间
                  </button>
                </div>
              </div>

              <CashflowPillChart series={cashSeries} mode={chartMode} chartStyle={chartStyle} />

              <div className="fin-chart-foot">
                <div className="fin-legend">
                  <span><i className="fin-dot is-in" /> 已收（现金）</span>
                  <span><i className="fin-dot is-prev-hatch" /> 待收（预计）</span>
                  <span><i className="fin-dot is-out" /> 已付支出</span>
                </div>
                {cmp.previousPeriod && (
                  <span className="fin-cmp-note mono">
                    上一周期（{days} 天）：已收 {fmtMoney(cmp.previousPeriod.receivedBrl)} · 支出 {fmtMoney(cmp.previousPeriod.expensesBrl)}
                  </span>
                )}
              </div>
            </section>

            <section className="trk-panel fin-health-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>健康度与提醒</h3>
                  <p>现金指数与实际待办</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={() => setSub('fechamento')}>
                  结账 <ArrowRight size={13} />
                </button>
              </div>

              <RadialSegmentedGauge
                value={s.healthScore ?? null}
                subtitle={
                  s.healthScore == null
                    ? '等待收支流水以计算指数。'
                    : s.receivedBrl === 0 && s.arOpenBrl > 0
                      ? '存在待收款项——请确认实际收款。'
                      : s.apOverdueBrl > 0
                        ? `注意：${fmtMoney(s.apOverdueBrl)} 的应付款已逾期。`
                        : '现金依据已确认的结算进行监控。'
                }
              />

              {/* Área Operacional Agrupada (sem cards fragmentados!) */}
              <div className="fin-ops-list">
                <button type="button" className="fin-ops-row" onClick={() => { setEntryFilter('ar'); setSub('lancamentos'); }}>
                  <div>
                    <strong>待收款项</strong>
                    <span>{pendingReceivables.length} 笔款项{s.arOverdueBrl > 0 ? ` · 已逾期 ${fmtMoney(s.arOverdueBrl)}` : ''}</span>
                  </div>
                  <b className="mono">{fmtMoney(s.arOpenBrl ?? 0)}</b>
                </button>

                <button type="button" className="fin-ops-row" onClick={() => { setEntryFilter('ap'); setSub('lancamentos'); }}>
                  <div>
                    <strong>近期应付款</strong>
                    <span>{pendingPayables.length} 笔应付款</span>
                  </div>
                  <b className="mono">{fmtMoney(s.apOpenBrl ?? 0)}</b>
                </button>

                <button type="button" className="fin-ops-row" onClick={() => setSub('contratos')}>
                  <div>
                    <strong>合同与续约</strong>
                    <span>{expiringContracts.length} 个即将到期</span>
                  </div>
                  <b className="mono">{(ov?.contracts || []).length} 个生效</b>
                </button>

                <button type="button" className="fin-ops-row" onClick={() => setSub('ia')}>
                  <div>
                    <strong>AI 消耗（{days} 天）</strong>
                    <span>{s.aiCalls || 0} 次调用 · {(s.aiTokens || 0).toLocaleString('zh-CN')} tokens</span>
                  </div>
                  <b className="mono">{s.aiCostBrl != null ? fmtMoney(s.aiCostBrl, 4) : '无消耗'}</b>
                </button>
              </div>
            </section>
          </div>

          {/* Composição de Despesas + Referência Macro Secundária (BCB) */}
          <div className="fin-secondary-row">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>支出分布（{days} 天）</h3>
                  <p>已结算和预计的类别，包含 AI 与付费媒体，不重复计算。</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={() => openConsult('找出我最大的支出，并告诉我哪些可以优化。')}>
                  <Bot size={13} /> 检查支出
                </button>
              </div>
              {(ov?.expenseBreakdown || []).length === 0 ? (
                <p className="cli-d-muted">最近 {days} 天没有登记支出。</p>
              ) : (
                <HorizontalRankBars
                  items={(ov.expenseBreakdown || []).slice(0, 6).map((x: any, idx: number) => ({
                    key: x.category,
                    label: x.category,
                    value: x.amountBrl || 0,
                    display: fmtMoney(x.amountBrl),
                    tone: idx === 0 ? 'ink' : 'azul',
                  }))}
                />
              )}
            </section>

            {/* Referência Macro (secundária, discreta, como pedido no item 3) */}
            <aside className="fin-macro-bar">
              <div className="fin-macro-head">
                <span>市场参考（BCB）</span>
                <button type="button" className="btn btn-quieto" disabled={marketPulse.loading} onClick={loadMarketPulse}>
                  <RefreshCw size={12} /> {marketPulse.loading ? '更新中…' : '更新'}
                </button>
              </div>
              <div className="fin-macro-metrics">
                <div>
                  <span>USD / CNY</span>
                  <strong className="mono">{marketPulse.usd || (fxRates[0] ? `¥ ${Number(fxRates[0].rate).toFixed(2)}` : '—')}</strong>
                </div>
                <div>
                  <span>SELIC 利率</span>
                  <strong className="mono">{marketPulse.selic || '—'}</strong>
                </div>
                <div>
                  <span>已谈成（提案）</span>
                  <strong className="mono">{fmtMoney(s.negotiatedBrl ?? 0)}</strong>
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 2: FLUXO DE CAIXA — GESTÃO DIÁRIA, SALDOS & DRE GERENCIAL    */}
      {/* ================================================================ */}
      {sub === 'fluxo' && (
        <>
          <div className="fin-strip-5">
            <div className="fin-strip-cell">
              <span>期初余额</span>
              <strong className="mono">{fmtMoney(chronologicalLedger.initialBrl)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>+ 已实现收入</span>
              <strong className="mono is-ok">{fmtMoney(s.receivedBrl ?? 0)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>− 已付支出</span>
              <strong className="mono">{fmtMoney(s.paidExpensesBrl ?? 0)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>= 当前余额</span>
              <strong className="mono">
                {fmtMoney(
                  fluxAccountFilter === 'all'
                    ? (s.accountsBalanceBrl ?? 0)
                    : (accountsList.find((a: any) => a.id === fluxAccountFilter)?.balanceBrl ?? 0)
                )}
              </strong>
            </div>
            <div className={`fin-strip-cell ${cashRisk ? 'is-risk' : ''}`}>
              <span>预计余额（30 天）</span>
              <strong className="mono">{fmtMoney(ov?.forecast?.projectedEndBalanceBrl ?? 0)}</strong>
            </div>
          </div>

          {cashRisk && (
            <div className="fin-risk-banner" role="alert">
              <AlertTriangle size={15} />
              <span>
                未来 30 天存在现金不足风险：基于已登记承诺，预计余额为 <b className="mono">{fmtMoney(ov.forecast.projectedEndBalanceBrl)}</b>。
              </span>
            </div>
          )}

          <div className="fin-main-grid">
            <section className="trk-panel">
              <div className="trk-panel-head trk-jr-toolbar">
                <div>
                  <h3>走势与时间流水</h3>
                  <p>按账号筛选，并在实际与预计现金流之间切换。</p>
                </div>
                <div className="trk-inline-actions">
                  <select className="trk-assign-select" aria-label="按账号筛选" value={fluxAccountFilter} onChange={(e) => setFluxAccountFilter(e.target.value)}>
                    <option value="all">全部账号</option>
                    {accountsList.map((a: any) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  <div className="trk-period" role="group" aria-label="实际或预计">
                    <button type="button" className={chartMode === 'both' ? 'on' : ''} onClick={() => setChartMode('both')}>两者</button>
                    <button type="button" className={chartMode === 'realized' ? 'on' : ''} onClick={() => setChartMode('realized')}>实际</button>
                    <button type="button" className={chartMode === 'forecast' ? 'on' : ''} onClick={() => setChartMode('forecast')}>预计</button>
                  </div>
                  <button type="button" className="btn" onClick={() => setDrawer('transfer')}>
                    <ArrowLeftRight size={13} /> 转账
                  </button>
                  <button type="button" className="btn" onClick={() => setDrawer('import')}>
                    <Upload size={13} /> 导入对账单
                  </button>
                </div>
              </div>

              <CashflowPillChart series={cashSeries} mode={chartMode} chartStyle="line" />

              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>日期</th>
                      <th>收支</th>
                      <th>状态</th>
                      <th className="r">金额</th>
                      <th className="r">累计余额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chronologicalLedger.rows.length === 0 ? (
                      <tr><td colSpan={5} className="cli-d-muted">此范围内暂无收支。</td></tr>
                    ) : (
                      chronologicalLedger.rows.slice(0, 30).map((e: any) => {
                        const badge = dueBadge(e.due_date, e.status);
                        return (
                          <tr
                            key={e.id}
                            className="trk-tbl-row"
                            onClick={() => {
                              setTargetEntry(e);
                              setDrawer('entry_detail');
                            }}
                          >
                            <td className="mono">{fmtDate(e.paid_at || e.due_date)}</td>
                            <td>
                              <strong>{e.title}</strong>
                              <div className="trk-tbl-sub">{e.category_name} · {ORIGIN_LABELS[e.origin_type] || e.origin_type}</div>
                            </td>
                            <td>
                              {badge && <span className={`fin-status-dot tone-${badge.tone}`}>{badge.label}</span>}
                            </td>
                            <td className={`r mono ${e.flowAmountBrl >= 0 ? 'fin-val-in' : ''}`}>
                              {e.flowAmountBrl >= 0 ? '+' : '−'} {fmtMoney(Math.abs(e.flowAmountBrl))}
                            </td>
                            <td className="r mono"><strong>{fmtMoney(e.runningBalanceBrl)}</strong></td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="fin-side-stack">
              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>财务账号</h3>
                    <p>已确认净余额</p>
                  </div>
                </div>
                <div className="trk-flat-list">
                  {accountsList.map((a: any) => (
                    <div key={a.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{a.name}</strong>
                        <span>{a.kind} · {a.currency}</span>
                      </div>
                      <strong className="mono">{fmtMoney(a.balanceBrl)}</strong>
                    </div>
                  ))}
                </div>
              </section>

              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>管理损益表（{days} 天）</h3>
                    <p>内部权责口径 · 非税务</p>
                  </div>
                </div>
                <ul className="trk-cov-list">
                  <li><span>营业收入</span><strong className="mono">{fmtMoney(dre.grossRevenueBrl ?? 0)}</strong></li>
                  <li><span>(−) 扣减与退款</span><strong className="mono">− {fmtMoney(dre.deductionsBrl ?? 0)}</strong></li>
                  <li><span>(=) 净收入</span><strong className="mono">{fmtMoney(dre.netRevenueBrl ?? 0)}</strong></li>
                  <li><span>(−) 直接成本 + AI</span><strong className="mono">− {fmtMoney(dre.directCostsBrl ?? 0)}</strong></li>
                  <li><span>(=) 毛利</span><strong className="mono">{fmtMoney(dre.grossMarginBrl ?? 0)}</strong></li>
                  <li><span>(−) 运营支出</span><strong className="mono">− {fmtMoney(dre.operatingExpensesBrl ?? 0)}</strong></li>
                  <li><span>(=) 管理结果</span><strong className="mono">{fmtMoney(dre.netResultBrl ?? 0)}</strong></li>
                </ul>
              </section>
            </div>
          </div>
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 3: RECEITAS & DESPESAS — CENTRAL OPERACIONAL + PIX + ESTOQUE */}
      {/* ================================================================ */}
      {sub === 'lancamentos' && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              <button type="button" className={`cli-chip ${lancSection === 'ledger' ? 'on' : ''}`} onClick={() => setLancSection('ledger')}>
                账目（{(ov?.entries || []).length}）
              </button>
              <button type="button" className={`cli-chip ${lancSection === 'pix' ? 'on' : ''}`} onClick={() => setLancSection('pix')}>
                Pix 实收 EMVCo（{(ov?.pixCharges || []).length}）
              </button>
              <button type="button" className={`cli-chip ${lancSection === 'stock' ? 'on' : ''}`} onClick={() => setLancSection('stock')}>
                供应商与补货（{lowStock.length}）
              </button>
            </div>

            <div className="trk-inline-actions">
              {lancSection === 'pix' && (
                <>
                  <button type="button" className="btn" onClick={() => setDrawer('pix_config')}><QrCode size={14} /> Pix 收款码</button>
                  <button type="button" className="btn btn-acao" onClick={() => setDrawer('pix_charge')}><Plus size={14} /> 新建 Pix 收款</button>
                </>
              )}
              {lancSection === 'stock' && (
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('supplier')}><Plus size={14} /> 新建供应商</button>
              )}
            </div>
          </div>

          {lancSection === 'ledger' && (
            <>
              {/* Resumo financeiro dinâmico dos registros filtrados */}
              <div className="fin-strip-4">
                <div className="fin-strip-cell">
                  <span>显示记录</span>
                  <strong className="mono">{filteredEntries.length}</strong>
                </div>
                <div className="fin-strip-cell">
                  <span>筛选后结余</span>
                  <strong className="mono">{fmtMoney(filteredTotals.total)}</strong>
                </div>
                <div className="fin-strip-cell">
                  <span>已结清</span>
                  <strong className="mono">{fmtMoney(filteredTotals.paid)}</strong>
                </div>
                <div className="fin-strip-cell">
                  <span>未结 {filteredTotals.overdue > 0 ? `（已逾期 ${fmtMoney(filteredTotals.overdue)}）` : ''}</span>
                  <strong className="mono">{fmtMoney(filteredTotals.open)}</strong>
                </div>
              </div>

              {/* Barra de busca, filtros e ordenação */}
              <div className="cli-filters">
                <div className="cli-chips">
                  {(
                    [
                      ['all', '全部'],
                      ['ar', '待收款'],
                      ['ap', '待付款'],
                      ['paid', '已结清'],
                      ['overdue', '已逾期'],
                    ] as [typeof entryFilter, string][]
                  ).map(([k, lbl]) => (
                    <button key={k} type="button" className={`cli-chip ${entryFilter === k ? 'on' : ''}`} onClick={() => setEntryFilter(k)}>
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="cli-filters-right">
                  <label className="cli-search">
                    <Search size={14} />
                    <input value={entrySearch} onChange={(e) => setEntrySearch(e.target.value)} placeholder="搜索描述或类别…" />
                  </label>
                  <select className="trk-assign-select" aria-label="来源" value={entryOriginFilter} onChange={(e) => setEntryOriginFilter(e.target.value)}>
                    <option value="all">全部来源</option>
                    {Object.entries(ORIGIN_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                  <select className="trk-assign-select" aria-label="账号" value={entryAccountFilter} onChange={(e) => setEntryAccountFilter(e.target.value)}>
                    <option value="all">全部账号</option>
                    {accountsList.map((a: any) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  <select className="trk-assign-select" aria-label="排序" value={entrySort} onChange={(e) => setEntrySort(e.target.value as any)}>
                    <option value="due_desc">到期日 ↓</option>
                    <option value="due_asc">到期日 ↑</option>
                    <option value="amount_desc">金额从高到低</option>
                    <option value="amount_asc">金额从低到高</option>
                  </select>
                </div>
              </div>

              {/* Barra contextual de seleção múltipla */}
              {selectedEntryIds.length > 0 && (
                <div className="fin-batch-bar">
                  <span><b>{selectedEntryIds.length}</b> 项已选</span>
                  <div className="trk-inline-actions">
                    <button type="button" className="btn btn-acao" onClick={batchPaySelected}>
                      <Check size={14} /> 结算所选
                    </button>
                    <button type="button" className="btn btn-quieto" onClick={() => setSelectedEntryIds([])}>
                      清除选择
                    </button>
                  </div>
                </div>
              )}

              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          aria-label="全选"
                          checked={filteredEntries.length > 0 && selectedEntryIds.length === filteredEntries.length}
                          onChange={(e) => setSelectedEntryIds(e.target.checked ? filteredEntries.map((x: any) => x.id) : [])}
                        />
                      </th>
                      <th>账目</th>
                      <th>来源</th>
                      <th>到期日</th>
                      <th>状态</th>
                      <th className="r">金额</th>
                      <th className="r">未结</th>
                      <th className="r">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.length === 0 ? (
                      <tr><td colSpan={8} className="cli-d-muted">没有符合当前筛选条件的账目。</td></tr>
                    ) : (
                      filteredEntries.map((e: any) => {
                        const badge = dueBadge(e.due_date, e.status);
                        const isInc = e.entry_type === 'income';
                        const isSelected = selectedEntryIds.includes(e.id);
                        return (
                          <tr
                            key={e.id}
                            className={`trk-tbl-row ${isSelected ? 'is-checked' : ''}`}
                            onClick={() => {
                              setTargetEntry(e);
                              setDrawer('entry_detail');
                            }}
                          >
                            <td onClick={(ev) => ev.stopPropagation()}>
                              <input
                                type="checkbox"
                                aria-label={`选择 ${e.title}`}
                                checked={isSelected}
                                onChange={(ev) =>
                                  setSelectedEntryIds((prev) =>
                                    ev.target.checked ? [...prev, e.id] : prev.filter((id) => id !== e.id)
                                  )
                                }
                              />
                            </td>
                            <td>
                              <strong>{e.title}</strong>
                              <div className="trk-tbl-sub">
                                {e.category_name}
                                {e.installment_total > 1 ? ` · 第 ${e.installment_no}/${e.installment_total} 期` : ''}
                              </div>
                            </td>
                            <td className="trk-tbl-sub">{ORIGIN_LABELS[e.origin_type] || e.origin_type}</td>
                            <td className="mono">{fmtDate(e.due_date)}</td>
                            <td>
                              {badge && <span className={`fin-status-dot tone-${badge.tone}`}>{badge.label}</span>}
                            </td>
                            <td className={`r mono ${isInc ? 'fin-val-in' : ''}`}>
                              <strong>{isInc ? '+' : '−'} {fmtMoney(e.amountBrl)}</strong>
                            </td>
                            <td className="r mono">{e.openBrl > 0 ? fmtMoney(e.openBrl) : '—'}</td>
                            <td className="r" onClick={(ev) => ev.stopPropagation()}>
                              {['pending', 'partial', 'overdue', 'planned'].includes(e.status) && ['income', 'expense'].includes(e.entry_type) ? (
                                <button
                                  type="button"
                                  className="btn"
                                  onClick={() => {
                                    setTargetEntry(e);
                                    setPayAmount(String(e.openBrl || e.amountBrl || ''));
                                    setPayNote('');
                                    setDrawer('pay_entry');
                                  }}
                                >
                                  {isInc ? '收款' : '付款'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-quieto"
                                  onClick={() => {
                                    setTargetEntry(e);
                                    setDrawer('entry_detail');
                                  }}
                                >
                                  详情
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {lancSection === 'pix' && (
            <div className="trk-flat-list">
              <div className="trk-flat-item">
                <div className="trk-flat-main">
                  <strong>Pix 收款码 EMVCo BACEN</strong>
                  <span>{pixCfg.key ? `${pixCfg.key} · ${pixCfg.merchantName} (${pixCfg.city})` : '未配置收款码。'}</span>
                </div>
                <span className={`fin-status-dot tone-${pixCfg.key ? 'ok' : 'alerta'}`}>{pixCfg.key ? '启用' : '待处理'}</span>
              </div>
              {lastGeneratedPix?.brCode && (
                <div className="trk-code">
                  <code className="mono">{lastGeneratedPix.brCode}</code>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      void copyToClipboard(lastGeneratedPix.brCode);
                      toast('Pix 复制粘贴码已复制。');
                    }}
                  >
                    复制
                  </button>
                </div>
              )}
              {(ov?.pixCharges || []).length === 0 ? (
                <p className="cli-d-muted">尚未生成 Pix 收款。静态二维码不会自动标记付款——请在对账确认后再确认收款。</p>
              ) : (
                (ov?.pixCharges || []).map((p: any) => (
                  <div key={p.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{p.description || 'Pix 收款'} · {fmtMoney(p.amountBrl)}</strong>
                      <span className="mono">已收：{fmtMoney(p.paidBrl)} · {p.status === 'confirmed' ? '已确认' : '等待确认'} · {fmtDate(p.created_at)}</span>
                    </div>
                    {p.status !== 'confirmed' && p.status !== 'refunded' && (
                      <button
                        type="button"
                        className="btn btn-acao"
                        onClick={async () => {
                          const r = await fetch(`/api/finance/v3/pix-charges/${p.id}/confirm`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ source: 'manual' }),
                          });
                          if (r.ok) {
                            toast('Pix 收款已确认并记录审计。');
                            await loadAll(true);
                          }
                        }}
                      >
                        确认收款
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {lancSection === 'stock' && (
            <div className="cli360-split-2">
              <div>
                <h4 className="fin-subhead">低库存提醒（{lowStock.length}）</h4>
                {lowStock.length === 0 ? (
                  <p className="cli-d-muted">没有低于最低库存的商品。</p>
                ) : (
                  <div className="trk-flat-list">
                    {lowStock.map((p: any) => (
                      <div key={p.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{p.name}</strong>
                          <span className="mono">剩余 {p.stock}（最低 {p.min_stock}） · {p.supplier_name || '无供应商'}</span>
                        </div>
                        {p.supplier_id && (
                          <button
                            type="button"
                            className="btn"
                            onClick={async () => {
                              const r = await fetch(`/api/suppliers/${p.supplier_id}/order-restock`, { method: 'POST' });
                              const out = await r.json();
                              if (out.ok) {
                                toast(out.sentViaWhatsApp ? `订单已发送给 ${out.supplier}！` : `已为 ${out.supplier} 整理订单（已复制）。`);
                                if (!out.sentViaWhatsApp && out.message) void copyToClipboard(out.message);
                              }
                            }}
                          >
                            <Truck size={14} /> 补货
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="fin-subhead">已登记供应商（{suppliers.length}）</h4>
                {suppliers.length === 0 ? (
                  <p className="cli-d-muted">暂无已登记供应商。</p>
                ) : (
                  <div className="trk-flat-list">
                    {suppliers.map((sup: any) => (
                      <div key={sup.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{sup.name}</strong>
                          <span className="mono">{sup.category} · {sup.phone}</span>
                        </div>
                        <button
                          type="button"
                          className="trk-icon-btn danger"
                          aria-label={`删除 ${sup.name}`}
                          onClick={async () => {
                            await fetch(`/api/suppliers/${sup.id}`, { method: 'DELETE' });
                            await reloadBootstrap();
                            toast('供应商已删除。');
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* ABA 4: GESTÃO DE CONTRATOS                                       */}
      {/* ================================================================ */}
      {sub === 'contratos' && (
        <>
          <div className="fin-strip-5">
            <div className="fin-strip-cell">
              <span>合同金额</span>
              <strong className="mono">{fmtMoney(contractStats.totalContracted)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>月度经常性收入</span>
              <strong className="mono">{fmtMoney(contractStats.recurringMonthly)}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>生效合同</span>
              <strong className="mono">{contractStats.activeCount}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>续约（≤ 30 天）</span>
              <strong className="mono">{contractStats.expiringCount}</strong>
            </div>
            <div className="fin-strip-cell">
              <span>未结金额</span>
              <strong className="mono">{fmtMoney(contractStats.openTotal)}</strong>
            </div>
          </div>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>合同池</h3>
                <p>有效期、分期、续约和财务义务，不重复计算已关联的订单。</p>
              </div>
              <div className="trk-inline-actions">
                {(ov?.contracts || []).length > 0 && (
                  <button type="button" className="btn btn-quieto" onClick={() => openConsult('哪些合同将在未来 30 天到期？已承诺的经常性收入是多少？')}>
                    <Bot size={13} /> 分析续约
                  </button>
                )}
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('contract')}>
                  <Plus size={14} /> 新建合同
                </button>
              </div>
            </div>

            {!(ov?.contracts || []).length ? (
              <div className="fin-empty-rich">
                <span className="fin-empty-ico"><FileText size={20} /></span>
                <h4>合同中心已就绪</h4>
                <p>登记客户或供应商合同，以跟踪有效期、在收支中自动生成分期，并在到期前收到提醒。</p>
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('contract')}>
                  <Plus size={14} /> 登记第一份合同
                </button>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>合同</th>
                      <th>有效期</th>
                      <th className="r">经常性</th>
                      <th className="r">合计</th>
                      <th className="r">未结</th>
                      <th>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(ov?.contracts || []).map((c: any) => (
                      <tr
                        key={c.id}
                        className="trk-tbl-row"
                        onClick={() => {
                          setTargetContract(c);
                          setDrawer('contract_detail');
                        }}
                      >
                        <td>
                          <strong>{c.title}</strong>
                          <div className="trk-tbl-sub">
                            {c.kind === 'supplier' ? '供应商' : '客户'}：{c.counterpartyName} · {c.installments}x ({c.periodicity})
                          </div>
                        </td>
                        <td className="mono">{fmtDate(c.start_date)} → {fmtDate(c.end_date)}</td>
                        <td className="r mono">{fmtMoney(c.recurringBrl)}</td>
                        <td className="r mono"><strong>{fmtMoney(c.totalBrl)}</strong></td>
                        <td className="r mono">{fmtMoney(c.openBrl)}</td>
                        <td>
                          <span className={`fin-status-dot tone-${c.expired || c.expiringSoon ? 'alerta' : c.status === 'active' ? 'ok' : 'muted'}`}>
                            {c.expired ? '已过期' : c.expiringSoon ? '≤30 天需续约' : c.status === 'active' ? '生效中' : c.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 5: CONSUMO DE IA — 3 NÍVEIS + ESTADO VAZIO EXECUTIVO         */}
      {/* ================================================================ */}
      {sub === 'ia' && (
        <>
          <div className="fin-ai-topbar">
            <div>
              <h3>AI 可观测性与成本</h3>
              <p>集中监控智能体、Consulta、文档和自动化——不存储私密提示词。</p>
            </div>
            <div className="trk-inline-actions">
              <button type="button" className="btn" onClick={() => setDrawer('budget')}>
                <ShieldAlert size={14} /> 预算（{(ov?.budgets || []).length}）
              </button>
              <button type="button" className="btn" onClick={() => setDrawer('prices')}>
                <SlidersHorizontal size={14} /> 价格表（{aiPrices.length}）
              </button>
            </div>
          </div>

          {/* ESTADO SEM CONSUMO — Executivo, limpo e útil (sem tabela técnica gigante!) */}
          {(ai.summary.totalCalls || 0) === 0 ? (
            <div className="fin-main-grid">
              <section className="trk-panel fin-ai-empty-hero">
                <span className="fin-empty-ico"><Cpu size={22} /></span>
                <h3>AI 遥测已启用，等待首次执行</h3>
                <p>
                  WhatsApp 智能体、Consulta、提案和 A4 文档生成发出的所有 LLM 调用都会在此自动计量——包括输入、输出、缓存令牌、重试和估算成本。
                </p>

                <div className="fin-ai-checklist">
                  <div className="fin-ai-check-item">
                    <strong>已配置提供商</strong>
                    <span>
                      {hasAiKey
                        ? `${PROVIDER_NAMES[aiCfg.provider] || aiCfg.provider} · 模型 ${aiCfg.model || '默认'}`
                        : '当前未连接 BYOK 密钥（本地模式已启用）'}
                    </span>
                  </div>
                  <div className="fin-ai-check-item">
                    <strong>自动追踪的内容</strong>
                    <span>接待智能体 · Consulta 与 Reasoner · 提案与 A4 合同 · 运营分类</span>
                  </div>
                  <div className="fin-ai-check-item">
                    <strong>计费与隐私</strong>
                    <span>已就绪 {aiPrices.length} 个版本化费率（OpenAI、Anthropic、Gemini、Grok、Ollama）· 密钥和私密消息绝不会记录到财务日志中。</span>
                  </div>
                </div>

                <div className="trk-inline-actions">
                  {openConnections && (
                    <button type="button" className="btn btn-acao" onClick={openConnections}>
                      <Settings2 size={14} /> {hasAiKey ? '在 连接 中检查提供商' : '在 连接 中连接 AI 提供商'}
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => setDrawer('budget')}>
                    <Plus size={14} /> 设置每月 AI 预算
                  </button>
                </div>
              </section>

              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>预算与限额</h3>
                    <p>在 50%、80%、100% 时提醒，并可选阻止调用</p>
                  </div>
                </div>
                {(ov?.budgets || []).length === 0 ? (
                  <p className="cli-d-muted">尚未设置预算。你可以创建全局 AI 上限、按智能体或针对 Consulta 的上限。</p>
                ) : (
                  <div className="trk-flat-list">
                    {(ov?.budgets || []).map((b: any) => (
                      <div key={b.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{b.scope_label}</strong>
                          <span className="mono">{fmtMoney(b.spentBrl)} / {fmtMoney(b.limitBrl)} · {b.enforceBlock ? '已启用阻止' : '仅提醒'}</span>
                        </div>
                        <button
                          type="button"
                          className="trk-icon-btn danger"
                          aria-label={`删除预算 ${b.scope_label}`}
                          onClick={async () => {
                            await fetch(`/api/finance/v3/ai/budgets/${b.id}`, { method: 'DELETE' });
                            await loadAll(true);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : (
            /* ESTADO COM CONSUMO — 3 NÍVEIS CLAROS */
            <>
              {/* Nível 1: Visão Executiva */}
              <div className="bento-grid-4">
                <article className="bento-card trk-kpi trk-kpi-ink">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">AI 总成本（{days} 天）</div>
                      <div className="bento-sub">今天：{fmtMoney(ai.summary.dailyCostBrl || 0, 4)}</div>
                    </div>
                    {cmp.deltasPct?.aiCost != null && (
                      <span className="fin-delta-dark mono">{cmp.deltasPct.aiCost >= 0 ? '+' : ''}{cmp.deltasPct.aiCost}%</span>
                    )}
                  </div>
                  <div className="bento-big mono">{ai.summary.totalCostBrl != null ? fmtMoney(ai.summary.totalCostBrl, 4) : '不可用'}</div>
                  <div className="trk-roas">
                    <span>平均每次调用成本</span>
                    <strong className="mono">{ai.summary.avgCostPerCallBrl != null ? fmtMoney(ai.summary.avgCostPerCallBrl, 5) : '—'}</strong>
                  </div>
                </article>

                <article className="bento-card trk-kpi">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">已消耗 Token</div>
                      <div className="bento-sub">缓存读取：{(ai.summary.cacheReadTokens || 0).toLocaleString('zh-CN')}</div>
                    </div>
                    <span className="trk-kpi-ico"><Layers size={15} /></span>
                  </div>
                  <div className="bento-big mono">{(ai.summary.totalTokens || 0).toLocaleString('zh-CN')}</div>
                  <div className="bento-meta-row">
                    <span className="bento-meta-k">输入 / 输出</span>
                    <span className="bento-meta-v mono">{(ai.summary.inputTokens || 0).toLocaleString('zh-CN')} / {(ai.summary.outputTokens || 0).toLocaleString('zh-CN')}</span>
                  </div>
                </article>

                <article className="bento-card trk-kpi">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">执行次数</div>
                      <div className="bento-sub">本地：{ai.summary.localInfraCalls || 0} · 无费率：{ai.summary.unavailableCount || 0}</div>
                    </div>
                    <span className="trk-kpi-ico"><Cpu size={15} /></span>
                  </div>
                  <div className="bento-big mono">{(ai.summary.totalCalls || 0).toLocaleString('zh-CN')}</div>
                  <div className="bento-meta-row">
                    <span className="bento-meta-k">错误 / 重试</span>
                    <span className="bento-meta-v mono">{ai.summary.errorCalls || 0} / {ai.summary.totalRetries || 0}</span>
                  </div>
                </article>

                <article className="bento-card trk-kpi">
                  <div className="bento-head">
                    <div>
                      <div className="bento-title">预算与估算</div>
                      <div className="bento-sub">{(ov?.budgets || []).length} 个生效限额</div>
                    </div>
                    <span className="trk-kpi-ico"><ShieldAlert size={15} /></span>
                  </div>
                  <div className="bento-big mono">
                    {(ov?.budgets || [])[0] ? `${(ov.budgets[0].pct ?? 0)}%` : fmtMoney(ai.summary.estimatedCostBrl || 0, 4)}
                  </div>
                  <div className="bento-meta-row">
                    <span className="bento-meta-k">提供商已确认</span>
                    <span className="bento-meta-v mono">{fmtMoney(ai.summary.confirmedCostBrl || 0, 4)}</span>
                  </div>
                </article>
              </div>

              {/* Nível 2: Investigação do Consumo */}
              <div className="fin-main-grid">
                <section className="trk-panel">
                  <div className="trk-panel-head trk-jr-toolbar">
                    <div className="cli-chips">
                      {(
                        [
                          ['agents', '智能体'],
                          ['models', '模型'],
                          ['providers', '提供商'],
                          ['modules', '模块'],
                          ['consult', 'Consulta'],
                          ['projects', '项目'],
                          ['clients', '客户'],
                        ] as [typeof aiInvestigateTab, string][]
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          className={`cli-chip ${aiInvestigateTab === k ? 'on' : ''}`}
                          onClick={() => {
                            setAiInvestigateTab(k);
                            setAiDrillKey(null);
                          }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <button type="button" className="btn btn-quieto" onClick={() => openConsult('为什么我的 AI 支出处于这个水平？请指出按智能体、模型和上下文排序的主要消耗来源。')}>
                      <Bot size={13} /> 解释消耗
                    </button>
                  </div>

                  {aiRankItems.length === 0 ? (
                    <p className="cli-d-muted">最近 {days} 天此维度没有登记消耗。</p>
                  ) : (
                    <HorizontalRankBars items={aiRankItems} onSelect={(k) => setAiDrillKey(aiDrillKey === k ? null : k)} />
                  )}
                </section>

                <section className="trk-panel">
                  <div className="trk-panel-head">
                    <div>
                      <h3>上下文与浪费</h3>
                      <p>本地估算拆解（非提供商官方数据）。</p>
                    </div>
                  </div>
                  {(ai.contextBreakdown?.parts || []).length > 0 && (
                    <HorizontalRankBars
                      items={(ai.contextBreakdown.parts || []).slice(0, 6).map((p: any) => ({
                        key: p.part,
                        label: p.part,
                        value: p.tokens,
                        display: `${p.sharePct}% · ${p.tokens.toLocaleString('zh-CN')} tok`,
                        tone: 'ink',
                      }))}
                    />
                  )}
                  {(ai.wasteFindings || []).length > 0 && (
                    <div className="trk-flat-list">
                      {(ai.wasteFindings || []).map((w: any) => (
                        <div key={w.id} className="trk-flat-leak">
                          <strong><AlertTriangle size={14} /> {w.title}</strong>
                          <p>{w.evidence}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Nível 3: Detalhamento até a chamada individual */}
              <section className="trk-panel">
                <div className="trk-panel-head">
                  <div>
                    <h3>
                      单次调用（{aiCallsFiltered.length}）
                      {aiDrillKey ? ` · 筛选：${aiDrillKey}` : ''}
                    </h3>
                    <p>点击任意执行记录查看令牌、延迟、重试和上下文的详细分析。</p>
                  </div>
                  {aiDrillKey && (
                    <button type="button" className="btn btn-quieto" onClick={() => setAiDrillKey(null)}>
                      清除筛选
                    </button>
                  )}
                </div>
                <div className="trk-table-wrap">
                  <table className="trk-tbl">
                    <thead>
                      <tr><th>日期</th><th>模块</th><th>模型</th><th>智能体 / 联系人</th><th className="r">Token</th><th className="r">成本</th><th>状态</th></tr>
                    </thead>
                    <tbody>
                      {aiCallsFiltered.slice(0, 25).map((c: any) => (
                        <tr
                          key={c.id}
                          className="trk-tbl-row"
                          onClick={() => {
                            setSelectedAiCall(c);
                            setDrawer('ai_call_detail');
                          }}
                        >
                          <td className="mono">{fmtDate(c.createdAt)}</td>
                          <td><strong>{c.module}</strong> · {c.feature}</td>
                          <td className="mono">{c.provider}/{c.usedModel}</td>
                          <td>{c.agentName || c.contactName || '—'}</td>
                          <td className="r mono">{(c.inputTokens + c.outputTokens).toLocaleString('zh-CN')}</td>
                          <td className="r mono">{c.costBrl != null ? fmtMoney(c.costBrl, 4) : c.billingMode === 'local_infra' ? '本地基础设施' : '不可用'}</td>
                          <td><span className={`fin-status-dot tone-${c.status === 'ok' ? 'ok' : 'alerta'}`}>{c.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* ================================================================ */}
      {/* ABA 6: RENTABILIDADE — CLIENTES, AGENTES, CAMPANHAS & PROJETOS   */}
      {/* ================================================================ */}
      {sub === 'rentabilidade' && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div className="cli-chips">
              {(
                [
                  ['clients', `客户（${(prof?.clients || []).length}）`],
                  ['agents', `智能体（${(prof?.agents || []).length}）`],
                  ['campaigns', `活动（${(prof?.campaigns || []).length}）`],
                  ['projects', `项目（${projectsList.length}）`],
                ] as [typeof profTab, string][]
              ).map(([k, lbl]) => (
                <button key={k} type="button" className={`cli-chip ${profTab === k ? 'on' : ''}`} onClick={() => setProfTab(k)}>
                  {lbl}
                </button>
              ))}
            </div>
            <div className="trk-inline-actions">
              {profTab === 'projects' && (
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('project')}>
                  <Plus size={14} /> 新建项目
                </button>
              )}
              <button
                type="button"
                className="btn btn-quieto"
                onClick={() => {
                  const ptLabel = { clients: '客户', agents: '智能体', campaigns: '活动', projects: '项目' }[profTab];
                  openConsult(`分析最近 ${days} 天按${ptLabel}的盈利能力，并标出低利润率或不合理成本。`);
                }}
              >
                <Bot size={13} /> 分析 {({ clients: '客户', agents: '智能体', campaigns: '活动', projects: '项目' } as Record<string, string>)[profTab]}
              </button>
            </div>
          </div>

          {profTab === 'clients' && (
            !(prof?.clients || []).length ? (
              <p className="cli-d-muted">期间内没有产生收入或 AI 消耗的客户。</p>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr><th>客户</th><th>来源</th><th className="r">收入</th><th className="r">已收</th><th className="r">成本 + AI</th><th className="r">贡献</th><th className="r">利润率</th></tr>
                  </thead>
                  <tbody>
                    {paginaRentab.itens.map((c: any) => (
                      <tr key={c.contactId} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'client', item: c }); setDrawer('prof_detail'); }}>
                        <td><strong>{c.name}</strong></td>
                        <td className="trk-tbl-sub">
                          {c.originSource ? `${String(c.originSource).charAt(0).toUpperCase()}${String(c.originSource).slice(1)}` : '无来源'}
                        </td>
                        <td className="r mono">{fmtMoney(c.revenueBrl)}</td>
                        <td className="r mono">{fmtMoney(c.receivedBrl)}</td>
                        <td className="r mono">{fmtMoney(c.totalCostBrl)}</td>
                        <td className="r mono"><strong>{fmtMoney(c.netContributionBrl)}</strong></td>
                        <td className="r mono">{c.marginPct != null ? `${c.marginPct}%` : '不可用'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <MaisItens resta={paginaRentab.resta} total={paginaRentab.total} passo={paginaRentab.passo} onMais={paginaRentab.mais} />
              </div>
            )
          )}

          {profTab === 'agents' && (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr><th>智能体</th><th className="r">接待</th><th className="r">已筛选</th><th className="r">AI 调用</th><th className="r">AI 成本</th><th className="r">关联收入</th></tr>
                </thead>
                <tbody>
                  {(prof?.agents || []).map((a: any) => (
                    <tr key={a.agentId} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'agent', item: a }); setDrawer('prof_detail'); }}>
                      <td><strong>{a.agentName}</strong><div className="trk-tbl-sub">{a.role || '智能体'}</div></td>
                      <td className="r mono">{a.attendances}</td>
                      <td className="r mono">{a.qualifiedLeads}</td>
                      <td className="r mono">{a.calls}</td>
                      <td className="r mono">{fmtMoney(a.costBrl, 4)}</td>
                      <td className="r mono"><strong>{fmtMoney(a.associatedRevenueBrl)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {profTab === 'campaigns' && (
            !(prof?.campaigns || []).length ? (
              <div className="fin-empty-rich">
                <h4>追踪中尚未登记活动</h4>
                <p>一旦在追踪中创建活动或导入 CSV/XLSX/PDF 报告，此处就会显示 媒体 + AI × 收入 的交叉分析，区分 ROAS 与实际利润率。</p>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr><th>活动</th><th className="r">媒体</th><th className="r">AI</th><th className="r">归因收入</th><th className="r">ROAS</th><th className="r">贡献利润率</th></tr>
                  </thead>
                  <tbody>
                    {(prof?.campaigns || []).map((c: any) => (
                      <tr key={c.campaignId} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'campaign', item: c }); setDrawer('prof_detail'); }}>
                        <td><strong>{c.name}</strong><div className="trk-tbl-sub">{c.provider} · {c.leads} 个线索 · {c.sales} 笔销售</div></td>
                        <td className="r mono">{fmtMoney(c.mediaSpendBrl)}</td>
                        <td className="r mono">{fmtMoney(c.aiCostBrl, 4)}</td>
                        <td className="r mono">{fmtMoney(c.attributedRevenueBrl)}</td>
                        <td className="r mono">{c.roas != null ? `${c.roas}x` : '—'}</td>
                        <td className="r mono"><strong>{fmtMoney(c.contributionMarginBrl)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {profTab === 'projects' && (
            !projectsList.length ? (
              <div className="fin-empty-rich">
                <h4>暂无项目或成本中心</h4>
                <p>归集收入、直接支出、AI 消耗和明确分摊，以跟踪每个项目的单独利润率。</p>
                <button type="button" className="btn btn-acao" onClick={() => setDrawer('project')}>
                  <Plus size={14} /> 新建项目
                </button>
              </div>
            ) : (
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr><th>项目</th><th className="r">收入</th><th className="r">直接支出</th><th className="r">AI</th><th className="r">分摊</th><th className="r">结果</th><th className="r">利润率</th></tr>
                  </thead>
                  <tbody>
                    {projectsList.map((p: any) => (
                      <tr key={p.id} className="trk-tbl-row" onClick={() => { setSelectedProfEntity({ kind: 'project', item: p }); setDrawer('prof_detail'); }}>
                        <td><strong>{p.name}</strong><div className="trk-tbl-sub">{p.contactName || p.allocation_rule}</div></td>
                        <td className="r mono">{fmtMoney(p.revenueBrl)}</td>
                        <td className="r mono">{fmtMoney(p.directExpensesBrl)}</td>
                        <td className="r mono">{fmtMoney(p.aiCostBrl, 4)}</td>
                        <td className="r mono">{fmtMoney(p.sharedAllocatedBrl)}</td>
                        <td className="r mono"><strong>{fmtMoney(p.profitBrl)}</strong></td>
                        <td className="r mono">{p.marginPct != null ? `${p.marginPct}%` : '不可用'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      )}

      {/* ================================================================ */}
      {/* ABA 7: FECHAMENTO — PRÉVIA EXECUTIVA DE RELATÓRIO + AUDITORIA    */}
      {/* ================================================================ */}
      {sub === 'fechamento' && (
        <div className="fin-main-grid">
          <section className="trk-panel fin-report-sheet">
            <div className="fin-report-head">
              <div>
                <span className="proposal-kicker">结账复核 · 最近 {days} 天</span>
                <h3>管理财务报告</h3>
                <p>出具日期 {fmtDate(ov?.asOf)} · {bootstrapData?.workspaceProfile?.businessName || 'ZapFlow OS'}</p>
              </div>
              <button type="button" className="btn btn-acao" onClick={openExecutiveReport}>
                <Printer size={14} /> 导出 A4 PDF
              </button>
            </div>

            <div className="fin-strip-4">
              <div className="fin-strip-cell">
                <span>已收（现金）</span>
                <strong className="mono">{fmtMoney(s.receivedBrl ?? 0)}</strong>
              </div>
              <div className="fin-strip-cell">
                <span>已付（现金）</span>
                <strong className="mono">{fmtMoney(s.paidExpensesBrl ?? 0)}</strong>
              </div>
              <div className="fin-strip-cell">
                <span>管理结果</span>
                <strong className="mono">{fmtMoney(s.operatingResultBrl ?? 0)}</strong>
              </div>
              <div className="fin-strip-cell">
                <span>待办（待收款）</span>
                <strong className="mono">{fmtMoney(s.arOpenBrl ?? 0)}</strong>
              </div>
            </div>

            <div className="cli360-split-2">
              <div>
                <h4 className="fin-subhead">管理报表</h4>
                <ul className="trk-cov-list">
                  <li><span>营业收入</span><strong className="mono">{fmtMoney(dre.grossRevenueBrl ?? 0)}</strong></li>
                  <li><span>扣减 / 退款</span><strong className="mono">− {fmtMoney(dre.deductionsBrl ?? 0)}</strong></li>
                  <li><span>直接成本 + AI</span><strong className="mono">− {fmtMoney(dre.directCostsBrl ?? 0)}</strong></li>
                  <li><span>运营支出</span><strong className="mono">− {fmtMoney(dre.operatingExpensesBrl ?? 0)}</strong></li>
                  <li><span>管理净结果</span><strong className="mono">{fmtMoney(dre.netResultBrl ?? 0)}</strong></li>
                </ul>
              </div>
              <div>
                <h4 className="fin-subhead">结账前需复核的事项</h4>
                <ul className="trk-cov-list">
                  <li><span>未结应收款项</span><strong className="mono">{s.arOpenCount || 0} ({fmtMoney(s.arOpenBrl ?? 0)})</strong></li>
                  <li><span>未结应付款项</span><strong className="mono">{s.apOpenCount || 0} ({fmtMoney(s.apOpenBrl ?? 0)})</strong></li>
                  <li><span>即将到期合同（≤ 30 天）</span><strong className="mono">{expiringContracts.length}</strong></li>
                  <li><span>已核算 AI 成本</span><strong className="mono">{s.aiCostBrl != null ? fmtMoney(s.aiCostBrl, 4) : '无消耗'}</strong></li>
                  <li><span>低库存商品</span><strong className="mono">{lowStock.length}</strong></li>
                </ul>
              </div>
            </div>

            <form
              className="cli360-task-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!closePhone.trim()) return;
                const r = await fetch('/api/daily-close/send', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ phone: closePhone }),
                });
                const out = await r.json();
                toast(out.ok ? (out.sentViaWhatsApp ? '结账报告已通过 WhatsApp 发送！' : '摘要已生成（WhatsApp 未连接）。') : out.error || '发送失败。');
              }}
            >
              <input className="input mono" value={closePhone} onChange={(e) => setClosePhone(e.target.value)} placeholder="通过 WhatsApp 发送摘要（例如：13800000000）" />
              <button type="submit" className="btn"><Send size={14} /> 发送摘要</button>
            </form>
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>财务审计</h3>
                <p>已记录变更（{auditLogs.length}）</p>
              </div>
            </div>
            <div className="trk-flat-list">
              {auditLogs.length === 0 ? (
                <p className="cli-d-muted">暂无被审计的变更。</p>
              ) : (
                auditLogs.slice(0, 14).map((l: any) => (
                  <div key={l.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{l.entity_type} · {l.action}</strong>
                      <span className="mono">{l.actor} · {fmtDate(l.created_at)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* ================================================================ */}
      {/* DRAWERS CONTEXTUAIS (FORMULÁRIOS E DETALHES RECOLHIDOS)          */}
      {/* ================================================================ */}
      {drawer && (
        <div className="proposal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setDrawer(null)}>
          <div className="proposal-drawer">
            <div className="proposal-drawer-head">
              <div>
                <p className="proposal-kicker">财务</p>
                <h3>
                  {drawer === 'entry' && '新建账目'}
                  {drawer === 'entry_detail' && (targetEntry?.title || '账目详情')}
                  {drawer === 'transfer' && '账号间转账'}
                  {drawer === 'import' && '导入对账单（CSV、XLSX、OFX）'}
                  {drawer === 'contract' && '新建合同'}
                  {drawer === 'contract_detail' && (targetContract?.title || '合同详情')}
                  {drawer === 'project' && '新建项目 / 成本中心'}
                  {drawer === 'budget' && '预算与限额'}
                  {drawer === 'prices' && 'AI 版本化价格表'}
                  {drawer === 'price_add' && '更新 AI 费率'}
                  {drawer === 'ai_call_detail' && 'AI 调用详情'}
                  {drawer === 'prof_detail' && '盈利能力分析'}
                  {drawer === 'pix_config' && 'Pix 收款码（EMVCo）'}
                  {drawer === 'pix_charge' && '新建 Pix 收款 EMVCo'}
                  {drawer === 'supplier' && '新建供应商'}
                  {drawer === 'pay_entry' && '登记付款'}
                  {drawer === 'refund_entry' && '登记退款'}
                </h3>
              </div>
              <button type="button" aria-label="关闭" onClick={() => setDrawer(null)}>
                <X size={20} />
              </button>
            </div>

            {/* Novo Lançamento — Progressivo (Simples primeiro, Avançado expansível!) */}
            {drawer === 'entry' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/entries', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...entryForm,
                      amount: Number(entryForm.amount),
                      installments: Number(entryForm.installments || 1),
                      recurrence_count: Number(entryForm.recurrence_count || 3),
                      project_id: entryForm.project_id || null,
                    }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '登记账目失败。');
                  toast(`已保存 ${out.entries.length} 条账目。`);
                  setDrawer(null);
                  setEntryForm({ ...entryForm, title: '', amount: '' });
                  await loadAll(true);
                }}
              >
                <div className="sys-form-grid">
                  <label>
                    类型
                    <select value={entryForm.entry_type} onChange={(e) => setEntryForm({ ...entryForm, entry_type: e.target.value })}>
                      <option value="expense">支出（应付）</option>
                      <option value="income">收入（应收）</option>
                    </select>
                  </label>
                  <label>
                    状态
                    <select value={entryForm.status} onChange={(e) => setEntryForm({ ...entryForm, status: e.target.value })}>
                      <option value="pending">未结</option>
                      <option value="paid">已结清</option>
                      <option value="planned">预计</option>
                    </select>
                  </label>
                </div>
                <label>
                  描述
                  <input required value={entryForm.title} onChange={(e) => setEntryForm({ ...entryForm, title: e.target.value })} placeholder="例如：VPS 服务器、OpenAI API、月费" />
                </label>
                <div className="sys-form-grid">
                  <label>
                    金额（¥）
                    <input required type="number" min="0.01" step="0.01" className="mono" value={entryForm.amount} onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })} />
                  </label>
                  <label>
                    到期日
                    <input required type="date" className="mono" value={entryForm.due_date} onChange={(e) => setEntryForm({ ...entryForm, due_date: e.target.value })} />
                  </label>
                </div>

                <button type="button" className="btn btn-quieto" onClick={() => setShowAdvancedEntry((v) => !v)}>
                  {showAdvancedEntry ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  {showAdvancedEntry ? '收起高级选项' : '高级选项（类别、账号、分期、重复）'}
                </button>

                {showAdvancedEntry && (
                  <>
                    <div className="sys-form-grid">
                      <label>
                        类别
                        <select value={entryForm.category_name} onChange={(e) => setEntryForm({ ...entryForm, category_name: e.target.value })}>
                          {(ov?.categories || []).map((c: any) => <option key={c.id} value={c.name}>{c.name}</option>)}
                        </select>
                      </label>
                      <label>
                        账号
                        <select value={entryForm.account_id} onChange={(e) => setEntryForm({ ...entryForm, account_id: e.target.value })}>
                          {accountsList.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="sys-form-grid">
                      <label>
                        分期
                        <input type="number" min="1" max="48" className="mono" value={entryForm.installments} onChange={(e) => setEntryForm({ ...entryForm, installments: e.target.value })} />
                      </label>
                      <label>
                        重复
                        <select value={entryForm.recurrence_rule} onChange={(e) => setEntryForm({ ...entryForm, recurrence_rule: e.target.value })}>
                          <option value="none">一次性 / 分期</option>
                          <option value="monthly">按月</option>
                          <option value="weekly">按周</option>
                          <option value="quarterly">按季度</option>
                          <option value="yearly">按年</option>
                        </select>
                      </label>
                    </div>
                    {projectsList.length > 0 && (
                      <label>
                        项目 / 成本中心
                        <select value={entryForm.project_id} onChange={(e) => setEntryForm({ ...entryForm, project_id: e.target.value })}>
                          <option value="">不关联</option>
                          {projectsList.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </label>
                    )}
                    <label className="trk-check-row">
                      <input type="checkbox" checked={entryForm.is_shared} onChange={(e) => setEntryForm({ ...entryForm, is_shared: e.target.checked })} /> 共享支出（可分摊）
                    </label>
                  </>
                )}

                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">保存账目</button>
                </div>
              </form>
            )}

            {/* Drawer de Detalhes do Lançamento */}
            {drawer === 'entry_detail' && targetEntry && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  <li><span>类型</span><strong>{targetEntry.entry_type === 'income' ? '收入' : targetEntry.entry_type === 'expense' ? '支出' : '转账'}</strong></li>
                  <li><span>来源</span><strong>{ORIGIN_LABELS[targetEntry.origin_type] || targetEntry.origin_type}</strong></li>
                  <li><span>类别</span><strong>{targetEntry.category_name}</strong></li>
                  <li><span>权责日期 / 到期日</span><strong className="mono">{fmtDate(targetEntry.competence_date)} · {fmtDate(targetEntry.due_date)}</strong></li>
                  <li><span>总金额</span><strong className="mono">{fmtMoney(targetEntry.amountBrl)}</strong></li>
                  <li><span>已结清</span><strong className="mono">{fmtMoney(targetEntry.paidBrl)}</strong></li>
                  <li><span>未结</span><strong className="mono">{fmtMoney(targetEntry.openBrl)}</strong></li>
                  {targetEntry.refundedBrl > 0 && <li><span>已退款</span><strong className="mono">{fmtMoney(targetEntry.refundedBrl)}</strong></li>}
                </ul>
                <div className="proposal-drawer-actions">
                  {['pending', 'partial', 'overdue', 'planned'].includes(targetEntry.status) && ['income', 'expense'].includes(targetEntry.entry_type) && (
                    <button
                      type="button"
                      className="btn btn-acao"
                      onClick={() => {
                        setPayAmount(String(targetEntry.openBrl || targetEntry.amountBrl || ''));
                        setPayNote('');
                        setDrawer('pay_entry');
                      }}
                    >
                      {targetEntry.entry_type === 'income' ? '登记收款' : '登记付款'}
                    </button>
                  )}
                  {Number(targetEntry.paid_cents) > Number(targetEntry.refunded_cents) && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setPayAmount(String(((targetEntry.paid_cents - targetEntry.refunded_cents) / 100).toFixed(2)));
                        setPayNote('');
                        setDrawer('refund_entry');
                      }}
                    >
                      退款
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-quieto"
                    onClick={async () => {
                      await fetch(`/api/finance/v3/entries/${targetEntry.id}`, { method: 'DELETE' });
                      toast('账目已取消。');
                      setDrawer(null);
                      await loadAll(true);
                    }}
                  >
                    取消款项
                  </button>
                </div>
              </div>
            )}

            {/* Drawer de Importação CSV/XLSX/OFX */}
            {drawer === 'import' && (
              <div className="proposal-fields">
                <label className="trk-upload-box">
                  <span className="trk-upload-ico"><Upload size={18} /></span>
                  <strong>{impFile ? impFile.filename : '选择对账单（.csv、.xlsx 或 .ofx）'}</strong>
                  <span>按哈希自动去重并建议对账匹配。</span>
                  <input type="file" accept=".csv,.xlsx,.ofx,.txt" disabled={impBusy} style={{ display: 'none' }} onChange={(e) => handleImportFile(e.target.files?.[0] || null)} />
                </label>

                {impPreview && (
                  <div className="trk-preview-box">
                    <p className="trk-subcopy">
                      有效：<b>{impPreview.stats.validRows}</b> · 重复：<b>{impPreview.stats.duplicateRows}</b> · 收入：<b className="mono">{fmtMoney(impPreview.stats.totalIncomeBrl)}</b> · 支出：<b className="mono">{fmtMoney(impPreview.stats.totalExpenseBrl)}</b>
                    </p>
                    <div className="trk-table-wrap">
                      <table className="trk-tbl">
                        <thead><tr><th>日期</th><th>描述</th><th className="r">金额</th><th>状态</th></tr></thead>
                        <tbody>
                          {(impPreview.previewRows || []).slice(0, 8).map((r: any, idx: number) => (
                            <tr key={idx}>
                              <td className="mono">{fmtDate(r.date)}</td>
                              <td>{r.title}</td>
                              <td className="r mono">{fmtMoney(r.amount)}</td>
                              <td>{r.isDuplicate ? '重复' : r.reconciliationSuggestion?.status === 'ambiguous' ? '待定' : '新'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="proposal-drawer-actions">
                      <button type="button" className="btn" onClick={() => { setImpFile(null); setImpPreview(null); }}>清除</button>
                      <button type="button" className="btn btn-acao" disabled={impBusy || !impPreview.stats.validRows || impPreview.alreadyImportedFile} onClick={commitImport}>
                        {impPreview.alreadyImportedFile ? '文件已导入' : `确认（${impPreview.stats.validRows}）`}
                      </button>
                    </div>
                  </div>
                )}

                {(ov?.imports || []).length > 0 && (
                  <div className="trk-flat-list">
                    <h4 className="fin-subhead">导入历史</h4>
                    {(ov?.imports || []).slice(0, 6).map((imp: any) => (
                      <div key={imp.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{imp.filename}</strong>
                          <span>已导入 {imp.valid_rows} 条 · {imp.status}</span>
                        </div>
                        {imp.status === 'committed' && (
                          <button
                            type="button"
                            className="btn"
                            onClick={async () => {
                              const r = await fetch(`/api/finance/v3/imports/${imp.id}/revert`, { method: 'POST' });
                              if (r.ok) {
                                toast('导入已撤销。');
                                await loadAll(true);
                              }
                            }}
                          >
                            <RotateCcw size={13} /> 撤销
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Drawer de Transferência */}
            {drawer === 'transfer' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/transfers', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...transferForm, amount: Number(transferForm.amount) }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '转账失败。');
                  toast('转账已登记。');
                  setDrawer(null);
                  setTransferForm({ ...transferForm, amount: '', note: '' });
                  await loadAll(true);
                }}
              >
                <div className="sys-form-grid">
                  <label>转出<select value={transferForm.fromAccountId} onChange={(e) => setTransferForm({ ...transferForm, fromAccountId: e.target.value })}>{accountsList.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                  <label>转入<select value={transferForm.toAccountId} onChange={(e) => setTransferForm({ ...transferForm, toAccountId: e.target.value })}>{accountsList.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                </div>
                <label>金额（¥）<input required type="number" min="0.01" step="0.01" className="mono" value={transferForm.amount} onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })} /></label>
                <label>备注<input value={transferForm.note} onChange={(e) => setTransferForm({ ...transferForm, note: e.target.value })} placeholder="可选" /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">转账</button>
                </div>
              </form>
            )}

            {/* Drawer de Novo Contrato */}
            {drawer === 'contract' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/contracts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...contractForm,
                      total: Number(contractForm.total),
                      installments: Number(contractForm.installments || 1),
                      due_day: Number(contractForm.due_day || 10),
                      contact_id: contractForm.contact_id || null,
                      supplier_id: contractForm.supplier_id || null,
                      project_id: contractForm.project_id || null,
                    }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '创建合同失败。');
                  toast(`合同已创建（${out.generatedEntries?.length || 0} 笔分期）。`);
                  setDrawer(null);
                  setContractForm({ ...contractForm, title: '', object: '', total: '' });
                  await loadAll(true);
                }}
              >
                <div className="sys-form-grid">
                  <label>类型<select value={contractForm.kind} onChange={(e) => setContractForm({ ...contractForm, kind: e.target.value })}><option value="client">客户（收入）</option><option value="supplier">供应商（支出）</option></select></label>
                  <label>周期<select value={contractForm.periodicity} onChange={(e) => setContractForm({ ...contractForm, periodicity: e.target.value })}><option value="monthly">按月</option><option value="quarterly">按季度</option><option value="yearly">按年</option><option value="once">一次性</option></select></label>
                </div>
                <label>标题<input required value={contractForm.title} onChange={(e) => setContractForm({ ...contractForm, title: e.target.value })} placeholder="例如：月度服务费 · 某诊所" /></label>
                <label>
                  {contractForm.kind === 'client' ? '客户' : '供应商'}
                  {contractForm.kind === 'client' ? (
                    <BuscaCliente clientes={contacts} valor={contractForm.contact_id} rotuloVazio="暂无（可选）" onChange={(id) => setContractForm({ ...contractForm, contact_id: id })} />
                  ) : (
                    <select value={contractForm.supplier_id} onChange={(e) => setContractForm({ ...contractForm, supplier_id: e.target.value })}>
                      <option value="">请选择（可选）</option>
                      {suppliers.map((sup: any) => <option key={sup.id} value={sup.id}>{sup.name}</option>)}
                    </select>
                  )}
                </label>
                <div className="sys-form-grid">
                  <label>总金额（¥）<input required type="number" min="0.01" step="0.01" className="mono" value={contractForm.total} onChange={(e) => setContractForm({ ...contractForm, total: e.target.value })} /></label>
                  <label>分期数<input required type="number" min="1" max="60" className="mono" value={contractForm.installments} onChange={(e) => setContractForm({ ...contractForm, installments: e.target.value })} /></label>
                </div>
                <div className="sys-form-grid">
                  <label>开始日期<input required type="date" className="mono" value={contractForm.start_date} onChange={(e) => setContractForm({ ...contractForm, start_date: e.target.value })} /></label>
                  <label>到期日<input type="number" min="1" max="28" className="mono" value={contractForm.due_day} onChange={(e) => setContractForm({ ...contractForm, due_day: e.target.value })} /></label>
                </div>
                <label className="trk-check-row"><input type="checkbox" checked={contractForm.generate_entries} onChange={(e) => setContractForm({ ...contractForm, generate_entries: e.target.checked })} /> 自动生成应收/应付款项</label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">保存合同</button>
                </div>
              </form>
            )}

            {/* Drawer de Detalhes do Contrato + Timeline das Parcelas */}
            {drawer === 'contract_detail' && targetContract && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  <li><span>对方</span><strong>{targetContract.counterpartyName}</strong></li>
                  <li><span>有效期</span><strong className="mono">{fmtDate(targetContract.start_date)} → {fmtDate(targetContract.end_date)}</strong></li>
                  <li><span>总金额 / 经常性金额</span><strong className="mono">{fmtMoney(targetContract.totalBrl)} · {fmtMoney(targetContract.recurringBrl)}</strong></li>
                  <li><span>已结清 / 未结</span><strong className="mono">{fmtMoney(targetContract.paidBrl)} / {fmtMoney(targetContract.openBrl)}</strong></li>
                  <li><span>自动续约</span><strong>{targetContract.auto_renew ? '是' : '手动'}</strong></li>
                </ul>
                <h4 className="fin-subhead">关联财务义务</h4>
                <div className="trk-flat-list">
                  {(ov?.entries || []).filter((e: any) => e.contract_id === targetContract.id).map((e: any) => (
                    <div key={e.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{e.title}</strong>
                        <span className="mono">{fmtDate(e.due_date)} · {e.status}</span>
                      </div>
                      <strong className="mono">{fmtMoney(e.amountBrl)}</strong>
                    </div>
                  ))}
                </div>
                <div className="proposal-drawer-actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setDrawer(null);
                      openConsult(`请分析合同“${targetContract.title}”（${targetContract.counterpartyName}）：金额、未结分期和续约。`);
                    }}
                  >
                    <Bot size={13} /> 分析合同
                  </button>
                  <button type="button" className="btn btn-quieto" onClick={() => setDrawer(null)}>关闭</button>
                </div>
              </div>
            )}

            {/* Drawer de Novo Projeto */}
            {drawer === 'project' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/projects', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...projectForm, budget: Number(projectForm.budget || 0), contact_id: projectForm.contact_id || null }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '创建项目失败。');
                  toast('项目已创建。');
                  setDrawer(null);
                  setProjectForm({ ...projectForm, name: '', budget: '', notes: '' });
                  await loadAll(true);
                }}
              >
                <label>名称<input required value={projectForm.name} onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })} placeholder="例如：某诊所实施项目" /></label>
                <div className="sys-form-grid">
                  <label>类型<select value={projectForm.kind} onChange={(e) => setProjectForm({ ...projectForm, kind: e.target.value })}><option value="project">项目</option><option value="cost_center">成本中心</option><option value="department">运营</option></select></label>
                  <label>分摊<select value={projectForm.allocation_rule} onChange={(e) => setProjectForm({ ...projectForm, allocation_rule: e.target.value })}><option value="direct">仅直接</option><option value="equal">平均分摊</option></select></label>
                </div>
                <label>预计预算（¥）<input type="number" min="0" step="0.01" className="mono" value={projectForm.budget} onChange={(e) => setProjectForm({ ...projectForm, budget: e.target.value })} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">保存项目</button>
                </div>
              </form>
            )}

            {/* Drawer de Orçamentos */}
            {drawer === 'budget' && (
              <div className="proposal-fields">
                <form
                  className="proposal-fields"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await fetch('/api/finance/v3/ai/budgets', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...budgetForm, limitBrl: Number(budgetForm.limitBrl) }),
                    });
                    if (r.ok) {
                      toast('预算已保存。');
                      await loadAll(true);
                    }
                  }}
                >
                  <label>名称<input required value={budgetForm.scope_label} onChange={(e) => setBudgetForm({ ...budgetForm, scope_label: e.target.value })} /></label>
                  <div className="sys-form-grid">
                    <label>
                      范围
                      <select value={budgetForm.scope_type} onChange={(e) => setBudgetForm({ ...budgetForm, scope_type: e.target.value })}>
                        <option value="ai">全部 AI</option>
                        <option value="global">全部运营</option>
                        <option value="consult">Consulta</option>
                        <option value="agent">智能体</option>
                        <option value="provider">提供商</option>
                        <option value="model">模型</option>
                        <option value="project">项目</option>
                      </select>
                    </label>
                    <label>期间<select value={budgetForm.period} onChange={(e) => setBudgetForm({ ...budgetForm, period: e.target.value })}><option value="monthly">按月</option><option value="weekly">按周</option><option value="daily">按天</option></select></label>
                  </div>
                  <div className="sys-form-grid">
                    <label>标识符（* = 全部）<input className="mono" value={budgetForm.scope_id} onChange={(e) => setBudgetForm({ ...budgetForm, scope_id: e.target.value })} /></label>
                    <label>上限（¥）<input required type="number" min="1" step="0.01" className="mono" value={budgetForm.limitBrl} onChange={(e) => setBudgetForm({ ...budgetForm, limitBrl: e.target.value })} /></label>
                  </div>
                  <label className="trk-check-row"><input type="checkbox" checked={budgetForm.enforce_block} onChange={(e) => setBudgetForm({ ...budgetForm, enforce_block: e.target.checked })} /> 达到 100% 时阻止新的 AI 调用</label>
                  <button type="submit" className="btn btn-acao">保存预算</button>
                </form>

                {(ov?.budgets || []).length > 0 && (
                  <div className="trk-flat-list">
                    <h4 className="fin-subhead">生效中</h4>
                    {(ov.budgets || []).map((b: any) => (
                      <div key={b.id} className="trk-flat-item">
                        <div className="trk-flat-main">
                          <strong>{b.scope_label}</strong>
                          <span className="mono">{fmtMoney(b.spentBrl)} / {fmtMoney(b.limitBrl)} ({b.pct ?? 0}%)</span>
                        </div>
                        <button
                          type="button"
                          className="trk-icon-btn danger"
                          aria-label={`删除 ${b.scope_label}`}
                          onClick={async () => {
                            await fetch(`/api/finance/v3/ai/budgets/${b.id}`, { method: 'DELETE' });
                            await loadAll(true);
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Drawer secundário: Tabela de Preços Versionada de IA */}
            {drawer === 'prices' && (
              <div className="proposal-fields">
                <div className="trk-panel-head">
                  <p className="trk-subcopy">历史版本会保留。本地模型（Ollama）使用单独的基础设施成本。</p>
                  <button type="button" className="btn btn-acao" onClick={() => setDrawer('price_add')}><Plus size={13} /> 新建费率</button>
                </div>
                <div className="trk-table-wrap">
                  <table className="trk-tbl">
                    <thead><tr><th>模型</th><th>模式</th><th className="r">输入 / 1M</th><th className="r">输出 / 1M</th><th>版本</th></tr></thead>
                    <tbody>
                      {aiPrices.map((p: any) => (
                        <tr key={p.id}>
                          <td><strong>{p.provider}</strong>/<span className="mono">{p.model_pattern}</span></td>
                          <td className="trk-tbl-sub">{p.billing_mode}</td>
                          <td className="r mono">{p.input_per_1m != null ? `${p.currency} ${p.input_per_1m}` : '—'}</td>
                          <td className="r mono">{p.output_per_1m != null ? `${p.currency} ${p.output_per_1m}` : '—'}</td>
                          <td className="mono">{p.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {drawer === 'price_add' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/ai/prices', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(priceForm),
                  });
                  if (r.ok) {
                    toast('版本化费率已保存。');
                    setDrawer('prices');
                    await loadAll(true);
                  }
                }}
              >
                <div className="sys-form-grid">
                  <label>提供商<select value={priceForm.provider} onChange={(e) => setPriceForm({ ...priceForm, provider: e.target.value })}><option value="openai">OpenAI</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option><option value="grok">Grok</option><option value="ollama">Ollama</option></select></label>
                  <label>模型<input required className="mono" value={priceForm.model_pattern} onChange={(e) => setPriceForm({ ...priceForm, model_pattern: e.target.value })} placeholder="gpt-4o-mini" /></label>
                </div>
                <div className="sys-form-grid">
                  <label>输入 / 1M<input type="number" step="0.0001" className="mono" value={priceForm.input_per_1m} onChange={(e) => setPriceForm({ ...priceForm, input_per_1m: e.target.value })} /></label>
                  <label>输出 / 1M<input type="number" step="0.0001" className="mono" value={priceForm.output_per_1m} onChange={(e) => setPriceForm({ ...priceForm, output_per_1m: e.target.value })} /></label>
                </div>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer('prices')}>返回</button>
                  <button type="submit" className="btn btn-acao">保存费率</button>
                </div>
              </form>
            )}

            {/* Drawer de Inspeção da Chamada Individual de IA */}
            {drawer === 'ai_call_detail' && selectedAiCall && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  <li><span>模块 / 功能</span><strong>{selectedAiCall.module} · {selectedAiCall.feature}</strong></li>
                  <li><span>提供商 / 模型</span><strong className="mono">{selectedAiCall.provider} / {selectedAiCall.usedModel}</strong></li>
                  <li><span>Token（输入 / 输出 / 缓存）</span><strong className="mono">{selectedAiCall.inputTokens} / {selectedAiCall.outputTokens} / {selectedAiCall.cacheReadTokens}</strong></li>
                  <li><span>延迟 / 重试</span><strong className="mono">{selectedAiCall.latencyMs} ms · {selectedAiCall.retryCount} 次重试</strong></li>
                  <li><span>成本（{selectedAiCall.costStatus}）</span><strong className="mono">{selectedAiCall.costBrl != null ? fmtMoney(selectedAiCall.costBrl, 5) : '不可用'}</strong></li>
                  <li><span>价格表 / 汇率</span><strong className="mono">{selectedAiCall.priceVersion} · {selectedAiCall.fxRate ?? '—'}</strong></li>
                </ul>
              </div>
            )}

            {/* Drawer de Detalhe de Rentabilidade */}
            {drawer === 'prof_detail' && selectedProfEntity && (
              <div className="proposal-fields">
                <ul className="trk-cov-list">
                  {selectedProfEntity.kind === 'client' && (
                    <>
                      <li><span>客户</span><strong>{selectedProfEntity.item.name}</strong></li>
                      <li><span>收入 / 已收</span><strong className="mono">{fmtMoney(selectedProfEntity.item.revenueBrl)} / {fmtMoney(selectedProfEntity.item.receivedBrl)}</strong></li>
                      <li><span>直接成本 + AI</span><strong className="mono">{fmtMoney(selectedProfEntity.item.totalCostBrl)} （{selectedProfEntity.item.aiCalls} 次 AI 调用）</strong></li>
                      <li><span>利润率</span><strong className="mono">{selectedProfEntity.item.marginPct != null ? `${selectedProfEntity.item.marginPct}%` : '不可用'}</strong></li>
                    </>
                  )}
                  {selectedProfEntity.kind === 'agent' && (
                    <>
                      <li><span>智能体</span><strong>{selectedProfEntity.item.agentName}</strong></li>
                      <li><span>接待 / 已筛选</span><strong className="mono">{selectedProfEntity.item.attendances} / {selectedProfEntity.item.qualifiedLeads}</strong></li>
                      <li><span>AI 成本 / Token</span><strong className="mono">{fmtMoney(selectedProfEntity.item.costBrl, 4)} · {(selectedProfEntity.item.tokens || 0).toLocaleString('zh-CN')}</strong></li>
                      <li><span>关联收入</span><strong className="mono">{fmtMoney(selectedProfEntity.item.associatedRevenueBrl)}</strong></li>
                    </>
                  )}
                  {selectedProfEntity.kind === 'campaign' && (
                    <>
                      <li><span>活动</span><strong>{selectedProfEntity.item.name}</strong></li>
                      <li><span>媒体 + AI</span><strong className="mono">{fmtMoney(selectedProfEntity.item.mediaSpendBrl)} + {fmtMoney(selectedProfEntity.item.aiCostBrl, 4)}</strong></li>
                      <li><span>ROAS / 贡献利润率</span><strong className="mono">{selectedProfEntity.item.roas != null ? `${selectedProfEntity.item.roas}x` : '—'} · {fmtMoney(selectedProfEntity.item.contributionMarginBrl)}</strong></li>
                    </>
                  )}
                  {selectedProfEntity.kind === 'project' && (
                    <>
                      <li><span>项目</span><strong>{selectedProfEntity.item.name}</strong></li>
                      <li><span>收入 / 总成本</span><strong className="mono">{fmtMoney(selectedProfEntity.item.revenueBrl)} / {fmtMoney(selectedProfEntity.item.totalCostBrl)}</strong></li>
                      <li><span>结果 / 利润率</span><strong className="mono">{fmtMoney(selectedProfEntity.item.profitBrl)} ({selectedProfEntity.item.marginPct != null ? `${selectedProfEntity.item.marginPct}%` : '不可用'})</strong></li>
                    </>
                  )}
                </ul>
                <div className="proposal-drawer-actions">
                  <button
                    type="button"
                    className="btn btn-acao"
                    onClick={() => {
                      const k = selectedProfEntity.kind;
                      const nm = selectedProfEntity.item.name || selectedProfEntity.item.agentName;
                      setDrawer(null);
                      openConsult(
                        k === 'agent'
                          ? `请分析智能体 ${nm} 最近 ${days} 天的 AI 消耗及关联回报。`
                          : k === 'client'
                            ? `请交叉分析客户 ${nm} 的收入、接待和 AI 成本，评估真实盈利能力。`
                            : k === 'campaign'
                              ? `比较 ROAS 和实际利润率，分析活动“${nm}”获取并服务一个客户的成本。`
                              : `请分析项目“${nm}”的盈利能力，并指出提升利润率的机会。`
                      );
                    }}
                  >
                    <Bot size={14} /> 在 Consulta 中分析
                  </button>
                </div>
              </div>
            )}

            {/* Drawers Pix, Fornecedor, Pagamento e Estorno */}
            {drawer === 'pix_config' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await fetch('/api/settings/pix', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pixCfg) });
                  await reloadBootstrap();
                  toast('Pix 收款码 EMVCo 已保存。');
                  setDrawer(null);
                }}
              >
                <label>Pix 收款码<input required className="mono" value={pixCfg.key} onChange={(e) => setPixCfg({ ...pixCfg, key: e.target.value })} /></label>
                <div className="sys-form-grid">
                  <label>收款方<input value={pixCfg.merchantName} onChange={(e) => setPixCfg({ ...pixCfg, merchantName: e.target.value })} /></label>
                  <label>城市<input value={pixCfg.city} onChange={(e) => setPixCfg({ ...pixCfg, city: e.target.value })} /></label>
                </div>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">保存收款码</button>
                </div>
              </form>
            )}

            {drawer === 'pix_charge' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch('/api/finance/v3/pix-charges', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...pixChargeForm, amount: Number(pixChargeForm.amount), contact_id: pixChargeForm.contact_id || null }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '生成 Pix 收款失败。');
                  setLastGeneratedPix(out.pix);
                  toast('Pix 收款已生成，状态为待处理。');
                  setDrawer(null);
                  await loadAll(true);
                }}
              >
                <label>金额（¥）<input required type="number" min="0.01" step="0.01" className="mono" value={pixChargeForm.amount} onChange={(e) => setPixChargeForm({ ...pixChargeForm, amount: e.target.value })} /></label>
                <label>描述<input required value={pixChargeForm.description} onChange={(e) => setPixChargeForm({ ...pixChargeForm, description: e.target.value })} /></label>
                <label>客户<BuscaCliente clientes={contacts} valor={pixChargeForm.contact_id} rotuloVazio="暂无（可选）" onChange={(id) => setPixChargeForm({ ...pixChargeForm, contact_id: id })} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">生成收款</button>
                </div>
              </form>
            )}

            {drawer === 'supplier' && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await fetch('/api/suppliers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(supForm) });
                  setSupForm({ name: '', phone: '', category: '耗材' });
                  await reloadBootstrap();
                  toast('供应商已登记。');
                  setDrawer(null);
                }}
              >
                <label>名称<input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></label>
                <label>WhatsApp<input required className="mono" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} /></label>
                <label>类别<input value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">保存</button>
                </div>
              </form>
            )}

            {drawer === 'pay_entry' && targetEntry && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch(`/api/finance/v3/entries/${targetEntry.id}/payment`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ amount: Number(payAmount), method: payMethod, note: payNote }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '结算失败。');
                  toast(out.entry.status === 'paid' ? '已结清。' : '已登记部分付款。');
                  setDrawer(null);
                  await loadAll(true);
                }}
              >
                <p className="trk-subcopy">未结余额：<b className="mono">{fmtMoney(targetEntry.openBrl)}</b></p>
                <div className="sys-form-grid">
                  <label>金额（¥）<input required type="number" min="0.01" step="0.01" className="mono" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></label>
                  <label>方式<select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}><option value="pix">Pix</option><option value="transfer">转账</option><option value="card">银行卡</option><option value="boleto">账单</option><option value="cash">现金</option></select></label>
                </div>
                <label>备注<input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="可选" /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">确认</button>
                </div>
              </form>
            )}

            {drawer === 'refund_entry' && targetEntry && (
              <form
                className="proposal-fields"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const r = await fetch(`/api/finance/v3/entries/${targetEntry.id}/refund`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ amount: Number(payAmount), note: payNote }),
                  });
                  const out = await r.json();
                  if (!r.ok || !out.ok) return toast(out.error || '退款失败。');
                  toast('退款已登记。');
                  setDrawer(null);
                  await loadAll(true);
                }}
              >
                <label>退款金额（¥）<input required type="number" min="0.01" step="0.01" className="mono" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} /></label>
                <label>原因<input required value={payNote} onChange={(e) => setPayNote(e.target.value)} /></label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setDrawer(null)}>取消</button>
                  <button type="submit" className="btn btn-acao">确认退款</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
