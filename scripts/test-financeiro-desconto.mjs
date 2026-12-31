/**
 * Desconto, taxa e imposto não podem ser negativos, e o desconto não passa do valor.
 *   NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 node scripts/test-financeiro-desconto.mjs
 */
import assert from 'node:assert/strict';

if (process.env.NODE_ENV !== 'test' || process.env.ZAPFLOW_TEST_MEMORY !== '1') {
  throw new Error('Execute com NODE_ENV=test ZAPFLOW_TEST_MEMORY=1 para usar o banco isolado em memória.');
}

const { createFinancialEntry } = await import('../server/finance-v3.mjs');
const base = { entry_type: 'income', title: 'Venda', amount: 100 };

assert.throws(() => createFinancialEntry({ ...base, discount: -30 }), /折扣不能为负数/);
assert.throws(() => createFinancialEntry({ ...base, fee: -5 }), /手续费不能为负数/);
assert.throws(() => createFinancialEntry({ ...base, tax_cents: -100 }), /税费不能为负数/);
assert.throws(() => createFinancialEntry({ ...base, discount: 150 }), /折扣不能大于/);
assert.throws(() => createFinancialEntry({ ...base, amount_cents: 'abc' }), /大于 0/);

const ok = createFinancialEntry({ ...base, discount: 10, fee: 2, tax: 3 }).entries[0];
assert.equal(ok.discount_cents, 1000);

console.log('✅ Desconto, taxa e imposto validados.');
