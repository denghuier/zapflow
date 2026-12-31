/**
 * Tool Registry unificado — descoberta + execução com schema, risco e timeout.
 * Preserva executores CRM/API existentes; não duplica connectors.
 */
import { db } from '../db.mjs';
import { applyConsultAction } from '../consult-intel.mjs';
import { getAvailability, createMeeting, updateMeeting, cancelMeeting } from '../google-calendar.mjs';
import {
  analyzeCatalogMargins,
  analyzeCatalogSales,
  analyzeSupplierConditions,
  checkProductAvailability,
  computeProductionCapacity,
  computeRestockSuggestions,
  listCatalogProducts,
} from '../catalog-v3.mjs';
import {
  buildClientContext,
  buildOpsSnapshot,
  findContactsByQuery,
  formatClientDossier,
  listStaleLeads,
  topBuyers,
  topCampaigns,
} from './context.mjs';
import {
  investigateOriginFunnel,
  proposalsWithoutReply,
  objectionStats,
  responseTimeVsConversion,
  openOpportunities,
  operationDiagnosis,
  learningsAboutConversations,
  listMeetings,
  trackingStats,
  resolveEntityName,
  messagesByAgentAndContact,
  agentPerformance,
  comparePeriods,
  campaignAgentOrdersCross,
} from './crm360.mjs';
import { resolveComparePeriods } from './periods.mjs';
import {
  purchaseIntentScan,
  buildContactJourney,
  analyzeAgentIntel,
  compareAgentsIntel,
  recoveryOpportunities,
  investigateOperation,
} from './ops-intel.mjs';
import { listLearnings, recallLearnings, saveLearning } from './memory.mjs';
import { getLiveMindMap } from './graph.mjs';
import { hybridSearch } from './search.mjs';
import { hitCatalog, listCatalogTools } from './catalog-runtime.mjs';
import {
  detectAiWaste,
  getAgentProfitability,
  getAiUsageAnalytics,
  getBudgetStatuses,
  getConsultationCostAnalysis,
} from '../ai-metering.mjs';
import {
  compareFinancialPeriods,
  computeFinancialOverview,
  getCampaignProfitability,
  getClientProfitability,
  getCostOptimization,
  getFinancialForecast,
  getProjectProfitability,
  listContracts,
} from '../finance-v3.mjs';
import {
  buildCampaignFinancialMetrics,
  buildCohortAnalysis,
  buildConversionDiscrepancies,
  buildDynamicJourneys,
  buildInvestigableFunnel,
  computeAttribution,
  detectRevenueLeakage,
  getTrackingHealth,
  simulateBudgetReallocation,
} from '../tracking-v3.mjs';

