"use client";

import { ChangeEvent, FormEvent, Fragment, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ordersWord } from "../plural";
import { formatRating, realRating } from "../rating";
import { GooglePlacePicker, GoogleRoutePreview, type GooglePoint } from "../google-maps";
import { portalPath } from "../portal-path";
import { FactVisual } from "./fact-visual";
import Reports from "./reports/reports";
import { buildEditOrderSchedule, buildOrderSchedule, scheduleDefaults } from "./order-schedule";
import { VIcon } from "./v-icon";
import { AccountDeletionSection } from "../account-deletion";
import { NOTIFICATION_ICON, getNotificationView, groupNotificationsByDay } from "../notification-kind";
export { VIcon } from "./v-icon";

export type CustomerView = "loading" | "orders" | "reports" | "settings" | "profile" | "create" | "createLocal" | "createLong" | "notifications" | "support" | "orderDetail" | "orderCreated" | "orderActive" | "orderReport";

type UserProfile = {
  id: number;
  name?: string;
  email?: string;
  phone?: string;
  role?: "CUSTOMER" | "DRIVER" | "BOTH" | "ADMIN";
  isAdmin?: boolean;
  isDispatcher?: boolean;
  blocked?: boolean;
  group?: { id: number; name: string } | null;
  firstName?: string;
  lastName?: string;
  patronymic?: string;
  selfiePhoto?: string | null;
  city?: string;
  customerRating?: number;
  customerRatingCount?: number;
  customerCompletedOrders?: number;
  driverRating?: number;
  driverRatingCount?: number;
  completedOrders?: number;
  rating?: number;
  ratingCount?: number;
  driverCompletedOrders?: number;
  hasPortalAdminAccess?: boolean;
};

type CustomerOrder = {
  id: number;
  orderNumber?: number;
  customerId?: number;
  driverId?: number | null;
  status?: string;
  pickupCity?: string;
  pickupLocation?: string;
  pickupAddress?: string;
  pickupLat?: number;
  pickupLon?: number;
  dropoffCity?: string;
  dropoffLocation?: string;
  dropoffAddress?: string;
  dropoffLat?: number;
  dropoffLon?: number;
  cargoType?: string;
  distance?: number;
  price?: number;
  finalPrice?: number;
  loadFrom?: string;
  loadTo?: string;
  unloadFrom?: string;
  unloadTo?: string;
  freeDate?: boolean;
  freeDateUntil?: string;
  isDateOutdated?: boolean;
  updatedAt?: string;
  createdAt?: string;
  driver?: UserProfile | null;
  candidateDriver?: UserProfile | null;
  reservedDriver?: UserProfile | null;
  responseCount?: number;
  selectedDriverArrivalEta?: string | null;
  requestedOrderType?: "LOCAL" | "LONG_DISTANCE";
  isIntraCity?: boolean;
  timingOption?: "ASAP" | "WITHIN_1_HOUR" | "SCHEDULED";
  payment?: "cash" | "card";
  agreedPrice?: boolean;
  cargoLength?: number;
  cargoWidth?: number;
  cargoHeight?: number;
  cargoVolume?: number;
  cargoWeight?: number;
  loadHelp?: boolean;
  unloadHelp?: boolean;
  photos?: string[] | string;
  history?: Array<{ status?: string; at?: string; photo?: string | string[]; photos?: string[] | string; field?: string; fromPrice?: number | string | null; toPrice?: number | string | null; changedByRole?: string; changedById?: number | string; label?: string; reason?: string }>;
  myRating?: RatingResult | null;
  receivedRating?: RatingResult | null;
};

type CustomerOrderResponse = {
  id: number;
  orderId?: number;
  driverId?: number;
  status?: string;
  hourlyRate?: number | null;
  minHours?: number | null;
  arrivalEta?: string | null;
  offerTotal?: number | null;
  finalPriceOffer?: number | null;
  customerCounterPrice?: number | null;
  respondedAt?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  driverRating?: number | null;
  driverRatingCount?: number | null;
  driverCompletedOrders?: number | null;
  driver?: UserProfile | null;
};

type PortalNotification = {
  id: string;
  title?: string;
  body?: string;
  read?: boolean;
  receivedAt?: string;
  data?: {
    orderId?: string | number | null;
    navigateTo?: string | null;
    reminderStep?: string;
    reason?: string | null;
    supportQuestionId?: string | number;
    ratingId?: string | number;
    orderNumber?: string | number;
    eventType?: string;
  };
};

type SupportQuestion = {
  id: number;
  question?: string;
  status?: "OPEN" | "ANSWERED" | "CLOSED" | string;
  answer?: string | null;
  photos?: string[] | null;
  createdAt?: string;
  answeredAt?: string | null;
};

type SupportBotMessage = {
  id: string;
  role: "bot" | "user";
  text: string;
  pending?: boolean;
  error?: boolean;
};

type RatingResult = {
  id?: number;
  orderId?: number;
  fromUserId?: number;
  toUserId?: number;
  rating?: number;
  comment?: string | null;
  createdAt?: string;
};

type AdminSwitchResult = {
  token: string;
  admin: {
    id: number;
    name?: string;
    email?: string;
    phone?: string;
    selfiePhoto?: string | null;
    isPortalAdmin: true;
  };
};

const TOKEN_KEY = "vango.webUserPortal.token";
const KIND_KEY = "vango.webUserPortal.kind";
const THEME_KEY = "vango.webUserPortal.customerTheme";
const NOTIFICATION_BADGE_EVENT = "vango:web-notifications-updated";
const PORTAL_AUTO_REFRESH_MS = 10000;

async function customerApiFetch<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body && !isFormData ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const message = (await response.text()).trim();
    throw new Error(message || `HTTP ${response.status}`);
  }
  if (response.status === 204) return null as T;
  const contentType = response.headers.get("content-type") || "";
  return contentType.includes("application/json") ? response.json() : ((await response.text()) as T);
}

function getStoredUserToken() {
  if (typeof window === "undefined") return "";
  const kind = window.localStorage.getItem(KIND_KEY);
  if (kind === "portal-admin") return "";
  return window.localStorage.getItem(TOKEN_KEY) || "";
}

function notifyNotificationBadgeChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NOTIFICATION_BADGE_EVENT));
}

export function NotificationBell({ href }: { href: string }) {
  const [hasUnread, setHasUnread] = useState(false);

  async function loadUnreadState() {
    const token = getStoredUserToken();
    if (!token) {
      setHasUnread(false);
      return;
    }

    try {
      const items = await customerApiFetch<PortalNotification[]>("/notifications", token);
      setHasUnread(Array.isArray(items) && items.some((item) => !item.read));
    } catch {
      setHasUnread(false);
    }
  }

  useEffect(() => {
    loadUnreadState();
    const timer = window.setInterval(loadUnreadState, 30000);
    window.addEventListener("focus", loadUnreadState);
    window.addEventListener(NOTIFICATION_BADGE_EVENT, loadUnreadState);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", loadUnreadState);
      window.removeEventListener(NOTIFICATION_BADGE_EVENT, loadUnreadState);
    };
  }, []);

  return <a href={href} aria-label="Сповіщення"><VIcon name="bell"/>{hasUnread && <i/>}</a>;
}

function customerDisplayName(profile?: Partial<UserProfile> | null) {
  return profile?.name || [profile?.lastName, profile?.firstName, profile?.patronymic].filter(Boolean).join(" ") || profile?.phone || profile?.email || "Користувач VanGo";
}

