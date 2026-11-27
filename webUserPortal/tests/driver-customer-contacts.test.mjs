import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
function code(source, names) {
  const ast = ts.createSourceFile('s.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const parts = [];
  for (const st of ast.statements) {
    const name = ts.isFunctionDeclaration(st) ? st.name?.text
      : ts.isVariableStatement(st) ? st.declarationList.declarations[0].name.getText(ast) : null;
    if (names.includes(name)) parts.push(st.getText(ast));
  }
  assert.equal(parts.length, names.length, names.join(','));
  return ts.transpileModule(parts.join('\n'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
}
const customer = () => ({ id: 7, name: '', phone: '+380501112233', email: 'c@x.ua', rating: 4.8 });
const order = extra => ({ id: 1, customerId: 7, driverId: null, status: 'CREATED', history: [], customer: customer(), ...extra });
const driver = { id: 42, role: 'DRIVER' };

test('REST: driver does not get customer phone/email until assigned', () => {
  const ctx = { Set, String, Boolean, Number, OrderStatus: { ACCEPTED: 'ACCEPTED', IN_PROGRESS: 'IN_PROGRESS', DELIVERED: 'DELIVERED', COMPLETED: 'COMPLETED', CREATED: 'CREATED' },
    parseOrderHistory: h => h || [], DRIVER_PRIVATE_HISTORY_STATUSES: new Set(), DRIVER_REFUSAL_HISTORY_STATUS: 'DRIVER_REFUSAL' };
  const sanitize = vm.runInNewContext(code(read('../../src/controllers/orderController.js'),
    ['hasOrderUserId', 'canUserViewCustomerSide', 'DRIVER_CONTACT_VISIBLE_STATUSES', 'hideCustomerContactsFromDriver', 'sanitizeOrderForUser']) + ';sanitizeOrderForUser', ctx);

  const created = sanitize(order(), driver);
  assert.equal(created.customer.phone, undefined);
  assert.equal(created.customer.email, undefined);
  assert.equal(created.customer.rating, 4.8);
  assert.equal(sanitize(order({ driverId: 99, status: 'ACCEPTED' }), driver).customer.phone, undefined);
  assert.equal(sanitize(order({ driverId: 42, status: 'ACCEPTED' }), driver).customer.phone, '+380501112233');
  assert.equal(sanitize(order(), { id: 7, role: 'CUSTOMER' }).customer.phone, '+380501112233');
  assert.equal(sanitize(order(), { id: 1, role: 'ADMIN' }).customer.phone, '+380501112233');
});

test('WebSocket: same rule, shared payload is not mutated', () => {
  const ctx = { Set, String, parseOrderHistory: h => h || [], DRIVER_PRIVATE_HISTORY_STATUSES: new Set(), DRIVER_REFUSAL_HISTORY_STATUS: 'DRIVER_REFUSAL' };
  const sanitize = vm.runInNewContext(code(read('../../src/ws.js'),
    ['hasOrderUserId', 'DRIVER_CONTACT_VISIBLE_STATUSES', 'withoutCustomerContacts', 'sanitizeOrderForClient']) + ';sanitizeOrderForClient', ctx);
  const shared = order();
  assert.equal(sanitize(shared, { userId: 42, userRole: 'DRIVER' }).customer.phone, undefined);
  assert.equal(shared.customer.phone, '+380501112233');
  assert.equal(sanitize(shared, { userId: 7, userRole: 'CUSTOMER' }).customer.phone, '+380501112233');
  assert.equal(sanitize(order({ driverId: 42, status: 'IN_PROGRESS' }), { userId: 42, userRole: 'DRIVER' }).customer.phone, '+380501112233');
});

test('portal driver card never uses customer phone/email as the name', () => {
  const name = vm.runInNewContext(code(read('../app/driver/driver-order.tsx'), ['cleanText', 'customerName']) + ';customerName', { exports: {} });
  assert.equal(name({ customer: customer() }), 'Замовник № 7');
  assert.equal(name({ customer: { ...customer(), firstName: 'Іван', lastName: 'Петренко' } }), 'Петренко Іван');
});
