const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-mobile-module.cjs');

const f = load('src/format.js');
const NB = ' ';

test('гроші з пробілом між тисячами', () => {
  assert.equal(f.formatMoneyUah(12500), `12${NB}500 грн`);
  assert.equal(f.formatMoneyUah('1800'), `1${NB}800 грн`);
  assert.equal(f.formatMoneyUah(700.4), '700 грн');
  assert.equal(f.formatMoneyUah(null), '');
  assert.equal(f.formatMoneyUah('abc'), '');
});

test('дробові числа й дати', () => {
  assert.equal(f.formatDecimal(1.5), '1,5');
  assert.equal(f.formatDecimal(191.756, 0), '192');
  assert.equal(f.formatDate('2026-12-05T09:00:00'), '05.12.2026');
});

test('телефон у форматі +380 67 123 4567', () => {
  assert.equal(f.formatPhone('380671234567'), '+380 67 123 4567');
  assert.equal(f.formatPhone('+380671234567'), '+380 67 123 4567');
  assert.equal(f.formatPhone('12345'), '12345');
});

test('українська множина', () => {
  assert.equal(f.interestedDriversText(1), '1 водій зацікавлений');
  assert.equal(f.interestedDriversText(2), '2 водії зацікавлені');
  assert.equal(f.interestedDriversText(5), '5 водіїв зацікавлено');
  assert.equal(f.interestedDriversText(11), '11 водіїв зацікавлено');
  assert.equal(f.interestedDriversText(22), '22 водії зацікавлені');
});

test('рейтинг без вигаданих 5,0', () => {
  assert.equal(f.getRealRating(0), null);
  assert.equal(f.getRealRating(undefined), null);
  assert.equal(f.ratingSummaryText(null, 0, 'DRIVER'), 'Новий водій · ще немає оцінок');
  assert.equal(f.ratingSummaryText(0, 0, 'CUSTOMER'), 'Новий замовник · ще немає оцінок');
  assert.equal(f.ratingSummaryText(4.83, 12, 'DRIVER'), '★ 4,8 · 12 поїздок');
  assert.equal(f.ratingSummaryText(5, 1, 'CUSTOMER'), '★ 5,0 · 1 замовлення');
});

test('рейтинг 5 від сервера без жодної оцінки не показується', () => {
  // Сервер віддає rating = 5 і ratingCount = 0 для нового водія.
  assert.equal(f.getRealRating(5, 0), null);
  assert.equal(f.ratingSummaryText(5, 0, 'DRIVER', 0), 'Новий водій · ще немає оцінок');
  assert.equal(f.getRealRating(4.5, 2), 4.5);
  // Старий сервер без ratingCount: поведінка як раніше.
  assert.equal(f.getRealRating(5, undefined), 5);
});

test('пояснення про самостійне завершення з’являється лише після першої доби', () => {
  const H = 60 * 60 * 1000;
  assert.equal(f.customerFinishWaitText(60 * H, 12 * H), '');
  assert.equal(f.customerFinishWaitText(48 * H, 24 * H), 'Якщо водій не позначить доставку, через 2 дні ви зможете завершити замовлення самостійно.');
  assert.equal(f.customerFinishWaitText(5 * H, 67 * H), 'Якщо водій не позначить доставку, через 5 годин ви зможете завершити замовлення самостійно.');
  assert.equal(f.customerFinishWaitText(0, 80 * H), '');
});
