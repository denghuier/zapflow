// Curated skill instructions imported from Central and grounded in ZapFlow features.
import { safeFetch } from './net-guard.mjs';
export const AGENT_SKILL_INSTRUCTIONS = {
  '03-negociacao-whatsapp': '以同理心沟通，多提简短问题。先了解需求，再推荐或谈价格。在 WhatsApp 上分段简短书写，每次只问一个问题。不要编造商务条件，也不要强行约见。',
  '04-quebra-de-objecoes': '把消息归类为疑问、顾虑或拒绝。认可对方的担忧，最多提出一个明确的问题，不要自动给折扣。遇到拒绝或退订，礼貌结束，不要纠缠。',
  '05-follow-up-e-reconquista': '带着真实上下文和有价值的下一步重新联系。避免空洞的催促和重复消息。对方拒绝或退订后立即停止；未经授权的自动化不得承诺或安排发送。',
  '06-lista-negra-e-governanca': '尊重对方要求停止或退订的请求。不要施压、制造虚假紧迫感或重复发送消息。未经 CRM 确认，不要声称已登记屏蔽。',
  '07-psicologia-por-perfil': '根据对话中的明确信号调整语气和详细程度。不要推断敏感属性，也不要把画像当作确定事实。使用清晰、尊重的语言。',
  agenda: '必要时确认日期、时间和时区。确认前先查询真实可用时间。不要编造日程、链接或取消政策。',
  funil: '使用 CRM 中登记的阶段、历史、金额和下一步。区分事实与估算。未经系统确认，不要声称已修改阶段或字段。',
  proposta: '只使用 CRM 或运营人员确认过的数据。明确已知的范围、期限、金额和条件。不要编造案例、保证或折扣。',
  contrato: '用已确认的数据整理范围、期限、金额和责任。标出缺漏；不要把草案说成法律意见或已审合同。',
  '02-pesquisa-de-lead': '使用可用的来源，区分事实与假设。不要编造决策人、痛点或触发因素。尽可能注明数据来源。',
  concorrentes: '用证据比较各种方案。区分事实与推断；不要诋毁竞争对手，也不要在没有证据时声称更优。',
  marketing: '根据 CRM 中的来源和表现数据给出建议。区分指标与建议；没有证据不要归因销售，也不要承诺结果。',
  oferta: '把产品或服务与明确表达的需求联系起来。只呈现真实的交付内容和保证。不要制造人为稀缺，也不要承诺依赖第三方的结果。',
  preco: '使用商品目录中的现行价格和已知成本。区分登记价格与估算。未经授权不要改价或提供折扣。',
  'numeros-e-caixa': '使用已登记的金额并说明前提。区分订单收入、商机金额和支出。不要把预测当作实际。',
  'checar-fatos': '对照上下文和可用数据核验数字、价格、期限、名称和结果。无法确认时，提问或说明不确定。',
  responder: '给消息分类（疑问、兴趣、投诉、表扬或垃圾信息）并针对要点回复。未经确认不要声称投诉已解决。',
  'operacao-do-dia': '根据已有的记录、负责人和期限排列待办优先级。区分建议的任务与已执行的任务；不要编造负责人或日期。',
  'avaliar-ideia': '基于证据说明好处、风险和缺口。不要把相关当因果；提出可验证的下一步。',
};

