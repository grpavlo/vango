import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
function ast(source) { return ts.createSourceFile('screen.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); }
function find(source, predicate) {
  const root = ast(source); let found;
  function visit(n) { if (!found && predicate(n)) found = n; ts.forEachChild(n, visit); }
  visit(root); assert.ok(found); return found.getText(root);
}
function compile(source) { return ts.transpileModule(source, { fileName: 'screen.tsx', compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
} }).outputText; }
function code(source, name) { return compile(find(source, n => ts.isFunctionDeclaration(n) && n.name?.text === name).replace(/^export default /, '')); }
function load(source, name, bindings) { return vm.runInNewContext(code(source, name) + `;${name}`, bindings); }
function nodes(n) { return !n || typeof n !== 'object' ? [] : [n, ...[n.props?.children].flat(Infinity).flatMap(nodes)]; }
const portal = read('../app/customer/customer-portal.tsx');
const controller = read('../../src/controllers/orderController.js');
function res() { return { statusCode: 200, status(n) { this.statusCode = n; return this; }, send(v) { this.body = v; }, json(v) { this.body = v; } }; }

test('mobile price inputs remain editable and retain the amount when negotiable is toggled', () => {
  for (const file of ['CreateOrderScreen.js', 'EditOrderScreen.js']) {
    const source = read('../../mobile-app/src/screens/' + file);
    const input = find(source, n => ts.isJsxSelfClosingElement(n) && n.tagName.getText() === 'AppInput' &&
      n.attributes.properties.some(p => p.name?.text === 'onChangeText' && p.getText().includes('setSystemPrice')));
    const context = { require: () => jsx, exports: {}, AppInput: 'AppInput', styles: {}, systemPrice: '2350', agreedPrice: false,
      setSystemPrice(v) { context.systemPrice = v; } };
    vm.runInNewContext(compile(`function render() { return ${input}; }`) + ';this.render=render', context);
    for (const agreed of [false, true, false, true]) {
      context.agreedPrice = agreed; let node = context.render();
      assert.equal(node.props.value, context.systemPrice); assert.notEqual(node.props.editable, false);
      node.props.onChangeText('3500'); node = context.render(); assert.equal(node.props.value, '3500');
    }
  }
});

test('mobile create sends the entered starting price with or without negotiation, including optional blank', async () => {
  const source = read('../../mobile-app/src/screens/CreateOrderScreen.js');
  for (const agreedPrice of [false, true]) for (const systemPrice of ['2350', ...(agreedPrice ? [''] : [])]) {
    const dates = { loadFrom: new Date(), loadTo: new Date(), unloadFrom: new Date(), unloadTo: new Date() };
    let body;
    const handler = load(source, 'create', { FormData, Math, String, console, ...dates,
      isLocalQuickOrder: false, freeDate: false, effectiveOrderType: 'LONG_DISTANCE', isLocalSelected: false,
      pickup: null, dropoff: null, description: 'cargo', cargoLength: '', cargoWidth: '', cargoHeight: '', cargoWeight: '', cargoVolume: '0',
      parseLocaleNumber: Number, distance: 100, loadHelp: false, unloadHelp: false, payment: 'cash',
      isEffectiveLocalOrder: false, photos: [], agreedPrice, systemPrice, adjust: 0, token: 'test',
      resetForm() {}, navigation: { navigate() {} }, apiFetch: async (_path, options) => { body = options.body; } });
    await handler(); assert.ok(body); assert.equal(body.get('price'), systemPrice || '0');
    assert.equal(body.get('agreedPrice'), String(agreedPrice));
  }
});

test('backend create retains a negotiated starting amount and permits no starting amount', async () => {
  for (const price of ['2350', '0']) {
    let stored;
    const handler = load(controller, 'createOrder', { console, Date, Number, parseFloat,
      parseFiniteNumber: v => v == null ? null : Number(v), normalizeBoolean: v => v === 'true',
      getDrivingDistanceKm: async () => 100, resolveRequestedOrderType: () => 'LONG_DISTANCE',
      RequestedOrderType: { LOCAL: 'LOCAL' }, isEffectiveIntraCity: () => false,
      Order: { create: async values => { stored = { ...values, id: 1, orderNumber: 1 }; return stored; } },
      broadcastOrder() {}, notifyDriversAboutSavedSearchMatch: async () => {},
    });
    const response = res(); await handler({ user: { id: 10 }, body: { price, agreedPrice: 'true' } }, response);
    assert.equal(response.statusCode, 200); assert.ok(stored); assert.equal(stored.price, Number(price)); assert.equal(stored.agreedPrice, true);
    assert.equal(response.body.price, Number(price));
  }
});

function detailHarness({ status = 'CREATED', driverId = null, fails = false, token = 'test' } = {}) {
  let index = 0; const slots = []; const requests = [];
  const order = { id: 1, customerId: 10, status, driverId };
  const context = { require: () => jsx, exports: {}, Error, Number, Boolean, window: { location: { href: "" } },
    useState(initial) { const i = index++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { slots[i] = v; }]; }, useEffect() {},
    getStoredUserToken: () => token, customerApiFetch: async (path, auth, options) => { requests.push({ path, auth, options }); if (fails) throw new Error('Не вдалося видалити замовлення'); },
    portalPath: p => '/portal' + p, customerMoney: () => '', customerOrderPrice: () => '', customerTimelineEntries: () => [], orderPhotoSections: () => [],
    orderDateUpdateHint: () => '', customerDateTime: () => '', customerRoute: () => '', orderTab: () => '', customerStatusLabel: () => '',
    orderAddress: () => '', customerLoadDateTime: () => '', customerUnloadDateTime: () => '', orderDimensions: () => '', orderSchedule: () => '',
    ...Object.fromEntries(['VIcon', 'FactVisual', 'OrderReceivedRatingCard', 'CustomerRatingCard', 'DriverOffers', 'OrderEditForm', 'CustomerSystemConfirm'].map(n => [n, n])),
  };
  const Component = load(portal, 'LiveOrderDetailView', context);
  return { requests, get destination() { return context.window.location.href; }, render() { index = 0; return nodes(Component({ order, responses: [], onOrderUpdated() {}, onResponsesUpdated() {} })); } };
}

