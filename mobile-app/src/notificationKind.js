// Тип сповіщення для списку: що з ним робити користувачу.
//   action   — потрібна дія (жовтий «!»), у рядку є кнопка;
//   progress — змінився етап замовлення (синя стрілка);
//   done     — добра новина або завершення (зелена галочка);
//   danger   — відмова, скасування, закриття (червоний хрестик);
//   info     — довідкове (сіре «i»): оцінки, підтримка, нові замовлення.
// Сервер не передає тип у даних push, тому визначаємо його за заголовком і даними.
// Так працюють і сповіщення, збережені до цієї зміни.

const RULES = [
  {
    kind: 'action',
    test: ({ text, data }) =>
      data.navigateTo === 'rateOrder' || /повідомив про доставку|доставку підтверджено/.test(text),
    title: 'Підтвердьте доставку',
    body: 'Водій повідомив, що доставив вантаж.',
    actionLabel: 'Підтвердити доставку',
    openOrder: true,
  },
  {
    kind: 'action',
    test: ({ text }) => /пропонує іншу ціну/.test(text),
    actionLabel: 'Відповісти на ціну',
    openOrder: true,
  },
  {
    kind: 'action',
    test: ({ text }) => /готовий виконати/.test(text),
    actionLabel: 'Підтвердити водія',
    openOrder: true,
  },
  {
    kind: 'action',
    test: ({ text }) => /нова пропозиція від водія|відгукнувся/.test(text),
    actionLabel: 'Переглянути пропозицію',
    openOrder: true,
  },
  {
    kind: 'action',
    test: ({ text, data }) => Boolean(data.reminderStep) || /оновіть дати/.test(text),
    actionLabel: 'Оновити дати',
  },
  {
    kind: 'danger',
    test: ({ text }) => /відхил|скасував|обрав іншого|автоматично закрито/.test(text),
  },
  {
    kind: 'done',
    test: ({ text, data }) =>
      data.eventType === 'ORDER_COMPLETED' || /підтвердив доставку|виконано|погодився/.test(text),
  },
  {
    kind: 'progress',
    test: ({ text }) =>
      /отримав вантаж|прийнято|підтвердив|підтверджено|у резерві|за вами|ви отримали замовлення/.test(text),
  },
];

const VIEW_BY_KIND = {
  action: { tone: 'action', icon: 'alert-circle' },
  progress: { tone: 'progress', icon: 'arrow-forward-circle' },
  done: { tone: 'done', icon: 'checkmark-circle' },
  danger: { tone: 'danger', icon: 'close-circle' },
  info: { tone: 'neutral', icon: 'information-circle' },
};

export function getNotificationView(item) {
  const data = item?.data || {};
  const title = String(item?.title || '').trim();
  const body = String(item?.body || '').trim();
  const text = `${title} ${body}`.toLowerCase();
  const rule = RULES.find((candidate) => candidate.test({ text, data }));
  const kind = rule?.kind || 'info';
  const orderNumber = data.orderNumber || data.orderId || extractOrderNumber(`${title} ${body}`);
  return {
    kind,
    ...VIEW_BY_KIND[kind],
    title: rule?.title || title || 'Сповіщення',
    body: rule?.body || stripOrderNumber(body),
    orderNumber: orderNumber ? String(orderNumber) : '',
    actionLabel: rule?.actionLabel || '',
    openOrder: Boolean(rule?.openOrder && data.orderId),
  };
}

function extractOrderNumber(text) {
  const match = /№\s*(\d+)/.exec(text || '');
  return match ? match[1] : '';
}

// «Замовлення №12» в тексті дублює номер у мета-рядку; прибираємо лише коли це весь текст.
function stripOrderNumber(body) {
  return /^замовлення\s*№\s*\d+\.?$/i.test(body) ? '' : body;
}

// Підпис групи за днем: «Сьогодні», «Вчора» або дата.
export function getNotificationDayLabel(value, now = new Date()) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return 'Раніше';
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / 86400000);
  if (diffDays === 0) return 'Сьогодні';
  if (diffDays === 1) return 'Вчора';
  const pad = (n) => (n < 10 ? `0${n}` : n);
  const year = date.getFullYear() === now.getFullYear() ? '' : `.${date.getFullYear()}`;
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}${year}`;
}

export function groupNotificationsByDay(items, now = new Date()) {
  const sections = [];
  for (const item of items || []) {
    const label = getNotificationDayLabel(item?.receivedAt, now);
    const last = sections[sections.length - 1];
    if (last && last.title === label) last.data.push(item);
    else sections.push({ title: label, data: [item] });
  }
  return sections;
}
