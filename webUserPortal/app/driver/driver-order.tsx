"use client";

import { FormEvent, useEffect, useState, type CSSProperties } from "react";
import { FactVisual } from "../customer/fact-visual";
import { portalPath } from "../portal-path";
import { formatRating, realRating } from "../rating";
import { VIcon } from "../customer/v-icon";
import { DriverLayout } from "./driver-portal";

type OrderStage = "available" | "active" | "completed";

type DriverProfile = {
  id: number;
  name?: string;
  email?: string;
  phone?: string;
  role?: "CUSTOMER" | "DRIVER" | "BOTH" | "ADMIN";
  firstName?: string;
  lastName?: string;
  patronymic?: string;
};

type DriverOrderData = {
  id: number;
  orderNumber?: number | string;
  customerId?: number;
  status?: string;
  myResponseStatus?: string | null;
  createdAt?: string;
  pickupLocation?: string;
  dropoffLocation?: string;
  pickupCity?: string;
  dropoffCity?: string;
  pickupAddress?: string;
  dropoffAddress?: string;
  pickupLat?: number | string;
  pickupLon?: number | string;
  dropoffLat?: number | string;
  dropoffLon?: number | string;
  distance?: number | string;
  length?: number | string;
  width?: number | string;
  height?: number | string;
  cargoVolume?: number | string;
  cargoWeight?: number | string;
  cargoType?: string;
  freeDateUntil?: string;
  loadFrom?: string;
  loadTo?: string;
  timingOption?: string;
  loadHelp?: boolean;
  unloadHelp?: boolean;
  payment?: string;
  price?: number | string | null;
  finalPrice?: number | string | null;
  agreedPrice?: boolean;
  requestedOrderType?: string;
  isIntraCity?: boolean;
  photos?: string[] | string;
  history?: Array<{ status?: string; at?: string }>;
  myRating?: RatingResult | null;
  receivedRating?: RatingResult | null;
  customer?: {
    id?: number;
    name?: string;
    email?: string;
    phone?: string;
    ratingCount?: number;
    firstName?: string;
    lastName?: string;
    patronymic?: string;
    rating?: number;
    completedOrders?: number;
    customerCompletedOrders?: number;
  };
};

type DriverOrderResponse = {
  id: number;
  status?: string;
  hourlyRate?: number | string | null;
  minHours?: number | string | null;
  offerTotal?: number | string | null;
  finalPriceOffer?: number | string | null;
  customerCounterPrice?: number | string | null;
  arrivalEta?: string | null;
  customerPhone?: string | null;
  customerName?: string | null;
  expiresAt?: string | null;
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

const TOKEN_KEY = "vango.webUserPortal.token";
const KIND_KEY = "vango.webUserPortal.kind";
const PORTAL_AUTO_REFRESH_MS = 10000;
const COMPLETION_FIREWORKS = [
  { x: -168, y: -156, color: "#F59E0B", size: 16 },
  { x: -124, y: -218, color: "#22C55E", size: 13 },
  { x: -58, y: -188, color: "#38BDF8", size: 15 },
  { x: 18, y: -226, color: "#F97316", size: 13 },
  { x: 92, y: -190, color: "#84CC16", size: 16 },
  { x: 162, y: -134, color: "#F43F5E", size: 14 },
  { x: 188, y: -54, color: "#FBBF24", size: 15 },
  { x: 150, y: 34, color: "#2DD4BF", size: 13 },
  { x: 78, y: 100, color: "#A855F7", size: 14 },
  { x: -12, y: 118, color: "#10B981", size: 13 },
  { x: -96, y: 82, color: "#FB7185", size: 15 },
  { x: -188, y: 18, color: "#60A5FA", size: 13 },
  { x: -214, y: -76, color: "#FDE047", size: 12 },
  { x: -136, y: -34, color: "#EC4899", size: 11 },
  { x: -44, y: -78, color: "#34D399", size: 12 },
  { x: 50, y: -92, color: "#FACC15", size: 11 },
  { x: 132, y: -28, color: "#818CF8", size: 12 },
  { x: 54, y: 42, color: "#FB923C", size: 11 },
];

async function apiFetch<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const message = (await response.text()).trim();
    throw new Error(message || `HTTP ${response.status}`);
  }
  return response.json();
}

function getToken() {
  if (typeof window === "undefined") return "";
  if (window.localStorage.getItem(KIND_KEY) === "portal-admin") return "";
  return window.localStorage.getItem(TOKEN_KEY) || "";
}

