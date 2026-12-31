/**
 * Context Engine — snapshot real do CRM pra Consulta.
 * Sem inventar métrica: só o que está no SQLite.
 */
import { db } from '../db.mjs';

function fold(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function lines(...parts) {
  return parts.filter((p) => p != null && String(p).trim() !== '').join('\n');
}

function safeJson(raw, fallback = {}) {
  try {
    return JSON.parse(raw || '{}') || fallback;
  } catch {
    return fallback;
  }
}

function daysAgoIso(days) {
  const d = new Date(Date.now() - days * 86400000);
  return d.toISOString();
}

function parseDossier(row) {
  return safeJson(row?.dossier_json, {});
}

/** Contato completo + mensagens, pedidos, propostas, reuniões, origem. */
export function buildClientContext(contactId, { fullHistory = false } = {}) {
  if (!contactId) return null;
  const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(contactId);
  if (!contact) return null;

  const messages = db
    .prepare(
      `SELECT id, sender, agent_name, body, created_at FROM messages
       WHERE contact_id = ? ORDER BY created_at DESC ${fullHistory ? '' : 'LIMIT 40'}`
    )
    .all(contactId);

  const orders = db
    .prepare(
      `SELECT id, item_name, quantity, total_amount, op_stage, notes, created_at
       FROM orders WHERE contact_id = ? ORDER BY created_at DESC ${fullHistory ? '' : 'LIMIT 20'}`
    )
    .all(contactId);

  const proposals = db
    .prepare(
      `SELECT id, title, amount, status, created_at FROM proposals
       WHERE contact_id = ? ORDER BY created_at DESC ${fullHistory ? '' : 'LIMIT 10'}`
    )
    .all(contactId);

  const meetings = db
    .prepare(
      `SELECT id, title, scheduled_at, status, notes FROM meetings
       WHERE contact_id = ? ORDER BY scheduled_at DESC ${fullHistory ? '' : 'LIMIT 10'}`
    )
    .all(contactId);

  const clicks = db
    .prepare(
      `SELECT id, ref, source, medium, campaign, content, term, gclid, fbclid, created_at, attributed_at
       FROM tracking_clicks WHERE contact_id = ? ORDER BY created_at DESC ${fullHistory ? '' : 'LIMIT 10'}`
    )
    .all(contactId);

  const agentsTouched = [
    ...new Set(messages.map((m) => m.agent_name).filter(Boolean)),
  ];

  const revenue = orders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
  const lastMsg = messages[0] || null;
  const firstClientMsg = [...messages].reverse().find((m) => m.sender === 'client') || null;

  return {
    contact: {
      id: contact.id,
      name: contact.name,
      phone: contact.phone,
      email: contact.email || '',
      doc: contact.doc || '',
      stage: contact.stage,
      niche: contact.niche,
      dealValue: Number(contact.deal_value) || 0,
      city: contact.city || '',
      notes: contact.notes || '',
      lastMessageAt: contact.last_message_at || lastMsg?.created_at || null,
      createdAt: contact.created_at,
      origin: {
        source: contact.origin_source || '',
        medium: contact.origin_medium || '',
        campaign: contact.origin_campaign || '',
        content: contact.origin_content || '',
        term: contact.origin_term || '',
        gclid: contact.origin_gclid || '',
        ref: contact.origin_ref || '',
        at: contact.origin_at || '',
      },
      dossier: parseDossier(contact),
    },
    messages: messages.map((m) => ({
      id: m.id,
      sender: m.sender,
      agent: m.agent_name || '',
      body: m.body,
      at: m.created_at,
    })),
    orders,
    proposals,
    meetings,
    clicks,
    agentsTouched,
    revenue,
    firstAsk: firstClientMsg?.body || '',
    stats: {
      messageCount: messages.length,
      orderCount: orders.length,
      proposalCount: proposals.length,
      meetingCount: meetings.length,
    },
  };
}

/** Busca cliente por nome/fone/doc/campanha (LIKE). */
export function findContactsByQuery(query, limit = 8) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const like = `%${q}%`;
  const digits = q.replace(/\D/g, '');
  const rows = db
    .prepare(
      `SELECT id, name, phone, email, doc, stage, deal_value, last_message_at,
              origin_source, origin_medium, origin_campaign, city, notes
       FROM contacts
       WHERE name LIKE ? COLLATE NOCASE
          OR email LIKE ? COLLATE NOCASE
          OR notes LIKE ? COLLATE NOCASE
          OR origin_campaign LIKE ? COLLATE NOCASE
          OR (? != '' AND (phone LIKE ? OR REPLACE(REPLACE(REPLACE(doc,'.',''),'/',''),'-','') LIKE ?))
       ORDER BY COALESCE(last_message_at, created_at) DESC
       LIMIT ?`
    )
    .all(like, like, like, like, digits, `%${digits}%`, `%${digits}%`, limit);
  return rows;
}

