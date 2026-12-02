import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const source = read('../app/account-deletion.tsx');

function loadModule(fetchImpl, storage) {
  const module = { exports: {} };
  const states = [];
  let slot = 0;
  const react = { useState(initial) { const i = slot++; if (!(i in states)) states[i] = initial; return [states[i], (v) => { states[i] = v; }]; } };
  const requireStub = (id) => id === 'react' ? react : id === 'react/jsx-runtime' ? jsx : id === './portal-path' ? { portalPath: (p) => '/portal' + p } : { VIcon: 'VIcon' };
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: requireStub, JSON, Array, fetch: fetchImpl, window: { localStorage: storage } });
  return { ...module.exports, render: (props) => { slot = 0; return module.exports.AccountDeletionSection(props); } };
}

function memoryStorage(initial) {
  const map = new Map(Object.entries(initial));
  return { getItem: (k) => map.get(k) ?? null, removeItem: (k) => map.delete(k), key: (i) => [...map.keys()][i] ?? null, get length() { return map.size; }, map };
}

function nodes(n) { return !n || typeof n !== 'object' ? [] : [n, ...[n.props?.children].flat(Infinity).flatMap(nodes)]; }

test('portal deletion explains server refusals in the same words as the app', () => {
  const { deletionErrorMessage } = loadModule(async () => ({}), memoryStorage({}));
  assert.match(deletionErrorMessage(409, 'ACTIVE_ORDERS'), /активні замовлення/);
  assert.match(deletionErrorMessage(403, 'ACCOUNT_BLOCKED'), /заблоковано/);
  assert.match(deletionErrorMessage(401), /Сесія завершилася/);
  assert.match(deletionErrorMessage(429), /Забагато спроб/);
  assert.match(deletionErrorMessage(503), /тимчасово недоступне/);
});

test('portal sends the confirmed DELETE and clears only the session after the server confirms', async () => {
  let request;
  const storage = memoryStorage({ 'vango.webUserPortal.token': 't', 'vango.webUserPortal.kind': 'customer', 'vango.webUserPortal.customerTheme': 'dark', 'vango.webUserPortal.driverOnboardingPending:5': '1' });
  const m = loadModule(async (url, options) => { request = { url, options }; return { ok: true, status: 200, json: async () => ({ status: 'deleted', scope: 'application_data' }) }; }, storage);
  let tree = nodes(m.render({ orderHref: (id) => `/o/${id}` }));
  tree.find((n) => n.type === 'button' && n.props.className === 'account-danger-open').props.onClick();
  tree = nodes(m.render({ orderHref: (id) => `/o/${id}` }));
  await tree.find((n) => n.type === 'button' && n.props.className?.includes('system-modal-danger')).props.onClick();
  assert.equal(request.url, '/api/auth/me');
  assert.equal(request.options.method, 'DELETE');
  assert.equal(request.options.body, JSON.stringify({ confirm: true }));
  assert.equal(storage.getItem('vango.webUserPortal.token'), null);
  assert.equal(storage.getItem('vango.webUserPortal.driverOnboardingPending:5'), null);
  assert.equal(storage.getItem('vango.webUserPortal.customerTheme'), 'dark');
});

test('active orders keep the session and link to each blocking order', async () => {
  const storage = memoryStorage({ 'vango.webUserPortal.token': 't' });
  const m = loadModule(async () => ({ ok: false, status: 409, json: async () => ({ code: 'ACTIVE_ORDERS', orders: [{ id: 7, status: 'ACCEPTED' }] }) }), storage);
  let tree = nodes(m.render({ orderHref: (id) => `/o/${id}` }));
  tree.find((n) => n.type === 'button' && n.props.className === 'account-danger-open').props.onClick();
  tree = nodes(m.render({ orderHref: (id) => `/o/${id}` }));
  await tree.find((n) => n.type === 'button' && n.props.className?.includes('system-modal-danger')).props.onClick();
  tree = nodes(m.render({ orderHref: (id) => `/o/${id}` }));
  assert.equal(storage.getItem('vango.webUserPortal.token'), 't');
  assert.ok(tree.some((n) => n.type === 'a' && n.props.href === '/o/7'));
  assert.equal(tree.some((n) => n.type === 'button' && n.props.className?.includes('system-modal-danger')), false);
});

test('both portals offer account deletion in settings', () => {
  assert.match(read('../app/customer/customer-portal.tsx'), /<AccountDeletionSection orderHref=\{\(id\) => portalPath\(`\/customer\/orders\/\$\{id\}`\)\}\/>/);
  assert.match(read('../app/driver/driver-portal.tsx'), /<AccountDeletionSection orderHref=\{\(id\) => portalPath\(`\/driver\/orders\/\$\{id\}`\)\}\/>/);
});
