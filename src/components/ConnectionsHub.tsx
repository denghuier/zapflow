import { NumerosWhatsApp } from './NumerosWhatsApp';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Store,
  Bot,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Database,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  Mail,
  MessageSquare,
  Mic,
  Plug,
  Plus,
  QrCode,
  RefreshCw,
  Rocket,
  Shield,
  Sliders,
  Sparkles,
  Target,
  Trash2,
  User,
  Users,
  Volume2,
  Wallet,
  X,
} from 'lucide-react';
import { RegrasDeTrabalho } from './RegrasDeTrabalho';
import { AjustesDaUnidade } from './AjustesDaUnidade';
import { Construtor } from './Construtor';
import type { BootstrapData } from '../types';
import { AudioWave, EnergyBar, RingGauge, SegmentBlocks } from './BentoWidgets';
import { ThemeSettingsTab } from './ThemeSettingsTab';
import { GoogleCalendarConnectionPanel } from './GoogleCalendarConnectionPanel';
import { emitZapFlowSync } from '../lib/liveSync';
import { copyToClipboard } from '../lib/clipboard';

export type SystemSubTab = 'provedores' | 'unidade' | 'chaves' | 'configuracoes' | 'regras' | 'construtor' | 'travas' | 'tema';

type FieldDef = {
  id: string;
  rotulo: string;
  secreto?: boolean;
  tipo?: 'texto' | 'url' | 'email' | 'booleano' | 'lista';
  dica?: string;
  exemplo?: string;
  opcional?: boolean;
  sugestoes?: string[];
};

type ProviderDef = {
  id: string;
  nome: string;
  resumo: string;
  nativo?: boolean;
  oficial?: boolean;
  recomendado?: boolean;
  naoOficial?: boolean;
  riscoBan?: boolean;
  badge?: string;
  ondePegar?: { texto: string; link: string };
  campos: FieldDef[];
};

type GroupDef = {
  id: string;
  nome: string;
  pergunta: string;
  multiplo: boolean;
  provedores: ProviderDef[];
};

type GroupSummary = {
  ativo: string | null;
  provedores: Record<string, Record<string, { preenchido: boolean; mostra: string }>>;
};

type ApiKeyRow = {
  id: string;
  name: string;
  prefix: string;
  active: number;
  last_used_at: string | null;
  created_at: string;
};

type ApiRouteItem = {
  area: string;
  method: string;
  path: string;
  summary: string;
};

type OperatorItem = {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar?: string;
  createdAt: string;
};

type SystemConfig = {
  operatorName: string;
  operatorEmail: string;
  operatorRole?: string;
  operatorPhone?: string;
  operatorBio?: string;
  operatorAvatar?: string;
  systemName: string;
  appUrl: string;
  proposalValidityDays: number;
  defaultNiche: string;
  operators: OperatorItem[];
};

type ApiHealthSummary = {
  total: number;
  verified: number;
  attentionCount: number;
  checkedAt: string | null;
  attentionItems: { id: string; name: string; category: string; healthStatus: string; validationNote: string }[];
};

type GuardrailsState = {
  pausa: { ligado: boolean };
  modoTeste: { ligado: boolean; numeros: string[] };
  limiteDia: { ligado: boolean; valor: number };
  espacamento: { ligado: boolean; minSeg: number; maxSeg: number };
  horario: { ligado: boolean; inicio: string; fim: string; dias: number[] };
  iaPorConversa: { ligado: boolean; valor: number };
  iaPorDia: { ligado: boolean; valor: number };
  iaAtraso: { ligado: boolean; minSeg: number; maxSeg: number };
  teto: { ligado: boolean; valorReais: number };
};

// Padrões da empresa (server/padroes.mjs): por grupo, a unidade herda ou usa a própria.
export const GRUPOS_HERDAVEIS = ['ia', 'voz', 'transcricao', 'checkout', 'email', 'midia', 'apis_externas'];
type InfoHeranca = { modo: 'herdar' | 'propria'; travado: boolean; padrao: string | null; propria: string | null };
type VisaoHeranca = {
  empresaId: string | null;
  empresaNome: string;
  variasUnidades: boolean;
  naCentral: boolean;
  podeEmpresa: boolean;
  grupos: Record<string, InfoHeranca>;
};

export function abrirConexoesNaCentral() {
  sessionStorage.setItem('zf-central-aba', 'conexoes');
  window.dispatchEvent(new Event('zapflow:abrir-central'));
}

type Props = {
  /** Editando o padrão de uma empresa (Central › Conexões): só os grupos herdáveis, sem as outras abas. */
  nivelEmpresa?: string;
  onPadraoSalvo?: () => void;
  subTab: SystemSubTab;
  onSubTabChange: (next: SystemSubTab) => void;
  initialGroup?: string;
  data: BootstrapData;
  mcpSnippet: string;
  refreshBootstrap: () => Promise<void>;
  onOpenOnboarding: () => void;
  onToast: (msg: string) => void;
};

const GROUP_ICONS: Record<string, React.ReactNode> = {
  ia: <Sparkles size={17} />,
  whatsapp: <MessageSquare size={17} />,
  agenda: <Calendar size={17} />,
  midia: <Target size={17} />,
  checkout: <CreditCard size={17} />,
  voz: <Volume2 size={17} />,
  transcricao: <Mic size={17} />,
  email: <Mail size={17} />,
  apis_externas: <Globe size={17} />,
  mcp: <Plug size={17} />,
};

const GROUP_ORDER = ['ia', 'whatsapp', 'agenda', 'midia', 'checkout', 'voz', 'transcricao', 'email', 'apis_externas', 'mcp'];

const PROVIDER_MONOGRAM: Record<string, string> = {
  baileys: 'WA',
  evolution: 'Ev',
  meta: 'Me',
  zapi: 'ZA',
  anthropic: 'Cl',
  openai: 'AI',
  gemini: 'Ge',
  grok: 'xA',
  deepseek: 'DS',
  openrouter: 'OR',
  ollama: '</>',
  builtin: 'BR',
  elevenlabs: '11',
  voicestudio: 'VS',
  groq: 'gq',
  deepgram: 'DG',
  pix_manual: 'Pix',
  mercadopago: 'MP',
  stripe: 'St',
  asaas: 'As',
  resend: 'Re',
  google_calendar: 'GC',
  datajud_cnj: 'DJ',
  webhook_padrao: 'WH',
  mcp_local: 'MCP',
};

const DAYS_PT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ZF';
  return (parts[0][0] + (parts[1]?.[0] || parts[0][1] || '')).toUpperCase();
}