/** Snapshot operacional agregado — só contagens reais. */
export function buildOpsSnapshot() {
  const byStage = db
    .prepare('SELECT stage, COUNT(*) AS c FROM contacts GROUP BY stage')
    .all();
  const totalContacts = byStage.reduce((s, r) => s + r.c, 0);
  const msgCount = db.prepare('SELECT COUNT(*) AS c FROM messages').get()?.c || 0;
  const orderCount = db.prepare('SELECT COUNT(*) AS c FROM orders').get()?.c || 0;
  const orderSum =
    db.prepare('SELECT COALESCE(SUM(total_amount),0) AS s FROM orders').get()?.s || 0;
  const stale = listStaleLeads(7, -1);
  const campaigns = topCampaigns(10);
  return {
    totalContacts,
    byStage: Object.fromEntries(byStage.map((r) => [r.stage, r.c])),
    msgCount,
    orderCount,
    orderSum,
    staleCount: stale.length,
    campaigns,
  };
}

export function listStaleLeads(days = 7, limit = 25) {
  const cutoff = daysAgoIso(days);
  return db
    .prepare(
      `SELECT id, name, phone, stage, deal_value, last_message_at, origin_campaign,
              origin_source
       FROM contacts
       WHERE stage NOT IN ('fechado','perdido')
         AND (
           (last_message_at IS NOT NULL AND last_message_at != '' AND last_message_at < ?)
           OR ((last_message_at IS NULL OR last_message_at = '') AND created_at < ?)
         )
       ORDER BY COALESCE(last_message_at, created_at) ASC
       LIMIT ?`
    )
    .all(cutoff, cutoff, limit);
}

export function topCampaigns(limit = 15) {
  const rows = db
    .prepare(
      `SELECT
         CASE WHEN origin_campaign IS NULL OR origin_campaign = '' THEN '(sem campanha)' ELSE origin_campaign END AS campaign,
         COUNT(*) AS leads,
         SUM(CASE WHEN stage = 'fechado' THEN 1 ELSE 0 END) AS won,
         SUM(CASE WHEN stage = 'fechado' THEN deal_value ELSE 0 END) AS deal_sum
       FROM contacts
       GROUP BY 1
       ORDER BY leads DESC
       LIMIT ?`
    )
    .all(limit);

  const orderByCampaign = db
    .prepare(
      `SELECT c.origin_campaign AS campaign, COALESCE(SUM(o.total_amount),0) AS revenue
       FROM orders o
       JOIN contacts c ON c.id = o.contact_id
       WHERE c.origin_campaign IS NOT NULL AND c.origin_campaign != ''
       GROUP BY c.origin_campaign`
    )
    .all();
  const revMap = new Map(orderByCampaign.map((r) => [r.campaign, r.revenue]));

  return rows.map((r) => ({
    campaign: r.campaign,
    leads: r.leads,
    won: r.won,
    dealSum: r.deal_sum,
    orderRevenue: revMap.get(r.campaign) || 0,
  }));
}

