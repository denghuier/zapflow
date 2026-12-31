/**
 * MÉTODO DA CONSULTA (o que uma IA de operação faz)
 *
 * 1. ENTENDER   — tipar, corrigir typo, extrair assunto
 * 2. LEMBRAR    — conhecimento salvo + CRM + marcas locais
 * 3. ROTEAR     — atalho duro (CNPJ/CEP/processo/câmbio) ou who_is/site
 * 4. BUSCAR     — camadas: local → wiki → DNS/site → GitHub → web curta
 * 5. MONTAR     — board só com entidade; senão texto curto
 * 6. AGIR       — lead / esteira / copiar / abrir ficha
 * 7. FALHAR BEM — se zero achado: frase zoada + “formule melhor, chefe”
 * 8. APRENDER   — pessoa pode SALVAR o que a busca achou (persistente)
 */

import { db, uid, aoAbrirUnidade } from './db.mjs';

export const CONSULT_METHOD = {
  version: 1,
  name: '咨询 · 运营方法',
  steps: [
    { id: 'entender', label: '理解', do: '纠正拼写、提取主题、判断意图。' },
    { id: 'lembrar', label: '回忆', do: '查看已保存的知识、CRM 和本地品牌。' },
    { id: 'rotear', label: '路由', do: '直达捷径（统一社会信用代码/邮编/案件）或 who_is/网站。' },
    { id: 'buscar', label: '搜索', do: '分层：本地 → wiki → DNS/网站 → GitHub → 网络。' },
    { id: 'montar', label: '组装', do: '有实体时生成看板，否则简短回答。' },
    { id: 'agir', label: '执行', do: '线索、推进漏斗、复制、打开档案。' },
    { id: 'falhar', label: '优雅失败', do: '毫无结果 → 俏皮话 + 请换个问法。' },
    { id: 'aprender', label: '学习', do: '用户保存搜索发现的结果。' },
  ],
};

const MISS_LINES = [
  '哎哟，这个没找到。',
  '老板……这个哪儿都没搜到。',
  '零结果。把问题问得更好一点吧。',
  '没找到。试试带上统一社会信用代码、域名或更精确的名称再问。',
  '落空了。帮我换个说法吧。',
  '没成功。给我个线索：网站、统一社会信用代码、案件……',
  '搜了也没搜到。换个说法试试。',
  '咦，没找到档案。发个域名或统一社会信用代码吧。',
];

const MISS_NUDGES = [
  '例：`quem é a Korely` · `domínio notholy.com` · `CNPJ 00.000.000/0001-91`。',
  '只有名称有时不够。带上网站或统一社会信用代码会更准。',
  '问得歪我能咽下，问得空我只能退回。',
];

