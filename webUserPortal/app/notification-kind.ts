// Тип сповіщення для списку: що з ним робити користувачу.
// Ті самі правила, що й у мобільному застосунку (mobile-app/src/notificationKind.js);
// tests/notification-kind.test.mjs перевіряє, що обидві версії збігаються.
//   action   — потрібна дія (жовтий «!»), у рядку є кнопка;
//   progress — змінився етап замовлення (синя стрілка);
//   done     — добра новина або завершення (зелена галочка);
//   danger   — відмова, скасування, закриття (червоний хрестик);
//   info     — довідкове (сіре «i»): оцінки, підтримка, нові замовлення.

export type NotificationKind = "action" | "progress" | "done" | "danger" | "info";

type NotificationInput = {
  title?: string | null;
  body?: string | null;
  data?: Record<string, unknown> | null;
};

type Rule = {
  kind: NotificationKind;
  test: (ctx: { text: string; data: Record<string, unknown> }) => boolean;
  title?: string;
  body?: string;
  actionLabel?: string;
};

const RULES: Rule[] = [
  {
    kind: "action",
    test: ({ text, data }) => data.navigateTo === "rateOrder" || /повідомив про доставку|доставку підтверджено/.test(text),
    title: "Підтвердьте доставку",
    body: "Водій повідомив, що доставив вантаж.",
    actionLabel: "Підтвердити доставку",
  },
  { kind: "action", test: ({ text }) => /пропонує іншу ціну/.test(text), actionLabel: "Відповісти на ціну" },
  { kind: "action", test: ({ text }) => /готовий виконати/.test(text), actionLabel: "Підтвердити водія" },
  { kind: "action", test: ({ text }) => /нова пропозиція від водія|відгукнувся/.test(text), actionLabel: "Переглянути пропозицію" },
  { kind: "action", test: ({ text, data }) => Boolean(data.reminderStep) || /оновіть дати/.test(text), actionLabel: "Оновити дати" },
  { kind: "danger", test: ({ text }) => /відхил|скасував|обрав іншого|автоматично закрито/.test(text) },
  { kind: "done", test: ({ text, data }) => data.eventType === "ORDER_COMPLETED" || /підтвердив доставку|виконано|погодився/.test(text) },
  { kind: "progress", test: ({ text }) => /отримав вантаж|прийнято|підтвердив|підтверджено|у резерві|за вами|ви отримали замовлення/.test(text) },
];

export const NOTIFICATION_ICON: Record<NotificationKind, string> = {
  action: "alert",
  progress: "arrow-right",
  done: "check",
  danger: "x",
  info: "info",
};

export function getNotificationView(item: NotificationInput) {
  const data = (item?.data || {}) as Record<string, unknown>;
  const title = String(item?.title || "").trim();
  const body = String(item?.body || "").trim();
  const text = `${title} ${body}`.toLowerCase();
  const rule = RULES.find((candidate) => candidate.test({ text, data }));
  const kind: NotificationKind = rule?.kind || "info";
  const orderNumber = data.orderNumber || data.orderId || extractOrderNumber(`${title} ${body}`);
  return {
    kind,
    title: rule?.title || title || "Сповіщення",
    body: rule?.body || stripOrderNumber(body),
    orderNumber: orderNumber ? String(orderNumber) : "",
    actionLabel: rule?.actionLabel || "",
  };
}

function extractOrderNumber(text: string) {
  const match = /№\s*(\d+)/.exec(text || "");
  return match ? match[1] : "";
}

function stripOrderNumber(body: string) {
  return /^замовлення\s*№\s*\d+\.?$/i.test(body) ? "" : body;
}

export function getNotificationDayLabel(value?: string | null, now = new Date()) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "Раніше";
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / 86400000);
  if (diffDays === 0) return "Сьогодні";
  if (diffDays === 1) return "Вчора";
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  const year = date.getFullYear() === now.getFullYear() ? "" : `.${date.getFullYear()}`;
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}${year}`;
}

export function groupNotificationsByDay<T extends { receivedAt?: string | null }>(items: T[], now = new Date()) {
  const sections: { title: string; items: T[] }[] = [];
  for (const item of items || []) {
    const label = getNotificationDayLabel(item?.receivedAt, now);
    const last = sections[sections.length - 1];
    if (last && last.title === label) last.items.push(item);
    else sections.push({ title: label, items: [item] });
  }
  return sections;
}
