import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Create and edit share one form (OrderFormScreen); edit is a thin wrapper.
const form = fs.readFileSync(new URL('../../mobile-app/src/screens/OrderFormScreen.js', import.meta.url), 'utf8');
const edit = fs.readFileSync(new URL('../../mobile-app/src/screens/EditOrderScreen.js', import.meta.url), 'utf8');

test('edit screen reuses the create form', () => {
  assert.match(edit, /<OrderFormScreen mode="edit" order=\{route\.params\.order\}/);
});

test('form hides old distance on route error and rounds the saved distance', () => {
  assert.match(form, /!routeError && distance !== null && Number\.isFinite\(Number\(distance\)\)/);
  assert.match(form, /`≈ \$\{Math\.round\(Number\(distance\)\)\} км дорогою`/);
  assert.doesNotMatch(form, /Створіть замовлення/);
});