function fold(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function ensureKnowledgeTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS consult_knowledge (
      id TEXT PRIMARY KEY,
      key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      blurb TEXT NOT NULL DEFAULT '',
      site TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      payload_json TEXT NOT NULL DEFAULT '{}',
      hits INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

aoAbrirUnidade(ensureKnowledgeTable);

export function knowledgeKey(name) {
  return fold(name).replace(/[^a-z0-9]+/g, '').slice(0, 64);
}

export function getKnowledge(nameOrKey) {
  const key = knowledgeKey(nameOrKey);
  if (!key) return null;
  const row = db.prepare('SELECT * FROM consult_knowledge WHERE key = ?').get(key);
  if (!row) return null;
  let tags = [];
  let payload = {};
  try {
    tags = JSON.parse(row.tags_json || '[]');
  } catch {}
  try {
    payload = JSON.parse(row.payload_json || '{}');
  } catch {}
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    blurb: row.blurb,
    site: row.site,
    tags,
    payload,
    hits: row.hits,
    updatedAt: row.updated_at,
  };
}

export function listKnowledge(limit = 40) {
  return db
    .prepare(
      'SELECT id, key, name, blurb, site, tags_json, hits, updated_at FROM consult_knowledge ORDER BY updated_at DESC LIMIT ?'
    )
    .all(limit)
    .map((row) => {
      let tags = [];
      try {
        tags = JSON.parse(row.tags_json || '[]');
      } catch {}
      return {
        id: row.id,
        key: row.key,
        name: row.name,
        blurb: row.blurb,
        site: row.site,
        tags,
        hits: row.hits,
        updatedAt: row.updated_at,
      };
    });
}

export function saveKnowledge({ name, blurb = '', site = '', tags = [], payload = {} }) {
  const key = knowledgeKey(name);
  if (!key || !String(name || '').trim()) {
    return { ok: false, error: '缺少要保存的名称。' };
  }
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT id, hits FROM consult_knowledge WHERE key = ?').get(key);
  if (existing) {
    db.prepare(
      `UPDATE consult_knowledge
       SET name = ?, blurb = ?, site = ?, tags_json = ?, payload_json = ?, hits = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      String(name).trim(),
      String(blurb || ''),
      String(site || ''),
      JSON.stringify(tags || []),
      JSON.stringify(payload || {}),
      Number(existing.hits || 0) + 1,
      now,
      existing.id
    );
    return { ok: true, id: existing.id, key, updated: true };
  }
  const id = uid('know');
  db.prepare(
    `INSERT INTO consult_knowledge
      (id, key, name, blurb, site, tags_json, payload_json, hits, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    id,
    key,
    String(name).trim(),
    String(blurb || ''),
    String(site || ''),
    JSON.stringify(tags || []),
    JSON.stringify(payload || {}),
    now,
    now
  );
  return { ok: true, id, key, created: true };
}

export function bumpKnowledgeHit(nameOrKey) {
  const key = knowledgeKey(nameOrKey);
  if (!key) return;
  db.prepare(
    'UPDATE consult_knowledge SET hits = hits + 1, updated_at = ? WHERE key = ?'
  ).run(new Date().toISOString(), key);
}

export function deleteKnowledge(idOrKey) {
  const byId = db.prepare('DELETE FROM consult_knowledge WHERE id = ?').run(idOrKey);
  if (byId.changes) return { ok: true };
  const key = knowledgeKey(idOrKey);
  const byKey = db.prepare('DELETE FROM consult_knowledge WHERE key = ?').run(key);
  return { ok: byKey.changes > 0 };
}

/** Frase zoada + pedido de reformular — método passo 7 */
export function missAnswer(subject = '', { tried = [] } = {}) {
  const who = subject ? `**${subject}**` : '这个';
  return {
    ok: true,
    title: '没找到',
    answer: [pick(MISS_LINES), `关于 ${who}。`, tried.length ? `已尝试：${tried.join(' · ')}。` : null, pick(MISS_NUDGES)]
      .filter(Boolean)
      .join('\n'),
    intent: 'miss',
    suggestions: subject
      ? [`域名 ${knowledgeKey(subject) || '企业'}.com`, `${subject} 的统一社会信用代码`, '帮助']
      : ['ajuda'],
    followUps: subject ? [`域名 ${knowledgeKey(subject)}.com`, '带上统一社会信用代码再问'] : ['帮助'],
    methodStep: 'falhar',
  };
}

/** Soft refuse com o mesmo espírito do método (sem dump de API) */
export function methodRefuse(question, { corrected, from, nudge } = {}) {
  return {
    ok: true,
    title: '哎呀',
    answer: [
      pick(MISS_LINES),
      corrected && from ? `我理解为：${question}` : null,
      nudge || pick(MISS_NUDGES),
    ]
      .filter(Boolean)
      .join('\n'),
    intent: 'soft_refuse',
    suggestions: [],
    methodStep: 'falhar',
  };
}

export function attachMethodMeta(payload, step) {
  if (!payload || typeof payload !== 'object') return payload;
  const intent = String(payload.intent || '');
  // Só salva quando a busca ACHOU de verdade — nunca em miss/refuse/lero
  const canSave =
    payload.canSaveKnowledge === true &&
    payload.ok !== false &&
    !/^(miss|soft_refuse|refuse|chat_react|help)$/.test(intent);
  return {
    ...payload,
    method: CONSULT_METHOD.name,
    methodStep: step || payload.methodStep || null,
    canSaveKnowledge: canSave,
    // não vaza draft em falha
    knowledgeDraft: canSave ? payload.knowledgeDraft : undefined,
  };
}
