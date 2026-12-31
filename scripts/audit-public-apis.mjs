/**
 * 对 ZapFlow 目录中的公共 API 进行真实、安全且非破坏性的审计。
 * 校验 HTTP 状态、超时、响应结构以及是否存在可用数据（不接受空的或报错的 HTTP 200）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { PUBLIC_API_CATALOG } from '../server/api-catalog.mjs';

const UA = 'ZapFlowOS/1.0 Audit (+https://zapflow.local)';
const CONCURRENCY = 6;
const TIMEOUT_MS = 12000;

function validatePayload(tool, status, contentType, rawText, json, byteLength = 0) {
  const ct = String(contentType || '').toLowerCase();
  if (tool.expectBinary) {
    if (ct.startsWith('image/') && byteLength > 64) {
      return { usable: true, sampleKeys: [ct.split(';')[0], `${byteLength}B`] };
    }
    return { usable: false, reason: `期望图片，实际收到 ${ct || '空内容'}`, kind: 'bad_format' };
  }
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return { usable: false, reason: '响应为空' };

  // 在未预期返回 HTML 时，识别错误/拦截类的 HTML 页面
  const looksHtml = /^<!doctype html|^<html/i.test(trimmed);
  if (looksHtml && !tool.expectHtml) {
    if (/cloudflare|just a moment|attention required|access denied|captcha/i.test(trimmed)) {
      return { usable: false, reason: '反爬虫拦截 / Cloudflare (HTML)', kind: 'blocked' };
    }
    return { usable: false, reason: '返回了意外的 HTML，而不是数据', kind: 'bad_format' };
  }

  // 如果是 JSON，检查隐藏在 HTTP 200 中的语义错误
  if (json !== null && json !== undefined) {
    if (Array.isArray(json)) {
      if (json.length === 0) return { usable: false, reason: 'JSON 数组为空', kind: 'empty' };
      return { usable: true, sampleKeys: typeof json[0] === 'object' && json[0] ? Object.keys(json[0]).slice(0, 6) : ['scalar'], count: json.length };
    }
    if (typeof json === 'object') {
      if (json.erro === true || json.error === true) {
        return { usable: false, reason: `JSON 指示错误：${json.message || json.msg || '错误=true'}`, kind: 'semantic_error' };
      }
      if (typeof json.error === 'string' && json.error && Object.keys(json).length <= 3) {
        const authLike = /key|token|auth|unauthorized|forbidden|credential/i.test(json.error);
        return { usable: false, reason: `JSON 错误：${json.error.slice(0, 120)}`, kind: authLike ? 'requires_auth' : 'semantic_error' };
      }
      if (json.status === 'ERROR' || json.status === 'error' || json.status === 'fail' || json.success === false) {
        const msg = String(json.message || json.reason || json.error || 'status=error');
        const authLike = /key|token|auth|plan|upgrade|limit/i.test(msg);
        return { usable: false, reason: msg.slice(0, 120), kind: authLike ? 'requires_auth' : 'semantic_error' };
      }
      // OpenFoodFacts：status === 0 表示未找到商品
      if (tool.id === 'cat_ean' && json.status === 0) {
        return { usable: false, reason: '未找到该 EAN 商品 (status=0)', kind: 'empty' };
      }
      const keys = Object.keys(json);
      if (keys.length === 0) return { usable: false, reason: 'JSON 对象为空', kind: 'empty' };
      return { usable: true, sampleKeys: keys.slice(0, 6) };
    }
    return { usable: true, sampleKeys: [typeof json] };
  }

  // 有效的文本/XML/纯文本（例如 is.gd、icanhazip、rss/xml）
  if (tool.expectText || ct.includes('text/plain') || ct.includes('xml')) {
    if (trimmed.length < 2) return { usable: false, reason: '文本过短', kind: 'empty' };
    if (/^error[:\s]/i.test(trimmed)) return { usable: false, reason: trimmed.slice(0, 120), kind: 'semantic_error' };
    return { usable: true, sampleKeys: ['text'] };
  }

  return { usable: false, reason: `非 JSON 格式（${ct || '未知'}）`, kind: 'bad_format' };
}

async function auditOne(tool) {
  const param = String(tool.sampleInput ?? '').trim();
  const needsInput = String(tool.url || '').includes('{{input}}') || String(tool.bodyTemplate || '').includes('{{input}}');
  const url = String(tool.url || '').replaceAll('{{input}}', encodeURIComponent(param));
  const headers = { ...(tool.headers || {}), 'User-Agent': UA };
  if (tool.id === 'cat_binlist') headers.Accept = 'application/json';
  if (tool.id === 'cat_github' || tool.id === 'cat_github_repos') headers.Accept = 'application/vnd.github+json';

  const started = Date.now();
  try {
    const opts = { method: tool.method || 'GET', headers, signal: AbortSignal.timeout(TIMEOUT_MS) };
    if (opts.method !== 'GET' && tool.bodyTemplate) {
      opts.body = tool.bodyTemplate.replaceAll('{{input}}', param);
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
    }
    const r = await fetch(url, opts);
    const ms = Date.now() - started;
    const contentType = r.headers.get('content-type') || '';
    const buf = tool.expectBinary ? Buffer.from(await r.arrayBuffer()) : null;
    const rawText = buf ? '' : await r.text();
    let json = null;
    if (!buf) {
      try {
        json = JSON.parse(rawText);
      } catch {
        /* not json */
      }
    }

    if (!r.ok) {
      let classification = 'unavailable';
      if (r.status === 401 || r.status === 403) classification = 'requires_auth';
      else if (r.status === 429) classification = 'rate_limited';
      else if (r.status >= 500) classification = 'degraded';
      else if (r.status === 404 || r.status === 400) classification = 'broken_endpoint_or_param';
      return {
        id: tool.id,
        name: tool.name,
        category: tool.category,
        url,
        method: tool.method,
        sampleInput: param,
        needsInput,
        httpStatus: r.status,
        ms,
        ok: false,
        classification,
        reason: `HTTP ${r.status}${json?.message ? `: ${String(json.message).slice(0, 100)}` : ''}`,
      };
    }

    const check = validatePayload(tool, r.status, contentType, rawText, json, buf ? buf.byteLength : rawText.length);
    return {
      id: tool.id,
      name: tool.name,
      category: tool.category,
      url,
      method: tool.method,
      sampleInput: param,
      needsInput,
      httpStatus: r.status,
      ms,
      ok: check.usable,
      classification: check.usable ? 'verified' : (check.kind || 'invalid_payload'),
      reason: check.usable ? 'OK' : check.reason,
      sampleKeys: check.sampleKeys || [],
    };
  } catch (err) {
    const ms = Date.now() - started;
    const msg = err?.name === 'TimeoutError' || /timeout|aborted/i.test(err?.message || '') ? 'Timeout' : (err?.message || String(err));
    return {
      id: tool.id,
      name: tool.name,
      category: tool.category,
      url,
      method: tool.method,
      sampleInput: param,
      needsInput,
      httpStatus: 0,
      ms,
      ok: false,
      classification: msg === 'Timeout' ? 'timeout' : 'network_error',
      reason: msg,
    };
  }
}

async function runPool(items, worker, concurrency) {
  const results = new Array(items.length);
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const cur = idx++;
      results[cur] = await worker(items[cur]);
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => next()));
  return results;
}

const results = await runPool(PUBLIC_API_CATALOG, auditOne, CONCURRENCY);
const summary = {
  total: results.length,
  verified: results.filter((r) => r.ok).length,
  failed: results.filter((r) => !r.ok).length,
  byClassification: {},
};
for (const r of results) {
  summary.byClassification[r.classification] = (summary.byClassification[r.classification] || 0) + 1;
}

const outPath = path.resolve(process.cwd(), 'data', 'api-audit-report.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify({ checkedAt: new Date().toISOString(), summary, results }, null, 2));

console.log(JSON.stringify(summary, null, 2));
console.log('\n--- 失败 / 需注意 ---');
for (const r of results.filter((x) => !x.ok)) {
  console.log(`[${r.classification}] ${r.id} (${r.httpStatus}, ${r.ms}ms) -> ${r.reason} | ${r.url}`);
}