function formatDateShort(iso: string | null) {
  if (!iso) return '从未使用';
  try {
    return new Date(iso).toLocaleDateString('zh-CN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export function ConnectionsHub({
  nivelEmpresa,
  onPadraoSalvo,
  subTab,
  onSubTabChange,
  initialGroup,
  data,
  mcpSnippet,
  refreshBootstrap,
  onOpenOnboarding,
  onToast,
}: Props) {
  // Connections state
  const [groups, setGroups] = useState<GroupDef[]>([]);
  const [resumo, setResumo] = useState<Record<string, GroupSummary>>({});
  const [webhooks, setWebhooks] = useState<Record<string, string[]>>({});
  const [selectedGroupId, setSelectedGroupId] = useState<string>(initialGroup || (nivelEmpresa ? 'ia' : 'whatsapp'));
  const nivelQ = nivelEmpresa ? `?nivel=empresa&empresa=${encodeURIComponent(nivelEmpresa)}` : '';
  const [heranca, setHeranca] = useState<VisaoHeranca | null>(null);
  const carregarHeranca = useCallback(async () => {
    if (nivelEmpresa) return;
    try {
      const r = await fetch('/api/padroes/unidade');
      const out = await r.json();
      if (out.ok) setHeranca(out);
    } catch {
      /* sem herança: tudo é da unidade */
    }
  }, [nivelEmpresa]);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [configOpen, setConfigOpen] = useState(false);
  const [fieldValues, setFieldValues] = useState<Record<string, string | boolean>>({});
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmRemoveProvider, setConfirmRemoveProvider] = useState(false);

  // API keys state
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [apiBase, setApiBase] = useState('');
  const [apiRoutes, setApiRoutes] = useState<ApiRouteItem[]>([]);
  const [agentPrompt, setAgentPrompt] = useState('');
  const [newKeyDrawer, setNewKeyDrawer] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [createdKeyOnce, setCreatedKeyOnce] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [selectedApiArea, setSelectedApiArea] = useState<string | null>(null);

  // System config state
  const [sysConfig, setSysConfig] = useState<SystemConfig | null>(null);
  const [dbInfo, setDbInfo] = useState<{ engine: string; path: string }>({ engine: '本地 SQLite', path: 'data/crm.sqlite' });
  const [openConfigSection, setOpenConfigSection] = useState<string | null>(null);
  const [cfgDraft, setCfgDraft] = useState<Partial<SystemConfig>>({});
  const [newOpDrawer, setNewOpDrawer] = useState(false);
  const [newOp, setNewOp] = useState({ name: '', email: '', role: 'operador' });
  const [confirmRemoveOpId, setConfirmRemoveOpId] = useState<string | null>(null);

  // Guardrails state
  const [guardrails, setGuardrails] = useState<GuardrailsState | null>(null);
  const [guardMetrics, setGuardMetrics] = useState<{ sentToday: number; aiToday: number }>({ sentToday: 0, aiToday: 0 });
  const [editingGuardId, setEditingGuardId] = useState<string | null>(null);
  const [guardDraft, setGuardDraft] = useState<Record<string, unknown>>({});

  // API health & profile photo upload
  const [apiHealth, setApiHealth] = useState<ApiHealthSummary | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // URL do webhook com o token secreto (sem o token o servidor recusa a mensagem).
  const [webhookUrl, setWebhookUrl] = useState('');
  useEffect(() => {
    fetch('/api/whatsapp/webhook-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => info?.token && setWebhookUrl(`${window.location.origin}${info.path}${info.path.includes('?') ? '&' : '?'}token=${info.token}`))
      .catch(() => {});
  }, []);

  // Abre no grupo pedido uma vez (quando o pedido muda), e não a cada recarga da lista.
  const grupoInicialAplicado = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!initialGroup || grupoInicialAplicado.current === initialGroup) return;
    if (groups.some((g) => g.id === initialGroup)) {
      grupoInicialAplicado.current = initialGroup;
      setSelectedGroupId(initialGroup);
    }
  }, [initialGroup, groups]);

  const loadConnections = useCallback(async () => {
    const r = await fetch(`/api/system/connections${nivelQ}`);
    const out = await r.json();
    if (out.ok) {
      const sorted = [...(out.groups || [])].filter((g: GroupDef) => !nivelEmpresa || GRUPOS_HERDAVEIS.includes(g.id)).sort(
        (a: GroupDef, b: GroupDef) =>
          (GROUP_ORDER.indexOf(a.id) === -1 ? 99 : GROUP_ORDER.indexOf(a.id)) -
          (GROUP_ORDER.indexOf(b.id) === -1 ? 99 : GROUP_ORDER.indexOf(b.id))
      );
      setGroups(sorted);
      setResumo(out.resumo || {});
      setWebhooks(out.webhooks || {});
    }
  }, [nivelQ, nivelEmpresa]);

  const loadApiHealth = useCallback(async () => {
    try {
      const r = await fetch('/api/system/apis/health');
      const out = await r.json();
      if (out.ok) setApiHealth(out);
    } catch {
      /* ignore */
    }
  }, []);

  const loadKeys = useCallback(async () => {
    const r = await fetch('/api/system/keys');
    const out = await r.json();
    if (out.ok) {
      setKeys(out.keys || []);
      setApiBase(out.base || '');
      setApiRoutes(out.routes || []);
      setAgentPrompt(out.prompt || '');
    }
  }, []);

  const loadSystemConfig = useCallback(async () => {
    const r = await fetch('/api/system/config');
    const out = await r.json();
    if (out.ok) {
      setSysConfig(out.config);
      setCfgDraft(out.config);
      if (out.database) setDbInfo(out.database);
    }
  }, []);

  const loadGuardrails = useCallback(async () => {
    const r = await fetch('/api/system/guardrails');
    const out = await r.json();
    if (out.ok) {
      setGuardrails(out.guardrails);
      setGuardMetrics(out.metrics || { sentToday: 0, aiToday: 0 });
    }
  }, []);

  useEffect(() => {
    loadConnections();
    void carregarHeranca();
    if (nivelEmpresa) return;
    loadKeys();
    loadSystemConfig();
    loadGuardrails();
    loadApiHealth();
  }, [loadConnections, carregarHeranca, nivelEmpresa, loadKeys, loadSystemConfig, loadGuardrails, loadApiHealth]);

  const activeGroup = useMemo(() => groups.find((g) => g.id === selectedGroupId) || groups[0] || null, [groups, selectedGroupId]);
  const groupSummary = activeGroup ? resumo[activeGroup.id] || { ativo: null, provedores: {} } : { ativo: null, provedores: {} };

  useEffect(() => {
    if (!activeGroup) return;
    const exists = activeGroup.provedores.some((p) => p.id === selectedProviderId);
    if (!exists) {
      setSelectedProviderId(groupSummary.ativo || activeGroup.provedores[0]?.id || '');
    }
  }, [activeGroup, groupSummary.ativo, selectedProviderId]);

  const activeProvider = useMemo(
    () => activeGroup?.provedores.find((p) => p.id === selectedProviderId) || activeGroup?.provedores[0] || null,
    [activeGroup, selectedProviderId]
  );

  useEffect(() => {
    setConfigOpen(false);
    setTestResult(null);
    setConfirmRemoveProvider(false);
    setError('');
    if (!activeProvider || !activeGroup) return;
    const saved = resumo[activeGroup.id]?.provedores?.[activeProvider.id];
    const next: Record<string, string | boolean> = {};
    for (const c of activeProvider.campos) {
      if (c.tipo === 'booleano') next[c.id] = saved?.[c.id]?.mostra === 'true';
      else if (c.secreto) next[c.id] = '';
      else next[c.id] = saved?.[c.id]?.mostra || '';
    }
    setFieldValues(next);
  }, [activeGroup, activeProvider, resumo]);

  const copyText = async (text: string, label: string) => {
    onToast((await copyToClipboard(text)) ? `${label} 已复制` : '无法复制');
  };

  // --- Connection Actions ---
  const saveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !activeProvider || busy) return;
    setBusy(true); setError(''); setTestResult(null);
    try {
      const r = await fetch(`/api/system/connections/${activeGroup.id}/${activeProvider.id}${nivelQ}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: fieldValues, activate: true }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '保存失败。');
      setResumo(out.resumo || {});
      setConfigOpen(false);
      await refreshBootstrap();
      onPadraoSalvo?.();
      onToast(nivelEmpresa ? `${activeProvider.nome} 已设为企业的默认配置` : `${activeProvider.nome} 已保存并启用`);
      // Auto-test right after saving
      const tr = await fetch(`/api/system/connections/${activeGroup.id}/${activeProvider.id}/test${nivelQ}`, { method: 'POST' });
      const tout = await tr.json();
      setTestResult({ ok: Boolean(tout.ok), text: tout.ok ? tout.message : tout.error });
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存连接失败。');
    } finally {
      setBusy(false);
    }
  };

  const activateProvider = async () => {
    if (!activeGroup || !activeProvider || busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/system/connections/${activeGroup.id}/${activeProvider.id}/activate${nivelQ}`, { method: 'POST' });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '启用失败。');
      setResumo(out.resumo || {});
      await refreshBootstrap();
      onPadraoSalvo?.();
      onToast(nivelEmpresa ? `${activeProvider.nome} 已设为企业的默认配置` : `${activeProvider.nome} 现已启用`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '启用失败。');
    } finally {
      setBusy(false);
    }
  };

  const testProvider = async () => {
    if (!activeGroup || !activeProvider || busy) return;
    setBusy(true); setError(''); setTestResult(null);
    try {
      const r = await fetch(`/api/system/connections/${activeGroup.id}/${activeProvider.id}/test${nivelQ}`, { method: 'POST' });
      const out = await r.json();
      setTestResult({ ok: Boolean(out.ok), text: out.ok ? out.message : out.error });
    } catch {
      setTestResult({ ok: false, text: '测试时发生网络错误。' });
    } finally {
      setBusy(false);
    }
  };

  const removeProvider = async () => {
    if (!activeGroup || !activeProvider || busy) return;
    if (!confirmRemoveProvider) {
      setConfirmRemoveProvider(true);
      return;
    }
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/system/connections/${activeGroup.id}/${activeProvider.id}${nivelQ}`, { method: 'DELETE' });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '删除失败。');
      setResumo(out.resumo || {});
      setConfirmRemoveProvider(false);
      setConfigOpen(false);
      await refreshBootstrap();
      onPadraoSalvo?.();
      onToast(`${activeProvider.nome} 的密钥已删除`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除失败。');
    } finally {
      setBusy(false);
    }
  };

  // --- API Keys Actions ---
  const createKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/system/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newKeyName.trim() }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '无法创建密钥。');
      setCreatedKeyOnce(out.key);
      setNewKeyName('');
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建密钥失败。');
    } finally {
      setBusy(false);
    }
  };

  const revokeKey = async (id: string) => {
    if (confirmRevokeId !== id) {
      setConfirmRevokeId(id);
      return;
    }
    setBusy(true);
    try {
      await fetch(`/api/system/keys/${id}/revoke`, { method: 'POST' });
      setConfirmRevokeId(null);
      await loadKeys();
      onToast('密钥已撤销');
    } finally {
      setBusy(false);
    }
  };

  // --- System Config Actions ---
  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/system/config', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfgDraft),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '无法保存。');
      setSysConfig(out.config);
      setCfgDraft(out.config);
      setOpenConfigSection(null);
      await refreshBootstrap();
      emitZapFlowSync(['system']);
      onToast('设置已保存');
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败。');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarFile = async (file: File) => {
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('格式无效。请使用 PNG、JPEG 或 WebP。');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('图片过大，最大限制为 2 MB。');
      return;
    }
    setAvatarBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('读取图片文件失败。'));
        reader.readAsDataURL(file);
      });
      const r = await fetch('/api/system/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '无法更新照片。');
      setSysConfig(out.config);
      setCfgDraft(out.config);
      await refreshBootstrap();
      emitZapFlowSync(['system']);
      onToast('头像已更新');
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传照片失败。');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setError('');
    try {
      const r = await fetch('/api/system/profile/avatar', { method: 'DELETE' });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '无法移除照片。');
      setSysConfig(out.config);
      setCfgDraft(out.config);
      await refreshBootstrap();
      emitZapFlowSync(['system']);
      onToast('头像已移除');
    } catch (err) {
      setError(err instanceof Error ? err.message : '移除照片失败。');
    } finally {
      setAvatarBusy(false);
    }
  };

  const addOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOp.name.trim() || !newOp.email.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/system/operators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newOp),
      });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '无法添加。');
      setSysConfig(out.config);
      setNewOp({ name: '', email: '', role: 'operador' });
      setNewOpDrawer(false);
      onToast('操作员已添加');
    } catch (err) {
      setError(err instanceof Error ? err.message : '添加失败。');
    } finally {
      setBusy(false);
    }
  };

  const removeOperator = async (id: string) => {
    if (confirmRemoveOpId !== id) {
      setConfirmRemoveOpId(id);
      return;
    }
    setBusy(true);
    try {
      const r = await fetch(`/api/system/operators/${id}`, { method: 'DELETE' });
      const out = await r.json();
      if (out.ok) {
        setSysConfig(out.config);
        setConfirmRemoveOpId(null);
        onToast('操作员已移除');
      }
    } finally {
      setBusy(false);
    }
  };

  // --- Guardrails Actions ---
  const toggleGuardrail = async (id: keyof GuardrailsState) => {
    if (!guardrails || busy) return;
    setBusy(true);
    try {
      const nextVal = !guardrails[id].ligado;
      const r = await fetch(`/api/system/guardrails/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ligado: nextVal }),
      });
      const out = await r.json();
      if (out.ok) {
        setGuardrails(out.guardrails);
        onToast(nextVal ? '限制已开启' : '限制已关闭');
      }
    } finally {
      setBusy(false);
    }
  };

  const saveGuardrailPatch = async (id: keyof GuardrailsState, patch: Record<string, unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/system/guardrails/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const out = await r.json();
      if (out.ok) {
        setGuardrails(out.guardrails);
        setEditingGuardId(null);
        onToast('限制已更新');
      }
    } finally {
      setBusy(false);
    }
  };

  const apiAreas = useMemo(() => [...new Set(apiRoutes.map((r) => r.area))], [apiRoutes]);
  const activeGuardCount = useMemo(() => (guardrails ? Object.values(guardrails).filter((g) => g.ligado).length : 0), [guardrails]);
  const connectedGroupsCount = useMemo(() => groups.filter((g) => Boolean(resumo[g.id]?.ativo)).length, [groups, resumo]);
  const activeKeysCount = useMemo(() => keys.filter((k) => Boolean(k.active)).length, [keys]);

  const savedCurrent = activeGroup && activeProvider ? resumo[activeGroup.id]?.provedores?.[activeProvider.id] : undefined;

  // Herança: só aparece quando a empresa tem mais de uma unidade ou já tem padrão para o grupo.
  const infoDe = (gid: string) => (!nivelEmpresa && heranca ? heranca.grupos[gid] : undefined);
  const herdaDaEmpresa = (gid: string) => Boolean(infoDe(gid)?.modo === 'herdar' && infoDe(gid)?.padrao);
  const infoGrupo = activeGroup ? infoDe(activeGroup.id) : undefined;
  const herdando = activeGroup ? herdaDaEmpresa(activeGroup.id) : false;
  const nomeDoProvedor = (gid: string, pid: string | null) => groups.find((g) => g.id === gid)?.provedores.find((p) => p.id === pid)?.nome || pid || '';
  const mudarModo = async (modo: 'herdar' | 'propria') => {
    if (!activeGroup || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/padroes/unidade/modo', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grupo: activeGroup.id, modo }) });
      const out = await r.json();
      if (!r.ok || !out.ok) throw new Error(out.error || '无法切换。');
      setHeranca(out);
      await loadConnections();
      await refreshBootstrap();
      onToast(modo === 'herdar' ? `${activeGroup.nome}：此门店将恢复使用企业默认配置` : `${activeGroup.nome}：此门店将使用独立配置`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '无法切换。');
    } finally {
      setBusy(false);
    }
  };
  const linkCentral = heranca?.podeEmpresa && heranca.naCentral && (
    <button type="button" className="btn rdt-mini" onClick={abrirConexoesNaCentral}>
      在中心设置默认
    </button>
  );
  const faixaHeranca =
    activeGroup && infoGrupo && GRUPOS_HERDAVEIS.includes(activeGroup.id) && (infoGrupo.padrao || heranca?.variasUnidades) ? (
      <div className={`sys-heranca ${herdando ? 'herda' : ''}`} role="status">
        <span className="sys-heranca-ic">{herdando ? <Building2 size={16} /> : <Store size={16} />}</span>
        <span className="sys-heranca-txt">
          {herdando ? (
            <>
              此门店使用企业默认配置{heranca?.empresaNome ? ` ${heranca.empresaNome}` : ''}：<strong>{nomeDoProvedor(activeGroup.id, infoGrupo.padrao)}</strong>。
              {infoGrupo.travado ? ' 企业已锁定：所有门店均使用此配置。' : ' 默认配置由企业统一修改。'}
            </>
          ) : infoGrupo.padrao ? (
            <>
              此门店使用独立配置。企业默认配置为 <strong>{nomeDoProvedor(activeGroup.id, infoGrupo.padrao)}</strong>。
            </>
          ) : (
            <>企业尚未为 {activeGroup.nome} 设置默认配置。您在此配置的内容仅对此门店生效。</>
          )}
        </span>
        <span className="sys-heranca-acoes">
          {herdando && !infoGrupo.travado && (
            <button type="button" className="btn rdt-mini" disabled={busy} onClick={() => mudarModo('propria')}>
              使用独立配置
            </button>
          )}
          {!herdando && infoGrupo.padrao && (
            <button type="button" className="btn rdt-mini" disabled={busy} onClick={() => mudarModo('herdar')}>
              恢复默认配置
            </button>
          )}
          {linkCentral}
        </span>
      </div>
    ) : null;
  const isCurrentActive = Boolean(activeGroup && activeProvider && groupSummary.ativo === activeProvider.id);

  return (
    <div className={`miolo sys-hub ${nivelEmpresa ? 'sys-hub-empresa' : ''}`}>
      {!nivelEmpresa && (
      <div className="toolbar-linha sys-toolbar">
        <div className="segmentado" role="tablist" aria-label="系统模块">
          <button type="button" role="tab" aria-selected={subTab === 'provedores'} className={subTab === 'provedores' ? 'active' : ''} onClick={() => onSubTabChange('provedores')}>
            连接
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'unidade'} className={subTab === 'unidade' ? 'active' : ''} onClick={() => onSubTabChange('unidade')}>
            此门店
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'chaves'} className={subTab === 'chaves' ? 'active' : ''} onClick={() => onSubTabChange('chaves')}>
            API 与密钥
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'configuracoes'} className={subTab === 'configuracoes' ? 'active' : ''} onClick={() => onSubTabChange('configuracoes')}>
            账号与系统
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'regras'} className={subTab === 'regras' ? 'active' : ''} onClick={() => onSubTabChange('regras')}>
            工作规则
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'construtor'} className={subTab === 'construtor' ? 'active' : ''} onClick={() => onSubTabChange('construtor')}>
            构建器
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'travas'} className={subTab === 'travas' ? 'active' : ''} onClick={() => onSubTabChange('travas')}>
            限制（{activeGuardCount}）
          </button>
          <button type="button" role="tab" aria-selected={subTab === 'tema'} className={subTab === 'tema' ? 'active' : ''} onClick={() => onSubTabChange('tema')}>
            主题
          </button>
        </div>
        <div className="sys-top-actions">
          <button type="button" className="btn" onClick={onOpenOnboarding}>
            <Rocket size={15} /> 快速开始
          </button>
          {subTab === 'chaves' && (
            <button type="button" className="btn btn-acao" onClick={() => { setCreatedKeyOnce(null); setNewKeyName(''); setNewKeyDrawer(true); setError(''); }}>
              <Plus size={15} /> 新建密钥
            </button>
          )}
        </div>
      </div>
      )}

      {error && <p className="proposal-error" role="alert">{error}</p>}

      {/* === SUB-ABA 1: CONEXÕES (Bento Health + 7 grupos Garimpo) === */}
      {subTab === 'provedores' && activeGroup && activeProvider && (
        <div className="sys-section">
          {!nivelEmpresa && (
          <div className="bento-grid-4">
            <article className="bento-card sys-bento-click" onClick={() => { setSelectedGroupId('whatsapp'); setSelectedProviderId(resumo.whatsapp?.ativo || 'baileys'); }}>
              <div className="bento-head">
                <div>
                  <div className="bento-title">WhatsApp</div>
                  <div className="bento-sub">{resumo.whatsapp?.ativo ? `已启用：${resumo.whatsapp.ativo}` : '等待连接'}</div>
                </div>
                <span className="bento-arrow"><ArrowUpRight size={15} /></span>
              </div>
              <div className="bento-big">{data.whatsapp.status === 'connected' ? '在线' : '离线'}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">主要渠道</span>
                <div className={`bento-switch ${data.whatsapp.status === 'connected' || Boolean(resumo.whatsapp?.ativo) ? 'on' : ''}`}>
                  <span className="bento-switch-knob" />
                </div>
              </div>
            </article>

            <article className="bento-card bento-dark-accent sys-bento-click" onClick={() => { setSelectedGroupId('voz'); setSelectedProviderId(resumo.voz?.ativo || 'builtin'); }}>
              <div className="bento-head">
                <div>
                  <div className="bento-title">语音与音频</div>
                  <div className="bento-sub">{resumo.voz?.ativo === 'builtin' || !resumo.voz?.ativo ? '免费中文神经语音' : resumo.voz.ativo}</div>
                </div>
                <span className="selo selo-ok">就绪</span>
              </div>
              <AudioWave color="var(--pastel-lilas)" />
              <div className="bento-meta-row">
                <span className="bento-meta-k">转写</span>
                <span className="bento-meta-v">{resumo.transcricao?.ativo || '可选'}</span>
              </div>
            </article>

            <article className="bento-card sys-bento-click" onClick={() => { setSelectedGroupId('ia'); setSelectedProviderId(resumo.ia?.ativo || 'anthropic'); }}>
              <div className="bento-head">
                <div>
                  <div className="bento-title">AI (BYOK)</div>
                  <div className="bento-sub">{data.aiConfig.model || '7 家服务商'}</div>
                </div>
                <span className="bento-arrow"><ArrowUpRight size={15} /></span>
              </div>
              <div className="bento-main-row">
                <div className="bento-big">{(resumo.ia?.ativo || 'OFF').toUpperCase()}</div>
                <RingGauge percent={resumo.ia?.ativo ? 100 : 0} label={resumo.ia?.ativo ? 'ON' : 'OFF'} color={resumo.ia?.ativo ? 'var(--ok)' : 'var(--alerta)'} />
              </div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">本地加密</span>
                <span className="bento-meta-v">AES-256</span>
              </div>
            </article>

            <article className="bento-card bento-lime-accent sys-bento-click" onClick={onOpenOnboarding}>
              <div className="bento-head">
                <div>
                  <div className="bento-title">准备度</div>
                  <div className="bento-sub">引导式助手</div>
                </div>
                <span className="bento-arrow"><Rocket size={15} /></span>
              </div>
              <div className="bento-big">{connectedGroupsCount}/{groups.length || 8}</div>
              <SegmentBlocks filled={Math.round((connectedGroupsCount / Math.max(1, groups.length)) * 5)} total={5} color="var(--tinta-1)" />
            </article>
          </div>
          )}

          <nav className="sys-group-grid" aria-label="连接分组">
            {groups.map((g) => {
              const sel = g.id === activeGroup.id;
              const activeId = resumo[g.id]?.ativo;
              const activeName = g.provedores.find((pp) => pp.id === activeId)?.nome;
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-current={sel ? 'page' : undefined}
                  className={`sys-group-card ${sel ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedGroupId(g.id);
                    setSelectedProviderId(resumo[g.id]?.ativo || g.provedores[0]?.id || '');
                  }}
                >
                  <span className="sys-icon-chip">{GROUP_ICONS[g.id] || <Plug size={17} />}</span>
                  <span className="sys-group-meta">
                    <strong>{g.nome}</strong>
                    <span className="sys-group-status">
                      <span className={`sys-dot ${activeId ? 'on' : 'off'}`} />
                      {activeName && herdaDaEmpresa(g.id) && <span title="企业默认配置" aria-label="企业默认配置" style={{ display: 'inline-flex' }}><Building2 size={11} /></span>}
                      <span>{activeName || '未启用'}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* WhatsApp: vários números por unidade, cada um com o próprio provedor. */}
          {faixaHeranca}
          {activeGroup.id === 'whatsapp' ? (
            <NumerosWhatsApp onToast={onToast} />
          ) : herdando ? null : (
          <>
          {activeGroup.multiplo && (
            <div className="sys-provider-grid" role="tablist" aria-label={activeGroup.pergunta}>
              {activeGroup.provedores.map((p) => {
                const sel = p.id === activeProvider.id;
                const emUso = groupSummary.ativo === p.id;
                const temSalvo = Boolean(groupSummary.provedores[p.id]);
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={sel}
                    className={`sys-provider-card ${sel ? 'active' : ''}`}
                    onClick={() => setSelectedProviderId(p.id)}
                  >
                    <span className="sys-provider-top">
                      <span className="sys-brand-tile">{PROVIDER_MONOGRAM[p.id] || p.id.slice(0, 2).toUpperCase()}</span>
                      <span style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {p.oficial && <span className="selo selo-ok">官方</span>}
                        {emUso ? (
                          <span className="selo selo-ok"><Check size={12} /> 使用中</span>
                        ) : temSalvo ? (
                          <span className="selo">已保存</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="sys-provider-body">
                      <strong>{p.nome}</strong>
                      <span>{p.resumo}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {activeGroup.id === 'apis_externas' && apiHealth && (
            <section className="sys-api-health-box">
              <div className="sys-api-health-head">
                <div>
                  <strong>公共 API 目录（{apiHealth.total}）</strong>
                  <small>
                    {apiHealth.verified} 项已通过真实数据验证 · {apiHealth.attentionCount} 项需关注外部状态（第三方不稳定/限流）
                  </small>
                </div>
                <span className="selo selo-ok mono">
                  {apiHealth.verified}/{apiHealth.total} OK
                </span>
              </div>
              {apiHealth.attentionItems.length > 0 && (
                <ul className="sys-api-health-list">
                  {apiHealth.attentionItems.map((it) => {
                    const statusPt =
                      it.healthStatus === 'rate_limited'
                        ? '外部限流'
                        : it.healthStatus === 'timeout'
                          ? '超时'
                          : it.healthStatus === 'requires_auth'
                            ? '需要凭证'
                            : '外部不稳定';
                    return (
                    <li key={it.id}>
                      <strong>{it.name}</strong>
                      <span className="selo selo-alerta" style={{ alignSelf: 'flex-start' }}>{statusPt}</span>
                      <small>{it.validationNote}</small>
                    </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          <section className="sys-detail-card">
            <div className="sys-detail-head">
              <span className="sys-brand-tile lg">{PROVIDER_MONOGRAM[activeProvider.id] || activeProvider.id.slice(0, 2).toUpperCase()}</span>
              <div className="sys-detail-info">
                <div className="sys-detail-title-row">
                  <h3>{activeProvider.nome}</h3>
                  {isCurrentActive ? (
                    <span className="selo selo-ok">已启用</span>
                  ) : savedCurrent ? (
                    <span className="selo">已保存，未启用</span>
                  ) : (
                    <span className="selo selo-alerta">未配置</span>
                  )}
                </div>
                <p>{activeProvider.resumo}</p>
                {activeProvider.ondePegar && (
                  <a href={activeProvider.ondePegar.link} target="_blank" rel="noreferrer" className="sys-ext-link">
                    获取方式：{activeProvider.ondePegar.texto} <ExternalLink size={12} />
                  </a>
                )}
              </div>
              <div className="sys-detail-actions">
                {savedCurrent && !isCurrentActive && (
                  <button type="button" className="btn btn-acao" disabled={busy} onClick={activateProvider}>
                    使用此服务
                  </button>
                )}
                {(savedCurrent || activeProvider.nativo) && (
                  <button type="button" className="btn" disabled={busy} onClick={testProvider}>
                    测试
                  </button>
                )}
              </div>
            </div>

            {testResult && (
              <div className={`sys-test-banner ${testResult.ok ? 'ok' : 'err'}`} role="status">
                {testResult.ok ? <Check size={15} /> : <X size={15} />}
                <span>{testResult.text}</span>
              </div>
            )}

            {/* Official Meta Cloud API Webhook Helper */}
            {activeGroup.id === 'whatsapp' && activeProvider.id !== 'baileys' && (
              <div className="sys-native-box">
                <div className="sys-native-row">
                  <div>
                    <strong>Webhook URL（{activeProvider.nome}）</strong>
                    <p>
                      {activeProvider.id === 'meta'
                        ? '请在 Meta for Developers 中注册此 URL（WhatsApp → 配置 → Webhook），并使用下方相同的 Verify Token。'
                        : '请将此 URL 注册为您网关中接收消息的 Webhook。'}{' '}
                      此地址包含密钥令牌：请勿公开。
                    </p>
                    <p className="mono" style={{ marginTop: 4, wordBreak: 'break-all' }}>{webhookUrl || '加载中…'}</p>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    disabled={!webhookUrl}
                    onClick={() => copyText(webhookUrl, 'Webhook URL')}
                  >
                    <Copy size={14} /> 复制 Webhook
                  </button>
                </div>
              </div>
            )}

            {/* Native Baileys QR panel */}
            {activeGroup.id === 'whatsapp' && activeProvider.id === 'baileys' && (
              <div className="sys-native-box">
                <div className="onb-wa-warn" role="note">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>Baileys 并非官方方案。</strong>
                    <p>
                      它模拟 WhatsApp Web，未获 Meta 认可。大规模群发或向陌生联系人大量自动发送消息可能会
                      <strong>导致号码被封禁</strong>。生产环境的 CRM 请使用 <strong>Meta Cloud API（官方）</strong>。
                    </p>
                  </div>
                </div>
                <div className="sys-native-row">
                  <div>
                    <strong>本地 Baileys 状态</strong>
                    <p>{data.whatsapp.connectedUser ? `已连接为 ${data.whatsapp.connectedUser.name}` : `当前状态：${data.whatsapp.status}`}</p>
                  </div>
                  <div className="sys-detail-actions">
                    <button
                      type="button"
                      className="btn btn-acao"
                      onClick={async () => {
                        await fetch('/api/whatsapp/connect', { method: 'POST' });
                        await refreshBootstrap();
                        await loadConnections();
                        onToast('正在生成 WhatsApp 二维码…');
                      }}
                    >
                      <QrCode size={15} /> 生成二维码
                    </button>
                    <button
                      type="button"
                      className="btn btn-perigo"
                      onClick={async () => {
                        await fetch('/api/whatsapp/disconnect', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ wipe: true }),
                        });
                        await refreshBootstrap();
                        await loadConnections();
                        onToast('WhatsApp 会话已关闭');
                      }}
                    >
                      断开连接
                    </button>
                  </div>
                </div>
                {data.whatsapp.qrDataUrl && (
                  <div className="sys-qr-wrap">
                    <img src={data.whatsapp.qrDataUrl} alt="用于配对 WhatsApp 的二维码" width={200} height={200} />
                    <span>请在 WhatsApp 的“已连接的设备”中扫码</span>
                  </div>
                )}
                {data.whatsapp.lastError && <p className="proposal-error">{data.whatsapp.lastError}</p>}
              </div>
            )}

            {/* Native Google Calendar & Meet panel */}
            {activeGroup.id === 'agenda' && activeProvider.id === 'google_calendar' && (
              <GoogleCalendarConnectionPanel
                initialStatus={data.googleCalendar}
                refreshBootstrap={refreshBootstrap}
                onToast={onToast}
              />
            )}

            {/* Native MCP panel */}
            {activeGroup.id === 'mcp' && (
              <div className="sys-native-box">
                <div className="sys-native-row">
                  <div>
                    <strong>MCP Token（已暴露 {data.mcp.toolsCount} 个工具）</strong>
                    <p className="mono">{data.mcp.token}</p>
                  </div>
                  <div className="sys-detail-actions">
                    <button type="button" className="btn" onClick={() => copyText(data.mcp.token, 'MCP Token')}>
                      <Copy size={14} /> 复制 Token
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        await fetch('/api/mcp/rotate-token', { method: 'POST' });
                        await refreshBootstrap();
                        onToast('MCP Token 已轮换');
                      }}
                    >
                      <RefreshCw size={14} /> 轮换
                    </button>
                  </div>
                </div>
                <pre className="sys-code-block">{mcpSnippet}</pre>
              </div>
            )}

            {/* Saved masked fields summary */}
            {savedCurrent && activeProvider.campos.length > 0 && (
              <dl className="sys-saved-grid">
                {activeProvider.campos.map((c) => (
                  <div key={c.id}>
                    <dt>{c.rotulo}</dt>
                    <dd className={c.secreto ? 'mono' : ''}>
                      {savedCurrent[c.id]?.preenchido ? savedCurrent[c.id].mostra : '—'}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {webhooks[activeProvider.id] && (
              <div className="sys-webhook-bar">
                <span>Webhook</span>
                <code className="mono">{webhooks[activeProvider.id][0]}</code>
                <button type="button" className="btn" onClick={() => copyText(webhooks[activeProvider.id][0], 'Webhook')}>
                  <Copy size={13} /> 复制
                </button>
              </div>
            )}
          </section>

          {/* Collapsible credentials form (closed by default) */}
          {activeProvider.campos.length > 0 && (
            <section className={`sys-expand ${configOpen ? 'open' : ''}`}>
              <button type="button" className="sys-expand-head" onClick={() => setConfigOpen((v) => !v)}>
                <span className="sys-expand-left">
                  <span className="sys-icon-chip sm"><Lock size={15} /></span>
                  <span>
                    <strong>{savedCurrent ? '更换密钥' : `配置 ${activeProvider.nome}`}</strong>
                    <small>
                      {savedCurrent
                        ? `已填写 ${activeProvider.campos.filter((c) => savedCurrent[c.id]?.preenchido).length} / ${activeProvider.campos.length} 个字段 · 已加密存储`
                        : `${activeProvider.campos.filter((c) => !c.opcional).length} 个必填字段`}
                    </small>
                  </span>
                </span>
                <span className="sys-expand-right">
                  <span>{configOpen ? '关闭' : savedCurrent ? '编辑' : '配置'}</span>
                  <ChevronRight size={16} className="sys-chev" />
                </span>
              </button>

              {configOpen && (
                <div className="sys-expand-body">
                  <form onSubmit={saveProvider} className="sys-form">
                    <div className="sys-form-grid">
                      {activeProvider.campos.map((c) =>
                        c.tipo === 'booleano' ? (
                          <label key={c.id} className="sys-check-field">
                            <input
                              type="checkbox"
                              checked={Boolean(fieldValues[c.id])}
                              onChange={(e) => setFieldValues((prev) => ({ ...prev, [c.id]: e.target.checked }))}
                            />
                            <span>{c.rotulo}</span>
                          </label>
                        ) : (
                          <label key={c.id} className="sys-field">
                            <span>
                              {c.rotulo}
                              {c.opcional && <small> · 可选</small>}
                            </span>
                            <input
                              type={c.secreto ? 'password' : c.tipo === 'url' ? 'url' : 'text'}
                              className={c.secreto ? 'mono' : ''}
                              value={String(fieldValues[c.id] ?? '')}
                              onChange={(e) => setFieldValues((prev) => ({ ...prev, [c.id]: e.target.value }))}
                              placeholder={c.secreto && savedCurrent?.[c.id]?.preenchido ? savedCurrent[c.id].mostra : c.exemplo || ''}
                              autoComplete="off"
                              spellCheck={false}
                              list={c.sugestoes ? `sug-${activeGroup.id}-${activeProvider.id}-${c.id}` : undefined}
                            />
                            {c.sugestoes && (
                              <datalist id={`sug-${activeGroup.id}-${activeProvider.id}-${c.id}`}>
                                {c.sugestoes.map((s) => <option key={s} value={s} />)}
                              </datalist>
                            )}
                            {(c.dica || (c.secreto && savedCurrent?.[c.id]?.preenchido)) && (
                              <small>
                                {c.secreto && savedCurrent?.[c.id]?.preenchido
                                  ? `已保存（${savedCurrent[c.id].mostra}）。留空保持不变。`
                                  : c.dica}
                              </small>
                            )}
                          </label>
                        )
                      )}
                    </div>
                    <div className="sys-form-foot">
                      <button type="submit" className="btn btn-acao" disabled={busy}>
                        {busy ? '保存中…' : isCurrentActive ? '保存并测试' : '保存、启用并测试'}
                      </button>
                      {savedCurrent && (
                        <button type="button" className={`btn ${confirmRemoveProvider ? 'btn-perigo' : ''}`} disabled={busy} onClick={removeProvider}>
                          <Trash2 size={14} /> {confirmRemoveProvider ? '确认删除' : '删除密钥'}
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              )}
            </section>
          )}
          </>
          )}
        </div>
      )}

      {/* === SUB-ABA 2: API E CHAVES (Bento + Garimpo /chaves) === */}
      {subTab === 'chaves' && (
        <div className="sys-section">
          <div className="bento-grid-3">
            <article className="bento-card">
              <div className="bento-head">
                <div>
                  <div className="bento-title">已启用密钥</div>
                  <div className="bento-sub">Bearer 认证</div>
                </div>
                <span className="bento-arrow" onClick={() => { setCreatedKeyOnce(null); setNewKeyName(''); setNewKeyDrawer(true); setError(''); }} title="创建密钥">
                  <Plus size={15} />
                </span>
              </div>
              <div className="bento-big">{activeKeysCount}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">累计签发</span>
                <span className="bento-meta-v">{keys.length}</span>
              </div>
            </article>

            <article className="bento-card">
              <div className="bento-head">
                <div>
                  <div className="bento-title">API v1 路由</div>
                  <div className="bento-sub">{apiAreas.length} 个 CRM 模块</div>
                </div>
                <span className="selo selo-ok">在线</span>
              </div>
              <div className="bento-big">{apiRoutes.length}</div>
              <SegmentBlocks filled={5} total={5} color="var(--azul-eletrico)" />
            </article>

            <article className="bento-card bento-dark-accent">
              <div className="bento-head">
                <div>
                  <div className="bento-title">OpenAPI 规范</div>
                  <div className="bento-sub">适用于智能体与 SDK</div>
                </div>
                <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="bento-arrow" title="打开 OpenAPI JSON">
                  <ArrowUpRight size={15} />
                </a>
              </div>
              <div className="bento-big">v3.1</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">接口地图</span>
                <span className="bento-meta-v">/api/v1</span>
              </div>
            </article>
          </div>

          <div className="sys-keys-grid">
            <section className="sys-col">
              <h3 className="sys-col-title">密钥</h3>
              {keys.length > 0 ? (
                <ul className="sys-list">
                  {keys.map((k) => (
                    <li key={k.id} className={`sys-key-item ${k.active ? '' : 'revoked'}`}>
                      <span className="sys-icon-chip sm"><Bot size={16} /></span>
                      <div className="sys-key-meta">
                        <strong>{k.name}</strong>
                        <span className="mono">{k.prefix}•••• · {formatDateShort(k.last_used_at)}</span>
                      </div>
                      {k.active ? (
                        <button type="button" className={`btn ${confirmRevokeId === k.id ? 'btn-perigo' : ''}`} disabled={busy} onClick={() => revokeKey(k.id)}>
                          {confirmRevokeId === k.id ? '确认' : '撤销'}
                        </button>
                      ) : (
                        <span className="selo">已撤销</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="sys-empty-card">
                  <strong>暂无已连接的智能体</strong>
                  <p>创建密钥后，Claude Code、Codex、n8n 或任何外部自动化工具即可操作 ZapFlow。</p>
                </div>
              )}

              <h3 className="sys-col-title spaced">API 可访问范围（点击查看）</h3>
              <ul className="sys-areas-grid">
                {apiAreas.map((area) => {
                  const sel = selectedApiArea === area;
                  return (
                    <li key={area}>
                      <button
                        type="button"
                        className={`sys-area-chip ${sel ? 'active' : ''}`}
                        onClick={() => setSelectedApiArea(sel ? null : area)}
                      >
                        <strong>{area}</strong>
                        <span className="mono">{apiRoutes.filter((r) => r.area === area).length} 条路由</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {selectedApiArea && (
                <ul className="sys-route-list">
                  {apiRoutes.filter((r) => r.area === selectedApiArea).map((r) => (
                    <li key={`${r.method}-${r.path}`}>
                      <span className={`sys-method ${r.method.toLowerCase()}`}>{r.method}</span>
                      <code className="mono">{r.path}</code>
                      <span>{r.summary}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="sys-col">
              <div className="sys-terminal">
                <div className="sys-terminal-head">
                  <span className="sys-terminal-dots" aria-hidden><i /><i /><i /></span>
                  <span>粘贴到您的智能体</span>
                  <button type="button" className="sys-terminal-copy" onClick={() => copyText(agentPrompt, '智能体 Prompt')}>
                    <Copy size={12} /> 复制
                  </button>
                </div>
                <pre className="mono">{agentPrompt}</pre>
              </div>

              <div className="sys-terminal">
                <div className="sys-terminal-head">
                  <span>首次调用</span>
                  <button
                    type="button"
                    className="sys-terminal-copy"
                    onClick={() => copyText(`curl ${apiBase}/api/v1 -H "Authorization: Bearer zf_..."`, 'curl 命令')}
                  >
                    <Copy size={12} /> 复制
                  </button>
                </div>
                <pre className="mono">{`curl ${apiBase}/api/v1 \\\n  -H "Authorization: Bearer zf_..."`}</pre>
              </div>

              <p className="sys-doc-note">
                完整 API 地图见 <a href="/api/v1" target="_blank" rel="noreferrer" className="mono">/api/v1</a>，OpenAPI 规范见{' '}
                <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="mono">/api/v1/openapi.json</a>.
              </p>
            </section>
          </div>
        </div>
      )}

      {/* === SUB-ABA 3: CONTA E SISTEMA (Garimpo /conta) === */}
      {subTab === 'configuracoes' && sysConfig && (
        <div className="sys-account-wrap">
          <section className="sys-profile-card">
            <div className="sys-profile-left">
              {sysConfig.operatorAvatar ? (
                <img
                  src={sysConfig.operatorAvatar}
                  alt={sysConfig.operatorName}
                  width={56}
                  height={56}
                  className="sys-avatar-img"
                />
              ) : (
                <span className="sys-avatar">{initials(sysConfig.operatorName)}</span>
              )}
              <div>
                <h3>{sysConfig.operatorName}</h3>
                <p>
                  {sysConfig.operatorRole ? `${sysConfig.operatorRole} · ` : ''}
                  {sysConfig.operatorEmail}
                </p>
                {sysConfig.operatorBio && <small className="sys-profile-bio">{sysConfig.operatorBio}</small>}
              </div>
            </div>

            <div className="sys-profile-photo-actions">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleAvatarFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn"
                disabled={avatarBusy}
                onClick={() => avatarInputRef.current?.click()}
              >
                <Camera size={14} /> {avatarBusy ? '上传中…' : sysConfig.operatorAvatar ? '更换照片' : '添加照片'}
              </button>
              {sysConfig.operatorAvatar && (
                <button
                  type="button"
                  className="btn btn-quieto"
                  disabled={avatarBusy}
                  onClick={handleRemoveAvatar}
                >
                  <Trash2 size={14} /> 移除照片
                </button>
              )}
            </div>
          </section>

          <h4 className="sys-label-caps">您</h4>
          <section className={`sys-expand ${openConfigSection === 'profile' ? 'open' : ''}`}>
            <button type="button" className="sys-expand-head" onClick={() => setOpenConfigSection((v) => (v === 'profile' ? null : 'profile'))}>
              <span className="sys-expand-left">
                <span className="sys-icon-chip sm"><User size={15} /></span>
                <span>
                  <strong>个人与职业资料</strong>
                  <small>
                    {sysConfig.operatorName} · {sysConfig.operatorRole || '负责人'} · {sysConfig.operatorEmail}
                  </small>
                </span>
              </span>
              <span className="sys-expand-right">
                <span>{openConfigSection === 'profile' ? '关闭' : '编辑'}</span>
                <ChevronRight size={16} className="sys-chev" />
              </span>
            </button>
            {openConfigSection === 'profile' && (
              <div className="sys-expand-body">
                <form onSubmit={saveConfig} className="sys-form">
                  <div className="sys-form-grid">
                    <label className="sys-field">
                      <span>名称</span>
                      <input value={cfgDraft.operatorName || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, operatorName: e.target.value }))} />
                    </label>
                    <label className="sys-field">
                      <span>登录邮箱</span>
                      <input type="email" value={cfgDraft.operatorEmail || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, operatorEmail: e.target.value }))} />
                    </label>
                    <label className="sys-field">
                      <span>职位或职能</span>
                      <input placeholder="例如：创始人、销售经理" value={cfgDraft.operatorRole || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, operatorRole: e.target.value }))} />
                    </label>
                    <label className="sys-field">
                      <span>电话 / WhatsApp</span>
                      <input placeholder="例如：138 0000 0000" value={cfgDraft.operatorPhone || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, operatorPhone: e.target.value }))} />
                    </label>
                  </div>
                  <label className="sys-field" style={{ marginTop: 10 }}>
                    <span>职业简介 / 简短签名</span>
                    <input placeholder="例如：销售运营与顾问式服务" maxLength={240} value={cfgDraft.operatorBio || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, operatorBio: e.target.value }))} />
                  </label>
                  <div className="sys-form-foot">
                    <button type="submit" className="btn btn-acao" disabled={busy}>保存资料</button>
                  </div>
                </form>
              </div>
            )}
          </section>

          <h4 className="sys-label-caps">系统</h4>
          <section className={`sys-expand ${openConfigSection === 'system' ? 'open' : ''}`}>
            <button type="button" className="sys-expand-head" onClick={() => setOpenConfigSection((v) => (v === 'system' ? null : 'system'))}>
              <span className="sys-expand-left">
                <span className="sys-icon-chip sm"><Sparkles size={15} /></span>
                <span>
                  <strong>名称、地址与提案</strong>
                  <small>{sysConfig.systemName} · {sysConfig.appUrl || '自动本地地址'} · 提案有效期为 {sysConfig.proposalValidityDays} 天</small>
                </span>
              </span>
              <span className="sys-expand-right">
                <span>{openConfigSection === 'system' ? '关闭' : '编辑'}</span>
                <ChevronRight size={16} className="sys-chev" />
              </span>
            </button>
            {openConfigSection === 'system' && (
              <div className="sys-expand-body">
                <form onSubmit={saveConfig} className="sys-form">
                  <div className="sys-form-grid">
                    <label className="sys-field">
                      <span>系统名称</span>
                      <input value={cfgDraft.systemName || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, systemName: e.target.value }))} />
                    </label>
                    <label className="sys-field">
                      <span>公开地址（Webhook 与链接）</span>
                      <input className="mono" placeholder="https://crm.example.com" value={cfgDraft.appUrl || ''} onChange={(e) => setCfgDraft((p) => ({ ...p, appUrl: e.target.value }))} />
                    </label>
                    <label className="sys-field">
                      <span>提案默认有效期（天）</span>
                      <input type="number" min={1} max={365} className="mono" value={cfgDraft.proposalValidityDays ?? 7} onChange={(e) => setCfgDraft((p) => ({ ...p, proposalValidityDays: Number(e.target.value) }))} />
                    </label>
                    <label className="sys-field">
                      <span>默认行业</span>
                      <input value={cfgDraft.defaultNiche || '通用'} onChange={(e) => setCfgDraft((p) => ({ ...p, defaultNiche: e.target.value }))} />
                    </label>
                  </div>
                  <div className="sys-form-foot">
                    <button type="submit" className="btn btn-acao" disabled={busy}>保存</button>
                  </div>
                </form>
              </div>
            )}
          </section>

          <div className="sys-info-row">
            <span className="sys-icon-chip sm"><Database size={15} /></span>
            <div>
              <strong>数据库</strong>
              <p>{dbInfo.engine}，位于 <code className="mono">{dbInfo.path}</code>。</p>
            </div>
          </div>

          <div className="sys-team-head">
            <h4 className="sys-label-caps">可访问面板的人员</h4>
            <button type="button" className="btn" onClick={() => { setNewOpDrawer(true); setError(''); }}>
              <Users size={14} /> 添加人员
            </button>
          </div>
          <ul className="sys-team-list">
            {sysConfig.operators.map((op) => {
              const avatarSrc = op.id === 'op_owner' ? (sysConfig.operatorAvatar || op.avatar) : op.avatar;
              return (
              <li key={op.id}>
                {avatarSrc ? (
                  <img src={avatarSrc} alt={op.name} width={32} height={32} className="sys-avatar-img sm" />
                ) : (
                  <span className="sys-avatar sm">{initials(op.name)}</span>
                )}
                <span className="sys-team-info">
                  <strong>{op.name}</strong>
                  <small>{op.email}</small>
                </span>
                {op.id === 'op_owner' ? (
                  <span className="selo">您</span>
                ) : (
                  <button type="button" className={`btn ${confirmRemoveOpId === op.id ? 'btn-perigo' : ''}`} onClick={() => removeOperator(op.id)}>
                    {confirmRemoveOpId === op.id ? '确认' : '移除'}
                  </button>
                )}
              </li>
              );
            })}
          </ul>
        </div>
      )}

      {subTab === 'unidade' && (
        <AjustesDaUnidade
          onToast={onToast}
          irPara={(aba, grupo) => {
            if (grupo) {
              setSelectedGroupId(grupo);
              setSelectedProviderId(resumo[grupo]?.ativo || '');
            }
            onSubTabChange(aba);
          }}
        />
      )}
      {subTab === 'regras' && <RegrasDeTrabalho onToast={onToast} />}
      {subTab === 'construtor' && <Construtor onToast={onToast} />}

      {/* === SUB-ABA 4: TRAVAS (Bento Energy + Garimpo /travas) === */}
      {subTab === 'travas' && guardrails && (
        <div className="sys-guards">
          <div className="bento-grid-3">
            <article className="bento-card bento-dark-accent">
              <div className="bento-head">
                <div>
                  <div className="bento-title">保护已启用</div>
                  <div className="bento-sub">{guardrails.pausa.ligado ? '机器人已完全暂停' : '辅助运营'}</div>
                </div>
                <span className={`selo ${guardrails.pausa.ligado ? 'selo-alerta' : 'selo-ok'}`}>
                  {guardrails.pausa.ligado ? '已暂停' : '已启用'}
                </span>
              </div>
              <div className="bento-big">{activeGuardCount}/{Object.keys(guardrails).length}</div>
              <div className="bento-meta-row">
                <span className="bento-meta-k">工作时间</span>
                <span className="bento-meta-v">{guardrails.horario.inicio}–{guardrails.horario.fim}</span>
              </div>
            </article>

            <article className="bento-card">
              <div className="bento-head">
                <div>
                  <div className="bento-title">今日发送</div>
                  <div className="bento-sub">已配置每日上限</div>
                </div>
                <span className="mono">{guardMetrics.sentToday}/{guardrails.limiteDia.valor}</span>
              </div>
              <div className="bento-big">{Math.round((guardMetrics.sentToday / Math.max(1, guardrails.limiteDia.valor)) * 100)}%</div>
              <EnergyBar percent={Math.min(100, Math.round((guardMetrics.sentToday / Math.max(1, guardrails.limiteDia.valor)) * 100))} color="var(--ok)" />
            </article>

            <article className="bento-card">
              <div className="bento-head">
                <div>
                  <div className="bento-title">今日 AI 回复</div>
                  <div className="bento-sub">自动消耗</div>
                </div>
                <span className="mono">{guardMetrics.aiToday}/{guardrails.iaPorDia.valor}</span>
              </div>
              <div className="bento-big">{Math.round((guardMetrics.aiToday / Math.max(1, guardrails.iaPorDia.valor)) * 100)}%</div>
              <EnergyBar percent={Math.min(100, Math.round((guardMetrics.aiToday / Math.max(1, guardrails.iaPorDia.valor)) * 100))} color="var(--azul-eletrico)" />
            </article>
          </div>

          <h3 className="sys-col-title">发送</h3>
          <div className="sys-guard-grid">
            <GuardCard
              icon={<Shield size={16} />}
              title="暂停机器人"
              desc="智能体和 AI 不会自动发送任何消息。回复会转为草稿待审批。"
              on={guardrails.pausa.ligado}
              status={guardrails.pausa.ligado ? '已暂停：不会自动发送。' : '正常运行中。'}
              onToggle={() => toggleGuardrail('pausa')}
            />
            <GuardCard
              icon={<Target size={16} />}
              title="测试模式"
              desc="仅向下方授权的号码发送消息。"
              on={guardrails.modoTeste.ligado}
              status={guardrails.modoTeste.ligado ? `已开放 ${guardrails.modoTeste.numeros.length} 个号码。` : '已关闭：可向任意联系人发送。'}
              onToggle={() => toggleGuardrail('modoTeste')}
              editing={editingGuardId === 'modoTeste'}
              onEdit={() => {
                setEditingGuardId(editingGuardId === 'modoTeste' ? null : 'modoTeste');
                setGuardDraft({ numerosText: guardrails.modoTeste.numeros.join('\n') });
              }}
            >
              <label className="sys-field">
                <span>授权号码（每行一个，含区号）</span>
                <textarea rows={3} className="mono" value={String(guardDraft.numerosText ?? '')} onChange={(e) => setGuardDraft({ numerosText: e.target.value })} />
              </label>
              <button
                type="button"
                className="btn btn-acao"
                onClick={() => saveGuardrailPatch('modoTeste', { numeros: String(guardDraft.numerosText || '').split('\n').map((x) => x.trim()).filter(Boolean) })}
              >
                保存
              </button>
            </GuardCard>

            <GuardCard
              icon={<Clock size={16} />}
              title="每日上限"
              desc="每天最多可发送的自动消息数量。"
              on={guardrails.limiteDia.ligado}
              status={`今日 ${guardMetrics.sentToday} / ${guardrails.limiteDia.valor}。`}
              onToggle={() => toggleGuardrail('limiteDia')}
              editing={editingGuardId === 'limiteDia'}
              onEdit={() => {
                setEditingGuardId(editingGuardId === 'limiteDia' ? null : 'limiteDia');
                setGuardDraft({ valor: guardrails.limiteDia.valor });
              }}
            >
              <label className="sys-field">
                <span>每日消息数</span>
                <input type="number" min={1} max={5000} className="mono" value={Number(guardDraft.valor ?? 120)} onChange={(e) => setGuardDraft({ valor: Number(e.target.value) })} />
              </label>
              <button type="button" className="btn btn-acao" onClick={() => saveGuardrailPatch('limiteDia', { valor: Number(guardDraft.valor) || 120 })}>保存</button>
            </GuardCard>

            <GuardCard
              icon={<Clock size={16} />}
              title="发送时间"
              desc="此时间段外不会自动发送（北京时间）。"
              on={guardrails.horario.ligado}
              status={guardrails.horario.ligado ? `${guardrails.horario.inicio} 至 ${guardrails.horario.fim} · ${guardrails.horario.dias.map((d) => DAYS_PT[d]).join(', ')}` : '已关闭：任意时间均可发送。'}
              onToggle={() => toggleGuardrail('horario')}
              editing={editingGuardId === 'horario'}
              onEdit={() => {
                setEditingGuardId(editingGuardId === 'horario' ? null : 'horario');
                setGuardDraft({ inicio: guardrails.horario.inicio, fim: guardrails.horario.fim, dias: [...guardrails.horario.dias] });
              }}
            >
              <div className="sys-form-grid">
                <label className="sys-field">
                  <span>从</span>
                  <input type="time" className="mono" value={String(guardDraft.inicio ?? '08:00')} onChange={(e) => setGuardDraft((p) => ({ ...p, inicio: e.target.value }))} />
                </label>
                <label className="sys-field">
                  <span>到</span>
                  <input type="time" className="mono" value={String(guardDraft.fim ?? '20:00')} onChange={(e) => setGuardDraft((p) => ({ ...p, fim: e.target.value }))} />
                </label>
              </div>
              <div className="sys-days-row">
                {DAYS_PT.map((label, idx) => {
                  const arr = (guardDraft.dias as number[]) || [];
                  const active = arr.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      className={`sys-day-pill ${active ? 'active' : ''}`}
                      onClick={() => setGuardDraft((p) => ({ ...p, dias: active ? arr.filter((d) => d !== idx) : [...arr, idx].sort() }))}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <button type="button" className="btn btn-acao" onClick={() => saveGuardrailPatch('horario', { inicio: guardDraft.inicio, fim: guardDraft.fim, dias: guardDraft.dias })}>保存</button>
            </GuardCard>
          </div>

          <h3 className="sys-col-title spaced">对话中的 AI 与费用</h3>
          <div className="sys-guard-grid">
            <GuardCard
              icon={<Bot size={16} />}
              title="每日 AI 消息数"
              desc="所有对话中 AI 自动回复的总数。"
              on={guardrails.iaPorDia.ligado}
              status={`今日 ${guardMetrics.aiToday} / ${guardrails.iaPorDia.valor}。`}
              onToggle={() => toggleGuardrail('iaPorDia')}
              editing={editingGuardId === 'iaPorDia'}
              onEdit={() => {
                setEditingGuardId(editingGuardId === 'iaPorDia' ? null : 'iaPorDia');
                setGuardDraft({ valor: guardrails.iaPorDia.valor });
              }}
            >
              <label className="sys-field">
                <span>每日总量</span>
                <input type="number" min={1} max={5000} className="mono" value={Number(guardDraft.valor ?? 300)} onChange={(e) => setGuardDraft({ valor: Number(e.target.value) })} />
              </label>
              <button type="button" className="btn btn-acao" onClick={() => saveGuardrailPatch('iaPorDia', { valor: Number(guardDraft.valor) || 300 })}>保存</button>
            </GuardCard>

            <GuardCard
              icon={<Clock size={16} />}
              title="回复前等待"
              desc="AI 在发送前会等待仿人工的间隔。"
              on={guardrails.iaAtraso.ligado}
              status={`介于 ${guardrails.iaAtraso.minSeg} 和 ${guardrails.iaAtraso.maxSeg} 秒之间。`}
              onToggle={() => toggleGuardrail('iaAtraso')}
              editing={editingGuardId === 'iaAtraso'}
              onEdit={() => {
                setEditingGuardId(editingGuardId === 'iaAtraso' ? null : 'iaAtraso');
                setGuardDraft({ minSeg: guardrails.iaAtraso.minSeg, maxSeg: guardrails.iaAtraso.maxSeg });
              }}
            >
              <div className="sys-form-grid">
                <label className="sys-field">
                  <span>最小值（秒）</span>
                  <input type="number" min={1} className="mono" value={Number(guardDraft.minSeg ?? 6)} onChange={(e) => setGuardDraft((p) => ({ ...p, minSeg: Number(e.target.value) }))} />
                </label>
                <label className="sys-field">
                  <span>最大值（秒）</span>
                  <input type="number" min={1} className="mono" value={Number(guardDraft.maxSeg ?? 18)} onChange={(e) => setGuardDraft((p) => ({ ...p, maxSeg: Number(e.target.value) }))} />
                </label>
              </div>
              <button type="button" className="btn btn-acao" onClick={() => saveGuardrailPatch('iaAtraso', { minSeg: Number(guardDraft.minSeg) || 6, maxSeg: Number(guardDraft.maxSeg) || 18 })}>保存</button>
            </GuardCard>

            <GuardCard
              icon={<Wallet size={16} />}
              title="每日费用上限"
              desc="达到金额后，AI 和付费语音将暂停至明天，免费语音继续可用。"
              on={guardrails.teto.ligado}
              status={guardrails.teto.ligado ? `上限为 ¥ ${guardrails.teto.valorReais.toFixed(2)}/天。` : '已关闭：无每日上限。'}
              onToggle={() => toggleGuardrail('teto')}
              editing={editingGuardId === 'teto'}
              onEdit={() => {
                setEditingGuardId(editingGuardId === 'teto' ? null : 'teto');
                setGuardDraft({ valorReais: guardrails.teto.valorReais });
              }}
            >
              <label className="sys-field">
                <span>每日最高金额（¥）</span>
                <input type="number" min={1} step="1" className="mono" value={Number(guardDraft.valorReais ?? 25)} onChange={(e) => setGuardDraft({ valorReais: Number(e.target.value) })} />
              </label>
              <button type="button" className="btn btn-acao" onClick={() => saveGuardrailPatch('teto', { valorReais: Number(guardDraft.valorReais) || 25 })}>保存</button>
            </GuardCard>
          </div>
        </div>
      )}

      {/* === SUB-ABA 5: TEMA (Cores + Tipografia do PageCraft) === */}
      {subTab === 'tema' && <ThemeSettingsTab onToast={onToast} />}

      {/* Drawer: Nova chave de API */}
      {newKeyDrawer && (
        <div className="proposal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setNewKeyDrawer(false); }}>
          <div className="proposal-drawer">
            <div className="proposal-drawer-head">
              <div>
                <p className="proposal-kicker">API 与密钥</p>
                <h3>新建 API 密钥</h3>
              </div>
              <button type="button" aria-label="关闭" onClick={() => setNewKeyDrawer(false)}><X size={20} /></button>
            </div>
            {createdKeyOnce ? (
              <div className="sys-key-created">
                <p>请立即复制 — 此密钥<strong>仅显示一次</strong>。</p>
                <div className="sys-webhook-bar">
                  <code className="mono">{createdKeyOnce}</code>
                  <button type="button" className="btn btn-acao" onClick={() => copyText(createdKeyOnce, 'API 密钥')}>
                    <Copy size={14} /> 复制
                  </button>
                </div>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => { setCreatedKeyOnce(null); setNewKeyDrawer(false); }}>完成</button>
                </div>
              </div>
            ) : (
              <form onSubmit={createKey} className="proposal-fields">
                <label>
                  智能体或集成名称
                  <input required maxLength={80} value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} placeholder="例如：Claude Code, n8n, OpenBot" />
                </label>
                <div className="proposal-drawer-actions">
                  <button type="button" className="btn" onClick={() => setNewKeyDrawer(false)}>取消</button>
                  <button type="submit" className="btn btn-acao" disabled={busy}>{busy ? '生成中…' : '创建密钥'}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Drawer: Adicionar operador */}
      {newOpDrawer && (
        <div className="proposal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setNewOpDrawer(false); }}>
          <form className="proposal-drawer" onSubmit={addOperator}>
            <div className="proposal-drawer-head">
              <div>
                <p className="proposal-kicker">团队</p>
                <h3>添加人员</h3>
              </div>
              <button type="button" aria-label="关闭" onClick={() => setNewOpDrawer(false)}><X size={20} /></button>
            </div>
            <div className="proposal-fields">
              <label>名称<input required value={newOp.name} onChange={(e) => setNewOp((p) => ({ ...p, name: e.target.value }))} placeholder="例如：张明" /></label>
              <label>邮箱<input required type="email" value={newOp.email} onChange={(e) => setNewOp((p) => ({ ...p, email: e.target.value }))} placeholder="zhangming@example.com" /></label>
              <label>职位
                <select value={newOp.role} onChange={(e) => setNewOp((p) => ({ ...p, role: e.target.value }))}>
                  <option value="operador">操作员</option>
                  <option value="comercial">销售</option>
                  <option value="admin">管理员</option>
                </select>
              </label>
            </div>
            <div className="proposal-drawer-actions">
              <button type="button" className="btn" onClick={() => setNewOpDrawer(false)}>取消</button>
              <button type="submit" className="btn btn-acao" disabled={busy}>添加</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function GuardCard({
  icon,
  title,
  desc,
  on,
  status,
  onToggle,
  editing,
  onEdit,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  on: boolean;
  status: string;
  onToggle: () => void;
  editing?: boolean;
  onEdit?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <section className={`sys-guard-card ${on ? '' : 'off'}`}>
      <header className="sys-guard-head">
        <span className="sys-icon-chip sm">{icon}</span>
        <div className="sys-guard-title">
          <strong>{title}</strong>
          <p>{desc}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`${on ? '关闭' : '开启'} ${title}`}
          className={`sys-switch ${on ? 'on' : ''}`}
          onClick={onToggle}
        >
          <span />
        </button>
      </header>
      <div className="sys-guard-status-row">
        <p className="sys-guard-status">{status}</p>
        {onEdit && (
          <button type="button" className="sys-inline-btn" onClick={onEdit}>
            {editing ? '关闭' : '调整'}
          </button>
        )}
      </div>
      {editing && children && <div className="sys-guard-edit">{children}</div>}
    </section>
  );
}
