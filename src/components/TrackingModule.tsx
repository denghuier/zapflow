import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MaisItens, useAosPoucos } from './ui/AosPoucos';
import { comUnidade } from '../lib/rede';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  FolderOpen,
  Globe,
  LayoutGrid,
  Link2,
  List,
  MessageSquare,
  MousePointerClick,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Target,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { ChannelTag, brl, channelOf, cleanName, fmtPhone, initials } from './origin';
import { copyToClipboard } from '../lib/clipboard';

type SubTab = 'visao' | 'campanhas' | 'jornadas' | 'atribuicao' | 'importacoes' | 'instalacao';
type CreateMode = 'choose' | 'connect' | 'import' | 'track' | 'manual';
type JourneyFilter = 'all' | 'with_origin' | 'without_origin' | 'with_chat' | 'with_sale';
type FunnelScope = 'base' | 'paid';

const QUICK_ORIGINS = [
  { value: 'google_ads', label: 'Google Ads', medium: 'cpc' },
  { value: 'meta_ads', label: 'Meta Ads', medium: 'cpc' },
  { value: 'instagram', label: 'Instagram', medium: 'organic' },
  { value: 'indicacao', label: '转介', medium: 'referral' },
  { value: 'loja-fisica', label: '实体店', medium: 'offline' },
  { value: 'site', label: '官网', medium: 'organic' },
];

const MODEL_LABELS: Record<string, string> = {
  last_non_direct: '最后非直接来源',
  first_touch: '首次来源',
  last_paid: '最后付费来源',
  last_touch: '最后互动',
  linear: '线性',
  time_decay: '时间衰减',
  assisted: '辅助归因（60/40）',
  manual: '手动',
};

const PROVIDER_LABELS: Record<string, string> = {
  google_ads: 'Google Ads',
  meta_ads: 'Meta Ads',
  tiktok_ads: 'TikTok Ads',
  microsoft_ads: 'Microsoft Ads',
  ga4: 'GA4',
  other_paid: '付费媒体',
  manual: '手动',
  organic: '自然流量',
};

const SOURCE_LABELS: Record<string, string> = {
  api_sync: 'API',
  import: '报告',
  manual: '手动',
  migrated_link: '迁移链接',
  migrated_contact: '迁移联系人',
};

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'CNY',
  }).format(amount);
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('zh-CN', { day: '2-digit', month: 'short' }).replace('.', '');
}

function fmtDateTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 16);
  const day = d.toLocaleDateString('zh-CN', { day: '2-digit', month: 'short' }).replace('.', '');
  const time = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time}`;
}

function fmtDelta(fromIso?: string | null, toIso?: string | null) {
  if (!fromIso || !toIso) return '';
  const a = new Date(fromIso).getTime();
  const b = new Date(toIso).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return '';
  const mins = Math.round((b - a) / 60000);
  if (mins < 1) return '<1 min';
  if (mins < 60) return `${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs} h`;
  const days = Math.round(hrs / 24);
  return `${days} d`;
}

function resolveJourneyChannel(j: any) {
  const origin = j.firstOrigin || j.lastOrigin;
  if (!origin) return 'direct';
  if (origin.channel === 'google_ads' || origin.channel === 'meta_ads') return origin.channel;
  return channelOf({
    source: origin.source || origin.channel || '',
    medium: origin.channel === 'paid' ? 'cpc' : '',
  });
}

function deriveJourneyFlow(j: any) {
  const steps: any[] = j.steps || [];
  const touchStep = steps.find((s) => s.type === 'touchpoint' || s.type === 'event');
  const chatIn = steps.find((s) => s.type === 'message_in');
  const chatOut = steps.find((s) => s.type === 'message_out');
  const chatStep = chatIn || chatOut;
  const proposalStep = steps.find((s) => s.type === 'proposal' || s.type === 'meeting');
  const paymentStep = steps.find((s) => s.type === 'payment');
  const orderStep = steps.find((s) => s.type === 'order');
  const saleStep = paymentStep || orderStep;

  const hasOrigin = Boolean(touchStep || j.firstOrigin);
  const hasClick = Boolean(touchStep && /clique/i.test(touchStep.label || ''));
  const hasChat = Boolean(chatStep);
  const hasProposal = Boolean(proposalStep || ['reuniao', 'proposta'].includes(String(j.stage || '').toLowerCase()));
  const hasSale = Boolean(saleStep || j.ordersCount > 0 || j.netRevenue > 0);
  const isPaid = Boolean(paymentStep || j.paidOrdersCount > 0 || j.receivedRevenue > 0);

  const originAt = touchStep?.at || null;
  const chatAt = chatStep?.at || null;
  const proposalAt = proposalStep?.at || null;
  const saleAt = saleStep?.at || null;

  const originTitle = hasClick ? '点击' : hasOrigin ? '来源' : '来源';
  const originSub = hasOrigin
    ? fmtDateTime(originAt) || j.firstOrigin?.campaign || j.firstOrigin?.source || '已登记'
    : '无来源';

  const chatSub = hasChat
    ? fmtDateTime(chatAt) || (chatOut ? '已接待' : '已发起')
    : '等待中';

  const proposalTitle = proposalStep?.type === 'meeting' ? '会议' : '提案';
  const proposalSub = proposalStep
    ? fmtDateTime(proposalAt) || proposalStep.detail || '已发送'
    : hasProposal
      ? `阶段：${j.stage}`
      : '等待中';

  const saleSub = hasSale
    ? `${j.netRevenue > 0 ? brl(j.netRevenue) : '订单'}${isPaid ? ' · 已付' : ' · 待付'}`
    : '等待中';

  return {
    hasOrigin,
    hasClick,
    hasChat,
    hasProposal,
    hasSale,
    isPaid,
    originTitle,
    originSub,
    chatSub,
    proposalTitle,
    proposalSub,
    saleSub,
    gapOriginChat: fmtDelta(originAt, chatAt),
    gapChatProposal: fmtDelta(chatAt, proposalAt),
    gapProposalSale: fmtDelta(proposalAt || chatAt, saleAt),
  };
}

export function TrackingModule({
  toast,
  openChat,
  openConsult,
  openConnections,
}: {
  toast: (m: string) => void;
  openChat: (contactId: string) => void;
  openConsult?: (prompt: string) => void;
  openConnections?: () => void;
}) {
  const [sub, setSub] = useState<SubTab>('visao');
  const [model, setModel] = useState('last_non_direct');
  const [windowDays, setWindowDays] = useState(30);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState('');

  // Campaign list filters & detail view
  const [providerFilter, setProviderFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [accountFilter, setAccountFilter] = useState('all');
  const [loadError, setLoadError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showAdvFilters, setShowAdvFilters] = useState(false);
  const [campView, setCampView] = useState<'grid' | 'table'>('grid');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [campDetail, setCampDetail] = useState<any>(null);

  // Journeys filter & expand
  const [journeyFilter, setJourneyFilter] = useState<JourneyFilter>('all');
  const [journeySearch, setJourneySearch] = useState('');
  const [expandedJourneyId, setExpandedJourneyId] = useState<string | null>(null);

  // Funnel stage drill-down & scope + Selected origin folder
  const [funnelScope, setFunnelScope] = useState<FunnelScope>('base');
  const [funnelStageContacts, setFunnelStageContacts] = useState<{ label: string; contacts: any[]; total?: number } | null>(null);
  const [selectedFolderKey, setSelectedFolderKey] = useState<string | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  // "Nova campanha" 4-option wizard
  const [createMode, setCreateMode] = useState<CreateMode | null>(null);
  const [campForm, setCampForm] = useState({
    name: '',
    provider: 'google_ads',
    objective: 'leads',
    budget: '',
    spend: '',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    utm_source: 'google',
    utm_medium: 'cpc',
    utm_campaign: '',
  });
  const [linkForm, setLinkForm] = useState({
    name: '',
    campaign_id: '',
    source: 'google',
    medium: 'cpc',
    campaign: '',
    message: '你好！我看到广告后想了解更多。',
    investment: '',
  });

  // Importer state
  const [impFile, setImpFile] = useState<{ filename: string; contentBase64: string } | null>(null);
  const [impPreview, setImpPreview] = useState<any>(null);
  const [reviewedPdf, setReviewedPdf] = useState(false);
  const [mappingName, setMappingName] = useState('');
  const [impBusy, setImpBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Attribution compare & Budget simulator & collapsed forms
  const [attrCompare, setAttrCompare] = useState<any>(null);
  const [simBudget, setSimBudget] = useState('');
  const [simResult, setSimResult] = useState<any>(null);
  const [showSimForm, setShowSimForm] = useState(false);
  const [showConvForm, setShowConvForm] = useState(false);

  // Installation forms (collapsed by default per interface guidelines)
  const [showPublicCfgForm, setShowPublicCfgForm] = useState(false);
  const [showNewSiteForm, setShowNewSiteForm] = useState(false);
  const [siteForm, setSiteForm] = useState({ name: '', domain: '' });
  const [cfgForm, setCfgForm] = useState({ publicBaseUrl: '', waNumber: '', defaultMessage: '' });
  const [testResult, setTestResult] = useState<string>('');
  const [recentEvents, setRecentEvents] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rV3, rLegacy, rEvts] = await Promise.all([
        fetch(`/api/tracking/v3/overview?model=${encodeURIComponent(model)}&windowDays=${windowDays}`).then((r) => r.json()),
        fetch(`/api/tracking/overview?days=${windowDays}`).then((r) => r.json()),
        fetch('/api/tracking/v3/events/recent?includeTest=1').then((r) => r.json()),
      ]);
      if (!rV3.ok) throw new Error('加载追踪数据失败。');
      setLoadError('');
      setData({ ...rV3, legacy: rLegacy });
      setRecentEvents(rEvts.events || []);
      if (rLegacy?.config) setCfgForm(rLegacy.config);
    } catch {
      setLoadError('无法加载追踪数据。');
    } finally {
      setLoading(false);
    }
  }, [model, windowDays]);

  useEffect(() => {
    load();
  }, [load]);

  const loadCampaignDetail = useCallback(
    async (id: string) => {
      const r = await fetch(`/api/tracking/v3/campaigns/${id}?model=${encodeURIComponent(model)}&windowDays=${windowDays}`);
      const out = await r.json();
      if (out.ok) setCampDetail(out);
    },
    [model, windowDays]
  );

  useEffect(() => {
    if (selectedCampaignId) loadCampaignDetail(selectedCampaignId);
    else setCampDetail(null);
  }, [selectedCampaignId, loadCampaignDetail]);

  const loadAttrCompare = async () => {
    const r = await fetch(`/api/tracking/v3/attribution/compare?windowDays=${windowDays}`);
    const out = await r.json();
    if (out.ok) setAttrCompare(out.comparison);
  };

  useEffect(() => {
    if (sub === 'atribuicao') loadAttrCompare();
  }, [sub, windowDays]);

  const copyText = async (text: string, key: string) => {
    if (!(await copyToClipboard(text))) {
      toast('复制失败。');
      return;
    }
    setCopiedKey(key);
    toast('已复制。');
    window.setTimeout(() => setCopiedKey(''), 1600);
  };

  const askConsult = (prompt: string) => {
    if (openConsult) openConsult(prompt);
    else toast('请打开 Consulta 标签使用 AI 分析。');
  };

  const filteredCampaigns = useMemo(() => {
    const list = data?.campaigns || [];
    const q = search.trim().toLowerCase();
    return list.filter((c: any) => {
      if (providerFilter !== 'all' && c.provider !== providerFilter) return false;
      if (sourceFilter !== 'all' && c.data_source !== sourceFilter) return false;
      if (accountFilter !== 'all' && c.account_id !== accountFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q && !`${c.name} ${c.provider} ${c.utm_campaign} ${c.utm_source}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, providerFilter, statusFilter, sourceFilter, accountFilter, search]);

  const filteredJourneys = useMemo(() => {
    const list = data?.journeys || [];
    const q = journeySearch.trim().toLowerCase();
    return list.filter((j: any) => {
      const flow = deriveJourneyFlow(j);
      if (journeyFilter === 'with_origin' && !flow.hasOrigin) return false;
      if (journeyFilter === 'without_origin' && flow.hasOrigin) return false;
      if (journeyFilter === 'with_chat' && !flow.hasChat) return false;
      if (journeyFilter === 'with_sale' && !flow.hasSale) return false;
      if (q) {
        const hay = `${j.name || ''} ${j.phone || ''} ${j.firstOrigin?.source || ''} ${j.firstOrigin?.campaign || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, journeyFilter, journeySearch]);
  const paginaJornadas = useAosPoucos(filteredJourneys, 40, [journeyFilter, journeySearch]);

  const originFolders = useMemo(() => {
    // As pastas vêm contadas na base inteira (originSummary); "items" é só uma amostra para a lista.
    const resumo: any[] = data?.originSummary || [];
    const tones = ['lilas', 'azul', 'menta', 'sol'] as const;
    const rotulo = (raw: string, key: string) =>
      raw
        ? ({
            instagram: 'Instagram',
            google: 'Google',
            google_ads: 'Google Ads',
            meta: 'Meta Ads',
            meta_ads: 'Meta Ads',
            facebook: 'Facebook',
            'loja-fisica': '实体店',
            indicacao: '转介',
            site: '官网',
          } as Record<string, string>)[key] || raw.replace(/[-_]+/g, ' ').replace(/\b\w/g, (m: string) => m.toUpperCase())
        : '直接 / 无来源';
    return resumo
      .map((p) => ({ key: p.key as string, label: rotulo(String(p.source || ''), p.key), searchKey: String(p.source || ''), items: p.items as any[], total: Number(p.total || 0), revenue: Number(p.revenue || 0), sales: Number(p.sales || 0) }))
      .slice(0, 4)
      .map((f, idx) => ({ ...f, tone: tones[idx % tones.length] }));
  }, [data]);

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/tracking/v3/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...campForm,
        budget: Number(campForm.budget || 0),
        spend: Number(campForm.spend || 0),
        utm_campaign: campForm.utm_campaign || campForm.name,
      }),
    });
    const out = await r.json();
    if (!r.ok || !out.ok) return toast(out.error || '创建活动失败。');
    toast('活动已创建。');
    setCreateMode(null);
    setCampForm({ ...campForm, name: '', budget: '', spend: '', utm_campaign: '' });
    await load();
    setSub('campanhas');
    setSelectedCampaignId(out.campaign.id);
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/tracking/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...linkForm,
        investment: Number(linkForm.investment || 0),
      }),
    });
    const out = await r.json();
    if (!r.ok) return toast(out.error || '创建链接失败。');
    toast('追踪链接已创建。');
    setCreateMode(null);
    await load();
    if (selectedCampaignId) await loadCampaignDetail(selectedCampaignId);
  };

  const handleFilePick = async (file: File | null) => {
    if (!file || impBusy) return;
    setImpPreview(null);
    setReviewedPdf(false);
    setImpFile(null);
    if (file.size > 10 * 1024 * 1024) return toast('单个文件上限为 10 MB。');
    setImpBusy(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const contentBase64 = btoa(bin);
      setImpFile({ filename: file.name, contentBase64 });
      const r = await fetch('/api/tracking/v3/imports/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, contentBase64 }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '分析报告失败。');
      setImpPreview(out);
    } catch (err) {
      toast(err instanceof Error ? err.message : '读取文件失败。');
    } finally {
      setImpBusy(false);
    }
  };

  const reviseMapping = async (mapping: Record<string, string>, platform = impPreview?.platform) => {
    if (!impFile || impBusy) return;
    setImpBusy(true);
    try {
      setReviewedPdf(false);
      const response = await fetch('/api/tracking/v3/imports/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...impFile, mapping, platform }),
      });
      const preview = await response.json();
      if (!response.ok) throw new Error(preview.error);
      setImpPreview(preview);
    } catch {
      toast('重新计算预览失败。');
    } finally {
      setImpBusy(false);
    }
  };

  const commitImport = async () => {
    if (!impFile || impBusy) return;
    setImpBusy(true);
    try {
      const r = await fetch('/api/tracking/v3/imports/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: impFile.filename,
          contentBase64: impFile.contentBase64,
          platform: impPreview?.platform,
          mapping: impPreview?.mapping,
          reviewedPdf,
        }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '确认导入失败。');
      toast(`已导入 ${out.stats.validRows} 条记录到 ${out.affectedCampaigns.length} 个活动。`);
      setImpFile(null);
      setImpPreview(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : '导入失败。');
    } finally {
      setImpBusy(false);
    }
  };

  const revertImport = async (id: string) => {
    const r = await fetch(`/api/tracking/v3/imports/${id}/revert`, { method: 'POST' });
    const out = await r.json();
    if (!r.ok || !out.ok) return toast(out.error || '撤销失败。');
    toast(`导入已撤销（移除 ${out.deletedMetrics || 0} 条指标）。`);
    await load();
  };

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/tracking/v3/budget/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ totalBudget: simBudget ? Number(simBudget) : undefined, model, windowDays }),
    });
    setSimResult(await r.json());
  };

  const fireSandboxTest = async (siteKey: string) => {
    setTestResult('正在发送隔离测试事件…');
    const r = await fetch('/t/collect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        site_key: siteKey,
        event_name: 'page_view',
        is_test: true,
        visitor_id: 'vis_sandbox_test',
        session_id: 'ses_sandbox_test',
        utm_source: 'google',
        utm_medium: 'cpc',
        utm_campaign: 'teste_isolado_sdk',
        page_url: window.location.origin + '/teste-sdk',
      }),
    });
    const out = await r.json();
    if (out.ok) {
      setTestResult(`已收到测试事件（${out.eventId}）。生产指标未受影响。`);
      await load();
    } else {
      setTestResult(`测试错误：${out.error || '失败'}`);
    }
  };

  const assignContactOrigin = async (contactId: string, source: string, medium: string) => {
    if (!source) return;
    setAssigningId(contactId);
    try {
      const r = await fetch(`/api/tracking/v3/contacts/${contactId}/origin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, medium }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '保存来源失败。');
      toast('来源已登记到联系人。');
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存来源失败。');
    } finally {
      setAssigningId(null);
    }
  };

  const basePublic = (cfgForm.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  const summary = data?.summary || {
    spend: null,
    paidLeads: 0,
    sales: 0,
    attributedRevenue: 0,
    receivedRevenue: 0,
    unattributedRevenue: 0,
    cpa: null,
    cpl: null,
    roas: null,
  };
  const health = data?.health;
  const platformLayer: any[] = data?.funnel?.platformLayer || [];
  const observedLayer: any[] = data?.funnel?.observedLayer || [];
  const baseLayer: any[] = data?.funnel?.baseLayer || [];
  const activeFunnelLayer = funnelScope === 'base' && baseLayer.length > 0 ? baseLayer : observedLayer;
  const maxObserved = Math.max(1, ...activeFunnelLayer.filter((s) => !s.isCurrency).map((s) => Number(s.count || 0)));
  const selectedFolder = originFolders.find((f) => f.key === selectedFolderKey) || null;

  if (loadError) {
    return (
      <section className="trk-panel" role="alert">
        <div className="trk-empty">
          <strong>{loadError}</strong>
          <button type="button" className="btn btn-acao" onClick={load}>
            重试
          </button>
        </div>
      </section>
    );
  }

  // ============================================================================
  // DETALHE DE UMA CAMPANHA (com Links, Dimensões, Funil, Vazamentos e Consulta)
  // ============================================================================
  if (selectedCampaignId && campDetail?.campaign) {
    const camp = campDetail.campaign;
    const dims = campDetail.dimensions || [];
    const links = camp.links || [];
    return (
      <div className="miolo trk">
        <div className="cli360-header">
          <div className="cli360-header-top">
            <button type="button" className="cli360-back-btn" onClick={() => setSelectedCampaignId(null)}>
              <ArrowLeft size={15} /> 返回活动
            </button>
            <div className="cli360-status-controls">
              <span className="selo">{PROVIDER_LABELS[camp.provider] || camp.provider}</span>
              <span className="selo">{camp.status === 'active' ? '启用' : camp.status}</span>
              <span className="selo">{SOURCE_LABELS[camp.data_source] || camp.data_source}</span>
            </div>
          </div>
          <div className="cli360-header-main">
            <div className="cli360-title">
              <h2>{camp.name}</h2>
              <p className="mono">
                utm_source={camp.utm_source || '—'} · utm_medium={camp.utm_medium || '—'} · utm_campaign={camp.utm_campaign || '—'}
              </p>
            </div>
            <div className="cli360-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLinkForm({
                    name: `Link · ${camp.name}`,
                    campaign_id: camp.id,
                    source: camp.utm_source || 'google',
                    medium: camp.utm_medium || 'cpc',
                    campaign: camp.utm_campaign || camp.name,
                    message: '你好！我看到广告后想了解更多。',
                    investment: '',
                  });
                  setCreateMode('track');
                }}
              >
                <Link2 size={14} /> 新建该活动的链接
              </button>
              <button
                type="button"
                className="btn btn-acao"
                onClick={() =>
                  askConsult(
                    `请分析活动 ${camp.id}（“${camp.name}”），归因模型 ${model}（${windowDays} 天）：评估投入、线索、销售、流失点和优化方向。`
                  )
                }
              >
                <Bot size={14} /> 在 Consulta 中分析
              </button>
            </div>
          </div>
        </div>

        <div className="bento-grid-4">
          <div className="bento-card trk-kpi">
            <div className="bento-title">投入</div>
            <div className="bento-big mono">{money(camp.financial.spend, camp.currency)}</div>
            <div className="bento-sub">
              预算：{money(camp.financial.budget, camp.currency)} · CPC：{camp.financial.cpc != null ? money(camp.financial.cpc, camp.currency) : '—'}
            </div>
          </div>
          <div className="bento-card trk-kpi">
            <div className="bento-title">线索与 CPL</div>
            <div className="bento-big mono">{camp.observedMetrics.leads}</div>
            <div className="bento-sub">
              已筛选：{camp.observedMetrics.qualifiedLeads} · CPL：{camp.financial.cpl != null ? money(camp.financial.cpl, camp.currency) : '—'}
            </div>
          </div>
          <div className="bento-card trk-kpi">
            <div className="bento-title">销售与 CPA</div>
            <div className="bento-big mono">{camp.observedMetrics.sales}</div>
            <div className="bento-sub">
              CPA：{camp.financial.cac != null ? money(camp.financial.cac, camp.currency) : '—'} · 转化率：{camp.financial.conversionRate != null ? `${camp.financial.conversionRate}%` : '—'}
            </div>
          </div>
          <div className="bento-card trk-kpi trk-kpi-ink">
            <div className="bento-title">净收入</div>
            <div className="bento-big mono">{brl(camp.observedMetrics.netRevenue)}</div>
            <div className="trk-roas">
              <span>ROAS</span>
              <strong className="mono">{camp.financial.roas != null ? `${camp.financial.roas}x` : '—'}</strong>
            </div>
          </div>
        </div>

        <div className="cli360-split-2">
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>活动追踪链接（{links.length}）</h3>
                <p>在此直接管理，保留历史 URL 和点击数据。</p>
              </div>
            </div>
            {links.length === 0 ? (
              <p className="cli-d-muted">该活动未使用 ZapFlow 链接（通过 UTM、导入或 API 追踪）。</p>
            ) : (
              <div className="trk-flat-list">
                {links.map((l: any) => {
                  const url = comUnidade(`${basePublic}/r/${l.slug}`);
                  return (
                    <div key={l.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{l.name}</strong>
                        <span className="mono">{url}</span>
                      </div>
                      <button type="button" className="btn" onClick={() => copyText(url, l.id)}>
                        {copiedKey === l.id ? <Check size={13} /> : <Copy size={13} />} 复制
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>广告、关键词与搜索词（{dims.length}）</h3>
                <p>从平台导入或同步的维度。</p>
              </div>
            </div>
            {dims.length === 0 ? (
              <p className="cli-d-muted">尚未导入详细维度。请导入广告或关键词的 CSV/XLSX。</p>
            ) : (
              <div className="trk-flat-list">
                {dims.slice(0, 12).map((d: any) => (
                  <div key={d.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{d.name}</strong>
                      <span>
                        {d.dim_type} · {d.clicks} 次点击 · {d.conversions} 次平台转化
                      </span>
                    </div>
                    <b className="mono">{money(d.spend, camp.currency)}</b>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <details className="trk-panel trk-disclosure">
          <summary>每日表现 · 最近 {windowDays} 天</summary>
          {campDetail.daily?.length ? (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th className="r">花费</th>
                    <th className="r">点击</th>
                    <th className="r">平台转化</th>
                  </tr>
                </thead>
                <tbody>
                  {campDetail.daily.map((r: any) => (
                    <tr key={r.metric_date + r.currency}>
                      <td>{fmtDate(r.metric_date + 'T12:00:00')}</td>
                      <td className="r mono">{money(r.spend, r.currency)}</td>
                      <td className="r mono">{r.clicks}</td>
                      <td className="r mono">{r.conversions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cli-d-muted">所选期间暂无每日指标。</p>
          )}
        </details>

        {campDetail.changes?.map((c: any) => (
          <p className="trk-note" key={c.metric}>
            {({ spend: '花费', cpc: '每次点击成本', conversionRate: '平台转化率' } as Record<string, string>)[c.metric]} 在最近两个完整周之间变化了 {c.changePct}%。
          </p>
        ))}

        {campDetail.leakages?.length > 0 && (
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>该活动的商业流失点</h3>
                <p>付费点击后检测到的流失环节。</p>
              </div>
            </div>
            <div className="trk-flat-list">
              {campDetail.leakages.map((lk: any) => (
                <div key={lk.id} className="trk-flat-leak">
                  <div className="trk-leak-head">
                    <strong>
                      <AlertTriangle size={14} /> {lk.title}
                    </strong>
                  </div>
                  <p>
                    {lk.evidence} — {lk.recommendation}
                  </p>
                  <div className="trk-leak-contacts">
                    {(lk.contacts || []).slice(0, 6).map((ct: any) => (
                      <button key={ct.id} type="button" className="cli-chip" onClick={() => openChat(ct.id)}>
                        <MessageSquare size={12} /> {cleanName(ct.name)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {createMode && renderCreateDrawer()}
      </div>
    );
  }

  function renderCreateDrawer() {
    if (!createMode) return null;
    return (
      <div className="proposal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setCreateMode(null)}>
        <div className="proposal-drawer">
          <div className="proposal-drawer-head">
            <div>
              <p className="proposal-kicker">追踪</p>
              <h3>
                {createMode === 'choose'
                  ? '新建活动'
                  : createMode === 'manual'
                    ? '手动登记活动'
                    : createMode === 'track'
                      ? '追踪已有活动'
                      : '连接广告平台'}
              </h3>
            </div>
            <button type="button" aria-label="关闭" onClick={() => setCreateMode(null)}>
              <X size={20} />
            </button>
          </div>

          {createMode === 'choose' && (
            <div className="trk-wizard-grid">
              <button type="button" className="trk-wizard-opt" onClick={() => setCreateMode('connect')}>
                <Globe size={18} />
                <div>
                  <strong>连接平台</strong>
                  <span>查看可同步的账号并配置访问权限。</span>
                </div>
              </button>
              <button
                type="button"
                className="trk-wizard-opt"
                onClick={() => {
                  setCreateMode(null);
                  setSub('importacoes');
                }}
              >
                <FileSpreadsheet size={18} />
                <div>
                  <strong>导入报告（CSV / XLSX / PDF）</strong>
                  <span>上传任意广告导出文件，自动识别列。</span>
                </div>
              </button>
              <button type="button" className="trk-wizard-opt" onClick={() => setCreateMode('track')}>
                <Link2 size={18} />
                <div>
                  <strong>追踪已有活动</strong>
                  <span>为已有活动创建追踪链接或 UTM 参数。</span>
                </div>
              </button>
              <button type="button" className="trk-wizard-opt" onClick={() => setCreateMode('manual')}>
                <Target size={18} />
                <div>
                  <strong>手动登记</strong>
                  <span>无需外部 API，登记活动、平台、预算、花费和期间。</span>
                </div>
              </button>
            </div>
          )}

          {createMode === 'connect' && (
            <div className="proposal-fields">
              <p className="trk-subcopy">凭据通过本地加密保护，存放在 连接 中心。</p>
              <div className="trk-flat-list">
                {(data?.adapters || []).map((a: any) => (
                  <div key={a.provider} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{a.name}</strong>
                      <span>{a.configured ? `状态：${a.status}` : `缺少凭据（${a.missingFields.length}）`}</span>
                    </div>
                    <div className="trk-inline-actions">
                      {a.configured && a.capabilities.importCampaigns ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={async () => {
                            const r = await fetch(`/api/tracking/v3/adapters/${a.provider}/sync`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: '{}',
                            });
                            const out = await r.json();
                            toast(out.ok ? `已同步（${out.campaignsSynced || 0} 个活动）。` : out.error || '同步失败。');
                            await load();
                          }}
                        >
                          <RefreshCw size={13} /> 同步
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setCreateMode(null);
                            openConnections?.();
                          }}
                        >
                          配置
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setCreateMode('choose')}>
                  返回
                </button>
                {openConnections && (
                  <button
                    type="button"
                    className="btn btn-acao"
                    onClick={() => {
                      setCreateMode(null);
                      openConnections();
                    }}
                  >
                    打开连接中心
                  </button>
                )}
              </div>
            </div>
          )}

          {createMode === 'manual' && (
            <form onSubmit={handleCreateCampaign} className="proposal-fields">
              <label>
                活动名称
                <input
                  required
                  value={campForm.name}
                  onChange={(e) => setCampForm({ ...campForm, name: e.target.value })}
                  placeholder="例如：Google 搜索广告 · 上海门店"
                />
              </label>
              <div className="sys-form-grid">
                <label>
                  平台
                  <select
                    value={campForm.provider}
                    onChange={(e) => setCampForm({ ...campForm, provider: e.target.value, utm_source: e.target.value.replace('_ads', '') })}
                  >
                    <option value="google_ads">Google Ads</option>
                    <option value="meta_ads">Meta Ads</option>
                    <option value="tiktok_ads">TikTok Ads</option>
                    <option value="microsoft_ads">Microsoft Ads</option>
                    <option value="other_paid">其他付费媒体</option>
                  </select>
                </label>
                <label>
                  目标
                  <select value={campForm.objective} onChange={(e) => setCampForm({ ...campForm, objective: e.target.value })}>
                    <option value="leads">获取线索</option>
                    <option value="sales">直接销售</option>
                    <option value="whatsapp">WhatsApp 对话</option>
                    <option value="branding">触达 / 品牌</option>
                  </select>
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  计划预算（¥）
                  <input type="number" min="0" step="0.01" className="mono" value={campForm.budget} onChange={(e) => setCampForm({ ...campForm, budget: e.target.value })} />
                </label>
                <label>
                  实际投入（¥）
                  <input type="number" min="0" step="0.01" className="mono" value={campForm.spend} onChange={(e) => setCampForm({ ...campForm, spend: e.target.value })} />
                </label>
              </div>
              <div className="sys-form-grid">
                <label>
                  utm_source
                  <input className="mono" value={campForm.utm_source} onChange={(e) => setCampForm({ ...campForm, utm_source: e.target.value })} />
                </label>
                <label>
                  utm_campaign
                  <input
                    className="mono"
                    value={campForm.utm_campaign}
                    onChange={(e) => setCampForm({ ...campForm, utm_campaign: e.target.value })}
                    placeholder="根据名称自动生成"
                  />
                </label>
              </div>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setCreateMode('choose')}>
                  返回
                </button>
                <button type="submit" className="btn btn-acao">
                  创建活动
                </button>
              </div>
            </form>
          )}

          {createMode === 'track' && (
            <form onSubmit={handleCreateLink} className="proposal-fields">
              <label>
                追踪链接名称
                <input
                  required
                  value={linkForm.name}
                  onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })}
                  placeholder="例如：WhatsApp 按钮 · 广告 01"
                />
              </label>
              <label>
                关联到活动（可选）
                <select value={linkForm.campaign_id} onChange={(e) => setLinkForm({ ...linkForm, campaign_id: e.target.value })}>
                  <option value="">通过 UTM 创建/识别</option>
                  {(data?.campaigns || []).map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({PROVIDER_LABELS[c.provider] || c.provider})
                    </option>
                  ))}
                </select>
              </label>
              <div className="sys-form-grid">
                <label>
                  utm_source
                  <input className="mono" value={linkForm.source} onChange={(e) => setLinkForm({ ...linkForm, source: e.target.value })} />
                </label>
                <label>
                  utm_medium
                  <input className="mono" value={linkForm.medium} onChange={(e) => setLinkForm({ ...linkForm, medium: e.target.value })} />
                </label>
              </div>
              <label>
                utm_campaign
                <input className="mono" value={linkForm.campaign} onChange={(e) => setLinkForm({ ...linkForm, campaign: e.target.value })} />
              </label>
              <label>
                WhatsApp 初始消息
                <input value={linkForm.message} onChange={(e) => setLinkForm({ ...linkForm, message: e.target.value })} />
              </label>
              <div className="proposal-drawer-actions">
                <button type="button" className="btn" onClick={() => setCreateMode('choose')}>
                  返回
                </button>
                <button type="submit" className="btn btn-acao">
                  生成追踪链接
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const coveragePct = health ? Math.round(Number(health.originCoveragePct || 0)) : 0;
  const activeAdvFiltersCount = [sourceFilter !== 'all', accountFilter !== 'all', statusFilter !== 'all'].filter(Boolean).length;

  // Primeira carga: esqueleto em vez de zeros (com base grande os números levam um instante).
  if (loading && !data) {
    return (
      <div className="miolo trk" aria-busy="true">
        <div className="bento-grid-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bento-card fin-skeleton" />
          ))}
        </div>
        <div className="fin-skeleton fin-skeleton-lg" />
      </div>
    );
  }

  return (
    <div className="miolo trk">
      {/* Toolbar limpa inspirada na referência: sub-abas em pílulas + período 7d/30d/90d + CTA */}
      <div className="trk-toolbar">
        <div className="segmentado" role="tablist" aria-label="追踪分区">
          {(
            [
              ['visao', '概览'],
              ['campanhas', `活动（${(data?.campaigns || []).length}）`],
              ['jornadas', '旅程'],
              ['atribuicao', '归因'],
              ['importacoes', '导入'],
              ['instalacao', '安装'],
            ] as [SubTab, string][]
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={sub === id} className={sub === id ? 'active' : ''} onClick={() => setSub(id)}>
              {label}
            </button>
          ))}
        </div>

        <div className="trk-toolbar-right">
          <label className="trk-model-pill" aria-label="归因模型">
            <SlidersHorizontal size={13} />
            <select aria-label="归因模型" value={model} onChange={(e) => setModel(e.target.value)}>
              {Object.entries(MODEL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>

          <div className="trk-period" role="group" aria-label="归因窗口">
            {[7, 30, 90].map((d) => (
              <button key={d} type="button" className={windowDays === d ? 'on' : ''} onClick={() => setWindowDays(d)}>
                {d} 天
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-acao" onClick={() => setCreateMode('choose')}>
            <Plus size={15} /> 新建活动
          </button>
        </div>
      </div>

      {/* === ABA 1: VISÃO GERAL === */}
      {sub === 'visao' && (
        <>
          <div className="bento-grid-4">
            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">实际投入</div>
                  <div className="bento-sub">{summary.spend != null ? `付费媒体 · 最近 ${windowDays} 天` : '未导入花费'}</div>
                </div>
                <span className="trk-kpi-ico">
                  <Wallet size={16} />
                </span>
              </div>
              <div className="bento-big mono">{summary.spend != null ? brl(summary.spend) : '—'}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">{summary.spend != null ? '平均 CPL' : '导入 CSV/XLSX/PDF'}</span>
                {summary.spend != null ? (
                  <span className="bento-meta-v mono">{summary.cpl != null ? brl(summary.cpl) : '—'}</span>
                ) : (
                  <button type="button" className="trk-inline-link" onClick={() => setSub('importacoes')}>
                    导入 →
                  </button>
                )}
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">付费线索</div>
                  <div className="bento-sub">归属于活动</div>
                </div>
                <span className="trk-kpi-ico">
                  <Target size={16} />
                </span>
              </div>
              <div className="bento-big mono">{summary.paidLeads}</div>
              <div className="trk-ratio">
                <div className="bento-meta-row">
                  <span className="bento-meta-k">基础客户覆盖</span>
                  <span className="bento-meta-v mono">{health ? `${health.originCoveragePct}%` : '—'}</span>
                </div>
                <div className="trk-ratio-bar">
                  <span style={{ width: `${Math.min(100, Math.max(0, coveragePct))}%` }} />
                </div>
              </div>
            </div>

            <div className="bento-card trk-kpi">
              <div className="bento-head">
                <div>
                  <div className="bento-title">销售与 CPA</div>
                  <div className="bento-sub">{MODEL_LABELS[model]}</div>
                </div>
                <span className="trk-kpi-ico">
                  <BarChart3 size={16} />
                </span>
              </div>
              <div className="bento-big mono">{summary.sales}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">单笔销售成本</span>
                <span className="bento-meta-v mono">{summary.cpa != null ? brl(summary.cpa) : '—'}</span>
              </div>
            </div>

            <div className="bento-card trk-kpi trk-kpi-ink">
              <div className="bento-head">
                <div>
                  <div className="bento-title">归因收入</div>
                  <div className="bento-sub">
                    {summary.unattributedRevenue > 0
                      ? `无活动：${brl(summary.unattributedRevenue)}`
                      : `已收：${brl(summary.receivedRevenue)}`}
                  </div>
                </div>
                <span className="trk-kpi-ico">
                  <Sparkles size={16} />
                </span>
              </div>
              <div className="bento-big mono">{brl(summary.attributedRevenue)}</div>
              <div className="trk-roas">
                <span>ROAS（收入 / 花费）</span>
                <strong className="mono">{summary.roas != null ? `${summary.roas}x` : '—'}</strong>
              </div>
            </div>
          </div>

          {/* Pastas de Origens (Folder Cards clicáveis com painel acionável de contatos e classificação) */}
          {originFolders.length > 0 && (
            <section className="trk-folders-block" aria-label="获客渠道与来源">
              <div className="trk-section-bar">
                <div className="trk-section-title">
                  <h3>基础来源</h3>
                  <span className="trk-count-pill mono">{originFolders.length}</span>
                  <span className="trk-section-hint">点击文件夹可查看联系人、分配来源或创建链接</span>
                </div>
                <button
                  type="button"
                  className="btn btn-quieto"
                  onClick={() => {
                    setJourneySearch('');
                    setJourneyFilter('all');
                    setSub('jornadas');
                  }}
                >
                  查看全部旅程 <ArrowRight size={13} />
                </button>
              </div>

              <div className="trk-folders-grid">
                {originFolders.map((folder) => {
                  const previewLeads = folder.items.slice(0, 4);
                  const extra = Math.max(0, folder.total - previewLeads.length);
                  const isSelected = selectedFolderKey === folder.key;
                  return (
                    <button
                      key={folder.key}
                      type="button"
                      aria-expanded={isSelected}
                      className={`trk-folder tone-${folder.tone} ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedFolderKey(isSelected ? null : folder.key)}
                    >
                      <div className="trk-folder-top-edge" aria-hidden="true">
                        <span className="trk-folder-tab" />
                        <span className="trk-folder-sheet" />
                      </div>
                      <div className="trk-folder-body">
                        <div className="trk-folder-top">
                          <span className={`trk-squircle tone-${folder.tone}`}>
                            <FolderOpen size={15} />
                          </span>
                          <span className="trk-folder-arrow" aria-hidden="true">
                            {isSelected ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                          </span>
                        </div>
                        <div className="trk-folder-mid">
                          <strong>{folder.label}</strong>
                          <span className="mono">
                            {folder.revenue > 0 ? `${brl(folder.revenue)} · ${folder.sales.toLocaleString('zh-CN')} 笔订单` : `${folder.total.toLocaleString('zh-CN')} 个线索`}
                          </span>
                        </div>
                        <div className="trk-folder-foot">
                          <div className="trk-avatar-stack">
                            {previewLeads.map((ld: any) => (
                              <span key={ld.contactId} className="trk-mini-av" title={cleanName(ld.name)}>
                                {initials(ld.name)}
                              </span>
                            ))}
                            {extra > 0 && <span className="trk-mini-av is-more mono" title={`还有 ${extra.toLocaleString('zh-CN')}`}>+{new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(extra)}</span>}
                          </div>
                          <span className="trk-folder-count mono">
                            {folder.total.toLocaleString('zh-CN')} 位联系人
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Painel acionável aberto ao clicar em qualquer Folder Card */}
              {selectedFolder && (
                <div className="trk-panel trk-folder-drawer">
                  <div className="trk-panel-head">
                    <div>
                      <h3>
                        文件夹：{selectedFolder.label}（{selectedFolder.total.toLocaleString('zh-CN')}）
                      </h3>
                      <p>
                        {selectedFolder.key === '__direct__'
                          ? '为这些联系人分配真实来源，以提高基础客户覆盖率并归因销售。'
                          : `${selectedFolder.total.toLocaleString('zh-CN')} 位联系人 · ${selectedFolder.sales.toLocaleString('zh-CN')} 笔订单 · 累计收入：${brl(selectedFolder.revenue)}。`}
                      </p>
                    </div>
                    <div className="trk-inline-actions">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setJourneyFilter(selectedFolder.key === '__direct__' ? 'without_origin' : 'with_origin');
                          setJourneySearch(selectedFolder.key === '__direct__' ? '' : selectedFolder.searchKey);
                          setSub('jornadas');
                        }}
                      >
                        在流程图中查看 <ArrowRight size={13} />
                      </button>
                      {selectedFolder.key !== '__direct__' && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setLinkForm({
                              ...linkForm,
                              name: `Link · ${selectedFolder.label}`,
                              source: selectedFolder.searchKey || 'manual',
                              medium: 'organic',
                              campaign: selectedFolder.searchKey || '',
                            });
                            setCreateMode('track');
                          }}
                        >
                          <Link2 size={13} /> 创建该来源的链接
                        </button>
                      )}
                      <button type="button" className="btn btn-quieto" aria-label="关闭文件夹" onClick={() => setSelectedFolderKey(null)}>
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="trk-flat-list">
                    {selectedFolder.items.slice(0, 12).map((ld: any) => (
                      <div key={ld.contactId} className="trk-flat-item">
                        <div className="trk-jr-who">
                          <span className="trk-avatar">{initials(ld.name)}</span>
                          <div>
                            <strong>{cleanName(ld.name)}</strong>
                            <span>
                              <span className="selo">{ld.stage || 'lead'}</span>
                              {ld.phone && <em className="mono">{fmtPhone(ld.phone)}</em>}
                              {ld.netRevenue > 0 && <b className="mono">{brl(ld.netRevenue)}</b>}
                            </span>
                          </div>
                        </div>

                        <div className="trk-inline-actions">
                          {selectedFolder.key === '__direct__' && (
                            <select
                              aria-label={`为 ${cleanName(ld.name)} 分配来源`}
                              className="trk-assign-select"
                              defaultValue=""
                              disabled={assigningId === ld.contactId}
                              onChange={(e) => {
                                const opt = QUICK_ORIGINS.find((o) => o.value === e.target.value);
                                if (opt) assignContactOrigin(ld.contactId, opt.value, opt.medium);
                              }}
                            >
                              <option value="" disabled>
                                {assigningId === ld.contactId ? '保存中…' : '分配来源…'}
                              </option>
                              {QUICK_ORIGINS.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          )}
                          <button type="button" className="btn" onClick={() => openChat(ld.contactId)}>
                            <MessageSquare size={13} /> 对话
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Funil Investigável com alternador real: Toda a base do CRM vs Mídia Paga */}
          <section className="trk-panel">
            <div className="trk-panel-head trk-jr-toolbar">
              <div>
                <h3>可分析销售漏斗</h3>
                <p>
                  {funnelScope === 'base'
                    ? '整个 CRM 基础客户的真实阶段。点击任意有联系人的阶段可查看并打开对话。'
                    : '平台汇总指标与归属于付费活动的阶段分开显示。'}
                </p>
              </div>
              <div className="trk-inline-actions">
                <div className="trk-period" role="group" aria-label="销售漏斗范围">
                  <button
                    type="button"
                    className={funnelScope === 'base' ? 'on' : ''}
                    onClick={() => {
                      setFunnelScope('base');
                      setFunnelStageContacts(null);
                    }}
                  >
                    全部基础客户（{health?.totalContacts ?? 0}）
                  </button>
                  <button
                    type="button"
                    className={funnelScope === 'paid' ? 'on' : ''}
                    onClick={() => {
                      setFunnelScope('paid');
                      setFunnelStageContacts(null);
                    }}
                  >
                    付费媒体（{summary.paidLeads}）
                  </button>
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => askConsult('我是在投放还是接待环节亏钱？请分析我的完整漏斗、流失点和活动。')}
                >
                  <Bot size={14} /> 在 Consulta 中诊断
                </button>
              </div>
            </div>

            <div className="trk-funnel-rails">
              {funnelScope === 'paid' && platformLayer.length > 0 && (
                <div className="trk-funnel-band">
                  <div className="trk-funnel-band-label">平台（汇总）</div>
                  <div className="trk-funnel-rail is-platform">
                    {platformLayer.map((st: any, idx: number) => (
                      <React.Fragment key={st.id}>
                        <div className="trk-stage-node is-static">
                          <span className="trk-stage-label">{st.label.replace(/\s*\(Plataforma\)/i, '')}</span>
                          <strong className="mono">{st.isCurrency ? brl(st.count) : st.count}</strong>
                          <span className="trk-stage-rate mono">{st.rateFromPrev != null ? `${st.rateFromPrev}% 转化` : '顶部'}</span>
                        </div>
                        {idx < platformLayer.length - 1 && (
                          <span className="trk-stage-arrow" aria-hidden="true">
                            <ChevronRight size={14} />
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

              <div className="trk-funnel-band">
                <div className="trk-funnel-band-label">
                  {funnelScope === 'base' ? '实际运营（整个 CRM 基础客户）' : '实际运营（归属于付费媒体）'}
                </div>
                <div className="trk-funnel-rail is-crm">
                  {activeFunnelLayer.map((st: any, idx: number) => {
                    const countNum = Number(st.count || 0);
                    const hasContacts = Boolean(st.clickable && (st.contacts?.length || st.contactIds?.length));
                    const fillPct = st.isCurrency
                      ? countNum > 0
                        ? 100
                        : 0
                      : countNum > 0
                        ? Math.max(8, Math.round((countNum / maxObserved) * 100))
                        : 0;
                    const isActive = funnelStageContacts?.label === st.label;
                    return (
                      <React.Fragment key={st.id}>
                        <button
                          type="button"
                          disabled={!hasContacts}
                          className={`trk-stage-node ${hasContacts ? 'clickable' : ''} ${isActive ? 'active' : ''}`}
                          onClick={() => hasContacts && setFunnelStageContacts(isActive ? null : { label: st.label, contacts: st.contacts || [], total: Number(st.count) || (st.contacts || []).length })}
                        >
                          <span className="trk-stage-bar" aria-hidden="true">
                            <i style={{ width: `${fillPct}%` }} />
                          </span>
                          <span className="trk-stage-label">{st.label}</span>
                          <strong className="mono">{st.isCurrency ? brl(countNum) : countNum}</strong>
                          <span className="trk-stage-rate mono">
                            {st.rateFromPrev != null ? `${st.rateFromPrev}%` : hasContacts ? '查看联系人' : '—'}
                          </span>
                        </button>
                        {idx < activeFunnelLayer.length - 1 && (
                          <span className="trk-stage-arrow" aria-hidden="true">
                            <ChevronRight size={13} />
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>

            {funnelStageContacts && (
              <div className="trk-drill-box">
                <div className="trk-panel-head">
                  <div>
                    <h3>
                      {funnelStageContacts.label} ({(funnelStageContacts.total ?? funnelStageContacts.contacts.length).toLocaleString('zh-CN')})
                    </h3>
                  </div>
                  <button type="button" className="btn btn-quieto" onClick={() => setFunnelStageContacts(null)}>
                    <X size={13} /> 关闭
                  </button>
                </div>
                <div className="trk-flat-list">
                  {funnelStageContacts.contacts.slice(0, 15).map((ct: any) => (
                    <div key={ct.id} className="trk-flat-item">
                      <div className="trk-jr-who">
                        <span className="trk-avatar">{initials(ct.name)}</span>
                        <div>
                          <strong>{cleanName(ct.name)}</strong>
                          <span>
                            <span className="selo">{ct.stage || 'lead'}</span>
                            <em className="mono">{ct.originSource || '无来源'}</em>
                            {ct.phone && <em className="mono">{fmtPhone(ct.phone)}</em>}
                            {ct.netRevenue > 0 && <b className="mono">{brl(ct.netRevenue)}</b>}
                          </span>
                        </div>
                      </div>
                      <button type="button" className="btn" onClick={() => openChat(ct.id)}>
                        <MessageSquare size={13} /> 对话
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Linha inferior equilibrada: Vazamentos + Saúde com anel de cobertura */}
          <div className="trk-row trk-row-b">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>商业流失点（{(data?.leakages || []).length}）</h3>
                  <p>付费获客后检测到的流失，附 CRM 真实证据。</p>
                </div>
              </div>
              {!(data?.leakages || []).length ? (
                <div className="trk-clean-ok">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>未检测到严重流失</strong>
                    <p>当活动有花费无回报或线索无人回应时，这里会显示提醒。</p>
                  </div>
                </div>
              ) : (
                <div className="trk-flat-list">
                  {(data?.leakages || []).slice(0, 6).map((lk: any) => (
                    <div key={lk.id} className="trk-flat-leak">
                      <div className="trk-leak-head">
                        <strong>
                          <AlertTriangle size={14} /> {lk.title}
                        </strong>
                        <button
                          type="button"
                          className="btn btn-quieto"
                          onClick={() => askConsult(`请分析活动 ${lk.campaignId} 中的流失点“${lk.title}”，并提出挽回方案。`)}
                        >
                          <Bot size={13} /> 分析
                        </button>
                      </div>
                      <p>{lk.evidence}</p>
                      <div className="trk-leak-contacts">
                        {(lk.contacts || []).slice(0, 4).map((ct: any) => (
                          <button key={ct.id} type="button" className="cli-chip" onClick={() => openChat(ct.id)}>
                            <MessageSquare size={12} /> {cleanName(ct.name)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="trk-panel trk-coverage">
              <div className="trk-panel-head">
                <div>
                  <h3>健康度与覆盖</h3>
                  <p>基础客户的事件与来源质量。</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={() => setSub('instalacao')}>
                  诊断 <ArrowRight size={13} />
                </button>
              </div>
              {health && (
                <div className="trk-cov-body">
                  <div className="trk-cov-ring" style={{ ['--p' as string]: coveragePct }} aria-label={`覆盖率 ${coveragePct}%`}>
                    <span className="mono">{coveragePct}%</span>
                  </div>
                  <ul className="trk-cov-list">
                    <li>
                      <span>Script SDK</span>
                      <strong className={health.scriptDetected ? 'is-ok' : 'is-muted'}>
                        {health.scriptDetected ? '启用' : '等待中'}
                      </strong>
                    </li>
                    <li>
                      <span>有来源的联系人</span>
                      <strong className="mono">
                        {health.totalContacts - health.contactsWithoutOrigin}/{health.totalContacts}
                      </strong>
                    </li>
                    <li>
                      <span>未归因销售</span>
                      <strong className="mono">{health.unattributedOrders}</strong>
                    </li>
                    <li>
                      <span>HTTPS 采集器</span>
                      <strong className={health.publicHttpsConfigured ? 'is-ok' : 'is-muted'}>
                        {health.publicHttpsConfigured ? '就绪' : '本地'}
                      </strong>
                    </li>
                    <li>
                      <span>对账队列</span>
                      <strong className="mono">{health.openReconciliations}</strong>
                    </li>
                  </ul>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* === ABA 2: CAMPANHAS INDEPENDENTES === */}
      {sub === 'campanhas' && (
        <section className="trk-panel">
          <div className="cli-filters">
            <div className="cli-chips">
              {['all', 'google_ads', 'meta_ads', 'tiktok_ads', 'microsoft_ads', 'organic'].map((p) => (
                <button key={p} type="button" className={`cli-chip ${providerFilter === p ? 'on' : ''}`} onClick={() => setProviderFilter(p)}>
                  {p === 'all' ? '全部' : PROVIDER_LABELS[p] || p}
                </button>
              ))}
            </div>
            <div className="cli-filters-right">
              <label className="cli-search">
                <Search size={14} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索活动…" />
              </label>
              <div className="trk-view-toggle" role="group" aria-label="显示模式">
                <button type="button" className={campView === 'grid' ? 'on' : ''} onClick={() => setCampView('grid')} title="卡片视图" aria-label="卡片视图">
                  <LayoutGrid size={14} />
                </button>
                <button type="button" className={campView === 'table' ? 'on' : ''} onClick={() => setCampView('table')} title="表格视图" aria-label="表格视图">
                  <List size={14} />
                </button>
              </div>
              <button
                type="button"
                className={`btn ${showAdvFilters || activeAdvFiltersCount > 0 ? 'trk-btn-active' : ''}`}
                onClick={() => setShowAdvFilters((v) => !v)}
              >
                <Filter size={13} /> 筛选{activeAdvFiltersCount > 0 ? `（${activeAdvFiltersCount}）` : ''}
              </button>
            </div>
          </div>

          {showAdvFilters && (
            <div className="trk-adv-filters">
              <label>
                数据来源
                <select aria-label="数据来源" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
                  <option value="all">全部来源</option>
                  {Array.from(new Set<string>((data?.campaigns || []).map((c: any) => c.data_source))).map((v) => (
                    <option key={v} value={v}>
                      {SOURCE_LABELS[v] || v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                广告账号
                <select aria-label="广告账号" value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)}>
                  <option value="all">全部账号</option>
                  {(data?.accounts || []).map((a: any) => (
                    <option key={a.id} value={a.id}>
                      {a.name} {a.external_account_id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                状态
                <select aria-label="活动状态" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">全部状态</option>
                  <option value="active">启用中</option>
                  <option value="paused">已暂停</option>
                </select>
              </label>
            </div>
          )}

          {filteredCampaigns.length === 0 ? (
            <div className="trk-empty">
              <strong>未找到活动</strong>
              <p>请先导入 CSV/XLSX/PDF 报告、手动登记或连接广告账号。</p>
              <div className="trk-empty-actions">
                <button type="button" className="btn btn-acao" onClick={() => setSub('importacoes')}>
                  <FileSpreadsheet size={14} /> 导入报告
                </button>
                <button type="button" className="btn" onClick={() => setCreateMode('manual')}>
                  <Target size={14} /> 手动登记
                </button>
                <button type="button" className="btn" onClick={() => setCreateMode('connect')}>
                  <Globe size={14} /> 连接账号
                </button>
              </div>
            </div>
          ) : campView === 'grid' ? (
            <div className="trk-camp-grid">
              {filteredCampaigns.map((c: any) => {
                const tone =
                  c.provider === 'google_ads'
                    ? 'azul'
                    : c.provider === 'meta_ads'
                      ? 'lilas'
                      : c.provider === 'organic'
                        ? 'menta'
                        : 'sol';
                return (
                  <article key={c.id} className="trk-camp-card" onClick={() => setSelectedCampaignId(c.id)}>
                    <div className="trk-camp-card-top">
                      <span className={`trk-squircle trk-squircle-lg tone-${tone}`}>
                        <Target size={18} />
                      </span>
                      <div className="trk-camp-card-head">
                        <div className="trk-camp-meta mono">
                          {PROVIDER_LABELS[c.provider] || c.provider} · {c.linksCount} link(s) · {SOURCE_LABELS[c.data_source] || c.data_source}
                        </div>
                        <h4>{c.name}</h4>
                      </div>
                      <span className={`trk-status-dot ${c.status === 'active' ? 'is-active' : ''}`} title={c.status === 'active' ? '启用' : c.status} />
                    </div>

                    <div className="trk-camp-card-foot">
                      <div className="trk-camp-metric-col">
                        <span className="trk-micro-label">漏斗（线·筛·销）</span>
                        <div className="trk-mini-stepper" aria-label="线索、已筛选和销售">
                          <span className="trk-mini-node is-menta mono">{c.observedMetrics.leads}</span>
                          <i />
                          <span className="trk-mini-node is-azul mono">{c.observedMetrics.qualifiedLeads || 0}</span>
                          <i />
                          <span className="trk-mini-node is-ink mono">{c.observedMetrics.sales}</span>
                        </div>
                      </div>

                      <div className="trk-camp-metric-col">
                        <span className="trk-micro-label">已投入</span>
                        <strong className="mono">{money(c.financial.spend, c.currency)}</strong>
                      </div>

                      <div className="trk-camp-metric-col is-right">
                        <span className="trk-micro-label">收入 · ROAS</span>
                        <strong className="mono">
                          {brl(c.observedMetrics.netRevenue)} {c.financial.roas != null ? `(${c.financial.roas}x)` : ''}
                        </strong>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="trk-table-wrap">
              <table className="trk-tbl">
                <thead>
                  <tr>
                    <th>活动</th>
                    <th>平台</th>
                    <th className="r">投入</th>
                    <th className="r">线索</th>
                    <th className="r">销售</th>
                    <th className="r">净收入</th>
                    <th className="r">ROAS</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredCampaigns.map((c: any) => (
                    <tr key={c.id} className="trk-tbl-row" onClick={() => setSelectedCampaignId(c.id)}>
                      <td>
                        <strong>{c.name}</strong>
                        <div className="trk-tbl-sub">
                          {c.linksCount} link(s) · {SOURCE_LABELS[c.data_source] || c.data_source}
                        </div>
                      </td>
                      <td>
                        <span className="selo">{PROVIDER_LABELS[c.provider] || c.provider}</span>
                      </td>
                      <td className="r mono">{money(c.financial.spend, c.currency)}</td>
                      <td className="r mono">{c.observedMetrics.leads}</td>
                      <td className="r mono">{c.observedMetrics.sales}</td>
                      <td className="r mono">
                        <strong>{brl(c.observedMetrics.netRevenue)}</strong>
                      </td>
                      <td className="r mono">{c.financial.roas != null ? `${c.financial.roas}x` : '—'}</td>
                      <td className="r" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="btn btn-quieto"
                          onClick={() => askConsult(`请分析活动 ${c.id}（“${c.name}”）：对比投入、线索、销售和浪费。`)}
                        >
                          <Bot size={13} /> 咨询
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* === ABA 3: JORNADAS COM FLUXOGRAMA VISUAL LEAD POR LEAD + TRILHA COMPLETA EXPANSÍVEL === */}
      {sub === 'jornadas' && (
        <section className="trk-panel">
          <div className="trk-panel-head trk-jr-toolbar">
            <div>
              <h3>旅程</h3>
              <p>从广告点击到成交，逐条线索展示。点击线索打开完整时间线。</p>
            </div>
            <div className="trk-jr-controls">
              <div className="cli-chips">
                {(
                  [
                    ['all', `全部（${(data?.journeys || []).length}）`],
                    ['with_origin', '有来源'],
                    ['without_origin', '无来源'],
                    ['with_chat', '对话中'],
                    ['with_sale', '已成交'],
                  ] as [JourneyFilter, string][]
                ).map(([id, label]) => (
                  <button key={id} type="button" className={`cli-chip ${journeyFilter === id ? 'on' : ''}`} onClick={() => setJourneyFilter(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="cli-search">
                <Search size={14} />
                <input value={journeySearch} onChange={(e) => setJourneySearch(e.target.value)} placeholder="搜索线索或来源…" />
              </label>
            </div>
          </div>

          {filteredJourneys.length === 0 ? (
            <div className="trk-empty">
              <strong>未找到旅程</strong>
              <p>请调整筛选，或等待新的点击、SDK 事件或 WhatsApp 对话。</p>
            </div>
          ) : (
            <div className="trk-journeys">
              {paginaJornadas.itens.map((j: any) => {
                const flow = deriveJourneyFlow(j);
                const ch = resolveJourneyChannel(j);
                const isExpanded = expandedJourneyId === j.contactId;
                return (
                  <article key={j.contactId} className={`trk-jr-item ${isExpanded ? 'is-open' : ''}`}>
                    <div className="trk-jr">
                      <button
                        type="button"
                        className="trk-jr-trigger"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedJourneyId(isExpanded ? null : j.contactId)}
                      >
                        {/* Coluna 1: Identidade + Origem */}
                        <div className="trk-jr-who">
                          <span className="trk-avatar">{initials(j.name)}</span>
                          <div>
                            <strong>{cleanName(j.name)}</strong>
                            <span>
                              <ChannelTag channel={ch} />
                              {j.phone && <em className="mono">{fmtPhone(j.phone)}</em>}
                              {j.touchpointsCount > 1 && <span className="trk-ref mono">{j.touchpointsCount} 次触点</span>}
                            </span>
                          </div>
                        </div>

                        {/* Coluna 2: Fluxograma Horizontal Conectado (Clique/Origem -> Conversa -> Proposta -> Venda) */}
                        <ol className="trk-steps trk-flow" aria-label={`${cleanName(j.name)} 的旅程流程图`}>
                          <li className={flow.hasOrigin ? 'done' : ''}>
                            <span className="trk-step-dot">
                              {flow.hasClick ? <MousePointerClick size={13} /> : <Globe size={13} />}
                            </span>
                            <div>
                              <strong>{flow.originTitle}</strong>
                              <span className="mono">{flow.originSub}</span>
                            </div>
                          </li>

                          <li className={`trk-step-gap ${flow.hasOrigin && flow.hasChat ? 'reached' : ''}`} aria-hidden="true">
                            {flow.gapOriginChat && <span>{flow.gapOriginChat}</span>}
                          </li>

                          <li className={flow.hasChat ? 'done' : ''}>
                            <span className="trk-step-dot">
                              <MessageSquare size={13} />
                            </span>
                            <div>
                              <strong>对话</strong>
                              <span className="mono">{flow.chatSub}</span>
                            </div>
                          </li>

                          <li className={`trk-step-gap ${flow.hasChat && flow.hasProposal ? 'reached' : ''}`} aria-hidden="true">
                            {flow.gapChatProposal && <span>{flow.gapChatProposal}</span>}
                          </li>

                          <li className={flow.hasProposal ? 'done' : ''}>
                            <span className="trk-step-dot">
                              {flow.proposalTitle === '会议' ? <Calendar size={13} /> : <FileText size={13} />}
                            </span>
                            <div>
                              <strong>{flow.proposalTitle}</strong>
                              <span className="mono">{flow.proposalSub}</span>
                            </div>
                          </li>

                          <li className={`trk-step-gap ${flow.hasSale ? 'reached' : ''}`} aria-hidden="true">
                            {flow.gapProposalSale && <span>{flow.gapProposalSale}</span>}
                          </li>

                          <li className={`${flow.hasSale ? 'done' : ''} ${flow.isPaid ? 'win' : ''}`}>
                            <span className="trk-step-dot">
                              <CheckCircle2 size={13} />
                            </span>
                            <div>
                              <strong>销售</strong>
                              <span className="mono">{flow.saleSub}</span>
                            </div>
                          </li>
                        </ol>
                      </button>

                      {/* Coluna 3: Ações discretas */}
                      <div className="trk-jr-side">
                        <button
                          type="button"
                          className="trk-icon-btn"
                          aria-label={isExpanded ? '收起旅程详情' : '查看完整旅程轨迹'}
                          title={isExpanded ? '收起详情' : '查看完整轨迹'}
                          onClick={() => setExpandedJourneyId(isExpanded ? null : j.contactId)}
                        >
                          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                        <button
                          type="button"
                          className="trk-icon-btn"
                          aria-label={`打开 ${cleanName(j.name)} 的对话`}
                          title="打开对话"
                          onClick={() => openChat(j.contactId)}
                        >
                          <MessageSquare size={15} />
                        </button>
                      </div>
                    </div>

                    {/* Detalhamento expansível com todos os eventos reais do Rastreamento 3.0 */}
                    {isExpanded && (
                      <div className="trk-jr-detail">
                        <div className="trk-jr-detail-meta">
                          <span>
                            首次来源：<b>{j.firstOrigin ? `${j.firstOrigin.source || j.firstOrigin.channel}${j.firstOrigin.campaign ? ` · ${j.firstOrigin.campaign}` : ''}` : '未登记来源'}</b>
                          </span>
                          {j.lastOrigin && j.touchpointsCount > 1 && (
                            <span>
                              最近来源：<b>{j.lastOrigin.source || j.lastOrigin.channel}</b>
                            </span>
                          )}
                          <span>
                            当前阶段：<b>{j.stage || 'lead'}</b>
                          </span>
                          <button
                            type="button"
                            className="btn btn-quieto"
                            onClick={() => askConsult(`请分析联系人 ${cleanName(j.name)}（${j.contactId}）的完整旅程：来源、接待、订单和下一步。`)}
                          >
                            <Bot size={13} /> 在 Consulta 中分析
                          </button>
                        </div>

                        <ol className="trk-jr-events">
                          {(j.steps || []).map((st: any, idx: number) => (
                            <li key={idx} className={`trk-jr-evt type-${st.type}`}>
                              <span className="trk-jr-evt-dot" aria-hidden="true" />
                              <div className="trk-jr-evt-body">
                                <div className="trk-jr-evt-top">
                                  <strong>{st.label}</strong>
                                  <span className="mono">{fmtDateTime(st.at)}</span>
                                </div>
                                {st.detail && <p>{st.detail}</p>}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </article>
                );
              })}
              <MaisItens resta={paginaJornadas.resta} total={paginaJornadas.total} passo={paginaJornadas.passo} onMais={paginaJornadas.mais} />
            </div>
          )}
        </section>
      )}

      {/* === ABA 4: ATRIBUIÇÃO, COORTES, DIVERGÊNCIAS, SIMULADOR & FEEDBACK LOOP === */}
      {sub === 'atribuicao' && (
        <>
          <div className="cli360-split-2">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>归因模型对比</h3>
                  <p>基于同一历史重新计算，每笔销售合计不超过 100%。</p>
                </div>
                <button type="button" className="btn btn-quieto" onClick={loadAttrCompare}>
                  <RefreshCw size={13} /> 更新
                </button>
              </div>
              {attrCompare ? (
                <div className="trk-attr-compare">
                  {Object.entries(attrCompare).map(([mKey, mVal]: [string, any]) => {
                    const attributed = (mVal.totals?.netRevenue || 0) - (mVal.totals?.unattributedRevenue || 0);
                    const unattributed = mVal.totals?.unattributedRevenue || 0;
                    const total = attributed + unattributed;
                    const share = total > 0 ? Math.round((attributed / total) * 100) : 0;
                    return (
                      <div key={mKey} className={`trk-attr-row ${model === mKey ? 'is-current' : ''}`}>
                        <div className="trk-attr-top">
                          <strong>{MODEL_LABELS[mKey] || mKey}</strong>
                          <span className="mono">{brl(attributed)}</span>
                        </div>
                        <div className="trk-ratio-bar">
                          <span style={{ width: `${share}%` }} />
                        </div>
                        <div className="trk-tbl-sub">
                          已归因：<b className="mono">{brl(attributed)}</b> · 无来源：<span className="mono">{brl(unattributed)}</span>
                        </div>
                        {(mVal.byCampaign || []).length > 0 && (
                          <ul>
                            {(mVal.byCampaign || []).slice(0, 3).map((c: any, idx: number) => (
                              <li key={idx}>
                                <span>{c.name}</span>
                                <b className="mono">{brl(c.netRevenue)}</b>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="cli-d-muted">正在加载对比…</p>
              )}
            </section>

            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>预算模拟器</h3>
                  <p>仅基于期间观察到的 ROAS 做出的保守预测。</p>
                </div>
                <button type="button" className="btn" onClick={() => setShowSimForm((v) => !v)}>
                  {showSimForm ? '关闭' : '模拟预算'}
                </button>
              </div>
              {showSimForm && (
                <form className="cli360-task-form" onSubmit={runSimulation}>
                  <input
                    className="input mono"
                    type="number"
                    min="0"
                    step="100"
                    value={simBudget}
                    onChange={(e) => setSimBudget(e.target.value)}
                    placeholder={`总预算（¥，当前：${summary.spend ?? 0}）`}
                  />
                  <button type="submit" className="btn btn-acao">
                    计算
                  </button>
                </form>
              )}
              {simResult ? (
                <div className="trk-flat-list">
                  <p className="trk-tbl-sub">{simResult.disclaimer}</p>
                  {(simResult.allocations || []).map((a: any) => (
                    <div key={a.campaignId} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>{a.campaignName}</strong>
                        <span>{a.rationale}</span>
                      </div>
                      <div className="trk-right-col">
                        <b className="mono">
                          {brl(a.currentSpend)} → {brl(a.suggestedSpend)}
                        </b>
                        <span className="trk-tbl-sub mono">
                          {a.delta >= 0 ? '+' : ''}
                          {brl(a.delta)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="cli-d-muted">点击“模拟预算”，基于真实历史测试活动间预算再分配。</p>
              )}
            </section>
          </div>

          <div className="cli360-split-2">
            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>按月群组</h3>
                  <p>按获客批次观察成熟度、复购和 LTV。</p>
                </div>
              </div>
              <div className="trk-table-wrap">
                <table className="trk-tbl">
                  <thead>
                    <tr>
                      <th>批次</th>
                      <th className="r">线索</th>
                      <th className="r">购买者</th>
                      <th className="r">复购</th>
                      <th className="r">观察 LTV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.cohorts || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="cli-d-muted">
                          期间内批次数据不足。
                        </td>
                      </tr>
                    ) : (
                      (data?.cohorts || []).map((c: any) => (
                        <tr key={c.cohortMonth}>
                          <td className="mono">
                            <strong>{c.cohortMonth}</strong>
                          </td>
                          <td className="r mono">{c.leads}</td>
                          <td className="r mono">
                            {c.buyers} ({c.conversionPct}%)
                          </td>
                          <td className="r mono">{c.repeatPct}%</td>
                          <td className="r mono">
                            <strong>{brl(c.observedLtv)}</strong>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="trk-panel">
              <div className="trk-panel-head">
                <div>
                  <h3>差异与转化回传</h3>
                  <p>比较平台 × CRM，并向 Google Ads 发送线下转化。</p>
                </div>
                <div className="trk-inline-actions">
                  <button type="button" className="btn" onClick={() => setShowConvForm((v) => !v)}>
                    {showConvForm ? '关闭' : '准备发送'}
                  </button>
                  <a className="btn" href="/api/tracking/google-ads-offline.csv">
                    <Download size={13} /> CSV
                  </a>
                </div>
              </div>

              {showConvForm && (
                <form
                  className="proposal-fields trk-inline-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const fields = new FormData(e.currentTarget);
                    const response = await fetch('/api/tracking/v3/conversions/enqueue', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...Object.fromEntries(fields), consentGranted: fields.has('consent') }),
                    });
                    const out = await response.json();
                    toast(out.ok ? '转化已加入审核队列。' : out.error || out.reason);
                    if (out.ok) setShowConvForm(false);
                    await load();
                  }}
                >
                  <label>
                    带 Google 点击的订单
                    <select required name="orderId">
                      <option value="">请选择订单</option>
                      {(data?.eligibleOrders || []).map((o: any) => (
                        <option key={o.id} value={o.id}>
                          {o.customer_name} · {o.item_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="sys-form-grid">
                    <label>
                      目标账号
                      <select required name="accountId">
                        <option value="csv">仅导出 CSV</option>
                        {(data?.accounts || [])
                          .filter((a: any) => a.provider === 'google_ads' && a.status === 'connected')
                          .map((a: any) => (
                            <option key={a.id} value={a.id}>
                              {a.external_account_id}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      事件
                      <select name="eventName">
                        <option value="sale_confirmed">销售已确认</option>
                        <option value="payment_confirmed">付款已收</option>
                      </select>
                    </label>
                  </div>
                  <label className="trk-check-row">
                    <input type="checkbox" name="consent" required /> 客户已授权将此转化共享给 Google Ads。
                  </label>
                  <div>
                    <button type="submit" className="btn btn-acao">
                      加入审核队列
                    </button>
                  </div>
                </form>
              )}

              {(data?.discrepancies || []).length === 0 ? (
                <p className="cli-d-muted">平台报告与 CRM 销售之间暂无差异记录。</p>
              ) : (
                <div className="trk-flat-list">
                  {(data?.discrepancies || []).map((d: any) => (
                    <div key={d.campaignId} className="trk-flat-leak">
                      <strong>{d.campaignName}</strong>
                      <p>
                        平台：<b>{d.platformReportedConversions}</b> 次转化 · CRM：<b>{d.crmObservedLeads}</b> 个线索 / <b>{d.crmAttributedSales}</b> 笔销售。
                        {d.explanations?.[0] ? ` ${d.explanations[0]}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {(data?.conversionQueue || []).length > 0 && (
                <div className="trk-flat-list">
                  {(data?.conversionQueue || []).map((row: any) => (
                    <div className="trk-flat-item" key={row.id}>
                      <div className="trk-flat-main">
                        <strong>
                          {row.event_name} · {brl(row.value)}
                        </strong>
                        <span>
                          {row.status} · {row.last_error || fmtDate(row.event_time)}
                        </span>
                      </div>
                      {row.provider === 'google_ads' && row.account_id && ['pending', 'failed'].includes(row.status) && (
                        <button
                          type="button"
                          className="btn"
                          onClick={async () => {
                            if (!window.confirm(`将此 ${brl(row.value)} 的转化发送到已关联的 Google Ads 账号？`)) return;
                            const response = await fetch(`/api/tracking/v3/conversions/${row.id}/transmit`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ confirmed: true }),
                            });
                            const out = await response.json();
                            toast(out.ok ? 'Google Ads 已确认接收。' : out.error);
                            await load();
                          }}
                        >
                          发送到 Google Ads
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="trk-tbl-sub">
                转化回传队列：已登记 <b className="mono">{(data?.conversionQueue || []).length}</b> 条事件。
              </div>
            </section>
          </div>
        </>
      )}

      {/* === ABA 5: IMPORTADOR INTELIGENTE UNIVERSAL (CSV / XLSX / PDF) === */}
      {sub === 'importacoes' && (
        <>
          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>导入媒体报告</h3>
                <p>自动识别平台、币种、葡/英列、合计和期间重叠——支持预览和撤销。</p>
              </div>
              <div className="trk-format-chips" aria-hidden="true">
                <span className="trk-ref mono">CSV</span>
                <span className="trk-ref mono">XLSX</span>
                <span className="trk-ref mono">PDF</span>
              </div>
            </div>

            <label
              className={`trk-upload-box ${dragActive ? 'is-drag' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0] || null;
                if (f) handleFilePick(f);
              }}
            >
              <span className="trk-upload-ico">
                <Upload size={18} />
              </span>
              <strong>{impFile ? impFile.filename : '将报告拖到此处或点击选择'}</strong>
              <span>Google Ads、Meta Ads、TikTok Ads、Microsoft Ads、GA4 或自定义表格（最大 10 MB）。</span>
              <input
                disabled={impBusy}
                type="file"
                accept=".csv,.xlsx,.pdf,.txt"
                style={{ display: 'none' }}
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              />
            </label>

            {impPreview && (
              <div className="trk-preview-box">
                <div className="trk-panel-head">
                  <div>
                    <h3>预览：{impPreview.filename}</h3>
                    <p>
                      平台：<b>{PROVIDER_LABELS[impPreview.platform] || impPreview.platform}</b> · 粒度：<b>{impPreview.granularity}</b> · 期间：{' '}
                      <b>{impPreview.periodStart ? `${impPreview.periodStart} 至 ${impPreview.periodEnd}` : '未填写'}</b> · 币种：<b>{impPreview.currency}</b>
                    </p>
                  </div>
                  <div className="trk-inline-actions">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setImpFile(null);
                        setImpPreview(null);
                      }}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="btn btn-acao"
                      disabled={impBusy || !impPreview.stats.validRows || (impPreview.requiresHumanReview && !reviewedPdf)}
                      onClick={commitImport}
                    >
                      {impBusy ? '导入中…' : `确认（${impPreview.stats.validRows} 条有效）`}
                    </button>
                  </div>
                </div>

                {impPreview.requiresHumanReview && (
                  <label className="trk-check-row">
                    <input type="checkbox" checked={reviewedPdf} onChange={(e) => setReviewedPdf(e.target.checked)} /> 我已对照原始 PDF 核对了提取的数值。
                  </label>
                )}

                <details className="trk-mapping">
                  <summary>检查报告列</summary>
                  <div className="sys-form-grid">
                    <label>
                      平台
                      <select disabled={impBusy} value={impPreview.platform} onChange={(e) => reviseMapping(impPreview.mapping, e.target.value)}>
                        <option value="other">其他平台</option>
                        {Object.entries(PROVIDER_LABELS).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      应用已保存模板
                      <select
                        disabled={impBusy}
                        value=""
                        onChange={(e) => {
                          const template = data.mappingTemplates.find((t: any) => t.id === e.target.value);
                          if (template) reviseMapping(JSON.parse(template.mapping_json), template.platform);
                        }}
                      >
                        <option value="">请选择模板</option>
                        {(data?.mappingTemplates || []).map((t: any) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="sys-form-grid">
                    {Object.entries({
                      campaign: '活动',
                      date: '日期',
                      spend: '花费',
                      clicks: '点击',
                      impressions: '展示',
                      conversions: '转化',
                      reported_revenue: '平台报告收入',
                      currency: '币种',
                      ad_group: '广告组',
                      ad: '广告',
                      keyword: '关键词',
                      search_term: '搜索词',
                    }).map(([field, label]) => (
                      <label key={field}>
                        {label}
                        <select
                          disabled={impBusy}
                          value={impPreview.mapping[field] || ''}
                          onChange={(e) => reviseMapping({ ...impPreview.mapping, [field]: e.target.value })}
                        >
                          <option value="">忽略</option>
                          {impPreview.headers.map((h: string) => (
                            <option key={h}>{h}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <form
                    className="cli360-task-form"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await fetch('/api/tracking/v3/import-templates', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: mappingName, platform: impPreview.platform, mapping: impPreview.mapping }),
                      });
                      if (!r.ok) return toast('保存模板失败。');
                      setMappingName('');
                      await load();
                      toast('列模板已保存。');
                    }}
                  >
                    <input aria-label="模板名称" placeholder="列模板名称" required value={mappingName} onChange={(e) => setMappingName(e.target.value)} />
                    <button type="submit" className="btn">
                      保存模板
                    </button>
                  </form>
                </details>

                {impPreview.warnings?.length > 0 && (
                  <div className="trk-note">
                    {impPreview.warnings.map((w: string, i: number) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}

                <div className="trk-tbl-sub">
                  有效：<b className="mono">{impPreview.stats.validRows}</b> · 无效：<b className="mono">{impPreview.stats.invalidRows}</b> · 忽略的合计：{' '}
                  <b className="mono">{impPreview.stats.skippedTotals}</b> · 重复：<b className="mono">{impPreview.stats.duplicateRows}</b> · 总花费：{' '}
                  <b className="mono">{money(impPreview.stats.totalSpend, impPreview.currency)}</b>
                </div>

                <div className="trk-table-wrap">
                  <table className="trk-tbl">
                    <thead>
                      <tr>
                        <th>活动</th>
                        <th>日期</th>
                        <th>维度</th>
                        <th className="r">花费</th>
                        <th className="r">点击</th>
                        <th className="r">转化</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(impPreview.previewRows || []).slice(0, 8).map((r: any, idx: number) => (
                        <tr key={idx}>
                          <td>{r.campaign}</td>
                          <td className="mono">{r.date || '汇总'}</td>
                          <td>{r.searchTerm || r.keyword || r.ad || r.adGroup || '—'}</td>
                          <td className="r mono">{money(r.spend, r.currency)}</td>
                          <td className="r mono">{r.clicks}</td>
                          <td className="r mono">{r.conversions}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="trk-panel">
            <div className="trk-panel-head">
              <div>
                <h3>导入历史（{(data?.imports || []).length}）</h3>
                <p>可撤销任意导入而不删除其他来源的数据，或直接在 Consulta 中分析。</p>
              </div>
            </div>
            {!(data?.imports || []).length ? (
              <p className="cli-d-muted">尚未导入任何报告。</p>
            ) : (
              <div className="trk-flat-list">
                {(data?.imports || []).map((imp: any) => (
                  <div key={imp.id} className="trk-flat-item">
                    <div className="trk-flat-main">
                      <strong>{imp.filename}</strong>
                      <span>
                        {PROVIDER_LABELS[imp.platform] || imp.platform} · {imp.period_start} 至 {imp.period_end} · {imp.valid_rows} 行 · <b>{imp.status}</b>
                      </span>
                    </div>
                    <div className="trk-inline-actions">
                      <button
                        type="button"
                        className="btn btn-quieto"
                        onClick={() => askConsult(`请将导入的报告 ${imp.id}“${imp.filename}”（${imp.platform}）与我在 CRM 中的真实销售进行对比。`)}
                      >
                        <Bot size={13} /> 分析
                      </button>
                      {imp.status === 'committed' && (
                        <button type="button" className="btn" onClick={() => revertImport(imp.id)}>
                          <RotateCcw size={13} /> 撤销
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* === ABA 6: INSTALAÇÃO GUIADA EM 3 PASSOS (FORMULÁRIOS RECOLHIDOS POR PADRÃO) === */}
      {sub === 'instalacao' && (
        <section className="trk-panel trk-setup">
          {/* Passo 01: Endereço público HTTPS & WhatsApp */}
          <div className="trk-setup-step">
            <div className="trk-setup-n mono">01</div>
            <div className="trk-setup-body trk-setup-full">
              <div className="trk-panel-head trk-w100">
                <div>
                  <h3>公共 HTTPS 采集器与 WhatsApp</h3>
                  <p>
                    当前地址：<b className="mono">{cfgForm.publicBaseUrl || '本地（待配置 HTTPS）'}</b> · WhatsApp：{' '}
                    <b className="mono">{cfgForm.waNumber || '未配置'}</b>
                  </p>
                </div>
                <button type="button" className="btn" onClick={() => setShowPublicCfgForm((v) => !v)}>
                  <Settings2 size={14} /> {showPublicCfgForm ? '关闭' : '配置'}
                </button>
              </div>

              {showPublicCfgForm && (
                <form
                  className="proposal-fields trk-inline-form trk-w100"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const saved = await fetch('/api/tracking/config', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(cfgForm),
                    });
                    if (!saved.ok) return toast((await saved.json()).error);
                    toast('公共配置已保存。');
                    setShowPublicCfgForm(false);
                    await load();
                  }}
                >
                  <div className="sys-form-grid">
                    <label>
                      公共采集器 HTTPS 地址
                      <input
                        className="input mono"
                        value={cfgForm.publicBaseUrl}
                        onChange={(e) => setCfgForm({ ...cfgForm, publicBaseUrl: e.target.value })}
                        placeholder="https://track.example.com"
                      />
                    </label>
                    <label>
                      重定向目标 WhatsApp
                      <input
                        className="input mono"
                        value={cfgForm.waNumber}
                        onChange={(e) => setCfgForm({ ...cfgForm, waNumber: e.target.value })}
                        placeholder="13800000000"
                      />
                    </label>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-acao">
                      保存公共地址
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Passo 02: Sites e Snippet do SDK Universal */}
          <div className="trk-setup-step">
            <div className="trk-setup-n mono">02</div>
            <div className="trk-setup-body trk-setup-full">
              <div className="trk-panel-head trk-w100">
                <div>
                  <h3>站点与通用 SDK（{(health?.sites || []).length}）</h3>
                  <p>每个站点获得独立的公钥，绝不会授予 CRM 管理权限。</p>
                </div>
                <button type="button" className="btn btn-acao" onClick={() => setShowNewSiteForm((v) => !v)}>
                  <Plus size={14} /> {showNewSiteForm ? '取消' : '登记站点'}
                </button>
              </div>

              {showNewSiteForm && (
                <form
                  className="cli360-task-form trk-w100"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await fetch('/api/tracking/v3/sites', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(siteForm),
                    });
                    const out = await r.json();
                    if (!r.ok || !out.ok) return toast(out.error || '登记站点失败。');
                    setSiteForm({ name: '', domain: '' });
                    setShowNewSiteForm(false);
                    toast('站点已登记。');
                    await load();
                  }}
                >
                  <input className="input" required placeholder="名称（例如：主站）" value={siteForm.name} onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} />
                  <input
                    className="input"
                    required
                    placeholder="域名（例如：example.com）"
                    value={siteForm.domain}
                    onChange={(e) => setSiteForm({ ...siteForm, domain: e.target.value })}
                  />
                  <button type="submit" className="btn btn-acao">
                    保存站点
                  </button>
                </form>
              )}

              {(health?.sites || []).length === 0 ? (
                <p className="cli-d-muted">尚未登记站点。点击“登记站点”生成 SDK 代码片段。</p>
              ) : (
                <div className="trk-flat-list trk-w100">
                  {(health?.sites || []).map((s: any) => {
                    const snippet = `<script async src="${comUnidade(`${basePublic}/t/sdk.js?key=${s.public_key}`)}"></script>`;
                    return (
                      <div key={s.id} className="trk-site-row">
                        <div className="trk-flat-item">
                          <div className="trk-flat-main">
                            <strong>{s.name}</strong>
                            <span className="mono">
                              {s.domain} · 密钥 {s.public_key}
                            </span>
                          </div>
                          <div className="trk-inline-actions">
                            <button type="button" className="btn" onClick={() => fireSandboxTest(s.public_key)}>
                              <Activity size={13} /> 隔离测试
                            </button>
                            <button type="button" className="btn" onClick={() => copyText(snippet, s.id)}>
                              {copiedKey === s.id ? <Check size={13} /> : <Copy size={13} />} 复制 SDK
                            </button>
                          </div>
                        </div>
                        <div className="trk-code">
                          <code className="mono">{snippet}</code>
                        </div>
                        {Boolean(s.consent_mode) && (
                          <p className="trk-setup-hint">
                            站点用户同意后，使用 <code>window.__ZAPFLOW_CONSENT__ = true; window.ZapFlowTrack?.grantConsent()</code> 开启采集。
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {testResult && <p className="trk-setup-hint">{testResult}</p>}
            </div>
          </div>

          {/* Passo 03: Diagnóstico & Eventos Recebidos */}
          <div className="trk-setup-step">
            <div className="trk-setup-n mono">03</div>
            <div className="trk-setup-body trk-setup-full">
              <div className="trk-panel-head trk-w100">
                <div>
                  <h3>诊断与已接收事件（{recentEvents.length}）</h3>
                  <p>测试事件隔离在沙箱中，不会影响生产数据。</p>
                </div>
                <button type="button" className="btn" onClick={() => fireSandboxTest('zf_public')}>
                  <Send size={13} /> 发送测试
                </button>
              </div>

              {health?.alerts?.length > 0 && (
                <ul className="trk-diag-alerts trk-w100">
                  {health.alerts.map((a: string, i: number) => (
                    <li key={i}>
                      <span className="trk-diag-dot" aria-hidden="true" />
                      <span>{a}</span>
                    </li>
                  ))}
                </ul>
              )}

              {recentEvents.length === 0 ? (
                <p className="cli-d-muted">SDK 尚未收到任何事件。点击“发送测试”验证采集器。</p>
              ) : (
                <div className="trk-flat-list trk-w100">
                  {recentEvents.slice(0, 12).map((ev: any) => (
                    <div key={ev.id} className="trk-flat-item">
                      <div className="trk-flat-main">
                        <strong>
                          {ev.event_name} {ev.is_test ? '(sandbox)' : ''}
                        </strong>
                        <span className="mono">
                          {ev.utm_source || '直接'} / {ev.utm_campaign || '—'} · {fmtDateTime(ev.created_at)}
                        </span>
                      </div>
                      <span className="selo">{ev.contact_id ? '已识别' : '匿名'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {createMode && renderCreateDrawer()}
    </div>
  );
}