/** Quem comprou mais — por pedidos ou stage fechado. */
export function topBuyers(limit = 15) {
  const fromOrders = db
    .prepare(
      `SELECT c.id, c.name, c.stage, c.origin_campaign, c.origin_source,
              SUM(o.total_amount) AS revenue, COUNT(o.id) AS orders
       FROM orders o
       JOIN contacts c ON c.id = o.contact_id
       GROUP BY c.id
       ORDER BY revenue DESC
       LIMIT ?`
    )
    .all(limit);
  if (fromOrders.length) return fromOrders;

  return db
    .prepare(
      `SELECT id, name, stage, origin_campaign, origin_source, deal_value AS revenue, 0 AS orders
       FROM contacts WHERE stage = 'fechado' AND deal_value > 0
       ORDER BY deal_value DESC LIMIT ?`
    )
    .all(limit);
}

export function formatClientDossier(ctx) {
  if (!ctx?.contact) return '数据库中未找到该客户。';
  const c = ctx.contact;
  const o = c.origin;
  return lines(
    `**${c.name}** · ${c.stage}${c.niche && c.niche !== 'geral' ? ` · ${c.niche}` : ''}`,
    c.phone ? `WhatsApp：${c.phone}` : null,
    c.email ? `邮箱：${c.email}` : null,
    c.doc ? `证件：${c.doc}` : null,
    c.city ? `城市：${c.city}` : null,
    c.dealValue ? `商机：¥ ${c.dealValue.toFixed(2)}` : null,
    o.source || o.campaign
      ? `来源：${[o.source, o.medium, o.campaign].filter(Boolean).join(' / ') || '—'}`
      : '来源：未归属',
    o.ref ? `追踪引用：${o.ref}` : null,
    ctx.firstAsk ? `首次咨询：“${String(ctx.firstAsk).slice(0, 140)}”` : null,
    ctx.agentsTouched.length ? `智能体：${ctx.agentsTouched.join(', ')}` : null,
    ctx.stats.messageCount
      ? `对话：${ctx.stats.messageCount} 条消息 · 最后 ${c.lastMessageAt || '—'}`
      : '收件箱中暂无消息',
    ctx.orders.length
      ? `订单：${ctx.orders
          .slice(0, 5)
          .map((x) => `${x.item_name} ¥ ${Number(x.total_amount || 0).toFixed(0)} (${x.op_stage})`)
          .join(' · ')}`
      : null,
    ctx.revenue ? `订单收入：¥ ${ctx.revenue.toFixed(2)}` : null,
    ctx.proposals.length
      ? `提案：${ctx.proposals.map((p) => `${p.title} (${p.status})`).join(' · ')}`
      : null,
    ctx.meetings.length
      ? `日程：${ctx.meetings.map((m) => `${m.title} ${m.scheduled_at}`).join(' · ')}`
      : null,
    c.notes ? `备注：${String(c.notes).slice(0, 200)}` : null
  );
}

/**
 * Intents de inteligência CRM (SQL real).
 * Retorna payload no formato consultQuery ou null se não for pergunta de ops CRM.
 */
