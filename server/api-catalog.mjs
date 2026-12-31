// Biblioteca universal de APIs públicas reais do Brasil & Mundo (sem custo de chave) + DataJud CNJ oficial + Webhook custom
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTRA_API_CATALOG, EXTRA_API_META } from './api-catalog-extra.mjs';

const __catalogDir = path.dirname(fileURLToPath(import.meta.url));
const AUDIT_REPORT_FILE = path.resolve(__catalogDir, '..', 'data', 'api-audit-report.json');
let _catalogAuditMemo = { mtimeMs: 0, byId: new Map(), checkedAt: null, summary: null };

export function getPublicApiAuditSummary() {
  try {
    if (!fs.existsSync(AUDIT_REPORT_FILE)) return _catalogAuditMemo;
    const st = fs.statSync(AUDIT_REPORT_FILE);
    if (st.mtimeMs === _catalogAuditMemo.mtimeMs) return _catalogAuditMemo;
    const raw = JSON.parse(fs.readFileSync(AUDIT_REPORT_FILE, 'utf8'));
    const byId = new Map();
    for (const r of raw.results || []) byId.set(r.id, r);
    _catalogAuditMemo = {
      mtimeMs: st.mtimeMs,
      byId,
      checkedAt: raw.checkedAt || null,
      summary: raw.summary || null,
    };
  } catch {
    /* ignore */
  }
  return _catalogAuditMemo;
}

const DATAJUD_PUBLIC_HEADERS = {
  Authorization: 'APIKey cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==',
  'Content-Type': 'application/json',
};

const DATAJUD_QUERY_TEMPLATE = '{"size":3,"query":{"match":{"numeroProcesso":"{{input}}"}}}';

