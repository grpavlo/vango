// Логіка власного календаря й вибору часу (без системних вікон).

export const MONTHS = [
  'Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень',
  'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень',
];
export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

export function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function isSameDay(a, b) {
  if (!a || !b) return false;
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Тижні місяця з понеділка; порожні клітинки — null.
export function buildMonthGrid(year, month) {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(new Date(year, month, day));
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function shiftMonth(year, month, delta) {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function isOutOfRange(day, minDate, maxDate) {
  const value = startOfDay(day).getTime();
  if (minDate && value < startOfDay(minDate).getTime()) return true;
  if (maxDate && value > startOfDay(maxDate).getTime()) return true;
  return false;
}

// Обрана дата з часом початкового значення (поле дати не повинно губити години).
export function withDate(base, day) {
  const next = new Date(base || day);
  next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  return next;
}

export function withTime(base, hours, minutes) {
  const next = new Date(base || new Date());
  next.setHours(hours, minutes, 0, 0);
  return next;
}

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatDayTitle(date) {
  return `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()]} ${date.getFullYear()}`;
}

const MONTHS_GENITIVE = [
  'січня', 'лютого', 'березня', 'квітня', 'травня', 'червня',
  'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня',
];

// ── Циферблат (24 год, як на Android): зовнішнє коло 12, 1…11; внутрішнє 00, 13…23.
const FULL_TURN = Math.PI * 2;

// Кут від «12 години» за годинниковою стрілкою, 0…2π.
export function pointAngle(dx, dy) {
  const angle = Math.atan2(dx, -dy);
  return angle < 0 ? angle + FULL_TURN : angle;
}

export function angleToHour(angle, inner) {
  const step = Math.round(angle / (FULL_TURN / 12)) % 12;
  if (inner) return step === 0 ? 0 : step + 12;
  return step === 0 ? 12 : step;
}

export function angleToMinute(angle) {
  return Math.round(angle / (FULL_TURN / 60)) % 60;
}

export function isInnerHour(hour) {
  return hour === 0 || hour > 12;
}

// Позиція підпису на колі радіуса r навколо центру c; position — 0…11 від «12».
export function clockPoint(position, r, c) {
  const angle = position * (FULL_TURN / 12);
  return { x: c + r * Math.sin(angle), y: c - r * Math.cos(angle) };
}

// Кут стрілки (у градусах) для вибраного значення.
export function hourHandDegrees(hour) {
  return (hour % 12) * 30;
}

export function minuteHandDegrees(minute) {
  return minute * 6;
}
