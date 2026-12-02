// Спільна логіка форми замовлення: створення і редагування користуються
// однаковими правилами типу перевезення, розкладу, перевірок і тіла запиту.

export const DAY_IN_MS = 24 * 60 * 60 * 1000;
export const FREE_DATE_TTL_DAYS = 7;
export const ORDER_TYPE_LOCAL = 'LOCAL';
export const ORDER_TYPE_LONG_DISTANCE = 'LONG_DISTANCE';
export const TIMING_ASAP = 'ASAP';
export const TIMING_WITHIN_1_HOUR = 'WITHIN_1_HOUR';
export const TIMING_SCHEDULED = 'SCHEDULED';
export const LONG_DISTANCE_THRESHOLD_KM = 70;
const TIMINGS = [TIMING_ASAP, TIMING_WITHIN_1_HOUR, TIMING_SCHEDULED];

export function normalizeCityName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function parseLocaleNumber(value) {
  const normalized = String(value ?? '').trim().replace(/\s+/g, '').replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

export function normalizeNumericForApi(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';
  return text.replace(/\s+/g, '').replace(',', '.');
}

export function sameCityLocalHint(city) {
  const name = String(city || '').trim();
  return `Обидві адреси ${name ? `у місті ${name}` : 'в одному місті'}, тому замовлення буде оформлене як місцеве. Далеке перевезення — для маршрутів між різними населеними пунктами або понад 70 км.`;
}

export function isIntraCityRoute(pickupCity, dropoffCity) {
  const pickup = normalizeCityName(pickupCity);
  const dropoff = normalizeCityName(dropoffCity);
  return Boolean(pickup && dropoff && pickup === dropoff);
}

export function isLongDistanceByDistance(distanceKm) {
  return Number.isFinite(Number(distanceKm)) && Number(distanceKm) > LONG_DISTANCE_THRESHOLD_KM;
}

// Понад 70 км — завжди далеке; одне місто — завжди місцеве; інакше — що обрав замовник.
// Те саме правило застосовує сервер.
export function resolveOrderType({ selectedOrderType, pickupCity, dropoffCity, distance }) {
  if (isLongDistanceByDistance(distance)) return ORDER_TYPE_LONG_DISTANCE;
  if (isIntraCityRoute(pickupCity, dropoffCity)) return ORDER_TYPE_LOCAL;
  return selectedOrderType;
}

export function buildDefaultSchedule(now = new Date()) {
  const loadFrom = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0);
  const loadTo = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 18, 0, 0);
  return {
    loadFrom,
    loadTo,
    unloadFrom: new Date(loadFrom.getTime() + DAY_IN_MS),
    unloadTo: new Date(loadTo.getTime() + DAY_IN_MS),
  };
}

export function buildFlexibleSchedule(baseDate = new Date()) {
  const loadFrom = new Date(baseDate);
  const loadTo = new Date(loadFrom.getTime() + 60 * 60 * 1000);
  const freeDateUntil = new Date(loadFrom.getTime() + FREE_DATE_TTL_DAYS * DAY_IN_MS);
  const unloadFrom = new Date(freeDateUntil);
  const unloadTo = new Date(freeDateUntil.getTime() + 60 * 60 * 1000);
  return { loadFrom, loadTo, unloadFrom, unloadTo, freeDateUntil };
}

export function buildQuickSchedule(timingOption = TIMING_ASAP, now = new Date()) {
  const loadFrom = timingOption === TIMING_WITHIN_1_HOUR ? new Date(now.getTime() + 60 * 60 * 1000) : now;
  const loadTo = new Date(loadFrom.getTime() + 60 * 60 * 1000);
  const unloadFrom = new Date(loadTo);
  const unloadTo = new Date(unloadFrom.getTime() + 60 * 60 * 1000);
  return { loadFrom, loadTo, unloadFrom, unloadTo, freeDateUntil: null };
}

