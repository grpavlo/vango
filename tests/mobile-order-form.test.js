const {test} = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-mobile-module.cjs');

const f = load('src/orderForm.js');
const HOUR = 3600000;

// Saved order as it comes from the API: Kyiv, scheduled overnight window.
function savedOrder(overrides = {}) {
  const start = new Date(2026, 10, 23, 23, 55);
  const end = new Date(2026, 10, 24, 0, 55);
  return {
    id: 1, orderNumber: 1, pickupLat: 50, pickupLon: 30, dropoffLat: 50.1, dropoffLon: 30.1,
    pickupCity: 'Київ', dropoffCity: 'Київ', pickupLocation: 'A', dropoffLocation: 'B', distance: 10,
    requestedOrderType: 'LOCAL', cargoType: 'cargo', timingOption: 'SCHEDULED', freeDate: false,
    loadFrom: start.toISOString(), loadTo: end.toISOString(), unloadFrom: end.toISOString(),
    unloadTo: new Date(end.getTime() + HOUR).toISOString(),
    freeDateUntil: new Date(2026, 10, 30).toISOString(), photos: ['/uploads/a.jpg'], ...overrides,
  };
}

// Form values the screen would submit for this order, optionally changed.
function editForm(order, changes = {}) {
  const state = f.orderToFormState(order, 'https://host');
  const form = { ...state, cargoVolume: '0', distance: order.distance, ...changes };
  form.effectiveOrderType = f.resolveOrderType({
    selectedOrderType: form.selectedOrderType,
    pickupCity: form.pickup?.city,
    dropoffCity: form.dropoff?.city,
    distance: form.distance,
  });
  return form;
}

test('редагування заповнює форму з замовлення', () => {
  const state = f.orderToFormState(savedOrder({ cargoLength: 1.2, price: 2350, agreedPrice: true }), 'https://host');
  assert.equal(state.selectedOrderType, 'LOCAL');
  assert.equal(state.localTiming, 'SCHEDULED');
  assert.equal(state.pickup.city, 'Київ');
  assert.equal(state.cargoLength, '1.2');
  assert.equal(state.systemPrice, '2350');
  assert.equal(state.agreedPrice, true);
  assert.deepEqual(state.photos, ['https://host/uploads/a.jpg']);
  assert.equal(f.orderToFormState(savedOrder({ timingOption: null, freeDate: true })).localTiming, 'SCHEDULED');
  assert.equal(f.orderToFormState(savedOrder({ requestedOrderType: undefined, isIntraCity: false })).selectedOrderType, 'LONG_DISTANCE');
});

test('тип перевезення: понад 70 км — далеке, одне місто — місцеве, інакше вибір замовника', () => {
  assert.equal(f.resolveOrderType({ selectedOrderType: 'LOCAL', pickupCity: 'Київ', dropoffCity: 'Львів', distance: 540 }), 'LONG_DISTANCE');
  assert.equal(f.resolveOrderType({ selectedOrderType: 'LONG_DISTANCE', pickupCity: 'Київ', dropoffCity: ' київ ', distance: 12 }), 'LOCAL');
  // A local order to a nearby village stays local after editing.
  assert.equal(f.resolveOrderType({ selectedOrderType: 'LOCAL', pickupCity: 'Черкаси', dropoffCity: 'Руська Поляна', distance: 15 }), 'LOCAL');
  assert.match(f.sameCityLocalHint('Київ'), /^Обидві адреси у місті Київ, тому замовлення буде оформлене як місцеве\./);
  assert.match(f.sameCityLocalHint(''), /^Обидві адреси в одному місті/);
});

test('редагування надсилає всі режими часу і зберігає нічне вікно', () => {
  for (const timingOption of ['ASAP', 'WITHIN_1_HOUR', 'SCHEDULED']) {
    const order = savedOrder({ timingOption });
    const now = new Date();
    const fd = f.buildOrderFormData(editForm(order), { mode: 'edit', originalOrder: order, now });
    assert.equal(fd.get('timingOption'), timingOption);
    if (timingOption === 'SCHEDULED') {
      assert.equal(fd.get('loadFrom'), order.loadFrom);
      assert.equal(fd.get('loadTo'), order.loadTo);
    } else {
      const offset = timingOption === 'ASAP' ? 0 : HOUR;
      assert.equal(Date.parse(fd.get('loadFrom')), now.getTime() + offset);
      assert.equal(fd.get('freeDate'), 'false');
    }
  }
});