function clip(s, n = 400) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** Descritores ricos para o Reasoner (LLM ou rank local). */
export const TOOL_DEFS = [
  {
    id: 'search_contacts',
    name: 'search_contacts',
    description: '按姓名、电话、邮箱、活动或备注在 CRM 中搜索线索/客户。',
    category: 'crm',
    module: 'crm',
    params: { q: 'string', limit: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } }, required: ['q'] },
    outputSchema: { contacts: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'get_client_context',
    name: 'get_client_context',
    description: '联系人的完整档案：消息、订单、提案、UTM 来源、智能体。',
    category: 'crm',
    module: 'crm',
    params: { contactId: 'string', name: 'string?' },
    inputSchema: {
      type: 'object',
      properties: { contactId: { type: 'string' }, name: { type: 'string' } },
    },
    outputSchema: { dossierText: 'string', client: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 5000,
    available: true,
  },
  {
    id: 'ops_snapshot',
    name: 'ops_snapshot',
    description: '销售漏斗概览：各阶段数量、订单、停滞线索、活动。',
    category: 'crm',
    module: 'crm',
    params: {},
    inputSchema: { type: 'object', properties: {} },
    outputSchema: { totalContacts: 'number', byStage: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'stale_leads',
    name: 'stale_leads',
    description: 'N 天内无回复/无进展的线索。',
    category: 'crm',
    module: 'crm',
    params: { days: 'number?', limit: 'number?' },
    inputSchema: { type: 'object', properties: { days: { type: 'number' }, limit: { type: 'number' } } },
    outputSchema: { leads: 'array', days: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'campaign_stats',
    name: 'campaign_stats',
    description: '按活动/来源统计（线索、成交数、订单收入）。',
    category: 'crm',
    module: 'crm',
    params: { limit: 'number?' },
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
    outputSchema: { campaigns: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'top_buyers',
    name: 'top_buyers',
    description: '购买最多的客户（订单或已成交商机）。',
    category: 'crm',
    module: 'crm',
    params: { limit: 'number?' },
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
    outputSchema: { buyers: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'search_messages',
    name: 'search_messages',
    description: '按文本搜索 WhatsApp/收件箱中的对话片段。',
    category: 'crm',
    module: 'crm',
    params: { q: 'string', limit: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } }, required: ['q'] },
    outputSchema: { messages: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 5000,
    available: true,
  },
  {
    id: 'crm_origin_funnel',
    name: 'crm_origin_funnel',
    description:
      '交叉分析来源（Instagram/UTM）、智能体、阶段及是否购买——获客 360 度调查。',
    category: 'crm360',
    module: 'crm',
    params: {
      source: 'string?',
      campaign: 'string?',
      agent: 'string?',
      withoutPurchase: 'boolean?',
      stages: 'string[]?',
      limit: 'number?',
    },
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string' },
        campaign: { type: 'string' },
        agent: { type: 'string' },
        withoutPurchase: { type: 'boolean' },
        stages: { type: 'array', items: { type: 'string' } },
        limit: { type: 'number' },
      },
    },
    outputSchema: { leads: 'array', count: 'number', filters: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 8000,
    available: true,
  },
  {
    id: 'proposals_no_reply',
    name: 'proposals_no_reply',
    description: '已发送但客户后续未回复的提案。',
    category: 'crm360',
    module: 'crm',
    params: { days: 'number?', limit: 'number?' },
    inputSchema: { type: 'object', properties: { days: { type: 'number' }, limit: { type: 'number' } } },
    outputSchema: { items: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'objection_stats',
    name: 'objection_stats',
    description: '客户真实消息中异议出现的频率（价格、以后再说、竞争对手）。',
    category: 'crm360',
    module: 'crm',
    params: { limitMsgs: 'number?' },
    inputSchema: { type: 'object', properties: { limitMsgs: { type: 'number' } } },
    outputSchema: { ranked: 'array', totalTagged: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'response_vs_conversion',
    name: 'response_vs_conversion',
    description: '对比已成交与未成交线索中智能体的平均首次回复时间（真实样本）。',
    category: 'crm360',
    module: 'crm',
    params: { sample: 'number?' },
    inputSchema: { type: 'object', properties: { sample: { type: 'number' } } },
    outputSchema: { sampleSize: 'number', avgResponseMinutesWon: 'number?' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 10000,
    available: true,
  },
  {
    id: 'open_opportunities',
    name: 'open_opportunities',
    description: '未关闭商机，包含金额、停滞线索和无回复提案。',
    category: 'crm360',
    module: 'crm',
    params: { limit: 'number?' },
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
    outputSchema: { valuedOpen: 'array', stale5d: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'operation_diagnosis',
    name: 'operation_diagnosis',
    description: '业务全面分析：漏斗、活动、异议、停滞、回复×转化。',
    category: 'crm360',
    module: 'crm',
    params: {},
    inputSchema: { type: 'object', properties: {} },
    outputSchema: { snapshot: 'object', missing: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 12000,
    available: true,
  },
  {
    id: 'list_meetings',
    name: 'list_meetings',
    description: 'CRM 日程/预约（meetings 表）。不使用节假日和天气。',
    category: 'crm360',
    module: 'crm',
    params: { contactId: 'string?', contactName: 'string?', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { contactId: { type: 'string' }, contactName: { type: 'string' }, limit: { type: 'number' } },
    },
    outputSchema: { meetings: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'check_calendar_availability',
    name: 'check_calendar_availability',
    description: '查询日程和已连接 Google Calendar 中的可用时段（遵守智能体权限）。',
    category: 'crm360',
    module: 'agenda',
    params: { date: 'string', durationMinutes: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { date: { type: 'string' }, durationMinutes: { type: 'number' } },
      required: ['date'],
    },
    outputSchema: { slots: 'array', availableCount: 'number', busyCount: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 8000,
    available: true,
  },
  {
    id: 'schedule_meeting',
    name: 'schedule_meeting',
    description: '在日程 + Google Calendar/Meet 中为客户安排会议，受智能体配置的权限限制。',
    category: 'crm360',
    module: 'agenda',
    params: { contactId: 'string', title: 'string', scheduledAt: 'string', durationMinutes: 'number?', notes: 'string?', attendees: 'array?' },
    inputSchema: {
      type: 'object',
      properties: {
        contactId: { type: 'string' },
        title: { type: 'string' },
        scheduledAt: { type: 'string' },
        durationMinutes: { type: 'number' },
        notes: { type: 'string' },
        attendees: { type: 'array', items: { type: 'string' } },
      },
      required: ['contactId', 'title', 'scheduledAt'],
    },
    outputSchema: { meeting: 'object', googleSynced: 'boolean' },
    permissions: ['write'],
    risk: 'medium',
    timeoutMs: 12000,
    available: true,
  },
  {
    id: 'reschedule_meeting',
    name: 'reschedule_meeting',
    description: '改期已有会议并保留 Google Meet 链接（若智能体被允许）。',
    category: 'crm360',
    module: 'agenda',
    params: { meetingId: 'string', scheduledAt: 'string', durationMinutes: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { meetingId: { type: 'string' }, scheduledAt: { type: 'string' }, durationMinutes: { type: 'number' } },
      required: ['meetingId', 'scheduledAt'],
    },
    outputSchema: { meeting: 'object', linkChanged: 'boolean' },
    permissions: ['write'],
    risk: 'medium',
    timeoutMs: 12000,
    available: true,
  },
  {
    id: 'cancel_meeting',
    name: 'cancel_meeting',
    description: '取消日程和 Google Calendar 中的已有会议（若智能体被允许）。',
    category: 'crm360',
    module: 'agenda',
    params: { meetingId: 'string', reason: 'string?' },
    inputSchema: {
      type: 'object',
      properties: { meetingId: { type: 'string' }, reason: { type: 'string' } },
      required: ['meetingId'],
    },
    outputSchema: { meeting: 'object' },
    permissions: ['write'],
    risk: 'medium',
    timeoutMs: 12000,
    available: true,
  },
  {
    id: 'catalog_search',
    name: 'catalog_search',
    description: '在商品目录中搜索商品、服务、耗材、规格、价格和实际可用性。',
    category: 'catalog',
    module: 'catalog',
    params: { q: 'string?', type: 'string?', category: 'string?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, type: { type: 'string' }, category: { type: 'string' } } },
    outputSchema: { products: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'catalog_check_availability',
    name: 'catalog_check_availability',
    description: '检查可满足某商品/数量的可用库存或实际生产能力。',
    category: 'catalog',
    module: 'catalog',
    params: { productId: 'string?', query: 'string?', quantity: 'number?' },
    inputSchema: { type: 'object', properties: { productId: { type: 'string' }, query: { type: 'string' }, quantity: { type: 'number' } } },
    outputSchema: { available: 'boolean', price: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'catalog_top_sellers',
    name: 'catalog_top_sellers',
    description: '期间（今天或最近 N 天）最畅销商品和订单实际成本。',
    category: 'catalog',
    module: 'catalog',
    params: { days: 'number?' },
    inputSchema: { type: 'object', properties: { days: { type: 'number' } } },
    outputSchema: { items: 'array', totalRevenueBrl: 'number', totalCostBrl: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'catalog_margin_analysis',
    name: 'catalog_margin_analysis',
    description: '最高利润率排行及高销量低盈利商品。',
    category: 'catalog',
    module: 'catalog',
    params: { days: 'number?' },
    inputSchema: { type: 'object', properties: { days: { type: 'number' } } },
    outputSchema: { highestMargin: 'array', highVolumeLowMargin: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'catalog_restock_forecast',
    name: 'catalog_restock_forecast',
    description: '针对有断货风险的商品和耗材的智能采购建议（无历史数据时不臆造预测）。',
    category: 'catalog',
    module: 'catalog',
    params: { lookbackDays: 'number?' },
    inputSchema: { type: 'object', properties: { lookbackDays: { type: 'number' } } },
    outputSchema: { suggestions: 'array', bySupplier: 'array', totalEstimatedBrl: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'catalog_production_capacity',
    name: 'catalog_production_capacity',
    description: '计算按当前耗材库存可生产多少件组合商品/套餐。',
    category: 'catalog',
    module: 'catalog',
    params: { productId: 'string?' },
    inputSchema: { type: 'object', properties: { productId: { type: 'string' } } },
    outputSchema: { capacities: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'catalog_supplier_comparison',
    name: 'catalog_supplier_comparison',
    description: '按采购价、交货期和最小起订量对比已登记的供应商。',
    category: 'catalog',
    module: 'catalog',
    params: { productId: 'string?' },
    inputSchema: { type: 'object', properties: { productId: { type: 'string' } } },
    outputSchema: { offers: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'tracking_stats',
    name: 'tracking_stats',
    description: 'tracking_clicks 表（追踪）中的点击和 UTM。',
    category: 'crm360',
    module: 'crm',
    params: { contactId: 'string?', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { contactId: { type: 'string' }, limit: { type: 'number' } },
    },
    outputSchema: { clicks: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'resolve_entity',
    name: 'resolve_entity',
    description: '判断一个名称是接待智能体还是联系人/线索。',
    category: 'crm360',
    module: 'crm',
    params: { name: 'string' },
    inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    outputSchema: { kind: 'string', agents: 'array', contacts: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 3000,
    available: true,
  },
  {
    id: 'agent_contact_messages',
    name: 'agent_contact_messages',
    description: '按智能体（如 Lia）和/或联系人（如 Mariana）筛选的消息。',
    category: 'crm360',
    module: 'crm',
    params: { agent: 'string?', contactName: 'string?', contactId: 'string?', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: {
        agent: { type: 'string' },
        contactName: { type: 'string' },
        contactId: { type: 'string' },
        limit: { type: 'number' },
      },
    },
    outputSchema: { messages: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 5000,
    available: true,
  },
  {
    id: 'agent_performance',
    name: 'agent_performance',
    description: '智能体表现：触达的联系人、阶段、关联订单收入。',
    category: 'crm360',
    module: 'crm',
    params: { agent: 'string', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string' }, limit: { type: 'number' } },
      required: ['agent'],
    },
    outputSchema: { contacts: 'array', orderRevenue: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'compare_periods',
    name: 'compare_periods',
    description: '对比两个相对周期内的联系人/订单/消息（例如：近 7 天 vs 前 7 天）。',
    category: 'crm360',
    module: 'crm',
    params: { question: 'string?' },
    inputSchema: { type: 'object', properties: { question: { type: 'string' } } },
    outputSchema: { current: 'object', previous: 'object', delta: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'campaign_agent_orders',
    name: 'campaign_agent_orders',
    description: '交叉分析活动、智能体表现和真实订单。',
    category: 'crm360',
    module: 'crm',
    params: { agent: 'string?', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string' }, limit: { type: 'number' } },
    },
    outputSchema: { campaigns: 'array', orders: 'array', agent: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 8000,
    available: true,
  },
  {
    id: 'purchase_intent_scan',
    name: 'purchase_intent_scan',
    description: '扫描客户消息中的购买意向/异议，不受阶段限制。',
    category: 'ops',
    module: 'crm',
    params: { limit: 'number?' },
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
    outputSchema: { items: 'array', contradictions: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 8000,
    available: true,
  },
  {
    id: 'contact_journey',
    name: 'contact_journey',
    description: '联系人的 360° 时间线旅程（获客、消息、提案、订单、日程）。',
    category: 'ops',
    module: 'crm',
    params: { contactId: 'string?', name: 'string?' },
    inputSchema: {
      type: 'object',
      properties: { contactId: { type: 'string' }, name: { type: 'string' } },
    },
    outputSchema: { events: 'array', stall: 'object', advanced: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'agent_intel',
    name: 'agent_intel',
    description: '审计智能体：提示词 vs 消息、重复内容、回复后异议、商业结果。',
    category: 'ops',
    module: 'crm',
    params: { agent: 'string', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { agent: { type: 'string' }, limit: { type: 'number' } },
      required: ['agent'],
    },
    outputSchema: { findings: 'array', improvements: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 10000,
    available: true,
  },
  {
    id: 'compare_agents',
    name: 'compare_agents',
    description: '对比两个智能体（消息、联系人、收入、模式），不推断因果关系。',
    category: 'ops',
    module: 'crm',
    params: { agentA: 'string', agentB: 'string' },
    inputSchema: {
      type: 'object',
      properties: { agentA: { type: 'string' }, agentB: { type: 'string' } },
      required: ['agentA', 'agentB'],
    },
    outputSchema: { comparison: 'object', synthesis: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 12000,
    available: true,
  },
  {
    id: 'recovery_opportunities',
    name: 'recovery_opportunities',
    description: '列出有证据的挽回机会及需要确认的操作。',
    category: 'ops',
    module: 'crm',
    params: { days: 'number?', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { days: { type: 'number' }, limit: { type: 'number' } },
    },
    outputSchema: { recommendations: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 10000,
    available: true,
  },
  {
    id: 'investigate_operation',
    name: 'investigate_operation',
    description:
      '商业运营自主调查：诊断 + 有证据的处方性建议。',
    category: 'ops',
    module: 'crm',
    params: { question: 'string?' },
    inputSchema: { type: 'object', properties: { question: { type: 'string' } } },
    outputSchema: { diagnosis: 'object', recommendations: 'array', hypotheses: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 15000,
    available: true,
  },
  {
    id: 'hybrid_retrieve',
    name: 'hybrid_retrieve',
    description:
      '混合检索：FTS5 + 本地嵌入（hash）+ BYOK 时的神经网络嵌入；按来源去重。',
    category: 'search',
    module: 'search',
    params: { q: 'string', limit: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } }, required: ['q'] },
    outputSchema: { hits: 'array', fts: 'boolean', localVector: 'boolean', apiVector: 'boolean' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 8000,
    available: true,
  },
  {
    id: 'list_learnings',
    name: 'list_learnings',
    description: '列出或召回 Consulta 的永久学习记忆。',
    category: 'memory',
    module: 'memory',
    params: { q: 'string?', limit: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } } },
    outputSchema: { items: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 3000,
    available: true,
  },
  {
    id: 'conversation_learnings',
    name: 'conversation_learnings',
    description: '从对话中学到的内容：记忆召回 + 观察到的异议。',
    category: 'memory',
    module: 'memory',
    params: { q: 'string?', limit: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } } },
    outputSchema: { learnings: 'array', objections: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 6000,
    available: true,
  },
  {
    id: 'graph_neighbors',
    name: 'graph_neighbors',
    description: '知识图谱的节点和边（智能地图）。',
    category: 'graph',
    module: 'graph',
    params: { q: 'string?', limit: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, limit: { type: 'number' } } },
    outputSchema: { nodes: 'array', edges: 'array', stats: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 5000,
    available: true,
  },
  {
    id: 'list_public_apis',
    name: 'list_public_apis',
    description: '按分类或文本发现公共目录中的 API（116 个）。',
    category: 'apis',
    module: 'apis',
    params: { q: 'string?', category: 'string?', limit: 'number?' },
    inputSchema: {
      type: 'object',
      properties: { q: { type: 'string' }, category: { type: 'string' }, limit: { type: 'number' } },
    },
    outputSchema: { tools: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 3000,
    available: true,
  },
  {
    id: 'call_public_api',
    name: 'call_public_api',
    description: '按 id 调用目录中的 API（统一社会信用代码、邮编、域名、DataJud 等）。',
    category: 'apis',
    module: 'apis',
    params: { id: 'string', input: 'string?' },
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, input: { type: 'string' } },
      required: ['id'],
    },
    outputSchema: { preview: 'string', status: 'number' },
    permissions: ['read'],
    risk: 'medium',
    timeoutMs: 15000,
    available: true,
  },
  {
    id: 'propose_crm_action',
    name: 'propose_crm_action',
    description:
      '提议敏感 CRM 操作（create_lead、pipeline、link_customer）——需要用户确认。',
    category: 'action',
    module: 'action',
    params: { action: 'string', payload: 'object' },
    inputSchema: {
      type: 'object',
      properties: { action: { type: 'string' }, payload: { type: 'object' } },
      required: ['action'],
    },
    outputSchema: { needsConfirmation: 'boolean' },
    permissions: ['propose'],
    risk: 'high',
    timeoutMs: 3000,
    available: true,
    sensitive: true,
  },
  {
    id: 'save_learning',
    name: 'save_learning',
    description: '保存带证据和置信度的永久学习记忆。',
    category: 'memory',
    module: 'memory',
    params: { title: 'string', body: 'string', confidence: 'number?', contactId: 'string?' },
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        body: { type: 'string' },
        confidence: { type: 'number' },
        contactId: { type: 'string' },
      },
      required: ['title'],
    },
    outputSchema: { ok: 'boolean', id: 'string' },
    sensitive: true,
    permissions: ['write_learning'],
    risk: 'medium',
    timeoutMs: 3000,
    available: true,
  },
  // === RASTREAMENTO 3.0 | PAID MEDIA & REVENUE INTELLIGENCE ===
  {
    id: 'search_campaigns',
    name: 'search_campaigns',
    description: '搜索付费媒体活动和归因（投入、线索、销售、ROAS、CPA）。',
    category: 'tracking',
    module: 'tracking',
    params: { q: 'string?', provider: 'string?', model: 'string?', windowDays: 'number?' },
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, provider: { type: 'string' }, model: { type: 'string' }, windowDays: { type: 'number' } } },
    outputSchema: { campaigns: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'get_campaign_context',
    name: 'get_campaign_context',
    description: '活动的完整档案：财务、维度（广告/关键词）、漏斗、流失点和联系人。',
    category: 'tracking',
    module: 'tracking',
    params: { campaignId: 'string?', name: 'string?', model: 'string?' },
    inputSchema: { type: 'object', properties: { campaignId: { type: 'string' }, name: { type: 'string' }, model: { type: 'string' }, windowDays:{type:'number'} } },
    outputSchema: { campaign: 'object', funnel: 'object', leakages: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 5000,
    available: true,
  },
  {
    id: 'campaign_funnel',
    name: 'campaign_funnel',
    description: '完整可调查漏斗（平台 vs CRM）。',
    category: 'tracking',
    module: 'tracking',
    params: { campaignId: 'string?', model: 'string?', windowDays: 'number?' },
    inputSchema: { type: 'object', properties: { campaignId: { type: 'string' }, model: { type: 'string' }, windowDays: { type: 'number' } } },
    outputSchema: { platformLayer: 'array', observedLayer: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'revenue_leakage',
    name: 'revenue_leakage',
    description: '检测付费获客后的收入流失（线索无回复、回复缓慢、提案停滞、有花费无销售）。',
    category: 'tracking',
    module: 'tracking',
    params: { campaignId: 'string?', responseSlaMinutes: 'number?' },
    inputSchema: { type: 'object', properties: { campaignId: { type: 'string' }, responseSlaMinutes: { type: 'number' } } },
    outputSchema: { leakages: 'array', count: 'number' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'keyword_to_sale',
    name: 'keyword_to_sale',
    description: '交叉分析关键词、搜索词和导入的广告与投入、点击和销售。',
    category: 'tracking',
    module: 'tracking',
    params: { campaignId: 'string?', dimType: 'string?' },
    inputSchema: { type: 'object', properties: { campaignId: { type: 'string' }, dimType: { type: 'string' } } },
    outputSchema: { dimensions: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'attribution_model_compare',
    name: 'attribution_model_compare',
    description: '对比首次来源、最后付费、最后非直接、线性及时间衰减归因。',
    category: 'tracking',
    module: 'tracking',
    params: { windowDays: 'number?' },
    inputSchema: { type: 'object', properties: { windowDays: { type: 'number' } } },
    outputSchema: { first_touch: 'object', last_paid: 'object', linear: 'object' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 5000,
    available: true,
  },
  {
    id: 'campaign_cohort_analysis',
    name: 'campaign_cohort_analysis',
    description: '按获客月份分析客户群组（转化、复购和实际 LTV）。',
    category: 'tracking',
    module: 'tracking',
    params: {},
    inputSchema: { type: 'object', properties: {} },
    outputSchema: { cohorts: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'conversion_discrepancies',
    name: 'conversion_discrepancies',
    description: '对比平台报告的转化与 CRM 中的真实线索和销售。',
    category: 'tracking',
    module: 'tracking',
    params: { model: 'string?', windowDays: 'number?' },
    inputSchema: { type: 'object', properties: { model: { type: 'string' }, windowDays: { type: 'number' } } },
    outputSchema: { discrepancies: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  {
    id: 'imported_report_search',
    name: 'imported_report_search',
    description: '列出并调查导入的广告报告（CSV、XLSX、PDF）。',
    category: 'tracking',
    module: 'tracking',
    params: { platform: 'string?' },
    inputSchema: { type: 'object', properties: { platform: { type: 'string' } } },
    outputSchema: { imports: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 3000,
    available: true,
  },
  {
    id: 'tracking_health',
    name: 'tracking_health',
    description: '诊断追踪健康状况：站点、SDK 事件、来源覆盖和对账。',
    category: 'tracking',
    module: 'tracking',
    params: {},
    inputSchema: { type: 'object', properties: {} },
    outputSchema: { scriptDetected: 'boolean', alerts: 'array' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 3000,
    available: true,
  },
  {
    id: 'budget_simulation',
    name: 'budget_simulation',
    description: '基于历史 ROAS 模拟预算再分配，附带假设与局限。',
    category: 'tracking',
    module: 'tracking',
    params: { totalBudget: 'number?', model: 'string?' },
    inputSchema: { type: 'object', properties: { totalBudget: { type: 'number' }, model: { type: 'string' } } },
    outputSchema: { allocations: 'array', disclaimer: 'string' },
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  },
  // === FINANCEIRO 3.0 & AI COST CONTROL ===
  ...[
    ['financial_snapshot', '财务汇总：收入、支出、余额、现金、管理损益表（DRE）和 AI。', { days: 'number?' }],
    ['cashflow_analysis', '实际 vs 预测现金流、各账户余额和未来应付款项。', { days: 'number?' }],
    ['financial_period_compare', '对比本期与上期的已收收入、支出和 AI 成本。', { days: 'number?' }],
    ['accounts_receivable', '未结应收、逾期应收及协商金额 vs 开票金额。', {}],
    ['accounts_payable', '未结应付、逾期应付、供应商和经常性支出。', {}],
    ['expense_breakdown', '按类别、固定/变动/直接成本、AI 和媒体的支出明细。', { days: 'number?' }],
    ['contract_financial_status', '启用合同、30 天内到期、已逾期、经常性金额和分期。', {}],
    ['project_profitability', '按项目/成本中心交叉收入、直接支出、AI 和分摊的盈利能力。', { days: 'number?' }],
    ['campaign_profitability', '按活动的真实盈利能力（媒体 + AI + 收入），区分 ROAS 与利润率。', { days: 'number?' }],
    ['agent_profitability', '按智能体交叉接待量、合格线索和关联销售的盈利能力与 AI 成本。', { days: 'number?' }],
    ['ai_usage_summary', 'AI 总用量：成本、输入/输出/缓存 token、调用次数、估算 vs 计费。', { days: 'number?' }],
    ['ai_cost_by_model', '按模型和提供商的 AI 用量与成本排行。', { days: 'number?' }],
    ['ai_cost_by_provider', '按提供商分组的 AI 用量与成本（OpenAI、Anthropic、Gemini、Ollama）。', { days: 'number?' }],
    ['ai_cost_by_agent', '按接待智能体的 token 用量和 AI 成本。', { days: 'number?' }],
    ['ai_context_breakdown', '按来源估算的上下文构成（系统、智能体、历史、CRM、工具）。', { days: 'number?' }],
    ['consultation_cost_analysis', '咨询自身的成本分析（调用、轮次、模型、token 和最贵的调查）。', { days: 'number?' }],
    ['ai_cost_anomalies', '检测 AI 浪费和异常：上下文过大、重试、简单任务用昂贵模型、峰值。', { days: 'number?' }],
    ['budget_status', '预算和已配置限额状态（50%、80%、100%、预测和拦截）。', {}],
    ['cost_optimization', '降低 AI、活动、项目和现金成本的可确定建议。', { days: 'number?' }],
    ['financial_forecast', '基于已登记账目和实际 AI 用量的保守现金预测。', { horizonDays: 'number?' }],
  ].map(([name, description, params]) => ({
    id: name,
    name,
    description,
    category: name.startsWith('ai_') || name === 'consultation_cost_analysis' || name === 'budget_status' ? 'ai_cost' : 'finance',
    module: 'finance',
    params,
    inputSchema: { type: 'object', properties: {} },
    outputSchema: {},
    permissions: ['read'],
    risk: 'low',
    timeoutMs: 4000,
    available: true,
  })),
];

export function listToolDefs({ module = null, category = null, q = '', availableOnly = true } = {}) {
  const fold = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '');
  const fq = fold(q);
  return TOOL_DEFS.filter((t) => {
    if (availableOnly && t.available === false) return false;
    if (module && t.module !== module) return false;
    if (category && t.category !== category) return false;
    if (!fq) return true;
    return fold(t.name).includes(fq) || fold(t.description).includes(fq) || fold(t.category).includes(fq);
  });
}

export function getToolDef(name) {
  return TOOL_DEFS.find((t) => t.name === name || t.id === name) || null;
}

function withTimeout(promise, ms, label) {
  if (!ms || ms <= 0) return promise;
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timeout ${ms}ms: ${label}`)), ms);
    }),
  ]);
}

async function executeToolBody(name, args, { allowSensitive }) {
  switch (name) {
    case 'search_contacts': {
      const rows = findContactsByQuery(String(args.q || ''), Number(args.limit) || 8);
      return {
        ok: true,
        data: {
          count: rows.length,
          contacts: rows.map((r) => ({
            id: r.id,
            name: r.name,
            phone: r.phone,
            stage: r.stage,
            dealValue: r.deal_value,
            campaign: r.origin_campaign,
            lastMessageAt: r.last_message_at,
          })),
        },
      };
    }
    case 'get_client_context': {
      let id = args.contactId;
      if (!id && args.name) {
        const hits = findContactsByQuery(String(args.name), 1);
        id = hits[0]?.id;
      }
      if (!id) return { ok: false, error: '请提供 contactId 或 name。' };
      const ctx = buildClientContext(id);
      if (!ctx) return { ok: false, error: '未找到联系人。' };
      return { ok: true, data: { dossierText: formatClientDossier(ctx), client: ctx } };
    }
    case 'ops_snapshot':
      return { ok: true, data: buildOpsSnapshot() };
    case 'stale_leads':
      return {
        ok: true,
        data: {
          days: Number(args.days) || 7,
          leads: listStaleLeads(Number(args.days) || 7, Number(args.limit) || 20),
        },
      };
    case 'campaign_stats':
      return { ok: true, data: { campaigns: topCampaigns(Number(args.limit) || 15) } };
    case 'top_buyers':
      return { ok: true, data: { buyers: topBuyers(Number(args.limit) || 12) } };
    case 'search_messages': {
      const q = String(args.q || '').trim();
      if (q.length < 2) return { ok: false, error: 'q 过短。' };
      const like = `%${q}%`;
      const rows = db
        .prepare(
          `SELECT m.id, m.contact_id, m.sender, m.agent_name, m.body, m.created_at, c.name AS contact_name
           FROM messages m JOIN contacts c ON c.id = m.contact_id
           WHERE m.body LIKE ? COLLATE NOCASE
           ORDER BY m.created_at DESC LIMIT ?`
        )
        .all(like, Number(args.limit) || 15);
      return {
        ok: true,
        data: {
          count: rows.length,
          messages: rows.map((r) => ({
            id: r.id,
            contactId: r.contact_id,
            contactName: r.contact_name,
            sender: r.sender,
            agent: r.agent_name,
            body: clip(r.body, 220),
            at: r.created_at,
          })),
        },
      };
    }
    case 'crm_origin_funnel':
      return {
        ok: true,
        data: investigateOriginFunnel({
          source: args.source || '',
          campaign: args.campaign || '',
          agent: args.agent || '',
          withoutPurchase: Boolean(args.withoutPurchase),
          stages: args.stages || null,
          limit: Number(args.limit) || 40,
        }),
      };
    case 'proposals_no_reply':
      return {
        ok: true,
        data: proposalsWithoutReply({
          days: Number(args.days) || 3,
          limit: Number(args.limit) || 25,
        }),
      };
    case 'objection_stats':
      return { ok: true, data: objectionStats({ limitMsgs: Number(args.limitMsgs) || 120 }) };
    case 'response_vs_conversion':
      return {
        ok: true,
        data: responseTimeVsConversion({ sample: Number(args.sample) || 80 }),
      };
    case 'open_opportunities':
      return { ok: true, data: openOpportunities({ limit: Number(args.limit) || 20 }) };
    case 'operation_diagnosis':
      return { ok: true, data: operationDiagnosis() };
    case 'list_meetings':
      return {
        ok: true,
        data: listMeetings({
          contactId: args.contactId || null,
          contactName: args.contactName || '',
          limit: Number(args.limit) || 30,
        }),
      };
    case 'check_calendar_availability':
      return {
        ok: true,
        data: await getAvailability({
          date: args.date,
          durationMinutes: Number(args.durationMinutes || args.duration_minutes) || 30,
          actor: 'agent',
        }),
      };
    case 'schedule_meeting':
      return {
        ok: true,
        data: await createMeeting(
          {
            contact_id: args.contactId || args.contact_id,
            title: args.title,
            scheduled_at: args.scheduledAt || args.scheduled_at,
            duration_minutes: Number(args.durationMinutes || args.duration_minutes) || 30,
            notes: args.notes || '',
            attendees: args.attendees || [],
          },
          { actor: 'agent' }
        ),
      };
    case 'reschedule_meeting':
      return {
        ok: true,
        data: await updateMeeting(
          String(args.meetingId || args.meeting_id || ''),
          {
            scheduled_at: args.scheduledAt || args.scheduled_at,
            duration_minutes: args.durationMinutes || args.duration_minutes,
          },
          { actor: 'agent' }
        ),
      };
    case 'cancel_meeting':
      return {
        ok: true,
        data: await cancelMeeting(String(args.meetingId || args.meeting_id || ''), {
          reason: String(args.reason || ''),
          actor: 'agent',
        }),
      };
    case 'catalog_search': {
      const products = listCatalogProducts({
        search: args.q || args.query || '',
        type: args.type || null,
        category: args.category || null,
      });
      return { ok: true, data: { count: products.length, products } };
    }
    case 'catalog_check_availability':
      return {
        ok: true,
        data: checkProductAvailability({
          productId: args.productId || args.product_id || null,
          query: args.query || args.q || '',
          quantity: Number(args.quantity) || 1,
        }),
      };
    case 'catalog_top_sellers':
      return { ok: true, data: analyzeCatalogSales({ days: Number(args.days) || 1 }) };
    case 'catalog_margin_analysis':
      return { ok: true, data: analyzeCatalogMargins({ days: Number(args.days) || 30 }) };
    case 'catalog_restock_forecast':
      return { ok: true, data: computeRestockSuggestions({ lookbackDays: Number(args.lookbackDays || args.days) || 14 }) };
    case 'catalog_production_capacity': {
      if (args.productId || args.product_id) {
        const cap = computeProductionCapacity(String(args.productId || args.product_id));
        return { ok: true, data: { capacities: cap ? [cap] : [] } };
      }
      const composites = listCatalogProducts().filter((p) => ['composite', 'kit'].includes(p.item_type) && p.components.length > 0);
      return {
        ok: true,
        data: { capacities: composites.map((p) => computeProductionCapacity(p.id)).filter(Boolean) },
      };
    }
    case 'catalog_supplier_comparison':
      return { ok: true, data: analyzeSupplierConditions({ productId: args.productId || args.product_id || null }) };
    case 'tracking_stats':
      return {
        ok: true,
        data: trackingStats({
          contactId: args.contactId || null,
          limit: Number(args.limit) || 30,
        }),
      };
    case 'resolve_entity':
      return { ok: true, data: resolveEntityName(String(args.name || '')) };
    case 'agent_contact_messages':
      return {
        ok: true,
        data: messagesByAgentAndContact({
          agent: args.agent || '',
          contactName: args.contactName || '',
          contactId: args.contactId || '',
          limit: Number(args.limit) || 20,
        }),
      };
    case 'agent_performance':
      return {
        ok: true,
        data: agentPerformance({
          agent: String(args.agent || ''),
          limit: Number(args.limit) || 20,
        }),
      };
    case 'compare_periods': {
      const windows =
        args.current && args.previous
          ? { current: args.current, previous: args.previous }
          : resolveComparePeriods(String(args.question || args.q || ''));
      if (!windows) {
        return {
          ok: false,
          error: '无法识别周期。例如：近 7 天 vs 前 7 天、本月 vs 上月。',
        };
      }
      const data = comparePeriods({
        current: windows.current,
        previous: windows.previous,
      });
      return { ok: true, data: { ...data, label: windows.label || args.label || null } };
    }
    case 'campaign_agent_orders':
      return {
        ok: true,
        data: campaignAgentOrdersCross({
          agent: args.agent || '',
          limit: Number(args.limit) || 20,
        }),
      };
    case 'purchase_intent_scan':
      return { ok: true, data: purchaseIntentScan({ limit: Number(args.limit) || 80,mode:args.mode,window:args.window }) };
    case 'contact_journey': {
      let id = args.contactId;
      if (!id && args.name) {
        const hits = findContactsByQuery(String(args.name), 1);
        id = hits[0]?.id;
      }
      if (!id) return { ok: false, error: '请提供 contactId 或 name。' };
      const journey = buildContactJourney(id);
      return { ok: Boolean(journey.ok), data: journey, error: journey.error };
    }
    case 'agent_intel': {
      const data = await analyzeAgentIntel(args.agent,{window:args.window,priorWindow:args.priorWindow});
      return {ok:data.ok,data,error:data.error};
    }
    case 'compare_agents': {
      const names = [...new Set(args.agents || [args.agentA,args.agentB])].filter(Boolean);
      const data = await compareAgentsIntel(names,{window:args.window,priorWindow:args.priorWindow});
      return {ok:data.ok,data,error:data.ok ? undefined : '未识别到任何智能体。'};
    }
    case 'recovery_opportunities':
      return {
        ok: true,
        data: recoveryOpportunities({
          days: Number(args.days) || 5,
          limit: Number(args.limit) || 20,
        }),
      };
    case 'investigate_operation':
      return {
        ok: true,
        data: investigateOperation({ question: String(args.question || args.q || ''), periods: args.periods }),
      };
    case 'hybrid_retrieve': {
      const out = await hybridSearch(String(args.q || ''), { limit: Number(args.limit) || 12 });
      return { ok: true, data: out };
    }
    case 'list_learnings': {
      const items = args.q
        ? recallLearnings(String(args.q), Number(args.limit) || 8)
        : listLearnings({ limit: Number(args.limit) || 20 });
      return { ok: true, data: { items } };
    }
    case 'conversation_learnings':
      return {
        ok: true,
        data: learningsAboutConversations(String(args.q || ''), Number(args.limit) || 8),
      };
    case 'graph_neighbors':
      return {
        ok: true,
        data: getLiveMindMap({ q: args.q || '', limit: Number(args.limit) || 40 }),
      };
    case 'list_public_apis':
      return {
        ok: true,
        data: {
          tools: listCatalogTools({
            q: args.q || '',
            category: args.category || '',
            limit: Number(args.limit) || 30,
          }),
        },
      };
    case 'call_public_api': {
      if (!args.id) return { ok: false, error: '缺少 API id。' };
      const hit = await hitCatalog(String(args.id), args.input ?? '');
      return {
        ok: Boolean(hit.ok),
        data: {
          toolId: hit.toolId,
          toolName: hit.toolName,
          status: hit.status,
          ms: hit.ms,
          preview: hit.json ? clip(JSON.stringify(hit.json), 800) : clip(hit.text, 800),
          error: hit.error,
          needInput: hit.needInput,
          sampleInput: hit.sampleInput,
        },
        error: hit.ok ? undefined : hit.error,
      };
    }
      case 'propose_crm_action': {
        if (!allowSensitive) {
          return {
            ok: true,
            data: {
              needsConfirmation: true,
              action: args.action,
              payload: args.payload || {},
              message: '请先在界面中确认后再执行。',
            },
          };
        }
        const out = applyConsultAction({
          action: args.action,
          payload: args.payload || {},
        });
        return { ok: Boolean(out.ok), data: out, error: out.error };
      }
    case 'save_learning': {
      const out = saveLearning({
        title: args.title,
        body: args.body || args.title,
        confidence: args.confidence,
        contactId: args.contactId,
        origin: 'reasoner',
        sourceRefs: args.sourceRefs || [{ type: 'tool', name: 'save_learning' }],
      });
      return { ok: Boolean(out.ok), data: out, error: out.error };
    }
    case 'search_campaigns': {
      const q = String(args.q || '').trim().toLowerCase();
      let list = buildCampaignFinancialMetrics({
        model: args.model || 'last_non_direct',
        windowDays: Number(args.windowDays) || 30,
        provider: args.provider || null,
      });
      if (q) {
        list = list.filter((c) => `${c.name} ${c.provider} ${c.utm_source} ${c.utm_campaign}`.toLowerCase().includes(q));
      }
      return { ok: true, data: { campaigns: list.slice(0, 20), count: list.length } };
    }
    case 'get_campaign_context': {
      const options = {model:args.model || 'last_non_direct', windowDays:Math.min(180,Math.max(1,Number(args.windowDays) || 30))};
      const all = buildCampaignFinancialMetrics(options);
      const camp = args.campaignId
        ? all.find((c) => c.id === args.campaignId)
        : all.find((c) => c.name.toLowerCase().includes(String(args.name || '').toLowerCase()));
      if (!camp) return { ok: false, error: '未找到活动。' };
      const dimensions = db.prepare('SELECT * FROM campaign_dimensions WHERE campaign_id = ? ORDER BY spend DESC LIMIT 20').all(camp.id);
      const funnel = buildInvestigableFunnel({ ...options, campaignId: camp.id });
      const leakages = detectRevenueLeakage({ campaignId: camp.id });
      const journeys = buildDynamicJourneys({ campaignId: camp.id, limit: 15 });
      return { ok: true, data: { campaign: camp, dimensions, funnel, leakages, journeys } };
    }
    case 'campaign_funnel':
      return {
        ok: true,
        data: buildInvestigableFunnel({
          campaignId: args.campaignId || null,
          model: args.model || 'last_non_direct',
          windowDays: Number(args.windowDays) || 30,
        }),
      };
    case 'revenue_leakage': {
      const leakages = detectRevenueLeakage({
        campaignId: args.campaignId || null,
        responseSlaMinutes: Number(args.responseSlaMinutes) || 30,
      });
      return { ok: true, data: { leakages, count: leakages.length } };
    }
    case 'keyword_to_sale': {
      const rows = args.campaignId
        ? db.prepare('SELECT * FROM campaign_dimensions WHERE campaign_id = ? ORDER BY spend DESC LIMIT 40').all(args.campaignId)
        : db.prepare('SELECT d.*, c.name as campaign_name FROM campaign_dimensions d LEFT JOIN campaigns c ON c.id = d.campaign_id ORDER BY d.spend DESC LIMIT 40').all();
      const filtered = args.dimType ? rows.filter((r) => r.dim_type === args.dimType) : rows;
      return { ok: true, data: { dimensions: filtered, count: filtered.length } };
    }
    case 'attribution_model_compare': {
      const w = Number(args.windowDays) || 30;
      return {
        ok: true,
        data: {
          windowDays: w,
          first_touch: computeAttribution({ model: 'first_touch', windowDays: w }),
          last_paid: computeAttribution({ model: 'last_paid', windowDays: w }),
          last_non_direct: computeAttribution({ model: 'last_non_direct', windowDays: w }),
          linear: computeAttribution({ model: 'linear', windowDays: w }),
          time_decay: computeAttribution({ model: 'time_decay', windowDays: w }),
        },
      };
    }
    case 'campaign_cohort_analysis':
      return { ok: true, data: { cohorts: buildCohortAnalysis() } };
    case 'conversion_discrepancies':
      return {
        ok: true,
        data: {
          discrepancies: buildConversionDiscrepancies({
            model: args.model || 'last_non_direct',
            windowDays: Number(args.windowDays) || 30,
          }),
        },
      };
    case 'imported_report_search': {
      const rows = args.reportId ? db.prepare('SELECT * FROM report_imports WHERE id=?').all(args.reportId) : args.platform
        ? db.prepare('SELECT * FROM report_imports WHERE platform = ? ORDER BY created_at DESC LIMIT 20').all(args.platform)
        : db.prepare('SELECT * FROM report_imports ORDER BY created_at DESC LIMIT 20').all();
      const imports = rows.map(r=>({...r,campaigns:JSON.parse(r.affected_campaigns_json).map(id=>buildCampaignFinancialMetrics({campaignId:id})[0]).filter(Boolean)}));
      return { ok: true, data: { imports, count: rows.length } };
    }
    case 'tracking_health':
      return { ok: true, data: getTrackingHealth() };
    case 'budget_simulation':
      return {
        ok: true,
        data: simulateBudgetReallocation({
          totalBudget: args.totalBudget !== undefined ? Number(args.totalBudget) : null,
          model: args.model || 'last_non_direct',
        }),
      };
    case 'financial_snapshot': {
      const ov = computeFinancialOverview({ days: Number(args.days) || 30 });
      return { ok: true, data: { summary: ov.summary, dre: ov.dre, accounts: ov.accounts, windowDays: ov.windowDays } };
    }
    case 'cashflow_analysis': {
      const ov = computeFinancialOverview({ days: Number(args.days) || 30 });
      return { ok: true, data: { summary: ov.summary, cashflowSeries: ov.cashflowSeries, accounts: ov.accounts } };
    }
    case 'financial_period_compare':
      return { ok: true, data: compareFinancialPeriods({ days: Number(args.days) || 30 }) };
    case 'accounts_receivable': {
      const ov = computeFinancialOverview({ days: 90 });
      const items = ov.entries.filter((e) => e.entry_type === 'income' && !['paid', 'refunded', 'canceled'].includes(e.status));
      return { ok: true, data: { totalOpenBrl: ov.summary.arOpenBrl, overdueBrl: ov.summary.arOverdueBrl, count: items.length, items: items.slice(0, 25) } };
    }
    case 'accounts_payable': {
      const ov = computeFinancialOverview({ days: 90 });
      const items = ov.entries.filter((e) => e.entry_type === 'expense' && !['paid', 'refunded', 'canceled'].includes(e.status));
      return { ok: true, data: { totalOpenBrl: ov.summary.apOpenBrl, overdueBrl: ov.summary.apOverdueBrl, count: items.length, items: items.slice(0, 25) } };
    }
    case 'expense_breakdown': {
      const ov = computeFinancialOverview({ days: Number(args.days) || 30 });
      return { ok: true, data: { totalBrl: ov.summary.competenceExpensesBrl, breakdown: ov.expenseBreakdown } };
    }
    case 'contract_financial_status': {
      const list = listContracts();
      return {
        ok: true,
        data: {
          total: list.length,
          active: list.filter((c) => c.status === 'active').length,
          expiringSoon: list.filter((c) => c.expiringSoon),
          expired: list.filter((c) => c.expired),
          contracts: list.slice(0, 25),
        },
      };
    }
    case 'project_profitability':
      return { ok: true, data: { projects: getProjectProfitability({ days: Number(args.days) || 90 }) } };
    case 'campaign_profitability':
      return { ok: true, data: { campaigns: getCampaignProfitability({ days: Number(args.days) || 30 }), clients: getClientProfitability({ days: Number(args.days) || 90 }).slice(0, 15) } };
    case 'agent_profitability':
      return { ok: true, data: { agents: getAgentProfitability({ days: Number(args.days) || 30 }) } };
    case 'ai_usage_summary': {
      const ai = getAiUsageAnalytics({ days: Number(args.days) || 30 });
      return { ok: true, data: { summary: ai.summary, byModule: ai.byModule, byModel: ai.byModel, byAgent: ai.byAgent } };
    }
    case 'ai_cost_by_model':
      return { ok: true, data: { models: getAiUsageAnalytics({ days: Number(args.days) || 30 }).byModel } };
    case 'ai_cost_by_provider':
      return { ok: true, data: { providers: getAiUsageAnalytics({ days: Number(args.days) || 30 }).byProvider } };
    case 'ai_cost_by_agent':
      return { ok: true, data: { agents: getAiUsageAnalytics({ days: Number(args.days) || 30 }).byAgent, profitability: getAgentProfitability({ days: Number(args.days) || 30 }) } };
    case 'ai_context_breakdown':
      return { ok: true, data: getAiUsageAnalytics({ days: Number(args.days) || 30 }).contextBreakdown };
    case 'consultation_cost_analysis':
      return { ok: true, data: getConsultationCostAnalysis({ days: Number(args.days) || 30 }) };
    case 'ai_cost_anomalies':
      return { ok: true, data: { anomalies: detectAiWaste({ days: Number(args.days) || 30 }) } };
    case 'budget_status':
      return { ok: true, data: { budgets: getBudgetStatuses() } };
    case 'cost_optimization':
      return { ok: true, data: getCostOptimization({ days: Number(args.days) || 30 }) };
    case 'financial_forecast':
      return { ok: true, data: getFinancialForecast({ horizonDays: Number(args.horizonDays) || 30 }) };
    default:
      return { ok: false, error: `未知工具：${name}` };
  }
}

export async function runTool(name, args = {}, { allowSensitive = false } = {}) {
  const started = Date.now();
  const def = getToolDef(name);
  const timeoutMs = def?.timeoutMs || 10000;
  const pack = (ok, data, error) => ({
    ok,
    tool: name,
    ms: Date.now() - started,
    data: data ?? null,
    error: error || undefined,
    risk: def?.risk || 'low',
    category: def?.category || 'unknown',
  });

  if (def?.sensitive && !allowSensitive && name !== 'propose_crm_action') {
    return pack(false, null, '敏感工具未经批准已阻止。');
  }
  // Ferramenta que grava só roda com aprovação explícita de quem pediu (nunca do plano do modelo).
  // (propose_crm_action só prepara a proposta: quem confirma é a pessoa, em /api/consult/action.)
  if ((def?.permissions || []).some((p) => p !== 'read') && !allowSensitive && name !== 'propose_crm_action') {
    return pack(false, null, '写入操作需要请求人的确认。');
  }

  try {
    const result = await withTimeout(
      Promise.resolve().then(() => executeToolBody(name, args, { allowSensitive })),
      timeoutMs,
      name
    );
    return pack(Boolean(result.ok), result.data, result.error);
  } catch (err) {
    return pack(false, null, err.message || String(err));
  }
}
