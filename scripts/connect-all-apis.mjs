/**
 * 将商品目录中的全部 API 连接到 custom_tools（目录中每一项一行）。
 * 按名称去重——相同 URL（例如 ViaCEP 邮编与州/街道接口）会分别插入两条。
 */
import { db, uid } from '../server/db.mjs';
import { PUBLIC_API_CATALOG, enrichApiCatalog } from '../server/api-catalog.mjs';

const catalog = enrichApiCatalog(PUBLIC_API_CATALOG);
const existingNames = new Set(
  db.prepare('SELECT name FROM custom_tools').all().map((r) => String(r.name || '').trim().toLowerCase())
);

const insert = db.prepare(
  'INSERT INTO custom_tools (id, name, description, method, url, headers_json, body_template, sample_input, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)'
);

let added = 0;
const now = new Date().toISOString();
for (const item of catalog) {
  const url = String(item.url || '').trim();
  const name = String(item.name || '').trim();
  if (!url || !name) continue;
  const key = name.toLowerCase();
  if (existingNames.has(key)) continue;
  insert.run(
    uid('tool'),
    name,
    item.description || '',
    String(item.method || 'GET').toUpperCase(),
    url,
    JSON.stringify(item.headers || {}),
    item.bodyTemplate || '',
    item.sampleInput || '',
    now
  );
  existingNames.add(key);
  added += 1;
}

const total = db.prepare('SELECT COUNT(*) AS c FROM custom_tools').get().c;
const catalogConnected = catalog.filter((item) =>
  existingNames.has(String(item.name || '').trim().toLowerCase())
).length;
console.log(
  JSON.stringify({
    ok: true,
    added,
    connected: total,
    catalog: catalog.length,
    catalogConnected,
  })
);