function customerInitials(profile?: Partial<UserProfile> | null) {
  const source = customerDisplayName(profile);
  const parts = source.split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] || "V"}${parts[1]?.[0] || "G"}`.toUpperCase();
}

function CustomerAvatar({ profile, className, tone = "" }: { profile?: Partial<UserProfile> | null; className: string; tone?: string }) {
  const [failed, setFailed] = useState(false);
  const photo = failed ? "" : normalizePhotoUrl(profile?.selfiePhoto || "");
  const classes = [className, tone].filter(Boolean).join(" ");
  return <span className={classes}>{photo ? <img src={photo} alt={customerDisplayName(profile)} onError={() => setFailed(true)}/> : customerInitials(profile)}</span>;
}

function CustomerSystemConfirm({
  title,
  message,
  confirmLabel = "Підтвердити",
  cancelLabel = "Скасувати",
  loading,
  loadingLabel,
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  loadingLabel?: string;
  danger?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return <div className="system-modal-backdrop" role="presentation" onClick={() => !loading && onCancel()}>
    <section className={`system-modal-card${danger ? " danger" : ""}`} role="dialog" aria-modal="true" aria-labelledby="customer-confirm-title" onClick={(event) => event.stopPropagation()}>
      <span className="system-modal-icon"><VIcon name={danger ? "alert" : "check"} size={24}/></span>
      <div>
        <h3 id="customer-confirm-title">{title}</h3>
        <p>{message}</p>
      </div>
      <div className="system-modal-actions">
        <button type="button" className="system-modal-secondary" onClick={onCancel} disabled={loading}>{cancelLabel}</button>
        <button type="button" className={danger ? "customer-primary system-modal-danger" : "customer-primary"} onClick={onConfirm} disabled={loading}>{loading ? loadingLabel || (danger ? "Видаляємо..." : "Підтверджуємо...") : confirmLabel}</button>
      </div>
    </section>
  </div>;
}

function customerRoleLabel(role?: string) {
  if (role === "DRIVER") return "Водій";
  if (role === "BOTH") return "Замовник і водій";
  if (role === "ADMIN") return "Адмін";
  return "Замовник";
}

function customerStatusLabel(status?: string) {
  const labels: Record<string, string> = {
    CREATED: "Створено",
    PRICE_UPDATED: "Ціну змінено",
    // Ті самі назви, що в застосунку (mobile-app OrderDetailScreen statusLabels).
    ACCEPTED: "Водій в дорозі",
    IN_PROGRESS: "Водій отримав вантаж",
    DELIVERED: "Доставлено",
    COMPLETED: "Виконано",
    PENDING: "Очікує підтвердження",
    CANCELLED: "Скасовано",
    REJECTED: "Відхилено",
  };
  return status ? labels[status] || status : "Створено";
}

function customerKnownStatus(status?: string) {
  return Boolean(status) && customerStatusLabel(status) !== status;
}

function customerOrderBadgeLabel(order: CustomerOrder) {
  if (["ACCEPTED", "IN_PROGRESS", "PENDING"].includes(order.status || "")) return "Водій в дорозі";
  if (order.status === "DELIVERED") return "Доставлено";
  return customerStatusLabel(order.status);
}

function customerMoney(value: unknown) {
  const num = Number(value);
  if (!Number.isFinite(num)) return "-";
  return `${Math.round(num).toLocaleString("uk-UA")} грн`;
}

function customerOrderPrice(order: CustomerOrder) {
  const finalPrice = Number(order.finalPrice);
  if (Number.isFinite(finalPrice) && finalPrice > 0) return customerMoney(finalPrice);
  if (order.requestedOrderType === "LOCAL" || order.isIntraCity) return "Пропонується водієм";
  const price = Number(order.price);
  const amount = Number.isFinite(price) && price > 0 ? customerMoney(price) : "";
  if (order.agreedPrice) return amount ? `${amount} · Договірна` : "Договірна";
  return amount || "Договірна";
}

function customerDate(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("uk-UA");
}

function customerDateTime(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });
}

const ASAP_SCHEDULE_LABEL = "\u042f\u043a\u043d\u0430\u0439\u0448\u0432\u0438\u0434\u0448\u0435";
const WITHIN_HOUR_SCHEDULE_LABEL = "\u0414\u043e 1 \u0433\u043e\u0434\u0438\u043d\u0438";

function normalizedTimingOption(value?: string | null) {
  return String(value || "").trim().toUpperCase();
}

function isAsapOrder(order: Pick<CustomerOrder, "timingOption">) {
  return normalizedTimingOption(order.timingOption) === "ASAP";
}

function customerTime(date: Date) {
  return date.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" });
}

// Вікно «від–до»: «27.11.26, 09:00–18:00» або, якщо дні різні, «27.11.26, 09:00 – 28.11.26, 18:00».
function customerDateRange(from?: string, to?: string) {
  const start = from ? new Date(from) : null;
  const end = to ? new Date(to) : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const validEnd = end && !Number.isNaN(end.getTime()) ? end : null;
  if (!validStart) return customerDateTime(to);
  if (!validEnd || validEnd.getTime() <= validStart.getTime()) return customerDateTime(from);
  if (validStart.toDateString() === validEnd.toDateString()) {
    return `${customerDateTime(from)}–${customerTime(validEnd)}`;
  }
  return `${customerDateTime(from)} – ${customerDateTime(to)}`;
}

function customerLoadDateTime(order: CustomerOrder) {
  return isAsapOrder(order) ? ASAP_SCHEDULE_LABEL : customerDateRange(order.loadFrom, order.loadTo);
}

function customerUnloadDateTime(order: CustomerOrder) {
  return isAsapOrder(order) ? ASAP_SCHEDULE_LABEL : customerDateRange(order.unloadFrom, order.unloadTo);
}

function dateInputValue(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function timeInputValue(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toTimeString().slice(0, 5);
}

function dateTimeFromInputs(dateValue: FormDataEntryValue | null, timeValue: FormDataEntryValue | null, fallback?: string) {
  const fallbackDate = fallback ? new Date(fallback) : new Date();
  const date = String(dateValue || dateInputValue(fallback)).trim();
  const time = String(timeValue || timeInputValue(fallback) || "09:00").trim();
  const parsed = new Date(`${date}T${time}:00`);
  return Number.isNaN(parsed.getTime()) ? fallbackDate : parsed;
}

// Те саме правило, що на сервері (src/utils/orderLifecycle.js) і в застосунку:
// замовлення застаріле з початку наступного дня після кінця вікна, а не з його початку.
function isOrderDateOutdated(order: CustomerOrder, now = new Date()) {
  if (isAsapOrder(order)) return false;
  if (typeof order.isDateOutdated === "boolean") return order.isDateOutdated;
  const anchor = order.freeDate
    ? order.freeDateUntil || order.unloadTo || order.loadTo || order.loadFrom
    : order.unloadTo || order.loadTo || order.loadFrom;
  if (!anchor) return false;
  const staleSince = new Date(anchor);
  if (!Number.isFinite(staleSince.getTime())) return false;
  staleSince.setHours(0, 0, 0, 0);
  staleSince.setDate(staleSince.getDate() + 1);
  return now.getTime() >= staleSince.getTime();
}

function orderDateUpdateHint(order: CustomerOrder, openedFromReminder: boolean) {
  if (isOrderDateOutdated(order)) {
    return order.freeDate
      ? "Термін актуальності вільної дати минув. Оновіть його, щоб водії знову бачили замовлення вище у списку."
      : "Дата завантаження вже минула. Замовлення опускається нижче у списку пошуку, доки ви не оновите дату.";
  }
  if (openedFromReminder) {
    return order.freeDate
      ? "Перевірте, чи вільна дата ще актуальна. Якщо потрібно, оновіть її, щоб замовлення залишалось помітним для водіїв."
      : "Перевірте, чи дата завантаження ще актуальна. Якщо потрібно, оновіть її, щоб замовлення залишалось вище у списку.";
  }
  return "";
}

function customerRoute(order: CustomerOrder) {
  const from = order.pickupCity || order.pickupLocation || "Звідки";
  const to = order.dropoffCity || order.dropoffLocation || "Куди";
  return `${from} → ${to}`;
}

function customerOrderDetail(order: CustomerOrder) {
  return [order.pickupAddress, order.dropoffAddress].filter(Boolean).join(" → ") || order.cargoType || "Деталі маршруту не вказані";
}

function customerOrderUpdate(order: CustomerOrder) {
  if (order.status === "IN_PROGRESS") return "Вантаж у водія";
  if (order.status === "ACCEPTED" || order.status === "PENDING") {
    const eta = order.selectedDriverArrivalEta;
    return eta && ["UP_TO_15_MIN", "UP_TO_30_MIN", "UP_TO_1_HOUR", "SEVERAL_HOURS", "AT_APPOINTED_TIME"].includes(eta)
      ? `Прибуде ${arrivalEtaLabel(eta)}`
      : "Час прибуття не вказано";
  }
  if (order.status === "DELIVERED") return "Доставлено сьогодні";
  if (order.status === "CREATED") return order.responseCount ? proposalCount(order.responseCount) : "Очікуємо пропозиції";
  return customerDate(order.updatedAt || order.createdAt);
}

function orderTab(status?: string) {
  if (["COMPLETED", "CANCELLED", "REJECTED"].includes(status || "")) return "Історія";
  if (["ACCEPTED", "IN_PROGRESS", "PENDING", "DELIVERED"].includes(status || "")) return "В роботі";
  return "Створено";
}

type OrdersViewMode = "list" | "kanban";

function orderColumnKey(order: CustomerOrder) {
  if (order.status === "DELIVERED") return "delivered";
  if (order.status === "IN_PROGRESS") return "received";
  if (["ACCEPTED", "PENDING"].includes(order.status || "")) return "road";
  if (order.status === "CREATED") return "created";
  return "history";
}

function orderColumnMeta(key: string) {
  const meta: Record<string, { title: string; icon: string; tone: string }> = {
    road: { title: "Водій в дорозі", icon: "route", tone: "blue" },
    received: { title: "Водій отримав вантаж", icon: "cube", tone: "orange" },
    delivered: { title: "Замовлення доставлено", icon: "check", tone: "green" },
    created: { title: "Створено", icon: "case", tone: "green" },
    history: { title: "Історія", icon: "check", tone: "green" },
  };
  return meta[key] || meta.road;
}

function orderColumnsForTab(tab: string, orders: CustomerOrder[]) {
  const keys = tab === "В роботі" ? ["road", "received", "delivered"] : tab === "Створено" ? ["created"] : ["history"];
  return keys.map((key) => ({ key, ...orderColumnMeta(key), orders: orders.filter((order) => orderColumnKey(order) === key) }));
}

function OrderViewSwitch({ value, onChange }: { value: OrdersViewMode; onChange: (value: OrdersViewMode) => void }) {
  return <div className="customer-view-switch" role="group" aria-label="Вигляд замовлень">
    <button type="button" className={value === "list" ? "selected" : ""} onClick={() => onChange("list")}><VIcon name="list" size={17}/>Список</button>
    <button type="button" className={value === "kanban" ? "selected" : ""} onClick={() => onChange("kanban")}><VIcon name="kanban" size={17}/>Канбан</button>
  </div>;
}

function CustomerOrderRow({ order }: { order: CustomerOrder }) {
  const driver = order.driver || order.candidateDriver || order.reservedDriver || null;
  const chip = customerStatusChip(order);
  const createdAt = order.createdAt || order.updatedAt;
  return <a className="created-order-row order-row-v2" href={portalPath(`/customer/orders/${order.id}`)}>
    <div className="order-row-main">
      <div className="order-row-top"><span className={`order-stage-chip tone-${chip.tone}`}>{chip.label}</span><small>№ {order.orderNumber || order.id}{createdAt ? ` · ${customerDate(createdAt)}` : ""}</small></div>
      <h3>{customerRoute(order)}</h3>
    </div>
    <div className="order-row-meta"><span>Водій</span><strong>{driver ? customerDriverName(driver) : "Ще не обрано"}</strong></div>
    <div className="order-row-meta"><span>Оновлення</span><strong>{customerOrderUpdate(order)}</strong></div>
    <div className="order-row-price"><span>Сума</span><strong>{customerOrderPrice(order)}</strong></div>
    <VIcon name="chevron"/>
  </a>;
}

function CustomerKanbanCard({ order }: { order: CustomerOrder }) {
  const driver = order.driver || order.candidateDriver || order.reservedDriver || null;
  return <a className="customer-kanban-card" href={portalPath(`/customer/orders/${order.id}`)}>
    <div className="kanban-card-head"><span>№ {order.orderNumber || order.id}</span><strong>{customerOrderPrice(order)}</strong></div>
    <h3>{customerRoute(order)}</h3>
    <div className="kanban-route-points"><p><i className="from"/><span>Завантаження</span><strong>{order.pickupAddress || order.pickupLocation || "-"}</strong></p><p><i className="to"/><span>Розвантаження</span><strong>{order.dropoffAddress || order.dropoffLocation || "-"}</strong></p></div>
    <div className="kanban-driver"><span className="mini-avatar green">{customerInitials(driver)}</span><p><small>Водій</small><strong>{driver ? customerDisplayName(driver) : "Ще не призначено"}</strong></p></div>
    <div className="kanban-card-action"><span>{customerOrderUpdate(order)}</span><VIcon name="chevron" size={18}/></div>
  </a>;
}

function CustomerOrdersKanban({ tab, orders }: { tab: string; orders: CustomerOrder[] }) {
  const columns = orderColumnsForTab(tab, orders);
  return <div className="customer-kanban-board">{columns.map((column) => <section className={`customer-kanban-column ${column.tone}`} key={column.key}><div className="kanban-column-head"><span><VIcon name={column.icon} size={21}/></span><div><h3>{column.title}</h3><p>{column.orders.length} {ordersWord(column.orders.length)}</p></div><b>{column.orders.length}</b></div><div className="kanban-column-list">{column.orders.length ? column.orders.map((order) => <CustomerKanbanCard order={order} key={order.id}/>) : <p className="kanban-empty">Немає замовлень</p>}</div></section>)}</div>;
}

type CustomerTheme = "light" | "dark";

function readCustomerTheme(): CustomerTheme {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(THEME_KEY);
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyCustomerTheme(theme: CustomerTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("customer-dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<CustomerTheme>("light");
  const isDark = theme === "dark";

  useEffect(() => {
    const initialTheme = readCustomerTheme();
    setTheme(initialTheme);
    applyCustomerTheme(initialTheme);
  }, []);

  function toggleTheme() {
    const nextTheme = isDark ? "light" : "dark";
    setTheme(nextTheme);
    window.localStorage.setItem(THEME_KEY, nextTheme);
    applyCustomerTheme(nextTheme);
  }

  const label = isDark ? "Світла тема" : "Темна тема";
  return <button type="button" className="customer-theme-toggle" onClick={toggleTheme} aria-label={label} title={label} aria-pressed={isDark}><VIcon name={isDark ? "sun" : "moon"}/></button>;
}

function LiveHeader({ title, profile }: { title: string; profile: UserProfile | null }) {
  return <header className="customer-topbar"><div><small>{profile?.isDispatcher ? "Кабінет диспетчера" : "Кабінет замовника"}</small><h1>{title}</h1></div><div className="customer-tools"><ThemeToggle/><a href={portalPath("/customer/support")} aria-label="Підтримка"><VIcon name="headset"/></a><NotificationBell href={portalPath("/customer/notifications")}/><a className="customer-profile-link" href={portalPath("/customer/settings")} aria-label="Відкрити налаштування профілю"><CustomerAvatar profile={profile} className="mini-avatar"/></a></div></header>;
}

function LiveCustomerShell({ view, title, profile, children, toast }: { view: CustomerView; title: string; profile: UserProfile | null; children: ReactNode; toast?: string }) {
  return <main className="customer-shell"><aside className="customer-sidebar"><a className="customer-brand" href={portalPath("/customer/orders")}><span className="customer-brand-logo"><img src={portalPath("/logo.png")} alt="" /></span><strong>VanGo</strong></a><CustomerNav view={view} isDispatcher={profile?.isDispatcher}/><div className="customer-sidebar-foot"><a className="customer-sidebar-profile" href={portalPath("/customer/settings")} aria-label="Відкрити налаштування профілю"><CustomerAvatar profile={profile} className="mini-avatar"/><p><strong>{customerDisplayName(profile)}</strong><small>{profile?.isDispatcher ? "Диспетчер" : customerRoleLabel(profile?.role)}</small></p></a></div></aside><section className="customer-workspace"><LiveHeader title={title} profile={profile}/><div className={`customer-content ${view==="profile"?"profile-content":""}`}>{children}</div><div className="customer-mobile-nav"><CustomerNav view={view} isDispatcher={profile?.isDispatcher} compact/></div></section>{toast && <div className="customer-toast"><span>✓</span>{toast}</div>}</main>;
}

// Порожній стан: значок, пояснення звичайними словами і, за потреби, кнопка дії.
export function EmptyState({ icon, title, text, action, compact = false }: { icon: string; title: string; text: string; action?: { label: string; href: string }; compact?: boolean }) {
  return <div className={`customer-empty empty-state${compact ? " compact" : " customer-card"}`}>
    <span className="empty-illustration"><VIcon name={icon} size={30}/></span>
    <h3>{title}</h3>
    <p>{text}</p>
    {action && <a className="customer-primary empty-state-action" href={action.href}>{action.label}</a>}
  </div>;
}

function LiveOrdersView({ orders }: { orders: CustomerOrder[] }) {
  const [deletedNotice, setDeletedNotice] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("deleted") === "1") {
      setDeletedNotice(true);
      url.searchParams.delete("deleted");
      window.history.replaceState(window.history.state, "", url.toString());
    }
  }, []);
  const [tab, setTab] = useState("В роботі");
  const [viewMode, setViewMode] = useState<OrdersViewMode>("list");
  const visibleOrders = orders.filter((order) => orderTab(order.status) === tab);
  const showViewSwitch = tab === "В роботі";
  const activeViewMode = showViewSwitch ? viewMode : "list";
  const counts = {
    "В роботі": orders.filter((order) => orderTab(order.status) === "В роботі").length,
    "Створено": orders.filter((order) => orderTab(order.status) === "Створено").length,
    "Історія": orders.filter((order) => orderTab(order.status) === "Історія").length,
  };

  return <>{deletedNotice && <div className="customer-card customer-live-state" role="status">Замовлення видалено</div>}{orders.length > 0 && <div className="customer-page-intro actions-only"><a className="customer-primary orders-create-button" href={portalPath("/customer/create")}><VIcon name="plus" size={19}/><span>Створити замовлення</span></a></div>}<section className="customer-card orders-empty-card"><div className="customer-tabs">{Object.entries(counts).map(([name, count]) => <button key={name} className={tab === name ? "active" : ""} onClick={() => setTab(name)}>{name}<span>{count}</span></button>)}</div>{showViewSwitch && visibleOrders.length > 0 && <div className="orders-panel-head"><div><h3>Активні перевезення</h3><p>{visibleOrders.length} {ordersWord(visibleOrders.length)} у вибраній вкладці</p></div><OrderViewSwitch value={viewMode} onChange={setViewMode}/></div>}{visibleOrders.length ? activeViewMode === "list" ? <div className="customer-orders-list">{visibleOrders.map((order) => <CustomerOrderRow order={order} key={order.id}/>)}</div> : <CustomerOrdersKanban tab={tab} orders={visibleOrders}/> : tab === "Історія"
      ? <EmptyState icon="check" title="Історія порожня" text="Тут будуть виконані та скасовані замовлення." compact/>
      : <EmptyState icon="case" title={tab === "В роботі" ? "Немає замовлень у роботі" : "Немає створених замовлень"} text={tab === "В роботі" ? "Тут з’являться замовлення, для яких ви обрали водія." : "Створіть замовлення, і водії запропонують вам ціну."} action={{ label: "Створити замовлення", href: portalPath("/customer/create") }} compact/>}</section></>;
}

function LiveReportsView({ orders }: { orders: CustomerOrder[] }) {
  const completed = orders.filter((order) => ["COMPLETED", "DELIVERED"].includes(order.status || ""));
  const active = orders.filter((order) => orderTab(order.status) === "В роботі").length;
  const totalSpend = completed.reduce((sum, order) => sum + (Number(order.finalPrice ?? order.price) || 0), 0);
  const totalDistance = orders.reduce((sum, order) => sum + (Number(order.distance) || 0), 0);

  if (orders.length === 0) {
    return <EmptyState icon="chart" title="Звіт з’явиться після першого замовлення" text="Тут буде статистика ваших перевезень: кількість замовлень, виконані й витрати." action={{ label: "Створити замовлення", href: portalPath("/customer/create") }}/>;
  }
  const totalKm = Math.round(totalDistance);
  return <div className="reports-page"><div className="report-kpis"><article className="customer-card report-kpi green"><div><span>Всього замовлень</span><strong>{orders.length}</strong><p>{active} зараз у роботі</p></div><i><VIcon name="case"/></i></article><article className="customer-card report-kpi blue"><div><span>Виконано</span><strong>{completed.length}</strong><p>доставлені або завершені</p></div><i><VIcon name="check"/></i></article><article className="customer-card report-kpi orange"><div><span>Сума</span><strong>{customerMoney(totalSpend)}</strong><p>{totalKm ? `за ${totalKm.toLocaleString("uk-UA")} км перевезень` : "за виконані замовлення"}</p></div><i><VIcon name="chart"/></i></article></div><section className="customer-card report-table-card"><div className="report-section-head"><div><h3>Замовлення</h3><p>Усі ваші замовлення, від нових до найстаріших</p></div><span>{orders.length} записів</span></div><div className="report-table-scroll"><table className="report-table orders-report"><thead><tr><th>№</th><th>Маршрут</th><th>Водій</th><th>Дата</th><th>Статус</th><th>Сума</th></tr></thead><tbody>{orders.length ? orders.map((order) => {
    const driver = order.driver || order.candidateDriver || order.reservedDriver || null;
    return <tr key={order.id}><td><strong>{order.orderNumber || order.id}</strong></td><td>{customerRoute(order)}</td><td>{driver ? customerDisplayName(driver) : "Ще не призначено"}</td><td>{customerDate(order.createdAt || order.updatedAt)}</td><td><span className="status-dot">{customerStatusLabel(order.status)}</span></td><td className="positive-value">{customerOrderPrice(order)}</td></tr>;
  }) : <tr><td colSpan={6} className="portal-empty-cell">Для цього акаунта ще немає замовлень.</td></tr>}</tbody></table></div></section></div>;
}

function compactOrderAddress(value?: string, fallback?: string, city?: string) {
  const raw = (value || fallback || "").trim();
  const explicitCity = city?.trim();
  if (!raw) return "-";

  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return explicitCity && !raw.toLowerCase().includes(explicitCity.toLowerCase()) ? `${explicitCity}, ${raw}` : raw;

  const house = parts.find((part) => /^\d+[\dA-Za-zА-Яа-яІіЇїЄєҐґ/-]*/.test(part));
  const street = parts.find((part) => /(^|\s)(вулиця|вул\.?|проспект|просп\.?|провулок|пров\.?|проїзд|бульвар|площа|шосе|узвіз|набережна|дорога)(\s|$)/i.test(part))
    || (house === parts[0] ? parts[1] : parts[0]);
  const addressCity = explicitCity || parts.find((part) => {
    const lower = part.toLowerCase();
    return part !== house
      && part !== street
      && !/^\d{5,6}$/.test(part)
      && !lower.includes("мікрорайон")
      && !lower.includes("район")
      && !lower.includes("область")
      && !lower.includes("громада")
      && !lower.includes("україна");
  });

  if (!street) return addressCity || raw;
  const streetWithHouse = house && !street.includes(house) ? `${street} ${house}` : street;
  return addressCity ? `${addressCity}, ${streetWithHouse}` : streetWithHouse;
}

function orderAddress(value?: string, fallback?: string, city?: string) {
  return compactOrderAddress(value, fallback, city);
}

function orderDimensions(order: CustomerOrder) {
  const parts = [order.cargoLength, order.cargoWidth, order.cargoHeight].filter((value) => Number(value) > 0);
  const dimensions = parts.length ? `${parts.map((value) => Number(value).toLocaleString("uk-UA")).join(" × ")} м` : "-";
  return order.cargoVolume ? `${dimensions} · ${Number(order.cargoVolume).toLocaleString("uk-UA")} м³` : dimensions;
}

function orderSchedule(order: CustomerOrder) {
  const timingOption = normalizedTimingOption(order.timingOption);
  if (timingOption === "ASAP") return ASAP_SCHEDULE_LABEL;
  if (timingOption === "WITHIN_1_HOUR" || timingOption === "WITHIN_HOUR") return WITHIN_HOUR_SCHEDULE_LABEL;
  return customerDateRange(order.loadFrom, order.loadTo);
}

function toPhotoArray(value: unknown) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  if (!value) return [];
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item || "").trim()).filter(Boolean);
    } catch {}
  }
  return [text];
}

function uniqPhotos(items: string[]) {
  return Array.from(new Set(items.filter(Boolean)));
}

function normalizePhotoUrl(photo: string) {
  if (!photo) return "";
  if (/^https?:\/\//i.test(photo) || photo.startsWith("blob:") || photo.startsWith("data:")) return photo;
  if (photo.startsWith("/uploads/")) return photo;
  if (photo.includes("\\uploads\\")) return `/uploads/${photo.split("\\uploads\\").pop()}`;
  if (photo.includes("/uploads/")) return `/uploads/${photo.split("/uploads/").pop()}`;
  return photo.startsWith("/") ? photo : `/uploads/${photo}`;
}

function historyPhotosByStatus(order: CustomerOrder, status: string) {
  const photos: string[] = [];
  (order.history || []).forEach((entry) => {
    if (entry?.status !== status) return;
    photos.push(...toPhotoArray(entry.photos), ...toPhotoArray(entry.photo));
  });
  return uniqPhotos(photos);
}

function orderPhotoSections(order: CustomerOrder) {
  const received = historyPhotosByStatus(order, "IN_PROGRESS");
  const delivered = historyPhotosByStatus(order, "DELIVERED");
  const statusPhotos = new Set([...received, ...delivered]);
  const created = toPhotoArray(order.photos).filter((photo) => !statusPhotos.has(photo));
  return [
    { title: "Фото замовлення", photos: created },
    { title: "Фото отримання", photos: received },
    { title: "Фото доставки", photos: delivered },
  ].filter((section) => section.photos.length > 0);
}

type CustomerTimelineEntry = NonNullable<CustomerOrder["history"]>[number];

function customerTimelineEntries(order: CustomerOrder, fallbackAt?: string): CustomerTimelineEntry[] {
  const fallbackStatus = order.status || "CREATED";
  const source = order.history?.length ? order.history : [{ status: fallbackStatus, at: fallbackAt }];
  const visible = source.filter((entry) => entry?.status);
  return visible.length ? visible : [{ status: fallbackStatus, at: fallbackAt }];
}

// Підпис запису хронології. Для PRICE_UPDATED — як у застосунку: хто, що і на яку суму.
// Запис ціни безпосередньо перед «Прийнято» від того самого користувача — це погодження
// ціни водія під час вибору, а не зміна.
function customerTimelineLabel(entries: CustomerTimelineEntry[], index: number) {
  const entry = entries[index];
  if (entry?.status !== "PRICE_UPDATED") {
    // Сервер підписує службові записи сам (наприклад, відмову від водія і повернення в пошук):
    // їхніх кодів немає в словнику порталу, а «Створено» після відмови вводить в оману.
    const serverLabel = entry?.label?.trim();
    if (serverLabel && (entry?.reason || !customerKnownStatus(entry?.status))) return serverLabel;
    return customerStatusLabel(entry?.status);
  }
  const actors: Record<string, string> = { CUSTOMER: "Замовник", DRIVER: "Водій", BOTH: "Користувач" };
  const actor = (entry.changedByRole && actors[entry.changedByRole]) || (entry.changedByRole ? "Користувач" : "Система");
  const field = entry.field === "finalPrice" ? "фінальну ціну" : "ціну";
  const fromNum = Number(entry.fromPrice);
  const hasFrom = entry.fromPrice != null && entry.fromPrice !== "" && Number.isFinite(fromNum) && fromNum > 0;
  const hasTo = entry.toPrice != null && entry.toPrice !== "" && Number.isFinite(Number(entry.toPrice));
  if (!hasTo) return `${actor} змінив ${field}`;
  const to = customerMoney(entry.toPrice);
  const next = entries[index + 1];
  const isAcceptance = next?.status === "ACCEPTED"
    && !(entry.changedByRole && next.changedByRole && entry.changedByRole !== next.changedByRole)
    && !(entry.changedById != null && next.changedById != null && String(entry.changedById) !== String(next.changedById));
  if (isAcceptance) return `${actor} погодив ${field} ${to}`;
  if (!hasFrom) return `${actor} запропонував ${field} ${to}`;
  return `${actor} змінив ${field} з ${customerMoney(entry.fromPrice)} на ${to}`;
}

function customerTimelineClass(order: CustomerOrder, index: number, total: number) {
  return order.status === "COMPLETED" || index < total - 1 ? "done" : "current";
}

const ACTIVE_RESPONSE_STATUSES = new Set(["RESPONDED", "CALL_MADE", "PENDING_CONFIRM", "DISCUSSING", "COUNTER_OFFERED"]);

function arrivalEtaLabel(value?: string | null) {
  const labels: Record<string, string> = {
    UP_TO_15_MIN: "до 15 хв",
    UP_TO_30_MIN: "до 30 хв",
    UP_TO_1_HOUR: "до 1 год",
    SEVERAL_HOURS: "кілька годин",
    AT_APPOINTED_TIME: "на призначений час",
  };
  return value ? labels[value] || value : "-";
}

function responsePrice(order: CustomerOrder, response: CustomerOrderResponse) {
  if (!(order.requestedOrderType === "LOCAL" || order.isIntraCity) && response.status === "COUNTER_OFFERED" && response.customerCounterPrice) {
    return customerMoney(response.customerCounterPrice);
  }
  const value = order.requestedOrderType === "LOCAL" || order.isIntraCity || response.hourlyRate
    ? response.offerTotal
    : response.finalPriceOffer;
  return value ? customerMoney(value) : "Договірна";
}

// Число для порівняння пропозицій: та сама сума, що показує responsePrice.
function responseTotalValue(order: CustomerOrder, response: CustomerOrderResponse) {
  const isLocal = order.requestedOrderType === "LOCAL" || order.isIntraCity;
  const raw = !isLocal && response.status === "COUNTER_OFFERED" && response.customerCounterPrice
    ? response.customerCounterPrice
    : isLocal || response.hourlyRate ? response.offerTotal : response.finalPriceOffer;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

const ARRIVAL_ETA_RANK: Record<string, number> = { UP_TO_15_MIN: 1, UP_TO_30_MIN: 2, UP_TO_1_HOUR: 3, SEVERAL_HOURS: 4, AT_APPOINTED_TIME: 5 };

function responseEtaRank(response: CustomerOrderResponse) {
  const key = response.arrivalEta?.trim();
  return key && ARRIVAL_ETA_RANK[key] ? ARRIVAL_ETA_RANK[key] : null;
}

function responseDriverName(response: CustomerOrderResponse) {
  return response.driverName || customerDisplayName(response.driver);
}

function responseStatusLabel(status?: string) {
  const labels: Record<string, string> = {
    RESPONDED: "Пропозиція",
    CALL_MADE: "Дзвінок зроблено",
    PENDING_CONFIRM: "Готовий виконати",
    DISCUSSING: "Обговорення ціни",
    COUNTER_OFFERED: "Очікує рішення водія",
  };
  return status ? labels[status] || status : "Пропозиція";
}

function DriverOffers({
  order,
  responses,
  onOrderUpdated,
  onResponsesUpdated,
}: {
  order: CustomerOrder;
  responses: CustomerOrderResponse[];
  onOrderUpdated: (order: CustomerOrder) => void;
  onResponsesUpdated: (responses: CustomerOrderResponse[]) => void;
}) {
  const [busyAction, setBusyAction] = useState("");
  const [counteringId, setCounteringId] = useState<number | null>(null);
  const [counterValue, setCounterValue] = useState("");
  const [error, setError] = useState("");
  const [sortBy, setSortBy] = useState<"price" | "eta" | "rating">("price");
  const isLocalOrder = order.requestedOrderType === "LOCAL" || order.isIntraCity;
  const activeResponses = responses.filter((response) => ACTIVE_RESPONSE_STATUSES.has(response.status || ""));

  if ((order.driver || order.driverId || order.status !== "CREATED") || activeResponses.length === 0) return null;

  async function confirm(response: CustomerOrderResponse) {
    const token = getStoredUserToken();
    if (!token) return;
    setBusyAction(`confirm-${response.id}`);
    setError("");
    try {
      const updated = await customerApiFetch<CustomerOrder>(`/orders/${order.id}/respond/${response.id}/confirm`, token, {
        method: "POST",
      });
      onOrderUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося обрати водія");
    } finally {
      setBusyAction("");
    }
  }

  function startCounter(response: CustomerOrderResponse) {
    const base = Number(response.customerCounterPrice || response.finalPriceOffer || order.finalPrice || order.price);
    setCounteringId(response.id);
    setCounterValue(Number.isFinite(base) && base > 0 ? String(Math.round(base)) : "");
    setError("");
  }

  async function submitCounter(event: FormEvent<HTMLFormElement>, response: CustomerOrderResponse) {
    event.preventDefault();
    const token = getStoredUserToken();
    const value = Number(counterValue);
    if (!token || !Number.isFinite(value) || value <= 0) {
      setError("Вкажіть коректну фінальну ціну");
      return;
    }
    setBusyAction(`counter-${response.id}`);
    setError("");
    try {
      const updated = await customerApiFetch<CustomerOrderResponse>(`/orders/${order.id}/respond/${response.id}/counter`, token, {
        method: "POST",
        body: JSON.stringify({ finalPrice: Math.round(value) }),
      });
      onResponsesUpdated(responses.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      setCounteringId(null);
      setCounterValue("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося надіслати контрпропозицію");
    } finally {
      setBusyAction("");
    }
  }

  async function reject(response: CustomerOrderResponse) {
    const token = getStoredUserToken();
    if (!token) return;
    setBusyAction(`reject-${response.id}`);
    setError("");
    try {
      await customerApiFetch<{ message?: string }>(`/orders/${order.id}/respond/${response.id}/reject`, token, { method: "POST" });
      onResponsesUpdated(responses.map((item) => item.id === response.id ? { ...item, status: "REJECTED" } : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося відхилити пропозицію");
    } finally {
      setBusyAction("");
    }
  }

  const ratingOf = (response: CustomerOrderResponse) => {
    return realRating(
      response.driverRating ?? response.driver?.driverRating,
      response.driverRatingCount ?? response.driver?.ratingCount,
    );
  };
  const tripsOf = (response: CustomerOrderResponse) => {
    const value = Number(response.driverCompletedOrders ?? response.driver?.driverCompletedOrders ?? response.driver?.completedOrders);
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  const totals = activeResponses.map((response) => responseTotalValue(order, response)).filter((v): v is number => v !== null);
  const etas = activeResponses.map(responseEtaRank).filter((v): v is number => v !== null);
  const compare = activeResponses.length > 1;
  const cheapest = compare && totals.length > 1 && Math.min(...totals) < Math.max(...totals) ? Math.min(...totals) : null;
  const fastest = compare && etas.length > 1 && Math.min(...etas) < Math.max(...etas) ? Math.min(...etas) : null;
  const showRate = activeResponses.some((r) => r.hourlyRate);
  const showMin = activeResponses.some((r) => r.minHours);
  const showEta = isLocalOrder || activeResponses.some((r) => r.arrivalEta?.trim());
  const last = Number.POSITIVE_INFINITY;
  const sorted = [...activeResponses].sort((a, b) => {
    if (sortBy === "eta") return (responseEtaRank(a) ?? last) - (responseEtaRank(b) ?? last);
    if (sortBy === "rating") return (ratingOf(b) ?? 0) - (ratingOf(a) ?? 0) || tripsOf(b) - tripsOf(a);
    return (responseTotalValue(order, a) ?? last) - (responseTotalValue(order, b) ?? last);
  });
  const columns = 2 + (showRate ? 1 : 0) + (showMin ? 1 : 0) + (showEta ? 1 : 0) + 1;

  return <section className="customer-card driver-offers-live">
    <div className="offer-section-head">
      <div>
        <h3>Пропозиції водіїв <span className="offer-count">{activeResponses.length}</span></h3>
        <p>Порівняйте пропозиції й оберіть водія</p>
      </div>
      {compare && <label className="offer-sort">Сортувати
        <select value={sortBy} onChange={(event) => setSortBy(event.target.value as "price" | "eta" | "rating")}>
          <option value="price">за ціною</option>
          {showEta && <option value="eta">за часом прибуття</option>}
          <option value="rating">за рейтингом</option>
        </select>
      </label>}
    </div>
    <div className="offer-table-wrap">
      <table className="offer-table">
        <thead><tr>
          <th>Водій</th>
          {showRate && <th>Ставка</th>}
          {showMin && <th>Мінімум</th>}
          {showEta && <th>Прибуде</th>}
          <th>Разом</th>
          <th><span className="visually-hidden">Дії</span></th>
        </tr></thead>
        <tbody>
          {sorted.map((response, index) => {
            const rating = ratingOf(response);
            const trips = tripsOf(response);
            const total = responseTotalValue(order, response);
            const eta = responseEtaRank(response);
            const isCheapest = cheapest !== null && total === cheapest;
            const isFastest = fastest !== null && eta === fastest;
            const canCounter = !isLocalOrder && ["RESPONDED", "CALL_MADE", "PENDING_CONFIRM", "DISCUSSING"].includes(response.status || "");
            const waitingForDriver = !isLocalOrder && response.status === "COUNTER_OFFERED";
            const primary = index === 0 && !waitingForDriver;
            const statusText = response.status && response.status !== "RESPONDED" ? responseStatusLabel(response.status) : "";
            return <Fragment key={response.id}>
              <tr className={waitingForDriver ? "waiting" : undefined}>
                <td data-label="Водій">
                  <div className="offer-driver">
                    <span className="mini-avatar green">{customerInitials(response.driver || { name: responseDriverName(response) })}</span>
                    <div>
                      <strong>{responseDriverName(response)}</strong>
                      <small>{rating != null ? [`★ ${formatRating(rating)}`, trips ? `${trips} ${customerTripsWord(trips)}` : ""].filter(Boolean).join(" · ") : "Новий водій · ще немає оцінок"}</small>
                      {statusText && <em className="offer-status">{statusText}</em>}
                    </div>
                  </div>
                </td>
                {showRate && <td data-label="Ставка">{response.hourlyRate ? `${customerMoney(response.hourlyRate)}/год` : "—"}</td>}
                {showMin && <td data-label="Мінімум">{response.minHours ? `${Number(response.minHours).toLocaleString("uk-UA")} год` : "—"}</td>}
                {showEta && <td data-label="Прибуде">{response.arrivalEta?.trim() ? arrivalEtaLabel(response.arrivalEta) : "—"}{isFastest && <span className="offer-badge fast">Найшвидше</span>}</td>}
                <td data-label="Разом"><strong className="offer-total">{isLocalOrder && total ? `від ${customerMoney(total)}` : responsePrice(order, response)}</strong>{isCheapest && <span className="offer-badge cheap">Найдешевше</span>}</td>
                <td className="offer-row-actions">
                  <button className={primary ? "customer-primary offer-choose" : "offer-choose secondary"} type="button" onClick={() => confirm(response)} disabled={Boolean(busyAction) || waitingForDriver}>
                    {busyAction === `confirm-${response.id}` ? "Підтверджуємо..." : "Обрати"}
                  </button>
                  {canCounter && <button className="offer-link" type="button" onClick={() => startCounter(response)} disabled={Boolean(busyAction)}>Інша ціна</button>}
                  <button className="offer-link danger" type="button" onClick={() => reject(response)} disabled={Boolean(busyAction)}>
                    {busyAction === `reject-${response.id}` ? "Відхиляємо..." : "Відхилити"}
                  </button>
                </td>
              </tr>
              {(waitingForDriver || counteringId === response.id) && <tr className="offer-extra"><td colSpan={columns}>
                {waitingForDriver && <div className="counter-note"><VIcon name="money" size={18}/><span>Ви запропонували іншу ціну. Очікуємо рішення водія.</span></div>}
                {counteringId === response.id && (() => {
                  const driverPrice = responseTotalValue(order, response);
                  const mine = Number(counterValue);
                  const diff = driverPrice && Number.isFinite(mine) && mine > 0 ? Math.round(mine - driverPrice) : 0;
                  const sending = busyAction === `counter-${response.id}`;
                  return <form className="offer-counter-inline" onSubmit={(event) => submitCounter(event, response)}>
                    <div className="offer-counter-compare">
                      {driverPrice ? <p><span>Ціна водія</span><strong>{customerMoney(driverPrice)}</strong></p> : null}
                      <label><span>Ваша ціна</span>
                        <span className="offer-counter-input">
                          <input type="number" min="1" step="1" inputMode="numeric" value={counterValue} onChange={(event) => setCounterValue(event.target.value)} autoFocus aria-label="Ваша ціна, грн"/>
                          <em>грн</em>
                        </span>
                      </label>
                      {diff !== 0 && <small className={diff < 0 ? "less" : "more"}>{diff < 0 ? `на ${customerMoney(-diff)} менше` : `на ${customerMoney(diff)} більше`}</small>}
                    </div>
                    <p className="offer-counter-hint">Водій отримає вашу ціну й вирішить, погодитися чи ні.</p>
                    <div className="offer-counter-actions">
                      <button type="button" className="offer-link" onClick={() => setCounteringId(null)}>Скасувати</button>
                      <button className="customer-primary offer-choose" disabled={sending}>{sending ? "Надсилаємо..." : "Надіслати ціну"}</button>
                    </div>
                  </form>;
                })()}
              </td></tr>}
            </Fragment>;
          })}
        </tbody>
      </table>
    </div>
    {error && <p className="customer-form-error">{error}</p>}
  </section>;
}

function CustomerRatingCard({ order, driver }: { order: CustomerOrder; driver?: UserProfile | null }) {
  const savedRating = Number(order.myRating?.rating) || 0;
  const [rating, setRating] = useState(savedRating);
  const [comment, setComment] = useState(order.myRating?.comment || "");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const targetId = driver?.id || order.driverId;
  const canRate = Boolean(targetId && ["DELIVERED", "COMPLETED"].includes(order.status || ""));

  useEffect(() => {
    setRating(Number(order.myRating?.rating) || 0);
    setComment(order.myRating?.comment || "");
    setMessage(order.myRating?.rating ? "Оцінку вже збережено" : "");
  }, [order.id, order.myRating?.comment, order.myRating?.rating]);

  if (!canRate) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating) {
      setError("Оберіть оцінку від 1 до 5");
      return;
    }

    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const saved = await customerApiFetch<RatingResult>("/ratings", token, {
        method: "POST",
        body: JSON.stringify({ toUserId: targetId, orderId: order.id, rating, comment }),
      });
      setRating(Number(saved.rating) || rating);
      setComment(saved.comment || comment);
      setMessage("Оцінку збережено");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося зберегти оцінку");
    } finally {
      setSubmitting(false);
    }
  }

  return <section className="customer-card rating-card">
    <div className="rating-card-head"><span>★</span><div><h3>Оцінити водія</h3><p>{driver ? customerDisplayName(driver) : "Водій"} · замовлення № {order.orderNumber || order.id}</p></div></div>
    <form onSubmit={submit}>
      <div className="rating-stars" role="radiogroup" aria-label="Оцінка водія">
        {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" className={value <= rating ? "active" : ""} aria-checked={rating === value} role="radio" onClick={() => { setRating(value); setError(""); }}>★</button>)}
      </div>
      <label>Коментар<textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="За бажанням" maxLength={1000}/></label>
      {error && <p className="customer-form-error">{error}</p>}
      {message && <p className="rating-success">{message}</p>}
      <button className="customer-primary" type="submit" disabled={submitting || !rating}>{submitting ? "Зберігаємо..." : order.myRating || message ? "Оновити оцінку" : "Надіслати оцінку"}</button>
    </form>
  </section>;
}

function OrderReceivedRatingCard({ rating }: { rating?: RatingResult | null }) {
  const value = Number(rating?.rating);
  if (!Number.isFinite(value) || value <= 0) return null;

  return <section className="customer-card order-received-rating-card">
    <span>Оцінка від водія</span>
    <strong>{"★".repeat(Math.max(1, Math.min(5, Math.round(value))))} <b>{value.toFixed(1).replace(".", ",")}</b></strong>
    {rating?.comment && <p>{rating.comment}</p>}
  </section>;
}

function OrderEditForm({ order, onSaved, onCancel }: { order: CustomerOrder; onSaved: (order: CustomerOrder) => void; onCancel: () => void }) {
  const isLocalOrder = order.requestedOrderType === "LOCAL" || order.isIntraCity;
  const initialPickupPoint: Partial<GooglePoint> = { label: order.pickupLocation || order.pickupAddress || "", city: order.pickupCity || "", address: order.pickupAddress || order.pickupLocation || "", lat: order.pickupLat, lon: order.pickupLon };
  const initialDropoffPoint: Partial<GooglePoint> = { label: order.dropoffLocation || order.dropoffAddress || "", city: order.dropoffCity || "", address: order.dropoffAddress || order.dropoffLocation || "", lat: order.dropoffLat, lon: order.dropoffLon };
  const [pickupPoint, setPickupPoint] = useState<GooglePoint | null>(typeof order.pickupLat === "number" && typeof order.pickupLon === "number" ? initialPickupPoint as GooglePoint : null);
  const [dropoffPoint, setDropoffPoint] = useState<GooglePoint | null>(typeof order.dropoffLat === "number" && typeof order.dropoffLon === "number" ? initialDropoffPoint as GooglePoint : null);
  const [distanceValue, setDistanceValue] = useState(order.distance ? Number(order.distance).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) : "");
  const [timing, setTiming] = useState(() => {
    const value = normalizedTimingOption(order.timingOption);
    return value === "ASAP" ? "ASAP" : ["WITHIN_1_HOUR", "WITHIN_HOUR"].includes(value) ? "WITHIN_1_HOUR" : "SCHEDULED";
  });
  const planned = !isLocalOrder || timing === "SCHEDULED";
  const [freeDate, setFreeDate] = useState(Boolean(order.freeDate));
  // Turning the free date off and on again renews its 7-day window from now.
  const [freeDateRenewed, setFreeDateRenewed] = useState(false);
  const [payment, setPayment] = useState<"cash" | "card">(order.payment || "cash");
  const [agreedPrice, setAgreedPrice] = useState(!isLocalOrder && Boolean(order.agreedPrice));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!pickupPoint || !dropoffPoint) return;
    // Keep the saved road distance while the route is unchanged: the pickers
    // report their initial point on mount, which must not replace it.
    const samePoint = (point: GooglePoint, lat?: number | null, lon?: number | null) =>
      typeof lat === "number" && typeof lon === "number" && Math.abs(point.lat - lat) < 1e-6 && Math.abs(point.lon - lon) < 1e-6;
    if (order.distance && samePoint(pickupPoint, order.pickupLat, order.pickupLon) && samePoint(dropoffPoint, order.dropoffLat, order.dropoffLon)) return;
    return requestRoadDistanceKm(pickupPoint, dropoffPoint, (km) => setDistanceValue(formatRouteDistance(km)));
  }, [pickupPoint, dropoffPoint, order.distance, order.pickupLat, order.pickupLon, order.dropoffLat, order.dropoffLon]);

  function normalizedNumber(value: FormDataEntryValue | null) {
    return String(value || "").trim().replace(/\s+/g, "").replace(",", ".");
  }

  function appendText(fd: FormData, name: string, value: FormDataEntryValue | null) {
    const text = String(value || "").trim();
    if (text) fd.append(name, text);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    const raw = new FormData(event.currentTarget);
    const pickupLocation = String(raw.get("pickupLocation") || "").trim();
    const dropoffLocation = String(raw.get("dropoffLocation") || "").trim();
    const cargoType = String(raw.get("cargoType") || "").trim();
    if (!pickupLocation || !dropoffLocation) {
      setError("Вкажіть адреси завантаження та розвантаження");
      return;
    }
    if (!cargoType) {
      setError("Вкажіть опис вантажу");
      return;
    }

    const effectiveFreeDate = planned && freeDate;
    let schedule;
    try {
      schedule = buildEditOrderSchedule(raw, planned, effectiveFreeDate, timing === "WITHIN_1_HOUR", order, new Date(), freeDateRenewed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Перевірте дату та час"); return;
    }

    const fd = new FormData();
    ["pickupLocation", "dropoffLocation", "pickupCity", "pickupAddress", "pickupLat", "pickupLon", "dropoffCity", "dropoffAddress", "dropoffLat", "dropoffLon", "cargoType"].forEach((name) => appendText(fd, name, raw.get(name)));
    ["cargoLength", "cargoWidth", "cargoHeight", "cargoWeight", "distance"].forEach((name) => {
      const value = normalizedNumber(raw.get(name));
      if (value) fd.append(name, value);
    });

    const length = Number(normalizedNumber(raw.get("cargoLength")));
    const width = Number(normalizedNumber(raw.get("cargoWidth")));
    const height = Number(normalizedNumber(raw.get("cargoHeight")));
    if (length > 0 && width > 0 && height > 0) {
      fd.append("cargoVolume", (length * width * height).toFixed(2));
    }

    fd.append("requestedOrderType", order.requestedOrderType || (isLocalOrder ? "LOCAL" : "LONG_DISTANCE"));
    fd.append("timingOption", isLocalOrder ? timing : "");
    // The server rebuilds the free-date window whenever freeDate is sent, so
    // omit it only when an existing window should be kept as is.
    if (!(effectiveFreeDate && order.freeDate && !freeDateRenewed)) fd.append("freeDate", effectiveFreeDate ? "true" : "false");
    fd.append("loadFrom", schedule.loadFrom.toISOString());
    fd.append("loadTo", schedule.loadTo.toISOString());
    fd.append("unloadFrom", schedule.unloadFrom.toISOString());
    fd.append("unloadTo", schedule.unloadTo.toISOString());
    fd.append("freeDateUntil", schedule.freeDateUntil?.toISOString() || "");
    fd.append("loadHelp", raw.get("loadHelp") ? "true" : "false");
    fd.append("unloadHelp", raw.get("unloadHelp") ? "true" : "false");
    fd.append("payment", payment);
    fd.append("insurance", "false");
    fd.append("agreedPrice", !isLocalOrder && agreedPrice ? "true" : "false");
    if (!isLocalOrder) appendText(fd, "price", raw.get("price"));

    setSaving(true);
    setError("");
    try {
      const updated = await customerApiFetch<CustomerOrder>(`/orders/${order.id}`, token, { method: "PATCH", body: fd });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не вдалося оновити замовлення");
    } finally {
      setSaving(false);
    }
  }

  return <form className="customer-card order-edit-form" onSubmit={submit} onChange={() => error && setError("")}>
    <div className="order-edit-head">
      <div>
        <span className="order-edit-kicker">Редагування</span>
        <h3>Оновити замовлення № {order.orderNumber || order.id}</h3>
        <p>Найчастіше після сповіщення достатньо оновити дату завантаження або розвантаження.</p>
      </div>
      <button type="button" onClick={onCancel}>Скасувати</button>
    </div>

    <div className="order-edit-layout">
      <div className="order-edit-stack">
        <section className="order-edit-section primary">
          <div className="order-edit-section-head"><span><VIcon name="calendar"/></span><div><h4>Дата і час</h4><p>Оновіть актуальність замовлення для водіїв</p></div></div>
          {isLocalOrder && <div className="choice-pills" role="group" aria-label="Час подачі автомобіля">
            {[["ASAP", "Якнайшвидше"], ["WITHIN_1_HOUR", "До 1 год"], ["SCHEDULED", "Запланувати"]].map(([value, label]) => <button key={value} type="button" className={timing === value ? "active" : ""} aria-pressed={timing === value} onClick={() => setTiming(value)}>{label}</button>)}
          </div>}
          {planned && <>
            <label className="toggle-row order-edit-free-date"><span><strong>Вільна дата</strong><small>Водій погодить день і час із вами</small></span><input type="checkbox" checked={freeDate} onChange={event => { setFreeDate(event.target.checked); if (!event.target.checked) setFreeDateRenewed(true); }}/><i aria-hidden="true"/></label>
            {freeDate ? <p>{order.freeDate && !freeDateRenewed && order.freeDateUntil ? `Вільна дата діє до ${new Date(order.freeDateUntil).toLocaleDateString("uk-UA")}. Щоб продовжити ще на 7 днів від сьогодні, вимкніть і знову ввімкніть перемикач.` : "Замовлення буде актуальне 7 днів від сьогодні у вибраному місті завантаження."}</p> : <div className="order-edit-date-grid">
              <label>Дата початку завантаження<input name="loadDate" type="date" defaultValue={dateInputValue(order.loadFrom)} required/></label>
              <label>Час від завантаження<input name="loadTimeFrom" type="time" defaultValue={timeInputValue(order.loadFrom)} required/></label>
              <label>Дата завершення завантаження<input name="loadDateTo" type="date" defaultValue={dateInputValue(order.loadTo)} required/></label>
              <label>Час до завантаження<input name="loadTimeTo" type="time" defaultValue={timeInputValue(order.loadTo)} required/></label>
              <label>Дата початку розвантаження<input name="unloadDate" type="date" defaultValue={dateInputValue(order.unloadFrom)} required/></label>
              <label>Час від розвантаження<input name="unloadTimeFrom" type="time" defaultValue={timeInputValue(order.unloadFrom)} required/></label>
              <label>Дата завершення розвантаження<input name="unloadDateTo" type="date" defaultValue={dateInputValue(order.unloadTo)} required/></label>
              <label>Час до розвантаження<input name="unloadTimeTo" type="time" defaultValue={timeInputValue(order.unloadTo)} required/></label>
            </div>}
          </>}
        </section>

        <section className="order-edit-section order-edit-cargo-section">
          <div className="order-edit-section-head"><span><VIcon name="cube"/></span><div><h4>Вантаж</h4><p>Опис, габарити та додаткові послуги</p></div></div>
          <label className="order-edit-description">Опис вантажу<textarea name="cargoType" defaultValue={order.cargoType || ""}/></label>
          <div className="order-edit-dimensions">
            <label>Довжина, м<input name="cargoLength" defaultValue={order.cargoLength || ""}/></label>
            <label>Ширина, м<input name="cargoWidth" defaultValue={order.cargoWidth || ""}/></label>
            <label>Висота, м<input name="cargoHeight" defaultValue={order.cargoHeight || ""}/></label>
            <label>Вага, кг<input name="cargoWeight" defaultValue={order.cargoWeight || ""}/></label>
          </div>
          <div className="order-edit-checks">
            <label><input name="loadHelp" type="checkbox" defaultChecked={Boolean(order.loadHelp)}/><span>Допомога із завантаженням</span></label>
            <label><input name="unloadHelp" type="checkbox" defaultChecked={Boolean(order.unloadHelp)}/><span>Допомога з розвантаженням</span></label>
          </div>
        </section>

        <section className="order-edit-section order-edit-payment-section">
          <div className="order-edit-section-head"><span><VIcon name="case"/></span><div><h4>Оплата</h4><p>Ціна і спосіб оплати</p></div></div>
          {isLocalOrder ? <p className="order-edit-price-note">Для тарифу «місцеве перевезення» ціну вказує водій у своїй пропозиції.</p> : <div className="order-edit-two">
            <label>Ціна, грн<input name="price" defaultValue={order.price || order.finalPrice || ""}/></label>
          </div>}
          <div className="order-edit-options">
            {!isLocalOrder && <label><input type="checkbox" checked={agreedPrice} onChange={(event) => setAgreedPrice(event.target.checked)}/><span>Договірна ціна</span></label>}
            <div className="payment-switch" role="group" aria-label="Спосіб оплати"><button type="button" className={payment === "cash" ? "active" : ""} onClick={() => setPayment("cash")}>Готівка</button><button type="button" className={payment === "card" ? "active" : ""} onClick={() => setPayment("card")}>Карта</button></div>
          </div>
        </section>
      </div>

      <section className="order-edit-section">
        <div className="order-edit-section-head"><span><VIcon name="route"/></span><div><h4>Маршрут</h4><p>Адреси, які бачить водій</p></div></div>
        <div className="order-edit-route-grid">
          <div className="order-edit-map-grid">
            <GooglePlacePicker name="pickup" label="Звідки" tone="green" initialPoint={initialPickupPoint} onPointChange={setPickupPoint}/>
            <GooglePlacePicker name="dropoff" label="Куди" tone="orange" initialPoint={initialDropoffPoint} onPointChange={setDropoffPoint}/>
          </div>
          <label className="wide">Відстань, км<input name="distance" value={distanceValue} onChange={(event) => setDistanceValue(event.target.value)}/></label>
        </div>
      </section>

    </div>

    {error && <p className="customer-form-error">{error}</p>}
    <div className="order-edit-footer">
      <button type="button" className="order-edit-cancel" onClick={onCancel}>Скасувати</button>
      <button className="customer-primary order-edit-save" type="submit" disabled={saving}>{saving ? "Зберігаємо..." : "Зберегти зміни"}</button>
    </div>
  </form>;
}

// Єдиний словник статусів, як у застосунку (mobile-app/src/orderStatus.js, роль замовника).
// Тони: neutral — нічого не відбувається, action — потрібна ваша дія, progress — у процесі,
// done — завершено, danger — скасовано.
function customerStatusChip(order: CustomerOrder): { label: string; tone: "neutral" | "action" | "progress" | "done" | "danger" } {
  switch (order.status) {
    case "CREATED":
    case "PRICE_UPDATED":
      return order.responseCount ? { label: "Очікує вашого рішення", tone: "action" } : { label: "Шукаємо водія", tone: "neutral" };
    case "PENDING": return { label: "Очікує вашого рішення", tone: "action" };
    case "ACCEPTED": return { label: "Водій в дорозі", tone: "progress" };
    case "IN_PROGRESS": return { label: "Вантаж у водія", tone: "progress" };
    case "DELIVERED": return { label: "Підтвердьте доставку", tone: "action" };
    case "COMPLETED": return { label: "Виконано", tone: "done" };
    case "CANCELLED": return { label: "Скасовано", tone: "danger" };
    case "REJECTED": return { label: "Відмовлено", tone: "danger" };
    default: return { label: customerStatusLabel(order.status), tone: "neutral" };
  }
}

const CUSTOMER_STAGES = [
  { label: "Пошук водія", statuses: ["CREATED"] },
  { label: "Водій в дорозі", statuses: ["ACCEPTED"] },
  { label: "Вантаж у водія", statuses: ["IN_PROGRESS"] },
  { label: "Доставлено", statuses: ["DELIVERED"] },
];

// Індекс поточного етапу; 4 — усі етапи пройдено; -1 — смугу не показуємо.
function customerStageIndex(status?: string) {
  if (!status || ["CREATED", "PRICE_UPDATED"].includes(status)) return 0;
  if (["ACCEPTED", "PENDING"].includes(status)) return 1;
  if (status === "IN_PROGRESS") return 2;
  if (status === "DELIVERED") return 3;
  if (status === "COMPLETED") return 4;
  return -1;
}

function customerStageTime(order: CustomerOrder, statuses: string[], fallback?: string) {
  const entries = order.history || [];
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i]?.status && statuses.includes(entries[i].status as string) && entries[i].at) return entries[i].at;
  }
  return fallback;
}

function customerSettingsRating(profile?: { customerRating?: number; customerRatingCount?: number; customerCompletedOrders?: number } | null) {
  const rating = realRating(profile?.customerRating, profile?.customerRatingCount);
  const orders = profile?.customerCompletedOrders || 0;
  if (rating == null) return "Новий замовник · ще немає оцінок";
  return `★ ${formatRating(rating)} · ${orders} ${ordersWord(orders)}`;
}

function customerTripsWord(count: number) {
  const n = Math.abs(count) % 100;
  const last = n % 10;
  if (n > 10 && n < 20) return "перевезень";
  if (last === 1) return "перевезення";
  if (last >= 2 && last <= 4) return "перевезення";
  return "перевезень";
}

function customerDistanceKm(value: unknown) {
  const km = Number(value);
  if (!Number.isFinite(km) || km <= 0) return "";
  const rounded = km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
  return `≈ ${rounded.toLocaleString("uk-UA")} км`;
}

// Ім'я водія без підстановки телефону: телефон показуємо окремо, один раз.
function customerDriverName(profile?: Partial<UserProfile> | null) {
  return profile?.name || [profile?.lastName, profile?.firstName].filter(Boolean).join(" ") || "Ім'я не вказано";
}

function LiveOrderDetailView({ order, responses, notification, onOrderUpdated, onResponsesUpdated }: { order: CustomerOrder; responses: CustomerOrderResponse[]; notification?: PortalNotification | null; onOrderUpdated: (order: CustomerOrder) => void; onResponsesUpdated: (responses: CustomerOrderResponse[]) => void }) {
  const [editing, setEditing] = useState(false);
  const [dateHintDismissed, setDateHintDismissed] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [completingDelivery, setCompletingDelivery] = useState(false);
  const [confirmDeliveryOpen, setConfirmDeliveryOpen] = useState(false);
  const [cancelDriverOpen, setCancelDriverOpen] = useState(false);
  const [cancellingDriver, setCancellingDriver] = useState(false);
  const [actionError, setActionError] = useState("");
  const driver = order.driver || order.candidateDriver || order.reservedDriver || null;
  const priceText = customerOrderPrice(order);
  const createdAt = order.createdAt || order.updatedAt;
  const timelineEntries = customerTimelineEntries(order, createdAt);
  const photoSections = orderPhotoSections(order);
  const canEdit = order.status === "CREATED" && !order.driverId;
  const canConfirmDelivery = order.status === "DELIVERED";
  // Same rule as the mobile app: the customer can drop the selected driver
  // until the driver has picked up the cargo.
  const canCancelDriver = order.status === "ACCEPTED" && Boolean(order.driverId);
  const openedFromReminder = Boolean(notification?.data?.reminderStep);
  const statusChip = customerStatusChip(order);
  const canCallDriver = Boolean(driver?.phone) && ["ACCEPTED", "PENDING", "IN_PROGRESS", "DELIVERED"].includes(order.status || "");
  const driverRating = realRating(driver?.driverRating ?? driver?.rating, driver?.ratingCount);
  const driverTrips = Number(driver?.driverCompletedOrders ?? driver?.completedOrders);
  const driverMeta = [
    driverRating != null ? `★ ${formatRating(driverRating)}` : "",
    Number.isFinite(driverTrips) && driverTrips > 0 ? `${driverTrips} ${customerTripsWord(driverTrips)}` : driver ? "Новий водій" : "",
    ["ACCEPTED", "PENDING"].includes(order.status || "") && order.selectedDriverArrivalEta ? `прибуде ${arrivalEtaLabel(order.selectedDriverArrivalEta)}` : "",
  ].filter(Boolean).join(" · ");
  const routeMeta = [
    customerDistanceKm(order.distance),
    order.cargoWeight ? `${Number(order.cargoWeight).toLocaleString("uk-UA")} кг` : "",
    order.payment === "card" ? "карта" : "готівка",
  ].filter(Boolean).join(" · ");
  const detailFacts: Array<{ icon: string; label: string; value: string; tone: "blue" | "green" | "violet" | "teal" }> = [
    { icon: "calendar", label: "Завантаження", value: customerLoadDateTime(order), tone: "blue" as const },
    { icon: "clock", label: "Розвантаження", value: customerUnloadDateTime(order), tone: "green" as const },
    { icon: "car", label: "Подача авто", value: orderSchedule(order), tone: "green" as const },
    { icon: "cube", label: "Габарити", value: orderDimensions(order), tone: "violet" as const },
    { icon: "money", label: "Ціна", value: priceText, tone: "teal" as const },
  ].filter((fact) => fact.value && fact.value !== "-");
  const stageIndex = customerStageIndex(order.status);
  const isLocal = order.requestedOrderType === "LOCAL" || Boolean(order.isIntraCity);
  const headMeta = [
    `№ ${order.orderNumber || order.id}`,
    createdAt ? `створено ${customerDateTime(createdAt)}` : "",
    isLocal ? "місцеве" : "міжміське",
    priceText,
  ].filter(Boolean).join(" · ");
  useEffect(() => {
    setDateHintDismissed(false);
  }, [order.id, notification?.id]);

  const dateUpdateHintText = canEdit && !dateHintDismissed ? orderDateUpdateHint(order, openedFromReminder) : "";
  const notificationText = notification?.body || notification?.data?.reason || dateUpdateHintText;

  function handleSaved(updated: CustomerOrder) {
    onOrderUpdated(updated);
    setEditing(false);
    setDateHintDismissed(true);
  }

  async function removeOrder() {
    if (deleting || !canEdit) return;
    const token = getStoredUserToken();
    if (!token) {
      setActionError("Увійдіть повторно, щоб видалити замовлення");
      setDeleteOpen(false);
      return;
    }
    setDeleting(true);
    setActionError("");
    try {
      await customerApiFetch(`/orders/${order.id}`, token, { method: "DELETE" });
      window.location.href = portalPath("/customer/orders?deleted=1");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Не вдалося видалити замовлення");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  async function cancelSelectedDriver() {
    if (cancellingDriver || !canCancelDriver) return;
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }
    setCancellingDriver(true);
    setActionError("");
    try {
      const updated = await customerApiFetch<CustomerOrder>(`/orders/${order.id}/cancel-confirmed-driver`, token, { method: "POST" });
      onOrderUpdated(updated);
      setCancelDriverOpen(false);
      try {
        onResponsesUpdated(await customerApiFetch<CustomerOrderResponse[]>(`/orders/${order.id}/responses`, token));
      } catch {
        // The order itself is already back in search; responses refresh on next load.
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Не вдалося скасувати водія");
      setCancelDriverOpen(false);
    } finally {
      setCancellingDriver(false);
    }
  }

  async function confirmDelivery() {
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    setCompletingDelivery(true);
    setActionError("");
    try {
      const updated = await customerApiFetch<CustomerOrder>(`/orders/${order.id}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ status: "COMPLETED" }),
      });
      onOrderUpdated(updated);
      setConfirmDeliveryOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Не вдалося підтвердити доставку");
      setConfirmDeliveryOpen(false);
    } finally {
      setCompletingDelivery(false);
    }
  }

  return <>
    <nav className="order-crumbs" aria-label="Навігація">
      <a href={portalPath("/customer/orders")}>Мої замовлення</a><span aria-hidden="true">/</span><span>№ {order.orderNumber || order.id}</span>
    </nav>
    <div className="order-detail-head">
      <div className="order-head-main">
        <div className="order-head-title">
          <h2>{customerRoute(order)}</h2>
          <span className={`order-stage-chip tone-${statusChip.tone}`}>{statusChip.label}</span>
        </div>
        <p className="order-head-meta">{headMeta}</p>
      </div>
      <div className="order-detail-actions">
        {canEdit && <button className="order-edit-open order-delete-open" type="button" disabled={deleting} onClick={() => { setActionError(""); setDeleteOpen(true); }}>Видалити замовлення</button>}
        {canCancelDriver && <button className="order-edit-open order-delete-open" type="button" disabled={cancellingDriver} onClick={() => { setActionError(""); setCancelDriverOpen(true); }}>{cancellingDriver ? "Скасовуємо..." : "Відмовитися від водія"}</button>}
        {canEdit && <button className="order-edit-open" type="button" onClick={() => setEditing(true)}><VIcon name="edit" size={18}/>Редагувати</button>}
        {canCallDriver && <a className="order-edit-open" href={`tel:${driver?.phone}`}><VIcon name="phone" size={18}/>Подзвонити водію</a>}
        {canConfirmDelivery && <button className="customer-primary order-confirm-delivery" type="button" onClick={() => { setActionError(""); setConfirmDeliveryOpen(true); }} disabled={completingDelivery}><VIcon name="check" size={18}/>{completingDelivery ? "Підтверджуємо..." : "Підтвердити доставку"}</button>}
      </div>
    </div>

    {stageIndex >= 0 && <section className="customer-card order-stage-card" aria-label="Етапи замовлення">
      <ol className="order-stages">
        {CUSTOMER_STAGES.map((stage, index) => {
          const state = index < stageIndex ? "done" : index === stageIndex ? "current" : "todo";
          const at = index <= stageIndex ? customerStageTime(order, stage.statuses, index === 0 ? createdAt : undefined) : undefined;
          return <li key={stage.label} className={state} aria-current={state === "current" ? "step" : undefined}>
            <i aria-hidden="true">{state === "done" ? <VIcon name="check" size={14}/> : index + 1}</i>
            <span><strong>{stage.label}</strong>{at ? <small>{customerDateTime(at)}</small> : null}</span>
          </li>;
        })}
      </ol>
    </section>}

    {deleteOpen && <CustomerSystemConfirm title={`Видалити замовлення № ${order.orderNumber || order.id}?`} message="Водії більше не побачать його. Відновити замовлення не можна." confirmLabel="Видалити" cancelLabel="Залишити" danger loading={deleting} onConfirm={removeOrder} onCancel={() => setDeleteOpen(false)}/>}

    {cancelDriverOpen && <CustomerSystemConfirm title="Відмовитися від водія?" message={`Водія буде знято із замовлення № ${order.orderNumber || order.id}, і воно знову з'явиться в пошуку.`} confirmLabel="Відмовитися" cancelLabel="Залишити водія" danger loadingLabel="Скасовуємо..." loading={cancellingDriver} onConfirm={cancelSelectedDriver} onCancel={() => setCancelDriverOpen(false)}/>}

    {confirmDeliveryOpen && <CustomerSystemConfirm title="Підтвердити доставку?" message="Після підтвердження замовлення перейде в історію, а виконання буде завершено." confirmLabel="Підтвердити" loading={completingDelivery} onConfirm={confirmDelivery} onCancel={() => setConfirmDeliveryOpen(false)}/>}

    {actionError && <div className="customer-card customer-live-state error">{actionError}</div>}

    {dateUpdateHintText && <section className="customer-card order-alert-card">
      <span><VIcon name="calendar" size={24}/></span>
      <div>
        <h3>Оновіть дату замовлення</h3>
        <p>{notificationText}</p>
      </div>
      <button type="button" onClick={() => setEditing(true)}><VIcon name="edit" size={18}/>Оновити дату</button>
    </section>}

    {editing && <OrderEditForm order={order} onSaved={handleSaved} onCancel={() => setEditing(false)}/>}

    <div className="order-detail-grid">
      <div>
        <div className="order-summary-row">
          <section className="customer-card order-driver-card">
            <small className="order-card-label">Водій</small>
            {driver ? <div className="order-driver-row">
              <span className="mini-avatar green">{customerInitials(driver)}</span>
              <div>
                <strong>{customerDriverName(driver)}</strong>
                {driverMeta && <p>{driverMeta}</p>}
                {driver.phone && <p className="order-driver-phone">{driver.phone}</p>}
              </div>
            </div> : <div className="order-driver-row">
              <span className="mini-avatar">VG</span>
              <div>
                <strong>Ще не обрано</strong>
                <p>{order.responseCount ? `${proposalCount(order.responseCount)} від водіїв` : "Очікуємо пропозиції від водіїв"}</p>
              </div>
            </div>}
          </section>
          <section className="customer-card order-route-card">
            <small className="order-card-label">Маршрут</small>
            <ul className="order-route-points">
              <li className="from">{orderAddress(order.pickupAddress, order.pickupLocation, order.pickupCity)}</li>
              <li className="to">{orderAddress(order.dropoffAddress, order.dropoffLocation, order.dropoffCity)}</li>
            </ul>
            {routeMeta && <p>{routeMeta}</p>}
          </section>
        </div>
        <OrderReceivedRatingCard rating={order.receivedRating}/>
        {(driver || order.driverId) && <CustomerRatingCard order={order} driver={driver}/>}
        <DriverOffers order={order} responses={responses} onOrderUpdated={onOrderUpdated} onResponsesUpdated={onResponsesUpdated}/>
        <section className="customer-card order-facts-card">
          <h3>Деталі</h3>
          <div className="facts-visual-grid">
            {detailFacts.map((fact, index) => <FactVisual key={fact.label} icon={fact.icon} label={fact.label} value={fact.value} tone={fact.tone} wide={detailFacts.length % 2 === 1 && index === detailFacts.length - 1}/>)}
            {order.cargoType && <FactVisual icon="edit" label="Що веземо" value={order.cargoType} tone="slate" wide/>}
          </div>
          {photoSections.map((section) => <div className="order-photo-section" key={section.title}><h4>{section.title}</h4><div className="order-photo-grid">{section.photos.map((photo) => { const url = normalizePhotoUrl(photo); return <a key={photo} href={url} target="_blank" rel="noreferrer"><img src={url} alt={section.title}/></a>; })}</div></div>)}
        </section>
      </div>
      <aside className="customer-card order-side">
        <h3>Хронологія</h3>
        <div className="timeline">{timelineEntries.map((entry, index) => <p className={customerTimelineClass(order, index, timelineEntries.length)} key={`${entry.status}-${entry.at}-${index}`}><i/><span><strong>{customerTimelineLabel(timelineEntries, index)}</strong><small>{customerDateTime(entry.at)}</small></span></p>)}</div>
      </aside>
    </div>
  </>;
}

