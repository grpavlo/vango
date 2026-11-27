import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../../mobile-app/src/screens/EditOrderScreen.js', import.meta.url), 'utf8');
function load(name) {
  const ast = ts.createSourceFile('s.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
  assert.ok(node, name);
  return vm.runInNewContext(`${node.getText(ast)}; ${name}`, { Number, Math, String });
}

test('edit screen formats saved distance to one decimal', () => {
  const format = load('formatRouteDistanceKm');
  assert.equal(format(3.5729), '3,6');
  assert.equal(format(12), '12');
  assert.equal(format('190.04'), '190');
  assert.equal(format(null), '0');
  assert.equal(format('abc'), null);
});

test('edit screen hides old distance on route error and uses an edit-appropriate hint', () => {
  assert.match(source, /\{distance !== null && !routeError && formatRouteDistanceKm\(distance\) !== null && \(/);
  assert.doesNotMatch(source, /Створіть замовлення/);
  assert.match(source, /const INTRA_CITY_HINT_TEXT = "Водії надішлють пропозиції з погодинною оплатою";/);
});
