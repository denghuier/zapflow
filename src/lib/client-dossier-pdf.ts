import { buildA4ThemeCss, getA4Theme, type A4ThemeId } from './a4-layout-themes';
import { escapeHtml, openHtmlPrintWindow } from './proposal-a4';
import type { Contact, MeetingItem, OrderItem, ProposalItem } from '../types';

export type Client360Message = {
  id: string;
  sender: string;
  agent_name?: string;
  body: string;
  created_at: string;
};

export type Client360Payload = {
  contact: Contact & {
    dossier?: Record<string, any>;
  };
  orders: OrderItem[];
  proposals: ProposalItem[];
  meetings: MeetingItem[];
  messages: Client360Message[];
  recommendedProduct?: { id: string; name: string; price: number; category?: string; description?: string } | null;
  systemConfig?: { systemName?: string; operatorName?: string; operatorEmail?: string };
  revenue: number;
  ticket: number;
  statusLabel: string;
  channelLabel: string;
  timeline: { at: string; label: string; sub?: string }[];
};

const STAGE_LABEL: Record<string, string> = {
  novo: '新线索',
  qualificacao: '分析中',
  proposta: '提案',
  reuniao: '会议',
  fechado: '已成交',
  perdido: '已流失',
};

const DOC_TYPE_LABEL: Record<string, string> = {
  proposta: '提案',
  contrato: '合同',
  aviso: '通知',
};

const PROP_STATUS_LABEL: Record<string, string> = {
  draft: '草稿',
  sent: '已发送',
  accepted: '已接受',
  rejected: '已拒绝',
};

const TEMP_LABEL: Record<string, string> = {
  frio: '冷淡',
  morno: '温热',
  quente: '热络',
  vip: 'VIP',
};

function brl(v: number): string {
  return Number(v || 0).toLocaleString('zh-CN', { style: 'currency', currency: 'CNY' });
}