function LiveCreateView({ view }: { view: "create" | "createLocal" | "createLong" }) {
  if (view === "createLocal") {
    return <CreateForm longDistance={false}/>;
  }

  if (view === "createLong") {
    return <CreateForm longDistance/>;
  }

  return <><div className="create-choice-intro"><h2>Яке перевезення потрібне?</h2></div><div className="transport-types"><a href={portalPath("/customer/create/local")} className="customer-card"><span className="type-icon local"><VIcon name="clock" size={28}/></span><div><h3>Місцеве перевезення</h3><ul><li>Водії запропонують ціну та умови</li><li>Місто та передмістя</li><li>Погодинна оплата</li></ul></div><VIcon name="chevron"/></a><a href={portalPath("/customer/create/long-distance")} className="customer-card"><span className="type-icon long"><VIcon name="route" size={28}/></span><div><h3>Далеке перевезення</h3><ul><li>Ви пропонуєте ціну або обираєте «Договірна»</li><li>Для маршрутів поза містом</li></ul></div><VIcon name="chevron"/></a></div></>;
}

function LiveSettingsView({ profile, onLogout }: { profile: UserProfile | null; onLogout: () => void }) {
  const [switchingToAdmin, setSwitchingToAdmin] = useState(false);
  const [adminSwitchMessage, setAdminSwitchMessage] = useState("");

  async function switchToAdminPortal() {
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    setSwitchingToAdmin(true);
    setAdminSwitchMessage("");

    try {
      const result = await customerApiFetch<AdminSwitchResult>("/auth/switch-to-admin", token, { method: "POST" });
      window.localStorage.setItem(TOKEN_KEY, result.token);
      window.localStorage.setItem(KIND_KEY, "portal-admin");
      window.location.href = portalPath("/");
    } catch (err) {
      setAdminSwitchMessage(err instanceof Error ? err.message : "Не вдалося перейти до порталу адміністраторів");
    } finally {
      setSwitchingToAdmin(false);
    }
  }

  return (
    <>
      <div className="settings-grid">
        <section className="customer-card profile-summary">
          <CustomerAvatar profile={profile} className="large-avatar"/>
          <div className="profile-name">
            <h3>{customerDisplayName(profile)}</h3>
            <p>{customerSettingsRating(profile)}</p>
            <small>{profile?.phone || profile?.email || "-"}</small>
          </div>
          <a className="profile-edit-link" href={portalPath("/customer/profile")}>
            <VIcon name="edit"/>
            <span>
              <strong>Редагувати профіль</strong>
              <small>Особисті дані та контакти</small>
            </span>
            <VIcon name="chevron"/>
          </a>
        </section>
        <div className="settings-side">
          <section className="customer-card role-card">
            <div className="role-icon"><VIcon name="user"/></div>
            <div>
              <strong>{profile?.isDispatcher ? "Диспетчер" : customerRoleLabel(profile?.role)}</strong>
              <p>Створюйте та керуйте своїми замовленнями.</p>
            </div>
          </section>
          <section className="customer-card account-mode">
            <h3>Режим облікового запису</h3>
            <div className="mode-switch">
              <button className="active"><VIcon name="user"/>Замовник</button>
              <a href={portalPath("/driver/settings")}><VIcon name="car"/>Водій</a>
            </div>
          </section>
          {profile?.hasPortalAdminAccess && (
            <button className="admin-portal-switch" type="button" onClick={switchToAdminPortal} disabled={switchingToAdmin}>
              <VIcon name="shield"/>
              {switchingToAdmin ? "Переходимо..." : "Перейти до порталу адміністраторів"}
            </button>
          )}
          {adminSwitchMessage && <p className="settings-message">{adminSwitchMessage}</p>}
          <button className="logout-button" onClick={onLogout}><VIcon name="logout"/>Вийти</button>
          <AccountDeletionSection orderHref={(id) => portalPath(`/customer/orders/${id}`)}/>
          <p className="version">© {new Date().getFullYear()} VanGo (v{__APP_VERSION__}). Усі права захищені.</p>
        </div>
      </div>
    </>
  );
}