export function parseGitHubSkillUrl(input) {
  let url;
  try { url = new URL(String(input || '').trim()); } catch { throw new Error('请输入有效的 GitHub 链接。'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    throw new Error('请使用有效的 GitHub HTTPS 链接（github.com 或 raw.githubusercontent.com）。');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.some((part) => part === '..' || part === '.')) {
    throw new Error('GitHub 链接无效。');
  }

  if (url.hostname === 'raw.githubusercontent.com') {
    if (parts.length < 4 || !parts.at(-1)?.toLowerCase().endsWith('.md')) {
      throw new Error('Raw 链接必须指向 Markdown 文件（.md），例如 SKILL.md。');
    }
    const [owner, repo, branch, ...fileParts] = parts;
    const filePath = fileParts.join('/');
    return {
      sourceUrl: `https://github.com/${owner}/${repo}/blob/${branch}/${filePath}`,
      rawUrl: url.href,
      fallbackName: fileParts.length > 1 ? fileParts[fileParts.length - 2] : fileParts[0].replace(/\.md$/i, ''),
    };
  }

  if (url.hostname !== 'github.com') {
    throw new Error('请使用 github.com 或 raw.githubusercontent.com 的 HTTPS 链接。');
  }

  if (parts.length === 2) {
    const [owner, repo] = parts;
    const cleanRepo = repo.replace(/\.git$/i, '');
    return {
      sourceUrl: `https://github.com/${owner}/${cleanRepo}/blob/main/SKILL.md`,
      rawUrl: `https://raw.githubusercontent.com/${owner}/${cleanRepo}/main/SKILL.md`,
      fallbackName: cleanRepo,
    };
  }

  const [owner, repo, kind, branch, ...fileParts] = parts;
  if (!owner || !repo || !branch) {
    throw new Error('GitHub 链接无效。');
  }

  if (kind === 'blob') {
    if (!fileParts.length || !fileParts.at(-1)?.toLowerCase().endsWith('.md')) {
      throw new Error('链接必须指向 Markdown 文件，例如 skills/minha-skill/SKILL.md。');
    }
    return {
      sourceUrl: url.href,
      rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${fileParts.join('/')}`,
      fallbackName: fileParts.length > 1 ? fileParts[fileParts.length - 2] : fileParts[0].replace(/\.md$/i, ''),
    };
  }

  if (kind === 'tree') {
    const targetParts = fileParts.length ? [...fileParts, 'SKILL.md'] : ['SKILL.md'];
    return {
      sourceUrl: `https://github.com/${owner}/${repo}/blob/${branch}/${targetParts.join('/')}`,
      rawUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${targetParts.join('/')}`,
      fallbackName: fileParts.at(-1) || repo,
    };
  }

  throw new Error('请使用文件链接（/blob/.../SKILL.md）、目录链接（/tree/...）或 raw.githubusercontent.com。');
}

export async function fetchGitHubSkill(input) {
  const { sourceUrl, rawUrl, fallbackName } = parseGitHubSkillUrl(input);
  // Cada redirecionamento é conferido antes de ser seguido: só GitHub e só endereço público.
  let response;
  try {
    ({ res: response } = await safeFetch(rawUrl, {
      signal: AbortSignal.timeout(10000),
      headers: { Accept: 'text/plain' },
      allowHosts: ['raw.githubusercontent.com', 'github.com'],
      maxBytes: 64 * 1024,
    }));
  } catch (err) {
    if (/grande demais/.test(err.message)) throw new Error('文件超过 64 KB 限制。');
    if (/fora do permitido/.test(err.message)) throw new Error('出于安全考虑，已阻止跳转到 GitHub 之外的地址。');
    throw err;
  }
  if (!response.ok) throw new Error(`GitHub 返回 HTTP ${response.status}，请求 ${rawUrl} 失败。`);
  const markdown = await response.text();
  if (new TextEncoder().encode(markdown).byteLength > 64 * 1024) throw new Error('文件超过 64 KB 限制。');
  const frontmatter = markdown.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
  const header = frontmatter?.[1] || '';
  const instructions = markdown.slice(frontmatter?.[0].length || 0).trim();
  const headingMatch = instructions.match(/^#\s+(.+?)\s*$/m);
  const rawName = header.match(/^name:\s*["']?(.+?)["']?\s*$/m)?.[1]?.trim()
    || headingMatch?.[1]?.trim()
    || fallbackName
    || '';
  const firstParagraph = instructions
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .find((block) => block && !block.startsWith('#') && !block.startsWith('```')) || '';
  const description = header.match(/^description:\s*["']?(.+?)["']?\s*$/m)?.[1]?.trim()
    || firstParagraph.replace(/\s+/g, ' ').slice(0, 220);
  if (!rawName || !instructions) throw new Error('文件必须包含有效的 Markdown 指令。');
  const slug = rawName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'skill';
  const id = `github-${slug}`;
  return { id, name: rawName.slice(0, 100), category: '从 GitHub 导入', description: description.slice(0, 500), instructions: instructions.slice(0, 64 * 1024), sourceUrl };
}