test('незмінена вільна дата не перезапускає семиденне вікно; швидкий режим її скидає', () => {
  const order = savedOrder({ freeDate: true });
  let fd = f.buildOrderFormData(editForm(order), { mode: 'edit', originalOrder: order });
  assert.equal(fd.get('freeDate'), null);
  assert.equal(fd.get('freeDateUntil'), order.freeDateUntil);
  assert.equal(fd.get('loadFrom'), order.loadFrom);

  fd = f.buildOrderFormData(editForm(order, { localTiming: 'ASAP' }), { mode: 'edit', originalOrder: order });
  assert.equal(fd.get('timingOption'), 'ASAP');
  assert.equal(fd.get('freeDate'), 'false');
  assert.equal(fd.get('freeDateUntil'), null);

  // New order with a free date: the window starts now.
  const now = new Date(2026, 11, 1, 10, 0);
  fd = f.buildOrderFormData(editForm(savedOrder(), { freeDate: true }), { mode: 'create', now });
  assert.equal(fd.get('freeDate'), 'true');
  assert.equal(Date.parse(fd.get('freeDateUntil')), now.getTime() + 7 * 24 * HOUR);
});

test('договірна ціна зберігає суму при перемиканні й редагуванні', () => {
  const order = savedOrder({ requestedOrderType: 'LONG_DISTANCE', dropoffCity: 'Львів', distance: 500, price: 2350, agreedPrice: true });
  for (const agreedPrice of [false, true]) {
    const fd = f.buildOrderFormData(editForm(order, { agreedPrice }), { mode: 'edit', originalOrder: order });
    assert.equal(fd.get('price'), '2350');
    assert.equal(fd.get('agreedPrice'), String(agreedPrice));
  }
  const fd = f.buildOrderFormData(editForm(order, { systemPrice: '3 500' }), { mode: 'edit', originalOrder: order });
  assert.equal(fd.get('price'), '3500');
  // Optional blank starting amount for a negotiable new order.
  const blank = f.buildOrderFormData(editForm(order, { systemPrice: '', agreedPrice: true }), { mode: 'create' });
  assert.equal(blank.get('price'), '0');
  assert.equal(blank.get('agreedPrice'), 'true');
  // Local orders never send a price.
  const local = f.buildOrderFormData(editForm(savedOrder({ price: 900 })), { mode: 'create' });
  assert.equal(local.get('price'), null);
  assert.equal(local.get('agreedPrice'), 'false');
});

test('в редагуванні надсилаються лише нові фото, у створенні — всі', () => {
  const order = savedOrder();
  const photos = ['https://host/uploads/a.jpg', 'file:///tmp/new.png'];
  const edit = f.buildOrderFormData(editForm(order, { photos }), { mode: 'edit', originalOrder: order });
  assert.equal(edit.getAll('photos').length, 1);
  const create = f.buildOrderFormData(editForm(order, { photos: ['file:///a.jpg', 'file:///b.jpg'] }), { mode: 'create' });
  assert.equal(create.getAll('photos').length, 2);
  assert.equal(f.isSavedPhoto('https://host/uploads/a.jpg'), true);
  assert.equal(f.isSavedPhoto('file:///tmp/new.png'), false);
});

test('зміна дати початку зберігає нічний кінець вікна', () => {
  const from = new Date(2026, 10, 23, 23, 55);
  const to = new Date(2026, 10, 24, 0, 55);
  const next = f.moveWindowToDate(from, to, new Date(2026, 10, 25));
  assert.equal(next.from.getDate(), 25);
  assert.equal(next.to.getDate(), 26);
  assert.equal(next.to.getHours(), 0);
  assert.equal(next.to.getMinutes(), 55);
});

test('перевірка розкладу', () => {
  const d = (day, h) => new Date(2026, 11, day, h, 0);
  const base = { freeDate: false, isLocalQuickOrder: false };
  assert.equal(f.getScheduleError({ ...base, loadFrom: d(5, 9), loadTo: d(5, 18), unloadFrom: d(6, 9), unloadTo: d(6, 18) }), '');
  assert.match(f.getScheduleError({ ...base, loadFrom: d(5, 9), loadTo: d(5, 18), unloadFrom: d(4, 9), unloadTo: d(4, 18) }), /раніше дати завантаження/);
  assert.match(f.getScheduleError({ ...base, loadFrom: d(5, 18), loadTo: d(5, 9), unloadFrom: d(6, 9), unloadTo: d(6, 18) }), /Перевірте дати й час/);
  assert.equal(f.getScheduleError({ ...base, freeDate: true, loadFrom: d(5, 18), loadTo: d(5, 9) }), '');
  assert.equal(f.computeCargoVolume('1,2', '0.8', '0,6'), '0.58');
});