function splitName(profile: UserProfile | null) {
  // Split only a real stored name: the display name falls back to the phone,
  // email or "Користувач VanGo", which must never prefill the name fields.
  const rawName = String(profile?.name || "").trim();
  const looksLikeContact = /^\+?[\d\s()-]{7,}$/.test(rawName) || rawName.includes("@");
  const parts = looksLikeContact ? [] : rawName.split(/\s+/).filter(Boolean);
  return {
    lastName: profile?.lastName || parts[0] || "",
    firstName: profile?.firstName || parts[1] || "",
    patronymic: profile?.patronymic || parts.slice(2).join(" "),
  };
}

function LiveProfileView({ profile, onProfileSaved }: { profile: UserProfile | null; onProfileSaved: (profile: UserProfile) => void }) {
  const [form, setForm] = useState(() => ({ ...splitName(profile), phone: profile?.phone || "" }));
  const [message, setMessage] = useState("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const currentPhoto = photoPreview || (profile?.selfiePhoto ? normalizePhotoUrl(profile.selfiePhoto) : "");

  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = getStoredUserToken();
    if (!token) return;
    setMessage("");
    try {
      // Нове фото надсилаємо тим самим запитом (multipart, поле selfiePhoto), як у застосунку.
      let body: BodyInit = JSON.stringify(form);
      if (photoFile) {
        const fd = new FormData();
        Object.entries(form).forEach(([key, value]) => fd.append(key, String(value ?? "")));
        fd.append("selfiePhoto", photoFile, photoFile.name);
        body = fd;
      }
      const updated = await customerApiFetch<UserProfile>("/auth/customer-profile", token, {
        method: "POST",
        body,
      });
      setPhotoFile(null);
      onProfileSaved(updated);
      setMessage("Профіль збережено");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Не вдалося зберегти профіль");
    }
  }

  return <><a href={portalPath("/customer/settings")} className="back-link"><VIcon name="arrow"/>До налаштувань</a><form className="customer-card profile-form" onSubmit={submit}><section><div><h3>Особисті дані</h3><p>Ім’я відображається водіям у ваших замовленнях</p></div><div className="profile-form-grid"><label>Прізвище<input value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })}/></label><label>Ім’я<input value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })}/></label><label>По батькові<input value={form.patronymic} onChange={(event) => setForm({ ...form, patronymic: event.target.value })}/></label></div></section><section><div><h3>Контакти</h3><p>Номер використовується для зв’язку</p></div><div className="profile-form-grid one"><label>Номер телефону<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })}/></label></div></section><section><div><h3>Фото профілю</h3><p>Фото профілю можна оновити пізніше.</p></div><div className="photo-actions">{currentPhoto && <img className="profile-photo-preview" src={currentPhoto} alt="Фото профілю"/>}<label className="profile-photo-upload"><input type="file" accept="image/*" onChange={pickPhoto}/><VIcon name="upload"/>{currentPhoto ? "Замінити фото" : "Завантажити фото"}</label>{photoFile && <small>Фото збережеться після «Зберегти зміни»</small>}</div></section><div className="profile-form-actions"><span className="profile-save-message">{message}</span><a href={portalPath("/customer/settings")}>Скасувати</a><button className="customer-primary">Зберегти зміни</button></div></form></>;
}

