import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const customer = fs.readFileSync(new URL('../app/customer/customer-portal.tsx', import.meta.url), 'utf8');
const driverOrder = fs.readFileSync(new URL('../app/driver/driver-order.tsx', import.meta.url), 'utf8');
const driverPortal = fs.readFileSync(new URL('../app/driver/driver-portal.tsx', import.meta.url), 'utf8');

function load(source, names, entry, extra = {}) {
  const ast = ts.createSourceFile('s.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const code = names.map((name) => {
    const node = ast.statements.find((n) => (ts.isFunctionDeclaration(n) && n.name?.text === name)
      || (ts.isVariableStatement(n) && n.declarationList.declarations.some((d) => d.name.getText(ast) === name)));
    assert.ok(node, name);
    return node.getText(ast);
  }).join('\n');
  const js = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  return vm.runInNewContext(`${js}; ${entry}`, { Number, Math, String, Date, ...extra });
}

const outdated = load(customer, ['ASAP_SCHEDULE_LABEL', 'normalizedTimingOption', 'isAsapOrder', 'isOrderDateOutdated'], 'isOrderDateOutdated');
const local = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min);

test('date warning does not show while today\'s load window is still open', () => {
  const order = { loadFrom: local(2026, 11, 27, 9).toISOString(), loadTo: local(2026, 11, 27, 18).toISOString() };
  assert.equal(outdated(order, local(2026, 11, 27, 10)), false);
  assert.equal(outdated(order, local(2026, 11, 27, 23, 59)), false);
});

test('date warning shows from the day after the unload window ends, like the server', () => {
  const order = {
    loadFrom: local(2026, 11, 27, 9).toISOString(), loadTo: local(2026, 11, 27, 18).toISOString(),
    unloadFrom: local(2026, 11, 28, 9).toISOString(), unloadTo: local(2026, 11, 28, 18).toISOString(),
  };
  assert.equal(outdated(order, local(2026, 11, 28, 20)), false);
  assert.equal(outdated(order, local(2026, 11, 29, 0)), true);
});

test('server flag wins and ASAP orders never get the warning', () => {
  assert.equal(outdated({ isDateOutdated: true, loadFrom: local(2030, 1, 1, 9).toISOString() }, local(2026, 11, 27, 10)), true);
  assert.equal(outdated({ timingOption: 'ASAP', loadFrom: local(2020, 1, 1, 9).toISOString() }, local(2026, 11, 27, 10)), false);
});

test('customer portal shows load and unload as a from–to window', () => {
  const range = load(customer, ['customerDateTime', 'customerTime', 'customerDateRange'], 'customerDateRange');
  const sameDay = range(local(2026, 11, 27, 9).toISOString(), local(2026, 11, 27, 18).toISOString());
  assert.match(sameDay, /09:00–18:00$/);
  const twoDays = range(local(2026, 11, 27, 9).toISOString(), local(2026, 11, 28, 18).toISOString());
  assert.match(twoDays, /09:00 – .*28.*18:00$/);
  assert.doesNotMatch(range(local(2026, 11, 27, 9).toISOString(), undefined), /–/);
  assert.match(customer, /customerDateRange\(order\.loadFrom, order\.loadTo\)/);
  assert.match(customer, /customerDateRange\(order\.unloadFrom, order\.unloadTo\)/);
});

test('driver pages show the load window range too', () => {
  assert.match(driverOrder, /windowRange\(order\.loadFrom, order\.loadTo, dateTime\)/);
  assert.match(driverPortal, /windowRange\(order\.loadFrom, order\.loadTo,/);
  const range = load(driverOrder, ['dateTime', 'windowRange'], 'windowRange');
  const format = (value) => new Date(value).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  assert.match(range(local(2026, 11, 27, 9).toISOString(), local(2026, 11, 27, 18).toISOString(), format), /09:00–18:00$/);
  assert.equal(range(local(2026, 11, 27, 9).toISOString(), undefined, format), format(local(2026, 11, 27, 9).toISOString()));
});
