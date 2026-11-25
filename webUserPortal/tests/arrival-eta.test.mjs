import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const customer = fs.readFileSync(new URL('../app/customer/customer-portal.tsx', import.meta.url), 'utf8');
const root = ts.createSourceFile('portal.tsx', customer, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function load(name, bindings = {}) {
  const node = root.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
  const code = ts.transpileModule(node.getText(root), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code + `;${name}`, bindings);
}
const update = load('customerOrderUpdate', { arrivalEtaLabel: load('arrivalEtaLabel') });
test('customer ETA reflects the selected offer, with honest missing and post-pickup states', () => {
  const labels = { UP_TO_15_MIN: 'до 15 хв', UP_TO_30_MIN: 'до 30 хв', UP_TO_1_HOUR: 'до 1 год', SEVERAL_HOURS: 'кілька годин', AT_APPOINTED_TIME: 'на призначений час' };
  for (const status of ['ACCEPTED', 'PENDING']) {
    for (const [selectedDriverArrivalEta, label] of Object.entries(labels))
      assert.equal(update({ status, selectedDriverArrivalEta }), `Прибуде ${label}`);
    for (const selectedDriverArrivalEta of [null, undefined, 'UNKNOWN'])
      assert.equal(update({ status, selectedDriverArrivalEta }), 'Час прибуття не вказано');
  }
  assert.equal(update({ status: 'IN_PROGRESS', selectedDriverArrivalEta: 'UP_TO_15_MIN' }), 'Вантаж у водія');
});
test('driver proposal offers appointed-time radio and submits its normalized value', () => {
  const source = fs.readFileSync(new URL('../app/driver/driver-order.tsx', import.meta.url), 'utf8');
  assert.match(source, /name="arrivalEta" value="AT_APPOINTED_TIME" type="radio"\/>на призначений час/);
  const ast = ts.createSourceFile('driver.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let normalize;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'normalizeArrivalEta') normalize = node;
    ts.forEachChild(node, visit);
  }
  visit(ast);
  const code = ts.transpileModule(normalize.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  assert.equal(vm.runInNewContext(code + ';normalizeArrivalEta')( 'AT_APPOINTED_TIME'), 'AT_APPOINTED_TIME');
  assert.match(source, /arrivalEta: normalizeArrivalEta\(data.get\("arrivalEta"\)\)/);
});
test('API enrichment batches queries, matches assigned driver and clears stale ETA', async () => {
  const code = fs.readFileSync(new URL('../../src/services/selectedDriverArrivalEta.js', import.meta.url), 'utf8');
  const calls = [];
  const module = { exports: {} };
  vm.runInNewContext(code, { module, require: name => name === 'sequelize' ? { Op: { in: 'in' } } : { findAll: async options => {
    calls.push(options);
    return [{ orderId: 1, driverId: 99, arrivalEta: 'UP_TO_15_MIN' }, { orderId: 1, driverId: 7, arrivalEta: 'AT_APPOINTED_TIME' }, { orderId: 1, driverId: 7, arrivalEta: 'UP_TO_1_HOUR' }];
  } } });
  const attach = module.exports.attachSelectedDriverArrivalEta;
  const orders = [{ id: 1, driverId: 7, status: 'ACCEPTED' }, { id: 2, driverId: 8, status: 'PENDING' }, { id: 3, driverId: 7, status: 'CREATED', selectedDriverArrivalEta: 'OLD' }];
  assert.equal(await attach(orders), orders);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].where.status, 'CONFIRMED');
  assert.equal(orders[0].selectedDriverArrivalEta, 'AT_APPOINTED_TIME');
  assert.equal(orders[1].selectedDriverArrivalEta, null);
  assert.equal(orders[2].selectedDriverArrivalEta, null);
  await attach([{ id: 4, status: 'COMPLETED' }]);
  assert.equal(calls.length, 1);
});
test('local proposal total recalculates both fields and handles fractional hours and cleared inputs', () => {
  const source = fs.readFileSync(new URL('../app/driver/driver-order.tsx', import.meta.url), 'utf8');
  const ast = ts.createSourceFile('driver.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'localProposalTotal');
  const code = ts.transpileModule(node.getText(ast), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const total = vm.runInNewContext(code + ';localProposalTotal', { money: n => `${n} грн` });
  for (const [rate, hours, expected] of [['450', '1', '450 грн'], ['450', '2', '900 грн'], ['600', '2', '1200 грн'], ['450', '1.5', '675 грн'], ['', '2', '—'], ['450', '', '—'], ['0', '2', '—'], ['bad', '2', '—']])
    assert.equal(total(rate, hours), expected);
  assert.match(source, /value=\{hourlyRate\} onChange=\{\(event\) => setHourlyRate\(event.target.value\)\}/);
  assert.match(source, /value=\{minHours\} onChange=\{\(event\) => setMinHours\(event.target.value\)\}/);
  assert.match(source, /isLocal\(order\) \? localProposalTotal\(hourlyRate, minHours\) : price/);
});
