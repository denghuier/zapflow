/**
 * Playbooks CRM por nicho — o mapa que liga Rastreamento → Clientes → Funil → Catálogo → Agenda → Financeiro → APIs.
 * Não é “lista de WhatsApp”: é o sistema operacional do negócio.
 */

export const CRM_MODULES = [
  { id: 'tracking', label: '追踪', blurb: '线索来源（广告系列、UTM、转介绍）' },
  { id: 'customers', label: '客户', blurb: '客户池、LTV、来源、档案' },
  { id: 'kanban', label: '销售漏斗', blurb: '商务与运营阶段' },
  { id: 'inbox', label: '对话', blurb: '会话 + 实时信息补充' },
  { id: 'catalog', label: '商品目录', blurb: '优惠、库存、套餐' },
  { id: 'meetings', label: '日程', blurb: '拜访、咨询、通话' },
  { id: 'cash', label: '财务', blurb: '收款、客单价、ROAS、调价' },
  { id: 'workflow', label: '流程图', blurb: '行业自动化' },
  { id: 'agents', label: '智能体与 API', blurb: '连接到 CRM 的工具' },
];

/** @typedef {{ id: string, name: string, color: string, promise: string, tracking: string[], stages: string[], modules: string[], apis: string[], kpis: string[], enrichment: string[] }} NichePlaybook */

