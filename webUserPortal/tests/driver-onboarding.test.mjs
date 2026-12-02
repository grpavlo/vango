import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const source = read('../app/driver/driver-onboarding.tsx');
const compiled = ts.transpileModule(source, { fileName: 'driver-onboarding.tsx', compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
} }).outputText;
function nodes(n) { return !n || typeof n !== 'object' ? [] : [n, ...[n.props?.children].flat(Infinity).flatMap(nodes)]; }
const text = n => [n.props?.children].flat(Infinity).map(c => typeof c === 'string' ? c : c?.props ? text(c) : '').join('');

function loadModule({ storage = new Map(), fetchImpl, location = { href: '' }, state = [] } = {}) {
  let index = 0;
  const react = {
    useState: initial => { const i = index++; if (!(i in state)) state[i] = initial; return [state[i], v => { state[i] = v; }]; },
    useEffect: fn => { fn(); }, useRef: () => ({ current: null }),
  };
  const fetchCalls = [];
  const window = {
    location,
    localStorage: { getItem: k => storage.has(k) ? storage.get(k) : null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) },
  };
  const exports = {};
  vm.runInNewContext(compiled, {
    exports, window, document: {},
    fetch: async (url, options) => { fetchCalls.push([url, options]); return fetchImpl ? fetchImpl(url, options) : { ok: true }; },
    require: id => ({ react, 'react/jsx-runtime': jsx, '../portal-path': { portalPath: p => `/portal${p}` } })[id],
  });
  return { mod: exports, reset: () => { index = 0; }, fetchCalls, storage, location, state };
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

test('web onboarding shows only in the driver cabinet after the profile step with a known unseen flag', () => {
  const { mod } = loadModule();
  const profile = { id: 1, role: 'BOTH', driverOnboardingSeen: false };
  const base = { profile, view: 'map', pending: false, dismissed: false };
  assert.equal(mod.shouldShowWebDriverOnboarding(base), true);
  for (const view of ['filter', 'saved', 'orders', 'settings', 'notifications', 'support']) {
    assert.equal(mod.shouldShowWebDriverOnboarding({ ...base, view }), true, view);
  }
  assert.equal(mod.shouldShowWebDriverOnboarding({ ...base, profile: { ...profile, role: 'DRIVER' } }), true);
  for (const change of [
    { view: 'profile' }, { pending: true }, { dismissed: true }, { profile: null },
    { profile: { ...profile, driverOnboardingSeen: true } }, { profile: { ...profile, driverOnboardingSeen: undefined } },
    { profile: { ...profile, isDispatcher: true } }, { profile: { ...profile, isAdmin: true } }, { profile: { ...profile, role: 'ADMIN' } },
  ]) assert.equal(mod.shouldShowWebDriverOnboarding({ ...base, ...change }), false, JSON.stringify(change));
});

test('buttons save the shared flag and open the map filter or the map', async () => {
  for (const [action, view, href] of [['configureFilter', 'map', '/portal/driver/map/filter'], ['later', 'orders', '/portal/driver/map'], ['later', 'map', '']]) {
    const h = loadModule();
    const result = h.mod.useDriverOnboarding({ id: 5, role: 'BOTH', driverOnboardingSeen: false }, view, 'tok');
    h.reset();
    assert.equal(h.mod.useDriverOnboarding({ id: 5, role: 'BOTH', driverOnboardingSeen: false }, view, 'tok').visible, true);
    result[action]();
    h.reset();
    assert.equal(h.mod.useDriverOnboarding({ id: 5, role: 'BOTH', driverOnboardingSeen: false }, view, 'tok').visible, false);
    assert.equal(h.location.href, href, `${action} on ${view}`);
    const [url, options] = h.fetchCalls.at(-1);
    assert.equal(url, '/api/auth/driver-onboarding');
    assert.equal(options.method, 'PUT');
    assert.equal(options.keepalive, true);
    assert.equal(options.headers.Authorization, 'Bearer tok');
    await flush();
    assert.equal(h.storage.has('vango.webUserPortal.driverOnboardingPending:5'), false);
  }
});

