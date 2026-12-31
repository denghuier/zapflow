import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { db, getSetting, uid, aoAbrirUnidade } from './db.mjs';
import { atributos, primeiraTag, tags } from './texto-seguro.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PY_ENGINE = path.join(__dirname, 'doc_engine.py');

function runPythonDocEngine(payload) {
  return new Promise((resolve, reject) => {
    // Com prazo: um arquivo travado não prende um processo para sempre.
    const child = execFile('python3', [PY_ENGINE], { maxBuffer: 20 * 1024 * 1024, timeout: 30000, killSignal: 'SIGKILL' }, (err, stdout, stderr) => {
      if (stdout && stdout.trim()) {
        try {
          const parsed = JSON.parse(stdout);
          if (parsed.ok) return resolve(parsed);
          return reject(new Error(parsed.error || stderr || 'Python 引擎出错。'));
        } catch {
          // fall through
        }
      }
      reject(new Error(stderr || err?.message || '执行 doc_engine.py 失败'));
    });
    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

db.exec(`
  CREATE TABLE IF NOT EXISTS document_templates (
    id TEXT PRIMARY KEY,
    doc_type TEXT NOT NULL DEFAULT 'proposta',
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    header_html TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL,
    footer_html TEXT NOT NULL DEFAULT '',
    margins_json TEXT NOT NULL DEFAULT '{}',
    is_default INTEGER NOT NULL DEFAULT 0,
    source_filename TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

try { db.exec("ALTER TABLE proposals ADD COLUMN a4_json TEXT NOT NULL DEFAULT ''"); } catch {}
try { db.exec("ALTER TABLE proposals ADD COLUMN template_id TEXT"); } catch {}
try { db.exec("ALTER TABLE document_templates ADD COLUMN theme TEXT NOT NULL DEFAULT 'executivo'"); } catch {}

const DEFAULT_MARGINS = {
  superior: 2.8,
  inferior: 2.2,
  esquerda: 2.4,
  direita: 2.2,
  cabecalhoTopo: 1.0,
  rodapeBase: 1.0,
};

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function htmlToPlainText(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h1|h2|h3|h4|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function textToHtml(text) {
  return String(text || '')
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return '';
      if (lines.every((l) => l.startsWith('•') || l.startsWith('- '))) {
        return `<ul style="margin:6px 0 10px 18px;">${lines.map((l) => `<li>${escapeHtml(l.replace(/^[•-]\s*/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p style="margin:0 0 10px;">${lines.map(escapeHtml).join('<br/>')}</p>`;
    })
    .join('');
}

// --- Zero-dependency native .docx ZIP + WordprocessingML extractor ---
function readZipEntries(buffer) {
  const entries = new Map();
  // Locate End of Central Directory (0x06054b50)
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65558); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return entries;
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  const cdCount = buffer.readUInt16LE(eocd + 10);
  let pos = cdOffset;
  for (let i = 0; i < cdCount && pos + 46 <= buffer.length; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(pos + 10);
    const compSize = buffer.readUInt32LE(pos + 20);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    const name = buffer.toString('utf8', pos + 46, pos + 46 + nameLen);
    pos += 46 + nameLen + extraLen + commentLen;

    if (localOffset + 30 > buffer.length) continue;
    const lNameLen = buffer.readUInt16LE(localOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const slice = buffer.subarray(dataStart, dataStart + compSize);
    try {
      if (method === 0) entries.set(name, slice);
      else if (method === 8) entries.set(name, zlib.inflateRawSync(slice));
    } catch {
      // skip corrupted entry
    }
  }
  return entries;
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function wordXmlToHtml(xml) {
  if (!xml) return '';
  // Leitura linear (texto-seguro): a regex preguiçosa travava o servidor com tag sem fechar.
  const out = [];
  for (const { conteudo: p } of tags(xml, 'w:p')) {
    const estilo = atributos(primeiraTag(p, 'w:pStyle')?.attrs)['w:val'] || '';
    const isHeading = /^(heading|title|t[ií]tulo)/i.test(estilo);
    let lineHtml = '';
    for (const { conteudo: r } of tags(p, 'w:r')) {
      const texts = tags(r, 'w:t').map((m) => decodeXmlEntities(m.conteudo)).join('');
      if (!texts) continue;
      const bold = /<w:b(?:\s|\/|>)/.test(r) && !/<w:b\s+w:val="0"/.test(r);
      const italic = /<w:i(?:\s|\/|>)/.test(r) && !/<w:i\s+w:val="0"/.test(r);
      let chunk = escapeHtml(texts);
      if (bold) chunk = `<strong>${chunk}</strong>`;
      if (italic) chunk = `<em>${chunk}</em>`;
      lineHtml += chunk;
    }
    if (!lineHtml.trim()) continue;
    if (isHeading) {
      out.push(`<h3 style="margin:12px 0 6px;font-size:13pt;color:#0f172a;">${lineHtml}</h3>`);
    } else {
      out.push(`<p style="margin:0 0 9px;">${lineHtml}</p>`);
    }
  }
  return out.join('\n');
}

function parseImportedFile(filename, contentBase64) {
  const lower = String(filename || '').toLowerCase();
  const buf = Buffer.from(String(contentBase64 || ''), 'base64');
  if (lower.endsWith('.docx')) {
    const entries = readZipEntries(buf);
    const docXml = entries.get('word/document.xml')?.toString('utf8') || '';
    const hdrXml = entries.get('word/header1.xml')?.toString('utf8') || entries.get('word/header2.xml')?.toString('utf8') || '';
    const ftrXml = entries.get('word/footer1.xml')?.toString('utf8') || entries.get('word/footer2.xml')?.toString('utf8') || '';
    const bodyHtml = wordXmlToHtml(docXml);
    if (!bodyHtml.trim()) throw new Error('无法从该 .docx 文件提取文本。');
    return {
      header_html: hdrXml ? wordXmlToHtml(hdrXml) : '',
      body_html: bodyHtml,
      footer_html: ftrXml ? wordXmlToHtml(ftrXml) : '',
    };
  }
  const text = buf.toString('utf8');
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    const body = primeiraTag(text, 'body', { maiusculas: true });
    return {
      header_html: '',
      body_html: (body ? body.conteudo : text).trim(),
      footer_html: '',
    };
  }
  return {
    header_html: '',
    body_html: textToHtml(text),
    footer_html: '',
  };
}

const DEFAULT_TEMPLATES = [
  {
    id: 'tpl_proposta_padrao',
    doc_type: 'proposta',
    theme: 'executivo',
    name: '正式商务提案',
    description: '商务版式：排版封面、CRM 诊断、三阶段时间表、突出显示的投资金额与收款信息。',
    header_html: `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cbd5e1;padding-bottom:6px;font-size:8.5pt;color:#475569;">
      <strong style="color:#0f172a;letter-spacing:-0.01em;">{{empresa.nome}}</strong>
      <span>商务提案 · {{proposta.codigo}} · {{proposta.data}}</span>
    </div>`,
    body_html: `<div class="a4-banner">
      <div class="a4-banner-sub">商务提案 · 编号 {{proposta.codigo}}</div>
      <div class="a4-banner-title">{{proposta.titulo}}</div>
    </div>
    <div class="a4-meta-grid">
      <div class="a4-meta-card"><span>致</span><strong>{{cliente.nome}}</strong></div>
      <div class="a4-meta-card"><span>条件有效期</span><strong>至 {{proposta.validade}}</strong></div>
      <div class="a4-meta-card"><span>投资金额</span><strong>{{proposta.valor}}</strong></div>
    </div>
    <h3>1. 诊断与目标</h3>
    <div class="a4-callout">
      <p style="margin:0;">{{cliente.dor}}</p>
    </div>
    <p style="margin:0 0 10px;">本提案针对 <strong>{{cliente.nome}}</strong>（{{cliente.telefone}}）量身定制执行方案，重点关注运营可预测性、提升接待效率以及可衡量的回报。</p>
    <h3>2. 范围与交付物</h3>
    <div>{{ia.escopo}}</div>
    <h3>3. 实施时间表</h3>
    <ul style="margin:6px 0 12px 18px;padding:0;">
      <li><strong>第 1 周 — 对齐与配置：</strong>配置环境、优先流程，并与 {{cliente.nome}} 确认目标。</li>
      <li><strong>第 2 周 — 辅助运营：</strong>上线运行、细致调整接待流程，并在 WhatsApp 上直接跟进。</li>
      <li><strong>第 3 周起 — 扩展与优化：</strong>复盘指标、管理层报告与持续改进。</li>
    </ul>
    <div class="a4-price-strip">
      <div>
        <div style="font-size:8pt;letter-spacing:0.08em;text-transform:uppercase;opacity:0.75;">总投入 · {{produto.nome}}</div>
        <div style="font-size:9pt;opacity:0.88;margin-top:2px;">收款方式：{{pix.chave}} · 条件有效期至 {{proposta.validade}}</div>
      </div>
      <strong>{{proposta.valor}}</strong>
    </div>
    <h3>4. 后续步骤</h3>
    <p style="margin:0;">如需立即启动，只需在 WhatsApp 回复<strong>“同意”</strong>或通过收款码确认付款。我们的团队将在同一工作日内开始接入。</p>`,
    footer_html: `<div style="display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:6px;font-size:8pt;color:#64748b;">
      <span>{{empresa.nome}} · {{operador.nome}}</span>
      <span>保密 · {{cliente.nome}} · {{proposta.valor}}</span>
    </div>`,
  },
  {
    id: 'tpl_contrato_padrao',
    doc_type: 'contrato',
    theme: 'juridico',
    name: '服务提供合同',
    description: '正式法律文书，象牙色纸张，含双方信息、6 条完整条款、《个人信息保护法》、管辖法院与双方签署。',
    header_html: `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cbd5e1;padding-bottom:6px;font-size:8.5pt;color:#475569;">
      <strong style="color:#1c1917;">{{empresa.nome}}</strong>
      <span>私人合同文书 · {{proposta.codigo}}</span>
    </div>`,
    body_html: `<div class="a4-banner">
      <div class="a4-banner-sub">服务提供私人合同文书</div>
      <div class="a4-banner-title">{{proposta.titulo}}</div>
    </div>
    <div class="a4-meta-grid">
      <div class="a4-meta-card"><span>委托方</span><strong>{{cliente.nome}}</strong></div>
      <div class="a4-meta-card"><span>受托方</span><strong>{{empresa.nome}}</strong></div>
      <div class="a4-meta-card"><span>约定金额</span><strong>{{proposta.valor}}</strong></div>
    </div>
    <div class="a4-callout">
      <p style="margin:0 0 6px;"><strong>受托方：</strong>{{empresa.nome}}，由 {{operador.nome}}（{{operador.email}}）代表。</p>
      <p style="margin:0;"><strong>委托方：</strong>{{cliente.nome}}，官方联系方式为 WhatsApp {{cliente.telefone}}。</p>
    </div>
    <h3>第一条 — 标的</h3>
    <p style="margin:0 0 8px;">本合同标的为下述服务，相关商品为 <strong>{{produto.nome}}</strong>：</p>
    <div>{{ia.escopo}}</div>
    <h3>第二条 — 报酬与付款</h3>
    <p style="margin:0 0 10px;">就上述服务，委托方应向受托方支付总额 <strong>{{proposta.valor}}</strong>，通过收款码转入 <strong>{{pix.chave}}</strong> 或按双方确认的条件支付。</p>
    <h3>第三条 — 期限与义务</h3>
    <p style="margin:0 0 10px;">受托方承诺以专业审慎的方式执行约定范围并定期提交报告。委托方有义务及时提供必要的访问权限、审批和信息。</p>
    <h3>第四条 — 保密与《个人信息保护法》</h3>
    <p style="margin:0 0 10px;">双方有义务在本合同有效期内对商业数据、凭证及处理的信息严格保密，并严格遵守《个人信息保护法》。</p>
    <h3>第五条 — 有效期、解除与管辖</h3>
    <p style="margin:0 0 12px;">本合同自签署之日（{{proposta.data}}）起生效，任何一方均可提前 15（十五）日书面通知解除。因本合同产生争议的，由受托方所在地法院管辖。</p>
    <div style="margin-top:26px;display:grid;grid-template-columns:1fr 1fr;gap:32px;page-break-inside:avoid;">
      <div style="text-align:center;">
        <div style="border-top:1px solid #334155;padding-top:6px;font-size:9.5pt;font-weight:700;">{{empresa.nome}}</div>
        <div style="font-size:8.5pt;color:#64748b;">受托方 · {{operador.nome}}</div>
      </div>
      <div style="text-align:center;">
        <div style="border-top:1px solid #334155;padding-top:6px;font-size:9.5pt;font-weight:700;">{{cliente.nome}}</div>
        <div style="font-size:8.5pt;color:#64748b;">委托方 · 日期：____/____/______</div>
      </div>
    </div>`,
    footer_html: `<div style="display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:6px;font-size:8pt;color:#64748b;">
      <span>{{empresa.nome}} · 服务提供合同</span>
      <span>编号：{{proposta.codigo}} · 签发于 {{proposta.data}}</span>
    </div>`,
  },
  {
    id: 'tpl_aviso_padrao',
    doc_type: 'aviso',
    theme: 'tech',
    name: '通知 / 正式公告',
    description: '现代风格公告：突出页眉、收件人摘要、指引栏和负责人签名。',
    header_html: `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #cbd5e1;padding-bottom:6px;font-size:8.5pt;color:#475569;">
      <strong style="color:#0f172a;">{{empresa.nome}}</strong>
      <span>正式公告 · {{proposta.codigo}} · {{proposta.data}}</span>
    </div>`,
    body_html: `<div class="a4-banner">
      <div class="a4-banner-sub">正式公告 · {{empresa.nome}}</div>
      <div class="a4-banner-title">{{proposta.titulo}}</div>
    </div>
    <div class="a4-meta-grid">
      <div class="a4-meta-card"><span>收件人</span><strong>{{cliente.nome}}</strong></div>
      <div class="a4-meta-card"><span>签发日期</span><strong>{{proposta.data}}</strong></div>
      <div class="a4-meta-card"><span>负责人</span><strong>{{operador.nome}}</strong></div>
    </div>
    <p style="margin:0 0 12px;">尊敬的 <strong>{{cliente.nome}}</strong>：</p>
    <p style="margin:0 0 12px;">现发送本正式公告，以记录并对齐您与 <strong>{{empresa.nome}}</strong> 之间相关的以下接待信息：</p>
    <h3>信息与指引</h3>
    <div class="a4-callout">
      <div>{{ia.escopo}}</div>
    </div>
    <h3>接待与确认渠道</h3>
    <p style="margin:0 0 14px;">如有疑问、需要改期或立即确认，我们的团队可通过登记的手机号 WhatsApp（{{cliente.telefone}}）或邮箱 <strong>{{operador.email}}</strong> 为您服务。</p>
    <p style="margin:18px 0 0;">此致敬礼，<br/><strong>{{operador.nome}}</strong><br/><span style="font-size:9pt;opacity:0.75;">{{empresa.nome}} · 运营与客户关系</span></p>`,
    footer_html: `<div style="display:flex;justify-content:space-between;border-top:1px solid #cbd5e1;padding-top:6px;font-size:8pt;color:#64748b;">
      <span>{{empresa.nome}} · 正式公告</span>
      <span>收件人：{{cliente.nome}} · {{proposta.data}}</span>
    </div>`,
  },
];

function seedDefaultTemplates() {
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO document_templates (id, doc_type, name, description, header_html, body_html, footer_html, margins_json, theme, is_default, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const upgrade = db.prepare(
    `UPDATE document_templates
     SET description = ?, header_html = ?, body_html = ?, footer_html = ?, theme = ?, updated_at = ?
     WHERE id = ?`
  );

  for (const tpl of DEFAULT_TEMPLATES) {
    const existing = db.prepare('SELECT id, body_html FROM document_templates WHERE id = ?').get(tpl.id);
    if (!existing) {
      insert.run(
        tpl.id,
        tpl.doc_type,
        tpl.name,
        tpl.description,
        tpl.header_html,
        tpl.body_html,
        tpl.footer_html,
        JSON.stringify(DEFAULT_MARGINS),
        tpl.theme,
        1,
        now,
        now
      );
    } else if (!String(existing.body_html || '').includes('a4-banner')) {
      // Atualiza modelos padrão antigos para o novo layout executivo com temas PowerPoint
      upgrade.run(tpl.description, tpl.header_html, tpl.body_html, tpl.footer_html, tpl.theme, now, tpl.id);
    }
  }
}

aoAbrirUnidade(seedDefaultTemplates);

function fillTokens(html, map) {
  let out = String(html || '');
  for (const [k, v] of Object.entries(map)) {
    out = out.split(k).join(v);
  }
  return out;
}

export function registerDocTemplateRoutes(app, { callBYOK }) {
  app.get('/api/doc-templates', (req, res) => {
    const type = req.query.doc_type ? String(req.query.doc_type) : null;
    const rows = type
      ? db.prepare('SELECT * FROM document_templates WHERE doc_type = ? ORDER BY is_default DESC, updated_at DESC').all(type)
      : db.prepare('SELECT * FROM document_templates ORDER BY doc_type ASC, is_default DESC, updated_at DESC').all();
    res.json({
      ok: true,
      templates: rows.map((r) => ({ ...r, margins: JSON.parse(r.margins_json || '{}') })),
    });
  });

  app.post('/api/doc-templates', (req, res) => {
    const b = req.body || {};
    const docType = ['proposta', 'contrato', 'aviso'].includes(String(b.doc_type)) ? String(b.doc_type) : 'proposta';
    const name = String(b.name || '').trim().slice(0, 120);
    const bodyHtml = String(b.body_html || '').trim();
    if (!name || !bodyHtml) return res.status(400).json({ ok: false, error: '请填写模板名称和内容。' });
    const id = uid('tpl');
    const now = new Date().toISOString();
    const isDefault = b.is_default ? 1 : 0;
    const theme = ['executivo', 'suico', 'pitch', 'juridico', 'tech', 'luxo'].includes(String(b.theme)) ? String(b.theme) : 'executivo';
    if (isDefault) db.prepare('UPDATE document_templates SET is_default = 0 WHERE doc_type = ?').run(docType);
    db.prepare(
      `INSERT INTO document_templates (id, doc_type, name, description, header_html, body_html, footer_html, margins_json, theme, is_default, source_filename, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      docType,
      name,
      String(b.description || '').trim().slice(0, 300),
      String(b.header_html || ''),
      bodyHtml,
      String(b.footer_html || ''),
      JSON.stringify(b.margins || DEFAULT_MARGINS),
      theme,
      isDefault,
      b.source_filename ? String(b.source_filename).slice(0, 160) : null,
      now,
      now
    );
    const row = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(id);
    res.status(201).json({ ok: true, template: { ...row, margins: JSON.parse(row.margins_json || '{}') } });
  });

  app.patch('/api/doc-templates/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(req.params.id);
    if (!cur) return res.status(404).json({ ok: false, error: '未找到模板。' });
    const b = req.body || {};
    const docType = b.doc_type && ['proposta', 'contrato', 'aviso'].includes(String(b.doc_type)) ? String(b.doc_type) : cur.doc_type;
    const name = b.name !== undefined ? String(b.name).trim().slice(0, 120) : cur.name;
    const description = b.description !== undefined ? String(b.description).trim().slice(0, 300) : cur.description;
    const headerHtml = b.header_html !== undefined ? String(b.header_html) : cur.header_html;
    const bodyHtml = b.body_html !== undefined ? String(b.body_html) : cur.body_html;
    const footerHtml = b.footer_html !== undefined ? String(b.footer_html) : cur.footer_html;
    const marginsJson = b.margins ? JSON.stringify(b.margins) : cur.margins_json;
    const theme = b.theme && ['executivo', 'suico', 'pitch', 'juridico', 'tech', 'luxo'].includes(String(b.theme)) ? String(b.theme) : (cur.theme || 'executivo');
    const isDefault = b.is_default !== undefined ? (b.is_default ? 1 : 0) : cur.is_default;
    if (isDefault) db.prepare('UPDATE document_templates SET is_default = 0 WHERE doc_type = ?').run(docType);
    db.prepare(
      `UPDATE document_templates SET doc_type = ?, name = ?, description = ?, header_html = ?, body_html = ?, footer_html = ?, margins_json = ?, theme = ?, is_default = ?, updated_at = ? WHERE id = ?`
    ).run(docType, name, description, headerHtml, bodyHtml, footerHtml, marginsJson, theme, isDefault, new Date().toISOString(), cur.id);
    const row = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(cur.id);
    res.json({ ok: true, template: { ...row, margins: JSON.parse(row.margins_json || '{}') } });
  });

  app.post('/api/doc-templates/:id/set-default', (req, res) => {
    const cur = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(req.params.id);
    if (!cur) return res.status(404).json({ ok: false, error: '未找到模板。' });
    db.prepare('UPDATE document_templates SET is_default = 0 WHERE doc_type = ?').run(cur.doc_type);
    db.prepare('UPDATE document_templates SET is_default = 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), cur.id);
    res.json({ ok: true });
  });

  app.delete('/api/doc-templates/:id', (req, res) => {
    const cur = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(req.params.id);
    if (!cur) return res.status(404).json({ ok: false, error: '未找到模板。' });
    db.prepare('DELETE FROM document_templates WHERE id = ?').run(cur.id);
    res.json({ ok: true });
  });

  app.post('/api/doc-templates/import', async (req, res) => {
    try {
      const b = req.body || {};
      const filename = String(b.filename || 'modelo.txt').trim();
      const docType = ['proposta', 'contrato', 'aviso'].includes(String(b.doc_type)) ? String(b.doc_type) : 'proposta';
      const name = String(b.name || filename.replace(/\.[^.]+$/, '')).trim().slice(0, 120) || '导入的模板';
      if (!b.contentBase64) return res.status(400).json({ ok: false, error: '请上传要导入的文件。' });

      const parsed = filename.toLowerCase().endsWith('.docx')
        ? await runPythonDocEngine({ action: 'import_docx', content_base64: b.contentBase64 })
        : parseImportedFile(filename, b.contentBase64);
      const id = uid('tpl');
      const now = new Date().toISOString();
      const isDefault = b.setDefault !== false ? 1 : 0;
      if (isDefault) db.prepare('UPDATE document_templates SET is_default = 0 WHERE doc_type = ?').run(docType);

      db.prepare(
        `INSERT INTO document_templates (id, doc_type, name, description, header_html, body_html, footer_html, margins_json, is_default, source_filename, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        docType,
        name,
        `导入自 ${filename}`,
        parsed.header_html,
        parsed.body_html,
        parsed.footer_html,
        JSON.stringify(DEFAULT_MARGINS),
        isDefault,
        filename,
        now,
        now
      );
      const row = db.prepare('SELECT * FROM document_templates WHERE id = ?').get(id);
      res.status(201).json({ ok: true, template: { ...row, margins: JSON.parse(row.margins_json || '{}') }, engine: filename.toLowerCase().endsWith('.docx') ? 'python3' : 'node' });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : '导入模板失败。' });
    }
  });

  // --- Geração via Python (doc_engine.py puxa todos os dados do CRM no SQLite + aplica o Modelo Guia + BYOK opcional) ---
  app.post('/api/documents/generate', async (req, res) => {
    try {
      const b = req.body || {};
      const docType = ['proposta', 'contrato', 'aviso'].includes(String(b.doc_type)) ? String(b.doc_type) : 'proposta';
      const contact = db.prepare('SELECT * FROM contacts WHERE id = ?').get(String(b.contact_id || ''));
      if (!contact) return res.status(400).json({ ok: false, error: '请选择 CRM 中的客户。' });

      const id = uid('prop');
      const instructions = String(b.instructions || '').trim();

      // Se houver chave BYOK, enriquece o miolo com IA usando os dados reais do CRM antes do Python montar a folha A4
      let aiScopeText = '';
      const aiCfg = getSetting('ai_config', {});
      if (aiCfg?.apiKey) {
        try {
          const dossier = JSON.parse(contact.dossier_json || '{}');
          const recentMsgs = db
            .prepare('SELECT sender, body FROM messages WHERE contact_id = ? ORDER BY created_at DESC LIMIT 12')
            .all(contact.id)
            .reverse();
          const orders = db.prepare('SELECT item_name, total_amount FROM orders WHERE contact_id = ? ORDER BY created_at DESC LIMIT 5').all(contact.id);
          const product = b.product_id ? db.prepare('SELECT * FROM products WHERE id = ?').get(String(b.product_id)) : null;
          const contextBlob = [
            `类型：${docType.toUpperCase()}`,
            `客户：${contact.name} | WhatsApp：${contact.phone} | 阶段：${contact.stage} | 行业：${contact.niche}`,
            dossier.summary ? `档案：${dossier.summary}` : '',
            dossier.pain ? `痛点：${dossier.pain}` : '',
            product ? `商品：${product.name} (¥ ${product.price}) — ${product.description || ''}` : '',
            orders.length ? `订单：${orders.map((o) => `${o.item_name} (¥ ${o.total_amount})`).join('; ')}` : '',
            recentMsgs.length ? `消息：\n${recentMsgs.map((m) => `[${m.sender}] ${m.body}`).join('\n')}` : '',
            instructions ? `要求：${instructions}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          const aiOut = await callBYOK({
            system:
              '用简体中文撰写这份商业文档的正文，只使用提供的真实数据。用简短段落和项目符号（•）。',
            messages: [{ role: 'user', content: contextBlob }],
            maxTokens: 600,
            telemetry: {
              module: 'documents',
              feature: 'a4_generation',
              contactId: contact?.id || null,
              contextParts: { documents: contextBlob },
            },
          });
          aiScopeText = String(aiOut?.text || '').trim();
        } catch {
          // Python montará o miolo completo direto do SQLite
        }
      }

      const pyOut = await runPythonDocEngine({
        action: 'generate',
        // Banco da unidade atual (DB_PATH é sempre o da principal: a filial geraria com os dados da matriz).
        db_path: db.prepare('PRAGMA database_list').all().find((x) => x.name === 'main')?.file || ':memory:',
        contact_id: contact.id,
        doc_type: docType,
        template_id: b.template_id || null,
        product_id: b.product_id || null,
        title: b.title || null,
        amount: b.amount !== undefined && b.amount !== '' ? Number(b.amount) : null,
        instructions,
        ai_scope_text: aiScopeText,
        doc_code: id.toUpperCase().slice(0, 12),
      });

      const nowIso = new Date().toISOString();
      db.prepare(
        `INSERT INTO proposals (id, contact_id, product_id, doc_type, template_id, title, amount, content_md, a4_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`
      ).run(
        id,
        contact.id,
        pyOut.product_id || null,
        docType,
        pyOut.template_id || null,
        pyOut.title,
        pyOut.amount,
        pyOut.content_md,
        JSON.stringify(pyOut.a4),
        nowIso
      );

      if (docType === 'proposta') {
        db.prepare("UPDATE contacts SET stage = 'proposta', deal_value = ? WHERE id = ? AND stage NOT IN ('fechado','perdido')").run(pyOut.amount, contact.id);
      }

      const saved = db.prepare('SELECT p.*, c.name as contact_name FROM proposals p LEFT JOIN contacts c ON c.id = p.contact_id WHERE p.id = ?').get(id);
      res.status(201).json({
        ok: true,
        engine: 'python3',
        proposal: { ...saved },
        usedTemplate: pyOut.template_name || null,
        crmStats: pyOut.crm_stats || null,
        usedAi: Boolean(aiScopeText),
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : '通过 Python 生成文档失败。' });
    }
  });
}