function numberValue(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function money(value: unknown, agreedPrice?: boolean) {
  const number = numberValue(value);
  if (agreedPrice) return number != null && number > 0 ? `${number.toLocaleString("uk-UA")} грн · Договірна` : "Договірна";
  if (number == null || number <= 0) return "Пропонується водієм";
  return `${number.toLocaleString("uk-UA")} грн`;
}

function getOrderCompletionEarnings(order?: DriverOrderData | null) {
  const finalPrice = numberValue(order?.finalPrice);
  const price = numberValue(order?.price);
  const value = finalPrice && finalPrice > 0 ? finalPrice : price && price > 0 ? price : null;
  return value === null ? null : Math.round(value);
}

function formatCompletionEarnings(value?: number | null) {
  if (value == null || !Number.isFinite(Number(value))) return "- грн";
  return `${Math.round(Number(value)).toLocaleString("uk-UA")} грн`;
}

function dateTime(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function fullLocationText(order: DriverOrderData, side: "pickup" | "dropoff") {
  const city = side === "pickup" ? order.pickupCity : order.dropoffCity;
  const address = side === "pickup" ? order.pickupAddress : order.dropoffAddress;
  const location = side === "pickup" ? order.pickupLocation : order.dropoffLocation;
  return location || [city, address].filter(Boolean).join(", ") || "Не вказано";
}

function compactLocationText(order: DriverOrderData, side: "pickup" | "dropoff") {
  const city = side === "pickup" ? order.pickupCity : order.dropoffCity;
  const address = side === "pickup" ? order.pickupAddress : order.dropoffAddress;
  const location = side === "pickup" ? order.pickupLocation : order.dropoffLocation;
  const raw = (address || location || "").trim();
  const explicitCity = city?.trim();
  if (!raw) return explicitCity || "Не вказано";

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

function locationText(order: DriverOrderData, side: "pickup" | "dropoff") {
  return compactLocationText(order, side);
}

function mapPointUrl(order: DriverOrderData, side: "pickup" | "dropoff") {
  const lat = numberValue(side === "pickup" ? order.pickupLat : order.dropoffLat);
  const lon = numberValue(side === "pickup" ? order.pickupLon : order.dropoffLon);
  const query = lat != null && lon != null ? `${lat},${lon}` : fullLocationText(order, side);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function cityText(order: DriverOrderData, side: "pickup" | "dropoff") {
  const city = side === "pickup" ? order.pickupCity : order.dropoffCity;
  const location = side === "pickup" ? order.pickupLocation : order.dropoffLocation;
  return city || location || "Не вказано";
}

function isLocal(order: DriverOrderData) {
  return Boolean(order.isIntraCity || order.requestedOrderType === "LOCAL");
}

function typeText(order: DriverOrderData) {
  return isLocal(order) ? "Місцеве перевезення" : "Далеке перевезення";
}

// Вікно завантаження «від–до»: той самий день — «27.11.2026, 09:00–18:00», інакше обидві дати.
function windowRange(from: string, to: string | undefined, format: (value: string) => string) {
  const start = new Date(from);
  const end = to ? new Date(to) : null;
  if (!end || Number.isNaN(end.getTime()) || Number.isNaN(start.getTime()) || end.getTime() <= start.getTime()) return format(from);
  if (start.toDateString() === end.toDateString()) {
    return `${format(from)}–${end.toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}`;
  }
  return `${format(from)} – ${format(to as string)}`;
}

function scheduleText(order: DriverOrderData) {
  const timingOption = String(order.timingOption || "").trim().toUpperCase();
  if (timingOption === "ASAP") return "Якнайшвидше";
  if (timingOption === "WITHIN_1_HOUR" || timingOption === "WITHIN_HOUR") return "До 1 години";
  if (order.freeDateUntil) return `Вільна дата до ${dateTime(order.freeDateUntil)}`;
  if (order.loadFrom) return windowRange(order.loadFrom, order.loadTo, dateTime);
  return "Час подачі не вказано";
}

function distanceText(order: DriverOrderData) {
  const distance = numberValue(order.distance);
  if (distance == null || distance <= 0) return "-";
  const rounded = distance < 10 ? Math.round(distance * 10) / 10 : Math.round(distance);
  return `≈ ${rounded.toLocaleString("uk-UA")} км`;
}

function dimensionsText(order: DriverOrderData) {
  const length = numberValue(order.length);
  const width = numberValue(order.width);
  const height = numberValue(order.height);
  const volume = numberValue(order.cargoVolume);
  const size = [length, width, height].every((value) => value != null)
    ? `${length} × ${width} × ${height} м`
    : "";
  return [size, volume != null && volume > 0 ? `${volume.toLocaleString("uk-UA")} м³` : ""].filter(Boolean).join(" · ") || "-";
}

function statusText(order: DriverOrderData, stage: OrderStage) {
  const responseLabels: Record<string, string> = {
    RESPONDED: "Пропозицію надіслано",
    CALL_MADE: "Дзвінок зроблено",
    PENDING_CONFIRM: "Очікує підтвердження",
    DISCUSSING: "Обговорення",
    COUNTER_OFFERED: "Зустрічна пропозиція",
    CONFIRMED: "Підтверджено",
  };
  const statusLabels: Record<string, string> = {
    CREATED: "Створено",
    PRICE_UPDATED: "Ціну змінено",
    // Ті самі назви, що й у чипах застосунку для водія (mobile-app/src/orderStatus.js).
    ACCEPTED: "Водій в дорозі",
    IN_PROGRESS: "Вантаж у водія",
    DELIVERED: "Чекаємо підтвердження",
    COMPLETED: "Виконано",
    CANCELLED: "Скасовано",
    REJECTED: "Відхилено",
  };
  if (["ACCEPTED", "IN_PROGRESS", "DELIVERED", "COMPLETED"].includes(order.status || "")) return statusLabels[order.status || ""];
  return (order.myResponseStatus && responseLabels[order.myResponseStatus]) || statusLabels[order.status || ""] || (stage === "completed" ? "Виконано" : stage === "active" ? "В роботі" : "Створено");
}

// Тон статус-чипа, як у застосунку: action — потрібна ваша дія, progress — у процесі.
function statusTone(order: DriverOrderData): "neutral" | "action" | "progress" | "done" | "danger" {
  if (["ACCEPTED", "IN_PROGRESS", "DELIVERED"].includes(order.status || "")) return "progress";
  if (order.status === "COMPLETED") return "done";
  if (["CANCELLED", "REJECTED"].includes(order.status || "")) return "danger";
  if (order.myResponseStatus === "COUNTER_OFFERED") return "action";
  return "neutral";
}

const DRIVER_STAGES = [
  { label: "Вас обрано", statuses: ["ACCEPTED"] },
  { label: "Вантаж у вас", statuses: ["IN_PROGRESS"] },
  { label: "Доставлено", statuses: ["DELIVERED"] },
  { label: "Виконано", statuses: ["COMPLETED"] },
];

// Індекс поточного етапу виконання; 4 — усі пройдено; -1 — смугу не показуємо.
function driverStageIndex(status?: string) {
  if (status === "ACCEPTED") return 0;
  if (status === "IN_PROGRESS") return 1;
  if (status === "DELIVERED") return 2;
  if (status === "COMPLETED") return 4;
  return -1;
}

function stageTime(order: DriverOrderData, statuses: string[]) {
  const entries = order.history || [];
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i]?.status && statuses.includes(entries[i].status as string) && entries[i].at) return entries[i].at;
  }
  return undefined;
}

function routeTitle(order: DriverOrderData) {
  return `${cityText(order, "pickup") || "Звідки"} → ${cityText(order, "dropoff") || "Куди"}`;
}

function responseStatusText(status?: string) {
  const labels: Record<string, string> = {
    RESPONDED: "Пропозицію надіслано",
    CALL_MADE: "Дзвінок зроблено",
    PENDING_CONFIRM: "Замовник може підтвердити",
    DISCUSSING: "Очікуємо рішення замовника",
    COUNTER_OFFERED: "Замовник запропонував іншу ціну",
    CONFIRMED: "Підтверджено",
  };
  return status ? labels[status] || status : "Пропозицію надіслано";
}

function localProposalTotal(hourlyRate: string, minHours: string) {
  const rate = Number(hourlyRate);
  const hours = Number(minHours);
  const total = rate * hours;
  return hourlyRate.trim() && minHours.trim() && Number.isFinite(total) && rate > 0 && hours > 0
    ? money(total)
    : "—";
}

function responseMoney(response: DriverOrderResponse | null, order?: DriverOrderData | null) {
  if (!response) return "-";
  if (response.status === "COUNTER_OFFERED" && response.customerCounterPrice) return money(response.customerCounterPrice);
  return money(response.finalPriceOffer ?? response.offerTotal ?? order?.finalPrice ?? order?.price);
}

function inferStage(order: DriverOrderData): OrderStage {
  if (["COMPLETED", "CANCELLED", "REJECTED"].includes(order.status || "")) return "completed";
  if (["ACCEPTED", "IN_PROGRESS", "DELIVERED"].includes(order.status || "")) return "active";
  return "available";
}

function nextDriverStatusAction(order: DriverOrderData) {
  if (order.status === "ACCEPTED") {
    return {
      status: "IN_PROGRESS",
      label: "Отримав вантаж",
      confirmText: "Підтвердити отримання вантажу?",
      successText: "Статус оновлено: водій отримав вантаж",
    };
  }
  if (order.status === "IN_PROGRESS") {
    return {
      status: "DELIVERED",
      label: "Віддав вантаж",
      confirmText: "Підтвердити передачу вантажу?",
      successText: "Статус оновлено: вантаж передано",
    };
  }
  return null;
}

function cleanText(value?: string | null) {
  return typeof value === "string" ? value.trim() : "";
}

function customerName(order: DriverOrderData) {
  const customer = order.customer;
  const fullName = [customer?.lastName, customer?.firstName, customer?.patronymic].map(cleanText).filter(Boolean).join(" ");
  if (fullName) return fullName;
  const storedName = cleanText(customer?.name);
  // Legacy records may hold a phone or technical email in `name`; never show contacts as a name.
  const looksLikeContact = /^\+?[\d\s()-]{7,}$/.test(storedName) || storedName.includes("@");
  if (storedName && !looksLikeContact && storedName.toLowerCase() !== "замовник") return storedName;
  // Never fall back to phone/email: contacts are shown only via myResponse.customerPhone.
  return "Замовник";
}

function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] || "З"}${parts[1]?.[0] || ""}`.toUpperCase();
}

function orderPhotos(order: DriverOrderData) {
  if (Array.isArray(order.photos)) return order.photos.filter(Boolean);
  if (!order.photos) return [];
  try {
    const parsed = JSON.parse(order.photos);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [order.photos];
  }
}

function DriverNegotiationPanel({
  order,
  response,
  loading,
  error,
  onAccept,
  onReject,
  onCounter,
}: {
  order: DriverOrderData;
  response: DriverOrderResponse;
  loading: string;
  error: string;
  onAccept: () => void;
  onReject: () => void;
  onCounter: (value: number) => void;
}) {
  const [counterOpen, setCounterOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const initial = numberValue(response.customerCounterPrice ?? response.finalPriceOffer ?? order.finalPrice ?? order.price);
  const [value, setValue] = useState(initial && initial > 0 ? String(Math.round(initial)) : "");
  const isLongOrder = !isLocal(order);
  const hasCustomerCounter = response.status === "COUNTER_OFFERED";
  const canSendCounter = isLongOrder && ["RESPONDED", "CALL_MADE", "PENDING_CONFIRM", "DISCUSSING", "COUNTER_OFFERED"].includes(response.status || "");
  // Як у застосунку: ваша ціна закреслена, поруч ціна замовника і різниця.
  const myPrice = numberValue(response.finalPriceOffer);
  const customerPrice = numberValue(response.customerCounterPrice);
  const diff = myPrice && customerPrice ? Math.round(myPrice - customerPrice) : 0;
  const compareBase = hasCustomerCounter ? customerPrice : myPrice;
  const draft = Number(value);
  const draftDiff = compareBase && Number.isFinite(draft) && draft > 0 ? Math.round(draft - compareBase) : 0;
  const orderNo = order.orderNumber || order.id;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = Number(value);
    onCounter(price);
  }

  return <section className="customer-card driver-negotiation-card">
    {hasCustomerCounter ? <>
      <span className="order-stage-chip tone-action negotiation-chip">Очікує вашого рішення</span>
      <div className="negotiation-compare">
        <strong className="negotiation-compare-title">Замовник пропонує іншу ціну</strong>
        <div className="negotiation-compare-row">
          {myPrice ? <p><span>Ваша ціна</span><s>{money(myPrice)}</s></p> : null}
          <p className="theirs"><span>Ціна замовника</span><strong>{customerPrice ? money(customerPrice) : responseMoney(response, order)}</strong></p>
        </div>
        {diff !== 0 && <small>{diff > 0 ? `На ${money(diff)} менше, ніж ви просили` : `На ${money(-diff)} більше, ніж ви просили`}</small>}
      </div>
      <p className="negotiation-hint">Якщо погодитесь, замовлення одразу закріпиться за вами за цією ціною.</p>
    </> : <>
      <div className="proposal-form-head"><span><VIcon name="money"/></span><div><h3>{responseStatusText(response.status)}</h3><p>Стежте за статусом вашої пропозиції</p></div></div>
      <div className="negotiation-price"><span>Ваша пропозиція</span><strong>{responseMoney(response, order)}</strong></div>
    </>}
    {counterOpen && canSendCounter && <form className="offer-counter-inline driver-counter-inline" onSubmit={submit}>
      <div className="offer-counter-compare">
        {compareBase ? <p><span>{hasCustomerCounter ? "Ціна замовника" : "Було"}</span><strong>{money(compareBase)}</strong></p> : null}
        <label><span>Ваша ціна</span>
          <span className="offer-counter-input">
            <input type="number" min="1" step="1" inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} autoFocus aria-label="Ваша ціна, грн"/>
            <em>грн</em>
          </span>
        </label>
        {draftDiff !== 0 && <small className={draftDiff < 0 ? "less" : "more"}>{draftDiff < 0 ? `на ${money(-draftDiff)} менше` : `на ${money(draftDiff)} більше`}</small>}
      </div>
      <p className="offer-counter-hint">Замовник отримає вашу ціну й вирішить, погодитися чи ні.</p>
      <div className="offer-counter-actions">
        <button type="button" className="offer-link" onClick={() => setCounterOpen(false)}>Скасувати</button>
        <button className="customer-primary offer-choose" disabled={loading === "counter"}>{loading === "counter" ? "Надсилаємо..." : "Надіслати ціну"}</button>
      </div>
    </form>}
    {error && <p className="customer-form-error">{error}</p>}
    {hasCustomerCounter ? <div className="negotiation-actions stacked">
      <button className="customer-primary" type="button" onClick={onAccept} disabled={Boolean(loading)}>{loading === "accept" ? "Підтверджуємо..." : customerPrice ? `Погодитись на ${money(customerPrice)}` : "Погодитись"}</button>
      {canSendCounter && !counterOpen && <button className="outline-action" type="button" onClick={() => setCounterOpen(true)} disabled={Boolean(loading)}>Запропонувати свою ціну</button>}
      <button className="offer-link danger negotiation-reject" type="button" onClick={() => setRejectOpen(true)} disabled={Boolean(loading)}>{loading === "reject" ? "Відхиляємо..." : "Відхилити замовлення"}</button>
    </div> : canSendCounter && !counterOpen ? <button className="outline-action" type="button" onClick={() => setCounterOpen(true)} disabled={Boolean(loading)}>Змінити свою ціну</button> : null}
    {rejectOpen && <DriverSystemConfirm title={`Відхилити замовлення № ${orderNo}?`} message="Ви відмовитеся від цього замовлення, і замовник шукатиме іншого водія." confirmLabel="Відхилити" cancelLabel="Залишити" danger loading={loading === "reject"} onConfirm={() => { setRejectOpen(false); onReject(); }} onCancel={() => setRejectOpen(false)}/>}
  </section>;
}

function DriverSystemConfirm({
  title,
  message,
  confirmLabel = "Підтвердити",
  cancelLabel = "Скасувати",
  loading,
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return <div className="system-modal-backdrop" role="presentation" onClick={onCancel}>
    <section className={`system-modal-card${danger ? " danger" : ""}`} role="dialog" aria-modal="true" aria-labelledby="driver-status-confirm-title" onClick={(event) => event.stopPropagation()}>
      <span className="system-modal-icon"><VIcon name={danger ? "alert" : "check"} size={24}/></span>
      <div>
        <h3 id="driver-status-confirm-title">{title}</h3>
        <p>{message}</p>
      </div>
      <div className="system-modal-actions">
        <button type="button" className="system-modal-secondary" onClick={onCancel} disabled={loading}>{cancelLabel}</button>
        <button type="button" className={danger ? "customer-primary system-modal-danger" : "customer-primary"} onClick={onConfirm} disabled={loading}>{loading ? "Оновлюємо..." : confirmLabel}</button>
      </div>
    </section>
  </div>;
}

function DriverCompletionCelebration({ visible, earnings, onClose }: { visible: boolean; earnings?: number | null; onClose: () => void }) {
  useEffect(() => {
    if (!visible) return undefined;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, visible]);

  if (!visible) return null;

  return <div className="driver-completion-backdrop" role="presentation" onClick={onClose}>
    <div className="driver-completion-burst" aria-hidden="true">
      {COMPLETION_FIREWORKS.map((dot, index) => (
        <i
          key={`${dot.color}-${index}`}
          style={{
            "--completion-x": `${dot.x}px`,
            "--completion-y": `${dot.y}px`,
            "--completion-x-end": `${dot.x * 1.14}px`,
            "--completion-y-end": `${dot.y * 1.14}px`,
            "--completion-color": dot.color,
            "--completion-size": `${dot.size}px`,
          } as CSSProperties}
        />
      ))}
    </div>
    <section className="driver-completion-card" role="dialog" aria-modal="true" aria-labelledby="driver-completion-title" onClick={(event) => event.stopPropagation()}>
      <span className="driver-completion-icon"><VIcon name="check" size={52}/></span>
      <h3 id="driver-completion-title">Замовлення виконане</h3>
      <p className="driver-completion-subtitle">Ваш заробіток</p>
      <strong>{formatCompletionEarnings(earnings)}</strong>
      <p>Ви молодець! Так тримати!</p>
      <button type="button" onClick={onClose}>Супер</button>
    </section>
  </div>;
}

function OrderReceivedRatingCard({ rating, label }: { rating?: RatingResult | null; label: string }) {
  const value = Number(rating?.rating);
  if (!Number.isFinite(value) || value <= 0) return null;

  return <section className="customer-card order-received-rating-card">
    <span>{label}</span>
    <strong>{"★".repeat(Math.max(1, Math.min(5, Math.round(value))))} <b>{value.toFixed(1).replace(".", ",")}</b></strong>
    {rating?.comment && <p>{rating.comment}</p>}
  </section>;
}

function DriverRatingCard({ order, customer }: { order: DriverOrderData; customer: string }) {
  const savedRating = Number(order.myRating?.rating) || 0;
  const [rating, setRating] = useState(savedRating);
  const [comment, setComment] = useState(order.myRating?.comment || "");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const targetId = order.customer?.id || order.customerId;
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

    const token = getToken();
    if (!token) {
      window.location.href = portalPath("/");
      return;
    }

    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const saved = await apiFetch<RatingResult>("/ratings", token, {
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
    <div className="rating-card-head"><span>★</span><div><h3>Оцінити замовника</h3><p>{customer} · замовлення № {order.orderNumber || order.id}</p></div></div>
    <form onSubmit={submit}>
      <div className="rating-stars" role="radiogroup" aria-label="Оцінка замовника">
        {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" className={value <= rating ? "active" : ""} aria-checked={rating === value} role="radio" onClick={() => { setRating(value); setError(""); }}>★</button>)}
      </div>
      <label>Коментар<textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="За бажанням" maxLength={1000}/></label>
      {error && <p className="customer-form-error">{error}</p>}
      {message && <p className="rating-success">{message}</p>}
      <button className="customer-primary" type="submit" disabled={submitting || !rating}>{submitting ? "Зберігаємо..." : order.myRating || message ? "Оновити оцінку" : "Надіслати оцінку"}</button>
    </form>
  </section>;
}

export default function DriverOrder({ proposal = false, orderId, stage }: { proposal?: boolean; orderId: number; stage?: OrderStage }) {
  const [toast, setToast] = useState("");
  const [profile, setProfile] = useState<DriverProfile | null>(null);
  const [order, setOrder] = useState<DriverOrderData | null>(null);
  const [myResponse, setMyResponse] = useState<DriverOrderResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [hourlyRate, setHourlyRate] = useState("450");
  const [minHours, setMinHours] = useState("1");
  const [priceDraft, setPriceDraft] = useState<{ orderId: number; value: string } | null>(null);
  const [negotiationLoading, setNegotiationLoading] = useState("");
  const [negotiationError, setNegotiationError] = useState("");
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [statusConfirmAction, setStatusConfirmAction] = useState<ReturnType<typeof nextDriverStatusAction>>(null);
  const [completionCelebration, setCompletionCelebration] = useState<{ visible: boolean; earnings: number | null }>({ visible: false, earnings: null });

  useEffect(() => {
    let active = true;
    async function loadOrder(silent = false) {
      const token = getToken();
      if (!token) {
        window.location.href = portalPath("/");
        return;
      }
      try {
        if (!silent) setLoading(true);
        let nextProfile = await apiFetch<DriverProfile>("/auth/me", token);
        if (nextProfile.role === "CUSTOMER") {
          await apiFetch<{ role: string }>("/auth/role", token, { method: "PUT", body: JSON.stringify({ role: "BOTH" }) });
          nextProfile = await apiFetch<DriverProfile>("/auth/me", token);
        }
        const nextOrder = await apiFetch<DriverOrderData>(`/orders/${orderId}`, token);
        const nextResponse = await apiFetch<DriverOrderResponse>(`/orders/${orderId}/respond/mine`, token).catch(() => null);
        if (active) {
          setProfile(nextProfile);
          setOrder({ ...nextOrder, myResponseStatus: nextResponse?.status || nextOrder.myResponseStatus });
          setMyResponse(nextResponse);
          setError("");
        }
      } catch (err) {
        if (silent) return;
        if (active) setError(err instanceof Error ? err.message : "Не вдалося завантажити замовлення");
      } finally {
        if (active && !silent) setLoading(false);
      }
    }
    loadOrder();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !submitting && !negotiationLoading && !statusLoading) void loadOrder(true);
    }, PORTAL_AUTO_REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [negotiationLoading, orderId, statusLoading, submitting]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  }

  function normalizeArrivalEta(value: FormDataEntryValue | null) {
    const eta = String(value || "");
    const aliases: Record<string, string> = {
      "15m": "UP_TO_15_MIN",
      "30m": "UP_TO_30_MIN",
      "1h": "UP_TO_1_HOUR",
      several_hours: "SEVERAL_HOURS",
    };
    return aliases[eta] || eta;
  }

  async function submitProposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;
    if (!profile || String(order.customerId ?? order.customer?.id) === String(profile.id)) {
      setFormError("Не можна відгукуватися на власне замовлення"); return;
    }
    const token = getToken();
    const data = new FormData(event.currentTarget);
    const body = isLocal(order)
      ? {
          hourlyRate: Number(data.get("hourlyRate")),
          minHours: Number(data.get("minHours")),
          arrivalEta: normalizeArrivalEta(data.get("arrivalEta")),
        }
      : {
          finalPrice: order.agreedPrice ? Number(data.get("finalPrice")) : Number(order.price),
          // «Підтвердити відразу» — окрема кнопка надсилання, а не галочка.
          immediateConfirm: Boolean(data.get("immediateConfirm")) || (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "immediate",
        };
    try {
      setSubmitting(true);
      setFormError("");
      await apiFetch(`/orders/${order.id}/respond`, token, { method: "POST", body: JSON.stringify(body) });
      notify(`Пропозицію на замовлення № ${order.orderNumber || order.id} надіслано`);
      window.setTimeout(() => { window.location.href = portalPath("/driver/orders"); }, 900);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Не вдалося надіслати пропозицію");
    } finally {
      setSubmitting(false);
    }
  }

  async function acceptCounterOffer() {
    if (!order || !myResponse) return;
    const token = getToken();
    if (!token) return;
    setNegotiationLoading("accept");
    setNegotiationError("");
    try {
      const updated = await apiFetch<DriverOrderData>(`/orders/${order.id}/respond/${myResponse.id}/counter-decision`, token, {
        method: "POST",
        body: JSON.stringify({ decision: "accept" }),
      });
      setOrder({ ...updated, myResponseStatus: "CONFIRMED" });
      setMyResponse({ ...myResponse, status: "CONFIRMED", finalPriceOffer: myResponse.customerCounterPrice, customerCounterPrice: null });
      notify("Контрпропозицію прийнято. Замовлення закріплено за вами.");
    } catch (err) {
      setNegotiationError(err instanceof Error ? err.message : "Не вдалося прийняти контрпропозицію");
    } finally {
      setNegotiationLoading("");
    }
  }

  async function rejectCounterOffer() {
    if (!order || !myResponse) return;
    const token = getToken();
    if (!token) return;
    setNegotiationLoading("reject");
    setNegotiationError("");
    try {
      await apiFetch<DriverOrderResponse>(`/orders/${order.id}/respond/${myResponse.id}/counter-decision`, token, {
        method: "POST",
        body: JSON.stringify({ decision: "reject" }),
      });
      setMyResponse(null);
      setOrder({ ...order, myResponseStatus: null });
      notify("Контрпропозицію відхилено");
    } catch (err) {
      setNegotiationError(err instanceof Error ? err.message : "Не вдалося відхилити контрпропозицію");
    } finally {
      setNegotiationLoading("");
    }
  }

  async function submitDriverCounterOffer(value: number) {
    if (!order || !myResponse || !Number.isFinite(value) || value <= 0) {
      setNegotiationError("Вкажіть коректну фінальну ціну");
      return;
    }
    const token = getToken();
    if (!token) return;
    setNegotiationLoading("counter");
    setNegotiationError("");
    try {
      const updated = await apiFetch<DriverOrderResponse>(`/orders/${order.id}/respond/${myResponse.id}/counter`, token, {
        method: "POST",
        body: JSON.stringify({ finalPrice: Math.round(value) }),
      });
      setMyResponse(updated);
      setOrder({ ...order, myResponseStatus: updated.status || order.myResponseStatus });
      notify("Вашу ціну надіслано замовнику");
    } catch (err) {
      setNegotiationError(err instanceof Error ? err.message : "Не вдалося надіслати свою ціну");
    } finally {
      setNegotiationLoading("");
    }
  }

  async function updateDriverStatus() {
    if (!order) return;
    const action = statusConfirmAction || nextDriverStatusAction(order);
    if (!action) return;
    const token = getToken();
    if (!token) return;
    setStatusLoading(true);
    setStatusError("");
    try {
      setStatusConfirmAction(null);
      const updated = await apiFetch<DriverOrderData>(`/orders/${order.id}/status`, token, {
        method: "PATCH",
        body: JSON.stringify({ status: action.status }),
      });
      setOrder({ ...updated, myResponseStatus: myResponse?.status || updated.myResponseStatus });
      if (action.status === "DELIVERED") {
        setCompletionCelebration({ visible: true, earnings: getOrderCompletionEarnings(updated) });
      }
      notify(action.successText);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : "Не вдалося оновити статус");
    } finally {
      setStatusLoading(false);
    }
  }

  const currentStage = order ? stage ?? inferStage(order) : stage ?? "available";
  const backHref = portalPath(currentStage === "available" ? "/driver/map" : "/driver/orders");
  const backText = currentStage === "available" ? "До пошуку замовлень" : "До моїх замовлень";

  if (loading) {
    return <DriverLayout view="map" title="Завантаження" profile={profile}><div className="customer-card customer-live-state">Завантаження замовлення...</div></DriverLayout>;
  }
  if (error || !order) {
    return <DriverLayout view="map" title="Помилка" profile={profile}><a className="back-link" href={portalPath("/driver/map")}><VIcon name="arrow"/>До пошуку замовлень</a><div className="customer-card customer-live-state error">{error || "Замовлення не знайдено"}</div></DriverLayout>;
  }

  const customer = customerName(order);
  const rating = realRating(order.customer?.rating, order.customer?.ratingCount);
  const checks = order.customer?.completedOrders ?? order.customer?.customerCompletedOrders ?? 0;
  const photoList = orderPhotos(order);
  const customerPrice = numberValue(order.price);
  const proposalPrice = order.agreedPrice && priceDraft?.orderId === order.id
    ? priceDraft.value
    : customerPrice && customerPrice > 0 ? String(customerPrice) : "";
  const price = money(proposalPrice);
  const statusAction = nextDriverStatusAction(order);
  const customerPhone = cleanText(myResponse?.customerPhone);

  const orderNo = order.orderNumber || order.id;
  const tone = statusTone(order);
  const stageIndex = driverStageIndex(order.status);
  const priceValue = isLocal(order) ? (numberValue(order.finalPrice) ?? 0) > 0 ? money(order.finalPrice) : "Ціну пропонуєте ви" : money(order.price, order.agreedPrice);
  const headMeta = [`№ ${orderNo}`, order.createdAt ? `створено ${dateTime(order.createdAt)}` : "", isLocal(order) ? "місцеве" : "далеке", priceValue].filter(Boolean).join(" · ");
  const weight = numberValue(order.cargoWeight);
  const routeMeta = [distanceText(order) !== "-" ? distanceText(order) : "", weight && weight > 0 ? `${weight.toLocaleString("uk-UA")} кг` : "", order.payment === "card" ? "карта" : "готівка"].filter(Boolean).join(" · ");
  const helpText = order.loadHelp && order.unloadHelp ? "Завантаження і розвантаження" : order.loadHelp ? "Завантаження" : order.unloadHelp ? "Розвантаження" : "";
  const detailFacts: Array<{ icon: string; label: string; value: string; tone: "blue" | "green" | "violet" | "orange" | "teal" }> = [
    { icon: "car", label: "Подача авто", value: scheduleText(order), tone: "green" as const },
    { icon: "cube", label: "Габарити", value: dimensionsText(order), tone: "violet" as const },
    { icon: "upload", label: "Потрібна допомога", value: helpText, tone: "orange" as const },
    { icon: "money", label: "Ціна", value: priceValue, tone: "teal" as const },
  ].filter((fact) => fact.value && fact.value !== "-");

  return <DriverLayout view={currentStage === "available" ? "map" : "orders"} title={currentStage === "available" ? "Пошук замовлень" : "Мої замовлення"} toast={toast} profile={profile}>
    <nav className="order-crumbs" aria-label="Навігація"><a href={backHref}>{currentStage === "available" ? "Пошук замовлень" : "Мої замовлення"}</a><span aria-hidden="true">/</span><span>№ {orderNo}</span></nav>
    <div className="order-detail-head">
      <div className="order-head-main">
        <div className="order-head-title"><h2>{routeTitle(order)}</h2><span className={`order-stage-chip tone-${tone}`}>{statusText(order, currentStage)}</span></div>
        <p className="order-head-meta">{headMeta}</p>
      </div>
    </div>
    {stageIndex >= 0 && <section className="customer-card order-stage-card" aria-label="Етапи виконання">
      <ol className="order-stages">
        {DRIVER_STAGES.map((item, index) => {
          const state = index < stageIndex ? "done" : index === stageIndex ? "current" : "todo";
          const at = index <= stageIndex ? stageTime(order, item.statuses) : undefined;
          return <li key={item.label} className={state} aria-current={state === "current" ? "step" : undefined}>
            <i aria-hidden="true">{state === "done" ? <VIcon name="check" size={14}/> : index + 1}</i>
            <span><strong>{item.label}</strong>{at ? <small>{dateTime(at)}</small> : null}</span>
          </li>;
        })}
      </ol>
    </section>}
    <div className="driver-order-grid"><div>
      <div className="order-summary-row">
        <section className="customer-card order-driver-card">
          <small className="order-card-label">Замовник</small>
          <div className="order-driver-row">
            <span className="mini-avatar green">{initials(customer)}</span>
            <div>
              <strong>{customer}</strong>
              <p>{rating != null ? `★ ${formatRating(rating)} · ${checks} виконаних` : "Новий замовник · ще немає оцінок"}</p>
              {customerPhone ? <a className="customer-phone-link" href={`tel:${customerPhone}`}><VIcon name="phone" size={16}/>{customerPhone}</a> : null}
            </div>
          </div>
        </section>
        <section className="customer-card order-route-card">
          <small className="order-card-label">Маршрут</small>
          <ul className="order-route-points">
            <li className="from"><span>{locationText(order, "pickup")}</span><a href={mapPointUrl(order, "pickup")} target="_blank" rel="noreferrer">Мапа</a></li>
            <li className="to"><span>{locationText(order, "dropoff")}</span><a href={mapPointUrl(order, "dropoff")} target="_blank" rel="noreferrer">Мапа</a></li>
          </ul>
          {routeMeta && <p>{routeMeta}</p>}
        </section>
      </div>
      <section className="customer-card order-facts-card"><h3>Деталі</h3><div className="facts-visual-grid">{detailFacts.map((fact, index) => <FactVisual key={fact.label} icon={fact.icon} label={fact.label} value={fact.value} tone={fact.tone} wide={detailFacts.length % 2 === 1 && index === detailFacts.length - 1}/>)}{order.cargoType && <FactVisual icon="edit" label="Що веземо" value={order.cargoType} tone="slate" wide/>}</div>{photoList.length > 0 && <div className="order-photo-grid">{photoList.map((photo) => <a href={photo} target="_blank" rel="noreferrer" key={photo}><img src={photo} alt="Фото вантажу"/></a>)}</div>}</section>
    </div><aside>
      {currentStage === "completed" ? <section className="customer-card completed-order-summary"><span><VIcon name="check" size={26}/></span><h3>Замовлення виконано</h3><p>Вантаж передано замовнику, оплату підтверджено.</p></section>
      : currentStage === "active" ? <section className="customer-card distant-order-actions"><div className="proposal-form-head"><span><VIcon name="route"/></span><div><h3>Перевезення в роботі</h3><p>{statusAction ? "Оновіть етап виконання замовлення" : "Очікуємо підтвердження замовника"}</p></div></div>{statusAction ? <button className="customer-primary" onClick={() => setStatusConfirmAction(statusAction)} disabled={statusLoading}>{statusLoading ? "Оновлюємо..." : statusAction.label}</button> : <div className="status-wait-note">Ви повідомили про доставку. Замовник має підтвердити завершення.</div>}{statusError && <p className="customer-form-error">{statusError}</p>}</section>
      : profile && String(order.customerId ?? order.customer?.id) === String(profile.id) ? <section className="customer-card">Не можна відгукуватися на власне замовлення</section>
      : myResponse && !proposal && !isLocal(order) ? <DriverNegotiationPanel key={`${myResponse.status || myResponse.id}-${myResponse.finalPriceOffer || ""}-${myResponse.customerCounterPrice || ""}`} order={order} response={myResponse} loading={negotiationLoading} error={negotiationError} onAccept={acceptCounterOffer} onReject={rejectCounterOffer} onCounter={submitDriverCounterOffer}/>
      : <form className="customer-card proposal-form compact-proposal" onSubmit={submitProposal}><div className="proposal-form-head"><span><VIcon name="send"/></span><div><h3>Ваша пропозиція</h3><p>{isLocal(order) ? "Ставка, мінімум годин і час прибуття" : order.agreedPrice ? "Вкажіть суму, за яку виконаєте замовлення" : "Відгукніться за ціною замовника"}</p></div></div>{isLocal(order) ? <><label>Ставка, грн/год<input name="hourlyRate" type="number" min="1" value={hourlyRate} onChange={(event) => setHourlyRate(event.target.value)} required/></label><label>Мінімум годин<input name="minHours" type="number" min="1" step="0.5" value={minHours} onChange={(event) => setMinHours(event.target.value)} required/></label><fieldset><legend>Час прибуття</legend><div className="arrival-options"><label><input name="arrivalEta" value="UP_TO_15_MIN" type="radio"/>до 15 хв</label><label><input name="arrivalEta" value="UP_TO_30_MIN" type="radio" defaultChecked/>до 30 хв</label><label><input name="arrivalEta" value="UP_TO_1_HOUR" type="radio"/>до 1 год</label><label><input name="arrivalEta" value="SEVERAL_HOURS" type="radio"/>кілька годин</label><label><input name="arrivalEta" value="AT_APPOINTED_TIME" type="radio"/>на призначений час</label></div></fieldset></> : <>{order.agreedPrice && <label>Фінальна ціна, грн<input name="finalPrice" type="number" min="0.01" step="0.01" value={proposalPrice} onChange={(event) => setPriceDraft({ orderId: order.id, value: event.target.value })} required aria-describedby="proposal-price-hint"/></label>}<p id="proposal-price-hint" className="proposal-price-hint">{order.agreedPrice ? "Договірна ціна — вкажіть вашу пропозицію" : "Ціна встановлена замовником, змінити її не можна"}</p></>}{(isLocal(order) || !order.agreedPrice) && <div className="proposal-total"><span>{isLocal(order) ? "Разом за мінімальний час" : order.agreedPrice ? "Пропозиція водія" : "Ціна замовника"}</span><strong>{isLocal(order) ? localProposalTotal(hourlyRate, minHours) : price}</strong></div>}{formError && <p className="customer-form-error">{formError}</p>}<div className="proposal-buttons">{!isLocal(order) && <button className="outline-action" type="submit" value="immediate" disabled={submitting}>Підтвердити відразу</button>}<button className="customer-primary" disabled={submitting}>{submitting ? "Надсилання..." : !isLocal(order) && !order.agreedPrice ? "Відгукнутися" : "Запропонувати ціну"}</button></div><small>{isLocal(order) ? "Замовник отримає пропозицію та підтвердить її" : "«Підтвердити відразу» — ви готові виконати замовлення без попередньої розмови із замовником."}</small></form>}
      <OrderReceivedRatingCard rating={order.receivedRating} label="Оцінка від замовника"/>
      <DriverRatingCard order={order} customer={customer}/>
    </aside></div>
    {statusConfirmAction && <DriverSystemConfirm title="Оновити статус замовлення?" message={statusConfirmAction.confirmText} confirmLabel={statusConfirmAction.label} loading={statusLoading} onConfirm={updateDriverStatus} onCancel={() => setStatusConfirmAction(null)}/>}
    <DriverCompletionCelebration visible={completionCelebration.visible} earnings={completionCelebration.earnings} onClose={() => setCompletionCelebration({ visible: false, earnings: null })}/>
  </DriverLayout>;
}
