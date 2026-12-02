import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
function code(source, name) {
  const ast = ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node; else ts.forEachChild(node, visit); }
  visit(ast); assert.ok(found, name);
  return ts.transpileModule(found.getText(ast).replace(/^export default /, ''), {
    fileName: 'screen.tsx', compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}
const source = read('../../src/controllers/orderController.js');
function response() { return { code: 200, status(n) { this.code = n; return this; }, send(v) { this.body = v; return this; }, json(v) { this.body = v; return this; } }; }
function completionHarness({ status = 'DELIVERED', driverId = 20, pending = false } = {}) {
  const stored = { id: 1, customerId: 10, driverId, status, photos: [], history: [] };
  const notifications = []; let releases = 0;
  const driver = { id: 20, balance: 0, save: async () => { releases++; } };
  const tx = pending ? { status: 'PENDING', amount: 100, serviceFee: 10, save: async () => {} } : null;
  const context = {
    OrderStatus: Object.fromEntries(['CREATED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED'].map(v => [v, v])),
    Order: {
      findByPk: async () => ({ ...stored, toJSON() { return { ...stored }; } }),
      update: async (values, { where }) => {
        if (stored.status !== where.status) return [0];
        Object.assign(stored, values); return [1];
      },
    },
    User: { findByPk: async id => id === 20 ? driver : null },
    Transaction: { findOne: async () => tx },
    hasOrderUserId: (a, b) => String(a) === String(b),
    canCustomerMoveInProgressOrderToHistory: () => false,
    userIncludeWithProfile: () => ({}), broadcastOrder() {},
    applyRoleRatingsToOrderJsons: async v => v, sanitizeOrderForUser: v => v,
    sendUserNotification: async (...args) => notifications.push(args),
    ORDER_UNAVAILABLE_MESSAGE: 'unavailable', Date, Object, Array, console,
  };
  const handler = vm.runInNewContext(code(source, 'updateStatus') + ';updateStatus', context);
  return { stored, notifications, driver, get releases() { return releases; },
    run: async (user = { id: 10, role: 'CUSTOMER' }, initial = { ...stored }) => {
      const res = response();
      await handler({ params: { id: 1 }, body: { status: 'COMPLETED' }, user, order: initial }, res);
      return res;
    } };
}
test('customer completion notifies assigned driver and preserves settlement; repeated requests do not notify', async () => {
  const h = completionHarness({ pending: true });
  assert.equal((await h.run()).code, 200);
  assert.equal(h.stored.status, 'COMPLETED');
  assert.equal(h.notifications.length, 1);
  const [recipient, title, body, data] = h.notifications[0];
  assert.equal(recipient.id, 20); assert.match(title, /Замовник підтвердив доставку/);
  assert.match(body, /№1/); assert.equal(data.orderId, 1); assert.equal(data.navigateTo, 'orderDetail');
  assert.equal(h.driver.balance, 90); assert.equal(h.releases, 1);
  assert.equal((await h.run()).code, 400); assert.equal(h.notifications.length, 1);
});
test('concurrent stale confirmations produce one event and one settlement', async () => {
  const h = completionHarness({ pending: true }); const snapshot = { ...h.stored };
  const results = await Promise.all([h.run(undefined, { ...snapshot }), h.run(undefined, { ...snapshot })]);
  assert.deepEqual(results.map(r => r.code).sort(), [200, 409]);
  assert.equal(h.notifications.length, 1); assert.equal(h.releases, 1);
});
test('other users cannot complete; admin completion and absent driver do not impersonate customer confirmation', async () => {
  for (const user of [{ id: 20, role: 'DRIVER' }, { id: 30, role: 'CUSTOMER' }]) {
    const h = completionHarness(); assert.equal((await h.run(user)).code, 403);
    assert.equal(h.stored.status, 'DELIVERED'); assert.equal(h.notifications.length, 0);
  }
  const admin = completionHarness(); assert.equal((await admin.run({ id: 99, role: 'ADMIN' })).code, 200);
  assert.equal(admin.notifications.length, 0);
  const noDriver = completionHarness({ driverId: null }); assert.equal((await noDriver.run()).code, 200);
  assert.equal(noDriver.notifications.length, 0);
});
// Mobile edit form behaviour (time modes, free date, overnight window, negotiable price)
// is covered by tests/mobile-order-form.test.js against the shared orderForm module.
