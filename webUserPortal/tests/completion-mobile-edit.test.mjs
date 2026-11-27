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
const mobile = read('../../mobile-app/src/screens/EditOrderScreen.js');
function mobileHarness(overrides = {}) {
  const start = new Date(2026, 10, 23, 23, 55), end = new Date(2026, 10, 24, 0, 55);
  const order = { id: 1, pickupLat: 50, pickupLon: 30, dropoffLat: 50.1, dropoffLon: 30.1,
    pickupCity: 'Київ', dropoffCity: 'Київ', pickupLocation: 'A', dropoffLocation: 'B', distance: 10,
    cargoType: 'cargo', timingOption: 'SCHEDULED', freeDate: false,
    loadFrom: start.toISOString(), loadTo: end.toISOString(), unloadFrom: end.toISOString(),
    unloadTo: new Date(end.getTime() + 3600000).toISOString(), freeDateUntil: new Date(2026, 10, 30).toISOString(), ...overrides };
  const slots = []; let index = 0, submitted, navigation = 0;
  const components = Object.fromEntries(['Screen','View','TouchableOpacity','AppText','KeyboardAwareScrollView','ScrollView',
    'AddressSearchInput','OptionSwitch','CheckBox','DateInput','TimeInput','AppInput','RouteDistanceNotice','PhotoPicker'].map(n => [n, n]));
  const context = { ...components, require: () => require('react/jsx-runtime'), exports: {}, Date, Math, Number, String, Boolean,
    FormData, console, DAY_IN_MS: 86400000, FREE_DATE_TTL_DAYS: 7, LONG_DISTANCE_THRESHOLD_KM: 70,
    ORDER_TYPE_LOCAL: 'LOCAL', ORDER_TYPE_LONG_DISTANCE: 'LONG_DISTANCE', INTRA_CITY_HINT_TEXT: 'hint',
    HOST_URL: '', GOOGLE_PLACES_API_KEY: '', colors: {}, styles: {}, Ionicons: 'Ionicons', AppButton: 'AppButton',
    formatPointAddress: p => p.text, useSafeAreaInsets: () => ({ top: 0 }), useAuth: () => ({ token: 'test' }),
    useToast: () => ({ show() {} }), useRouteDistance: () => ({ distance: order.distance }), useEffect() {},
    useState(initial) { const i = index++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = value; }]; },
    Alert: { alert: (_title, _message, buttons) => buttons?.at(-1).onPress() },
    apiFetch: async (path, options) => { assert.equal(path, '/orders/1'); assert.equal(options.method, 'PATCH'); submitted = options.body; },
  };
  for (const name of ['normalizeCityName','parseLocaleNumber','normalizeNumericForApi','isIntraCityRoute',
    'isLongDistanceByDistance','formatRouteDistanceKm','formatSavedOrderPoint','buildDefaultSchedule','buildFlexibleSchedule','buildQuickSchedule','EditOrderScreen']) {
    vm.runInNewContext(code(mobile, name) + `;this.${name}=${name}`, context);
  }
  function nodes(node) { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
  return { order, get submitted() { return submitted; }, get navigation() { return navigation; },
    render() { index = 0; return nodes(context.EditOrderScreen({ route: { params: { order } }, navigation: { pop: () => navigation++ } })); } };
}
test('mobile edit submits all modes and preserves scheduled overnight ISO values', async () => {
  for (const timingOption of ['ASAP', 'WITHIN_1_HOUR', 'SCHEDULED']) {
    const h = mobileHarness({ timingOption }); const nodes = h.render();
    assert.equal(nodes.find(n => n.type === 'OptionSwitch' && n.props.value === timingOption).props.value, timingOption);
    assert.equal(nodes.filter(n => n.type === 'DateInput').length, timingOption === 'SCHEDULED' ? 4 : 0);
    const before = Date.now(); await nodes.find(n => n.type === 'AppButton').props.onPress();
    await new Promise(setImmediate);
    assert.equal(h.submitted.get('timingOption'), timingOption); assert.equal(h.navigation, 1);
    if (timingOption === 'SCHEDULED') {
      assert.equal(h.submitted.get('loadFrom'), h.order.loadFrom); assert.equal(h.submitted.get('loadTo'), h.order.loadTo);
    } else {
      const offset = timingOption === 'ASAP' ? 0 : 3600000;
      assert.ok(Math.abs(Date.parse(h.submitted.get('loadFrom')) - before - offset) < 2000);
      assert.equal(h.submitted.get('freeDate'), 'false');
    }
  }
});
test('mobile edit preserves free date expiry and switches to quick mode without stale free-date payload', async () => {
  const h = mobileHarness({ freeDate: true }); let nodes = h.render();
  assert.equal(nodes.filter(n => n.type === 'DateInput').length, 0);
  await nodes.find(n => n.type === 'AppButton').props.onPress(); await new Promise(setImmediate);
  assert.equal(h.submitted.get('freeDate'), null); assert.equal(h.submitted.get('freeDateUntil'), h.order.freeDateUntil);
  assert.equal(h.submitted.get('loadFrom'), h.order.loadFrom);
  nodes.find(n => n.type === 'OptionSwitch' && n.props.value === 'SCHEDULED').props.onChange('ASAP');
  nodes = h.render(); await nodes.find(n => n.type === 'AppButton').props.onPress(); await new Promise(setImmediate);
  assert.equal(h.submitted.get('timingOption'), 'ASAP'); assert.equal(h.submitted.get('freeDate'), 'false');
  assert.equal(h.submitted.get('freeDateUntil'), null);
});
test('changing load start date preserves overnight end day and time', () => {
  const h = mobileHarness(); let nodes = h.render();
  nodes.filter(n => n.type === 'DateInput')[0].props.onChange(new Date(2026, 10, 25));
  nodes = h.render(); const dates = nodes.filter(n => n.type === 'DateInput');
  assert.equal(dates[0].props.value.getDate(), 25); assert.equal(dates[1].props.value.getDate(), 26);
  assert.equal(dates[1].props.value.getHours(), 0); assert.equal(dates[1].props.value.getMinutes(), 55);
});

test('mobile edit retains negotiable starting price through toggle, edit and PATCH', async () => {
  const h = mobileHarness({ requestedOrderType: 'LONG_DISTANCE', pickupCity: 'Київ', dropoffCity: 'Львів', distance: 500, price: 2350, agreedPrice: true });
  for (const agreed of [false, true]) {
    let all = h.render();
    all.find(n => n.type === 'CheckBox' && n.props.label === 'Договірна').props.onChange(agreed);
    all = h.render(); let input = all.find(n => n.type === 'AppInput' && n.props.value === '2350');
    assert.ok(input); assert.notEqual(input.props.editable, false);
    await all.find(n => n.type === 'AppButton').props.onPress(); await new Promise(setImmediate);
    assert.equal(h.submitted.get('price'), '2350'); assert.equal(h.submitted.get('agreedPrice'), String(agreed));
  }
  let all = h.render(); all.find(n => n.type === 'AppInput' && n.props.value === '2350').props.onChangeText('3500');
  all = h.render(); await all.find(n => n.type === 'AppButton').props.onPress(); await new Promise(setImmediate);
  assert.equal(h.submitted.get('price'), '3500'); assert.equal(h.submitted.get('agreedPrice'), 'true');
});