function LiveCustomerPortal({ view, orderId }: { view: "orders" | "reports" | "settings" | "profile" | "create" | "createLocal" | "createLong" | "notifications" | "support" | "orderDetail"; orderId?: number }) {
  const [toast, setToast] = useState("");
  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }, []);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [orderNotification, setOrderNotification] = useState<PortalNotification | null>(null);
  const [orderResponses, setOrderResponses] = useState<CustomerOrderResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (silent = false) => {
      const token = getStoredUserToken();
      if (!token) {
        window.location.href = portalPath("/");
        return;
      }
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        setError("");
        let profileResult = await customerApiFetch<UserProfile>("/auth/me", token);
        if (profileResult.role === "DRIVER" || profileResult.role === "BOTH") {
          await customerApiFetch<{ role: string; isAdmin?: boolean }>("/auth/role", token, {
            method: "PUT",
            body: JSON.stringify({ role: "CUSTOMER" }),
          });
          profileResult = await customerApiFetch<UserProfile>("/auth/me", token);
        }
        setProfile(profileResult);
        const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const notificationId = params?.get("notificationId") || "";
        const reminderStep = params?.get("reminderStep") || "";
        const shouldLoadNotification = view === "orderDetail" && Boolean(notificationId || reminderStep);
        const [ordersResult, orderResult, responsesResult, notificationResult] = await Promise.all([
          customerApiFetch<CustomerOrder[]>(profileResult.isDispatcher ? "/dispatcher/orders" : "/orders/my?role=CUSTOMER&scope=own", token),
          view === "orderDetail" && orderId ? customerApiFetch<CustomerOrder>(profileResult.isDispatcher ? `/dispatcher/orders/${orderId}` : `/orders/${orderId}`, token) : Promise.resolve(null),
          view === "orderDetail" && orderId ? customerApiFetch<CustomerOrderResponse[]>(`/orders/${orderId}/responses`, token) : Promise.resolve([]),
          shouldLoadNotification ? customerApiFetch<PortalNotification[]>("/notifications", token).catch(() => []) : Promise.resolve([]),
        ]);
        if (view === "orderDetail" && orderResult?.customerId && profileResult?.id && orderResult.customerId !== profileResult.id) {
          throw new Error("Це замовлення належить іншому користувачу");
        }
        const notifications = Array.isArray(notificationResult) ? notificationResult : [];
        const matchedNotification = notifications.find((item) => item.id === notificationId)
          || notifications.find((item) => String(item.data?.orderId || "") === String(orderId || "") && item.data?.reminderStep === reminderStep)
          || (reminderStep ? { id: notificationId || "date-reminder", data: { orderId, reminderStep } } : null);
        setProfile(profileResult);
        setOrders(Array.isArray(ordersResult) ? ordersResult : []);
        setOrder(orderResult);
        setOrderNotification(view === "orderDetail" ? matchedNotification : null);
        setOrderResponses(Array.isArray(responsesResult) ? responsesResult : []);
      } catch (err) {
        setOrders([]); setOrder(null); setOrderResponses([]);
        setError(err instanceof Error ? err.message : "Не вдалося завантажити дані");
      } finally {
        if (!silent) setLoading(false);
      }
  }, [view, orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, PORTAL_AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  function logout() {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(KIND_KEY);
    window.location.href = portalPath("/");
  }

  const title = view === "orders" ? "Мої замовлення" : view === "reports" ? "Звіти" : view === "settings" ? "Налаштування" : view === "profile" ? "Мій профіль" : view === "notifications" ? "Сповіщення" : view === "support" ? "Технічна підтримка" : view === "orderDetail" ? "Мої замовлення" : "Нове замовлення";
  return <LiveCustomerShell view={view} title={title} profile={profile} toast={toast}>{loading ? <div className="customer-card customer-live-state">Завантаження...</div> : error ? <div className="customer-card customer-live-state error">{error}</div> : view === "orders" ? <LiveOrdersView orders={orders}/> : view === "reports" ? profile?.isDispatcher ? <Reports token={getStoredUserToken()}/> : <LiveReportsView orders={orders}/> : view === "settings" ? <LiveSettingsView profile={profile} onLogout={logout}/> : view === "profile" ? <LiveProfileView profile={profile} onProfileSaved={setProfile}/> : view === "notifications" ? <Notifications role="customer"/> : view === "support" ? <Support notify={notify}/> : view === "orderDetail" ? order ? <LiveOrderDetailView order={order} responses={orderResponses} notification={orderNotification} onOrderUpdated={setOrder} onResponsesUpdated={setOrderResponses}/> : <div className="customer-card customer-live-state error">Замовлення не знайдено</div> : <LiveCreateView view={view}/>}</LiveCustomerShell>;
}

