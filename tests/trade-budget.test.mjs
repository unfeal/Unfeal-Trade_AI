import assert from 'node:assert/strict';
import test from 'node:test';
import { solMint, usdcMint } from '../phantom-swap.mjs';
import { checkBudget, makeBudget } from '../trade-budget.mjs';

test('accepts both decimal separators and keeps nine fractional digits', () => {
  assert.deepEqual(makeBudget('1.000000001', '0,000000001', '0.000000002'), {
    balance: '1,000000001',
    budget: '0,000000001',
    target: '0,000000002'
  });
});

test('rejects values smaller than one lamport', () => {
  assert.throws(() => makeBudget('1', '0.0000000001', '1'), /Nachkommastellen/);
});

test('rejects an allocation larger than the entered balance', () => {
  assert.throws(() => makeBudget('0.2', '0.200000001', '1'), /Guthaben nicht überschreiten/);
});

test('requires the target to be at least the allocation', () => {
  assert.throws(() => makeBudget('1', '0.2', '0.199999999'), /Zielbetrag/);
});

test('accepts the exact allocation and rejects a SOL amount one lamport above it', () => {
  const plan = makeBudget('1', '0.1', '0.2');
  assert.doesNotThrow(() => checkBudget(plan, solMint, '0.1'));
  assert.throws(() => checkBudget(plan, solMint, '0.100000001'), /überschreitet/);
});

test('leaves the other mint amounts and missing plans alone', () => {
  const plan = makeBudget('1', '0.1', '0.2');
  assert.doesNotThrow(() => checkBudget(plan, usdcMint, '2'));
  assert.doesNotThrow(() => checkBudget(null, solMint, '2'));
});