/** @type {NichePlaybook[]} */
export const NICHE_PLAYBOOKS = [
  {
    id: 'advogado',
    name: '法律服务',
    color: '#6366f1',
    promise: '法律线索 → 信息完善的档案 → DataJud 进展 → 提案 → 律师费',
    tracking: [
      'Google Ads（搜索：“劳动法律师 [城市]”）',
      'Meta Ads（法律内容再营销）',
      '客户转介绍（链接 /r/indicacao）',
      'SEO / 在 WhatsApp 行动号召中嵌入 ZapFlow 代码片段的网站',
      '与会计合作（UTM medium=parceiro）',
    ],
    stages: ['新线索', '案件筛选', 'DataJud 查询', '律师费提案', '合同 / 已成交'],
    modules: ['tracking', 'customers', 'inbox', 'kanban', 'meetings', 'cash', 'agents'],
    apis: [
      'cat_datajud_tjsp',
      'cat_datajud_trf1',
      'cat_datajud_tst',
      'cat_datajud_stj',
      'cat_cnpj',
      'cat_receitaws',
      'cat_cep',
      'cat_ddd',
      'cat_feriados',
      'cat_bcb_ipca',
    ],
    kpis: ['法律行业 CPL', '筛选→查询转化率', '平均律师费', '广告系列 ROAS'],
    enrichment: [
      '在档案中补全被告企业 / 企业客户的统一社会信用代码',
      '法院辖区邮编',
      '档案中翻译好的 DataJud 动态',
      '用于合同调价的 IPCA',
    ],
  },
  {
    id: 'nutricionista',
    name: '诊所 · 营养 · 健康',
    color: '#10b981',
    promise: '广告 → 问诊 → 疗程套餐 → 自动复诊 → LTV',
    tracking: [
      'Meta Ads（前后对比、短视频）',
      'Google Ads（本地搜索“营养师”）',
      '患者转介绍（代码 ZFxxxxx）',
      '与健身房 / 私教合作',
      'Instagram 自然流量 → 追踪链接',
    ],
    stages: ['线索', '问诊', '方案 / 套餐', '已预约咨询', '复购'],
    modules: ['tracking', 'customers', 'inbox', 'kanban', 'catalog', 'meetings', 'cash'],
    apis: ['cat_cep', 'cat_ddd', 'cat_feriados', 'cat_clima', 'cat_ean', 'cat_cambio'],
    kpis: ['每次预约成本', '疗程到访率', '已售套餐', '30/60 天复购'],
    enrichment: [
      '用区号/邮编判断患者所在地区',
      '避开节假日安排复诊',
      '商品目录中保健品的 EAN',
    ],
  },
  {
    id: 'agencia',
    name: '代理商 · 建站 · 服务',
    color: '#f59e0b',
    promise: '网站线索 → 实时诊断 → 提案 → 成交 → 增购',
    tracking: [
      'Google Ads（建站 / 流量）',
      'Meta Ads（案例）',
      'LinkedIn / B2B 转介绍',
      '通过 WhatsApp 外呼，带 UTM',
      '合作伙伴（会计、咨询辅导）',
    ],
    stages: ['线索', '网站诊断', '提案', '启动', '交付 / 续约'],
    modules: ['tracking', 'customers', 'inbox', 'kanban', 'catalog', 'meetings', 'workflow', 'cash'],
    apis: ['cat_registrobr', 'cat_github', 'cat_cnpj', 'cat_cep', 'cat_geo', 'cat_feriados', 'cat_webhook'],
    kpis: ['B2B CPL', '诊断→提案转化率', '项目客单价', '运维 MRR'],
    enrichment: [
      '企业线索档案中补全统一社会信用代码',
      '档案中的 .br 域名（Registro.br）',
      '公司地址地理坐标',
      '成交后触发 ERP / n8n Webhook',
    ],
  },
  {
    id: 'loja',
    name: '店铺 · 电商 · 零售',
    color: '#ec4899',
    promise: '点击广告 → 对话 → 实时库存 → 订单 → 运费 → 复购',
    tracking: [
      'Meta Ads（商品目录 / 再营销）',
      'Google Ads 购物广告 / 效果最大化',
      '达人（utm_content=criador）',
      '自然流量 / 主页链接',
      '可追踪的推荐优惠券',
    ],
    stages: ['线索', '商品兴趣', '购物车 / 报价', '已付款', '已发货'],
    modules: ['tracking', 'customers', 'inbox', 'kanban', 'catalog', 'cash', 'agents'],
    apis: [
      'cat_cep',
      'cat_viacep',
      'cat_ddd',
      'cat_ean',
      'cat_isbn',
      'cat_fipe',
      'cat_fipe_motos',
      'cat_cambio',
      'cat_pix_participantes',
      'cat_bancos',
      'cat_ncm',
      'cat_feriados',
      'cat_clima',
    ],
    kpis: ['ROAS', '每单成本', '平均客单价', '缺货率', '复购'],
    enrichment: [
      '邮编 → 运费 / 配送范围',
      'EAN → 快速登记商品',
      '汽配 / 二手车使用 FIPE',
      '以美元定价时使用汇率',
      '用于 NF-e 的 NCM',
    ],
  },
  {
    id: 'imobiliaria',
    name: '房产中介 · 经纪人',
    color: '#06b6d4',
    promise: '房源广告 → 资格筛选 → 看房 → 提案 → 成交',
    tracking: [
      'Meta Ads（房源轮播）',
      'Google Ads（街区 + “出租/出售”）',
      '房产门户（ZAP/VivaReal），带 UTM',
      '房源牌 → 二维码 / 链接 /r/',
      '合作经纪人转介绍',
    ],
    stages: ['线索', '资格筛选（街区/价位）', '看房', '提案 / 租赁提案', '已成交'],
    modules: ['tracking', 'customers', 'inbox', 'kanban', 'catalog', 'meetings', 'cash'],
    apis: ['cat_cep', 'cat_viacep', 'cat_geo', 'cat_ibge_municipios', 'cat_ddd', 'cat_feriados', 'cat_clima', 'cat_cnpj', 'cat_bcb_selic'],
    kpis: ['各街区 CPL', '每周看房次数', '看房→提案转化率', '客单价 / 佣金'],
    enrichment: [
      '房源与线索的邮编/地理坐标',
      '档案中的 IBGE 市镇',
      '看房当天天气',
      '开发商 / 合作中介的统一社会信用代码',
      '以 SELIC 作为融资背景',
    ],
  },
  {
    id: 'infoprodutor',
    name: '知识付费 · 咨询辅导',
    color: '#a855f7',
    promise: '广告 → 时机筛选 → 合适的产品 → 通话 → 付款 → 班期',
    tracking: [
      'Meta Ads（VSL / 引流资料）',
      'YouTube / Google Ads',
      '自然流量（主页、快拍、直播）',
      '分销（utm_content=afiliado_id）',
      '邮件列表 → 带 ZF 代码的 WhatsApp',
    ],
    stages: ['线索', '培育 / 诊断', '报价', '已预约通话', '学员 / 已成交'],
    modules: ['tracking', 'customers', 'inbox', 'kanban', 'catalog', 'meetings', 'cash', 'workflow'],
    apis: ['cat_cambio', 'cat_taxas', 'cat_feriados', 'cat_ddd', 'cat_cep', 'cat_webhook', 'cat_github'],
    kpis: ['CPL', '通话到访率', '通话→成交转化率', '各创意 ROAS', '班期 LTV'],
    enrichment: [
      '用区号划分区域班期',
      '直播日历避开节假日',
      '结账 / 会员区 Webhook',
      '销售国际辅导时使用汇率',
    ],
  },
];

export function getPlaybook(id) {
  return NICHE_PLAYBOOKS.find((p) => p.id === id) || null;
}

export function playbooksForBootstrap() {
  return NICHE_PLAYBOOKS.map((p) => ({
    ...p,
    moduleDetails: CRM_MODULES.filter((m) => p.modules.includes(m.id)),
  }));
}
