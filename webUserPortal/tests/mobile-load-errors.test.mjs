import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const helperSource = read('../../mobile-app/src/loadError.js');
const helper = (() => {
  const js = ts.transpileModule(helperSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const ctx = { exports: {}, String, TypeError };
  vm.runInNewContext(js, ctx);
  return ctx.exports;
})();

test('network failures get a clear "no connection" message', () => {
  assert.equal(helper.loadErrorMessage(new TypeError('Network request failed')), helper.CONNECTION_ERROR_MESSAGE);
  assert.equal(helper.loadErrorMessage(Object.assign(new Error('x'), { name: 'AbortError' })), helper.CONNECTION_ERROR_MESSAGE);
  assert.match(helper.loadErrorMessage(Object.assign(new Error('boom'), { status: 502 })), /Сервер тимчасово недоступний/);
  assert.equal(helper.loadErrorMessage(Object.assign(new Error('Заборонено'), { status: 403 })), 'Заборонено');
  assert.equal(helper.loadErrorMessage({}, 'fallback'), 'fallback');
});

test('screens show the error instead of staying silently empty', () => {
  const settings = read('../../mobile-app/src/screens/SettingsScreen.js');
  assert.doesNotMatch(settings, /catch \{\s*\}/);
  assert.match(settings, /!loadingProfile && !user && profileError \? \([\s\S]*?<LoadErrorNotice\s+variant="card"[\s\S]*?<AppButton\s+title="Вийти"\s+onPress=\{logout\}/);
  const myOrders = read('../../mobile-app/src/screens/MyOrdersScreen.js');
  assert.match(myOrders, /setLoadError\(loadErrorMessage\(err/);
  assert.match(myOrders, /<LoadErrorNotice message=\{loadError\} onRetry=\{refresh\}/);
  const allOrders = read('../../mobile-app/src/screens/AllOrdersScreen.js');
  assert.match(allOrders, /setLoadError\(loadErrorMessage\(err/);
  assert.match(allOrders, /<LoadErrorNotice message=\{loadError\} onRetry=\{refresh\}/);
});

test('changed mobile files parse', () => {
  for (const f of ['screens/SettingsScreen.js', 'screens/MyOrdersScreen.js', 'screens/AllOrdersScreen.js', 'components/LoadErrorNotice.js', 'loadError.js', 'screens/EditOrderScreen.js', 'screens/OrderFormScreen.js', 'orderForm.js', 'useRouteDistance.js']) {
    const sf = ts.createSourceFile(f, read(`../../mobile-app/src/${f}`), ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
    assert.deepEqual(sf.parseDiagnostics.map(d => d.messageText), [], f);
  }
});

test('auth screens translate network failures instead of showing raw "Network request failed"', () => {
  for (const f of ['PhoneAuthScreen.js', 'LoginScreen.js', 'RegisterScreen.js', 'RoleScreen.js']) {
    const src = read(`../../mobile-app/src/screens/${f}`);
    // Either translates errors itself or through errorDialog (which uses loadErrorMessage).
    assert.match(src, /import \{ loadErrorMessage \} from "\.\.\/loadError";|import \{ errorDialog \} from '\.\.\/errorDialog';/, f);
    assert.doesNotMatch(src, /err(or)?\.message \|\|/, f);
    const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
    assert.deepEqual(sf.parseDiagnostics.map(d => d.messageText), [], f);
  }
});

test('errorDialog translates errors through loadErrorMessage', () => {
  const src = read('../../mobile-app/src/errorDialog.js');
  assert.match(src, /message: loadErrorMessage\(err, fallback\)/);
});
