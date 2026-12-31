/**
 * Das 21h à meia-noite de Brasília o ISO em UTC já é o dia seguinte. O financeiro tem que usar o dia da operação.
 *   NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-financeiro-depois-das-21h.mjs
 */
import assert from 'node:assert/strict';
import { localDay, operationTimezone } from '../server/db.mjs';

assert.equal(operationTimezone(), 'Asia/Shanghai');
// 上海时区（UTC+8）：UTC 16:00 恰好是上海次日零点。
assert.equal(localDay('2026-12-04T15:59:59.999Z'), '2026-12-04', '上海 23:59:59 仍是当天');
assert.equal(localDay('2026-12-04T16:00:00.000Z'), '2026-12-05', '上海零点翻日');
// Data que já vem pronta não é convertida de novo (senão voltaria um dia).
assert.equal(localDay('2026-12-04'), '2026-12-04');
assert.equal(localDay('2026-01-01'), '2026-01-01');

// Nenhum trecho do financeiro corta a data em UTC.
const fs = await import('node:fs');
for (const f of ['server/finance-v3.mjs', 'server/catalog-v3.mjs']) {
  const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.doesNotMatch(src, /(created_at|paid_at|\bnow)\b[^;\n]*\)?\.slice\(0, 10\)/, `${f} não corta data em UTC`);
}
console.log('OK: financeiro usa o dia de Brasília também depois das 21h.');