function CustomerNav({ view, isDispatcher = false, compact = false }: { view: CustomerView; isDispatcher?: boolean; compact?: boolean }) {
  const createActive = view === "create" || view === "createLocal" || view === "createLong";
  return <nav className="customer-nav" aria-label="Навігація кабінету замовника">
    <a href={portalPath("/customer/orders")} className={view === "orders" || view === "orderDetail" || view === "orderCreated" || view === "orderActive" || view === "orderReport" ? "active" : ""}><VIcon name="case"/><span>{compact ? "Замовлення" : "Мої замовлення"}</span></a>
    <a href={portalPath("/customer/create")} className={createActive ? "active" : ""}><VIcon name="plus"/><span>Створити</span></a>
    <a href={portalPath("/customer/reports")} className={view === "reports" ? "active" : ""}><VIcon name="chart"/><span>Звіти</span></a>
    <a href={portalPath("/customer/settings")} className={view === "settings" || view === "profile" ? "active" : ""}><VIcon name="settings"/><span>Налаштування</span></a>
  </nav>;
}

function Header({ title }: { title: string }) {
  return <header className="customer-topbar"><div><small>Кабінет замовника</small><h1>{title}</h1></div><div className="customer-tools"><ThemeToggle/><a href={portalPath("/customer/support")} aria-label="Підтримка"><VIcon name="headset"/></a><NotificationBell href={portalPath("/customer/notifications")}/><a className="customer-profile-link" href={portalPath("/customer/settings")} aria-label="Відкрити налаштування профілю"><span className="mini-avatar">РС</span></a></div></header>;
}

function formatRouteDistance(km: number) {
  return km >= 100 ? Math.round(km).toLocaleString("uk-UA") : km.toFixed(km >= 10 ? 1 : 2).replace(".", ",");
}

function fallbackDistanceKm(from: GooglePoint, to: GooglePoint) {
  const earthRadiusKm = 6371;
  const toRad = (value: number) => value * Math.PI / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLon = toRad(to.lon - from.lon);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLon / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Driving distance via Google Directions; falls back to the straight line.
// Returns a cancel function for useEffect cleanup.
function requestRoadDistanceKm(from: GooglePoint, to: GooglePoint, onDone: (km: number, byRoad: boolean) => void) {
  const fallbackKm = fallbackDistanceKm(from, to);
  if (!window.google?.maps?.DirectionsService) {
    onDone(fallbackKm, false);
    return () => {};
  }
  let active = true;
  new window.google.maps.DirectionsService().route({
    origin: { lat: from.lat, lng: from.lon },
    destination: { lat: to.lat, lng: to.lon },
    travelMode: window.google.maps.TravelMode.DRIVING,
  }, (result: any, status: string) => {
    if (!active) return;
    const meters = result?.routes?.[0]?.legs?.reduce((sum: number, leg: any) => sum + (leg.distance?.value || 0), 0) || 0;
    if (status === "OK" && meters > 0) onDone(meters / 1000, true);
    else onDone(fallbackKm, false);
  });
  return () => { active = false; };
}

// Mirrors normalizeCity/isIntraCityRoute in src/controllers/orderController.js:
// the server creates a same-city order as LOCAL unless the route is over 70 km.
function normalizedCity(value?: string | null) {
  return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
}

function isSameCityLongDistance(pickup: GooglePoint | null, dropoff: GooglePoint | null, km: number | "") {
  const from = normalizedCity(pickup?.city);
  if (!from || from !== normalizedCity(dropoff?.city)) return false;
  return !(typeof km === "number" && km > 70);
}

type RouteDistance = { text: string; km: number | ""; pending: boolean };
type RouteState = { pickup: GooglePoint | null; dropoff: GooglePoint | null; distance: RouteDistance };

function AddressFields({ longDistance = false, onRouteChange }: { longDistance?: boolean; onRouteChange?: (route: RouteState) => void }) {
  const [pickup, setPickup] = useState<GooglePoint | null>(null);
  const [dropoff, setDropoff] = useState<GooglePoint | null>(null);
  const [distance, setDistance] = useState<RouteDistance>({ text: "", km: "", pending: false });

  useEffect(() => {
    onRouteChange?.({ pickup, dropoff, distance });
  }, [pickup, dropoff, distance]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pickup || !dropoff) {
      setDistance({ text: "", km: "", pending: false });
      return;
    }

    setDistance({ text: "Рахуємо відстань маршруту...", km: "", pending: true });
    return requestRoadDistanceKm(pickup, dropoff, (km, byRoad) => {
      setDistance({ text: `≈ ${formatRouteDistance(km)} км ${byRoad ? "дорогою" : "по прямій"}`, km: Number(km.toFixed(2)), pending: false });
    });
  }, [pickup, dropoff]);

  return <>
    <div className="create-address-grid">
      <GooglePlacePicker name="pickup" label="Звідки" tone="green" mapMode="toggle" onPointChange={setPickup}/>
      <GooglePlacePicker name="dropoff" label="Куди" tone="orange" mapMode="toggle" onPointChange={setDropoff}/>
    </div>
    {longDistance && !distance.pending && typeof distance.km === "number" && distance.km > 70 && normalizedCity(pickup?.city) !== "" && normalizedCity(pickup?.city) === normalizedCity(dropoff?.city) && <p className="orange-notice">Маршрут понад 70 км, тому замовлення буде оформлене як далеке.</p>}
    {longDistance && !distance.pending && isSameCityLongDistance(pickup, dropoff, distance.km) && <p className="orange-notice">Обидві адреси у місті {pickup?.city}, тому замовлення буде оформлене як місцеве. Далеке перевезення — для маршрутів між різними населеними пунктами або понад 70 км.</p>}
    <input type="hidden" name="distanceKm" value={distance.km}/>
  </>;
}

function CargoFields() {
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  return <section className="form-section"><div className="section-heading"><span><VIcon name="cube"/></span><div><h3>Вантаж і послуги</h3><p>Укажіть габарити, вагу та спосіб оплати</p></div></div><div className="dimension-grid"><label>Довжина, м<input name="cargoLength" placeholder="0"/></label><label>Ширина, м<input name="cargoWidth" placeholder="0"/></label><label>Висота, м<input name="cargoHeight" placeholder="0"/></label><label>Вага, кг<input name="cargoWeight" placeholder="0"/></label></div><p className="form-hint">Об’єм порахуємо після введення габаритів.</p><div className="option-row"><label><input name="loadHelp" type="checkbox" value="true"/> Допомога із завантаженням</label><label><input name="unloadHelp" type="checkbox" value="true"/> Допомога з розвантаженням</label></div><input type="hidden" name="payment" value={payment}/><div className="payment-switch" role="group" aria-label="Спосіб оплати"><button type="button" className={payment === "cash" ? "active" : ""} aria-pressed={payment === "cash"} onClick={() => setPayment("cash")}>Готівка</button><button type="button" className={payment === "card" ? "active" : ""} aria-pressed={payment === "card"} onClick={() => setPayment("card")}>Карта</button></div></section>;
}

function formatUploadSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}