export const PUBLIC_API_CATALOG = [
  // === JURÍDICO (CNJ DATAJUD OFICIAL COM CHAVE PÚBLICA) ===
  {
    id: 'cat_datajud_tjsp',
    name: 'CNJ DataJud · TJSP（圣保罗州法院）',
    category: '法律',
    method: 'POST',
    url: 'https://api-publica.datajud.cnj.jus.br/api_publica_tjsp/_search',
    headers: DATAJUD_PUBLIC_HEADERS,
    bodyTemplate: '{"size":2,"query":{"match_all":{}}}',
    sampleInput: '',
    stable: false,
    description: 'CNJ 官方 API — 不稳定：经常超时或返回 HTTP 429（限流）。这不是 ZapFlow 的故障。',
  },
  {
    id: 'cat_datajud_trf1',
    name: 'CNJ DataJud · TRF1（联邦法院）',
    category: '法律',
    method: 'POST',
    url: 'https://api-publica.datajud.cnj.jus.br/api_publica_trf1/_search',
    headers: DATAJUD_PUBLIC_HEADERS,
    bodyTemplate: DATAJUD_QUERY_TEMPLATE,
    sampleInput: '00008323520184013202',
    stable: false,
    description: '按 CNJ 编号在 TRF1 查询案件。CNJ 服务器经常拒绝突发请求（429）。',
  },
  {
    id: 'cat_datajud_tst',
    name: 'CNJ DataJud · TST（劳动法院）',
    category: '法律',
    method: 'POST',
    url: 'https://api-publica.datajud.cnj.jus.br/api_publica_tst/_search',
    headers: DATAJUD_PUBLIC_HEADERS,
    bodyTemplate: '{"size":2,"query":{"match_all":{}}}',
    sampleInput: '',
    stable: false,
    description: '通过 DataJud 查询 TST 劳动争议。与 CNJ 公共集群一样不稳定。',
  },
  {
    id: 'cat_datajud_stj',
    name: 'CNJ DataJud · STJ（高等法院）',
    category: '法律',
    method: 'POST',
    url: 'https://api-publica.datajud.cnj.jus.br/api_publica_stj/_search',
    headers: DATAJUD_PUBLIC_HEADERS,
    bodyTemplate: '{"size":2,"query":{"match_all":{}}}',
    sampleInput: '',
    stable: false,
    description: '通过 DataJud 查询 STJ。可能因 CNJ 限流而失败。',
  },

  // === EMPRESAS & FISCAL ===
  {
    id: 'cat_cnpj',
    name: 'BrasilAPI · 统一社会信用代码查询',
    category: '企业与税务',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/cnpj/v1/{{input}}',
    sampleInput: '19131243000197',
    description: '查询巴西企业的名称、登记状态、股东结构（QSA）、地址和 CNAE。',
  },
  {
    id: 'cat_receitaws',
    name: 'ReceitaWS · 统一社会信用代码查询（备用）',
    category: '企业与税务',
    method: 'GET',
    url: 'https://receitaws.com.br/v1/cnpj/{{input}}',
    sampleInput: '27865757000102',
    description: '免费的替代数据源，可查询企业登记信息、次要经营活动和注册资本。',
  },
  {
    id: 'cat_ncm',
    name: 'BrasilAPI · NCM 税则表（财税）',
    category: '企业与税务',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/ncm/v1?search={{input}}',
    sampleInput: 'computador',
    description: '按关键词或代码搜索南方共同市场官方 NCM 编码，用于开具 NF-e。',
  },
  {
    id: 'cat_cnae',
    name: 'IBGE · CNAE 查询（经济活动）',
    category: '企业与税务',
    method: 'GET',
    url: 'https://servicodados.ibge.gov.br/api/v2/cnae/classes/{{input}}',
    sampleInput: '62015',
    description: '直接从 IBGE 获取 CNAE 编码的官方说明与分类。',
  },
  {
    id: 'cat_cvm',
    name: 'BrasilAPI · CVM 注册券商',
    category: '企业与税务',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/cvm/corretoras/v1',
    sampleInput: '',
    description: '巴西证券委员会登记的官方证券公司列表。',
  },

  // === ENDEREÇOS & FRETE ===
  {
    id: 'cat_cep',
    name: 'BrasilAPI · 邮编查询 v2（含坐标）',
    category: '地址与物流',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/cep/v2/{{input}}',
    sampleInput: '01310100',
    description: '完整地址 + 经纬度，用于计算配送、上门服务或区域覆盖。',
  },
  {
    id: 'cat_viacep',
    name: 'ViaCEP · 经典邮编查询',
    category: '地址与物流',
    method: 'GET',
    url: 'https://viacep.com.br/ws/{{input}}/json/',
    sampleInput: '01001000',
    description: '按邮编返回街道、街区、城市、州、IBGE 代码和 SIAFI。',
  },
  {
    id: 'cat_ddd',
    name: 'BrasilAPI · 区号查询（按地区列出城市）',
    category: '地址与物流',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/ddd/v1/{{input}}',
    sampleInput: '11',
    description: '识别客户 WhatsApp 区号对应的州及覆盖的所有城市。',
  },
  {
    id: 'cat_ibge_estados',
    name: 'IBGE · 巴西各州',
    category: '地址与物流',
    method: 'GET',
    url: 'https://servicodados.ibge.gov.br/api/v1/localidades/estados',
    sampleInput: '',
    description: '27 个联邦单位的官方列表，含缩写、地区与 IBGE 代码。',
  },
  {
    id: 'cat_ibge_municipios',
    name: 'IBGE · 按州查询市镇（UF）',
    category: '地址与物流',
    method: 'GET',
    url: 'https://servicodados.ibge.gov.br/api/v1/localidades/estados/{{input}}/municipios',
    sampleInput: 'SP',
    description: '按州缩写列出巴西任一州的全部官方市镇（例如：SP、RJ、MG）。',
  },
  {
    id: 'cat_geo',
    name: 'OpenStreetMap · 地址地理编码',
    category: '地址与物流',
    method: 'GET',
    url: 'https://nominatim.openstreetmap.org/search?format=json&limit=2&q={{input}}',
    sampleInput: 'Avenida Paulista, Sao Paulo',
    description: '将任意地址或地标转换为地理坐标。',
  },

  // === FINANCEIRO & BANCO CENTRAL ===
  {
    id: 'cat_taxas',
    name: 'BrasilAPI · SELIC / CDI / IPCA 利率',
    category: '财务',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/taxas/v1',
    sampleInput: '',
    description: '更新的央行官方指标，用于财务测算和合同。',
  },
  {
    id: 'cat_bcb_selic',
    name: '巴西央行（BCB）· SELIC 日利率（SGS 11）',
    category: '财务',
    method: 'GET',
    url: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados/ultimos/5?formato=json',
    sampleInput: '',
    description: '直接来自央行时间序列系统的最新 SELIC 日利率。',
  },
  {
    id: 'cat_bcb_ipca',
    name: '巴西央行（BCB）· IPCA 月度通胀（SGS 433）',
    category: '财务',
    method: 'GET',
    url: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados/ultimos/6?formato=json',
    sampleInput: '',
    description: '直接来自央行的官方通胀数据（IPCA 月度），用于合同与租金调整。',
  },
  {
    id: 'cat_bcb_ptax',
    name: '巴西央行（BCB）· PTAX 官方货币',
    category: '财务',
    method: 'GET',
    url: 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/Moedas?$top=20&$format=json',
    sampleInput: '',
    description: '央行 PTAX 汇率支持的官方货币列表（Olinda API）。',
  },
  {
    id: 'cat_cambio',
    name: 'AwesomeAPI · 美元、欧元与 BTC 汇率',
    category: '财务',
    method: 'GET',
    url: 'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,BTC-BRL',
    sampleInput: '',
    description: '实时汇率，适用于进口、旅游、咨询及美元定价。',
  },
  {
    id: 'cat_pix_participantes',
    name: 'BrasilAPI · 收款码官方参与机构',
    category: '财务',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/pix/v1/participants',
    sampleInput: '',
    description: '央行授权参与收款码体系的全部银行和金融科技公司及其 ISPB。',
  },
  {
    id: 'cat_bancos',
    name: 'BrasilAPI · 按 COMPE 代码查询银行',
    category: '财务',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/banks/v1/{{input}}',
    sampleInput: '260',
    description: '按代码识别任意巴西银行机构（例如：260 Nubank、341 Itaú、001 BB）。',
  },

  // === GOVERNO, LICITAÇÕES & LEGISLATIVO ===
  {
    id: 'cat_pncp',
    name: 'PNCP · 招投标与政府采购',
    category: '政府与招投标',
    method: 'GET',
    url: 'https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao?dataInicial=20250102&dataFinal=20250102&codigoModalidadeContratacao=6&pagina=1&tamanhoPagina=10',
    sampleInput: '',
    stable: false,
    description: '查询国家政府采购门户发布的招标公告和电子竞价（政府服务器可能不稳定）。',
  },
  {
    id: 'cat_camara_deputados',
    name: '众议院 · 在任议员',
    category: '政府与招投标',
    method: 'GET',
    url: 'https://dadosabertos.camara.leg.br/api/v2/deputados?itens=5&ordem=ASC&ordenarPor=nome',
    sampleInput: '',
    description: '在任联邦议员的官方开放数据，含党派、州和办公室。',
  },
  {
    id: 'cat_camara_pls',
    name: '众议院 · 法案（PL）',
    category: '政府与招投标',
    method: 'GET',
    url: 'https://dadosabertos.camara.leg.br/api/v2/proposicoes?siglaTipo=PL&itens=5',
    sampleInput: '',
    description: '跟进众议院近期审议中的法案。',
  },
  {
    id: 'cat_senado',
    name: '参议院 · 在任参议员',
    category: '政府与招投标',
    method: 'GET',
    url: 'https://legis.senado.leg.br/dadosabertos/senador/lista/atual.json',
    sampleInput: '',
    description: '在任联邦参议员及其党团的官方 JSON 列表。',
  },
  {
    id: 'cat_ibge_nomes',
    name: 'IBGE · 巴西姓名频率',
    category: '政府与招投标',
    method: 'GET',
    url: 'https://servicodados.ibge.gov.br/api/v2/censos/nomes/{{input}}',
    sampleInput: 'matheus',
    description: 'IBGE 官方人口普查统计：巴西各年代姓名出现频率。',
  },

  // === VEÍCULOS & SEGUROS ===
  {
    id: 'cat_fipe',
    name: 'BrasilAPI · FIPE 价格表（汽车）',
    category: '车辆与保险',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/fipe/marcas/v1/carros',
    sampleInput: '',
    description: 'FIPE 价格表的官方品牌与参考价列表，供经销商、修理厂和保险公司使用。',
  },
  {
    id: 'cat_fipe_motos',
    name: 'BrasilAPI · FIPE 价格表（摩托车）',
    category: '车辆与保险',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/fipe/marcas/v1/motos',
    sampleInput: '',
    description: 'FIPE 价格表中的官方摩托车品牌列表。',
  },
  {
    id: 'cat_fipe_caminhoes',
    name: 'BrasilAPI · FIPE 价格表（卡车）',
    category: '车辆与保险',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/fipe/marcas/v1/caminhoes',
    sampleInput: '',
    description: 'FIPE 价格表中的官方卡车和重型商用车品牌列表。',
  },

  // === AGENDA, CLIMA & OPERAÇÃO ===
  {
    id: 'cat_feriados',
    name: 'BrasilAPI · 全国节假日',
    category: '日程与运营',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/feriados/v1/{{input}}',
    sampleInput: '2026',
    description: '避免在全国节假日安排会议、配送或上门服务。',
  },
  {
    id: 'cat_cptec',
    name: 'BrasilAPI · CPTEC/INPE 城市（气象）',
    category: '日程与运营',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/cptec/v1/cidade/{{input}}',
    sampleInput: 'Sao Paulo',
    description: '在 CPTEC/INPE 中查询巴西城市的官方代码，用于天气预报和海浪预报。',
  },
  {
    id: 'cat_clima',
    name: 'Open-Meteo · 实时天气预报',
    category: '日程与运营',
    method: 'GET',
    url: 'https://api.open-meteo.com/v1/forecast?latitude=-23.55&longitude=-46.63&current_weather=true',
    sampleInput: '',
    description: '当前气温与天气，适用于物流、户外活动、施工和农业。',
  },

  // === PRODUTOS & VAREJO ===
  {
    id: 'cat_isbn',
    name: 'BrasilAPI · 按 ISBN 查询图书',
    category: '商品与零售',
    method: 'GET',
    url: 'https://brasilapi.com.br/api/isbn/v1/{{input}}',
    sampleInput: '9788545702870',
    description: '按 ISBN 返回巴西图书的书名、作者、出版社、简介和页数。',
  },
  {
    id: 'cat_ean',
    name: 'Open Food Facts · 条形码（EAN）',
    category: '商品与零售',
    method: 'GET',
    url: 'https://world.openfoodfacts.org/api/v2/product/{{input}}.json',
    sampleInput: '7894900011517',
    description: '按条形码返回任意商品的名称、品牌、营养成分表和配料。',
  },

  // === TECH, WEB & AUTOMAÇÃO ===
  {
    id: 'cat_registrobr',
    name: 'RDAP Registro.br · 检查 .com.br 域名',
    category: '科技与网络',
    method: 'GET',
    url: 'https://rdap.registro.br/domain/{{input}}',
    sampleInput: 'google.com.br',
    description: 'Registro.br 官方查询，用于核实 .br 域名的持有人、状态和可用性。',
  },
  {
    id: 'cat_github',
    name: 'GitHub · 开发者公开资料',
    category: '科技与网络',
    method: 'GET',
    url: 'https://api.github.com/users/{{input}}',
    sampleInput: 'matheusmongarde',
    description: '查询简介、公开仓库和关注者，用于招聘与技术线索拓展。',
  },
  {
    id: 'cat_webhook',
    name: 'Webhook Universal (n8n / Make / ERP)',
    category: '自动化',
    method: 'POST',
    url: 'https://httpbin.org/post',
    bodyTemplate: '{"evento":"zapflow_teste","payload":"{{input}}"}',
    sampleInput: 'teste',
    stable: true,
    description: '通过 httpbin.org 的实时演示。实际连接时，请将 URL 替换为您的 n8n/Make/ERP webhook。',
  },

  ...EXTRA_API_CATALOG,
];

