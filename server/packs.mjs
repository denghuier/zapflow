import { safeFetch } from './net-guard.mjs';
import { primeiraTag, textoCurto } from './texto-seguro.mjs';
// Pacotes de Superpoderes por Nicho (Advogado DataJud CNJ, Nutri, Agência/Site, Loja/Estoque, Imobiliária, Infoprodutor)

export const NICHE_PACKS = [
  {
    id: 'advogado',
    name: '法律 · DataJud CNJ',
    tagline: '实时查询 CNJ 公共 API + 法律术语翻译 + 案件摘要',
    color: '#6366f1',
    tools: ['query_datajud_process', 'summarize_case'],
    sampleTrigger: '发送 CNJ 案号（例：0000832-35.2018.4.01.3202）',
  },
  {
    id: 'nutricionista',
    name: '营养师与诊所',
    tagline: '引导式问诊、BMI/BMR 计算、次卡套餐与自动复诊提醒',
    color: '#10b981',
    tools: ['nutri_assessment', 'schedule_return'],
    sampleTrigger: '计算 BMI/目标并推荐营养方案',
  },
  {
    id: 'agencia',
    name: '营销代理与建站销售',
    tagline: '实时审计线索网站（HTTPS、移动端、标题、CTA）+ 商务提案',
    color: '#f59e0b',
    tools: ['audit_lead_website', 'create_proposal'],
    sampleTrigger: '填写客户网址（例：https://example.com）',
  },
  {
    id: 'loja',
    name: '门店与实时库存',
    tagline: '实时查询真实库存、预留商品并在 WhatsApp 完成订单',
    color: '#ec4899',
    tools: ['check_stock', 'reserve_stock'],
    sampleTrigger: '查询商品目录中的商品是否有货并预留',
  },
  {
    id: 'imobiliaria',
    name: '房产中介与经纪人',
    tagline: '筛选购房/租房需求、区域、价格区间并预约看房',
    color: '#06b6d4',
    tools: ['qualify_property'],
    sampleTrigger: '从资料中提取区域、户型和价格区间',
  },
  {
    id: 'infoprodutor',
    name: '知识付费与教练辅导',
    tagline: '了解学员阶段，推荐合适产品并预约 Meet 通话',
    color: '#a855f7',
    tools: ['match_offer', 'schedule_meet'],
    sampleTrigger: '将线索引导至合适的辅导或课程',
  },
];

// Chave pública oficial divulgada pelo CNJ na documentação do DataJud:
// https://datajud-wiki.cnj.jus.br/api-publica/acesso
const DATAJUD_PUBLIC_KEY =
  'APIKey cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==';

const TRF_MAP = { '01': 'trf1', '02': 'trf2', '03': 'trf3', '04': 'trf4', '05': 'trf5', '06': 'trf6' };
const TJ_MAP = {
  '01': 'tjac', '02': 'tjal', '03': 'tjap', '04': 'tjam', '05': 'tjba', '06': 'tjce', '07': 'tjdft',
  '08': 'tjes', '09': 'tjgo', '10': 'tjma', '11': 'tjmt', '12': 'tjms', '13': 'tjmg', '14': 'tjpa',
  '15': 'tjpb', '16': 'tjpr', '17': 'tjpe', '18': 'tjpi', '19': 'tjrj', '20': 'tjrn', '21': 'tjrs',
  '22': 'tjro', '23': 'tjrr', '24': 'tjsc', '25': 'tjse', '26': 'tjsp', '27': 'tjto',
};

export function resolveDataJudAlias(cnjNumber) {
  const digits = String(cnjNumber || '').replace(/\D/g, '');
  if (digits.length !== 20) return null;
  const ramo = digits.slice(13, 14); // 4 = Federal, 5 = Trabalho, 8 = Estadual
  const trib = digits.slice(14, 16);
  if (ramo === '4' && TRF_MAP[trib]) return { alias: `api_publica_${TRF_MAP[trib]}`, tribunal: TRF_MAP[trib].toUpperCase(), digits };
  if (ramo === '5') return { alias: `api_publica_trt${Number(trib)}`, tribunal: `TRT${Number(trib)}`, digits };
  if (ramo === '8' && TJ_MAP[trib]) return { alias: `api_publica_${TJ_MAP[trib]}`, tribunal: TJ_MAP[trib].toUpperCase(), digits };
  return null;
}

export function translateLegalMove(moveName = '') {
  const m = moveName.toLowerCase();
  if (m.includes('conclus')) return '案件已提交法官审阅并作出裁定。';
  if (m.includes('juntada')) return '案件中新增了文件或诉状。';
  if (m.includes('intima')) return '法院发出正式通知，要求限期答辩。';
  if (m.includes('senten') || m.includes('julg')) return '法官已就请求公布裁定/判决。';
  if (m.includes('audi')) return '案件有与庭审相关的进展。';
  if (m.includes('alvar') || m.includes('exped')) return '法院出具了正式文书（如缴费单、公函或释放令）。';
  if (m.includes('arquiv')) return '案件已在法院结案或归档。';
  return `法院新增进展："${moveName}"。`;
}