test('portal deletion asks confirmation, sends DELETE, and navigates to a fresh list with success notice', async () => {
  const h = detailHarness(); let all = h.render();
  all.find(n => n.type === 'button' && n.props.children === 'Видалити замовлення').props.onClick();
  assert.equal(h.requests.length, 0);
  all = h.render(); let dialog = all.find(n => n.type === 'CustomerSystemConfirm');
  dialog.props.onCancel(); assert.equal(h.render().some(n => n.type === 'CustomerSystemConfirm'), false);
  h.render().find(n => n.type === 'button' && n.props.children === 'Видалити замовлення').props.onClick();
  dialog = h.render().find(n => n.type === 'CustomerSystemConfirm'); await dialog.props.onConfirm();
  assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, '/orders/1'); assert.equal(h.requests[0].options.method, 'DELETE');
  assert.equal(h.destination, '/portal/customer/orders?deleted=1');
});

test('portal keeps the order after failed DELETE and hides deletion outside allowed states', async () => {
  const h = detailHarness({ fails: true });
  h.render().find(n => n.type === 'button' && n.props.children === 'Видалити замовлення').props.onClick();
  await h.render().find(n => n.type === 'CustomerSystemConfirm').props.onConfirm();
  const all = h.render(); assert.equal(h.destination, ''); assert.ok(all.some(n => n.props.children === 'Не вдалося видалити замовлення'));
  assert.ok(all.some(n => n.type === 'button' && n.props.children === 'Видалити замовлення'));
  for (const status of ['ACCEPTED', 'IN_PROGRESS', 'DELIVERED', 'COMPLETED', 'CANCELLED']) {
    assert.equal(detailHarness({ status }).render().some(n => n.type === 'button' && n.props.children === 'Видалити замовлення'), false);
  }
  assert.equal(detailHarness({ driverId: 20 }).render().some(n => n.type === 'button' && n.props.children === 'Видалити замовлення'), false);
});

test('server deletion rejects non-owners and non-created orders while CUSTOMER and BOTH retain access', async () => {
  const authorize = load(read('../../src/middlewares/auth.js'), 'authorize', { isTestAccountPhone: () => false });
  for (const role of ['CUSTOMER', 'BOTH']) { let allowed = false; authorize(['CUSTOMER'])({ user: { role } }, res(), () => { allowed = true; }); assert.equal(allowed, true); }
  for (const [customerId, status, expected] of [[10, 'CREATED', true], [20, 'CREATED', false], [10, 'COMPLETED', false], [10, 'IN_PROGRESS', false]]) {
    let destroyed = false, broadcast = false;
    const handler = load(controller, 'deleteOrder', { Order: { findByPk: async () => ({ id: 1, customerId, status, destroy: async () => { destroyed = true; } }) }, broadcastDelete: () => { broadcast = true; } });
    const response = res(); await handler({ params: { id: 1 }, user: { id: 10 } }, response);
    assert.equal(destroyed, expected); assert.equal(broadcast, expected); assert.equal(response.statusCode, expected ? 200 : 400);
  }
});

test('fresh order list shows deletion success once and clears the query marker', () => {
  const slots = []; let index = 0, effect, replaced;
  const context = { require: () => jsx, exports: {}, URL, Object,
    useState(initial) { const i = index++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { slots[i] = v; }]; },
    useEffect(fn) { effect = fn; }, window: { location: { href: 'https://example.test/portal/customer/orders?deleted=1' }, history: { state: null, replaceState: (_state, _title, url) => { replaced = url; } } },
    orderTab: () => '', portalPath: p => '/portal' + p, VIcon: 'VIcon', OrderViewSwitch: 'OrderViewSwitch', CustomerOrderRow: 'CustomerOrderRow', CustomerOrdersKanban: 'CustomerOrdersKanban',
  };
  const Component = load(portal, 'LiveOrdersView', context);
  Component({ orders: [] }); effect(); index = 0;
  assert.ok(nodes(Component({ orders: [] })).some(n => n.props.role === 'status' && n.props.children === 'Замовлення видалено'));
  assert.equal(replaced, 'https://example.test/portal/customer/orders');
});
