// Спільне форматування чисел, грошей, дат, телефонів, рейтингу й відмінків.
// Один вигляд у всіх екранах обох ролей.

const NBSP = ' ';

function groupThousands(intString) {
  return intString.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

// «12 500 грн». Порожнє/некоректне значення → ''.
export function formatMoneyUah(value) {
  if (value === null || value === undefined || value === '') return '';
  const num = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(num)) return '';
  const rounded = Math.round(num);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${groupThousands(String(Math.abs(rounded)))} грн`;
}

// Дробове число з комою: 1.5 → «1,5». digits — максимум знаків після коми.
export function formatDecimal(value, digits = 1) {
  const num = Number(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(num)) return '';
  const factor = 10 ** digits;
  const rounded = Math.round(num * factor) / factor;
  const [intPart, frac] = String(Math.abs(rounded)).split('.');
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${groupThousands(intPart)}${frac ? `,${frac}` : ''}`;
}

// «05.12.2026». Приймає Date, ISO-рядок або «YYYY-MM-DD».
export function formatDate(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// «+380 67 123 4567». Не-український або неповний номер повертаємо як є.
export function formatPhone(value) {
  const raw = String(value || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('380')) {
    return `+380 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return raw;
}

// Українська множина: pluralUk(5, ['водій', 'водії', 'водіїв']) → 'водіїв'.
export function pluralUk(count, [one, few, many]) {
  const n = Math.abs(Math.floor(Number(count) || 0));
  const lastTwo = n % 100;
  const last = n % 10;
  if (last === 1 && lastTwo !== 11) return one;
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
}

// «2 водії зацікавлені», «5 водіїв зацікавлено».
export function interestedDriversText(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const verb = pluralUk(n, ['зацікавлений', 'зацікавлені', 'зацікавлено']);
  return `${n} ${pluralUk(n, ['водій', 'водії', 'водіїв'])} ${verb}`;
}

// Рейтинг без вигаданого значення: null, якщо оцінок ще немає.
// Бекенд для користувача без оцінок досі віддає rating = 5 (для старих клієнтів),
// тому вирішальною є кількість оцінок ratingCount, якщо сервер її надіслав.
export function getRealRating(value, ratingCount) {
  if (ratingCount !== undefined && ratingCount !== null) {
    const count = Number(ratingCount);
    if (Number.isFinite(count) && count <= 0) return null;
  }
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 ? rating : null;
}

export function getCompletedCount(value) {
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
}

// Підпис лічильника виконаних: «12 поїздок» для водія, «12 замовлень» для замовника.
export function completedOrdersText(count, role) {
  const n = getCompletedCount(count);
  const forms = role === 'CUSTOMER'
    ? ['замовлення', 'замовлення', 'замовлень']
    : ['поїздка', 'поїздки', 'поїздок'];
  return `${n} ${pluralUk(n, forms)}`;
}

// Рядок рейтингу: «★ 4,8 · 12 поїздок» або «Новий водій · ще немає оцінок».
// role — чий це рейтинг (DRIVER / CUSTOMER).
export function ratingSummaryText(rating, completed, role, ratingCount) {
  const real = getRealRating(rating, ratingCount);
  if (!real) {
    return `${role === 'CUSTOMER' ? 'Новий замовник' : 'Новий водій'} · ще немає оцінок`;
  }
  return `★ ${formatRating(real)} · ${completedOrdersText(completed, role)}`;
}

// «4,8» (завжди один знак після коми).
export function formatRating(value) {
  const real = getRealRating(value);
  if (!real) return '';
  return real.toFixed(1).replace('.', ',');
}

// Номер замовлення для людей: orderNumber, а якщо його немає — id.
// Приймає замовлення або вже готовий номер.
export function orderDisplayNumber(orderOrNumber) {
  if (orderOrNumber && typeof orderOrNumber === 'object') {
    return orderOrNumber.orderNumber || orderOrNumber.id || '';
  }
  return orderOrNumber ?? '';
}

// Пояснення під замовленням «Вантаж у водія», поки замовник ще не може завершити його сам.
// Перший день мовчимо: це звичайна доставка, а не збій.
export function customerFinishWaitText(remainingMs, elapsedMs) {
  const DAY = 24 * 60 * 60 * 1000;
  if (!(remainingMs > 0) || elapsedMs < DAY) return '';
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  const when = hours >= 24
    ? `${Math.ceil(hours / 24)} ${pluralUk(Math.ceil(hours / 24), ['день', 'дні', 'днів'])}`
    : `${hours} ${pluralUk(hours, ['годину', 'години', 'годин'])}`;
  return `Якщо водій не позначить доставку, через ${when} ви зможете завершити замовлення самостійно.`;
}
