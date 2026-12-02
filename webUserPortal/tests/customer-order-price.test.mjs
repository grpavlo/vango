import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
const source = fs.readFileSync(new URL('../app/customer/customer-portal.tsx', import.meta.url), 'utf8');
const root = ts.createSourceFile('portal.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function load(name, bindings = {}) {
  const node = root.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
  assert.ok(node);
  const code = ts.transpileModule(node.getText(root), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  return vm.runInNewContext(code + `;${name}`, { exports: {}, require: () => jsx, ...bindings });
}
const customerMoney = load('customerMoney');
const customerOrderPrice = load('customerOrderPrice', { customerMoney });
test('local orders without an agreed amount ask for a driver price; selected offer replaces placeholder', () => {
  for (const local of [{ requestedOrderType: 'LOCAL' }, { isIntraCity: true }]) {
    for (const empty of [undefined, null, 0, '0', '', NaN]) {
      assert.equal(customerOrderPrice({ ...local, price: 0, finalPrice: empty }), 'Пропонується водієм');
    }
    assert.equal(customerOrderPrice({ ...local, price: 0, finalPrice: 2350 }), customerMoney(2350));
  }
});
test('long-distance starting prices distinguish negotiable, blank and fixed amounts', () => {
  const order = { requestedOrderType: 'LONG_DISTANCE' };
  assert.equal(customerOrderPrice({ ...order, price: 1000, agreedPrice: true }), `${customerMoney(1000)} · Договірна`);
  for (const price of [undefined, null, 0, '0', '', -1, Infinity]) {
    assert.equal(customerOrderPrice({ ...order, price, agreedPrice: true }), 'Договірна');
  }
  assert.equal(customerOrderPrice({ ...order, price: 1000, agreedPrice: false }), customerMoney(1000));
  assert.equal(customerOrderPrice({ ...order, price: '1000', finalPrice: '2350', agreedPrice: true }), customerMoney(2350));
});
function texts(node) {
  if (node == null || typeof node === 'boolean') return [];
  if (typeof node !== 'object') return [String(node)];
  return [node.props?.children].flat(Infinity).flatMap(texts);
}
test('list and kanban render the same price before and after driver selection', () => {
  const bindings = { customerOrderPrice, portalPath: p => p, customerOrderBadgeLabel: () => '', customerRoute: () => '',
    customerOrderUpdate: () => '', customerInitials: () => '', customerDisplayName: () => '', orderTab: () => '', customerDate: () => '', VIcon: 'icon',
    customerStatusChip: () => ({ label: '', tone: 'neutral' }), customerDriverName: () => '' };
  for (const name of ['CustomerOrderRow', 'CustomerKanbanCard']) {
    const render = load(name, bindings);
    for (const order of [
      { id: 1, requestedOrderType: 'LOCAL', price: 0 },
      { id: 1, requestedOrderType: 'LOCAL', price: 0, finalPrice: 2350 },
      { id: 1, requestedOrderType: 'LONG_DISTANCE', price: 1000, agreedPrice: true },
      { id: 1, requestedOrderType: 'LONG_DISTANCE', price: 0, agreedPrice: true },
    ]) assert.ok(texts(render({ order })).includes(customerOrderPrice(order)));
  }
});
