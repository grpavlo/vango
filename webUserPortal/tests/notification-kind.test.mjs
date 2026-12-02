import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(relativePath) {
  const source = fs.readFileSync(new URL(relativePath, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, Date, Math, String, Number, Boolean, RegExp });
  return module.exports;
}

const portal = loadModule('../app/notification-kind.ts');
const mobile = loadModule('../../mobile-app/src/notificationKind.js');

// Заголовки, які зараз надсилає сервер, плюс старий «Доставку підтверджено».
const samples = [
  ['Водій повідомив про доставку', 'Підтвердьте отримання вантажу', { orderId: 4, navigateTo: 'rateOrder' }, 'action'],
  ['Доставку підтверджено', '', { orderId: 4 }, 'action'],
  ['Замовник пропонує іншу ціну', 'Замовник пропонує 2150 грн за замовлення №11', { orderId: 11 }, 'action'],
  ['Водій готовий виконати замовлення', 'Підтвердіть.', { orderId: 3 }, 'action'],
  ['Нова пропозиція від водія', '', { orderId: 3 }, 'action'],
  ['Оновіть дати замовлення', '', { orderId: 3, reminderStep: 'd1' }, 'action'],
  ['Водій отримав вантаж', '', { orderId: 4 }, 'progress'],
  ['Замовлення прийнято', 'Водій взяв ваш вантаж', { orderId: 4 }, 'progress'],
  ['Водій погодився на вашу ціну', '', { orderId: 5 }, 'done'],
  ['Замовник підтвердив доставку', 'Замовлення №4 виконано', { orderId: 4, eventType: 'ORDER_COMPLETED' }, 'done'],
  ['Замовник обрав іншого водія', 'Замовлення №4', { orderId: 4 }, 'danger'],
  ['Замовлення автоматично закрито', '', { orderId: 4 }, 'danger'],
  ['Відповідь від підтримки VanGo', '', { navigateTo: 'SupportRequest' }, 'info'],
];

test('портал класифікує сповіщення так само, як застосунок', () => {
  for (const [title, body, data, kind] of samples) {
    const p = portal.getNotificationView({ title, body, data });
    const m = mobile.getNotificationView({ title, body, data });
    assert.equal(p.kind, kind, title);
    assert.equal(m.kind, kind, title);
    for (const field of ['title', 'body', 'orderNumber', 'actionLabel']) assert.equal(p[field], m[field], `${title}: ${field}`);
  }
});

test('кожен тип має значок і групи за днем збігаються з застосунком', () => {
  for (const kind of ['action', 'progress', 'done', 'danger', 'info']) assert.ok(portal.NOTIFICATION_ICON[kind]);
  const now = new Date(2026, 11, 1, 12);
  for (const at of [new Date(2026, 11, 1, 8), new Date(2026, 10, 30, 8), new Date(2026, 10, 25, 9), new Date(2025, 0, 2)]) {
    assert.equal(portal.getNotificationDayLabel(at.toISOString(), now), mobile.getNotificationDayLabel(at.toISOString(), now));
  }
});