function CargoPhotoUpload({ onFilesChange }: { onFilesChange: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<Array<{ previewUrl: string }>>([]);
  const [photos, setPhotos] = useState<Array<{ id: string; name: string; size: number; previewUrl: string; file: File }>>([]);

  function revokePhotos(items: Array<{ previewUrl: string }>) {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  }

  useEffect(() => () => revokePhotos(photosRef.current), []);

  return <div className="cargo-photo-upload-wrap">
    <div className="photo-drop cargo-photo-upload">
      <input
        ref={inputRef}
        name="photos"
        type="file"
        accept="image/*"
        multiple
        onChange={(event) => {
          const selectedFiles = Array.from(event.target.files || []).slice(0, 6);
          revokePhotos(photosRef.current);
          const nextPhotos = selectedFiles.map((file) => ({
            id: `${file.name}-${file.size}-${file.lastModified}`,
            name: file.name,
            size: file.size,
            previewUrl: URL.createObjectURL(file),
            file,
          }));
          photosRef.current = nextPhotos;
          setPhotos(nextPhotos);
          onFilesChange(nextPhotos.map((photo) => photo.file));
          event.target.value = "";
        }}
      />
      <VIcon name="image"/>
      <div><strong>Додати фото вантажу</strong><small>{photos.length ? `${photos.length} фото вибрано` : "Фото або файл із галереї"}</small></div>
      <button type="button" onClick={() => inputRef.current?.click()}>Обрати</button>
    </div>
    {photos.length > 0 && <div className="cargo-photo-list">
      {photos.map((photo) => <div key={photo.id} className="cargo-photo-item">
        <img src={photo.previewUrl} alt={photo.name}/>
        <span><strong>{photo.name}</strong><small>{formatUploadSize(photo.size)}</small></span>
        <button type="button" onClick={() => {
          URL.revokeObjectURL(photo.previewUrl);
          const nextPhotos = photos.filter((item) => item.id !== photo.id);
          photosRef.current = nextPhotos;
          setPhotos(nextPhotos);
          onFilesChange(nextPhotos.map((item) => item.file));
        }}>Прибрати</button>
      </div>)}
    </div>}
  </div>;
}

function CreateForm({ longDistance }: { longDistance: boolean }) {
  const [arrival, setArrival] = useState<"" | "now" | "hour" | "planned">(longDistance ? "" : "now");
  const [freeDate, setFreeDate] = useState(false);
  const [negotiable, setNegotiable] = useState(false);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [route, setRoute] = useState<RouteState>({ pickup: null, dropoff: null, distance: { text: "", km: "", pending: false } });
  const [cargoText, setCargoText] = useState("");
  const [priceText, setPriceText] = useState("");
  const planned = longDistance || arrival === "planned";
  const effectiveFreeDate = planned && freeDate;
  const [defaultDates] = useState(() => scheduleDefaults());

  function normalizedNumber(value: FormDataEntryValue | null) {
    return String(value || "").trim().replace(/\s+/g, "").replace(",", ".");
  }

  function appendText(fd: FormData, name: string, value: FormDataEntryValue | null) {
    const text = String(value || "").trim();
    if (text) fd.append(name, text);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    const form = event.currentTarget;
    const raw = new FormData(form);
    const pickupLocation = String(raw.get("pickupLocation") || "").trim();
    const dropoffLocation = String(raw.get("dropoffLocation") || "").trim();
    const cargoType = String(raw.get("cargoType") || "").trim();
    if (!pickupLocation || !dropoffLocation) {
      setSubmitError("Вкажіть адреси завантаження та доставки");
      return;
    }
    if (!cargoType) {
      setSubmitError("Вкажіть опис вантажу");
      return;
    }
    if (!photoFiles.some((file) => file instanceof File && file.size > 0)) {
      setSubmitError("Додайте хоча б одне фото вантажу");
      return;
    }

    let schedule;
    try {
      schedule = buildOrderSchedule(raw, planned, effectiveFreeDate, arrival === "hour");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Перевірте дату та час");
      return;
    }

    const fd = new FormData();
    ["pickupLocation", "dropoffLocation", "pickupCity", "pickupAddress", "pickupLat", "pickupLon", "dropoffCity", "dropoffAddress", "dropoffLat", "dropoffLon", "cargoType"].forEach((name) => appendText(fd, name, raw.get(name)));
    ["cargoLength", "cargoWidth", "cargoHeight", "cargoWeight"].forEach((name) => {
      const value = normalizedNumber(raw.get(name));
      if (value) fd.append(name, value);
    });

    const length = Number(normalizedNumber(raw.get("cargoLength")));
    const width = Number(normalizedNumber(raw.get("cargoWidth")));
    const height = Number(normalizedNumber(raw.get("cargoHeight")));
    if (length > 0 && width > 0 && height > 0) {
      fd.append("cargoVolume", (length * width * height).toFixed(2));
    }

    const distance = normalizedNumber(raw.get("distanceKm"));
    if (distance) fd.append("distance", distance);
    fd.append("requestedOrderType", longDistance ? "LONG_DISTANCE" : "LOCAL");
    fd.append("timingOption", longDistance ? "" : arrival === "hour" ? "WITHIN_1_HOUR" : arrival === "planned" ? "SCHEDULED" : "ASAP");
    fd.append("freeDate", effectiveFreeDate ? "true" : "false");
    fd.append("loadHelp", raw.get("loadHelp") ? "true" : "false");
    fd.append("unloadHelp", raw.get("unloadHelp") ? "true" : "false");
    fd.append("payment", String(raw.get("payment") || "cash"));
    fd.append("insurance", "false");
    fd.append("agreedPrice", negotiable ? "true" : "false");
    if (longDistance) {
      appendText(fd, "price", raw.get("price"));
    }

    fd.append("loadFrom", schedule.loadFrom.toISOString());
    fd.append("loadTo", schedule.loadTo.toISOString());
    fd.append("unloadFrom", schedule.unloadFrom.toISOString());
    fd.append("unloadTo", schedule.unloadTo.toISOString());
    if (schedule.freeDateUntil) fd.append("freeDateUntil", schedule.freeDateUntil.toISOString());

    photoFiles.forEach((file) => {
      if (file instanceof File && file.size > 0) fd.append("photos", file);
    });

    setSubmitting(true);
    setSubmitError("");
    try {
      const created = await customerApiFetch<CustomerOrder>("/orders", token, { method: "POST", body: fd });
      window.location.href = portalPath(`/customer/orders/${created.id}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Не вдалося створити замовлення");
    } finally {
      setSubmitting(false);
    }
  }

  const timingLabel = longDistance
    ? effectiveFreeDate ? "Вільна дата, 7 днів" : "За вказаними датами"
    : arrival === "hour" ? "До 1 години" : arrival === "planned" ? effectiveFreeDate ? "Вільна дата, 7 днів" : "Заплановано" : "Якнайшвидше";
  const priceLabel = !longDistance
    ? "Погодинна, ціну запропонують водії"
    : priceText.trim()
      ? `${priceText.trim()} грн${negotiable ? " · договірна" : ""}`
      : negotiable ? "Договірна" : "Не вказано";
  const distanceLabel = route.distance.pending
    ? "Рахуємо..."
    : typeof route.distance.km === "number" && route.distance.km > 0 ? `≈ ${formatRouteDistance(route.distance.km)} км` : "—";
  const missing = [
    !route.pickup && "адреса «Звідки»",
    !route.dropoff && "адреса «Куди»",
    !cargoText.trim() && "опис вантажу",
    !photoFiles.length && "фото вантажу",
  ].filter(Boolean) as string[];

  return <form className="create-order-form create-layout" onSubmit={submit} onChange={() => submitError && setSubmitError("")}>
    <div className="create-main">
      <section className="customer-card form-section route-form"><div className="order-type-line"><div><small>Тип замовлення</small><strong>{longDistance ? "Далеке перевезення" : "Місцеве перевезення"}</strong></div><a href={portalPath("/customer/create")}>Змінити</a></div><AddressFields longDistance={longDistance} onRouteChange={setRoute}/></section>
      <section className="customer-card form-section"><div className="section-heading"><span><VIcon name="clock"/></span><div><h3>{longDistance ? "Дата та час" : "Коли потрібне авто"}</h3><p>{longDistance ? "Вікно завантаження і розвантаження" : "Оберіть швидкість подачі автомобіля"}</p></div></div>{!longDistance && <div className="choice-pills" role="group" aria-label="Час подачі автомобіля"><button type="button" className={arrival === "now" ? "active" : ""} aria-pressed={arrival === "now"} onClick={() => setArrival("now")}>Якнайшвидше</button><button type="button" className={arrival === "hour" ? "active" : ""} aria-pressed={arrival === "hour"} onClick={() => setArrival("hour")}>До 1 год</button><button type="button" className={arrival === "planned" ? "active" : ""} aria-pressed={arrival === "planned"} onClick={() => setArrival("planned")}>Запланувати</button></div>}
        {planned && <div className="create-schedule-fields">
          <label className="toggle-row"><span><strong>Вільна дата</strong><small>Водій погодить день і час із вами</small></span><input type="checkbox" checked={freeDate} onChange={(event) => setFreeDate(event.target.checked)}/><i aria-hidden="true"/></label>
          {freeDate ? <p className="form-hint">Замовлення буде актуальним 7 днів і показуватиметься водіям у вибраному місті завантаження.</p> : <>
            <h4>Завантаження</h4>
            <div className="schedule-grid create-schedule-grid">
              <label>Дата завантаження<input name="loadDate" type="date" defaultValue={defaultDates.loadDate} required/></label>
              <label>Час від<input name="loadTimeFrom" type="time" defaultValue="09:00" required/></label>
              <label>Час до<input name="loadTimeTo" type="time" defaultValue="18:00" required/></label>
            </div>
            <h4>Розвантаження</h4>
            <div className="schedule-grid create-schedule-grid">
              <label>Дата розвантаження<input name="unloadDate" type="date" defaultValue={defaultDates.unloadDate} required/></label>
              <label>Час від<input name="unloadTimeFrom" type="time" defaultValue="09:00" required/></label>
              <label>Час до<input name="unloadTimeTo" type="time" defaultValue="18:00" required/></label>
            </div>
          </>}
        </div>}
      </section>
      <section className="customer-card form-section"><div className="section-heading"><span><VIcon name="edit"/></span><div><h3>Опис вантажу</h3><p>Додайте деталі, важливі для водія</p></div></div><textarea name="cargoType" placeholder="Наприклад: меблі, коробки, побутова техніка" onChange={(event) => setCargoText(event.target.value)}/><CargoPhotoUpload onFilesChange={setPhotoFiles}/></section>
      <section className="customer-card"><CargoFields/></section>
      {longDistance && <section className="customer-card form-section"><div className="section-heading"><span><VIcon name="case"/></span><div><h3>Вартість перевезення</h3><p>Запропонуйте ціну або залиште її договірною</p></div></div><div className="price-row"><label>Ціна, грн<input name="price" placeholder="0" onChange={(event) => setPriceText(event.target.value)}/></label><label className="toggle-row compact"><span><strong>Договірна</strong><small>Ціну погодите з водієм</small></span><input type="checkbox" checked={negotiable} onChange={(event) => setNegotiable(event.target.checked)}/><i aria-hidden="true"/></label></div></section>}
    </div>
    <aside className="customer-card create-summary" aria-label="Підсумок замовлення">
      <h3>Підсумок</h3>
      {route.pickup || route.dropoff
        ? <GoogleRoutePreview pickup={route.pickup} dropoff={route.dropoff} pickupColor="#19aa56" dropoffColor="#ef7624" className="create-summary-map"/>
        : <div className="create-summary-map placeholder"><VIcon name="route" size={22}/><span>Маршрут з’явиться після вибору адрес</span></div>}
      <dl className="create-summary-rows">
        <div><dt>Відстань</dt><dd>{distanceLabel}</dd></div>
        <div><dt>Тип</dt><dd><span className={`order-stage-chip ${longDistance ? "tone-action" : "tone-progress"}`}>{longDistance ? "Далеке" : "Місцеве"}</span></dd></div>
        <div><dt>Подача</dt><dd>{timingLabel}</dd></div>
        <div><dt>{longDistance ? "Ціна" : "Оплата"}</dt><dd>{priceLabel}</dd></div>
      </dl>
      {submitError && <div className="customer-form-error">{submitError}</div>}
      <button className="customer-primary submit-order" type="submit" disabled={submitting}>{submitting ? "Створюємо..." : "Створити замовлення"}</button>
      <p className={`create-summary-missing ${missing.length ? "" : "ready"}`}>{missing.length ? `Лишилось заповнити: ${missing.join(", ")}` : "Усе готово, можна створювати"}</p>
    </aside>
  </form>;
}

function OrderFacts() {
  return <section className="customer-card order-facts-card"><h3>Маршрут і деталі</h3><div className="fact-route"><i className="from"/><div><span>Звідки</span><strong>Черкаси, вулиця Героїв Дніпра 81</strong></div><i className="to"/><div><span>Куди</span><strong>Черкаси, Руськополянський проїзд</strong></div></div><div className="facts-visual-grid"><FactVisual icon="route" label="Відстань" value="≈ 8 км" tone="blue"/><FactVisual icon="cube" label="Габарити" value="1 × 1 × 0,5 м · 0,50 м³" tone="violet"/><FactVisual icon="case" label="Вага" value="20 кг" tone="orange"/><FactVisual icon="car" label="Подача авто" value="До 1 години" tone="green"/><FactVisual icon="check" label="Оплата" value="Готівка" tone="teal"/><FactVisual icon="edit" label="Опис" value="Тест" tone="slate" wide/></div><div className="cargo-photo-placeholder"><VIcon name="image" size={28}/><span>Фото вантажу</span></div></section>;
}

function OrderDetail({ active }: { active: boolean }) {
  return <><a className="back-link" href={portalPath("/customer/orders")}><VIcon name="arrow"/>До замовлень</a><div className="order-detail-head"><div><small>Замовлення № 130 · 26.08.2026, 11:53</small><h2>{active ? "Перевезення в роботі" : "Отримано пропозицію водія"}</h2></div><span className={`big-status ${active ? "blue" : "green"}`}>{active ? "В роботі" : "Створено"}</span></div><div className="order-detail-grid"><div>
    {!active && <section className="customer-card driver-offer"><div className="offer-title"><span className="mini-avatar green">РС</span><div><strong>Рябенко Сергій</strong><small>★ 5.0 · ✓ 5 виконаних</small></div><span>Готовий виконати</span></div><div className="offer-values"><p><span>Ставка</span><strong>450 грн/год</strong></p><p><span>Мінімум</span><strong>1 година</strong></p><p><span>Прибуде</span><strong>до 30 хв</strong></p></div><div className="offer-actions"><a href={portalPath("/customer/orders/130/active")}>Обрати водія</a><button>Відхилити</button></div></section>}
    {active && <section className="customer-card active-driver"><div><span className="mini-avatar green">РС</span><div><small>Ваш водій</small><h3>Рябенко Сергій</h3><p>★ 5.0 · зелений Fiat Ducato</p></div></div><a href="tel:+380504233382"><VIcon name="phone"/>Зателефонувати</a><div className="progress-steps"><span className="done"><i><VIcon name="check" size={13}/></i>Водія обрано</span><span className="current"><i>2</i>Прямує до вас</span><span><i>3</i>Перевезення</span><span><i>4</i>Завершено</span></div></section>}
    <OrderFacts/>
  </div><aside className="customer-card order-side"><h3>Стан замовлення</h3><div className="timeline"><p className="done"><i/><span><strong>Створено</strong><small>26.08.2026, 11:53</small></span></p><p className={active ? "done" : "current"}><i/><span><strong>{active ? "Водія підтверджено" : "Пропозиція від водія"}</strong><small>{active ? "26.08.2026, 11:58" : "26.08.2026, 11:55"}</small></span></p>{active && <p className="current"><i/><span><strong>Водій прямує до вас</strong><small>Орієнтовно до 30 хв</small></span></p>}</div>{!active && <p className="side-note">Перевірте ставку, рейтинг і час прибуття водія перед підтвердженням.</p>}{active && <p className="side-note blue">Після виконання перевезення ви зможете оцінити водія.</p>}</aside></div></>;
}

type ReportOrder = { id:number; date:string; driver:string; initials:string; from:string; to:string; distance:string; dimensions:string; weight:string; totalTime:string; cargoTime:string; idle:string; price:string; status:"Виконано"|"Затримка"; rating:string; review:string };
const reportOrders: Record<number, ReportOrder> = {
  130:{id:130,date:"26.08.2026, 11:53",driver:"Сергій Рябенко",initials:"СР",from:"Черкаси, вулиця Героїв Дніпра 81",to:"Черкаси, Руськополянський проїзд",distance:"8 км",dimensions:"1 × 1 × 0,5 м · 0,50 м³",weight:"20 кг",totalTime:"2 год 18 хв",cargoTime:"1 год 12 хв",idle:"18 хв",price:"450 грн",status:"Виконано",rating:"5,0",review:"Водій прибув вчасно, вантаж доставлено обережно."},
  124:{id:124,date:"25.08.2026, 13:57",driver:"Олексій Мельник",initials:"ОМ",from:"Черкаси, вулиця Шевченка 235",to:"Кропивницький, вулиця Шевченка 12",distance:"127 км",dimensions:"1 × 0,5 × 0,7 м · 0,35 м³",weight:"20 кг",totalTime:"4 год 46 хв",cargoTime:"3 год 08 хв",idle:"24 хв",price:"1 000 грн",status:"Виконано",rating:"4,8",review:"Перевезення виконано акуратно, зв’язок із водієм був постійний."},
  121:{id:121,date:"24.08.2026, 09:20",driver:"Іван Коваль",initials:"ІК",from:"Черкаси, бульвар Шевченка 207",to:"Слобода, Жовтнева вулиця 5",distance:"31 км",dimensions:"1,2 × 0,8 × 0,6 м · 0,58 м³",weight:"45 кг",totalTime:"2 год 04 хв",cargoTime:"1 год 21 хв",idle:"11 хв",price:"444 грн",status:"Виконано",rating:"5,0",review:"Все добре, водій допоміг із завантаженням."},
  118:{id:118,date:"23.08.2026, 15:10",driver:"Андрій Бондар",initials:"АБ",from:"Черкаси, вулиця Смілянська 122",to:"Сміла, вулиця Соборна 96",distance:"36 км",dimensions:"1,8 × 1,1 × 0,9 м · 1,78 м³",weight:"160 кг",totalTime:"2 год 42 хв",cargoTime:"1 год 34 хв",idle:"29 хв",price:"850 грн",status:"Затримка",rating:"4,2",review:"Вантаж доставлено цілим, але із запізненням."},
  115:{id:115,date:"22.08.2026, 08:15",driver:"Сергій Рябенко",initials:"СР",from:"Черкаси, вулиця Благовісна 170",to:"Київ, проспект Перемоги 24",distance:"192 км",dimensions:"2 × 1,2 × 1 м · 2,40 м³",weight:"280 кг",totalTime:"6 год 12 хв",cargoTime:"4 год 18 хв",idle:"22 хв",price:"3 200 грн",status:"Виконано",rating:"5,0",review:"Чітко за графіком, рекомендую водія."},
  112:{id:112,date:"21.08.2026, 10:40",driver:"Олексій Мельник",initials:"ОМ",from:"Черкаси, вулиця Надпільна 248",to:"Умань, вулиця Європейська 12",distance:"185 км",dimensions:"1,6 × 1 × 0,8 м · 1,28 м³",weight:"130 кг",totalTime:"5 год 24 хв",cargoTime:"3 год 46 хв",idle:"31 хв",price:"2 900 грн",status:"Виконано",rating:"4,7",review:"Умови виконані, вантаж передано без пошкоджень."},
  109:{id:109,date:"19.08.2026, 07:50",driver:"Іван Коваль",initials:"ІК",from:"Черкаси, вулиця Хрещатик 200",to:"Київ, вулиця Велика Васильківська 72",distance:"190 км",dimensions:"1,4 × 0,9 × 0,7 м · 0,88 м³",weight:"95 кг",totalTime:"6 год 03 хв",cargoTime:"4 год 11 хв",idle:"19 хв",price:"3 050 грн",status:"Виконано",rating:"4,9",review:"Водій завжди був на зв’язку, все виконано добре."},
  104:{id:104,date:"17.08.2026, 12:25",driver:"Андрій Бондар",initials:"АБ",from:"Черкаси, вулиця Чорновола 55",to:"Золотоноша, вулиця Шевченка 70",distance:"38 км",dimensions:"1 × 0,7 × 0,5 м · 0,35 м³",weight:"32 кг",totalTime:"2 год 31 хв",cargoTime:"1 год 28 хв",idle:"27 хв",price:"760 грн",status:"Виконано",rating:"4,6",review:"Замовлення виконано, зауважень до вантажу немає."},
};

function ReportOrderDetail({ orderId }: { orderId:number }) {
  const item = reportOrders[orderId] ?? reportOrders[130];
  return <><a className="back-link" href={portalPath("/customer/reports")}><VIcon name="arrow"/>До звітів</a><div className="order-detail-head"><div><small>Замовлення № {item.id} · {item.date}</small><h2>{item.from.split(",")[0]} → {item.to.split(",")[0]}</h2></div><span className={`big-status ${item.status === "Затримка" ? "orange" : "green"}`}>{item.status}</span></div><div className="order-detail-grid"><div><section className="customer-card active-driver report-driver-card"><div><span className="mini-avatar green">{item.initials}</span><div><small>Водій замовлення</small><h3>{item.driver}</h3><p>Оцінка від замовника: ★ {item.rating}</p></div></div></section><section className="customer-card order-facts-card"><h3>Маршрут і деталі</h3><div className="fact-route"><i className="from"/><div><span>Звідки</span><strong>{item.from}</strong></div><i className="to"/><div><span>Куди</span><strong>{item.to}</strong></div></div><div className="facts-visual-grid"><FactVisual icon="route" label="Відстань дорогами" value={item.distance} tone="blue"/><FactVisual icon="cube" label="Габарити" value={item.dimensions} tone="violet"/><FactVisual icon="case" label="Вага" value={item.weight} tone="orange"/><FactVisual icon="clock" label="Загальний час" value={item.totalTime} tone="blue"/><FactVisual icon="route" label="Від «Отримав» до «Віддав»" value={item.cargoTime} tone="green"/><FactVisual icon="clock" label="Очікування" value={item.idle} tone="orange"/><FactVisual icon="check" label="Фінальна ціна" value={item.price} tone="teal" wide/></div></section></div><aside><section className="customer-card order-side report-order-side"><h3>Історія виконання</h3><div className="timeline"><p className="done"><i/><span><strong>Створено</strong><small>09:10</small></span></p><p className="done"><i/><span><strong>Водія підтверджено</strong><small>09:24</small></span></p><p className="done"><i/><span><strong>Вантаж отримано</strong><small>10:08</small></span></p><p className="done"><i/><span><strong>Вантаж передано</strong><small>11:20</small></span></p><p className="done"><i/><span><strong>Замовлення завершено</strong><small>11:28</small></span></p></div></section><section className="customer-card customer-review-card"><span>Оцінка замовника</span><strong>★ {item.rating}</strong><p>{item.review}</p></section></aside></div></>;
}

function formatNotificationTime(value?: string) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" });
}

function getNotificationHref(item: PortalNotification, role: "customer" | "driver") {
  const data = item.data || {};
  const orderId = data.orderId != null ? String(data.orderId) : "";
  const target = data.navigateTo || "";

  if (target === "driverOrders" || target === "driverHistory") return portalPath("/driver/orders");
  if (target === "SupportRequest" || target === "supportRequest") return portalPath(role === "driver" ? "/driver/support" : "/customer/support");
  if (target === "ratingDetail") return portalPath(role === "driver" ? "/driver/orders" : "/customer/reports");
  if (orderId) {
    if (role === "driver") return portalPath(`/driver/orders/${orderId}`);
    const params = new URLSearchParams({ notificationId: item.id });
    if (data.reminderStep) params.set("reminderStep", data.reminderStep);
    return portalPath(`/customer/orders/${orderId}?${params.toString()}`);
  }
  return "";
}

export function Notifications({ role = "customer" }: { role?: "customer" | "driver" }) {
  const [items, setItems] = useState<PortalNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const unreadCount = items.filter((item) => !item.read).length;

  const loadNotifications = useCallback(async (silent = false) => {
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }
    try {
      if (!silent) setLoading(true);
      const nextItems = await customerApiFetch<PortalNotification[]>("/notifications", token);
      setItems(Array.isArray(nextItems) ? nextItems : []);
      setError("");
    } catch (err) {
      if (silent) return;
      setError(err instanceof Error ? err.message : "Не вдалося завантажити сповіщення");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadNotifications(true);
    }, PORTAL_AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  async function markAllRead() {
    const token = getStoredUserToken();
    if (!token) return;
    setItems((current) => current.map((item) => ({ ...item, read: true })));
    notifyNotificationBadgeChanged();
    try {
      await customerApiFetch("/notifications/read-all", token, { method: "PUT" });
    } catch {
      loadNotifications();
    }
  }

  async function markRead(id: string) {
    const token = getStoredUserToken();
    if (!token || !id) return;
    setItems((current) => current.map((item) => item.id === id ? { ...item, read: true } : item));
    notifyNotificationBadgeChanged();
    try {
      await customerApiFetch(`/notifications/${id}/read`, token, { method: "PUT" });
    } catch {
      loadNotifications();
    }
  }

  return <>{unreadCount > 0 && <div className="customer-page-intro actions-only"><button className="mark-read" onClick={markAllRead}>Прочитати всі</button></div>}{loading ? <div className="customer-card customer-live-state">Завантаження сповіщень...</div> : error ? <div className="customer-card customer-live-state error">{error}</div> : items.length === 0 ? <div className="customer-card customer-empty compact"><span className="empty-illustration"><VIcon name="bell" size={32}/></span><h3>Сповіщень поки немає</h3><p>Тут з’являтимуться повідомлення про ваші замовлення.</p></div> : <div className="notification-list">{groupNotificationsByDay(items).map((section) => <section className="notification-day" key={section.title}><h3>{section.title}</h3>{section.items.map((item) => {
    const href = getNotificationHref(item, role);
    const view = getNotificationView(item);
    const meta = [view.orderNumber ? `№ ${view.orderNumber}` : "", formatNotificationTime(item.receivedAt)].filter(Boolean).join(" · ");
    const showAction = Boolean(view.actionLabel && href && !item.read);
    const className = `customer-card notification-item kind-${view.kind} ${item.read ? "" : "unread"}`;
    const content = <><span className="notification-icon"><VIcon name={NOTIFICATION_ICON[view.kind]}/></span><div><strong>{view.title}</strong>{meta && <small>{meta}</small>}{view.body && <p>{view.body}</p>}{showAction && <span className="notification-action">{view.actionLabel}</span>}</div>{!item.read && <i aria-label="Непрочитане"/>}{href && !showAction && <VIcon name="chevron"/>}</>;
    return href ? <a key={item.id} className={className} href={href} onClick={() => markRead(item.id)}>{content}</a> : <button key={item.id} className={className} onClick={() => markRead(item.id)}>{content}</button>;
  })}</section>)}</div>}</>;
}

const SUPPORT_REFRESH_MS = 5000;

const SUPPORT_QUICK_QUESTIONS = [
  {
    id: "what-is-vango",
    question: "Що таке VanGo?",
    answer: "VanGo - це застосунок для швидкого пошуку вантажних перевезень. Клієнти можуть створювати замовлення, а водії - знаходити відповідні заявки, домовлятися про умови та виконувати перевезення.",
  },
  {
    id: "phone-format",
    question: "У якому форматі вводити номер телефону?",
    answer: "Вводьте український номер без зайвих символів. Найкраще використовувати формат +380XXXXXXXXX або 0XXXXXXXXX. Якщо код не надходить, спершу перевірте, чи немає помилки в цифрах.",
  },
  {
    id: "sms-not-received",
    question: "Не прийшло SMS з кодом. Що робити?",
    answer: "Перевірте введений номер, зачекайте до хвилини та спробуйте надіслати код ще раз. Також перевірте інтернет, сигнал мобільної мережі та чи не потрапило SMS у спам або заблоковані повідомлення.",
  },
  {
    id: "no-notifications",
    question: "Чому немає сповіщень?",
    answer: "Перевірте, чи дозволені сповіщення для VanGo в налаштуваннях телефону. Також переконайтесь, що є інтернет та чи ви увійшли в акаунт. Історію можна переглянути через дзвіночок у верхній частині екрана.",
  },
  {
    id: "create-order",
    question: "Як створити замовлення?",
    answer: "Перейдіть у роль \"Замовник\" і відкрийте вкладку \"Створити\". Заповніть точки завантаження та розвантаження, дату, параметри вантажу, оплату й опис. Якщо додаєте фото, дочекайтесь завершення завантаження, після чого натисніть кнопку створення замовлення.",
  },
  {
    id: "cannot-create-order",
    question: "Не вдається створити замовлення",
    answer: "Перевірте, чи заповнені обовʼязкові поля: адреси, дата, параметри вантажу, оплата та опис. Якщо є фото, дочекайтесь завершення завантаження. Після цього перевірте інтернет і спробуйте ще раз.",
  },
  {
    id: "delete-order",
    question: "Чи можна видалити замовлення?",
    answer: "Замовник може видалити лише своє замовлення зі статусом \"Створено\", поки водій ще не підтверджений і виконання не почалося. Якщо замовлення вже прийняте, в роботі, доставлене або виконане, видалити його не можна: можна скасувати підтвердженого водія, якщо така дія доступна, або передати питання у техпідтримку.",
  },
  {
    id: "search-orders",
    question: "Як шукати замовлення?",
    answer: "Перейдіть у роль \"Водій\" і відкрийте вкладку \"Мапа\". Там показуються доступні замовлення поруч із вами або в обраному районі. За потреби змініть фільтри пошуку, відкрийте потрібне замовлення та натисніть \"Відгукнутися\", щоб запропонувати свої умови.",
  },
  {
    id: "orders-not-visible",
    question: "Чому я не бачу замовлення?",
    answer: "Перевірте вашу роль, фільтри, мапу або список доступних замовлень. Для водія заявки можуть не показуватись, якщо немає активних замовлень у вибраному районі або фільтр звужує пошук.",
  },
  {
    id: "change-role",
    question: "Як змінити роль у застосунку?",
    answer: "Відкрийте налаштування та скористайтесь перемикачем ролі. Клієнт створює замовлення, водій шукає та виконує перевезення.",
  },
  {
    id: "app-error",
    question: "Що робити, якщо застосунок показує помилку?",
    answer: "Оновіть екран, перевірте інтернет і повторіть дію. Якщо помилка не зникає, перезапустіть застосунок. Для входу, SMS та сповіщень також варто перевірити дозволи застосунку в налаштуваннях телефону.",
  },
];

function supportStatusLabel(status?: string) {
  const normalized = status === "CLOSED" ? "ANSWERED" : status || "OPEN";
  return normalized === "ANSWERED" ? "Є відповідь" : "Передано";
}

function supportPhotoUrl(photo: string) {
  return normalizePhotoUrl(photo);
}

export function Support({ notify }: { notify: (message: string) => void }) {
  const [question, setQuestion] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [items, setItems] = useState<SupportQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [botQuestion, setBotQuestion] = useState("");
  const [botLoading, setBotLoading] = useState(false);
  const [botMessages, setBotMessages] = useState<SupportBotMessage[]>([
    { id: "welcome", role: "bot", text: "Привіт! Я робот підтримки VanGo. Питайте про замовлення, ролі, сповіщення, оплату або налаштування." },
  ]);
  const [activeSupportPanel, setActiveSupportPanel] = useState<"bot" | "request" | null>(null);
  const botMessagesEndRef = useRef<HTMLDivElement | null>(null);

  async function loadQuestions(silent = false) {
    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await customerApiFetch<SupportQuestion[]>("/support/questions", token);
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      if (!silent) setErrorMessage(err instanceof Error ? err.message : "Не вдалося завантажити звернення");
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadQuestions();
    const timer = window.setInterval(() => loadQuestions(true), SUPPORT_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (activeSupportPanel === "bot") {
      botMessagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [activeSupportPanel, botMessages]);

  function updatePhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files || []);
    setPhotos((current) => [...current, ...selected].slice(0, 5));
    event.currentTarget.value = "";
  }

  function removePhoto(index: number) {
    setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  async function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || submitting) return;

    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    const form = new FormData();
    form.append("question", text);
    photos.forEach((photo) => form.append("photos", photo));

    setSubmitting(true);
    setSuccessMessage("");
    setErrorMessage("");
    try {
      const response = await customerApiFetch<{ message?: string }>("/support/questions", token, {
        method: "POST",
        body: form,
      });
      setQuestion("");
      setPhotos([]);
      setSuccessMessage(response.message || "Питання передано розробникам. Ви отримаєте відповідь у застосунку найближчим часом.");
      notify("Питання передано розробникам");
      await loadQuestions(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Не вдалося передати питання. Спробуйте ще раз.");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendBotQuestion(value: string) {
    const text = value.trim();
    if (!text || botLoading) return;

    const token = getStoredUserToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    const createdAt = Date.now();
    const pendingId = `bot-${createdAt}`;
    const history = botMessages
      .filter((message) => !message.pending && message.id !== "welcome")
      .slice(-8)
      .map((message) => ({ role: message.role, text: message.text }));
    setBotLoading(true);
    setBotQuestion("");
    setBotMessages((current) => [
      ...current,
      { id: `user-${createdAt}`, role: "user", text },
      { id: pendingId, role: "bot", text: "Готую відповідь...", pending: true },
    ]);
    try {
      const response = await customerApiFetch<{ answer?: string; error?: string }>("/support/ask", token, {
        method: "POST",
        body: JSON.stringify({ question: text, history }),
      });
      const answer = response.answer || "Не вдалося знайти відповідь на це питання.";
      setBotMessages((current) => current.map((message) => message.id === pendingId ? { ...message, text: answer, pending: false } : message));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Зараз не вдалося отримати відповідь. Спробуйте ще раз.";
      setBotMessages((current) => current.map((item) => item.id === pendingId ? { ...item, text: message, pending: false, error: true } : item));
    } finally {
      setBotLoading(false);
    }
  }

  async function askBot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendBotQuestion(botQuestion);
  }

  return <>
    {activeSupportPanel !== "bot" && <div className="customer-page-intro"><div><p>Швидкі відповіді, робот підтримки та звернення до команди VanGo.</p></div></div>}
    <div className={`support-grid ${activeSupportPanel === "bot" ? "chat-mode" : ""}`}>
      <div className="support-main">
        <div className="support-action-row">
          <button type="button" className={`customer-card support-action-card ${activeSupportPanel === "bot" ? "active" : ""}`} onClick={() => setActiveSupportPanel("bot")}><span><VIcon name="headset" size={22}/></span><div><strong>Запитати робота</strong><small>Швидка відповідь про роботу VanGo</small></div><VIcon name="chevron" size={18}/></button>
          <button type="button" className={`customer-card support-action-card ${activeSupportPanel === "request" ? "active" : ""}`} onClick={() => setActiveSupportPanel("request")}><span><VIcon name="settings" size={22}/></span><div><strong>Передати у техпідтримку</strong><small>Зафіксувати питання для розробників</small></div><VIcon name="chevron" size={18}/></button>
        </div>

        {activeSupportPanel === "bot" && <section className="support-bot-card support-chat-screen" id="support-bot">
          <div className="support-chat-top"><button type="button" onClick={() => setActiveSupportPanel(null)}><VIcon name="arrow" size={18}/>Назад</button><strong>Робот підтримки</strong></div>
          <div className="support-chat-window">
            <div className="support-chat-date">Сьогодні</div>
            <div className="support-chat-messages">
              {botMessages.map((message) => <div className={`support-chat-message ${message.role} ${message.pending ? "pending" : ""} ${message.error ? "error" : ""}`} key={message.id}>
                {message.role === "bot" && <span className="support-chat-avatar"><VIcon name="headset" size={16}/></span>}
                <p>{message.text}</p>
              </div>)}
              <div ref={botMessagesEndRef}/>
            </div>
            <div className="support-chat-chips">
              {SUPPORT_QUICK_QUESTIONS.slice(0, 4).map((item) => <button type="button" key={item.id} onClick={() => sendBotQuestion(item.question)} disabled={botLoading}>{item.question}</button>)}
            </div>
          </div>
          <form className="support-chat-input" onSubmit={askBot}>
            <textarea value={botQuestion} onChange={(event) => setBotQuestion(event.target.value)} placeholder="Напишіть питання..." maxLength={800} disabled={botLoading} onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendBotQuestion(botQuestion);
              }
            }}/>
            <button className="customer-primary" type="submit" disabled={!botQuestion.trim() || botLoading} aria-label="Надіслати питання"><VIcon name="send" size={18}/>{botLoading ? "Пишу..." : "Надіслати"}</button>
          </form>
        </section>}

        {activeSupportPanel === "request" && <section className="customer-card support-form" id="support-request">
          <div className="support-section-head"><span><VIcon name="settings" size={24}/></span><div><h3>Питання розробникам</h3><p>Опишіть, що незрозуміло або що не працює. Можна додати до 5 фото.</p></div></div>
          <form onSubmit={submitQuestion}>
            <label>Ваше питання<textarea value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Наприклад: не приходить SMS, не бачу сповіщення..." maxLength={1200} disabled={submitting}/></label>
            <div className="support-counter">{question.length}/1200</div>
            <div className="support-photo-field">
              <div><strong>Фото</strong><small>Додайте скрін або фото проблеми, якщо це допоможе розробникам.</small></div>
              <label className="support-photo-button"><input type="file" accept="image/*" multiple onChange={updatePhotos} disabled={submitting || photos.length >= 5}/><VIcon name="upload" size={18}/>Додати фото</label>
            </div>
            {photos.length > 0 && <div className="support-photo-list">{photos.map((photo, index) => <div className="support-photo-item" key={`${photo.name}-${index}`}><span>{photo.name}</span><button type="button" onClick={() => removePhoto(index)} disabled={submitting}>Прибрати</button></div>)}</div>}
            {successMessage && <div className="support-success"><VIcon name="check" size={18}/><span>{successMessage}</span></div>}
            {errorMessage && <p className="customer-form-error">{errorMessage}</p>}
            <button className="customer-primary" type="submit" disabled={!question.trim() || submitting}><VIcon name="send" size={18}/>{submitting ? "Передаємо..." : "Передати розробникам"}</button>
          </form>
        </section>}

        {activeSupportPanel !== "bot" && <section className="support-history">
          <div className="support-history-head"><h3>Мої звернення</h3>{loading && <span>Завантаження...</span>}</div>
          {!loading && items.length === 0 ? <div className="customer-card customer-empty compact"><span className="empty-illustration"><VIcon name="headset" size={32}/></span><h3>Звернень ще немає</h3><p>Після відправки питання воно зʼявиться тут разом зі статусом.</p></div> : <div className="support-history-list">{items.map((item) => <article className="customer-card support-history-card" key={item.id}>
            <div className="support-history-top"><small>{customerDateTime(item.createdAt)}</small><span className={item.status === "ANSWERED" || item.status === "CLOSED" ? "answered" : ""}>{supportStatusLabel(item.status)}</span></div>
            <p>{item.question}</p>
            {Array.isArray(item.photos) && item.photos.length > 0 && <div className="support-history-photos">{item.photos.map((photo, index) => <a href={supportPhotoUrl(photo)} target="_blank" rel="noreferrer" key={`${item.id}-${photo}-${index}`}><img src={supportPhotoUrl(photo)} alt="Фото звернення"/></a>)}</div>}
            {item.answer && <div className="support-answer-box"><strong>Відповідь</strong><p>{item.answer}</p></div>}
          </article>)}</div>}
        </section>}
      </div>

      {activeSupportPanel !== "bot" && <aside className="customer-card support-aside">
        <div className="support-hero"><span><VIcon name="headset" size={28}/></span><h3>Швидкі питання</h3><p>Готові відповіді з мобільного застосунку.</p></div>
        <div className="faq support-quick-list">
          {SUPPORT_QUICK_QUESTIONS.map((item) => {
            const expanded = expandedQuestionId === item.id;
            return <button type="button" className={`support-question-card ${expanded ? "open" : ""}`} key={item.id} onClick={() => setExpandedQuestionId(expanded ? null : item.id)}>
              <span><strong>{item.question}</strong><VIcon name={expanded ? "arrow" : "chevron"} size={18}/></span>
              {expanded && <p>{item.answer}</p>}
            </button>;
          })}
        </div>
      </aside>}
    </div>
  </>;
}

export default function CustomerPortal({ view, orderId = 130 }: { view: CustomerView; orderId?: number }) {
  if (view === "orders" || view === "reports" || view === "settings" || view === "profile" || view === "create" || view === "createLocal" || view === "createLong" || view === "notifications" || view === "support" || view === "orderDetail") {
    return <LiveCustomerPortal view={view} orderId={orderId}/>;
  }

  const [tab, setTab] = useState("Створено"); const [toast, setToast] = useState("");
  const notify = (message:string) => { setToast(message); window.setTimeout(() => setToast(""),2600); };
  useEffect(()=>{ if(view==="loading"){const timer=window.setTimeout(()=>{window.location.href=portalPath("/customer/orders")},1800);return()=>window.clearTimeout(timer)}},[view]);
  if(view==="loading") return <main className="customer-loader"><img src={portalPath("/customer-loading-truck.png")} alt="VanGo вантажівка з коробками"/><div className="loading-line"><span/></div></main>;
  const titles:Record<CustomerView,string>={loading:"Завантаження",orders:"Мої замовлення",reports:"Звіти",settings:"Налаштування",profile:"Мій профіль",create:"Створити",createLocal:"Місцеве перевезення",createLong:"Далеке перевезення",notifications:"Сповіщення",support:"Технічна підтримка",orderCreated:"Замовлення № 130",orderActive:"Замовлення № 130",orderReport:`Замовлення № ${orderId}`};
  const submitProfile=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();notify("Профіль успішно збережено")};
  return <main className="customer-shell"><aside className="customer-sidebar"><a className="customer-brand" href={portalPath("/customer/orders")}><span className="customer-brand-logo"><img src={portalPath("/logo.png")} alt="" /></span><strong>VanGo</strong></a><CustomerNav view={view}/><div className="customer-sidebar-foot"><a className="customer-sidebar-profile" href={portalPath("/customer/settings")} aria-label="Відкрити налаштування профілю"><span className="mini-avatar">РС</span><p><strong>Сергій Рябенко</strong><small>Замовник</small></p></a></div></aside><section className="customer-workspace"><Header title={titles[view]}/><div className={`customer-content ${view==="profile"?"profile-content":""}`}>
    {view==="create"&&<><div className="create-choice-intro"><span>Нове замовлення</span><h2>Яке перевезення потрібне?</h2></div><div className="transport-types"><a href={portalPath("/customer/create/local")} className="customer-card"><span className="type-icon local"><VIcon name="clock" size={28}/></span><div><h3>Місцеве перевезення</h3><ul><li>Водії запропонують ціну та умови</li><li>Місто та передмістя</li><li>Погодинна оплата</li></ul></div><VIcon name="chevron"/></a><a href={portalPath("/customer/create/long-distance")} className="customer-card"><span className="type-icon long"><VIcon name="trail-sign" size={28}/></span><div><h3>Далеке перевезення</h3><ul><li>Ви пропонуєте ціну або обираєте «Договірна»</li><li>Для маршрутів поза містом</li></ul></div><VIcon name="chevron"/></a></div></>}
    {view==="createLocal"&&<><div className="customer-page-intro"><div><h2>Створити місцеве перевезення</h2></div></div><CreateForm longDistance={false}/></>}
    {view==="createLong"&&<><div className="customer-page-intro"><div><h2>Створити далеке перевезення</h2></div></div><CreateForm longDistance/></>}
    {view==="orders"&&<><div className="customer-page-intro"><div><h2>Мої замовлення</h2></div><a className="customer-primary" href={portalPath("/customer/create")}><VIcon name="plus" size={19}/>Створити замовлення</a></div><section className="customer-card orders-empty-card"><div className="customer-tabs">{["В роботі","Створено","Історія"].map(i=><button key={i} className={tab===i?"active":""} onClick={()=>setTab(i)}>{i}<span>{i==="Історія"?0:1}</span></button>)}</div>{tab==="Створено"?<a className="created-order-row" href={portalPath("/customer/orders/130")}><div><span className="big-status green">Створено</span><h3>Замовлення № 130</h3><p>Черкаси → Черкаси</p></div><div><span>Водій</span><strong>Ще не призначено</strong></div><div><span>Оновлення</span><strong>1 пропозиція</strong></div><div><span>Сума</span><strong>450 грн</strong></div><VIcon name="chevron"/></a>:tab==="В роботі"?<a className="created-order-row" href={portalPath("/customer/orders/130/active")}><div><span className="big-status blue">Водій в дорозі</span><h3>Замовлення № 130</h3><p>Черкаси → Черкаси</p></div><div><span>Водій</span><strong>Рябенко Сергій</strong></div><div><span>Оновлення</span><strong>Прибуде до 30 хв</strong></div><div><span>Сума</span><strong>450 грн</strong></div><VIcon name="chevron"/></a>:<div className="customer-empty compact"><span className="empty-illustration"><VIcon name="case" size={32}/></span><h3>Історія поки порожня</h3></div>}</section></>}
    {view==="reports"&&<Reports/>}
    {view==="orderCreated"&&<OrderDetail active={false}/>} {view==="orderActive"&&<OrderDetail active/>} {view==="orderReport"&&<ReportOrderDetail orderId={orderId}/>} {view==="notifications"&&<Notifications role="customer"/>} {view==="support"&&<Support notify={notify}/>}
    {view==="settings"&&<><div className="customer-page-intro"><div><h2>Налаштування</h2></div></div><div className="settings-grid"><section className="customer-card profile-summary"><div className="large-avatar">РС</div><div className="profile-name"><h3>Сергій Рябенко</h3><p><span>★</span> 5.0 <b>✓ 4</b></p><small>+380504233382</small></div><a className="profile-edit-link" href={portalPath("/customer/profile")}><VIcon name="edit"/><span><strong>Редагувати профіль</strong><small>Особисті дані та контакти</small></span><VIcon name="chevron"/></a></section><div className="settings-side"><section className="customer-card role-card"><div className="role-icon"><VIcon name="user"/></div><div><strong>Замовник</strong><p>Створюйте та керуйте своїми замовленнями.</p></div></section><section className="customer-card account-mode"><h3>Режим облікового запису</h3><div className="mode-switch"><button className="active"><VIcon name="user"/>Замовник</button><a href={portalPath("/driver/settings")}><VIcon name="car"/>Водій</a></div><p>Після перемикання зміняться доступні сторінки та можливості.</p></section><button className="logout-button" onClick={()=>notify("Вихід із демонстраційного кабінету")}><VIcon name="logout"/>Вийти</button><p className="version">Версія 1.0.18</p></div></div></>}
    {view==="profile"&&<><a href={portalPath("/customer/settings")} className="back-link"><VIcon name="arrow"/>До налаштувань</a><div className="customer-page-intro"><div><h2>Мій профіль</h2></div></div><form className="customer-card profile-form" onSubmit={submitProfile}><section><div><h3>Особисті дані</h3><p>Ім’я відображається водіям у ваших замовленнях</p></div><div className="profile-form-grid"><label>Прізвище<input defaultValue="Рябенко"/></label><label>Ім’я<input defaultValue="Сергій"/></label><label>По батькові<input placeholder="Не вказано"/></label></div></section><section><div><h3>Контакти</h3><p>Номер використовується для зв’язку</p></div><div className="profile-form-grid one"><label>Номер телефону<input defaultValue="+380504233382"/></label></div></section><section><div><h3>Фото профілю</h3><p>Додайте селфі, щоб вас було простіше впізнати</p></div><div className="photo-actions"><button type="button"><VIcon name="upload"/>Завантажити фото</button><button type="button">Зробити фото</button></div></section><div className="profile-form-actions"><a href={portalPath("/customer/settings")}>Скасувати</a><button className="customer-primary">Зберегти зміни</button></div></form></>}
  </div><div className="customer-mobile-nav"><CustomerNav view={view}/></div></section>{toast&&<div className="customer-toast"><span>✓</span>{toast}</div>}</main>;
}

function proposalCount(count: number) {
  const n = Math.abs(count);
  const form = n % 100 >= 11 && n % 100 <= 14 ? "пропозицій" : n % 10 === 1 ? "пропозиція" : n % 10 >= 2 && n % 10 <= 4 ? "пропозиції" : "пропозицій";
  return `${count} ${form}`;
}