function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('zh-CN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function cleanClientText(raw?: string | null): string {
  return String(raw || '')
    .replace(/�+/g, '·')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function buildClient360PrintHtml(payload: Client360Payload, themeId: A4ThemeId = 'executivo'): string {
  const theme = getA4Theme(themeId);
  const c = payload.contact;
  const d = (c.dossier || {}) as Record<string, any>;
  const sysName = payload.systemConfig?.systemName || 'ZapFlow OS';
  const opName = payload.systemConfig?.operatorName || '销售团队';
  const nowStr = new Date().toLocaleString('zh-CN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const pipelineVal = payload.proposals
    .filter((p) => ['draft', 'sent'].includes(p.status))
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  const checklist: { text: string; done?: boolean }[] = Array.isArray(d.checklist) ? d.checklist : [];
  const tags: string[] = Array.isArray(d.tags) ? d.tags : [];

  const profileRows: [string, string][] = [
    ['姓名 / 企业名称', cleanClientText(c.name) || '—'],
    ['公司 / 品牌', cleanClientText(d.company) || '—'],
    ['身份证号 / 统一社会信用代码', cleanClientText(c.doc) || '—'],
    ['WhatsApp / 电话', cleanClientText(c.phone) || '—'],
    ['邮箱', cleanClientText(c.email) || '—'],
    ['职位 / 决策人', cleanClientText(d.decisionMaker || d.role) || '—'],
    ['城市 / 省', [cleanClientText(c.city), cleanClientText(d.state)].filter(Boolean).join(' / ') || '—'],
    ['地址 / 邮编', [cleanClientText(d.address), cleanClientText(d.cep)].filter(Boolean).join(' · ') || '—'],
    ['行业 / 细分', cleanClientText(d.segment || c.niche) || '—'],
    ['行业代码 / 经营范围', cleanClientText(d.cnae) || '—'],
    ['网站 / Instagram', [cleanClientText(d.website), cleanClientText(d.instagram)].filter(Boolean).join(' · ') || '—'],
    ['来源 / 活动', [payload.channelLabel, cleanClientText(c.origin_source), cleanClientText(c.origin_campaign)].filter(Boolean).join(' · ') || '直接'],
    ['付款偏好', cleanClientText(d.paymentPref) || '—'],
    ['预算估算', cleanClientText(d.budget) || (Number(c.deal_value) > 0 ? brl(Number(c.deal_value)) : '—')],
  ];

  const mindMapPillars = [
    {
      title: '1. 档案与税务',
      items: [
        c.doc ? `证件：${cleanClientText(c.doc)}` : '未填写身份证号/统一社会信用代码',
        c.city ? `所在地：${cleanClientText(c.city)}` : '未填写城市',
        c.email ? `邮箱：${cleanClientText(c.email)}` : '未填写邮箱',
        d.cnae ? `行业代码：${cleanClientText(d.cnae)}` : `行业：${cleanClientText(c.niche) || '通用'}`,
      ],
    },
    {
      title: '2. 来源与追踪',
      items: [
        `渠道：${payload.channelLabel}`,
        c.origin_source ? `utm_source：${cleanClientText(c.origin_source)}` : '无 utm_source',
        c.origin_medium ? `utm_medium：${cleanClientText(c.origin_medium)}` : '无 utm_medium',
        c.origin_campaign ? `活动：${cleanClientText(c.origin_campaign)}` : `进入时间：${fmtDate(c.created_at)}`,
      ],
    },
    {
      title: '3. AI 档案与痛点',
      items: [
        d.pain ? `痛点：${cleanClientText(d.pain)}` : '未记录主要痛点',
        d.objections ? `异议：${cleanClientText(d.objections)}` : '未梳理异议',
        d.nextStep ? `下一步：${cleanClientText(d.nextStep)}` : '确定下一步',
        payload.recommendedProduct ? `推荐商品：${payload.recommendedProduct.name}` : `温度：${TEMP_LABEL[d.temperature] || '温热'}`,
      ],
    },
    {
      title: '4. 财务与订单',
      items: [
        `累计消费（LTV）：${brl(payload.revenue)}`,
        `平均客单价：${payload.ticket > 0 ? brl(payload.ticket) : '—'}`,
        `订单数：${payload.orders.length}`,
        `销售漏斗中的商机：${brl(Number(c.deal_value || 0))}`,
      ],
    },
    {
      title: '5. A4 文档',
      items: [
        `文档总数：${payload.proposals.length}`,
        `未结金额：${brl(pipelineVal)}`,
        payload.proposals[0] ? `最近：${cleanClientText(payload.proposals[0].title)}` : '未生成任何提案/合同',
        `当前阶段：${STAGE_LABEL[c.stage] || c.stage}`,
      ],
    },
    {
      title: '6. 关系与日程',
      items: [
        `消息往来：${payload.messages.length}`,
        `会议：${payload.meetings.length}`,
        `最近互动：${fmtDate(c.last_message_at || c.created_at)}`,
        tags.length ? `标签：${tags.map((t) => `#${t}`).join(' ')}` : '未登记标签',
      ],
    },
  ];

  const ordersRows = payload.orders.length
    ? payload.orders
        .map(
          (o) => `<tr>
            <td><strong>${escapeHtml(cleanClientText(o.item_name))}</strong></td>
            <td style="text-align:center;">${Number(o.quantity || 1)}×</td>
            <td>${escapeHtml(String(o.op_stage || '已登记'))}</td>
            <td>${fmtDate(o.created_at)}</td>
            <td style="text-align:right;font-weight:700;">${brl(Number(o.total_amount || 0))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" style="text-align:center;opacity:0.65;padding:12px;">该客户暂无订单记录。</td></tr>`;

  const proposalsRows = payload.proposals.length
    ? payload.proposals
        .map(
          (p) => `<tr>
            <td><strong>${escapeHtml(DOC_TYPE_LABEL[p.doc_type || 'proposta'] || '文档')}</strong></td>
            <td>${escapeHtml(cleanClientText(p.title))}</td>
            <td>${escapeHtml(PROP_STATUS_LABEL[p.status] || p.status)}</td>
            <td>${fmtDate(p.created_at)}</td>
            <td style="text-align:right;font-weight:700;">${p.doc_type === 'aviso' && !p.amount ? '公告' : brl(Number(p.amount || 0))}</td>
          </tr>`
        )
        .join('')
    : `<tr><td colspan="5" style="text-align:center;opacity:0.65;padding:12px;">尚未生成任何提案、合同或通知。</td></tr>`;

  const meetingsHtml = payload.meetings.length
    ? `<table class="a4-tbl">
        <thead><tr><th>会议</th><th>日期 / 时间</th><th>状态</th><th>链接 / 备注</th></tr></thead>
        <tbody>
          ${payload.meetings
            .map(
              (m) => `<tr>
                <td><strong>${escapeHtml(cleanClientText(m.title))}</strong></td>
                <td>${fmtDateTime(m.scheduled_at)}</td>
                <td>${escapeHtml(m.status || '已预约')}</td>
                <td>${escapeHtml(cleanClientText(m.meet_url || m.notes || '—'))}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>`
    : `<p class="a4-empty">暂无预约或已举行的会议。</p>`;

  const recentMsgs = payload.messages.slice(-10);
  const msgsHtml = recentMsgs.length
    ? `<div class="a4-msgs">
        ${recentMsgs
          .map(
            (m) => `<div class="a4-msg ${m.sender === 'client' ? 'in' : 'out'}">
              <div class="a4-msg-meta">
                <strong>${escapeHtml(m.sender === 'client' ? cleanClientText(c.name) : m.agent_name || opName)}</strong>
                <span>${fmtDateTime(m.created_at)}</span>
              </div>
              <div>${escapeHtml(cleanClientText(m.body).slice(0, 320))}</div>
            </div>`
          )
          .join('')}
      </div>`
    : `<p class="a4-empty">本地历史记录中暂无对话。</p>`;

  const timelineHtml = payload.timeline.length
    ? `<ol class="a4-tl">
        ${payload.timeline
          .map(
            (ev) => `<li>
              <span class="a4-tl-date">${fmtDate(ev.at)}</span>
              <div><strong>${escapeHtml(ev.label)}</strong>${ev.sub ? ` — <span>${escapeHtml(cleanClientText(ev.sub))}</span>` : ''}</div>
            </li>`
          )
          .join('')}
      </ol>`
    : `<p class="a4-empty">时间线中暂无事件。</p>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>360° 档案 — ${escapeHtml(cleanClientText(c.name))}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" />
  <style>
    @page { size: A4; margin: 14mm 14mm 16mm 14mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      font-family: ${theme.fontFamily};
      color: ${theme.textColor};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 24px;
      background: #0f172a;
      color: #f8fafc;
      font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
      font-size: 13px;
    }
    .print-toolbar button {
      background: #ffffff;
      color: #0f172a;
      border: none;
      border-radius: 999px;
      padding: 7px 16px;
      font-weight: 700;
      cursor: pointer;
    }
    .guia-themed-sheet {
      position: relative;
      width: 210mm;
      margin: 20px auto 40px;
      padding: 16mm 15mm 18mm;
      background: ${theme.pageBg};
      box-shadow: 0 10px 36px rgba(15, 23, 42, 0.16);
      font-size: 9.5pt;
      line-height: 1.46;
    }
    ${buildA4ThemeCss(theme)}
    .a4-top-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid ${theme.cardBorder};
      padding-bottom: 6px;
      margin-bottom: 14px;
      font-size: 8pt;
      opacity: 0.78;
    }
    .a4-banner-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
    }
    .a4-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 8px;
    }
    .a4-pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 7.5pt;
      font-weight: 700;
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.22);
    }
    .a4-kpi-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin: 0 0 16px;
    }
    .a4-mindmap {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 9px;
      margin: 8px 0 16px;
      break-inside: avoid;
    }
    .a4-mm-card {
      background: ${theme.cardBg};
      border: 1px solid ${theme.cardBorder};
      border-top: 3px solid ${theme.accentColor};
      border-radius: 8px;
      padding: 9px 11px;
      break-inside: avoid;
    }
    .a4-mm-card h4 {
      margin: 0 0 6px;
      font-size: 8.5pt;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: ${theme.textColor};
    }
    .a4-mm-card ul {
      margin: 0;
      padding-left: 14px;
      font-size: 8.3pt;
    }
    .a4-mm-card li {
      margin-bottom: 3px;
    }
    .a4-profile-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px 14px;
      margin: 8px 0 14px;
      break-inside: avoid;
    }
    .a4-pf-row {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 5px 0;
      border-bottom: 1px solid ${theme.cardBorder};
      font-size: 8.6pt;
    }
    .a4-pf-row span { opacity: 0.7; }
    .a4-pf-row strong { text-align: right; max-width: 62%; word-break: break-word; }
    .a4-tbl {
      width: 100%;
      border-collapse: collapse;
      margin: 8px 0 14px;
      font-size: 8.5pt;
    }
    .a4-tbl th {
      text-align: left;
      padding: 6px 8px;
      background: ${theme.cardBg};
      border-bottom: 2px solid ${theme.accentColor};
      font-size: 7.5pt;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .a4-tbl td {
      padding: 6px 8px;
      border-bottom: 1px solid ${theme.cardBorder};
      vertical-align: top;
    }
    .a4-msgs {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 8px 0 14px;
    }
    .a4-msg {
      padding: 7px 10px;
      border-radius: 7px;
      border: 1px solid ${theme.cardBorder};
      background: ${theme.cardBg};
      font-size: 8.5pt;
      break-inside: avoid;
    }
    .a4-msg.in { border-left: 3px solid ${theme.accentColor}; }
    .a4-msg-meta {
      display: flex;
      justify-content: space-between;
      font-size: 7.5pt;
      opacity: 0.72;
      margin-bottom: 3px;
    }
    .a4-tl {
      margin: 8px 0 14px;
      padding-left: 0;
      list-style: none;
    }
    .a4-tl li {
      display: grid;
      grid-template-columns: 74px 1fr;
      gap: 10px;
      padding: 5px 0;
      border-bottom: 1px dashed ${theme.cardBorder};
      font-size: 8.5pt;
    }
    .a4-tl-date { font-weight: 700; opacity: 0.72; }
    .a4-empty { font-size: 8.5pt; opacity: 0.65; margin: 4px 0 12px; }
    .a4-footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid ${theme.cardBorder};
      display: flex;
      justify-content: space-between;
      font-size: 7.8pt;
      opacity: 0.72;
    }
    .a4-section { break-inside: avoid; margin-bottom: 12px; }
    @media print {
      html, body { background: ${theme.pageBg}; }
      .print-toolbar { display: none !important; }
      .guia-themed-sheet { margin: 0; padding: 0; width: 100%; box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <span><strong>${escapeHtml(sysName)}</strong> · 360° 档案与思维导图 — ${escapeHtml(cleanClientText(c.name))}（主题：${escapeHtml(theme.name)}）</span>
    <button type="button" data-imprimir>打印 / 保存为 A4 PDF</button>
  </div>

  <main class="guia-themed-sheet">
    ${theme.sideBarColor ? '<div class="a4-sidebar-accent"></div>' : ''}
    <div class="a4-top-meta">
      <strong>${escapeHtml(sysName)} · 客户完整档案（360°）</strong>
      <span>签发于 ${escapeHtml(nowStr)} · 负责人：${escapeHtml(opName)}</span>
    </div>

    <div class="a4-banner">
      <div class="a4-banner-row">
        <div>
          <div class="a4-banner-sub">执行摘要与思维导图 · ID ${escapeHtml(c.id.toUpperCase())}</div>
          <div class="a4-banner-title">${escapeHtml(cleanClientText(c.name))}</div>
          <div class="a4-badges">
            <span class="a4-pill">${escapeHtml(payload.statusLabel)}</span>
            <span class="a4-pill">阶段：${escapeHtml(STAGE_LABEL[c.stage] || c.stage)}</span>
            <span class="a4-pill">温度：${escapeHtml(TEMP_LABEL[d.temperature] || '温热')}</span>
            <span class="a4-pill">来源：${escapeHtml(payload.channelLabel)}</span>
          </div>
        </div>
        <div style="text-align:right;font-size:8.5pt;opacity:0.9;">
          <div><strong>${escapeHtml(cleanClientText(c.phone))}</strong></div>
          <div>${escapeHtml(cleanClientText(c.email) || '无邮箱')}</div>
          <div>${escapeHtml(cleanClientText(c.city) || '未填写城市')}</div>
        </div>
      </div>
    </div>

    <div class="a4-kpi-4">
      <div class="a4-meta-card"><span>累计消费（LTV）</span><strong>${brl(payload.revenue)}</strong></div>
      <div class="a4-meta-card"><span>未结 / 销售漏斗</span><strong>${brl(pipelineVal || Number(c.deal_value || 0))}</strong></div>
      <div class="a4-meta-card"><span>订单 / 客单价</span><strong>${payload.orders.length} · ${payload.ticket > 0 ? brl(payload.ticket) : '—'}</strong></div>
      <div class="a4-meta-card"><span>文档 / 互动</span><strong>${payload.proposals.length} 份文档 · ${payload.messages.length} 条消息</strong></div>
    </div>

    <h3>客户思维导图（六大支柱）</h3>
    <div class="a4-mindmap">
      ${mindMapPillars
        .map(
          (p) => `<div class="a4-mm-card">
            <h4>${escapeHtml(p.title)}</h4>
            <ul>${p.items.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>
          </div>`
        )
        .join('')}
    </div>

    <div class="a4-section">
      <h3>完整资料与资质</h3>
      <div class="a4-profile-grid">
        ${profileRows
          .map(
            ([k, v]) => `<div class="a4-pf-row"><span>${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong></div>`
          )
          .join('')}
      </div>
    </div>

    <div class="a4-section">
      <h3>商业诊断、AI 档案与备注</h3>
      <div class="a4-callout">
        <p style="margin:0 0 6px;"><strong>摘要：</strong> ${escapeHtml(cleanClientText(d.summary) || '未记录摘要。')}</p>
        <p style="margin:0 0 6px;"><strong>痛点 / 需求：</strong> ${escapeHtml(cleanClientText(d.pain) || '未梳理。')}</p>
        <p style="margin:0 0 6px;"><strong>异议：</strong> ${escapeHtml(cleanClientText(d.objections) || '未记录异议。')}</p>
        <p style="margin:0 0 6px;"><strong>下一步：</strong> ${escapeHtml(cleanClientText(d.nextStep) || '确定下次联系。')}</p>
        ${c.notes ? `<p style="margin:6px 0 0;padding-top:6px;border-top:1px solid ${theme.cardBorder};"><strong>内部备注：</strong> ${escapeHtml(cleanClientText(c.notes))}</p>` : ''}
      </div>
      ${
        checklist.length
          ? `<ul style="margin:6px 0 0 18px;font-size:8.6pt;">${checklist
              .map((it) => `<li>${it.done ? '☑' : '☐'} ${escapeHtml(cleanClientText(it.text))}</li>`)
              .join('')}</ul>`
          : ''
      }
    </div>

    <div class="a4-section">
      <h3>订单与财务历史（${payload.orders.length}）</h3>
      <table class="a4-tbl">
        <thead><tr><th>商品 / 服务</th><th style="text-align:center;">数量</th><th>阶段</th><th>日期</th><th style="text-align:right;">合计</th></tr></thead>
        <tbody>${ordersRows}</tbody>
      </table>
    </div>

    <div class="a4-section">
      <h3>提案、合同与通知（${payload.proposals.length}）</h3>
      <table class="a4-tbl">
        <thead><tr><th>类型</th><th>标题</th><th>状态</th><th>日期</th><th style="text-align:right;">金额</th></tr></thead>
        <tbody>${proposalsRows}</tbody>
      </table>
    </div>

    <div class="a4-section">
      <h3>已预约与已举行的会议（${payload.meetings.length}）</h3>
      ${meetingsHtml}
    </div>

    <div class="a4-section">
      <h3>最近的 WhatsApp 对话（${recentMsgs.length} / ${payload.messages.length}）</h3>
      ${msgsHtml}
    </div>

    <div class="a4-section">
      <h3>关系时间线</h3>
      ${timelineHtml}
    </div>

    <div class="a4-footer">
      <span>${escapeHtml(sysName)} · CRM 机密文档</span>
      <span>客户：${escapeHtml(cleanClientText(c.name))} · 签发于 ${escapeHtml(nowStr)}</span>
    </div>
  </main>
</body>
</html>`;
}

export function openClient360PrintWindow(payload: Client360Payload, themeId: A4ThemeId = 'executivo'): boolean {
  const html = buildClient360PrintHtml(payload, themeId);
  return openHtmlPrintWindow(html);
}
