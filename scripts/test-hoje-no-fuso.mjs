/**
 * "Hoje" é o dia no fuso da operação, não o dia em UTC.
 * Às 23:30 de Brasília (02:30Z do dia seguinte), conta que vence hoje não está atrasada.
 *   NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-hoje-no-fuso.mjs
 */
import assert from 'node:assert/strict';

if (process.env.NODE_ENV !== 'test' || process.env.ZAPFLOW_TEST_MEMORY !== '1') {
  throw new Error('Execute com NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 para usar o banco isolado em memória.');
}

// 时钟固定在 2026-12-03 00:30（上海）= 2026-12-02 16:30 UTC（UTC 仍是前一天）。
const RealDate = Date;
const fixed = RealDate.parse('2026-12-02T16:30:00Z');
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [fixed]));
  }
  static now() {
    return fixed;
  }
};

const { localDate } = await import('../server/db.mjs');
const { createFinancialEntry, computeFinancialOverview } = await import('../server/finance-v3.mjs');

assert.equal(localDate(), '2026-12-03', '今天（上海时区）已经是 12/03');

const out = createFinancialEntry({ entry_type: 'income', title: 'Mensalidade', amount: 100, due_date: '2026-12-03' });
assert.equal(out.entries[0].status, 'pending', 'vence hoje: pendente, não atrasada');

const overview = computeFinancialOverview({ days: 30 });
assert.equal(overview.summary.arOverdueBrl, 0, 'nada atrasado no resumo');

console.log('✅ "Hoje" segue o fuso da operação.');
