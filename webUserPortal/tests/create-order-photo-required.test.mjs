import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../app/customer/customer-portal.tsx', import.meta.url), 'utf8');

test('web create-order form blocks submit without an attached photo', () => {
  const start = source.indexOf('async function submit(event: FormEvent<HTMLFormElement>)');
  assert.ok(start > 0, 'submit handler found');
  const submitBody = source.slice(start, source.indexOf('customerApiFetch<CustomerOrder>("/orders"', start));
  const check = submitBody.indexOf('!photoFiles.some(');
  assert.ok(check > 0, 'photo presence check exists before POST /orders');
  assert.match(submitBody.slice(check), /setSubmitError\("Додайте хоча б одне фото вантажу"\);\s*return;/);
});
