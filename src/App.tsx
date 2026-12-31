import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Dumbbell,
  FileText,
  Flame,
  Github,
  GitBranch,
  Globe,
  GripVertical,
  ImagePlus,
  Inbox,
  KeyRound,
  Layers,
  MessagesSquare,
  Network,
  LayoutGrid,
  Users,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Mic,
  Moon,
  Package,
  PanelRightClose,
  PanelRightOpen,
  PawPrint,
  Pencil,
  Plug,
  Plus,
  Printer,
  QrCode,
  Radar,
  RefreshCw,
  Scissors,
  Search,
  Send,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Square,
  Stethoscope,
  Sun,
  Trash2,
  Truck,
  UserPlus,
  UsersRound,
  UtensilsCrossed,
  Video,
  Volume2,
  Wallet,
  Wrench,
  X,
  Menu,
  StickyNote,
  ChevronDown,
  ListChecks,
  Gauge,
  FileSignature,
  CalendarRange,
  LockKeyhole,
  Heart,
} from 'lucide-react';
import type { AgentSkillItem, BootstrapData, ChatMessage, Contact, OrderItem } from './types';
import { VoiceMessagePlayer } from './components/VoiceMessagePlayer';
import { ZapFlowLogo } from './components/ZapFlowLogo';
import { fecharCortina, pedirBoasVindas, telaPronta, trocarDeAmbiente, useEntradaDaTela } from './lib/animacoes';
import { TelaCarregando } from './components/BoasVindas';
import { marcarNovidadesVistas, novidadesPendentes } from './components/Novidades';
import { abrirPrimeiraConta, marcarPrimeiraConta, primeiraContaPendente, type FimPrimeiraConta } from './components/PrimeiraConta';
import { destaqueAtual, mostrarDestaque } from './components/Destaque';
import { emitZapFlowSync, subscribeZapFlowSync } from './lib/liveSync';
import { AGENT_SKILLS } from './agent-skills';
import type { SystemSubTab } from './components/ConnectionsHub';
import { AvisosSino } from './components/AvisosSino';
import { CronometroTopo } from './components/Horas';
import { copyToClipboard } from './lib/clipboard';
import { OnboardingWizard } from './components/OnboardingWizard';
import { AutoReplyPanel } from './components/AutoReplyPanel';
import { TextoWhatsapp, Selo, EtiquetaAutomatica, EtiquetaIa, rotuloDia, mesmoDia, hora as horaWa } from './components/WhatsAppChat';
import { AuthGate, type AuthUser } from './components/AuthGate';
import { RedeSwitcher } from './components/RedeSwitcher';
import { RedeModule } from './components/RedeModule';
import { CentralMultiempresa, EscolhaEntrada } from './components/CentralMultiempresa';
import { ChatInterno, useChatNaoLidas } from './components/ChatInterno';
import { GerenciarSetores, PainelCentral, TrilhoDeSetores, useCentralAtendimento, type SetorFiltro } from './components/CentralAtendimento';
import { MapaDaUnidade } from './components/MapaModule';
import { PainelUnidade } from './components/PainelUnidade';
import { MaisItens, useAosPoucos } from './components/ui/AosPoucos';
import { carregarEu, carregarRede, conversaPedida, definirEntrada, entradaDaSessao, entradaLembrada, entrarNaOperacao, pediuEntrarNaOperacao, podeNoCargo, temEspecialNoCargo, veValores as veValoresNoCargo, useEu, useRede, veCard, type Entrada } from './lib/rede';
import {
  openDailyCloseExecutiveReport,
  openDashboardExecutiveReport,
  openProposalsExecutiveReport,
} from './lib/executive-report-pdf';
import { restoreSavedThemeOnBoot } from './lib/pagecraft-themes';
import { carregarFotos } from './lib/fotos';
import { telefoneCasaComBusca } from './lib/busca-telefone';
import { MODO_PADRAO, criarTrava, depoisDeEnviar, trocarConversa, type ModoEnvio, type Rascunhos } from './lib/rascunhos';
import { MeuPerfil } from './components/MeuPerfil';
import { FaixaVerComo } from './components/FaixaVerComo';
import { Avatar } from './components/ui/Kit';

// Cada tela pesada vira um arquivo JS separado, baixado só quando a tela é aberta.
// Antes tudo ia num JS único de ~1,25 MB no primeiro acesso.
// Depois de uma atualização os arquivos antigos somem: quem estava com o app aberto recarrega a
// página uma vez (em vez de ficar com a tela branca). Se mesmo assim falhar, o erro aparece.
function lazyNamed<M, K extends keyof M>(load: () => Promise<M>, key: K): M[K] {
  return React.lazy(async () => {
    try {
      const mod = await load();
      sessionStorage.removeItem('zf-chunk-reload');
      return { default: mod[key] as React.ComponentType<any> };
    } catch (err) {
      if (!sessionStorage.getItem('zf-chunk-reload')) {
        sessionStorage.setItem('zf-chunk-reload', '1');
        window.location.reload();
        return new Promise<never>(() => {});
      }
      throw err;
    }
  }) as unknown as M[K];
}
const WorkflowCanvas = lazyNamed(() => import('./components/WorkflowCanvas'), 'WorkflowCanvas');
const CustomersModule = lazyNamed(() => import('./components/CustomersModule'), 'CustomersModule');
const ProcessosModule = lazyNamed(() => import('./components/ProcessosModule'), 'ProcessosModule');
const GestaoModule = lazyNamed(() => import('./components/GestaoModule'), 'GestaoModule');
const ContratosModule = lazyNamed(() => import('./components/ContratosModule'), 'ContratosModule');
const MesaModule = lazyNamed(() => import('./components/MesaModule'), 'MesaModule');
const EquipeOperacao = lazyNamed(() => import('./components/EquipeOperacao'), 'EquipeOperacao');
const TrackingModule = lazyNamed(() => import('./components/TrackingModule'), 'TrackingModule');
const FinanceModule = lazyNamed(() => import('./components/FinanceModule'), 'FinanceModule');
const KanbanModule = lazyNamed(() => import('./components/KanbanModule'), 'KanbanModule');
const AgendaModule = lazyNamed(() => import('./components/AgendaModule'), 'AgendaModule');
const CatalogModule = lazyNamed(() => import('./components/CatalogModule'), 'CatalogModule');
const NicheCrmHub = lazyNamed(() => import('./components/NicheCrmHub'), 'NicheCrmHub');
const ConsultChat = lazyNamed(() => import('./components/ConsultChat'), 'ConsultChat');
const ProposalsModule = lazyNamed(() => import('./components/ProposalsModule'), 'ProposalsModule');
const OperationsRoom = lazyNamed(() => import('./components/OperationsRoom'), 'OperationsRoom');
import type { OpsSubTab } from './components/OperationsRoom';
// Andar da rede: a operação de todas as unidades (placar, fila, território) e o cadastro dela.
type RedeSecao = 'placar' | 'fila' | 'territorio' | 'empresas' | 'pessoas' | 'cargos' | 'auditoria';
const TITULO_REDE: Record<RedeSecao, [string, string]> = {
  placar: ['门店记分板', '每家门店一行：谁在等待、成交了多少、目标以及 WhatsApp 是否在线。需要关注的门店排在上面。'],
  fila: ['连锁队列', '所有门店等待回复的对话，从最早到最新排列。'],
  territorio: ['区域', '各门店客户所在的位置以及各自服务的范围。'],
  empresas: ['企业与门店', '在其他地方开了新店？在这里登记。每家门店有独立的数据库：客户、对话和财务互不可见。有两家或以上门店时，即可使用多企业中心。'],
  pessoas: ['人员', '谁可以进入系统、属于哪些门店以及担任什么职位。'],
  cargos: ['职位', '每个职位可以查看和执行什么。团队中的每个人都有一个职位。'],
  auditoria: ['审计', '团队所做的一切，按顺序记录。此处任何内容都不可修改或删除。'],
};
const PedagioModule = lazyNamed(() => import('./components/PedagioModule'), 'PedagioModule');
const ConnectionsHub = lazyNamed(() => import('./components/ConnectionsHub'), 'ConnectionsHub');
import {
  AudioWave,
  EnergyBar,
  LiquidWave,
  RingGauge,
  SegmentBlocks,
  SparkCurve,
  WeekPillBars,
} from './components/BentoWidgets';

type NavTab = 'mesa' | 'equipe' | 'dashboard' | 'gestao' | 'contratos' | 'inbox' | 'kanban' | 'proposals' | 'customers' | 'processos' | 'tracking' | 'cash' | 'workflow' | 'agents' | 'operations' | 'catalog' | 'meetings' | 'connections' | 'pedagio' | 'rede' | 'chat';
type AgentsSubTab = 'consulta' | 'mapa' | 'biblioteca' | 'conectadas' | 'agentes' | 'skills';
type ConnSubTab = 'wa' | 'voice' | 'ai' | 'mcp';
type CashSubTab = 'visao' | 'pix' | 'custos' | 'estoque' | 'previa';

const NAV_TABS: NavTab[] = [
  'mesa',
  'equipe',
  'dashboard',
  'gestao',
  'inbox',
  'kanban',
  'proposals',
  'contratos',
  'customers',
  'processos',
  'tracking',
  'cash',
  'workflow',
  'agents',
  'operations',
  'catalog',
  'meetings',
  'connections',
  'pedagio',
  'rede',
  'chat',
];
const AGENTS_SUBS: AgentsSubTab[] = ['consulta', 'mapa', 'biblioteca', 'conectadas', 'agentes', 'skills'];
const CONN_SUBS: ConnSubTab[] = ['wa', 'voice', 'ai', 'mcp'];
const CASH_SUBS: CashSubTab[] = ['visao', 'pix', 'custos', 'estoque', 'previa'];
const NAV_STORAGE_KEY = 'zapflow-nav';

function loadNavState(): {
  tab: NavTab;
  agentsSubTab: AgentsSubTab;
  connSubTab: ConnSubTab;
  cashSubTab: CashSubTab;
} {
  try {
    const raw = JSON.parse(localStorage.getItem(NAV_STORAGE_KEY) || '{}');
    return {
      tab: NAV_TABS.includes(raw.tab) ? raw.tab : 'mesa',
      agentsSubTab: AGENTS_SUBS.includes(raw.agentsSubTab) ? raw.agentsSubTab : 'consulta',
      connSubTab: CONN_SUBS.includes(raw.connSubTab) ? raw.connSubTab : 'wa',
      cashSubTab: CASH_SUBS.includes(raw.cashSubTab) ? raw.cashSubTab : 'visao',
    };
  } catch {
    return { tab: 'mesa', agentsSubTab: 'consulta', connSubTab: 'wa', cashSubTab: 'visao' };
  }
}

const OP_STAGES: { id: OrderItem['op_stage']; label: string }[] = [
  { id: 'recebido', label: '已收到订单' },
  { id: 'preparo', label: '备货中 / 执行中' },
  { id: 'entrega', label: '配送中 / 发货中' },
  { id: 'concluido', label: '已送达 / 已完成' },
];

const STAGES: { id: Contact['stage']; label: string }[] = [
  { id: 'novo', label: '新线索' },
  { id: 'qualificacao', label: '审核中' },
  { id: 'proposta', label: '提案' },
  { id: 'reuniao', label: '会议' },
  { id: 'fechado', label: '已成交' },
];

const SCREEN_META: Record<NavTab, { overline: string; title: string; subtitle: string }> = {
  mesa: { overline: '我的一天', title: '我的工作台', subtitle: '' },
  equipe: { overline: '团队', title: '日历与公告栏', subtitle: '' },
  dashboard: { overline: '概览', title: '门店面板', subtitle: '' },
  inbox: { overline: '接待', title: '对话', subtitle: '' },
  kanban: { overline: '销售管道', title: '销售漏斗', subtitle: '' },
  proposals: { overline: '商务', title: '提案', subtitle: '' },
  customers: { overline: '客户池', title: '客户', subtitle: '' },
  processos: { overline: '运营', title: '流程', subtitle: '' },
  gestao: { overline: '管理', title: '管理中心', subtitle: '' },
  contratos: { overline: '商务', title: '合同', subtitle: '' },
  tracking: { overline: '获客', title: '追踪', subtitle: '' },
  cash: { overline: '财务', title: '财务', subtitle: '' },
  workflow: { overline: '自动化', title: '流程图', subtitle: '' },
  agents: { overline: '系统', title: '咨询', subtitle: '' },
  operations: { overline: '门店', title: '实时大厅', subtitle: '' },
  catalog: { overline: '商品', title: '商品目录', subtitle: '' },
  meetings: { overline: '预约', title: '日程', subtitle: '' },
  connections: { overline: '系统', title: '设置', subtitle: '' },
  pedagio: { overline: '社区', title: '感谢', subtitle: '' },
  rede: { overline: '团队', title: '团队', subtitle: '' },
  chat: { overline: '团队', title: '团队聊天', subtitle: '' },
};

/** Foto mandada pelo cliente chega borrada: ninguém é pego de surpresa por imagem imprópria na tela. */
function ImagemRecebida({ src, alt, borrada }: { src: string; alt: string; borrada: boolean }) {
  const [visivel, setVisivel] = useState(!borrada);
  if (!visivel) {
    return (
      <button type="button" className="chat-img-oculta" onClick={() => setVisivel(true)} aria-label="显示收到的图片">
        <img className="chat-img" src={src} alt="" aria-hidden="true" />
        <span>查看图片</span>
      </button>
    );
  }
  return (
    <a href={src} target="_blank" rel="noreferrer">
      <img className="chat-img" src={src} alt={alt} />
    </a>
  );
}