export function answerCrmIntel(question) {
  const raw = String(question || '').trim();
  if (!raw) return null;
  const l = fold(raw);

  const pack = (title, answer, extra = {}) => ({
    ok: true,
    title,
    answer,
    intent: 'crm_intel',
    sources: [{ name: 'CRM ZapFlow', note: 'sqlite' }],
    suggestions: extra.suggestions || [
      '未回复的线索',
      '转化最多的活动',
      '购买最多的客户',
    ],
    followUps: extra.followUps || [
      '7 天未回复的线索',
      '活动 x 购买者',
      '销售漏斗总览',
    ],
    ...extra,
  });

  // Visão geral / funil
  if (
    /\b(visao geral|visão geral|resumo do (crm|funil|pipeline)|como (esta|está) o funil|snapshot|painel (do )?crm)\b/.test(
      l
    ) ||
    /^(funil|pipeline|ops|operacao|operação)$/.test(l)
  ) {
    const snap = buildOpsSnapshot();
    const stages = Object.entries(snap.byStage)
      .map(([k, v]) => `· ${k}: ${v}`)
      .join('\n');
    return pack(
      'CRM · 总览',
      lines(
        `${snap.totalContacts} 个联系人`,
        stages || '·（无阶段）',
        `${snap.msgCount} 条消息 · ${snap.orderCount} 笔订单 · 订单合计 ¥ ${Number(snap.orderSum).toFixed(0)}`,
        snap.staleCount
          ? `${snap.staleCount} 个线索已停滞 7+ 天无回复`
          : '没有停滞 7+ 天的线索（依据 last_message_at）',
        snap.campaigns[0]
          ? `线索最多的活动：${snap.campaigns[0].campaign}（${snap.campaigns[0].leads}）`
          : '暂无归属活动'
      )
    );
  }

  // Leads sem resposta
  if (
    /\b(sem resposta|parad[oa]s?|esquecid|nao respond|não respond|sem retorno|ghost|abandonad)\b/.test(l) ||
    /\bleads?\b.*\b(7|sete)\s*dias\b/.test(l) ||
    /\b(7|sete)\s*dias\b.*\bleads?\b/.test(l)
  ) {
    const days = /\b(\d+)\s*dias?\b/.test(l) ? Number(l.match(/\b(\d+)\s*dias?\b/)[1]) : 7;
    const stale = listStaleLeads(days, 20);
    if (!stale.length) {
      return pack(
        `线索 · ${days} 天`,
        `没有最后消息/创建时间超过 ${days} 天的未关闭线索。`
      );
    }
    return pack(
      `未回复的线索 · ${days}d`,
      lines(
        `${stale.length} 个线索近期无进展：`,
        ...stale.map(
          (c) =>
            `· ${c.name} · ${c.stage} · 最后 ${c.last_message_at || '创建'} · ${c.origin_campaign || '无活动'}`
        )
      ),
      {
        entities: { kind: 'crm_list', name: '停滞线索', stale },
        data: { stale, days },
      }
    );
  }

  // Cruzamento explícito com agente/pedidos/mensagens → deixa o reasoner (não regex raso)
  if (
    /\bcampanha/.test(l) &&
    /\b(agente|pedido|mensagem|lia|cruz)/.test(l)
  ) {
    return null;
  }

  // Campanhas x conversão / quem trouxe compradores
  if (
    /\b(campanha|utm|origem|rastreamento|anuncio|anúncio|ads)\b/.test(l) &&
    /\b(compr|conver|melhor|trouxe|funcion|roi|resultado|ganh|fechad)\b/.test(l)
  ) {
    const camps = topCampaigns(12);
    const buyers = topBuyers(8);
    if (!camps.length && !buyers.length) {
      return pack('活动', '数据库中暂无来源/活动或订单数据。');
    }
    return pack(
      '活动 × 结果',
      lines(
        camps.length
          ? lines(
              '按已归属来源：',
              ...camps.map(
                (c) =>
                  `· ${c.campaign}：${c.leads} 个线索 · ${c.won} 个已成交 · 订单 ¥ ${Number(c.orderRevenue).toFixed(0)}`
              )
            )
          : null,
        buyers.length
          ? lines(
              '收入贡献最多（订单/已成交）：',
              ...buyers.map(
                (b) =>
                  `· ${b.name}：¥ ${Number(b.revenue).toFixed(0)}${b.origin_campaign ? ` · 活动 ${b.origin_campaign}` : ' · 无活动'}`
              )
            )
          : null
      ),
      { data: { campaigns: camps, buyers } }
    );
  }

  if (/\b(campanhas?|origens?|utm)\b/.test(l) && !/\b(cliente|lead|quem e|quem é)\b/.test(l)) {
    const camps = topCampaigns(15);
    if (!camps.length) return pack('活动', '联系人中未记录任何来源/活动。');
    return pack(
      '活动',
      lines(
        ...camps.map(
          (c) =>
            `· ${c.campaign}：${c.leads} 个线索 · ${c.won} 个已成交 · ¥ ${Number(c.orderRevenue || c.dealSum || 0).toFixed(0)}`
        )
      ),
      { data: { campaigns: camps } }
    );
  }

  // Quem comprou mais
  if (/\b(quem comprou|mais compr|top compr|maiores clientes|melhor cliente)\b/.test(l)) {
    const buyers = topBuyers(12);
    if (!buyers.length) return pack('购买者', '数据库中暂无订单或有金额的已成交记录。');
    return pack(
      '购买最多的客户',
      lines(
        ...buyers.map(
          (b) =>
            `· ${b.name} · ¥ ${Number(b.revenue).toFixed(0)}${b.orders ? ` · ${b.orders} 笔订单` : ''} · ${b.stage}${b.origin_campaign ? ` · ${b.origin_campaign}` : ''}`
        )
      ),
      { data: { buyers } }
    );
  }

  // Oportunidades / parado no funil
  if (
    /\b(oportunidades?|deixando passar|parad[oa]s? no funil|negociac(ao|ões|oes) parad)\b/.test(l)
  ) {
    const stale = listStaleLeads(5, 15);
    const hot = db
      .prepare(
        `SELECT id, name, stage, deal_value, last_message_at, origin_campaign
         FROM contacts
         WHERE stage IN ('proposta','reuniao','qualificacao') AND deal_value > 0
         ORDER BY deal_value DESC LIMIT 12`
      )
      .all();
    return pack(
      '商机',
      lines(
        hot.length
          ? lines(
              '有金额的未关闭商机：',
              ...hot.map(
                (c) =>
                  `· ${c.name} · ${c.stage} · ¥ ${Number(c.deal_value).toFixed(0)} · ${c.last_message_at || '无消息'}`
              )
            )
          : '暂无填写了金额的未关闭商机。',
        stale.length
          ? lines(
              '停滞（5+ 天）：',
              ...stale.slice(0, 8).map((c) => `· ${c.name} · ${c.stage}`)
            )
          : null
      ),
      { data: { hot, stale } }
    );
  }

  // Qualquer pergunta falando de um contato da base → ficha (não pede CNPJ à toa)
  const namedCrm =
    l.match(
      /(?:ficha|jornada|contexto|historia|história|status|situacao|situação)\s+d[aeo]\s+(.+)$/
    ) ||
    l.match(/^(?:cliente|lead|contato)\s+(.+)$/) ||
    l.match(/^(?:me fala (?:d[aeo]|sobre)|sobre (?:o|a) cliente)\s+(.+)$/) ||
    l.match(
      /^(?:como (?:ta|tá|esta|está|anda|vai)|e ai|e aí|atualiza|atualizacao|atualização)\s+(?:d[aeo]\s+|a |o |as |os )?(.+)$/
    ) ||
    l.match(/^(?:e a |e o |cad[eê] (?:a |o )?|onde esta|onde está)\s*(.+)$/) ||
    l.match(/^(?:quem e|quem é|o que e|o que é)\s+(?:a |o |as |os )?(.+)$/);

  if (namedCrm?.[1]) {
    let name = namedCrm[1]
      .replace(/[?!.]+$/g, '')
      .replace(/\b(hoje|agora|ai|aí|pra mim|me fala)\b/g, '')
      .trim();
    // tira artigo residual
    name = name.replace(/^(?:a |o |as |os |da |do |de )+/i, '').trim();
    // métricas / junk não são nomes de contato
    if (
      /^(deal|value|valor|origem|utm|stage|estagio|estágio|campanha|pedido|agenda|tracking)$/i.test(
        name
      ) ||
      /\bdeal\s*value\b/i.test(name)
    ) {
      return null;
    }
    if (name.length >= 2 && !/^(ele|ela|isso|crm|funil|cliente|lead)$/.test(name)) {
      const hits = findContactsByQuery(name, 5);
      if (hits.length) {
        const exact =
          hits.find((h) => fold(h.name).includes(fold(name))) ||
          hits.find((h) => fold(name).split(/\s+/).every((t) => fold(h.name).includes(t))) ||
          hits[0];
        const ctx = buildClientContext(exact.id);
        const more =
          hits.length > 1
            ? lines(
                '其他相似联系人：',
                ...hits.slice(1).map((h) => `· ${h.name} · ${h.stage}`)
              )
            : null;
        return pack(`档案 · ${exact.name}`, lines(formatClientDossier(ctx), more), {
          entities: {
            kind: 'contact',
            name: exact.name,
            phones: exact.phone ? [exact.phone] : [],
            contactId: exact.id,
          },
          matches: hits.map((h) => ({
            id: h.id,
            name: h.name,
            phone: h.phone,
            stage: h.stage,
            reason: '数据库中的联系人',
          })),
          data: { client: ctx },
          actions: [
            {
              id: 'open_inbox',
              label: '打开对话',
              kind: 'nav',
              href: '#inbox',
              payload: { contactId: exact.id },
            },
          ],
        });
      }
      // “ficha da X” sem hit → fala claro; “quem é marca” sem hit → deixa who_is
      if (
        /^(?:ficha|jornada|contexto|cliente|lead|contato|como |e a |e o |cad)/.test(l) ||
        /\bficha\b|\bjornada\b|\bcliente\b/.test(l)
      ) {
        return pack(
          `CRM · ${name}`,
          `在联系人中未找到 “${name}”。请提供电话、其他姓名，如果是企业请提供统一社会信用代码/域名。`
        );
      }
    }
  }

  // Objeções / o que aprendemos com desistentes — só se houver notas/msgs reais
  if (
    /\b(desist|nao compr|não compr|objec(ao|ão|oes|ões)|perdid[oa]s?|churn)\b/.test(l) &&
    /\b(aprend|o que|por que|porque|padrao|padrão)\b/.test(l)
  ) {
    const lost = db
      .prepare(
        `SELECT id, name, stage, notes, origin_campaign FROM contacts
         WHERE stage IN ('novo','qualificacao','proposta','reuniao')
           AND (notes IS NOT NULL AND notes != '')
         ORDER BY COALESCE(last_message_at, created_at) DESC LIMIT 15`
      )
      .all();
    const lostMsgs = db
      .prepare(
        `SELECT c.name, m.body, m.created_at
         FROM messages m
         JOIN contacts c ON c.id = m.contact_id
         WHERE m.sender = 'client'
           AND c.stage NOT IN ('fechado')
           AND (lower(m.body) LIKE '%caro%' OR lower(m.body) LIKE '%depois%'
             OR lower(m.body) LIKE '%não%' OR lower(m.body) LIKE '%nao %'
             OR lower(m.body) LIKE '%pensar%' OR lower(m.body) LIKE '%outro%')
         ORDER BY m.created_at DESC LIMIT 12`
      )
      .all();
    if (!lost.length && !lostMsgs.length) {
      return pack(
        '经验 · 流失原因',
        '暂无可索引的异议备注或消息。当收件箱/备注中有这些内容时，我会在这里交叉分析——不会凭空编造。'
      );
    }
    return pack(
      '阻碍信号',
      lines(
        lost.length
          ? lines(
              '未关闭线索中的备注：',
              ...lost.map(
                (c) => `· ${c.name} (${c.stage}): ${String(c.notes).slice(0, 120)}`
              )
            )
          : null,
        lostMsgs.length
          ? lines(
              '客户片段（未关闭）：',
              ...lostMsgs.map((m) => `· ${m.name}: “${String(m.body).slice(0, 100)}”`)
            )
          : null
      ),
      { data: { lost, lostMsgs } }
    );
  }

  return null;
}

/** Anexa contexto CRM rico quando já há match de contato. */
export function enrichMatchesWithContext(matches = []) {
  return (matches || []).slice(0, 5).map((m) => {
    const ctx = buildClientContext(m.id);
    if (!ctx) return m;
    return {
      ...m,
      origin: ctx.contact.origin,
      lastMessageAt: ctx.contact.lastMessageAt,
      messageCount: ctx.stats.messageCount,
      revenue: ctx.revenue,
      agentsTouched: ctx.agentsTouched,
      firstAsk: ctx.firstAsk ? String(ctx.firstAsk).slice(0, 120) : '',
    };
  });
}
