import crypto from 'node:crypto';
import { db, getSetting, uid } from './db.mjs';
import { generateProposalForContact } from './ai.mjs';
import { queryDataJudProcess, auditLeadWebsite } from './packs.mjs';
import { sendWhatsAppText } from './baileys.mjs';
import { moveKanbanCard } from './kanban.mjs';
import { createMeeting, getAvailability } from './google-calendar.mjs';
import { checkProductAvailability, listCatalogProducts } from './catalog-v3.mjs';
import { executarFerramentaV2, FERRAMENTAS_V2 } from './mcp-v2.mjs';

export const MCP_TOOLS = [
  {
    name: 'list_contacts',
    description: '列出 CRM 中的联系人和线索，包含销售漏斗阶段与商机金额。',
    inputSchema: { type: 'object', properties: { stage: { type: 'string' } } },
  },
  {
    name: 'get_contact_dossier',
    description: '读取联系人的完整动态档案及最近消息。',
    inputSchema: { type: 'object', properties: { contact_id: { type: 'string' } }, required: ['contact_id'] },
  },
  {
    name: 'send_whatsapp_message',
    description: '通过 WhatsApp 发送消息（已连接时经 Baileys）并记录到收件箱。',
    inputSchema: {
      type: 'object',
      properties: { contact_id: { type: 'string' }, text: { type: 'string' } },
      required: ['contact_id', 'text'],
    },
  },
  {
    name: 'move_pipeline_stage',
    description: '在销售漏斗看板中移动联系人（novo、qualificacao、proposta、reuniao、fechado）。',
    inputSchema: {
      type: 'object',
      properties: { contact_id: { type: 'string' }, stage: { type: 'string' } },
      required: ['contact_id', 'stage'],
    },
  },
  {
    name: 'list_products',
    description: '列出 CRM 中登记的商品、服务、价格与实时库存。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_proposal',
    description: '根据档案和商品目录为该联系人生成个性化商业提案。',
    inputSchema: {
      type: 'object',
      properties: { contact_id: { type: 'string' }, product_id: { type: 'string' } },
      required: ['contact_id'],
    },
  },
  {
    name: 'check_calendar_availability',
    description: '查询日程和 Google 日历中的可用时段（受智能体权限限制）。',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'YYYY-MM-DD' },
        duration_minutes: { type: 'number' },
      },
      required: ['date'],
    },
  },
  {
    name: 'schedule_meeting',
    description: '在日程中安排会议，并在已连接的 Google 日历中生成真实的 Google Meet 链接（遵循智能体权限）。',
    inputSchema: {
      type: 'object',
      properties: {
        contact_id: { type: 'string' },
        title: { type: 'string' },
        scheduled_at: { type: 'string' },
        duration_minutes: { type: 'number' },
        meet_url: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['contact_id', 'title', 'scheduled_at'],
    },
  },
  {
    name: 'query_datajud_process',
    description: '查询 DataJud 公共 API（CNJ）中的真实案件并翻译案件进展。',
    inputSchema: { type: 'object', properties: { cnj_number: { type: 'string' } }, required: ['cnj_number'] },
  },
  {
    name: 'audit_lead_website',
    description: '对线索网站进行快速技术审计，用于商务拓展。',
    inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  },
  ...FERRAMENTAS_V2,
];

export async function handleMcpRequest(req, res) {
  const token = String(getSetting('mcp_token', '') || '');
  const auth = String(req.headers.authorization || '');
  // Só pelo header: token na URL (?token=) fica gravado em log de proxy e no histórico.
  const provided = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const valid =
    token && Buffer.byteLength(provided) === Buffer.byteLength(token) && crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(token));

  if (!valid) {
    return res.status(401).json({
      jsonrpc: '2.0',
      id: req.body?.id ?? null,
      error: { code: -32001, message: 'MCP 令牌无效。请在“连接 → MCP”选项卡中复制令牌。' },
    });
  }

  const { id = null, method, params = {} } = req.body || {};

  if (method === 'initialize') {
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'zapflow-os-crm', version: '1.0.0' },
      },
    });
  }

  if (method === 'tools/list') {
    return res.json({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
  }

  if (method === 'tools/call') {
    const toolName = params.name;
    const args = params.arguments || {};
    try {
      let result;
      if (toolName === 'list_contacts') {
        result = args.stage
          ? db.prepare('SELECT * FROM contacts WHERE stage = ? ORDER BY last_message_at DESC').all(args.stage)
          : db.prepare('SELECT * FROM contacts ORDER BY last_message_at DESC').all();
      } else if (toolName === 'get_contact_dossier') {
        const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(args.contact_id);
        const messages = db.prepare('SELECT * FROM messages WHERE contact_id = ? ORDER BY created_at ASC').all(args.contact_id);
        result = { contact, dossier: contact ? JSON.parse(contact.dossier_json || '{}') : null, messages };
      } else if (toolName === 'send_whatsapp_message') {
        const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(args.contact_id);
        if (!contact) throw new Error('未找到联系人');
        const wa = await sendWhatsAppText(contact.phone, args.text);
        const now = new Date().toISOString();
        db.prepare('INSERT INTO messages (id, contact_id, sender, agent_name, body, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
          uid('msg'), contact.id, 'ai', '外部机器人（MCP）', args.text, JSON.stringify(wa), now
        );
        db.prepare('UPDATE contacts SET last_message_at = ? WHERE id = ?').run(now, contact.id);
        result = { ok: true, ...wa };
      } else if (toolName === 'move_pipeline_stage') {
        result = moveKanbanCard({
          board: 'commercial',
          entityId: args.contact_id,
          toStage: args.stage,
          actor: 'mcp',
        });
      } else if (toolName === 'list_products') {
        result = listCatalogProducts({ search: args.q || '', type: args.type || null, category: args.category || null });
      } else if (toolName === 'check_product_availability') {
        result = checkProductAvailability({ productId: args.product_id || null, query: args.query || '', quantity: Number(args.quantity) || 1 });
      } else if (toolName === 'create_proposal') {
        result = await generateProposalForContact(args.contact_id, args.product_id);
      } else if (toolName === 'check_calendar_availability') {
        result = await getAvailability({
          date: args.date,
          durationMinutes: args.duration_minutes || 30,
          actor: 'agent',
        });
      } else if (toolName === 'schedule_meeting') {
        result = await createMeeting(
          {
            contact_id: args.contact_id,
            title: args.title,
            scheduled_at: args.scheduled_at,
            duration_minutes: args.duration_minutes || 30,
            meet_url: args.meet_url || '',
            notes: args.notes || '通过 MCP 预约',
            attendees: args.attendees || [],
          },
          { actor: 'agent' }
        );
      } else if (toolName === 'query_datajud_process') {
        result = await queryDataJudProcess(args.cnj_number);
      } else if (toolName === 'audit_lead_website') {
        result = await auditLeadWebsite(args.url);
      } else if (FERRAMENTAS_V2.some((f) => f.name === toolName)) {
        result = await executarFerramentaV2(toolName, args);
      } else {
        throw new Error(`未知的 MCP 工具：${toolName}`);
      }

      return res.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] },
      });
    } catch (err) {
      return res.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err.message },
      });
    }
  }

  return res.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `不支持的方法：${method}` } });
}
