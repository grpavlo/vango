import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
function load(source, names, kind = ts.ScriptKind.TSX) {
  const ast = ts.createSourceFile('s.tsx', source, ts.ScriptTarget.Latest, true, kind);
  const parts = names.map(name => {
    const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
    assert.ok(node, name);
    return node.getText(ast);
  });
  const js = ts.transpileModule(parts.join('\n'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  return vm.runInNewContext(`${js}; ({${names.join(',')}})`, { String, Number, exports: {} });
}

test('portal: long-distance form explains why a same-city route becomes local', () => {
  const src = read('../app/customer/customer-portal.tsx');
  const { isSameCityLongDistance } = load(src, ['normalizedCity', 'isSameCityLongDistance']);
  const kyiv = { city: 'Київ' }, kyiv2 = { city: ' київ ' }, lviv = { city: 'Львів' };
  assert.equal(isSameCityLongDistance(kyiv, kyiv2, 12), true);
  assert.equal(isSameCityLongDistance(kyiv, kyiv2, ''), true);
  assert.equal(isSameCityLongDistance(kyiv, kyiv2, 85), false);
  assert.equal(isSameCityLongDistance(kyiv, lviv, 540), false);
  assert.equal(isSameCityLongDistance({ city: '' }, { city: '' }, 5), false);
  assert.match(src, /<AddressFields longDistance=\{longDistance\}[^>]*\/>/);
  assert.match(src, /тому замовлення буде оформлене як місцеве/);
});

test('app: create screen explains same-city downgrade of a long-distance choice', () => {
  const src = read('../../mobile-app/src/screens/OrderFormScreen.js');
  const { sameCityLocalHint } = load(read('../../mobile-app/src/orderForm.js').replace(/^export /gm, ''), ['sameCityLocalHint'], ts.ScriptKind.JSX);
  assert.match(sameCityLocalHint('Київ'), /^Обидві адреси у місті Київ, тому замовлення буде оформлене як місцеве\./);
  assert.match(sameCityLocalHint(''), /^Обидві адреси в одному місті/);
  assert.match(src, /selectedOrderType === ORDER_TYPE_LONG_DISTANCE && isLocalSelected && isSameCityRoute/);
  const sf = ts.createSourceFile('c.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(sf.parseDiagnostics.map(d => d.messageText), []);
});