export async function queryDataJudProcess(cnjNumber) {
  const info = resolveDataJudAlias(cnjNumber);
  if (!info) {
    return { ok: false, error: 'CNJ 案号无效，请输入 20 位数字（例：0000832-35.2018.4.01.3202）。' };
  }
  const url = `https://api-publica.datajud.cnj.jus.br/${info.alias}/_search`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: DATAJUD_PUBLIC_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: { match: { numeroProcesso: info.digits } },
      }),
    });
    if (!res.ok) {
      return { ok: false, tribunal: info.tribunal, error: `DataJud 返回 HTTP ${res.status}` };
    }
    const data = await res.json();
    const hit = data?.hits?.hits?.[0]?._source;
    if (!hit) {
      return {
        ok: false,
        tribunal: info.tribunal,
        error: '在 DataJud 公开数据中未找到该案件（可能是保密案件或尚未收录）。',
      };
    }
    const movimentos = Array.isArray(hit.movimentos)
      ? [...hit.movimentos]
          .sort((a, b) => String(b.dataHora || '').localeCompare(String(a.dataHora || '')))
          .slice(0, 5)
          .map((mv) => ({
            data: mv.dataHora,
            nome: mv.nome,
            traducao: translateLegalMove(mv.nome),
          }))
      : [];
    return {
      ok: true,
      tribunal: hit.tribunal || info.tribunal,
      numeroProcesso: hit.numeroProcesso,
      classe: hit.classe?.nome || '未提供',
      orgaoJulgador: hit.orgaoJulgador?.nome || '未提供',
      assuntos: (hit.assuntos || []).map((a) => a.nome).filter(Boolean).slice(0, 4),
      ultimaAtualizacao: hit.dataHoraUltimaAtualizacao,
      movimentos,
      resumoCliente: movimentos[0]
        ? `最近更新于 ${String(movimentos[0].data || '').slice(0, 10)}：${movimentos[0].traducao}`
        : '已找到案件，暂无公开进展记录。',
    };
  } catch (err) {
    return { ok: false, tribunal: info.tribunal, error: `查询 DataJud 失败：${err.message}` };
  }
}

export async function auditLeadWebsite(rawUrl) {
  let url = String(rawUrl || '').trim();
  if (!url) return { ok: false, error: '请提供要审计的网址。' };
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  const started = Date.now();
  try {
    // A URL pode vir de mensagem de cliente: só endereço público, conferindo cada redirecionamento.
    const { res, url: finalUrl } = await safeFetch(url, {
      headers: { 'User-Agent': 'ZapFlowOS-LeadAuditor/1.0' },
      signal: AbortSignal.timeout(8000),
      // Para ver título, viewport e link de WhatsApp, o começo da página basta.
      maxBytes: 512 * 1024,
    });
    const html = await res.text();
    const ms = Date.now() - started;
    // Leitura linear: a regex antiga travava o servidor com uma página de "<title>" sem fechar.
    const title = textoCurto(primeiraTag(html, 'title', { maiusculas: true })?.conteudo, 200);
    const hasViewport = /name=["']viewport["']/i.test(html);
    const hasHttps = finalUrl.startsWith('https://');
    const hasWhatsApp = /wa\.me|api\.whatsapp\.com|whatsapp/i.test(html);
    const hasMetaDesc = /name=["']description["']/i.test(html);
    const issues = [];
    if (!hasHttps) issues.push('未使用安全的 HTTPS');
    if (!hasViewport) issues.push('未针对移动端优化（缺少 viewport 元标签）');
    if (!hasWhatsApp) issues.push('缺少 WhatsApp 按钮或直达链接');
    if (!hasMetaDesc) issues.push('缺少 meta description（会损失 Google 点击）');
    if (ms > 2200) issues.push(`加载缓慢（${ms}ms）`);
    return {
      ok: true,
      url: finalUrl,
      status: res.status,
      loadMs: ms,
      title: title || '(无标题)',
      checks: { hasHttps, hasViewport, hasWhatsApp, hasMetaDesc },
      issues,
      pitchHook:
        issues.length > 0
          ? `我查看了网站（${finalUrl}），发现 ${issues.length} 个影响转化的问题：${issues.join('；')}。`
          : `网站（${finalUrl}）速度不错（${ms}ms），技术基础良好——我们可以聚焦于产品方案和 WhatsApp 销售漏斗。`,
    };
  } catch (err) {
    return { ok: false, url, error: `无法访问该网站：${err.message}` };
  }
}

export function runNutriAssessment({ pesoKg, alturaCm, objetivo = 'emagrecimento' }) {
  const peso = Number(pesoKg);
  const alturaM = Number(alturaCm) / 100;
  if (!peso || !alturaM || alturaM <= 0) {
    return { ok: false, error: '请输入有效的体重（kg）和身高（cm）。' };
  }
  const imc = Number((peso / (alturaM * alturaM)).toFixed(1));
  let faixa = '体重正常';
  if (imc < 18.5) faixa = '体重偏低';
  else if (imc >= 25 && imc < 30) faixa = '超重';
  else if (imc >= 30) faixa = '肥胖';
  return {
    ok: true,
    imc,
    faixa,
    objetivo,
    sugestaoWhatsApp: `已记录您的数据！您的初始 BMI 为 ${imc}（${faixa}），目标为 ${objetivo}。要制定贴合您作息的实际方案（不搞极端节食），建议先做初次评估，之后每季度随访。需要查看本周的空闲时段吗？`,
  };
}