// Нова дата початку вікна. Кінець зсувається на стільки ж днів, тож нічне вікно
// (23:55 → 00:55 наступного дня) лишається нічним.
export function moveWindowToDate(from, to, date) {
  const nextFrom = new Date(from);
  nextFrom.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOffset = Math.round(
    (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
      Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / DAY_IN_MS
  );
  const nextTo = new Date(to);
  nextTo.setFullYear(date.getFullYear(), date.getMonth(), date.getDate() + dayOffset);
  return { from: nextFrom, to: nextTo };
}

export function computeCargoVolume(length, width, height) {
  const volume = parseLocaleNumber(length) * parseLocaleNumber(width) * parseLocaleNumber(height);
  return volume > 0 ? volume.toFixed(2) : '0';
}

function savedPoint(order, prefix) {
  if (!order?.[`${prefix}Lat`]) return null;
  return {
    text: order[`${prefix}Location`],
    lat: order[`${prefix}Lat`],
    lon: order[`${prefix}Lon`],
    city: order[`${prefix}City`],
    address: order[`${prefix}Address`],
    country: order[`${prefix}Country`],
    postcode: order[`${prefix}Postcode`],
  };
}

// Початкові значення форми з уже створеного замовлення.
export function orderToFormState(order, hostUrl = '') {
  const pickup = savedPoint(order, 'pickup');
  const dropoff = savedPoint(order, 'dropoff');
  const isLocal = order?.requestedOrderType
    ? order.requestedOrderType === ORDER_TYPE_LOCAL
    : Boolean(order?.isIntraCity);
  return {
    selectedOrderType: isLocal ? ORDER_TYPE_LOCAL : ORDER_TYPE_LONG_DISTANCE,
    localTiming: TIMINGS.includes(order?.timingOption)
      ? order.timingOption
      : order?.freeDate ? TIMING_SCHEDULED : TIMING_ASAP,
    pickup,
    dropoff,
    cargoLength: order?.cargoLength ? String(order.cargoLength) : '',
    cargoWidth: order?.cargoWidth ? String(order.cargoWidth) : '',
    cargoHeight: order?.cargoHeight ? String(order.cargoHeight) : '',
    cargoWeight: order?.cargoWeight ? String(order.cargoWeight) : '',
    loadHelp: Boolean(order?.loadHelp),
    unloadHelp: Boolean(order?.unloadHelp),
    freeDate: Boolean(order?.freeDate),
    payment: order?.payment || 'cash',
    loadFrom: new Date(order?.loadFrom),
    loadTo: new Date(order?.loadTo),
    unloadFrom: new Date(order?.unloadFrom),
    unloadTo: new Date(order?.unloadTo),
    photos: Array.isArray(order?.photos)
      ? order.photos.map((p) => (String(p).startsWith('http') ? p : `${hostUrl}${p}`))
      : [],
    description: order?.cargoType || '',
    systemPrice: order?.price ? String(order.price) : null,
    agreedPrice: Boolean(order?.agreedPrice),
  };
}

export function isSavedPhoto(uri) {
  return /^https?:\/\//.test(String(uri || ''));
}

// Текст помилки розкладу або '' (для вільної дати й швидкого місцевого замовлення не перевіряємо).
export function getScheduleError({ freeDate, isLocalQuickOrder, loadFrom, loadTo, unloadFrom, unloadTo }) {
  if (freeDate || isLocalQuickOrder) return '';
  const loadDay = new Date(loadFrom);
  const unloadDay = new Date(unloadFrom);
  loadDay.setHours(0, 0, 0, 0);
  unloadDay.setHours(0, 0, 0, 0);
  if (unloadDay < loadDay) return 'Дата розвантаження не може бути раніше дати завантаження';
  if (loadTo <= loadFrom || unloadTo <= unloadFrom || unloadFrom < loadFrom) {
    return 'Перевірте дати й час завантаження та розвантаження';
  }
  return '';
}

function appendPoint(fd, prefix, point) {
  if (!point) return;
  fd.append(`${prefix}Location`, point.text);
  fd.append(`${prefix}Lat`, point.lat);
  fd.append(`${prefix}Lon`, point.lon);
  if (point.city) fd.append(`${prefix}City`, point.city);
  if (point.address) fd.append(`${prefix}Address`, point.address);
  if (point.country) fd.append(`${prefix}Country`, point.country);
  if (point.postcode) fd.append(`${prefix}Postcode`, point.postcode);
}

function photoPart(uri) {
  const name = uri.split('/').pop();
  const match = /\.([a-zA-Z0-9]+)$/.exec(name || '');
  return { uri, name, type: match ? `image/${match[1]}` : 'image' };
}

// Тіло POST /orders (mode 'create') або PATCH /orders/:id (mode 'edit').
// В редагуванні незмінена вільна дата не надсилається повторно: інакше сервер
// почав би її семиденне вікно заново. Уже збережені фото не надсилаються.
export function buildOrderFormData(form, { mode = 'create', originalOrder = null, now = new Date() } = {}) {
  const orderType = form.effectiveOrderType;
  const isLocal = orderType === ORDER_TYPE_LOCAL;
  const isQuick = isLocal && form.localTiming !== TIMING_SCHEDULED;
  const freeDate = !isQuick && Boolean(form.freeDate);
  const preserveFreeDate = mode === 'edit' && freeDate && Boolean(originalOrder?.freeDate);
  const schedule = isQuick
    ? buildQuickSchedule(form.localTiming, now)
    : freeDate && !preserveFreeDate
    ? buildFlexibleSchedule(now)
    : {
        loadFrom: form.loadFrom,
        loadTo: form.loadTo,
        unloadFrom: form.unloadFrom,
        unloadTo: form.unloadTo,
        freeDateUntil: preserveFreeDate ? originalOrder.freeDateUntil : null,
      };

  const fd = new FormData();
  fd.append('requestedOrderType', orderType);
  if (isLocal) fd.append('timingOption', form.localTiming);
  appendPoint(fd, 'pickup', form.pickup);
  appendPoint(fd, 'dropoff', form.dropoff);
  if (form.pickup?.city) fd.append('city', form.pickup.city);

  fd.append('cargoType', form.description);
  if (form.cargoLength) fd.append('cargoLength', normalizeNumericForApi(form.cargoLength));
  if (form.cargoWidth) fd.append('cargoWidth', normalizeNumericForApi(form.cargoWidth));
  if (form.cargoHeight) fd.append('cargoHeight', normalizeNumericForApi(form.cargoHeight));
  if (form.cargoWeight) fd.append('cargoWeight', normalizeNumericForApi(form.cargoWeight));
  if (parseLocaleNumber(form.cargoVolume) > 0) fd.append('cargoVolume', normalizeNumericForApi(form.cargoVolume));
  if (form.distance !== null && form.distance !== undefined) fd.append('distance', String(form.distance));

  for (const field of ['loadFrom', 'loadTo', 'unloadFrom', 'unloadTo']) {
    fd.append(field, new Date(schedule[field]).toISOString());
  }
  if (!preserveFreeDate) fd.append('freeDate', freeDate ? 'true' : 'false');
  if (freeDate && schedule.freeDateUntil) {
    fd.append('freeDateUntil', new Date(schedule.freeDateUntil).toISOString());
  }

  fd.append('insurance', 'false');
  fd.append('loadHelp', form.loadHelp ? 'true' : 'false');
  fd.append('unloadHelp', form.unloadHelp ? 'true' : 'false');
  fd.append('payment', form.payment);
  if (!isLocal) {
    fd.append('price', String(Math.round(parseLocaleNumber(form.systemPrice || 0))));
    fd.append('agreedPrice', form.agreedPrice ? 'true' : 'false');
  } else {
    fd.append('agreedPrice', 'false');
  }

  (form.photos || [])
    .filter((uri) => mode === 'create' || !isSavedPhoto(uri))
    .forEach((uri) => fd.append('photos', photoPart(uri)));
  return fd;
}