export default function App() {
  const initialNav = useMemo(() => loadNavState(), []);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('zapflow-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  useEffect(() => {
    restoreSavedThemeOnBoot();
  }, []);
  // Trocou de unidade clicando no prédio dela no mapa: abre direto dentro da operação.
  const [entrarDireto] = useState(() => pediuEntrarNaOperacao());
  const [clienteParaAbrir, setClienteParaAbrir] = useState<string | null>(null);
  const [processoParaAbrir, setProcessoParaAbrir] = useState<string | null>(null);
  // Veio da Gestão de outra unidade (entrou nesta para abrir um processo ou cliente).
  useEffect(() => {
    const t = sessionStorage.getItem('zf-abrir-depois');
    if (!t) return;
    sessionStorage.removeItem('zf-abrir-depois');
    try {
      const ir = JSON.parse(t) as { tipo: string; id: string };
      if (ir.tipo === 'processo') setProcessoParaAbrir(ir.id);
      else if (ir.tipo === 'cliente') setClienteParaAbrir(ir.id);
    } catch {}
  }, []);
  const [tab, setTab] = useState<NavTab>(() => {
    if (entrarDireto) return 'operations';
    const qp = new URLSearchParams(window.location.search).get('tab');
    if (qp && NAV_TABS.includes(qp as NavTab)) return qp as NavTab;
    // Equipe é de passagem: entrar numa unidade sempre abre o trabalho do dia.
    return initialNav.tab === 'rede' ? 'mesa' : initialNav.tab;
  });
  const [dashDays, setDashDays] = useState<number>(30);
  const [systemSubTab, setSystemSubTab] = useState<SystemSubTab>('provedores');
  const [systemGroup, setSystemGroup] = useState<string>(() => {
    return new URLSearchParams(window.location.search).get('group') || 'whatsapp';
  });
  const [authChecked, setAuthChecked] = useState(false);
  const [authInitialized, setAuthInitialized] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingStart, setOnboardingStart] = useState<'perfil' | 'whatsapp'>('perfil');
  const [data, setData] = useState<BootstrapData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [consultPrompt, setConsultPrompt] = useState('');
  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composerText, setComposerText] = useState('');
  const composerRef = useRef<HTMLInputElement>(null);
  const [sendMode, setSendMode] = useState<ModoEnvio>(MODO_PADRAO);
  const [sending, setSending] = useState(false);
  // Rascunho de cada conversa e a conversa dona do texto que está no campo (ver lib/rascunhos).
  const rascunhosRef = useRef<Rascunhos>({});
  const conversaDoCampoRef = useRef('');
  const composerTextRef = useRef('');
  composerTextRef.current = composerText;
  const travaEnvioRef = useRef(criarTrava());
  const [toast, setToast] = useState<string | null>(null);

  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [showNewContact, setShowNewContact] = useState(false);
  const [showAutoReply, setShowAutoReply] = useState(false);

  const [newAgentName, setNewAgentName] = useState('');
  const [newAgentRole, setNewAgentRole] = useState('sdr');
  const [newAgentNiche, setNewAgentNiche] = useState('geral');
  const [newAgentPrompt, setNewAgentPrompt] = useState('');
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [skillSearch, setSkillSearch] = useState('');
  const [skillCategoryFilter, setSkillCategoryFilter] = useState('Todas');
  const [skillsAgentFilter, setSkillsAgentFilter] = useState('todos');
  const [savingSkillAgents, setSavingSkillAgents] = useState<string[]>([]);
  const skillSavesInFlight = useRef(new Set<string>());
  const [skillSaveError, setSkillSaveError] = useState('');
  const [githubSkillUrl, setGithubSkillUrl] = useState('');
  const [githubSkillPreview, setGithubSkillPreview] = useState<AgentSkillItem | null>(null);
  const [githubSkillError, setGithubSkillError] = useState('');
  const [githubSkillBusy, setGithubSkillBusy] = useState(false);
  const [showGithubImport, setShowGithubImport] = useState(false);

  const [newProdName, setNewProdName] = useState('');
  const [newProdCat, setNewProdCat] = useState('服务');
  const [newProdPrice, setNewProdPrice] = useState('990');
  const [newProdStock, setNewProdStock] = useState('-1');
  const [newProdDesc, setNewProdDesc] = useState('');

  const [meetTitle, setMeetTitle] = useState('对齐会议');
  const [meetDate, setMeetDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [meetContactId, setMeetContactId] = useState('');

  const [aiProvider, setAiProvider] = useState('openai');
  const [aiModel, setAiModel] = useState('gpt-5-mini');
  const [aiKey, setAiKey] = useState('');
  const [aiAutoReply, setAiAutoReply] = useState(true);

  // Bloco 1: Busca, Áudio & Pix
  const [contactSearch, setContactSearch] = useState('');
  const [sendingAudio, setSendingAudio] = useState(false);
  const [showPixBar, setShowPixBar] = useState(false);
  const [pixAmount, setPixAmount] = useState('');
  const [pixDesc, setPixDesc] = useState('');

  const [voiceEngine, setVoiceEngine] = useState('builtin');
  const [voiceDefault, setVoiceDefault] = useState('zh-CN-XiaoxiaoNeural');
  const [elevenKey, setElevenKey] = useState('');
  const [elevenVoiceId, setElevenVoiceId] = useState('');
  const [vsUrl, setVsUrl] = useState('http://127.0.0.1:3900');

  const [pixKey, setPixKey] = useState('');
  const [pixMerchant, setPixMerchant] = useState('ZAPFLOW');
  const [pixCity, setPixCity] = useState('SAO PAULO');

  // Bloco 2: Funil Operacional, Estoque, Fornecedores & Caixa
  const [funnelMode, setFunnelMode] = useState<'comercial' | 'operacional'>('comercial');
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [ordCustomer, setOrdCustomer] = useState('');
  const [ordProdId, setOrdProdId] = useState('');
  const [ordQty, setOrdQty] = useState('1');
  const [ordNotes, setOrdNotes] = useState('');

  const [newProdMinStock, setNewProdMinStock] = useState('5');
  const [newProdSupplierId, setNewProdSupplierId] = useState('');

  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState('Operacional');
  const [expAmount, setExpAmount] = useState('');

  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supCat, setSupCat] = useState('Fornecedor');
  const [ownerWhatsApp, setOwnerWhatsApp] = useState('');

  // Universal: Etapas editáveis, APIs Customizadas & Calendário Mensal
  const [editingStages, setEditingStages] = useState(false);
  const [newStageLabel, setNewStageLabel] = useState('');
  const [toolName, setToolName] = useState('');
  const [toolMethod, setToolMethod] = useState('GET');
  const [toolUrl, setToolUrl] = useState('');
  const [toolDesc, setToolDesc] = useState('');
  const [toolTestInput, setToolTestInput] = useState('');
  const [toolTestResult, setToolTestResult] = useState<string>('');

  // Organização limpa: sub-abas e formulários sob demanda
  const [agentsSubTab, setAgentsSubTab] = useState<AgentsSubTab>(initialNav.agentsSubTab);
  const [apiNicheFilter, setApiNicheFilter] = useState<string>('todos');
  const [apiSearch, setApiSearch] = useState('');
  const [apiCategory, setApiCategory] = useState('Todas');
  const [testingApiId, setTestingApiId] = useState<string | null>(null);
  const [apiTestOutput, setApiTestOutput] = useState<{
    id: string;
    name: string;
    ok: boolean;
    status?: number;
    ms?: number;
    preview: string;
  } | null>(null);
  const [showNewToolForm, setShowNewToolForm] = useState(false);
  const [showNewAgentForm, setShowNewAgentForm] = useState(false);
  const [showNewProdForm, setShowNewProdForm] = useState(false);
  const [cashSubTab, setCashSubTab] = useState<CashSubTab>(initialNav.cashSubTab);
  const [connSubTab, setConnSubTab] = useState<ConnSubTab>(initialNav.connSubTab);
  const [showNewExpForm, setShowNewExpForm] = useState(false);
  const [showNewSupForm, setShowNewSupForm] = useState(false);
  const [showNewMeetForm, setShowNewMeetForm] = useState(false);
  const [sidebarMiniPref, setSidebarMini] = useState(false);
  // Até 1024px a barra lateral vira gaveta: abre pelo botão de menu no topo, sempre inteira.
  const [telaEstreita, setTelaEstreita] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches);
  const [menuAberto, setMenuAberto] = useState(false);
  const sidebarMini = sidebarMiniPref && !telaEstreita;
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)');
    const mudou = () => {
      setTelaEstreita(mq.matches);
      if (!mq.matches) setMenuAberto(false);
    };
    mq.addEventListener('change', mudou);
    return () => mq.removeEventListener('change', mudou);
  }, []);
  useEffect(() => {
    if (!menuAberto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setMenuAberto(false);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [menuAberto]);
  const [showContactPanel, setShowContactPanel] = useState(true);
  // No celular a lista e a conversa ocupam a tela inteira, uma de cada vez.
  const [mobileConversationOpen, setMobileConversationOpen] = useState(false);
  const [recordingMic, setRecordingMic] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [openPanels, setOpenPanels] = useState<Record<string, boolean>>({});
  const [dragContactId, setDragContactId] = useState<string | null>(null);
  const [dragOrderId, setDragOrderId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const isOpen = (key: string) => Boolean(openPanels[key]);
  const togglePanel = (key: string) => setOpenPanels((prev) => ({ ...prev, [key]: !prev[key] }));

  // Atalhos rápidos configuráveis pelo usuário no rodapé da Sidebar
  const ALL_QUICK_ACTIONS = [
    { id: 'order', label: '新建订单' },
    { id: 'contact', label: '新建联系人' },
    { id: 'meeting', label: '新建预约' },
    { id: 'pix', label: '收款 & 现金' },
    { id: 'api', label: '连接 API' },
  ];
  const [quickActionIds, setQuickActionIds] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('zapflow-quick-actions') || '[]');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch {}
    return ['order', 'contact'];
  });
  const toggleQuickAction = (id: string) => {
    setQuickActionIds((prev) => {
      const next = prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id];
      localStorage.setItem('zapflow-quick-actions', JSON.stringify(next));
      return next;
    });
  };
  const runQuickAction = (id: string) => {
    if (id === 'order') {
      setTab('kanban');
      setShowNewOrder(true);
    } else if (id === 'contact') {
      setTab('inbox');
      setShowNewContact(true);
    } else if (id === 'meeting') {
      setTab('meetings');
      setShowNewMeetForm(true);
    } else if (id === 'pix') {
      setTab('cash');
      setCashSubTab('pix');
    } else if (id === 'api') {
      setTab('agents');
      setAgentsSubTab('conectadas');
      setShowNewToolForm(true);
    }
  };

  // Indicadores econômicos BCB/Câmbio carregados sob demanda via APIs integradas
  const [marketPulse, setMarketPulse] = useState<{ usd?: string; selic?: string; loading?: boolean }>({});
  const loadMarketPulse = async () => {
    setMarketPulse((p) => ({ ...p, loading: true }));
    try {
      const [rUsd, rSelic] = await Promise.all([
        fetch('/api/custom-tools/awesome-cambio/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: 'USD-BRL' }) }).then((r) => r.json()).catch(() => null),
        fetch('/api/custom-tools/brasilapi-taxas/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: '' }) }).then((r) => r.json()).catch(() => null),
      ]);
      let usd = '—';
      let selic = '—';
      try {
        const u = JSON.parse(rUsd?.preview || '{}');
        if (u?.USDBRL?.bid) usd = `¥ ${Number(u.USDBRL.bid).toFixed(2)}`;
      } catch {}
      try {
        const t = JSON.parse(rSelic?.preview || '[]');
        const s = Array.isArray(t) ? t.find((x: any) => String(x.nome).toUpperCase() === 'SELIC') : null;
        if (s?.valor) selic = `${s.valor}% 年化`;
      } catch {}
      setMarketPulse({ usd, selic, loading: false });
      showToast('金融指标已实时更新');
    } catch {
      setMarketPulse({ loading: false });
    }
  };

  const apiTargetLabel = (cat: string) => {
    if (cat.includes('Financeiro')) return '用于财务';
    if (cat.includes('Jurídico')) return '用于对话';
    if (cat.includes('Endereços') || cat.includes('Agenda')) return '用于日程与订单';
    if (cat.includes('Produtos') || cat.includes('Veículos')) return '用于商品目录';
    return '用于 AI 智能体';
  };

  const startMicRecording = async () => {
    if (!selectedContactId) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('麦克风仅支持 HTTPS。请通过 HTTPS 域名访问 ZapFlow（或在本机通过 127.0.0.1 访问）。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };
      mediaRecRef.current = rec;
      rec.start();
      setRecordingMic(true);
      setRecSeconds(0);
      recTimerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch {
      showToast('请在浏览器中允许使用麦克风以录制语音');
    }
  };

  const stopMicRecording = (send: boolean) => {
    const rec = mediaRecRef.current;
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    setRecordingMic(false);
    if (!rec) return;
    rec.onstop = async () => {
      rec.stream.getTracks().forEach((t) => t.stop());
      if (!send || recChunksRef.current.length === 0 || !selectedContactId) return;
      setUploadingMedia(true);
      try {
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const dataUrl: string = await new Promise((resolve) => {
          const fr = new FileReader();
          fr.onloadend = () => resolve(String(fr.result || ''));
          fr.readAsDataURL(blob);
        });
        const r = await fetch(`/api/contacts/${selectedContactId}/audio-upload`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, mode: sendMode }),
        });
        const out = await r.json();
        if (out.ok) {
          await loadMessages(selectedContactId);
          showToast('您的语音已发送到对话中！');
        }
      } finally {
        setUploadingMedia(false);
      }
    };
    rec.stop();
  };

  const handleUploadImageFile = async (file: File) => {
    if (!selectedContactId || !file.type.startsWith('image/')) return;
    setUploadingMedia(true);
    try {
      const dataUrl: string = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onloadend = () => resolve(String(fr.result || ''));
        fr.readAsDataURL(file);
      });
      const r = await fetch(`/api/contacts/${selectedContactId}/image-upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, caption: composerText.trim(), mode: sendMode }),
      });
      const out = await r.json();
      if (out.ok) {
        setComposerText('');
        await loadMessages(selectedContactId);
        showToast(out.vision?.ok ? '图片已由视觉 AI 分析！' : '图片已发送到对话中');
      }
    } finally {
      setUploadingMedia(false);
    }
  };

  const renderAgentAvatar = (name: string, idx: number) => {
    const palettes = [
      ['#6366f1', '#4338ca'],
      ['#0ea5e9', '#1d4ed8'],
      ['#10b981', '#047857'],
      ['#f97316', '#c2410c'],
    ];
    const [c1, c2] = palettes[idx % palettes.length];
    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'ZF';
    return (
      <span
        className="agent-avatar-svg"
        style={{
          background: `linear-gradient(135deg, ${c1}, ${c2})`,
          color: '#ffffff',
          fontWeight: 800,
          fontSize: 13.5,
          letterSpacing: '-0.02em',
        }}
        title={name}
      >
        {initials}
      </span>
    );
  };

  const toggleTheme = () => {
    document.documentElement.classList.add('sem-transicao');
    setTheme((t) => (t === 'light' ? 'dark' : 'light'));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => document.documentElement.classList.remove('sem-transicao'));
    });
  };

  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('zapflow-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(
      NAV_STORAGE_KEY,
      JSON.stringify({ tab, agentsSubTab, connSubTab, cashSubTab }),
    );
  }, [tab, agentsSubTab, connSubTab, cashSubTab]);

  // A tela aberta fica na URL (?tab=...): o link pode ser compartilhado e o Voltar do navegador
  // volta para a tela anterior em vez de sair do app. A 1ª sincronização só corrige a URL.
  const firstNavSync = useRef(true);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('tab') !== tab) {
      url.searchParams.set('tab', tab);
      window.history[firstNavSync.current ? 'replaceState' : 'pushState']({ tab }, '', url);
    }
    firstNavSync.current = false;
  }, [tab]);

  useEffect(() => {
    const onPop = () => {
      const t = new URLSearchParams(window.location.search).get('tab');
      setTab(t && NAV_TABS.includes(t as NavTab) ? (t as NavTab) : 'dashboard');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const rede = useRede();
  const eu = useEu();
  // Recarrega as permissões a cada login (antes rodava só ao abrir a página: quem entrava
  // pela tela de login ficava sem cargo carregado e via o menu inteiro).
  useEffect(() => {
    if (!authUser) return;
    carregarEu().catch(() => {});
    carregarFotos(true);
  }, [authUser]);
  const [perfilAberto, setPerfilAberto] = useState(false);
  // Cada tela fica presa a um módulo do cargo. O servidor recusa de qualquer
  // jeito; aqui é só para não mostrar porta que não abre.
  const MODULO_DA_ABA: Partial<Record<NavTab, string[]>> = {
    dashboard: ['painel'],
    gestao: ['painel'],
    inbox: ['conversas'],
    kanban: ['funil'],
    proposals: ['propostas'],
    contratos: ['contratos'],
    customers: ['clientes'],
    processos: ['processos'],
    tracking: ['rastreamento'],
    meetings: ['agenda'],
    cash: ['financeiro'],
    catalog: ['catalogo'],
    agents: ['consulta', 'agentes'],
    workflow: ['agentes'],
    operations: ['painel'],
    connections: ['configuracoes'],
    pedagio: ['configuracoes'],
  };
  const podeRede = eu.dono || eu.gerenciaEquipe || eu.verAuditoria || rede.dono;
  // O andar da rede aparece para quem tem mais de uma unidade (ou é o dono) ou cuida do cadastro.
  const totalUnidades = rede.empresas.reduce((n, e) => n + e.unidades.filter((u) => u.status === 'ativa').length, 0);
  // Dono com mais de uma unidade tem a Central; quem não é dono e tem várias escolhe em qual entrar.
  const multiDono = rede.carregado && rede.dono && totalUnidades > 1;
  const escolheUnidade = rede.carregado && !rede.dono && totalUnidades > 1;
  // Sala ao vivo (mapa e planta com a equipe) é permissão do cargo; a Ficha da empresa é de quem edita as configurações.
  const veSala = temEspecialNoCargo(eu, 'ver_sala_ao_vivo');
  const veFicha = podeNoCargo(eu, 'configuracoes', 'editar');
  // Gestão é ferramenta de quem toca a unidade: o dono, quem gerencia a equipe e o Financeiro (a visão dele).
  const veGestao = !eu.carregado || eu.dono || eu.gerenciaEquipe || podeNoCargo(eu, 'financeiro');
  const podeAba = (t: NavTab) =>
    t === 'chat' || t === 'mesa' || t === 'equipe' ? true : t === 'rede' ? podeRede : t === 'operations' ? veSala || veFicha : t === 'gestao' ? veGestao : (MODULO_DA_ABA[t] || []).some((m) => podeNoCargo(eu, m));
  const chatNaoLidas = useChatNaoLidas(Boolean(authUser), true);
  // Mural sem ciência + convites sem resposta: o número em "Calendário e mural".
  const [equipePendentes, setEquipePendentes] = useState(0);
  useEffect(() => {
    if (!authUser) return;
    let vivo = true;
    const ler = () =>
      fetch('/api/equipe/pendentes', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => vivo && j && setEquipePendentes(Number(j.total || 0)))
        .catch(() => {});
    ler();
    const t = window.setInterval(ler, 60_000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [authUser, tab]);
  // A Rede mora dentro de Sua Operação. Links antigos (?tab=rede) caem lá.
  // Sua Operação abre no mapa: a empresa aparece lá e um clique entra na operação (a planta).
  const [opsSubTab, setOpsSubTabCru] = useState<OpsSubTab>(() => (entrarDireto ? 'planta' : 'mapa'));
  const [saindoDaOperacao, setSaindoDaOperacao] = useState(false);
  const setOpsSubTab = (t: OpsSubTab) => {
    setSaindoDaOperacao(false);
    setOpsSubTabCru(t);
  };
  const entrarNaUnidade = (id: string) => {
    entrarNaOperacao(id, rede.unidadeAtual?.id, () => setOpsSubTab('planta')).catch((e) => showToast((e as Error).message));
  };
  // O que esta pessoa enxerga no andar da rede (a ordem é a da barra lateral).
  const [redeSecao, setRedeSecao] = useState<RedeSecao>(() => (localStorage.getItem('zf-rede-secao') as RedeSecao) || 'pessoas');
  // Quem acabou de criar a 2ª unidade continua na tela até sair dela: o assistente dos padrões
  // abre ali mesmo (antes a tela pulava para Pessoas e o assistente sumia junto).
  const naTelaDeEmpresas = tab === 'rede' && redeSecao === 'empresas';
  const secoesCadastro: RedeSecao[] = [
    ...(eu.gerenciaEquipe || rede.dono ? (['pessoas', 'cargos'] as RedeSecao[]) : []),
    ...(eu.dono || eu.verAuditoria ? (['auditoria'] as RedeSecao[]) : []),
    // Empresa de uma unidade só: é daqui que ela abre a segunda (e passa a ter a Central).
    ...(rede.dono && (!multiDono || naTelaDeEmpresas) ? (['empresas'] as RedeSecao[]) : []),
  ];
  const secoesRede = secoesCadastro;
  const temRail = podeAba('operations') || (podeAba('rede') && secoesRede.length > 0) || podeAba('connections') || podeAba('pedagio') || podeNoCargo(eu, 'consulta') || podeNoCargo(eu, 'agentes');
  const [filaUnidade, setFilaUnidade] = useState<string | undefined>();
  const irNaRede = (s: RedeSecao, unidade?: string) => {
    localStorage.setItem('zf-rede-secao', s);
    setRedeSecao(s);
    setFilaUnidade(unidade);
    setTab('rede');
  };
  const abrirRede = () => irNaRede(secoesCadastro[0] || secoesRede[0] || 'placar');
  // Seção que a pessoa não pode ver (cargo mudou, link antigo): cai na primeira que pode.
  useEffect(() => {
    if (tab === 'rede' && eu.carregado && rede.carregado && secoesRede.length && !secoesRede.includes(redeSecao)) setRedeSecao(secoesRede[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, redeSecao, eu.carregado, rede.carregado, secoesRede.join()]);
  // Gestão sem permissão (link antigo, atalho da mesa): volta para a Minha mesa.
  useEffect(() => {
    if (tab === 'gestao' && eu.carregado && !veGestao) setTab('mesa');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, eu.carregado, veGestao]);
  // Sem a Sala ao vivo: só a Ficha (se edita as configurações); sem nenhuma das duas, vai para a Minha mesa.
  useEffect(() => {
    if (tab !== 'operations' || !eu.carregado) return;
    if (!veSala && !veFicha) setTab('mesa');
    else if (!veSala && opsSubTab !== 'ficha') setOpsSubTab('ficha');
    else if (!veFicha && opsSubTab === 'ficha') setOpsSubTab('mapa');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, opsSubTab, eu.carregado, veSala, veFicha]);
  // Cargo sem painel não tem sala: vai para a rede.
  useEffect(() => {
    if (tab === 'operations' && eu.carregado && !podeNoCargo(eu, 'painel') && !veSala && !veFicha && secoesRede.length) setTab('rede');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, eu.carregado, secoesRede.join()]);
  // Entrada: escolha, Central ou empresa. Vale para esta aba até sair da conta.
  const [entrada, setEntradaCru] = useState<Entrada | null>(() => entradaDaSessao());
  const mudarEntrada = (e: Entrada) => {
    definirEntrada(e);
    setEntradaCru(e);
  };
  // Troca de ambiente com animação: a Central "sobe" um andar, a empresa "desce".
  const irPara = (e: 'central' | 'empresa', depois?: () => void) =>
    trocarDeAmbiente(e === 'central' ? 'para-central' : 'para-empresa', () => {
      mudarEntrada(e);
      depois?.();
    });
  // A camada de boas-vindas sai quando a tela de baixo já tem o que mostrar.
  useEffect(() => {
    if (data && entrada !== null) telaPronta();
  }, [data, entrada]);
  // O painel (e não a tela de carregando, a escolha ou a Central) está na tela.
  const mostraPainel =
    Boolean(authChecked && authUser && data) &&
    !(entrada === null && !rede.carregado) &&
    !(entrada === 'escolher' && (multiDono || escolheUnidade)) &&
    !(entrada === 'central' && multiDono);
  const entraNaTela = useEntradaDaTela(mostraPainel);
  // Fim dos primeiros passos (PrimeiraConta.tsx): leva a pessoa até o botão de verdade.
  const fimPrimeiraConta = (fim: FimPrimeiraConta) => {
    if (fim.depois === 'whatsapp') {
      setOnboardingStart('whatsapp');
      setShowOnboarding(true);
      return;
    }
    if (fim.depois === 'cadastrar') {
      irNaRede('empresas');
      mostrarDestaque({
        id: 'pc-cadastrar',
        alvo: 'nova-unidade',
        titulo: '点击"门店"',
        texto: '为这家企业开设分公司。如果是另一家企业，请使用上方的"新建企业"。',
        aoClicar: 'espera',
      });
      return;
    }
    if (fim.escolha === 'varias') {
      mostrarDestaque({
        id: 'pc-depois',
        alvo: 'pessoas-e-cargos',
        titulo: '登记另一家门店',
        texto: '在这里，点击"开设另一家门店"。有两家门店后，中心会自动启用。',
      });
      return;
    }
    mostrarDestaque({
      id: 'pc-conexoes',
      alvo: 'configuracoes',
      titulo: '在这里连接 WhatsApp',
      texto: '在"设置"的"连接"标签页中。AI 和 Pix 也在那里。',
      aoClicar: 'espera',
    });
  };
  const fimPrimeiraContaRef = useRef(fimPrimeiraConta);
  fimPrimeiraContaRef.current = fimPrimeiraConta;
  useEffect(() => {
    const ouvir = (e: Event) => fimPrimeiraContaRef.current((e as CustomEvent<FimPrimeiraConta>).detail);
    window.addEventListener('zapflow:primeira-conta', ouvir);
    return () => window.removeEventListener('zapflow:primeira-conta', ouvir);
  }, []);
  // Abriu Configurações pelo balão: o próximo é o botão que conecta o número.
  useEffect(() => {
    if (tab !== 'connections' || destaqueAtual() !== 'pc-conexoes') return;
    mostrarDestaque({
      id: 'pc-numero',
      alvo: 'novo-numero',
      titulo: '点击"新建号码"',
      texto: '可以选择二维码（快速测试），或 Meta 官方 API。',
    });
  }, [tab]);
  // A segunda unidade saiu durante os primeiros passos: a Central ligou, e o balão leva até ela.
  useEffect(() => {
    if (!multiDono || destaqueAtual() !== 'pc-cadastrar') return;
    mostrarDestaque({
      id: 'pc-central',
      alvo: 'central',
      titulo: '好了，中心已启用',
      texto: '它把各门店汇集到一处：记分板、队列、地图和团队。',
      acao: { rotulo: '打开中心', fazer: () => irPara('central') },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiDono]);

  // "Abrir na Central" de dentro de uma unidade (ex.: Regras de trabalho).
  useEffect(() => {
    const abrir = () => irPara('central');
    window.addEventListener('zapflow:abrir-central', abrir);
    return () => window.removeEventListener('zapflow:abrir-central', abrir);
  });

  useEffect(() => {
    if (authUser) carregarRede().catch(() => {});
  }, [authUser]);
  useEffect(() => {
    if (entrada || !rede.carregado) return;
    if (!multiDono && !escolheUnidade) return mudarEntrada('empresa');
    // O dono da rede entra sempre pelo Início da Central (de lá abre a unidade que quiser).
    if (multiDono) {
      try {
        sessionStorage.removeItem('zf-central-aba');
      } catch {}
      return mudarEntrada('central');
    }
    const lembrada = entradaLembrada();
    if (lembrada === 'empresa') mudarEntrada('empresa');
    else mudarEntrada('escolher');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrada, rede.carregado, multiDono, escolheUnidade]);

  // Conversa pedida na fila da rede antes de trocar de unidade.
  useEffect(() => {
    const c = conversaPedida();
    if (c) {
      setSelectedContactId(c);
      setTab('inbox');
    }
  }, []);
  useEffect(() => {
    if (!eu.carregado || podeAba(tab)) return;
    const primeira = NAV_TABS.find((t) => podeAba(t));
    if (primeira) setTab(primeira);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eu, tab]);
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const saveAgentSkill = async (agentId: string, skillId: string, enabled: boolean) => {
    if (skillSavesInFlight.current.has(agentId)) return;
    const agent = data?.agents.find(item => item.id === agentId);
    if (!agent) return;
    skillSavesInFlight.current.add(agentId);
    setSavingSkillAgents([...skillSavesInFlight.current]);
    setSkillSaveError('');
    const skills = enabled ? [...new Set([...(agent.skills || []), skillId])] : (agent.skills || []).filter(id => id !== skillId);
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ skills }),
      });
      if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error(`服务器响应格式不符合 API 规范（HTTP ${response.status}）。请用 npm start 重启 ZapFlow 服务器并刷新页面。`);
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `HTTP 错误 ${response.status}`);
      if (!result.ok || !Array.isArray(result.skills)) throw new Error('服务器未确认已保存的技能。请重启 ZapFlow 服务器后重试。');
      setData(previous => previous ? { ...previous, agents: previous.agents.map(item => item.id === agentId ? { ...item, skills: result.skills } : item) } : previous);
      showToast(`技能已${enabled ? '关联到' : '从以下智能体移除：'} ${agent.name}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : '无法连接到服务器。';
      setSkillSaveError(message);
      showToast(`保存失败：${message}`);
    } finally {
      skillSavesInFlight.current.delete(agentId);
      setSavingSkillAgents([...skillSavesInFlight.current]);
    }
  };

  // O fechamento do dia completo não vem no bootstrap (custava 1 s a cada recarga): busca na hora.
  const comFechamentoDoDia = async (abrir: (d: BootstrapData) => void) => {
    if (!data) return;
    try {
      const r = await fetch('/api/daily-close');
      const dailyClose = r.ok ? await r.json() : data.dailyClose;
      abrir({ ...data, dailyClose });
    } catch {
      abrir(data);
    }
  };
  const abrirFechamentoDoDia = () => comFechamentoDoDia(openDailyCloseExecutiveReport);

  const loadBootstrap = async (daysOverride?: number | unknown) => {
    const d = typeof daysOverride === 'number' ? daysOverride : dashDays;
    let json: BootstrapData;
    try {
      const res = await fetch(`/api/bootstrap?days=${d}`);
      if (res.status === 401) {
        setAuthUser(null);
        setData(null);
        return;
      }
      if (!res.ok) throw new Error(`服务器返回 ${res.status}`);
      json = await res.json();
    } catch (err) {
      // Sem isso, a primeira carga que falha deixa a tela presa em "Abrindo o caderno de operações..."
      setLoadError(err instanceof Error ? err.message : '网络错误');
      return;
    }
    setLoadError('');
    setData(json);
    versaoContatosRef.current = json.contatosVersao || '';
    setAiProvider(json.aiConfig.provider || 'openai');
    setAiModel(json.aiConfig.model || 'gpt-5-mini');
    setAiKey(json.aiConfig.apiKey || '');
    setAiAutoReply(json.aiConfig.autoReply !== false);
    if (json.voiceConfig) {
      setVoiceEngine(json.voiceConfig.engine || 'builtin');
      setVoiceDefault(json.voiceConfig.defaultVoice || 'zh-CN-XiaoxiaoNeural');
      setElevenKey(json.voiceConfig.elevenLabsKey ? '••••••••' : '');
      setElevenVoiceId(json.voiceConfig.elevenLabsVoiceId || '');
      setVsUrl(json.voiceConfig.voiceStudioUrl || 'http://127.0.0.1:3900');
    }
    if (json.pixConfig) {
      setPixKey(json.pixConfig.key || '');
      setPixMerchant(json.pixConfig.merchantName || 'ZAPFLOW');
      setPixCity(json.pixConfig.city || 'SAO PAULO');
    }
    if (!selectedContactId && json.contacts.length > 0) {
      setSelectedContactId(json.contacts[0].id);
      setMeetContactId(json.contacts[0].id);
    }
  };

  useEffect(() => {
    if (data) loadBootstrap(dashDays);
  }, [dashDays]);

  useEffect(() => {
    return subscribeZapFlowSync(({ domains }) => {
      if (domains.includes('all') || domains.includes('dashboard') || domains.includes('agenda') || domains.includes('connections')) {
        loadBootstrap();
      }
    });
  }, [dashDays]);

  // Conversa aberta agora: resposta atrasada de outra conversa (troca rápida de contato) é descartada.
  const openContactRef = useRef(selectedContactId);
  // Versão da lista de clientes que está na tela (ver /api/contacts?versao=).
  const versaoContatosRef = useRef('');
  useEffect(() => {
    openContactRef.current = selectedContactId;
    // Trocou de conversa: o texto fica guardado com o cliente para quem foi escrito.
    if (conversaDoCampoRef.current !== selectedContactId) {
      const r = trocarConversa(rascunhosRef.current, conversaDoCampoRef.current, composerTextRef.current, selectedContactId);
      rascunhosRef.current = r.rascunhos;
      conversaDoCampoRef.current = selectedContactId;
      setComposerText(r.texto);
      setSendMode(r.modo);
    }
  }, [selectedContactId]);

  const loadMessages = async (cid: string) => {
    if (!cid) return;
    try {
      const res = await fetch(`/api/contacts/${cid}/messages?notas=1`);
      if (!res.ok) return; // mantém o que já está na tela em vez de quebrar o .map com um objeto de erro
      const list = await res.json();
      if (cid === openContactRef.current && Array.isArray(list)) setMessages(list);
    } catch {
      // Falha de rede: mantém as mensagens que já estão na tela.
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/auth/status');
        const st = await res.json();
        if (!active) return;
        setAuthInitialized(Boolean(st.initialized));
        // Conta nova que ainda não terminou os primeiros passos vê a primeira conta; quem atualizou
        // vê as novidades. As duas são tela inteira antes do painel.
        const verPrimeiraConta = new URLSearchParams(window.location.search).get('preview') === 'primeira-conta';
        if (st.authenticated && st.user) {
          if (verPrimeiraConta || primeiraContaPendente(st.user.id)) abrirPrimeiraConta(st.user.id, st.user.name || '', verPrimeiraConta);
          else if (novidadesPendentes(st.user.id)) fecharCortina(String(st.user.id));
        }
        setAuthUser(st.authenticated ? st.user : null);
      } catch {
        if (active) setAuthUser(null);
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authUser) {
      loadBootstrap();
    }
  }, [authUser]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    definirEntrada(null);
    setEntradaCru(null);
    setAuthUser(null);
    setData(null);
  };

  useEffect(() => {
    // Só quem abre Conversas lê o histórico (os outros cargos levariam 403 à toa).
    if (selectedContactId && podeAba('inbox')) loadMessages(selectedContactId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedContactId, eu.carregado]);

  // Conversas ao vivo: com a aba Conversas aberta, busca mensagens e lista de contatos a cada 4 s
  // (e na hora em que a janela volta ao foco). Antes só atualizava com F5.
  useEffect(() => {
    if (tab !== 'inbox' || !authUser) return;
    let busy = false;
    let voltas = 0;
    const tick = async () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      try {
        const cid = openContactRef.current;
        // Pergunta só "mudou?" (204 = não). A cada ~1 min baixa inteira, por garantia.
        const versao = ++voltas % 15 === 0 ? '' : versaoContatosRef.current;
        const [contactsRes, msgsRes] = await Promise.all([
          fetch(versao ? `/api/contacts?versao=${encodeURIComponent(versao)}` : '/api/contacts'),
          cid ? fetch(`/api/contacts/${cid}/messages?notas=1`) : Promise.resolve(null),
        ]);
        if (contactsRes.status === 200) {
          versaoContatosRef.current = contactsRes.headers.get('X-Contatos-Versao') || '';
          const contacts = await contactsRes.json();
          if (Array.isArray(contacts)) setData((prev) => (prev ? { ...prev, contacts } : prev));
        }
        if (msgsRes?.ok && cid === openContactRef.current) {
          const list = await msgsRes.json();
          if (Array.isArray(list)) setMessages((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
        }
      } catch {
        // rede caiu: tenta de novo no próximo ciclo
      } finally {
        busy = false;
      }
    };
    const iv = setInterval(tick, 4000);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [tab, authUser]);

  useEffect(() => {
    if (tab !== 'connections') return;
    const iv = setInterval(async () => {
      try {
        const r = await fetch('/api/whatsapp/status');
        const wa = await r.json();
        setData((prev) => (prev ? { ...prev, whatsapp: wa } : prev));
      } catch {}
    }, 2500);
    return () => clearInterval(iv);
  }, [tab]);

  const selectedContact = useMemo(
    () => data?.contacts.find((c) => c.id === selectedContactId) || null,
    [data, selectedContactId]
  );

  // Multiatendimento: quem atende cada conversa, a fila e os números da unidade.
  const [filaFiltro, setFilaFiltro] = useState<'minhas' | 'fila' | 'todas'>('todas');
  const [numeroFiltro, setNumeroFiltro] = useState('');
  // Setores (como no Pulso): a Central de atendimento aparece no lugar da conversa.
  const [setorFiltro, setSetorFiltro] = useState<SetorFiltro>('all');
  const [centralAberta, setCentralAberta] = useState(true);
  const [gerindoSetores, setGerindoSetores] = useState(false);
  const { central, recarregar: recarregarCentral } = useCentralAtendimento(tab === 'inbox');
  const [atendimento, setAtendimento] = useState<{
    eu: string | null;
    veTodas: boolean;
    atendentes: { id: string; nome: string }[];
    setores: { id: string; nome: string; cor: string; membros: string[] }[];
    numeros: { id: string; nome: string; cor: string; status: string }[];
  }>({ eu: null, veTodas: true, atendentes: [], setores: [], numeros: [] });
  const carregarAtendimento = useCallback(() => {
    Promise.all([fetch('/api/conversas/atendentes').then((r) => (r.ok ? r.json() : null)), fetch('/api/conversas/numeros').then((r) => (r.ok ? r.json() : null))])
      .then(([a, n]) => setAtendimento({ eu: a?.eu || null, veTodas: a ? Boolean(a.veTodas) : true, atendentes: a?.atendentes || [], setores: a?.setores || [], numeros: n?.numeros || [] }))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (tab !== 'inbox') return;
    carregarAtendimento();
    setCentralAberta(true);
  }, [tab, carregarAtendimento]);
  async function mudarAtendimento(contactId: string, acao: 'assumir' | 'liberar' | 'transferir' | 'setor' | 'finalizar' | 'reabrir', userId?: string, setorId?: string | null) {
    const r = await fetch(`/api/conversas/${contactId}/atendimento`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, userId, setorId }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return showToast(j.error || '无法更改接待状态。');
    const setorNome = atendimento.setores.find((x) => x.id === setorId)?.nome;
    showToast(
      acao === 'assumir'
        ? '对话已由你接待。'
        : acao === 'liberar'
          ? '对话已退回队列。'
          : acao === 'setor'
            ? setorNome ? `对话已进入 ${setorNome} 队列。` : '对话未分配部门。'
            : acao === 'finalizar'
              ? '接待已结束。如果客户再次发消息，会自动重新打开。'
              : acao === 'reabrir'
                ? '接待已重新打开。'
                : `对话已转交给 ${j.atendenteNome}。`
    );
    // Finalizar pode ter mandado a mensagem de encerramento: ela aparece na conversa.
    await Promise.all([loadBootstrap(), recarregarCentral(), acao === 'finalizar' ? loadMessages(contactId) : null]);
  }
  // Distribuição automática: avisa quando chega conversa nova para mim.
  const minhasAntes = useRef<Set<string> | null>(null);
  useEffect(() => {
    const minhas = central?.eu?.minhas;
    if (!minhas) return;
    const agora = new Set(minhas.map((m) => m.id));
    const antes = minhasAntes.current;
    minhasAntes.current = agora;
    if (!antes || !central?.distribuicao?.ligada) return;
    const novas = minhas.filter((m) => !antes.has(m.id));
    if (novas.length === 1) showToast(`新对话分配给你：${novas[0].nome}`);
    else if (novas.length > 1) showToast(`有 ${novas.length} 个新对话分配给你。`);
    if (novas.length) void loadBootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [central]);
  async function mudarDisponivel(disponivel: boolean) {
    await fetch('/api/conversas/presenca', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ disponivel }) });
    showToast(disponivel ? '你当前在线。' : '你当前暂离。');
    await recarregarCentral();
  }

  const contatosDaCaixa = useMemo(() => {
    const eu = atendimento.eu;
    return (data?.contacts || []).filter((c) => {
      // Sem "ver as conversas de todos": só as minhas e as da fila.
      if (!atendimento.veTodas && c.atendente_id && c.atendente_id !== eu) return false;
      // Fila de setor com gente fixa: só quem atende nele.
      const setor = c.setor_id ? atendimento.setores.find((x) => x.id === c.setor_id) : null;
      if (!atendimento.veTodas && !c.atendente_id && setor && setor.membros.length && !setor.membros.includes(eu || '')) return false;
      if (numeroFiltro && c.wa_numero_id !== numeroFiltro) return false;
      if (setorFiltro === 'none' && setor) return false;
      if (setorFiltro !== 'all' && setorFiltro !== 'none' && c.setor_id !== setorFiltro) return false;
      return true;
    });
  }, [data, atendimento, numeroFiltro, setorFiltro]);
  const contagemFila = useMemo(
    () => ({
      minhas: contatosDaCaixa.filter((c) => c.atendente_id && c.atendente_id === atendimento.eu).length,
      fila: contatosDaCaixa.filter((c) => !c.atendente_id).length,
      todas: contatosDaCaixa.length,
    }),
    [contatosDaCaixa, atendimento.eu]
  );

  const filteredContacts = useMemo(() => {
    const list = contatosDaCaixa.filter((c) => (filaFiltro === 'minhas' ? c.atendente_id && c.atendente_id === atendimento.eu : filaFiltro === 'fila' ? !c.atendente_id : true));
    const q = contactSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        telefoneCasaComBusca(c.phone, q) ||
        (c.dossier?.pain || '').toLowerCase().includes(q)
    );
  }, [contatosDaCaixa, filaFiltro, atendimento.eu, contactSearch]);
  // A lista desenha 60 conversas e traz mais ao rolar (10 mil de uma vez travava a tela).
  const paginaConversas = useAosPoucos(filteredContacts, 60, [filaFiltro, contactSearch]);

  const handleSendAudio = async () => {
    if (!selectedContact || !composerText.trim()) {
      showToast('请输入要转换为语音的消息文本');
      return;
    }
    setSendingAudio(true);
    try {
      const res = await fetch(`/api/contacts/${selectedContact.id}/send-audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: composerText, voiceId: voiceDefault }),
      });
      const out = await res.json();
      if (!res.ok || !out.ok) {
        showToast(out.error || '生成语音失败');
        return;
      }
      setComposerText('');
      await Promise.all([loadMessages(selectedContact.id), loadBootstrap()]);
      showToast(`语音已生成（${out.provider}）并添加到对话中`);
    } finally {
      setSendingAudio(false);
    }
  };

  const handleSendPix = async () => {
    if (!selectedContact) return;
    if (!pixKey.trim()) {
      showToast('请先在"连接"标签页中登记你的 Pix 收款码');
      setTab('connections');
      return;
    }
    const res = await fetch(`/api/contacts/${selectedContact.id}/pix`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: Number(pixAmount || selectedContact.deal_value || 0),
        description: pixDesc || `收款 ${selectedContact.name}`,
      }),
    });
    const out = await res.json();
    if (!res.ok || !out.ok) {
      showToast(out.error || '生成 Pix 失败');
      return;
    }
    setShowPixBar(false);
    setPixAmount('');
    setPixDesc('');
    await Promise.all([loadMessages(selectedContact.id), loadBootstrap()]);
    showToast('已生成带二维码的 Pix 收款');
  };

  // Texto enviado sai do campo (ou do rascunho, se a pessoa já trocou de conversa).
  const limparEnviado = (enviadoPara: string, textoEnviado: string) => {
    const r = depoisDeEnviar(rascunhosRef.current, {
      enviadoPara,
      textoEnviado,
      conversaAberta: openContactRef.current,
      textoAtual: composerTextRef.current,
    });
    rascunhosRef.current = r.rascunhos;
    if (r.texto !== composerTextRef.current) setComposerText(r.texto);
  };

  const handleSendMessage = async () => {
    if (!selectedContact || !composerText.trim()) return;
    // Enter duas vezes rápido: a segunda é ignorada enquanto a primeira está saindo.
    if (!travaEnvioRef.current.pegar()) return;
    const text = composerText;
    const para = selectedContact.id;
    setSending(true);
    if (sendMode === 'nota') {
      // Nota interna: fica só para a equipe, não vai para o WhatsApp nem para a IA.
      try {
        const res = await fetch(`/api/contacts/${selectedContact.id}/notas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto: text }),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.error || `服务器返回 ${res.status}`);
        limparEnviado(para, text);
        await loadMessages(selectedContact.id);
        showToast('内部备注已保存。客户看不到。');
      } catch (err) {
        showToast(`保存备注失败（${err instanceof Error ? err.message : '网络错误'}）。文本仍保留在输入框中。`);
      } finally {
        travaEnvioRef.current.soltar();
        setSending(false);
      }
      return;
    }
    try {
      const res = await fetch(`/api/contacts/${selectedContact.id}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode: sendMode }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `服务器返回 ${res.status}`);
      // Só limpa depois de salvo, e só se a pessoa não começou a digitar outra coisa.
      limparEnviado(para, text);
      await Promise.all([loadMessages(selectedContact.id), loadBootstrap()]);
      if (out.repetida) showToast('这条消息刚刚已经发送过了。');
      else if (out.simulated) showToast(`由 ${out.aiReply?.agentName || 'AI 智能体'} 回复`);
      else showToast(out.sentViaWhatsApp ? '消息已通过 WhatsApp 发送' : '已保存到对话（开启二维码连接后才会实际发送）');
    } catch (err) {
      showToast(`发送失败（${err instanceof Error ? err.message : '网络错误'}）。文本仍保留在输入框。`);
    } finally {
      travaEnvioRef.current.soltar();
      setSending(false);
    }
  };

  const apagarNota = async (contactId: string, notaId: string) => {
    try {
      const res = await fetch(`/api/contacts/${contactId}/notas/${notaId}`, { method: 'DELETE' });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `服务器返回 ${res.status}`);
      setMessages((cur) => cur.filter((m) => m.id !== notaId));
      showToast('备注已删除');
    } catch (err) {
      showToast(`删除失败：${err instanceof Error ? err.message : '错误'}`);
    }
  };

  const handleGenerateProposal = async (contactId: string, productId?: string | null) => {
    const res = await fetch('/api/proposals/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contact_id: contactId, product_id: productId || undefined }),
    });
    const prop = await res.json();
    if (prop.id) {
      await loadBootstrap();
      showToast('提案已生成并保存到商品目录');
    }
  };

  // Follow-up não sai direto: vira rascunho no campo de mensagem para o atendente ajustar e enviar.
  const [draftingFollowup, setDraftingFollowup] = useState(false);
  const handleFollowup = async (contactId: string) => {
    setDraftingFollowup(true);
    try {
      const res = await fetch(`/api/contacts/${contactId}/followup/draft`, { method: 'POST' });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.text) throw new Error(out.error || `服务器返回 ${res.status}`);
      if (contactId !== openContactRef.current) return;
      setSendMode('human');
      setComposerText(String(out.text).replace(/\s*\n+\s*/g, ' '));
      requestAnimationFrame(() => composerRef.current?.focus());
      showToast(out.source === 'ia' ? 'AI 已写好跟进内容。请调整后发送。' : '模板跟进内容已填入输入框。请调整后发送。');
    } catch (err) {
      showToast(`生成跟进失败：${err instanceof Error ? err.message : '错误'}`);
    } finally {
      setDraftingFollowup(false);
    }
  };

  const handleMoveStage = async (contactId: string, stage: Contact['stage']) => {
    const prevContacts = data?.contacts || [];
    setData((prev) =>
      prev
        ? {
            ...prev,
            contacts: prev.contacts.map((c) => (c.id === contactId ? { ...c, stage } : c)),
          }
        : prev
    );
    try {
      const res = await fetch('/api/kanban/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'commercial', entityId: contactId, toStage: stage }),
      });
      const out = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !out.ok) throw new Error(out.error || '更改阶段失败。');
      await loadBootstrap();
      emitZapFlowSync(['kanban', 'dashboard', 'finance']);
      if (out.paymentNotice) {
        showToast(out.paymentNotice);
      } else {
        const label = [...(data?.commercialStages || STAGES), ...(data?.funis || []).flatMap((f) => f.etapas)].find((s) => s.id === stage)?.label || stage;
        showToast(`线索已移动到 ${label}`);
      }
    } catch (err: any) {
      setData((prev) => (prev ? { ...prev, contacts: prevContacts } : prev));
      showToast(`移动阶段失败：${err?.message || '已恢复原位置'}`);
    }
  };

  const handleMoveOrderStage = async (orderId: string, op_stage: string) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            orders: prev.orders.map((o) => (o.id === orderId ? { ...o, op_stage: op_stage as OrderItem['op_stage'] } : o)),
          }
        : prev
    );
    await fetch(`/api/orders/${orderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op_stage }),
    });
    await loadBootstrap();
    const label = data?.operationalStages.find((s) => s.id === op_stage)?.label || op_stage;
    showToast(`订单已移动到 ${label}`);
  };

  const copyText = async (txt: string, label: string) => {
    const ok = await copyToClipboard(txt);
    showToast(ok ? `${label} 已复制` : '无法复制');
  };

  if (!authChecked) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--tinta-2)' }}>
        正在验证安全会话...
      </div>
    );
  }

  const previewInstalacao = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === 'instalacao';
  if (previewInstalacao) {
    return <AuthGate preview initialized={false} onAuthenticated={() => window.location.assign('/')} />;
  }

  if (!authUser) {
    return (
      <AuthGate
        initialized={authInitialized}
        onAuthenticated={(u, opts) => {
          setAuthInitialized(true);
          pedirBoasVindas(u.name || '');
          if (!opts?.firstSetup && !primeiraContaPendente(u.id) && novidadesPendentes(u.id)) fecharCortina(String(u.id));
          setAuthUser(u);
          // Primeira instalação: a conta nova não vê "o que mudou", ela ganha os primeiros passos
          // (uma empresa ou várias). WhatsApp, IA e Pix ficam para quando ela quiser.
          if (opts?.firstSetup) {
            marcarNovidadesVistas(u.id);
            marcarPrimeiraConta(u.id);
            abrirPrimeiraConta(u.id, u.name || '');
          } else if (primeiraContaPendente(u.id)) {
            abrirPrimeiraConta(u.id, u.name || '');
          }
        }}
      />
    );
  }

  if (!data) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--tinta-2)' }}>
        {loadError ? (
          <div role="alert" style={{ display: 'grid', gap: 12, justifyItems: 'center', textAlign: 'center' }}>
            <span>无法加载数据（{loadError}）。</span>
            <button className="btn btn-acao" type="button" onClick={() => { setLoadError(''); loadBootstrap(); }}>
              重试
            </button>
          </div>
        ) : (
          '正在打开运营台账...'
        )}
      </div>
    );
  }

  if (entrada === null && !rede.carregado) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--tinta-2)' }}>正在打开…</div>;
  }
  if (entrada === 'escolher' && (multiDono || escolheUnidade)) {
    return <EscolhaEntrada nome={authUser.name || ''} onCentral={() => irPara('central')} onSair={handleLogout} />;
  }
  if (entrada === 'central' && multiDono) {
    return (
      <>
        <CentralMultiempresa
          nome={authUser.name || ''}
          onPerfil={() => setPerfilAberto(true)}
          onSair={handleLogout}
          onToast={showToast}
          onEntrarAqui={() => irPara('empresa')}
          onAbrirConversaAqui={(id) =>
            irPara('empresa', () => {
              setSelectedContactId(id);
              setTab('inbox');
            })
          }
        />
        <MeuPerfil aberto={perfilAberto} fechar={() => setPerfilAberto(false)} tema={theme} trocarTema={toggleTheme} sair={handleLogout} onToast={showToast} />
        {toast && <div className="aviso-flutuante">{toast}</div>}
      </>
    );
  }

  const commercialStages = data.commercialStages?.length ? data.commercialStages : STAGES;
  // Etapas de todos os funis (para dar nome a qualquer etapa) e as do funil de cada cliente.
  const todasEtapasComerciais = [...commercialStages, ...(data.funis || []).filter((f) => !f.principal).flatMap((f) => f.etapas)];
  const etapasDoContato = (c: Contact) => (c.funil_id ? data.funis?.find((f) => f.id === c.funil_id)?.etapas : null) || commercialStages;
  const operationalStages = data.operationalStages?.length ? data.operationalStages : OP_STAGES;
  const allAgentSkills = [...(data.importedAgentSkills || []), ...AGENT_SKILLS];
  const isNewSkill = (skill: AgentSkillItem) => {
    if (!skill.sourceUrl && !skill.importedAt) return false;
    if (!skill.importedAt) return true;
    const ageMs = Date.now() - new Date(skill.importedAt).getTime();
    return Number.isFinite(ageMs) && ageMs < 7 * 24 * 60 * 60 * 1000;
  };
  const skillCategories = ['Todas', ...Array.from(new Set(allAgentSkills.map((skill) => skill.category)))];
  const visibleAgentSkills = allAgentSkills.filter((skill) => {
    const matchesCategory = skillCategoryFilter === 'Todas' || skill.category === skillCategoryFilter;
    const query = skillSearch.trim().toLowerCase();
    return matchesCategory && (!query || `${skill.name} ${skill.description} ${skill.category}`.toLowerCase().includes(query));
  });
  const meta = tab === 'agents' && (agentsSubTab === 'agentes' || agentsSubTab === 'skills')
    ? { ...SCREEN_META[tab], title: '智能体' }
    : SCREEN_META[tab];
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'zapflow-crm': {
          url: data.mcp.endpoint,
          headers: { Authorization: `Bearer ${data.mcp.token}` },
        },
      },
    },
    null,
    2
  );

  const consultaStage = tab === 'agents' && agentsSubTab === 'consulta';
  const agentsStage = tab === 'agents' && (agentsSubTab === 'agentes' || agentsSubTab === 'skills');
  const operationsStage = tab === 'operations';

  return (
    <div className={`app-shell ${entraNaTela ? 'entra' : ''} ${menuAberto ? 'menu-aberto' : ''} ${sidebarMini ? 'sidebar-mini' : ''} ${consultaStage ? 'consulta-stage' : ''} ${agentsStage ? 'agents-stage' : ''} ${operationsStage ? 'operations-stage' : ''}`}>
      {telaEstreita && <button type="button" className="menu-fundo" aria-label="关闭菜单" tabIndex={-1} onClick={() => setMenuAberto(false)} />}
      <div
        className="sidebar-wrap"
        inert={telaEstreita && !menuAberto ? true : undefined}
        onClickCapture={(e) => {
          // Na gaveta, escolher um item do menu fecha a gaveta.
          if (telaEstreita && (e.target as HTMLElement).closest('.nav-item, .sb-rail-item, .sb-central, .sb-footer-btn')) setMenuAberto(false);
        }}
      >
        <button
          className="sb-mid-toggle"
          type="button"
          onClick={() => setSidebarMini((v) => !v)}
          aria-label={sidebarMini ? '展开侧边栏' : '收起侧边栏'}
          title={sidebarMini ? '展开侧边栏' : '收起侧边栏'}
        >
          {sidebarMini ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>

        <aside className={`sidebar ${sidebarMini ? 'mini' : ''}`} aria-label="主导航">
          <div className="brand-bar">
            <div className="brand-left">
              <ZapFlowLogo
                size={42}
                title={sidebarMini ? '展开菜单' : 'ZapFlow OS'}
                onClick={() => sidebarMini && setSidebarMini(false)}
              />
              {!sidebarMini && (
                <div style={{ minWidth: 0 }}>
                  <div className="brand-sub">{data.companyProfile?.companyName || '本地运营'}</div>
                  <div className="brand-word">
                    ZapFlow
                  </div>
                </div>
              )}
            </div>
          </div>

          {multiDono && (
            <button type="button" className="sb-central" data-guia="central" onClick={() => irPara('central')} title="返回多企业中心">
              <LayoutGrid size={15} aria-hidden />
              {!sidebarMini && <span>中心</span>}
              {!sidebarMini && <small>{totalUnidades} 家门店</small>}
            </button>
          )}
          <RedeSwitcher mini={sidebarMini} onGerenciar={() => (multiDono ? irPara('central') : abrirRede())} />

          <nav className="nav-list" aria-label="主菜单">
            {!sidebarMini && <p className="sb-secao">我的工作</p>}
            <button
              className={`nav-item ${tab === 'mesa' ? 'active' : ''}`}
              type="button"
              title="我的工作台：我的一天"
              onClick={() => setTab('mesa')}
            >
              <span className="nav-item-left">
                <Sun size={17} />
                {!sidebarMini && '我的工作台'}
              </span>
            </button>
            <button
              hidden={!podeAba('inbox')}
              className={`nav-item ${tab === 'inbox' ? 'active' : ''}`}
              type="button"
              title="对话"
              onClick={() => setTab('inbox')}
            >
              <span className="nav-item-left">
                <MessageSquare size={17} />
                {!sidebarMini && '对话'}
              </span>
              {!sidebarMini &&
                ((data.unifiedMetrics?.sidebar.inboxAwaiting ?? 0) > 0 ? (
                  <span className="nav-badge-red" title="等待回复的对话">
                    {data.unifiedMetrics?.sidebar.inboxAwaiting}
                  </span>
                ) : (
                  <span className="nav-count" title="对话总数">
                    {data.unifiedMetrics?.sidebar.inboxTotal ?? data.contacts.length}
                  </span>
                ))}
              {sidebarMini && (data.unifiedMetrics?.sidebar.inboxAwaiting ?? 0) > 0 && (
                <span className="nav-badge-dot">{data.unifiedMetrics?.sidebar.inboxAwaiting}</span>
              )}
            </button>
            <button
              hidden={!podeAba('meetings')}
              className={`nav-item ${tab === 'meetings' ? 'active' : ''}`}
              type="button"
              title="日程"
              onClick={() => setTab('meetings')}
            >
              <span className="nav-item-left">
                <Calendar size={17} />
                {!sidebarMini && '日程'}
              </span>
              {!sidebarMini && (
                <span
                  className="nav-count"
                  title="已安排的会议（点击新建）"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTab('meetings');
                    setShowNewMeetForm(true);
                  }}
                >
                  {data.unifiedMetrics?.sidebar.meetingsUpcoming ?? data.meetings.filter((m) => m.status === 'scheduled').length}
                </span>
              )}
            </button>
            <button
              hidden={!podeAba('kanban')}
              className={`nav-item ${tab === 'kanban' ? 'active' : ''}`}
              type="button"
              title="销售漏斗 & 订单"
              onClick={() => setTab('kanban')}
            >
              <span className="nav-item-left">
                <Layers size={17} />
                {!sidebarMini && '销售漏斗 & 订单'}
              </span>
              {!sidebarMini && (
                <span className="nav-count" title="进行中的商机与订单">
                  {data.unifiedMetrics?.sidebar.kanbanActive ?? (data.contacts.length + data.orders.length)}
                </span>
              )}
            </button>
            <button
              hidden={!podeAba('proposals')}
              className={`nav-item ${tab === 'proposals' ? 'active' : ''}`}
              type="button"
              title="提案"
              onClick={() => setTab('proposals')}
            >
              <span className="nav-item-left">
                <FileText size={17} />
                {!sidebarMini && '提案'}
              </span>
              {!sidebarMini && <span className="nav-count">{data.unifiedMetrics?.sidebar.proposals ?? data.proposals.length}</span>}
            </button>
            <button
              hidden={!podeAba('contratos')}
              className={`nav-item ${tab === 'contratos' ? 'active' : ''}`}
              type="button"
              title="合同"
              onClick={() => setTab('contratos')}
            >
              <span className="nav-item-left">
                <FileSignature size={17} />
                {!sidebarMini && '合同'}
              </span>
            </button>
            <button
              hidden={!podeAba('customers')}
              className={`nav-item ${tab === 'customers' ? 'active' : ''}`}
              type="button"
              title="客户"
              onClick={() => setTab('customers')}
            >
              <span className="nav-item-left">
                <UsersRound size={17} />
                {!sidebarMini && '客户'}
              </span>
              {!sidebarMini && <span className="nav-count">{data.unifiedMetrics?.sidebar.customers ?? data.contacts.length}</span>}
            </button>
            <button
              hidden={!podeAba('processos')}
              className={`nav-item ${tab === 'processos' ? 'active' : ''}`}
              type="button"
              title="流程"
              onClick={() => setTab('processos')}
            >
              <span className="nav-item-left">
                <ListChecks size={17} />
                {!sidebarMini && '流程'}
              </span>
            </button>
            <button
              hidden={!podeAba('tracking')}
              className={`nav-item ${tab === 'tracking' ? 'active' : ''}`}
              type="button"
              title="追踪"
              onClick={() => setTab('tracking')}
            >
              <span className="nav-item-left">
                <Radar size={17} />
                {!sidebarMini && '追踪'}
              </span>
            </button>
            <button
              hidden={!podeAba('cash')}
              className={`nav-item ${tab === 'cash' ? 'active' : ''}`}
              type="button"
              title="财务"
              onClick={() => setTab('cash')}
            >
              <span className="nav-item-left">
                <Wallet size={17} />
                {!sidebarMini && '财务'}
              </span>
              {!sidebarMini && (data.unifiedMetrics?.sidebar.financeAlerts ?? data.dailyClose.lowStock.length) > 0 && (
                <span className="nav-badge-red" title="逾期账款与库存预警">
                  {data.unifiedMetrics?.sidebar.financeAlerts ?? data.dailyClose.lowStock.length}
                </span>
              )}
              {sidebarMini && (data.unifiedMetrics?.sidebar.financeAlerts ?? data.dailyClose.lowStock.length) > 0 && (
                <span className="nav-badge-dot">{data.unifiedMetrics?.sidebar.financeAlerts ?? data.dailyClose.lowStock.length}</span>
              )}
            </button>
            <button
              hidden={!podeAba('catalog')}
              className={`nav-item ${tab === 'catalog' ? 'active' : ''}`}
              type="button"
              title="商品目录"
              onClick={() => setTab('catalog')}
            >
              <span className="nav-item-left">
                <Package size={17} />
                {!sidebarMini && '商品目录'}
              </span>
              {!sidebarMini && <span className="nav-count">{data.unifiedMetrics?.sidebar.catalog ?? data.products.length}</span>}
            </button>

            {!sidebarMini && <p className="sb-secao">团队</p>}
            <button
              className={`nav-item ${tab === 'equipe' ? 'active' : ''}`}
              type="button"
              title="团队日历与通知公告栏"
              onClick={() => setTab('equipe')}
            >
              <span className="nav-item-left">
                <CalendarRange size={17} />
                {!sidebarMini && '日历与公告栏'}
              </span>
              {!sidebarMini && equipePendentes > 0 && <span className="nav-badge-red" title="公告栏通知与待你处理的邀请">{equipePendentes}</span>}
              {sidebarMini && equipePendentes > 0 && <span className="nav-badge-dot">{equipePendentes}</span>}
            </button>
            <button
              className={`nav-item ${tab === 'chat' ? 'active' : ''}`}
              type="button"
              title={chatNaoLidas ? `团队聊天：${chatNaoLidas} 条未读` : '团队聊天'}
              onClick={() => setTab('chat')}
            >
              <span className="nav-item-left">
                <MessagesSquare size={17} />
                {!sidebarMini && '团队聊天'}
              </span>
              {!sidebarMini && chatNaoLidas > 0 && <span className="nav-badge-red">{chatNaoLidas > 99 ? '99+' : chatNaoLidas}</span>}
              {sidebarMini && chatNaoLidas > 0 && <span className="nav-badge-dot">{chatNaoLidas > 99 ? '99+' : chatNaoLidas}</span>}
            </button>
            <button
              hidden={!podeAba('gestao')}
              className={`nav-item ${tab === 'gestao' ? 'active' : ''}`}
              type="button"
              title="管理中心"
              onClick={() => setTab('gestao')}
            >
              <span className="nav-item-left">
                <Gauge size={17} />
                {!sidebarMini && '管理'}
              </span>
            </button>
            <button
              hidden={!podeAba('dashboard')}
              className={`nav-item ${tab === 'dashboard' ? 'active' : ''}`}
              type="button"
              title="仪表盘"
              onClick={() => setTab('dashboard')}
            >
              <span className="nav-item-left">
                <LayoutDashboard size={17} />
                {!sidebarMini && '门店面板'}
              </span>
            </button>
          </nav>

          <div className="sb-divider" aria-hidden hidden={!temRail} />

          <div className="sb-rail" aria-label="门店与工具" hidden={!temRail}>
            {!sidebarMini && <p className="sb-secao">门店与工具</p>}
            <button
              hidden={!podeAba('operations')}
              className={`sb-rail-item ${tab === 'operations' ? 'active' : ''}`}
              type="button"
              title="实时大厅：本门店的地图与平面图"
              aria-expanded={!sidebarMini ? tab === 'operations' : undefined}
              onClick={() => {
                if (!veSala) setOpsSubTab('ficha');
                else if (tab !== 'operations' || !['mapa', 'planta'].includes(opsSubTab)) setOpsSubTab('mapa');
                setTab('operations');
              }}
            >
              <span className="sb-rail-ico"><Layers size={16} strokeWidth={1.75} /></span>
              {!sidebarMini && <span className="sb-rail-label">实时大厅</span>}
              {!sidebarMini && <ChevronDown size={14} className={`sb-rail-seta ${tab === 'operations' ? 'is-aberta' : ''}`} aria-hidden />}
            </button>
            {!sidebarMini && tab === 'operations' && podeAba('operations') && (
              <div className="sb-sub" role="group" aria-label="实时大厅">
                {(
                  [
                    { id: 'mapa', rotulo: '门店地图', pode: veSala },
                    { id: 'ficha', rotulo: '企业档案', pode: veFicha },
                  ] as { id: OpsSubTab; rotulo: string; pode: boolean }[]
                )
                  .filter((i) => i.pode)
                  .map((i) => {
                    const ativo = tab === 'operations' && (opsSubTab === i.id || (i.id === 'mapa' && opsSubTab === 'planta'));
                    return (
                      <button
                        key={i.id}
                        type="button"
                        className={`sb-sub-item ${ativo ? 'active' : ''}`}
                        aria-current={ativo ? 'page' : undefined}
                        onClick={() => {
                          setOpsSubTab(i.id);
                          setTab('operations');
                        }}
                      >
                        {i.rotulo}
                      </button>
                    );
                  })}
              </div>
            )}

            <button
              hidden={!podeAba('rede') || secoesRede.length === 0}
              className={`sb-rail-item ${tab === 'rede' ? 'active' : ''}`}
              type="button"
              title="团队：人员、职位与审计"
              data-guia="pessoas-e-cargos"
              aria-expanded={!sidebarMini ? tab === 'rede' : undefined}
              onClick={() => irNaRede(secoesRede.includes(redeSecao) ? redeSecao : secoesRede[0])}
            >
              <span className="sb-rail-ico"><Users size={16} strokeWidth={1.75} /></span>
              {!sidebarMini && <span className="sb-rail-label">人员与职位</span>}
              {!sidebarMini && <ChevronDown size={14} className={`sb-rail-seta ${tab === 'rede' ? 'is-aberta' : ''}`} aria-hidden />}
            </button>
            {!sidebarMini && tab === 'rede' && (
              <div className="sb-sub" role="group" aria-label="团队">
                {secoesRede.map((sec) => (
                  <button key={sec} type="button" className={`sb-sub-item ${redeSecao === sec ? 'active' : ''}`} aria-current={redeSecao === sec ? 'page' : undefined} onClick={() => irNaRede(sec)}>
                    {{ placar: '记分板', fila: '队列', territorio: '区域', empresas: '开设另一家门店', pessoas: '人员', cargos: '职位', auditoria: '审计' }[sec]}
                  </button>
                ))}
              </div>
            )}

            <button
              hidden={!podeNoCargo(eu, 'consulta')}
              className={`sb-rail-item ${tab === 'agents' && agentsSubTab === 'consulta' ? 'active' : ''}`}
              type="button"
              title="咨询"
              onClick={() => {
                setTab('agents');
                setAgentsSubTab('consulta');
                setShowNewToolForm(false);
              }}
            >
              <span className="sb-rail-ico">
                <Bot size={16} strokeWidth={1.75} />
              </span>
              {!sidebarMini && <span className="sb-rail-label">咨询</span>}
            </button>

            <button
              hidden={!podeNoCargo(eu, 'agentes')}
              className={`sb-rail-item ${tab === 'agents' && (agentsSubTab === 'agentes' || agentsSubTab === 'skills') ? 'active' : ''}`}
              type="button"
              title="智能体"
              onClick={() => {
                setTab('agents');
                setAgentsSubTab('agentes');
              }}
            >
              <span className="sb-rail-ico"><Bot size={16} strokeWidth={1.75} /></span>
              {!sidebarMini && <span className="sb-rail-label">智能体</span>}
            </button>

            <button
              hidden={!podeAba('connections')}
              className={`sb-rail-item ${tab === 'connections' ? 'active' : ''}`}
              type="button"
              title="设置（连接、API、锁定与主题）"
              data-guia="configuracoes"
              onClick={() => {
                setTab('connections');
              }}
            >
              <span className="sb-rail-ico">
                <Wrench size={16} strokeWidth={1.75} />
              </span>
              {!sidebarMini && <span className="sb-rail-label">设置</span>}
            </button>

            <button
              hidden={!podeAba('pedagio')}
              className={`sb-rail-item ${tab === 'pedagio' ? 'active' : ''}`}
              type="button"
              title="感谢"
              onClick={() => {
                setTab('pedagio');
              }}
            >
              <span className="sb-rail-ico">
                <Heart size={18} />
              </span>
              {!sidebarMini && <span className="sb-rail-label">感谢</span>}
            </button>
          </div>

          <div className="sb-divider" aria-hidden />

          {/* Só o "atualizar" sobrando não vale um bloco: o topo já tem o botão de atualizar. */}
          <div className={`sb-tools ${sidebarMini ? 'mini' : ''}`} aria-label="工具" hidden={!podeAba('workflow') && !podeNoCargo(eu, 'agentes')}>
            <button
              hidden={!podeAba('workflow')}
              className={`sb-tool ${tab === 'workflow' ? 'active' : ''}`}
              type="button"
              title="流程图"
              aria-label="流程图"
              onClick={() => setTab('workflow')}
            >
              <GitBranch size={16} strokeWidth={1.75} />
            </button>
            <button
              hidden={!podeNoCargo(eu, 'agentes')}
              className={`sb-tool ${tab === 'agents' ? 'active' : ''}`}
              type="button"
              title="能力"
              aria-label="能力"
              onClick={() => {
                setTab('agents');
                setAgentsSubTab('consulta');
              }}
            >
              <Sparkles size={16} strokeWidth={1.75} />
            </button>
            <button
              className="sb-tool"
              type="button"
              onClick={loadBootstrap}
              title="刷新"
              aria-label="刷新数据"
            >
              <RefreshCw size={15} strokeWidth={1.75} />
            </button>
          </div>

          {/* Atalhos rápidos configuráveis pelo usuário */}
          {!sidebarMini ? (
            <div className="sb-footer">
              <div className="sb-footer-head">
                <span>快捷入口</span>
                <button
                  className="sb-footer-edit"
                  type="button"
                  onClick={() => togglePanel('sb-quick-cfg')}
                >
                  {isOpen('sb-quick-cfg') ? '确定' : '编辑'}
                </button>
              </div>

              {isOpen('sb-quick-cfg') ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {ALL_QUICK_ACTIONS.map((qa) => (
                    <label key={qa.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, padding: '3px 4px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={quickActionIds.includes(qa.id)} onChange={() => toggleQuickAction(qa.id)} />
                      <span>{qa.label}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="sb-footer-actions">
                  {ALL_QUICK_ACTIONS.filter((qa) => quickActionIds.includes(qa.id)).map((qa, i) => (
                    <button
                      key={qa.id}
                      type="button"
                      className={`sb-footer-btn ${i === 0 ? 'primary' : ''}`}
                      onClick={() => runQuickAction(qa.id)}
                    >
                      <Plus size={14} strokeWidth={1.75} /> {qa.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <button
              className="sb-mini-cta"
              type="button"
              title="新建订单"
              aria-label="新建订单"
              onClick={() => runQuickAction(quickActionIds[0] || 'order')}
            >
              <Plus size={18} strokeWidth={1.75} />
            </button>
          )}
          {/* Você: abre o perfil (foto, nome, e-mail, senha, avisos e tema). */}
          <button type="button" className={`sb-voce ${sidebarMini ? 'is-mini' : ''}`} onClick={() => setPerfilAberto(true)} title="我的资料" aria-label="打开我的资料">
            <Avatar nome={eu.pessoa?.nome || authUser.name || authUser.email} foto={eu.pessoa?.foto ?? null} id={eu.pessoa?.id} tamanho={32} />
            {!sidebarMini && (
              <span className="sb-voce-txt">
                <strong>{eu.pessoa?.nome || authUser.name}</strong>
                <small>我的资料 · 头像、邮箱和密码</small>
              </span>
            )}
          </button>
        </aside>
      </div>

      <main className={`main-area ${consultaStage ? 'consulta-stage-main' : ''}`}>
        {/* Topbar minimalista em 1 linha — sem subtítulo (Intellecta + Client Dashboard) */}
        <header className="moldura">
          <div className="topbar-left">
            {telaEstreita && (
              <button type="button" className="topbar-menu-btn" onClick={() => setMenuAberto(true)} aria-label="打开菜单" aria-expanded={menuAberto}>
                <Menu size={18} />
                {(data.unifiedMetrics?.sidebar.inboxAwaiting ?? 0) > 0 && (
                  <span className="topbar-menu-ponto">{data.unifiedMetrics?.sidebar.inboxAwaiting}</span>
                )}
              </button>
            )}
            <h1 className="titulo-tela">{meta.title}</h1>
            <span className="topbar-pill-date">
              <Calendar size={12} /> {new Date().toLocaleDateString('zh-CN', { day: '2-digit', month: 'short' })}
            </span>
          </div>

          <div className="topbar-theme-pill" role="group" aria-label="切换主题">
            <button
              className={`topbar-theme-btn ${theme === 'dark' ? 'on' : ''}`}
              type="button"
              onClick={() => theme !== 'dark' && toggleTheme()}
              title="深色主题"
              aria-label="深色主题"
            >
              <Moon size={14} />
            </button>
            <button
              className={`topbar-theme-btn ${theme === 'light' ? 'on' : ''}`}
              type="button"
              onClick={() => theme !== 'light' && toggleTheme()}
              title="浅色主题"
              aria-label="浅色主题"
            >
              <Sun size={14} />
            </button>
          </div>

          <div className="moldura-acoes">
            {podeAba('processos') && <CronometroTopo />}
            <AvisosSino
              onAbrir={(d) => {
                if (d.tipo === 'cliente') {
                  setClienteParaAbrir(d.id);
                  setTab('customers');
                } else if (d.tipo === 'processo') {
                  setProcessoParaAbrir(d.id);
                  setTab('processos');
                } else if (d.tipo === 'equipe') setTab('equipe');
                else setTab(podeAba('gestao') ? 'gestao' : 'mesa');
              }}
            />
            <button
              className="topbar-circle-btn"
              type="button"
              onClick={() => {
                if (tab === 'cash') abrirFechamentoDoDia();
                else if (tab === 'proposals') openProposalsExecutiveReport(data);
                else comFechamentoDoDia(openDashboardExecutiveReport);
              }}
              title="执行报告 PDF（A4）"
              aria-label="执行报告 PDF"
            >
              <Printer size={15} />
            </button>
            <button className="topbar-circle-btn" type="button" onClick={() => setTab('agents')} title={`${data.customTools.length} 个已连接的 API`} aria-label="API">
              <Globe size={16} />
            </button>
            <button className="topbar-circle-btn" type="button" onClick={loadBootstrap} title="刷新" aria-label="刷新">
              <RefreshCw size={15} />
            </button>
            <button className="topbar-circle-btn" type="button" onClick={handleLogout} title={`退出（${authUser.email}）`} aria-label="退出账号">
              <LogOut size={15} />
            </button>
            <button
              className="topbar-profile-btn"
              type="button"
              onClick={() => setPerfilAberto(true)}
              title={`${eu.pessoa?.nome || authUser.name || '资料'} · 我的资料`}
              aria-label="打开我的资料"
            >
              <Avatar nome={eu.pessoa?.nome || authUser.name || authUser.email} foto={eu.pessoa?.foto ?? null} id={eu.pessoa?.id} tamanho={30} />
            </button>
            <button
              className="btn btn-acao"
              type="button"
              style={{ minHeight: 38, padding: '6px 15px', fontSize: 13 }}
              onClick={() => {
                setTab('kanban');
                setShowNewOrder(true);
              }}
            >
              <Plus size={15} /> 新建订单
            </button>
          </div>
        </header>

        <React.Suspense fallback={<TelaCarregando />}>
        {/* TELA 0: DASHBOARD — Fonte única unificada com o Financeiro 3.0 */}
        {tab === 'dashboard' && (
          <PainelUnidade
            data={data}
            dias={dashDays}
            onDias={setDashDays}
            pode={(m) => podeNoCargo(eu, m)}
            veValores={veValoresNoCargo(eu)}
            atendeFila={eu.dono || (eu.permissoes.especiais || []).includes('atender_fila')}
            ehDono={eu.dono}
            etapas={commercialStages}
            ir={{
              aba: (t) => NAV_TABS.includes(t as NavTab) && setTab(t as NavTab),
              conversa: (id) => {
                setSelectedContactId(id);
                setTab('inbox');
              },
              estoque: () => {
                setTab('cash');
                setCashSubTab('estoque');
              },
            }}
          />
        )}

        {/* TELA 1: CONVERSAS — Inbox Pro em 3 colunas (com painel direito recolhível + foto + gravar voz) */}
        {tab === 'inbox' && (
          <div className="miolo-flush">
            <div className={`prontuario-grid com-setores ${showContactPanel && !centralAberta ? '' : 'sem-ficha'} ${mobileConversationOpen ? 'mostra-conversa' : ''}`}>
              {/* COLUNA 1: Setores + lista de conversas */}
              <section className="prontuario-lista com-setores" aria-label="对话列表">
                <TrilhoDeSetores
                  central={central}
                  filtro={setorFiltro}
                  mudar={setSetorFiltro}
                  centralAberta={centralAberta}
                  abrirCentral={() => {
                    setCentralAberta(true);
                    setMobileConversationOpen(true);
                  }}
                  abrirSetores={() => setGerindoSetores(true)}
                />
                {gerindoSetores && (
                  <GerenciarSetores
                    atendentes={atendimento.atendentes}
                    cores={central?.cores || ['#16a34a', '#2563eb', '#ea580c', '#ca8a04', '#9333ea']}
                    fechar={() => setGerindoSetores(false)}
                    mudou={() => {
                      carregarAtendimento();
                      void recarregarCentral();
                    }}
                    onToast={showToast}
                  />
                )}
                <div className="lista-miolo">
                <div className="inbox-list-head">
                  <div className="inbox-list-top">
                    <div className="fila-abas" role="tablist" aria-label="显示哪些对话">
                      {(
                        [
                          ['minhas', '我的'],
                          ['fila', '队列'],
                          ['todas', '全部'],
                        ] as const
                      ).filter(([id]) => id !== 'fila' || eu.dono || atendimento.veTodas || (eu.permissoes.especiais || []).includes('atender_fila')).map(([id, nome]) => (
                        <button key={id} type="button" role="tab" aria-selected={filaFiltro === id} className={`fila-aba ${filaFiltro === id ? 'on' : ''}`} onClick={() => setFilaFiltro(id)}>
                          {nome} <span className="num">{contagemFila[id]}</span>
                        </button>
                      ))}
                    </div>
                    <button
                      className="bento-arrow ar-trigger"
                      type="button"
                      onClick={() => setShowAutoReply(true)}
                      title="自动回复"
                      aria-label="自动回复"
                      style={{ marginLeft: 'auto' }}
                    >
                      <Bot size={15} />
                    </button>
                    <button
                      className="bento-arrow"
                      type="button"
                      onClick={() => setShowNewContact((v) => !v)}
                      title="添加联系人"
                      aria-label="添加联系人"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      className="input"
                      placeholder="按姓名或电话搜索..."
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      style={{ paddingLeft: 34, minHeight: 38, fontSize: 13 }}
                    />
                    <Search size={14} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--tinta-3)', pointerEvents: 'none' }} />
                  </div>
                  {atendimento.numeros.length > 1 && (
                    <div className="fila-numeros" role="group" aria-label="按号码筛选">
                      <button type="button" className={`fila-numero ${!numeroFiltro ? 'on' : ''}`} aria-pressed={!numeroFiltro} onClick={() => setNumeroFiltro('')}>
                        所有号码
                      </button>
                      {atendimento.numeros.map((n) => (
                        <button key={n.id} type="button" className={`fila-numero ${numeroFiltro === n.id ? 'on' : ''}`} aria-pressed={numeroFiltro === n.id} onClick={() => setNumeroFiltro(n.id)}>
                          <span className="fila-cor" style={{ background: n.cor }} aria-hidden="true" />
                          {n.nome}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {showNewContact && (
                  <div style={{ padding: 12, borderBottom: '1px solid var(--linha)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input className="input" placeholder="客户姓名" value={newContactName} onChange={(e) => setNewContactName(e.target.value)} />
                    <input className="input mono" placeholder="5511999990000" value={newContactPhone} onChange={(e) => setNewContactPhone(e.target.value)} />
                    <button
                      className="btn btn-acao"
                      type="button"
                      onClick={async () => {
                        const r = await fetch('/api/contacts', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ name: newContactName, phone: newContactPhone }),
                        });
                        const created = await r.json();
                        if (created.id) {
                          setNewContactName('');
                          setNewContactPhone('');
                          setShowNewContact(false);
                          await loadBootstrap();
                          setSelectedContactId(created.id);
                          showToast('联系人已保存');
                        }
                      }}
                    >
                      保存联系人
                    </button>
                  </div>
                )}

                <div className="inbox-list-scroll">
                  {paginaConversas.itens.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`fio-item ${selectedContactId === c.id ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedContactId(c.id);
                        setCentralAberta(false);
                        setMobileConversationOpen(true);
                        // No celular, a conversa aberta ocupa a tela: rola até ela para o campo de digitar ficar visível.
                        if (window.matchMedia('(max-width: 768px)').matches) {
                          requestAnimationFrame(() => document.querySelector('.prontuario-grid')?.scrollIntoView({ block: 'start' }));
                        }
                      }}
                    >
                      {renderAgentAvatar(c.name, idx)}
                      <div className="fio-body">
                        <div className="fio-top">
                          <strong style={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</strong>
                          <span className="selo" style={{ fontSize: 10.5, padding: '2px 7px', flexShrink: 0 }}>
                            {todasEtapasComerciais.find((s) => s.id === c.stage)?.label || c.stage}
                          </span>
                        </div>
                        <span className="fio-preview">
                          {c.dossier?.pain || c.phone}
                        </span>
                        {(c.atendente_nome || (c.wa_numero_id && atendimento.numeros.length > 1)) && (
                          <span className="fio-atendimento">
                            {c.wa_numero_id && atendimento.numeros.length > 1 && (
                              <span className="fila-cor" style={{ background: atendimento.numeros.find((n) => n.id === c.wa_numero_id)?.cor || 'var(--tinta-3)' }} aria-hidden="true" />
                            )}
                            {c.wa_numero_id && atendimento.numeros.length > 1 ? atendimento.numeros.find((n) => n.id === c.wa_numero_id)?.nome : ''}
                            {c.atendente_nome ? `${c.wa_numero_id && atendimento.numeros.length > 1 ? ' · ' : ''}${c.atendente_id === atendimento.eu ? '由你接待' : `由 ${c.atendente_nome} 接待`}` : ''}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                  <MaisItens compacto resta={paginaConversas.resta} total={paginaConversas.total} passo={paginaConversas.passo} onMais={paginaConversas.mais} />
                </div>
                </div>
              </section>

              {/* COLUNA 2: Mensagens (ou a Central de atendimento) */}
              <section className="conversa-coluna" aria-label="消息">
                {centralAberta ? (
                  <>
                    <button className="btn btn-quieto so-celular ca-voltar" type="button" onClick={() => setMobileConversationOpen(false)}>
                      ← 对话
                    </button>
                    <PainelCentral
                      central={central}
                      mudarDisponivel={mudarDisponivel}
                      abrirSetores={() => setGerindoSetores(true)}
                      abrirConversa={(id) => {
                        setSelectedContactId(id);
                        setCentralAberta(false);
                        setMobileConversationOpen(true);
                      }}
                    />
                  </>
                ) : selectedContact ? (
                  <>
                    <div className="conversa-cabecalho">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-quieto so-celular" type="button" onClick={() => setMobileConversationOpen(false)}>
                          ← 对话
                        </button>
                        <button
                          className="btn btn-quieto"
                          type="button"
                          style={{ minHeight: 34, padding: '4px 10px', fontSize: 12.5 }}
                          onClick={() => handleMoveStage(selectedContact.id, 'fechado')}
                        >
                          <Check size={14} /> 移至已成交
                        </button>
                        <span className="selo selo-ok" style={{ fontSize: 11.5 }}>
                          {todasEtapasComerciais.find((s) => s.id === selectedContact.stage)?.label || selectedContact.stage}
                        </span>
                        <div className="atendimento-barra">
                          {!selectedContact.atendente_id ? (
                            <>
                              <span className="selo">排队中</span>
                              <button className="btn btn-acao" type="button" onClick={() => mudarAtendimento(selectedContact.id, 'assumir')}>
                                接手
                              </button>
                            </>
                          ) : selectedContact.atendente_id === atendimento.eu ? (
                            <>
                              <span className="selo selo-ok">由我接待</span>
                              <select
                                className="input atendimento-transferir"
                                aria-label="转交对话"
                                value=""
                                onChange={(e) => e.target.value && mudarAtendimento(selectedContact.id, 'transferir', e.target.value)}
                              >
                                <option value="">转交给…</option>
                                {atendimento.atendentes
                                  .filter((a) => a.id !== atendimento.eu)
                                  .map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {a.nome}
                                    </option>
                                  ))}
                              </select>
                              <button className="btn btn-quieto" type="button" onClick={() => mudarAtendimento(selectedContact.id, 'liberar')}>
                                退回队列
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="selo">由 {selectedContact.atendente_nome} 接待</span>

                              {atendimento.veTodas && (
                                <button className="btn btn-quieto" type="button" onClick={() => mudarAtendimento(selectedContact.id, 'assumir')}>
                                  接手
                                </button>
                              )}
                            </>
                          )}
                        </div>
                        {(atendimento.setores.length > 0 || selectedContact.setor_id) && (
                          <select
                            className="input atendimento-transferir"
                            aria-label="对话所属部门"
                            value={selectedContact.setor_id || ''}
                            onChange={(e) => mudarAtendimento(selectedContact.id, 'setor', undefined, e.target.value || null)}
                          >
                            <option value="">未分配部门</option>
                            {atendimento.setores.map((x) => (
                              <option key={x.id} value={x.id}>
                                部门：{x.nome}
                              </option>
                            ))}
                          </select>
                        )}
                        {selectedContact.finalizada_em && Date.parse(selectedContact.finalizada_em) >= Date.parse(selectedContact.last_message_at || '') ? (
                          <button className="btn btn-quieto" type="button" title="已结束。重新打开即可回到队列。" onClick={() => mudarAtendimento(selectedContact.id, 'reabrir')}>
                            重新打开
                          </button>
                        ) : (
                          (!selectedContact.atendente_id || selectedContact.atendente_id === atendimento.eu || atendimento.veTodas) && (
                            <button className="btn btn-quieto" type="button" onClick={() => mudarAtendimento(selectedContact.id, 'finalizar')}>
                              <Check size={14} /> 结束
                            </button>
                          )
                        )}
                        {(() => {
                          const until = selectedContact.ai_paused_until;
                          const paused = Boolean(until && Date.parse(until) > Date.now());
                          const toggle = async () => {
                            const r = await fetch(`/api/contacts/${selectedContact.id}/automation`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ paused: !paused }),
                            });
                            if (!r.ok) return showToast('无法更改此对话的自动化设置。');
                            await loadBootstrap();
                            showToast(paused ? '对话已交还给 AI。' : '此对话中的 AI 和自动回复已暂停。');
                          };
                          return (
                            <button
                              className={`btn ${paused ? 'btn-quieto selo-alerta' : 'btn-quieto'}`}
                              type="button"
                              style={{ minHeight: 34, padding: '4px 10px', fontSize: 12.5 }}
                              onClick={toggle}
                              title={paused ? '人工接待中：AI 在此之前不会回复。' : '暂停此对话中的 AI 和自动回复。'}
                            >
                              {paused
                                ? `AI 已暂停至 ${new Date(until!).toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · 交还 AI`
                                : '暂停 AI'}
                            </button>
                          );
                        })()}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button className="btn" type="button" style={{ minHeight: 34, padding: '4px 11px', fontSize: 12.5 }} onClick={() => setShowPixBar((v) => !v)}>
                          <CreditCard size={14} /> Pix
                        </button>
                        <button className="btn" type="button" style={{ minHeight: 34, padding: '4px 11px', fontSize: 12.5 }} onClick={() => handleFollowup(selectedContact.id)} disabled={draftingFollowup} title="在下方输入框中生成一条跟进消息，供你发送前确认">
                          <Sparkles size={14} /> {draftingFollowup ? '正在撰写…' : '跟进'}
                        </button>
                        <button className="btn btn-acao" type="button" style={{ minHeight: 34, padding: '4px 13px', fontSize: 12.5 }} onClick={() => handleGenerateProposal(selectedContact.id, selectedContact.recommended_product_id)}>
                          <FileText size={14} /> 提案
                        </button>
                        <button
                          className="topbar-circle-btn"
                          type="button"
                          style={{ width: 34, height: 34 }}
                          onClick={() => setShowContactPanel((v) => !v)}
                          title={showContactPanel ? '隐藏客户资料' : '显示客户资料'}
                          aria-label={showContactPanel ? '隐藏客户资料' : '显示客户资料'}
                        >
                          {showContactPanel ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
                        </button>
                      </div>
                    </div>

                    {showPixBar && (
                      <div className="pix-drawer">
                        <div style={{ flex: '1 1 130px' }}>
                          <label className="rotulo">金额（¥）</label>
                          <input
                            className="input mono"
                            type="number"
                            placeholder={String(selectedContact.deal_value || 150)}
                            value={pixAmount}
                            onChange={(e) => setPixAmount(e.target.value)}
                          />
                        </div>
                        <div style={{ flex: '2 1 200px' }}>
                          <label className="rotulo">描述</label>
                          <input
                            className="input"
                            placeholder={`收款 ${selectedContact.name}`}
                            value={pixDesc}
                            onChange={(e) => setPixDesc(e.target.value)}
                          />
                        </div>
                        <button className="btn btn-acao" type="button" onClick={handleSendPix}>
                          <QrCode size={15} /> 生成 Pix
                        </button>
                      </div>
                    )}

                    <div className="conversa-mensagens wa-chat">
                      {messages.map((m, idx) => {
                        const hhmm = horaWa(m.created_at);
                        const isClient = m.sender === 'client';
                        const quando = new Date(m.created_at);
                        const ant = messages[idx - 1];
                        const novoDia = !ant || !mesmoDia(new Date(ant.created_at), quando);
                        const primeira = novoDia || !ant || ant.sender === 'note' || (ant.sender === 'client') !== isClient;
                        const auto = Boolean((m.meta as any)?.automatica);
                        if (m.sender === 'note') {
                          const minha = (m.meta as any)?.autorId === authUser?.id;
                          return (
                            <React.Fragment key={m.id}>
                              {novoDia && !Number.isNaN(quando.getTime()) && <Selo forte>{rotuloDia(quando)}</Selo>}
                              <div className="nota-interna" role="note">
                                <div className="nota-interna-head">
                                  <StickyNote size={13} aria-hidden />
                                  <strong>内部备注</strong>
                                  <span>{m.agent_name || '团队'} · {hhmm}</span>
                                  {minha && (
                                    <button type="button" className="nota-interna-apagar" onClick={() => apagarNota(m.contact_id, m.id)} aria-label="删除备注" title="删除备注">
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                                <div className="nota-interna-corpo">{m.body}</div>
                              </div>
                            </React.Fragment>
                          );
                        }
                        return (
                          <React.Fragment key={m.id}>
                          {novoDia && !Number.isNaN(quando.getTime()) && <Selo forte>{rotuloDia(quando)}</Selo>}
                          <div className={`msg-row ${m.sender} ${primeira ? 'is-first' : ''}`}>
                            <div className="msg-stack">
                              <div className={`balao ${m.sender}`}>
                                {(primeira || auto) && (
                                  <div className="balao-head">
                                    {auto && <EtiquetaAutomatica />}
                                    {m.sender === 'ai' && !auto && <EtiquetaIa />}
                                    <span className="balao-autor">
                                      {isClient ? selectedContact.name : auto ? '' : m.agent_name || '企业'}
                                    </span>
                                  </div>
                                )}

                                {m.meta?.imageUrl ? (
                                  <div>
                                    {m.meta.caption && <div style={{ marginBottom: 4 }}>{m.meta.caption}</div>}
                                    <ImagemRecebida src={m.meta.imageUrl} alt={m.meta.caption || '发送的图片'} borrada={isClient} />
                                  </div>
                                ) : (m.meta as any)?.fileUrl ? (
                                  <div>
                                    <a href={(m.meta as any).fileUrl} download rel="noreferrer">
                                      {m.body}
                                    </a>
                                    {(m.meta as any).unverified && (
                                      <div className="arquivo-aviso">⚠️ 格式未确认。仅当你认识发送者时才打开。</div>
                                    )}
                                  </div>
                                ) : m.meta?.audioUrl ? (
                                  <VoiceMessagePlayer
                                    src={m.meta.audioUrl}
                                    transcription={m.meta.transcription || m.body}
                                    voiceLabel={(m.agent_name || '').replace(/^Áudio\s*\(/i, '').replace(/\)$/, '')}
                                  />
                                ) : m.meta?.pix ? (
                                  <div>
                                    <strong>Pix 收款 · ¥ {Number(m.meta.pix.amount || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</strong>
                                    <div style={{ fontSize: 12.5, color: 'var(--tinta-2)' }}>{m.meta.pix.description}</div>
                                    <div className="pix-card">
                                      <img src={m.meta.pix.qrDataUrl} alt="Pix 二维码" width={96} height={96} style={{ display: 'block', borderRadius: 8 }} />
                                      <div style={{ flex: 1, minWidth: 150, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                        <span className="rotulo" style={{ marginBottom: 0 }}>Pix 复制粘贴码</span>
                                        <div className="codigo-bloco" style={{ maxHeight: 54, fontSize: 11 }}>{m.meta.pix.brCode}</div>
                                        <button className="btn" type="button" style={{ minHeight: 32, fontSize: 12 }} onClick={() => copyText(m.meta!.pix!.brCode, 'Pix 代码')}>
                                          <Copy size={13} /> 复制 Pix 代码
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <TextoWhatsapp texto={m.body} />
                                )}
                                <span className="msg-foot">
                                  {(m.meta as any)?.encaminhadaPara && <span className="msg-encaminhada">已发给 {(m.meta as any).encaminhadaPara}</span>}
                                  {(m.meta as any)?.transferida && (m.meta as any)?.daUnidade && <span className="msg-encaminhada">来自 {(m.meta as any).daUnidade}</span>}
                                  {hhmm}
                                  {!isClient &&
                                    ((m.meta as any)?.sent ?? (m.meta as any)?.sentViaWhatsApp) === false ? (
                                    <span className="msg-nao-enviada" title={(m.meta as any)?.reason || '未通过 WhatsApp 发送。'}>
                                      <AlertTriangle size={13} aria-hidden="true" /> 未发送
                                    </span>
                                  ) : (
                                    !isClient && (auto ? <Check size={14} aria-label="已发送" /> : <CheckCheck size={14} className="wa-check" aria-label="已发送" />)
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                          </React.Fragment>
                        );
                      })}
                    </div>

                    <div className="conversa-rodape">
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadImageFile(f);
                          e.target.value = '';
                        }}
                      />

                      {recordingMic ? (
                        <div className="rec-bar">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="rec-dot" />
                            <strong style={{ fontSize: 13.5 }}>正在录制你的语音</strong>
                            <span className="mono" style={{ fontSize: 13, color: '#ef4444', fontWeight: 700 }}>
                              {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button className="btn" type="button" style={{ minHeight: 34, padding: '4px 12px' }} onClick={() => stopMicRecording(false)}>
                              <X size={14} /> 取消
                            </button>
                            <button className="btn btn-acao" type="button" style={{ minHeight: 34, padding: '4px 14px' }} onClick={() => stopMicRecording(true)}>
                              <Square size={13} /> 发送语音
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className={`composer-bar ${sendMode === 'nota' ? 'modo-nota' : ''}`}>
                          {sendMode === 'nota' && <StickyNote size={17} className="composer-nota-ico" aria-hidden />}
                          <button
                            hidden={sendMode === 'nota'}
                            className="composer-ico-btn"
                            type="button"
                            disabled={uploadingMedia}
                            onClick={() => imageInputRef.current?.click()}
                            title="发送图片（或按 Ctrl+V 粘贴截图）让 AI 识别"
                            aria-label="发送图片"
                          >
                            <ImagePlus size={18} />
                          </button>
                          <input
                            ref={composerRef}
                            placeholder={
                              uploadingMedia
                                ? '正在处理媒体...'
                                : sendMode === 'nota'
                                  ? '内部备注：仅团队可见，客户不会收到'
                                  : sendMode === 'simulate_client'
                                  ? '测试：以客户身份输入（不会发送到 WhatsApp）'
                                  : '输入 WhatsApp 消息、发送图片或录制语音...'
                            }
                            value={composerText}
                            onChange={(e) => setComposerText(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                            onPaste={(e) => {
                              if (sendMode === 'nota') return;
                              const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
                              if (item) {
                                const file = item.getAsFile();
                                if (file) {
                                  e.preventDefault();
                                  handleUploadImageFile(file);
                                }
                              }
                            }}
                          />
                          <button
                            hidden={sendMode === 'nota'}
                            className="composer-ico-btn"
                            type="button"
                            disabled={uploadingMedia}
                            onClick={startMicRecording}
                            title="用你自己的麦克风录音"
                            aria-label="录制你的语音"
                          >
                            <Mic size={17} />
                          </button>
                          <button
                            hidden={sendMode === 'nota'}
                            className="composer-ai-audio-btn"
                            type="button"
                            disabled={sendingAudio}
                            onClick={handleSendAudio}
                            title="使用所选 AI 音色生成语音消息"
                          >
                            <Sparkles size={13} /> <span className="composer-ai-audio-label">{sendingAudio ? '生成中...' : 'AI 语音'}</span>
                          </button>
                          <button
                            className="composer-send-btn"
                            type="button"
                            disabled={sending}
                            onClick={handleSendMessage}
                            title={sendMode === 'nota' ? '保存内部备注' : '发送消息'}
                            aria-label={sendMode === 'nota' ? '保存内部备注' : '发送消息'}
                          >
                            <Send size={16} />
                          </button>
                        </div>
                      )}

                      <div className="composer-meta">
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <button
                            type="button"
                            className={`composer-mode-pill ${sendMode === 'simulate_client' ? 'on' : ''}`}
                            onClick={() => setSendMode('simulate_client')}
                          >
                            模拟客户
                          </button>
                          <button
                            type="button"
                            className={`composer-mode-pill ${sendMode === 'human' ? 'on' : ''}`}
                            onClick={() => setSendMode('human')}
                          >
                            真实 WhatsApp
                          </button>
                          <button
                            type="button"
                            className={`composer-mode-pill nota ${sendMode === 'nota' ? 'on' : ''}`}
                            onClick={() => setSendMode('nota')}
                            title="对话中的团队内部备注。客户看不到。"
                          >
                            <StickyNote size={11} aria-hidden /> 内部备注
                          </button>
                        </div>
                        <select
                          className="composer-voice-sel"
                          aria-label="选择 AI 音色"
                          value={voiceDefault}
                          onChange={async (e) => {
                            const nextVoice = e.target.value;
                            setVoiceDefault(nextVoice);
                            await fetch('/api/settings/voice', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ engine: voiceEngine, defaultVoice: nextVoice }),
                            });
                            showToast('AI 音色已更新');
                          }}
                        >
                          {(data.voiceStatus?.voices || []).map((v) => (
                            <option key={v.id} value={v.id}>{v.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                ) : (
                  <div style={{ margin: 'auto', padding: 24, color: 'var(--tinta-2)' }}>
                    在左侧选择一个对话即可打开。
                  </div>
                )}
              </section>

              {/* COLUNA 3: Perfil do Contato (recolhível via botão no cabeçalho do chat) */}
              {showContactPanel && !centralAberta && (
              <aside className="ficha-coluna" aria-label="联系人资料">
                {selectedContact && (
                  <>
                    <div className="ficha-perfil-head">
                      {renderAgentAvatar(selectedContact.name, 0)}
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ fontSize: 14.5, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {selectedContact.name}
                        </strong>
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--tinta-3)' }}>
                          {selectedContact.phone}
                        </span>
                      </div>
                    </div>

                    <div className="ficha-acoes-row">
                      <button className="btn" type="button" style={{ padding: 0, minHeight: 36 }} title="发起 Pix 收款" onClick={() => setShowPixBar((v) => !v)}>
                        <QrCode size={15} />
                      </button>
                      <button className="btn" type="button" style={{ padding: 0, minHeight: 36 }} title="预约会议" onClick={() => { setTab('meetings'); setMeetContactId(selectedContact.id); setShowNewMeetForm(true); }}>
                        <Video size={15} />
                      </button>
                      <button className="btn btn-acao" type="button" style={{ minHeight: 36, fontSize: 12.5, padding: '4px 10px' }} onClick={() => handleGenerateProposal(selectedContact.id, selectedContact.recommended_product_id)}>
                        生成提案
                      </button>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div className="ficha-stat-row">
                        <span className="ficha-stat-left">
                          <span className="ficha-stat-ico" style={{ background: 'var(--pastel-menta-soft)', color: 'var(--pastel-menta-ink)' }}><Activity size={13} /></span>
                          状态
                        </span>
                        <span className="selo selo-ok" style={{ fontSize: 11 }}>
                          {todasEtapasComerciais.find((s) => s.id === selectedContact.stage)?.label || selectedContact.stage}
                        </span>
                      </div>
                      <div className="ficha-stat-row">
                        <span className="ficha-stat-left">
                          <span className="ficha-stat-ico" style={{ background: 'var(--pastel-azul-soft)', color: 'var(--pastel-azul-ink)' }}><Wallet size={13} /></span>
                          商机
                        </span>
                        <strong className="mono">¥ {(selectedContact.deal_value || 0).toLocaleString('zh-CN')}</strong>
                      </div>
                      <div className="ficha-stat-row">
                        <span className="ficha-stat-left">
                          <span className="ficha-stat-ico" style={{ background: 'var(--pastel-coral-soft)', color: 'var(--pastel-coral-ink)' }}><AlertTriangle size={13} /></span>
                          紧急程度
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 700, textAlign: 'right', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {selectedContact.dossier?.urgency || '普通'}
                        </span>
                      </div>
                    </div>

                    <div className="gaveta-lista">
                      <div className={`gaveta ${isOpen('ficha-etapa') ? 'aberta' : ''}`}>
                        <button className="gaveta-cabeca" type="button" style={{ padding: '12px 14px' }} onClick={() => togglePanel('ficha-etapa')}>
                          <span className="gaveta-esquerda">
                            <Layers size={15} />
                            <strong style={{ fontSize: 13 }}>更改阶段</strong>
                          </span>
                          <ChevronRight size={15} className="gaveta-seta" />
                        </button>
                        {isOpen('ficha-etapa') && (
                          <div className="gaveta-corpo">
                            <select
                              className="select"
                              value={selectedContact.stage}
                              onChange={(e) => handleMoveStage(selectedContact.id, e.target.value as Contact['stage'])}
                            >
                              {etapasDoContato(selectedContact).map((s) => (
                                <option key={s.id} value={s.id}>{s.label}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div className={`gaveta ${isOpen('ficha-leitura') ? 'aberta' : ''}`}>
                        <button className="gaveta-cabeca" type="button" style={{ padding: '12px 14px' }} onClick={() => togglePanel('ficha-leitura')}>
                          <span className="gaveta-esquerda">
                            <Sparkles size={15} />
                            <strong style={{ fontSize: 13 }}>AI 解读</strong>
                          </span>
                          <ChevronRight size={15} className="gaveta-seta" />
                        </button>
                        {isOpen('ficha-leitura') && (
                          <div className="gaveta-corpo">
                            <div style={{ fontSize: 12.5, color: 'var(--tinta-2)' }}>
                              <strong style={{ color: 'var(--tinta-1)' }}>痛点：</strong> {selectedContact.dossier?.pain || '了解中。'}
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--tinta-2)' }}>
                              <strong style={{ color: 'var(--tinta-1)' }}>预算：</strong> {selectedContact.dossier?.budget || '待确认。'}
                            </div>
                            {selectedContact.dossier?.nextStep && (
                              <div className="selo selo-ok" style={{ borderRadius: 10, padding: '7px 10px', lineHeight: 1.4 }}>
                                <span><strong>下一步：</strong> {selectedContact.dossier.nextStep}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className={`gaveta ${isOpen('ficha-oferta') ? 'aberta' : ''}`}>
                        <button className="gaveta-cabeca" type="button" style={{ padding: '12px 14px' }} onClick={() => togglePanel('ficha-oferta')}>
                          <span className="gaveta-esquerda">
                            <Package size={15} />
                            <strong style={{ fontSize: 13 }}>推荐商品</strong>
                          </span>
                          <ChevronRight size={15} className="gaveta-seta" />
                        </button>
                        {isOpen('ficha-oferta') && (
                          <div className="gaveta-corpo">
                            {(() => {
                              const prod = data.products.find((p) => p.id === selectedContact.recommended_product_id) || data.products[0];
                              return prod ? (
                                <div className="oferta-card-pastel">
                                  <strong style={{ fontSize: 13.5 }}>{prod.name}</strong>
                                  <span className="mono" style={{ color: 'var(--pastel-lilas-ink)', fontWeight: 700, fontSize: 12.5 }}>
                                    ¥ {prod.price.toLocaleString('zh-CN')}
                                  </span>
                                  <p style={{ fontSize: 12.5, color: 'var(--tinta-2)' }}>{prod.description}</p>
                                  <button className="btn btn-acao" type="button" onClick={() => handleGenerateProposal(selectedContact.id, prod.id)}>
                                    <FileText size={14} /> 生成提案
                                  </button>
                                </div>
                              ) : (
                                <p style={{ color: 'var(--tinta-2)', fontSize: 12.5 }}>请在商品目录中添加一个商品。</p>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </aside>
              )}
            </div>
          </div>
        )}

        {/* TELA 2: FUNIL & PEDIDOS — Kanban transacional com drag/reorder, histórico e sync real */}
        {tab === 'kanban' && (
          <KanbanModule
            data={data}
            setData={setData}
            funnelMode={funnelMode}
            setFunnelMode={setFunnelMode}
            showNewOrder={showNewOrder}
            setShowNewOrder={setShowNewOrder}
            ordCustomer={ordCustomer}
            setOrdCustomer={setOrdCustomer}
            ordProdId={ordProdId}
            setOrdProdId={setOrdProdId}
            ordQty={ordQty}
            setOrdQty={setOrdQty}
            ordNotes={ordNotes}
            setOrdNotes={setOrdNotes}
            reloadBootstrap={loadBootstrap}
            toast={showToast}
            openChat={(cid) => {
              setSelectedContactId(cid);
              setTab('inbox');
            }}
            openFinance={() => setTab('cash')}
            openInbox={() => setTab('inbox')}
          />
        )}

        {/* TELA 2B: FINANCEIRO 3.0 — Financial Intelligence & AI Cost Control */}
        {tab === 'cash' && (
          <FinanceModule
            bootstrapData={data}
            marketPulse={marketPulse}
            loadMarketPulse={loadMarketPulse}
            reloadBootstrap={loadBootstrap}
            toast={showToast}
            openConsult={(prompt) => {
              setConsultPrompt(prompt);
              setAgentsSubTab('consulta');
              setTab('agents');
            }}
            openConnections={() => {
              setSystemSubTab('provedores');
              setTab('connections');
            }}
            openExecutiveReport={abrirFechamentoDoDia}
          />
        )}

        {/* TELA 3: FLUXOGRAMA — Estrutura dominante: Mesa de desenho técnico */}
        {tab === 'workflow' && data.workflows[0] && (
          <div className="miolo-flush">
            <WorkflowCanvas
              workflow={data.workflows[0]}
              theme={theme}
              onSave={async (nodes, edges) => {
                await fetch(`/api/workflows/${data.workflows[0].id}`, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ nodes, edges }),
                });
                await loadBootstrap();
                showToast('流程图已保存');
              }}
            />
          </div>
        )}

        {/* TELA 4: NICHOS + CAPACIDADES CRM (mapa → biblioteca → conectadas → agentes) */}
        {tab === 'agents' && (() => {
          const catalog = data.apiCatalog || [];
          const playbooks = data.nichePlaybooks || [];
          const nicheOptions = [
            { id: 'todos', label: '所有行业' },
            ...playbooks.map((p) => ({ id: p.id, label: p.name })),
          ];
          const categories = ['Todas', ...Array.from(new Set(catalog.map((item) => item.category)))];
          const filteredCatalog = catalog.filter((item) => {
            const matchCat = apiCategory === 'Todas' || item.category === apiCategory;
            const matchNiche =
              apiNicheFilter === 'todos' || (item.niches || []).includes(apiNicheFilter);
            const q = apiSearch.trim().toLowerCase();
            const matchQ =
              !q ||
              item.name.toLowerCase().includes(q) ||
              item.description.toLowerCase().includes(q) ||
              item.category.toLowerCase().includes(q) ||
              (item.crmUse || '').toLowerCase().includes(q) ||
              (item.moduleLabels || []).some((m) => m.toLowerCase().includes(q)) ||
              (item.nicheLabels || []).some((n) => n.toLowerCase().includes(q));
            return matchCat && matchNiche && matchQ;
          });
          const connectedUrls = new Set(data.customTools.map((t) => t.url));
          const connectedNames = new Set(
            data.customTools.map((t) => String(t.name || '').trim().toLowerCase()).filter(Boolean)
          );
          const catalogConnectedCount = catalog.filter((item) =>
            connectedNames.has(String(item.name || '').trim().toLowerCase()) ||
            connectedUrls.has(item.url)
          ).length;

          return (
            <div
              className={agentsSubTab === 'consulta' ? 'miolo-flush' : `miolo ${agentsSubTab === 'agentes' || agentsSubTab === 'skills' ? 'agent-reference-workspace' : ''}`}
              style={{ display: 'flex', flexDirection: 'column', gap: agentsSubTab === 'consulta' ? 10 : 14 }}
            >
              <div className="toolbar-linha" style={agentsSubTab === 'consulta' ? { padding: '0 4px' } : undefined}>
                <div className="segmentado" role="tablist" aria-label={agentsSubTab === 'agentes' || agentsSubTab === 'skills' ? '智能体与技能' : '咨询与能力'}>
                  {agentsSubTab === 'agentes' || agentsSubTab === 'skills' ? (
                    <>
                      <button type="button" className={agentsSubTab === 'agentes' ? 'active' : ''} onClick={() => setAgentsSubTab('agentes')}>
                        智能体 ({data.agents.length})
                      </button>
                      <button type="button" className={agentsSubTab === 'skills' ? 'active' : ''} onClick={() => setAgentsSubTab('skills')}>
                        技能 ({allAgentSkills.length})
                      </button>
                    </>
                  ) : (
                    <>
                  <button
                    type="button"
                    className={agentsSubTab === 'consulta' ? 'active' : ''}
                    onClick={() => setAgentsSubTab('consulta')}
                  >
                    咨询
                  </button>
                  <button
                    type="button"
                    className={agentsSubTab === 'biblioteca' ? 'active' : ''}
                    onClick={() => setAgentsSubTab('biblioteca')}
                  >
                    库 ({catalog.length})
                  </button>
                  <button
                    type="button"
                    className={agentsSubTab === 'conectadas' ? 'active' : ''}
                    onClick={() => setAgentsSubTab('conectadas')}
                  >
                    已连接 ({catalogConnectedCount})
                  </button>
                  <button
                    type="button"
                    className={agentsSubTab === 'mapa' ? 'active' : ''}
                    onClick={() => setAgentsSubTab('mapa')}
                  >
                    行业
                  </button>
                    </>
                  )}
                </div>

                {agentsSubTab === 'conectadas' && (
                  <button className="btn btn-acao" type="button" onClick={() => setShowNewToolForm((v) => !v)}>
                    <Plus size={15} /> {showNewToolForm ? '关闭' : '连接自定义 API'}
                  </button>
                )}
                {agentsSubTab === 'agentes' && (
                  <button className="btn btn-acao" type="button" onClick={() => { setEditingAgentId(null); setNewAgentName(''); setNewAgentRole('sdr'); setNewAgentNiche('geral'); setNewAgentPrompt(''); setShowNewAgentForm((v) => !v); }}>
                    <Plus size={15} /> {showNewAgentForm ? '关闭' : '新建智能体'}
                  </button>
                )}
                {agentsSubTab === 'skills' && (
                  <button className="btn btn-acao" type="button" onClick={() => { setGithubSkillError(''); setGithubSkillPreview(null); setShowGithubImport((v) => !v); }}>
                    <Github size={15} /> {showGithubImport ? '关闭导入' : '从 GitHub 导入'}
                  </button>
                )}
              </div>

              {agentsSubTab === 'consulta' && (
                <ConsultChat
                  initialPrompt={consultPrompt}
                  onConsumedPrompt={() => setConsultPrompt('')}
                  userProfile={{
                    name: data.systemConfig?.operatorName,
                    avatar: data.systemConfig?.operatorAvatar,
                  }}
                  onOpenConnections={(group) => {
                    if (group) setSystemGroup(group);
                    setSystemSubTab('provedores');
                    setTab('connections');
                  }}
                  onNavigateTab={(nextTab) => {
                    const validTabs = ['dashboard', 'inbox', 'kanban', 'proposals', 'customers', 'processos', 'tracking', 'meetings', 'cash', 'catalog', 'agents', 'workflow', 'connections'];
                    if (validTabs.includes(nextTab)) {
                      setTab(nextTab as typeof tab);
                    }
                  }}
                />
              )}

              {agentsSubTab === 'skills' && (
                <>
                  {skillSaveError && <div className="skill-save-error" role="alert">{skillSaveError}</div>}
                  <section className="skills-hero">
                    <div className="skills-hero-copy">
                      <h2>技能</h2>
                      <p>
                      团队知识库
                      </p>
                    </div>
                    <div className="skills-hero-count"><strong>{allAgentSkills.length}</strong><span>个可用技能</span></div>
                  </section>
                  <div className="skill-tools">
                    <input className="input" style={{ flex: '1 1 240px' }} value={skillSearch} onChange={(e) => setSkillSearch(e.target.value)} placeholder="按名称、类别或描述搜索" aria-label="搜索技能" />
                    <select className="select" style={{ flex: '0 1 220px' }} value={skillCategoryFilter} onChange={(e) => setSkillCategoryFilter(e.target.value)} aria-label="按类别筛选">
                      {skillCategories.map((category) => <option key={category} value={category}>{category === 'Todas' ? '全部' : category}</option>)}
                    </select>
                    <select className="select" style={{ flex: '0 1 230px' }} value={skillsAgentFilter} onChange={(e) => setSkillsAgentFilter(e.target.value)} aria-label="筛选智能体">
                      <option value="todos">所有智能体的分配</option>
                      {data.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                    </select>
                  </div>
                  {showGithubImport && (
                    <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="folha-titulo"><Github size={17} /> 从 GitHub 导入技能</div>
                      <p style={{ margin: 0, color: 'var(--tinta-2)', fontSize: 13 }}>粘贴 `SKILL.md` 文件的 GitHub 链接（格式 `/blob/branch/.../SKILL.md`）。技能会先预览，确认后才加入知识库。</p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input className="input mono" style={{ flex: '1 1 360px' }} value={githubSkillUrl} onChange={(e) => { setGithubSkillUrl(e.target.value); setGithubSkillPreview(null); setGithubSkillError(''); }} placeholder="https://github.com/owner/repo/blob/main/skills/.../SKILL.md" />
                        <button className="btn" type="button" disabled={githubSkillBusy || !githubSkillUrl.trim()} onClick={async () => {
                          setGithubSkillBusy(true); setGithubSkillError('');
                          try {
                            const response = await fetch('/api/agent-skills/preview-github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: githubSkillUrl }) });
                            const result = await response.json();
                            if (!response.ok) throw new Error(result.error || '无法读取文件。');
                            setGithubSkillPreview(result);
                          } catch (error) { setGithubSkillError(error instanceof Error ? error.message : '查询 GitHub 失败。'); }
                          finally { setGithubSkillBusy(false); }
                        }}>{githubSkillBusy ? '读取中…' : '预览'}</button>
                      </div>
                      {githubSkillError && <p role="alert" style={{ margin: 0, color: 'var(--perigo, #b42318)' }}>{githubSkillError}</p>}
                      {githubSkillPreview && (
                        <div className="codigo-bloco" style={{ display: 'grid', gap: 8, maxHeight: 280, overflow: 'auto' }}>
                          <strong>{githubSkillPreview.name}</strong>
                          <span>{githubSkillPreview.description || 'frontmatter 中没有描述。'}</span>
                          <span className="mono">{githubSkillPreview.sourceUrl}</span>
                          <pre style={{ margin: 0, whiteSpace: 'pre-wrap', font: 'inherit' }}>{githubSkillPreview.instructions.slice(0, 5000)}{githubSkillPreview.instructions.length > 5000 ? '\n… 预览仅限 5,000 个字符' : ''}</pre>
                          <button className="btn btn-acao" type="button" disabled={githubSkillBusy} onClick={async () => {
                            setGithubSkillBusy(true); setGithubSkillError('');
                            try {
                              const response = await fetch('/api/agent-skills/import-github', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: githubSkillUrl }) });
                              const result = await response.json();
                              if (!response.ok) throw new Error(result.error || '无法导入。');
                              await loadBootstrap(); setGithubSkillPreview(null); setGithubSkillUrl(''); setShowGithubImport(false); showToast('技能已从 GitHub 导入');
                            } catch (error) { setGithubSkillError(error instanceof Error ? error.message : '导入技能失败。'); }
                            finally { setGithubSkillBusy(false); }
                          }}>添加到知识库</button>
                        </div>
                      )}
                    </section>
                  )}
                  {!data.agents.length && <div className="folha">请先创建一个智能体，才能关联技能。</div>}
                  <div className="skill-card-grid">
                    {visibleAgentSkills.map((skill) => (
                      <section className="skill-card" key={skill.id}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                          <div>
                            <div className="skill-card-badges">
                              <span className="skill-category">{skill.category}</span>
                              {isNewSkill(skill) && (
                                <span className="skill-new-badge" title="新添加的技能">
                                  <Sparkles size={11} /> 新
                                </span>
                              )}
                            </div>
                            <strong className="skill-card-title">{skill.name}</strong>
                            <p className="skill-card-description">{skill.description}</p>
                          </div>
                          {skill.sourceUrl && (skill as AgentSkillItem).podeMexer !== false && (
                            <button className="btn btn-perigo" type="button" title="移除已导入的技能" aria-label={`移除 ${skill.name}`} onClick={async () => {
                              if (!window.confirm(`从知识库以及已关联的智能体中移除技能“${skill.name}”？`)) return;
                              const response = await fetch(`/api/agent-skills/imported/${encodeURIComponent(skill.id)}`, { method: 'DELETE' });
                              if (response.ok) { await loadBootstrap(); showToast('技能已从知识库移除'); }
                            }}><Trash2 size={14} /></button>
                          )}
                        </div>
                        {data.agents.filter((agent) => skillsAgentFilter === 'todos' || agent.id === skillsAgentFilter).map((agent) => {
                          const currentSkills = agent.skills || [];
                          const assigned = currentSkills.includes(skill.id);
                          return (
                            <label key={agent.id} className={`skill-agent-chip ${assigned ? 'assigned' : ''} ${agent.podeMexer === false ? 'is-travado' : ''}`} title={agent.podeMexer === false ? '其他用户的智能体：只有本人（或智能体管理者）可以修改' : undefined}>
                              <input
                                type="checkbox"
                                checked={assigned}
                                disabled={savingSkillAgents.includes(agent.id) || agent.podeMexer === false}
                                onChange={() => saveAgentSkill(agent.id, skill.id, !assigned)}
                              />
                              <span className="skill-agent-check">{savingSkillAgents.includes(agent.id) ? '…' : assigned ? '✓' : '+'}</span>{agent.name}
                            </label>
                          );
                        })}
                      </section>
                    ))}
                    {!visibleAgentSkills.length && <section className="folha" style={{ gridColumn: '1 / -1' }}>没有符合筛选条件的技能。</section>}
                  </div>
                </>
              )}

              {agentsSubTab === 'mapa' && (
                <NicheCrmHub
                  playbooks={playbooks}
                  catalog={catalog}
                  onOpenModule={(moduleId) => setTab(moduleId as NavTab)}
                  onFocusNicheApis={(nicheId) => {
                    setApiNicheFilter(nicheId);
                    setAgentsSubTab('biblioteca');
                  }}
                />
              )}

              {/* SUB-ABA: BIBLIOTECA COM FILTRO POR NICHO + MÓDULO CRM */}
              {agentsSubTab === 'biblioteca' && (
                <>
                  {data.gereAgentes === false && (
                    <p className="aviso-travado" role="note">
                      <LockKeyhole size={14} aria-hidden /> 这些工具使用企业的密钥调用 API：只有智能体管理者才能启用、测试或删除。你可以使用已经绑定到智能体的工具。
                    </p>
                  )}
                  <div className="toolbar-linha">
                    <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: 420 }}>
                      <input
                        className="input"
                        placeholder="按 CRM 用途搜索（运费、统一社会信用代码、销售漏斗、ROAS...）"
                        value={apiSearch}
                        onChange={(e) => setApiSearch(e.target.value)}
                        style={{ paddingLeft: 36 }}
                      />
                      <Search size={15} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--tinta-3)', pointerEvents: 'none' }} />
                    </div>
                    <span className="selo selo-ok">{filteredCatalog.length} 项能力符合此筛选</span>
                    <button
                      className="btn btn-acao"
                      type="button"
                      onClick={async () => {
                        const r = await fetch('/api/custom-tools/connect-catalog', { method: 'POST' });
                        const out = await r.json();
                        await loadBootstrap();
                        showToast(
                          out.ok
                            ? `知识库已连接：+${out.added} · ${out.connected}/${out.catalog} 已上线`
                            : out.error || '连接目录失败'
                        );
                      }}
                    >
                      <Plus size={14} /> 全部连接
                    </button>
                  </div>

                  <div className="chip-bar" role="group" aria-label="按行业筛选">
                    {nicheOptions.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        className={`chip ${apiNicheFilter === n.id ? 'active' : ''}`}
                        onClick={() => setApiNicheFilter(n.id)}
                      >
                        {n.label}
                      </button>
                    ))}
                  </div>

                  <div className={`gaveta ${isOpen('api-cats') ? 'aberta' : ''}`}>
                    <button className="gaveta-cabeca" type="button" onClick={() => togglePanel('api-cats')}>
                      <span className="gaveta-esquerda">
                        <span className="gaveta-icone"><Layers size={15} /></span>
                        <div>
                          <strong style={{ fontSize: 14, display: 'block' }}>按类别筛选</strong>
                          <span style={{ fontSize: 12, color: 'var(--tinta-3)' }}>当前：{apiCategory === 'Todas' ? '全部' : apiCategory}</span>
                        </div>
                      </span>
                      <span className="gaveta-direita">
                        <span className="selo">{categories.length - 1} 个类别</span>
                        <ChevronRight size={16} className="gaveta-seta" />
                      </span>
                    </button>
                    {isOpen('api-cats') && (
                      <div className="gaveta-corpo">
                        <div className="chip-bar" role="group" aria-label="筛选 API 类别">
                          {categories.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              className={`chip ${apiCategory === cat ? 'active' : ''}`}
                              onClick={() => setApiCategory(cat)}
                            >
                              {cat === 'Todas' ? '全部' : cat}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {apiTestOutput && (
                    <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="folha-titulo">
                        <span>
                          实时测试：{apiTestOutput.name}{' '}
                          <span className={`selo ${apiTestOutput.ok ? 'selo-ok' : 'selo-alerta'} mono`}>
                            {apiTestOutput.ok ? `HTTP ${apiTestOutput.status} · ${apiTestOutput.ms}ms` : '失败'}
                          </span>
                        </span>
                        <button className="btn btn-quieto" type="button" onClick={() => setApiTestOutput(null)}>
                          关闭
                        </button>
                      </div>
                      <div className="codigo-bloco" style={{ maxHeight: 200 }}>{apiTestOutput.preview}</div>
                    </section>
                  )}

                  <div className="api-grade">
                    {filteredCatalog.map((item, idx) => {
                      const alreadyConnected =
                        connectedNames.has(String(item.name || '').trim().toLowerCase()) ||
                        connectedUrls.has(item.url);
                      const isTesting = testingApiId === item.id;
                      const catIdx = Math.max(0, categories.indexOf(item.category) - 1) % 5;
                      const seloCat = ['selo-lilas', 'selo-ok', 'selo-info', 'selo-alerta', 'selo'][catIdx];
                      return (
                        <article key={item.id} className="api-card">
                          <div className="api-card-topo">
                            <div>
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
                                <span className="selo selo-info mono">{item.method}</span>
                                <span className={`selo ${seloCat}`}>{item.category}</span>
                                {item.healthStatus === 'verified' ? (
                                  <span className="selo selo-ok" title={item.lastCheckedMs ? `验证耗时 ${item.lastCheckedMs}ms` : '已用真实数据验证'}>
                                    已验证
                                  </span>
                                ) : item.stable === false || (item.healthStatus && item.healthStatus !== 'unverified') ? (
                                  <span className="selo selo-alerta" title={item.validationNote || '外部不稳定'}>
                                    {item.healthStatus === 'rate_limited' ? '外部限流' : '外部异常'}
                                  </span>
                                ) : null}
                              </div>
                              <strong style={{ fontSize: 15, letterSpacing: '-0.015em' }}>{item.name}</strong>
                            </div>
                            <span className="mono" style={{ fontSize: 11, color: 'var(--tinta-3)' }}>#{idx + 1}</span>
                          </div>
                          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ok)' }}>
                            ↳ 用于：{(item.moduleLabels || [apiTargetLabel(item.category)]).join(' · ')}
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                            {(item.nicheLabels || []).map((n) => (
                              <span key={n} className="selo" style={{ fontSize: 10 }}>
                                {n}
                              </span>
                            ))}
                          </div>

                          <p style={{ fontSize: 14, color: 'var(--tinta-2)' }}>{item.crmUse || item.description}</p>
                          <div className="api-url">{item.url}</div>

                          <div style={{ display: 'flex', gap: 8, marginTop: 'auto', flexWrap: 'wrap' }}>
                            <button
                              className="btn"
                              type="button"
                              disabled={isTesting}
                              onClick={async () => {
                                setTestingApiId(item.id);
                                try {
                                  const r = await fetch(`/api/custom-tools/${item.id}/test`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ input: item.sampleInput }),
                                  });
                                  const out = await r.json();
                                  setApiTestOutput({
                                    id: item.id,
                                    name: item.name,
                                    ok: Boolean(out.ok),
                                    status: out.status,
                                    ms: out.ms,
                                    preview: out.preview || out.error || '无返回',
                                  });
                                  showToast(
                                    out.ok
                                      ? `${item.name}: HTTP ${out.status} (${out.ms}ms)`
                                      : `${item.name}: ${out.error || `HTTP ${out.status || '失败'}`}`
                                  );
                                } finally {
                                  setTestingApiId(null);
                                }
                              }}
                            >
                              <Globe size={14} /> {isTesting ? '测试中...' : '实时测试'}
                            </button>

                            <button
                              className={alreadyConnected ? 'btn' : 'btn btn-acao'}
                              type="button"
                              disabled={alreadyConnected}
                              onClick={async () => {
                                await fetch('/api/custom-tools', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({
                                    name: item.name,
                                    method: item.method,
                                    url: item.url,
                                    headers: item.headers || {},
                                    body_template: item.bodyTemplate || '',
                                    sample_input: item.sampleInput || '',
                                    description: item.description,
                                  }),
                                });
                                await loadBootstrap();
                                showToast(`${item.name} 已连接到你的智能体！`);
                              }}
                            >
                              {alreadyConnected ? (
                                <>
                                  <Check size={14} /> 已连接
                                </>
                              ) : (
                                <>
                                  <Plus size={14} /> 连接
                                </>
                              )}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </>
              )}

              {/* SUB-ABA 2: APIS CONECTADAS + FORMULÁRIO CUSTOM SOB DEMANDA */}
              {agentsSubTab === 'conectadas' && (
                <>
                  {showNewToolForm && (
                    <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="folha-titulo">连接自定义 API 或 Webhook</div>
                      <div className="grade-3">
                        <div>
                          <label className="rotulo">工具名称</label>
                          <input className="input" placeholder="例如：查询 ERP / 运费 / 日程" value={toolName} onChange={(e) => setToolName(e.target.value)} />
                        </div>
                        <div>
                          <label className="rotulo">方法</label>
                          <select className="select mono" value={toolMethod} onChange={(e) => setToolMethod(e.target.value)}>
                            <option value="GET">GET</option>
                            <option value="POST">POST</option>
                            <option value="PUT">PUT</option>
                          </select>
                        </div>
                        <div>
                          <label className="rotulo">端点（使用 {'{{input}}'}）</label>
                          <input className="input mono" placeholder="https://api.example.com/{{input}}" value={toolUrl} onChange={(e) => setToolUrl(e.target.value)} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 280px' }}>
                          <label className="rotulo">智能体何时应使用</label>
                          <input className="input" placeholder="例如：当客户提供邮编、统一社会信用代码或订单号时" value={toolDesc} onChange={(e) => setToolDesc(e.target.value)} />
                        </div>
                        <button
                          className="btn btn-acao"
                          type="button"
                          onClick={async () => {
                            if (!toolName || !toolUrl) return;
                            await fetch('/api/custom-tools', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ name: toolName, method: toolMethod, url: toolUrl, description: toolDesc }),
                            });
                            setToolName('');
                            setToolUrl('');
                            setToolDesc('');
                            setShowNewToolForm(false);
                            await loadBootstrap();
                            showToast('API 已连接到智能体');
                          }}
                        >
                          <Plus size={15} /> 保存 API
                        </button>
                      </div>
                    </section>
                  )}

                  <div className="api-grade">
                    {data.customTools.length === 0 ? (
                      <section className="folha" style={{ gridColumn: '1 / -1' }}>
                        <p style={{ color: 'var(--tinta-2)' }}>
                          尚未连接任何 API。请前往"API 库"一键连接，或点击"连接自定义 API"。
                        </p>
                      </section>
                    ) : (
                      data.customTools.map((t) => {
                        const pk = `tool-${t.id}`;
                        return (
                          <div key={t.id} className={`gaveta ${isOpen(pk) ? 'aberta' : ''}`}>
                            <button className="gaveta-cabeca" type="button" onClick={() => togglePanel(pk)}>
                              <span className="gaveta-esquerda">
                                <span className="selo selo-info mono">{t.method}</span>
                                <strong style={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</strong>
                              </span>
                              <ChevronRight size={16} className="gaveta-seta" />
                            </button>
                            {isOpen(pk) && (
                              <div className="gaveta-corpo">
                                <div className="api-url">{t.url}</div>
                                {t.description && <p style={{ fontSize: 12.5, color: 'var(--tinta-2)' }}>{t.description}</p>}
                                <div style={{ display: 'flex', gap: 6, width: '100%', flexWrap: 'wrap' }}>
                                  <input
                                    className="input mono"
                                    style={{ flex: '1 1 160px' }}
                                    placeholder={t.sample_input ? `例如：${t.sample_input}` : '参数（{{input}}）'}
                                    value={toolTestInput}
                                    onChange={(e) => setToolTestInput(e.target.value)}
                                  />
                                  <button
                                    className="btn"
                                    type="button"
                                    onClick={async () => {
                                      const r = await fetch(`/api/custom-tools/${t.id}/test`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                          input: toolTestInput.trim() || t.sample_input || '',
                                        }),
                                      });
                                      const out = await r.json();
                                      setToolTestResult(
                                        out.ok
                                          ? `HTTP ${out.status} (${out.ms}ms)\n${out.preview}`
                                          : `错误：${out.error || out.status}`
                                      );
                                    }}
                                  >
                                    <Globe size={14} /> 测试
                                  </button>
                                  <button
                                    className="btn btn-perigo"
                                    type="button"
                                    aria-label={`移除 ${t.name}`}
                                    onClick={async () => {
                                      await fetch(`/api/custom-tools/${t.id}`, { method: 'DELETE' });
                                      await loadBootstrap();
                                    }}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                    {toolTestResult && <div className="codigo-bloco" style={{ gridColumn: '1 / -1' }}>{toolTestResult}</div>}
                  </div>
                </>
              )}

              {/* SUB-ABA 3: AGENTES CONFIGURADOS + FORMULÁRIO SOB DEMANDA */}
              {agentsSubTab === 'agentes' && (
                <>
                  {showNewAgentForm && (
                    <section className="folha" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div className="folha-titulo">{editingAgentId ? '编辑智能体' : '创建智能体'}</div>
                      <div className="grade-2">
                        <div>
                          <label className="rotulo">名称</label>
                          <input className="input" placeholder="例如：小美 · 接待与报价" value={newAgentName} onChange={(e) => setNewAgentName(e.target.value)} />
                        </div>
                        <div>
                          <label className="rotulo">角色</label>
                          <select className="select" value={newAgentRole} onChange={(e) => setNewAgentRole(e.target.value)}>
                            <option value="sdr">接待 / 初筛</option>
                            <option value="closer">报价与提案</option>
                            <option value="marketing">营销与活动</option>
                            <option value="followup">跟进</option>
                            <option value="support">支持 / 售后</option>
                          </select>
                        </div>
                        <div>
                          <label className="rotulo">行业</label>
                          <input className="input" placeholder="通用、医疗、法律…" value={newAgentNiche} onChange={(e) => setNewAgentNiche(e.target.value)} />
                        </div>
                      </div>
                      <div>
                        <label className="rotulo">智能体指令</label>
                        <textarea className="textarea" placeholder="这个智能体如何对话、筛选线索、调用 API 和促成成交..." value={newAgentPrompt} onChange={(e) => setNewAgentPrompt(e.target.value)} />
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button className="btn btn-acao" type="button" disabled={!newAgentName.trim() || !newAgentPrompt.trim()} onClick={async () => {
                          const editing = Boolean(editingAgentId);
                          const recommendedSkills = AGENT_SKILLS.filter((skill) => skill.recommendedFor.includes(newAgentRole)).map((skill) => skill.id);
                          const response = await fetch(editing ? `/api/agents/${editingAgentId}` : '/api/agents', {
                            method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ name: newAgentName, role: newAgentRole, niche: newAgentNiche, system_prompt: newAgentPrompt, ...(!editing ? { skills: recommendedSkills } : {}) }),
                          });
                          const result = await response.json();
                          if (!response.ok) return showToast(result.error || '无法保存智能体');
                          setNewAgentName(''); setNewAgentPrompt(''); setNewAgentNiche('geral'); setEditingAgentId(null); setShowNewAgentForm(false);
                          await loadBootstrap(); showToast(editing ? '智能体已更新' : `智能体已创建，并关联了 ${recommendedSkills.length} 个推荐技能`);
                        }}>
                          <Check size={15} /> {editingAgentId ? '保存更改' : '创建智能体'}
                        </button>
                        <button className="btn" type="button" onClick={() => { setShowNewAgentForm(false); setEditingAgentId(null); }}>取消</button>
                      </div>
                    </section>
                  )}

                  <section className="agent-board-heading">
                    <div><span className="agent-board-kicker">我的运营 · WHATSAPP</span><h2>工作区<span className="agent-title-dot">.</span></h2></div>
                    <div className="agent-overview-strip">
                    <div className="agent-overview-primary"><strong>{data.agents.length}</strong><span>智能体</span></div>
                    <div className="agent-overview-tile"><strong>{data.agents.filter(agent => agent.active).length}</strong><span>启用</span></div>
                    <div className="agent-overview-tile"><strong>{allAgentSkills.length}</strong><span>技能</span></div>
                    </div>
                  </section>
                  <div className="agent-workbench">
                  <div className="agent-workbench-main">
                  <div className="agent-reference-section-title"><h3>团队档案</h3><span>{data.agents.length.toString().padStart(2, '0')} 个智能体</span><span className="agent-reference-pill">WhatsApp</span></div>
                  <div className="agent-folder-grid">
                    {data.agents.map((agent, idx) => (
                      <article className="agent-folder" key={agent.id}>
                        <button className="agent-folder-open" type="button" onClick={() => setSelectedAgentId(agent.id)} aria-label={`打开 ${agent.name} 的档案`}>
                          <span className="agent-folder-top"><span className="agent-folder-avatar">{renderAgentAvatar(agent.name, idx)}</span><span className={`agent-card-status ${agent.active ? 'is-active' : ''}`}>{agent.active ? '启用' : '已暂停'}</span><ArrowUpRight size={17} /></span>
                          <span className="agent-folder-name">{agent.name.split(' · ')[0]}</span>
                          <span className="agent-folder-role">{agent.role} <i /> {agent.niche || '通用'}</span>
                          <span className="agent-folder-prompt">{agent.system_prompt}</span>
                          <span className="agent-folder-footer"><span>{(agent.skills || []).length} 个已关联技能</span><span className={`agent-dono ${agent.meu ? 'is-meu' : ''}`}>{agent.meu ? '我的' : agent.criado_por_nome ? `来自 ${agent.criado_por_nome.split(' ')[0]}` : '门店'}</span></span>
                        </button>
                        {agent.podeMexer !== false && <div className="agent-folder-actions">
                          <button className="btn" type="button" onClick={() => { setEditingAgentId(agent.id); setNewAgentName(agent.name); setNewAgentRole(agent.role); setNewAgentNiche(agent.niche); setNewAgentPrompt(agent.system_prompt); setShowNewAgentForm(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil size={14} /> 编辑</button>
                          <button className="btn btn-perigo" type="button" onClick={async () => {
                            if (!window.confirm(`删除智能体“${agent.name}”？此操作不可撤销。`)) return;
                            await fetch(`/api/agents/${agent.id}`, { method: 'DELETE' });
                            if (selectedAgentId === agent.id) setSelectedAgentId(null);
                            await loadBootstrap(); showToast('智能体已移除');
                          }}><Trash2 size={14} /> 删除</button>
                        </div>}
                      </article>
                    ))}
                    {!data.agents.length && <section className="agent-empty-state"><Bot size={25} /><h3>你的团队从这里开始</h3><p>创建第一个智能体，并配置指导对话的技能。</p><button className="btn btn-acao" type="button" onClick={() => setShowNewAgentForm(true)}><Plus size={15} /> 创建智能体</button></section>}
                  </div>
                  <div className="agent-reference-section-title"><h3>来自你的知识库</h3><button className="agent-text-link" type="button" onClick={() => setAgentsSubTab('skills')}>查看全部技能 <ArrowUpRight size={14} /></button></div>
                  <div className="agent-library-preview">
                    {allAgentSkills.slice(0, 3).map((skill, index) => (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => { setSkillSearch(skill.name); setAgentsSubTab('skills'); }}
                      >
                        <span className="agent-library-idx">{String(index + 1).padStart(2, '0')}</span>
                        <span className="agent-library-body">
                          <span className="agent-library-head">
                            <strong>{skill.name}</strong>
                            <span className="agent-library-cat">{skill.category}</span>
                          </span>
                          <small>{skill.description}</small>
                        </span>
                        <span className="agent-library-go" aria-hidden="true"><ArrowUpRight size={15} /></span>
                      </button>
                    ))}
                  </div>
                  </div>
                  <aside className="agent-team-summary">
                    <div className="agent-summary-heading"><span>团队概览</span><Bot size={19} /></div>
                    <div className="agent-summary-number"><strong>{data.agents.filter(agent => agent.active).length.toString().padStart(2, '0')}</strong><span>个启用中的智能体<br />在你的运营中</span></div>
                    <div className="agent-summary-section"><span>技能分布</span>{data.agents.map((agent, index) => <button key={agent.id} type="button" onClick={() => setSelectedAgentId(agent.id)}>{renderAgentAvatar(agent.name, index)}<span>{agent.name.split(' · ')[0]}<small>{(agent.skills || []).length ? `${(agent.skills || []).length} 个已关联能力` : '未关联技能'}</small></span><ArrowUpRight size={14} /></button>)}</div>
                    <div className="agent-summary-note"><span>知识库</span><strong>{allAgentSkills.length} 个可用能力</strong><p>打开一个档案，设置每个智能体在接待中使用的指令。</p></div>
                    <button className="agent-summary-library" type="button" onClick={() => { setSkillSearch(''); setAgentsSubTab('skills'); }}>探索技能 <ArrowUpRight size={17} /></button>
                  </aside>
                  </div>
                  {selectedAgentId && (() => {
                    const agent = data.agents.find((item) => item.id === selectedAgentId);
                    if (!agent) return null;
                    const assignedSkills = agent.skills || [];
                    return (
                      <div className="agent-detail-backdrop" onClick={() => setSelectedAgentId(null)}>
                        <aside className="agent-detail-panel" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label={`智能体档案 ${agent.name}`} onKeyDown={(event) => { if (event.key === 'Escape') setSelectedAgentId(null); }}>
                          <header className="agent-detail-head">
                            <button className="agent-detail-close" type="button" autoFocus onClick={() => setSelectedAgentId(null)} aria-label="关闭档案"><X size={19} /></button>
                            <div className="agent-detail-avatar">{renderAgentAvatar(agent.name, data.agents.findIndex((item) => item.id === agent.id))}</div>
                            <span className="agent-detail-overline">资料</span>
                            <h2>{agent.name}</h2>
                            <div className="agent-detail-badges"><span>{agent.role}</span><span>{agent.niche || '通用'}</span><span className="agent-active-badge">{agent.active ? '启用' : '已暂停'}</span></div>
                          </header>
                          <div className="agent-detail-scroll">
                            {skillSaveError && <div className="skill-save-error" role="alert">{skillSaveError}</div>}
                            <div className="agent-profile-metrics"><div><span>技能</span><strong>{assignedSkills.length}</strong><small>已关联到档案</small></div><div><span>专业领域</span><strong>{agent.niche || '通用'}</strong><small>接待场景</small></div><div><span>状态</span><strong>{agent.active ? '启用' : '已暂停'}</strong><small>当前配置</small></div></div>
                            <section className="agent-detail-section"><div className="agent-detail-section-title"><span>摘要</span><button className="btn" type="button" onClick={() => { setEditingAgentId(agent.id); setNewAgentName(agent.name); setNewAgentRole(agent.role); setNewAgentNiche(agent.niche); setNewAgentPrompt(agent.system_prompt); setShowNewAgentForm(true); setSelectedAgentId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil size={14} /> 编辑资料</button></div><p className="agent-detail-prompt">{agent.system_prompt}</p></section>
                            <section className="agent-detail-section"><div className="agent-detail-section-title"><span>档案技能</span><span className="agent-detail-count">{assignedSkills.length} 个已选</span></div><p className="agent-detail-hint">开启一个技能，即可将其加入该智能体在 WhatsApp 中的指令。</p><div className="agent-detail-skills">{allAgentSkills.map((skill) => {
                              const assigned = assignedSkills.includes(skill.id);
                              return <label className={`agent-detail-skill ${assigned ? 'on' : ''}`} key={skill.id}><input type="checkbox" checked={assigned} disabled={savingSkillAgents.includes(agent.id)} onChange={() => saveAgentSkill(agent.id, skill.id, !assigned)} /><span className="agent-detail-skill-mark">{savingSkillAgents.includes(agent.id) ? '…' : assigned ? '✓' : '+'}</span><span><strong>{skill.name}</strong><small>{skill.category}</small></span></label>;
                            })}</div></section>
                            <div className="agent-detail-actions"><button className="btn btn-acao" type="button" onClick={() => { setSkillsAgentFilter(agent.id); setAgentsSubTab('skills'); setSelectedAgentId(null); }}>打开技能库</button>{agent.podeMexer !== false && <button className="btn btn-perigo" type="button" onClick={async () => { if (!window.confirm(`删除智能体“${agent.name}”？此操作不可撤销。`)) return; await fetch(`/api/agents/${agent.id}`, { method: 'DELETE' }); setSelectedAgentId(null); await loadBootstrap(); showToast('智能体已移除'); }}><Trash2 size={15} /> 删除智能体</button>}</div>
                          </div>
                        </aside>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          );
        })()}

        {/* TELA 5: CATÁLOGO 3.0 — Cards do topo preservados + Estoque, Composição, Fornecedores & Reposição */}
        {tab === 'catalog' && (
          <CatalogModule
            bootstrapData={data}
            reloadBootstrap={loadBootstrap}
            toast={showToast}
            openProposals={() => setTab('proposals')}
            openConsult={(prompt) => {
              setConsultPrompt(prompt);
              setAgentsSubTab('consulta');
              setTab('agents');
            }}
          />
        )}

        {/* TELA 6: AGENDA — Google Calendar, Google Meet, disponibilidade e histórico */}
        {tab === 'meetings' && (
          <AgendaModule
            data={data}
            initialContactId={meetContactId}
            initialShowNew={showNewMeetForm}
            onConsumedShowNew={() => setShowNewMeetForm(false)}
            reloadBootstrap={loadBootstrap}
            toast={showToast}
            openGoogleSettings={() => {
              setSystemGroup('agenda');
              setSystemSubTab('provedores');
              setTab('connections');
            }}
          />
        )}

        {tab === 'proposals' && (
          <ProposalsModule
            proposals={data.proposals}
            contacts={data.contacts}
            products={data.products}
            whatsappConnected={data.whatsapp.status === 'connected'}
            pixKey={data.pixConfig?.key}
            refresh={loadBootstrap}
            openContact={(id) => {
              setSelectedContactId(id);
              setTab('inbox');
            }}
            openWhatsAppSetup={() => {
              setTab('connections');
              setSystemSubTab('provedores');
              setSystemGroup('whatsapp');
            }}
            onExportReport={() => openProposalsExecutiveReport(data)}
          />
        )}

        {tab === 'connections' && (
          <ConnectionsHub
            subTab={systemSubTab}
            onSubTabChange={setSystemSubTab}
            initialGroup={systemGroup}
            data={data}
            mcpSnippet={mcpSnippet}
            refreshBootstrap={loadBootstrap}
            onOpenOnboarding={() => {
              setOnboardingStart('perfil');
              setShowOnboarding(true);
            }}
            onToast={showToast}
          />
        )}

        {tab === 'customers' && (
          <CustomersModule
            data={data}
            reload={loadBootstrap}
            toast={showToast}
            openChat={(id) => {
              setSelectedContactId(id);
              setTab('inbox');
            }}
            newOrderFor={(name) => {
              setOrdCustomer(name);
              setFunnelMode('operacional');
              setShowNewOrder(true);
              setTab('kanban');
            }}
            openProposals={() => setTab('proposals')}
            abrirClienteId={clienteParaAbrir}
            onAbriuCliente={() => setClienteParaAbrir(null)}
          />
        )}

        {tab === 'mesa' && (
          <MesaModule
            onToast={showToast}
            ir={{
              cliente: (id: string) => {
                setClienteParaAbrir(id);
                setTab('customers');
              },
              processo: (id: string) => {
                setProcessoParaAbrir(id);
                setTab('processos');
              },
              conversa: (id: string) => {
                setSelectedContactId(id);
                setTab('inbox');
              },
              aba: (t: string) => {
                if (NAV_TABS.includes(t as NavTab)) setTab(t as NavTab);
              },
            }}
          />
        )}

        {tab === 'equipe' && <EquipeOperacao onToast={showToast} />}

        {tab === 'contratos' && (
          <ContratosModule
            abrirCliente={(id: string) => {
              setClienteParaAbrir(id);
              setTab('customers');
            }}
            abrirProcesso={(id: string) => {
              setProcessoParaAbrir(id);
              setTab('processos');
            }}
            abrirPropostas={() => setTab('proposals')}
          />
        )}

        {tab === 'gestao' && (
          <GestaoModule
            unidadeAtualId={rede.unidadeAtual?.id || null}
            multi={totalUnidades > 1}
            abrir={(ir: { tipo: 'processo' | 'cliente'; id: string }) => {
              if (ir.tipo === 'processo') {
                setProcessoParaAbrir(ir.id);
                setTab('processos');
              } else {
                setClienteParaAbrir(ir.id);
                setTab('customers');
              }
            }}
          />
        )}

        {tab === 'processos' && (
          <ProcessosModule
            abrirProcessoId={processoParaAbrir}
            onAbriuProcesso={() => setProcessoParaAbrir(null)}
            products={data.products}
            abrirCliente={(id) => {
              setClienteParaAbrir(id);
              setTab('customers');
            }}
          />
        )}

        {tab === 'operations' && (
          <OperationsRoom
            data={data}
            allAgentSkills={allAgentSkills}
            onNavigateTab={(nextTab, subTab) => {
              if (NAV_TABS.includes(nextTab as NavTab)) {
                setTab(nextTab as NavTab);
                if (nextTab === 'agents' && subTab && AGENTS_SUBS.includes(subTab as AgentsSubTab)) {
                  setAgentsSubTab(subTab as AgentsSubTab);
                }
              }
            }}
            onOpenAgent={(agentId) => {
              setSelectedAgentId(agentId);
              setAgentsSubTab('agentes');
              setTab('agents');
            }}
            onRefreshBootstrap={loadBootstrap}
            showToast={showToast}
            subTab={opsSubTab}
            onSubTab={setOpsSubTab}
            onVoltarAoMapa={() => {
              setOpsSubTabCru('mapa');
              setSaindoDaOperacao(true);
            }}
            rede={null}
            mapa={
              eu.carregado && veSala && podeNoCargo(eu, 'clientes') ? (
                <MapaDaUnidade
                  onEntrar={() => setOpsSubTab('planta')}
                  onEntrarOutra={entrarNaUnidade}
                  saindo={saindoDaOperacao}
                  onAbrirCliente={
                    podeNoCargo(eu, 'clientes')
                      ? (id) => {
                          setClienteParaAbrir(id);
                          setTab('customers');
                        }
                      : undefined
                  }
                />
              ) : null
            }
            soRede={eu.carregado && !podeNoCargo(eu, 'painel')}
          />
        )}

        {tab === 'chat' && (
          <div className="pg-chat">
            <ChatInterno soDaUnidade />
          </div>
        )}

        {tab === 'rede' && podeAba('rede') && secoesRede.includes(redeSecao) && (
          <div className="pg">
            <header className="pg-topo">
              <div>
                <h1>{TITULO_REDE[redeSecao][0]}</h1>
                <p>{TITULO_REDE[redeSecao][1]}</p>
              </div>
            </header>
            <div className="pg-corpo">
              {(['empresas', 'pessoas', 'cargos', 'auditoria'] as RedeSecao[]).includes(redeSecao) && (
                <RedeModule key={redeSecao} secao={redeSecao as 'empresas' | 'pessoas' | 'cargos' | 'auditoria'} onToast={showToast} soDaUnidade={redeSecao !== 'empresas'} />
              )}
            </div>
          </div>
        )}

        {tab === 'pedagio' && <PedagioModule />}

        {showAutoReply && <AutoReplyPanel onClose={() => setShowAutoReply(false)} onToast={showToast} />}

        {tab === 'tracking' && (
          <TrackingModule
            toast={showToast}
            openChat={(id) => {
              setSelectedContactId(id);
              setTab('inbox');
            }}
            openConsult={(prompt) => {
              setConsultPrompt(prompt);
              setAgentsSubTab('consulta');
              setTab('agents');
            }}
            openConnections={() => {
              setSystemGroup('midia');
              setSystemSubTab('provedores');
              setTab('connections');
            }}
          />
        )}
        </React.Suspense>
      </main>

      {showOnboarding && (
        <OnboardingWizard
          data={data}
          initialStep={onboardingStart}
          onClose={() => setShowOnboarding(false)}
          onFinishTo={(dest) => {
            setShowOnboarding(false);
            setTab(dest);
          }}
          refreshBootstrap={loadBootstrap}
          onToast={showToast}
        />
      )}

      <FaixaVerComo />
      <MeuPerfil
        aberto={perfilAberto}
        fechar={() => setPerfilAberto(false)}
        tema={theme}
        trocarTema={toggleTheme}
        abrirConfiguracoes={() => {
          setPerfilAberto(false);
          setSystemSubTab('configuracoes');
          setTab('connections');
        }}
        sair={handleLogout}
        onToast={showToast}
      />
      {toast && <div className="aviso-flutuante">{toast}</div>}
    </div>
  );
}