test('an offline save closes the window, keeps it hidden and is retried on the next load', async () => {
  const storage = new Map();
  let online = false;
  const fetchImpl = async () => { if (!online) throw new Error('offline'); return { ok: true }; };
  const profile = { id: 9, role: 'DRIVER', driverOnboardingSeen: false };
  const first = loadModule({ storage, fetchImpl });
  first.mod.useDriverOnboarding(profile, 'map', 'tok').later();
  await flush();
  assert.equal(storage.get('vango.webUserPortal.driverOnboardingPending:9'), '1');

  // Next page load: the server still says "not seen", but the pending key hides it.
  const second = loadModule({ storage, fetchImpl });
  second.mod.useDriverOnboarding(profile, 'map', 'tok'); second.reset();
  assert.equal(second.mod.useDriverOnboarding(profile, 'map', 'tok').visible, false);

  online = true;
  const third = loadModule({ storage, fetchImpl });
  third.mod.useDriverOnboarding(profile, 'map', 'tok');
  await flush();
  assert.equal(storage.has('vango.webUserPortal.driverOnboardingPending:9'), false);
  assert.equal(third.fetchCalls.length, 1);
});

test('dialog has the exact copy, accessible structure and Escape acts as «Пізніше»', () => {
  const { mod } = loadModule();
  assert.equal(mod.DriverOnboardingDialog({ visible: false, onConfigureFilter() {}, onLater() {} }), null);
  let configured = 0, later = 0;
  const root = mod.DriverOnboardingDialog({ visible: true, onConfigureFilter: () => { configured++; }, onLater: () => { later++; } });
  const all = nodes(root);
  const texts = all.map(text);
  for (const copy of ['VanGo', 'СТАРТУЄМО', 'Ми тільки починаємо!', 'Дякуємо, що приєдналися до VanGo!',
    'Зараз ми активно залучаємо замовників на платформу, тому на старті замовлення можуть з’являтися не одразу.',
    'Збережіть пошук і не пропустіть замовлення',
    'Налаштуйте фільтр під свої напрямки й збережіть пошук. Щойно з’явиться відповідне замовлення, ми надішлемо сповіщення, і ви зможете відгукнутися.',
    'Разом розвиваємо VanGo!', 'Налаштувати фільтр', 'Пізніше']) assert.ok(texts.includes(copy), copy);
  const dialog = all.find(n => n.props?.role === 'dialog');
  assert.equal(dialog.props['aria-modal'], 'true');
  assert.equal(all.find(n => n.props?.id === dialog.props['aria-labelledby']).props.children, 'Ми тільки починаємо!');
  // Actions sit outside the scrollable body, so they never cover the text.
  const body = all.find(n => n.props?.className === 'driver-onboarding-body');
  assert.equal(nodes(body).some(n => n.type === 'button'), false);
  assert.ok(nodes(body).some(n => text(n) === 'Разом розвиваємо VanGo!'));
  const buttons = all.filter(n => n.type === 'button');
  buttons.find(n => text(n) === 'Налаштувати фільтр').props.onClick(); assert.equal(configured, 1);
  buttons.find(n => text(n) === 'Пізніше').props.onClick(); assert.equal(later, 1);
  root.props.onKeyDown({ key: 'Escape', preventDefault() {} }); assert.equal(later, 2);
});

test('the driver cabinet mounts the dialog on every page except the profile step', () => {
  const portal = read('../app/driver/driver-portal.tsx');
  assert.match(portal, /useDriverOnboarding\(profile, view, getStoredDriverToken\(\)\)/);
  assert.match(portal, /if \(view === "profile"\) return <DriverProfile profile=\{profile\}\/>;/);
  for (const v of ['settings', 'orders', 'notifications']) assert.match(portal, new RegExp(`view === "${v}"\\) return withOnboarding\\(`));
  assert.match(portal, /return withOnboarding\(<DriverMap /);
});