/** Onde cada API encaixa no CRM (nicho + módulo + frase de uso). */
const API_CRM_META = {
  ...EXTRA_API_META,
  cat_datajud_tjsp: { niches: ['advogado'], modules: ['inbox', 'kanban', 'customers'], crmUse: '在客户档案和对话中查看案件进展（TJSP）。' },
  cat_datajud_trf1: { niches: ['advogado'], modules: ['inbox', 'kanban', 'customers'], crmUse: '在法律分诊中查询联邦案件。' },
  cat_datajud_tst: { niches: ['advogado'], modules: ['inbox', 'kanban', 'customers'], crmUse: '劳动争议：将最新进展写入档案。' },
  cat_datajud_stj: { niches: ['advogado'], modules: ['inbox', 'kanban', 'customers'], crmUse: '与该线索相关的 STJ 上诉案件。' },
  cat_cnpj: { niches: ['advogado', 'agencia', 'loja', 'imobiliaria'], modules: ['customers', 'inbox', 'kanban'], crmUse: '完善企业客户档案：名称、CNAE、登记状态。' },
  cat_receitaws: { niches: ['advogado', 'agencia', 'loja'], modules: ['customers', 'inbox'], crmUse: 'BrasilAPI 故障时的统一社会信用代码备用查询。' },
  cat_ncm: { niches: ['loja'], modules: ['catalog', 'cash'], crmUse: '商品的 NCM 编码，用于开具 NF-e。' },
  cat_cnae: { niches: ['agencia', 'advogado', 'loja'], modules: ['customers'], crmUse: '对企业客户的经济活动进行分类。' },
  cat_cvm: { niches: ['agencia', 'infoprodutor'], modules: ['customers'], crmUse: '在金融线索中核实券商。' },
  cat_cep: { niches: ['loja', 'imobiliaria', 'nutricionista', 'agencia', 'advogado', 'infoprodutor'], modules: ['customers', 'catalog', 'meetings'], crmUse: '地址 + 坐标：运费、拜访、覆盖范围。' },
  cat_viacep: { niches: ['loja', 'imobiliaria'], modules: ['customers', 'catalog'], crmUse: '客户登记与运费中的经典邮编查询。' },
  cat_ddd: { niches: ['loja', 'nutricionista', 'imobiliaria', 'infoprodutor', 'advogado'], modules: ['customers', 'tracking'], crmUse: 'WhatsApp 所属地区 → 广告投放分群。' },
  cat_ibge_estados: { niches: ['imobiliaria', 'loja', 'agencia'], modules: ['customers', 'tracking'], crmUse: '客户池和广告投放的地理筛选。' },
  cat_ibge_municipios: { niches: ['imobiliaria', 'loja'], modules: ['customers', 'catalog'], crmUse: '客户档案和房源中的按州市镇查询。' },
  cat_geo: { niches: ['imobiliaria', 'agencia', 'loja'], modules: ['customers', 'meetings', 'catalog'], crmUse: '用于拜访路线和地图的经纬度。' },
  cat_taxas: { niches: ['advogado', 'imobiliaria', 'infoprodutor', 'agencia'], modules: ['cash', 'kanban'], crmUse: '提案和合同中的 SELIC/CDI/IPCA 利率。' },
  cat_bcb_selic: { niches: ['imobiliaria', 'advogado', 'infoprodutor'], modules: ['cash', 'kanban'], crmUse: '融资 / 服务费的参考背景。' },
  cat_bcb_ipca: { niches: ['advogado', 'agencia', 'imobiliaria'], modules: ['cash'], crmUse: '合同与租金调整。' },
  cat_bcb_ptax: { niches: ['loja', 'agencia'], modules: ['cash', 'catalog'], crmUse: '用于定价的官方货币。' },
  cat_cambio: { niches: ['loja', 'infoprodutor', 'agencia', 'nutricionista'], modules: ['cash', 'catalog'], crmUse: '报价中的实时美元/欧元/BTC 汇率。' },
  cat_pix_participantes: { niches: ['loja', 'agencia', 'infoprodutor'], modules: ['cash', 'customers'], crmUse: '核实客户/供应商的收款银行。' },
  cat_bancos: { niches: ['loja', 'agencia', 'infoprodutor'], modules: ['cash', 'customers'], crmUse: '通过 COMPE 代码识别银行。' },
  cat_pncp: { niches: ['agencia', 'advogado'], modules: ['kanban', 'customers'], crmUse: '政府采购作为 B2G 线索来源。' },
  cat_camara_deputados: { niches: ['agencia', 'advogado'], modules: ['tracking', 'kanban'], crmUse: '政治背景 / 机构关系。' },
  cat_camara_pls: { niches: ['advogado', 'agencia'], modules: ['kanban'], crmUse: '跟进与客户行业相关的法案。' },
  cat_senado: { niches: ['advogado', 'agencia'], modules: ['kanban'], crmUse: '机构关系图谱（党团）。' },
  cat_ibge_nomes: { niches: ['infoprodutor', 'agencia'], modules: ['customers', 'tracking'], crmUse: '趣味数据 / 文案个性化。' },
  cat_fipe: { niches: ['loja'], modules: ['catalog', 'kanban', 'inbox'], crmUse: '报价单中的汽车价格表。' },
  cat_fipe_motos: { niches: ['loja'], modules: ['catalog', 'inbox'], crmUse: '报价单中的摩托车价格表。' },
  cat_fipe_caminhoes: { niches: ['loja', 'agencia'], modules: ['catalog', 'inbox'], crmUse: '车队/修理厂的重型车辆价格表。' },
  cat_feriados: { niches: ['nutricionista', 'imobiliaria', 'agencia', 'loja', 'advogado', 'infoprodutor'], modules: ['meetings', 'workflow'], crmUse: '避免在节假日安排日程和投放广告。' },
  cat_cptec: { niches: ['imobiliaria', 'loja', 'nutricionista'], modules: ['meetings', 'catalog'], crmUse: '用于运营天气的 CPTEC 城市代码。' },
  cat_clima: { niches: ['imobiliaria', 'loja', 'nutricionista'], modules: ['meetings', 'kanban'], crmUse: '拜访日 / 外部配送的天气。' },
  cat_isbn: { niches: ['loja', 'infoprodutor'], modules: ['catalog'], crmUse: '按 ISBN 登记图书/印刷课程。' },
  cat_ean: { niches: ['loja', 'nutricionista'], modules: ['catalog', 'inbox'], crmUse: '条形码 → 对话中的商品。' },
  cat_registrobr: { niches: ['agencia'], modules: ['customers', 'kanban', 'inbox'], crmUse: '在审计中检查线索的 .br 域名。' },
  cat_github: { niches: ['agencia', 'infoprodutor'], modules: ['customers', 'inbox'], crmUse: '线索的技术资料 / 招聘。' },
  cat_webhook: { niches: ['agencia', 'loja', 'infoprodutor'], modules: ['workflow', 'cash', 'customers'], crmUse: '成交时触发 n8n/Make/ERP。' },
};

