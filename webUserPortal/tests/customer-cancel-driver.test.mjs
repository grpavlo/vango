import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../app/customer/customer-portal.tsx', import.meta.url), 'utf8');
const view = source.slice(source.indexOf('function LiveOrderDetailView('), source.indexOf('\nfunction ', source.indexOf('function LiveOrderDetailView(') + 10));

test('customer portal offers "Відмовитися від водія" for an accepted order, like the app', () => {
  assert.match(view, /const canCancelDriver = order\.status === "ACCEPTED" && Boolean\(order\.driverId\);/);
  assert.match(view, /\{canCancelDriver && <button[\s\S]*?>\{cancellingDriver \? "Скасовуємо\.\.\." : "Відмовитися від водія"\}<\/button>\}/);
  assert.match(view, /customerApiFetch<CustomerOrder>\(`\/orders\/\$\{order\.id\}\/cancel-confirmed-driver`, token, \{ method: "POST" \}\)/);
  assert.match(view, /cancelDriverOpen && <CustomerSystemConfirm title="Відмовитися від водія\?"[\s\S]*?onConfirm=\{cancelSelectedDriver\}/);
});
