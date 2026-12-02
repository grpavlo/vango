import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../app/customer/customer-portal.tsx', import.meta.url), 'utf8');

function load(names, entry) {
  const ast = ts.createSourceFile('s.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const code = names.map((name) => {
    const node = ast.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === name);
    assert.ok(node, name);
    return node.getText(ast);
  }).join('\n');
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  return vm.runInNewContext(`${js}; ${entry}`, { Number, Math, String, Boolean });
}

const label = load(['customerStatusLabel', 'customerKnownStatus', 'customerMoney', 'customerTimelineLabel'], 'customerTimelineLabel');
const at = '2026-11-27T10:00:00Z';

test('price set while selecting a driver reads as agreement, not a change', () => {
  const entries = [
    { status: 'CREATED', at },
    { status: 'PRICE_UPDATED', at, field: 'price', toPrice: 1500, changedByRole: 'CUSTOMER', changedById: 7 },
    { status: 'ACCEPTED', at, changedByRole: 'CUSTOMER', changedById: 7 },
  ];
  const text = label(entries, 1).replace(/\s/g, ' ');
  assert.match(text, /^Замовник погодив ціну 1 500 грн$/);
  assert.equal(label(entries, 2), 'Водій в дорозі');
});

test('a real price change shows from and to', () => {
  const entries = [
    { status: 'CREATED', at },
    { status: 'PRICE_UPDATED', at, field: 'price', fromPrice: 1000, toPrice: 1200, changedByRole: 'CUSTOMER', changedById: 7 },
  ];
  assert.match(label(entries, 1).replace(/\s/g, ' '), /^Замовник змінив ціну з 1 000 грн на 1 200 грн$/);
});

test('a first price without previous value reads as a proposal', () => {
  const entries = [
    { status: 'PRICE_UPDATED', at, field: 'finalPrice', toPrice: 900, changedByRole: 'DRIVER', changedById: 3 },
    { status: 'ACCEPTED', at, changedByRole: 'CUSTOMER', changedById: 7 },
  ];
  assert.equal(label(entries, 0), 'Водій запропонував фінальну ціну 900 грн');
});

test('the generic "Ціну змінено" label is no longer used in the customer timeline', () => {
  assert.match(source, /<strong>\{customerTimelineLabel\(timelineEntries, index\)\}<\/strong>/);
  assert.doesNotMatch(source, /<strong>\{customerStatusLabel\(entry\.status\)\}<\/strong>/);
});

test('driver refusal uses the server labels instead of raw codes', () => {
  const entries = [
    { status: 'ACCEPTED', at },
    { status: 'DRIVER_REFUSAL', at, label: 'Відмова водія' },
    { status: 'CREATED', at, reason: 'DRIVER_REFUSAL', label: 'Замовлення знову в активному пошуку' },
    { status: 'CREATED', at, label: 'Створено' },
  ];
  assert.equal(label(entries, 1), 'Відмова водія');
  assert.equal(label(entries, 2), 'Замовлення знову в активному пошуку');
  assert.equal(label(entries, 3), 'Створено');
  assert.equal(label([{ status: 'ACCEPTED', at, label: 'Щось інше' }], 0), 'Водій в дорозі');
});