const MODULE_LABEL = {
  tracking: '追踪',
  customers: '客户',
  kanban: '销售漏斗',
  inbox: '对话',
  catalog: '商品目录',
  meetings: '日程',
  cash: '财务',
  workflow: '流程图',
  agents: '智能体',
};

const NICHE_LABEL = {
  advogado: '法律',
  nutricionista: '诊所/营养',
  agencia: '代理公司',
  loja: '零售门店',
  imobiliaria: '房产中介',
  infoprodutor: '知识付费',
};

export function enrichApiCatalog(catalog = PUBLIC_API_CATALOG) {
  const audit = getPublicApiAuditSummary();
  return catalog.map((item) => {
    const meta = API_CRM_META[item.id] || {
      niches: ['agencia'],
      modules: ['agents'],
      crmUse: item.description,
    };
    const rep = audit.byId.get(item.id);
    const healthStatus = rep
      ? rep.ok
        ? 'verified'
        : rep.classification || 'unavailable'
      : item.stable === false
        ? 'degraded'
        : 'unverified';
    return {
      ...item,
      niches: meta.niches,
      modules: meta.modules,
      crmUse: meta.crmUse,
      nicheLabels: meta.niches.map((n) => NICHE_LABEL[n] || n),
      moduleLabels: meta.modules.map((m) => MODULE_LABEL[m] || m),
      healthStatus,
      lastCheckedAt: audit.checkedAt,
      lastCheckedMs: rep?.ms ?? null,
      validationNote: rep && !rep.ok ? rep.reason : '',
    };
  });
}
