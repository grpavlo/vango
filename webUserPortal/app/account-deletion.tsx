"use client";

import { useState } from "react";
import { portalPath } from "./portal-path";
import { VIcon } from "./customer/v-icon";

// Видалення акаунта на порталі: той самий запит і ті самі тексти, що в застосунку
// (mobile-app/src/accountDeletionApi.js, DeleteAccountScreen.js).

const TOKEN_KEY = "vango.webUserPortal.token";
const KIND_KEY = "vango.webUserPortal.kind";
const ONBOARDING_PREFIX = "vango.webUserPortal.driverOnboardingPending:";

const ORDER_STATUS: Record<string, string> = {
  CREATED: "Створено",
  PENDING: "Очікує підтвердження",
  ACCEPTED: "Водій в дорозі",
  IN_PROGRESS: "Вантаж у водія",
  DELIVERED: "Доставлено, очікує завершення",
};

type Phase = "idle" | "confirm" | "requesting" | "blocked" | "done" | "error";
type BlockingOrder = { id: number; status?: string };

export function deletionErrorMessage(status: number, code?: string) {
  const reasons: Record<string, string> = {
    ACTIVE_ORDERS: "Не можна видалити акаунт, поки є активні замовлення. Завершіть або скасуйте замовлення зі списку нижче, потім повторіть видалення. Ваш акаунт не видалено.",
    ACCOUNT_BLOCKED: "Доступ до акаунта заблоковано. Зверніться до підтримки, щоб вирішити питання видалення.",
    INVALID_CONFIRMATION: "Сервер не отримав підтвердження видалення. Оновіть сторінку і повторіть спробу.",
    UNAUTHORIZED: "Сесія завершилася. Увійдіть знову, щоб видалити акаунт.",
  };
  if (code && reasons[code]) return reasons[code];
  if (status === 401) return reasons.UNAUTHORIZED;
  if (status === 404 || status === 405) return "Сервер не підтримує видалення акаунта. Потрібне оновлення API.";
  if (status === 503) return "Видалення тимчасово недоступне на сервері. Повторіть пізніше.";
  if (status === 429) return "Забагато спроб видалення. Зачекайте кілька хвилин і повторіть запит.";
  return "Сервер не зміг обробити запит на видалення. Повторіть пізніше.";
}

function clearPortalSession() {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(KIND_KEY);
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(ONBOARDING_PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // Сховище може бути недоступне: сесія все одно недійсна на сервері.
  }
}

export function AccountDeletionSection({ orderHref }: { orderHref: (id: number) => string }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("");
  const [orders, setOrders] = useState<BlockingOrder[]>([]);
  const busy = phase === "requesting";

  async function requestDeletion() {
    let token = "";
    try { token = window.localStorage.getItem(TOKEN_KEY) || ""; } catch { token = ""; }
    if (!token) {
      setPhase("error");
      setMessage(deletionErrorMessage(401, "UNAUTHORIZED"));
      return;
    }
    setPhase("requesting");
    setMessage("");
    try {
      const response = await fetch("/api/auth/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ confirm: true }),
      });
      let data: { code?: string; status?: string; scope?: string; orders?: BlockingOrder[] } = {};
      try { data = (await response.json()) || {}; } catch { data = {}; }
      if (!response.ok) {
        setMessage(deletionErrorMessage(response.status, data.code));
        if (data.code === "ACTIVE_ORDERS") {
          setOrders(Array.isArray(data.orders) ? data.orders : []);
          setPhase("blocked");
        } else {
          setPhase("error");
        }
        return;
      }
      const confirmed = data.scope === "application_data"
        && ((response.status === 200 && data.status === "deleted") || (response.status === 202 && data.status === "cleanup_pending"));
      if (!confirmed) {
        setPhase("error");
        setMessage("Сервер не підтвердив завершення видалення.");
        return;
      }
      clearPortalSession();
      setPhase("done");
    } catch {
      setPhase("error");
      setMessage("Не вдалося зв’язатися із сервером. Перевірте з’єднання і повторіть спробу.");
    }
  }

  function close() {
    if (busy) return;
    setPhase("idle");
    setMessage("");
    setOrders([]);
  }

  return <>
    <section className="customer-card account-danger-zone">
      <div className="account-danger-head">
        <span aria-hidden="true"><VIcon name="trash" size={20}/></span>
        <div>
          <strong>Видалити акаунт</strong>
          <p>Профіль і дані буде видалено назавжди</p>
        </div>
      </div>
      <button type="button" className="account-danger-open" onClick={() => setPhase("confirm")}>Видалити акаунт</button>
    </section>

    {phase !== "idle" && <div className="system-modal-backdrop" role="presentation" onClick={() => phase !== "done" && close()}>
      <section className="system-modal-card danger account-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="account-delete-title" onClick={(event) => event.stopPropagation()}>
        <span className="system-modal-icon"><VIcon name={phase === "done" ? "check" : "trash"} size={24}/></span>
        <div>
          <h3 id="account-delete-title">{phase === "done" ? "Акаунт видалено" : "Видалити акаунт?"}</h3>
          {phase === "done" ? <p>Ваші дані у VanGo видалено, вихід із порталу виконано.</p> : <>
            {(phase === "confirm" || phase === "requesting") && <>
              <p>Цю дію неможливо скасувати. Ваш профіль, документи, фотографії, обране, збережені пошуки, сповіщення та звернення в підтримку буде видалено.</p>
              <p>В історії замовлень, оцінках і фінансових записах замість особистих даних буде «Акаунт видалено». Суми збережуться. Видалення не означає погашення боргів або завершення розрахунків поза VanGo.</p>
              <p className="account-delete-note">Якщо є активні замовлення, спочатку завершіть або скасуйте їх.</p>
            </>}
            {message && <p className="account-delete-message" role="alert">{message}</p>}
            {phase === "blocked" && orders.length > 0 && <ul className="account-delete-orders">
              {orders.map((order) => <li key={order.id}><a href={orderHref(order.id)}>Замовлення № {order.id}<span>{ORDER_STATUS[order.status || ""] || "Активне"}</span></a></li>)}
            </ul>}
          </>}
        </div>
        <div className="system-modal-actions">
          {phase === "done"
            ? <a className="customer-primary" href={portalPath("/")}>До входу</a>
            : <>
              <button type="button" className="system-modal-secondary" onClick={close} disabled={busy}>{phase === "blocked" || phase === "error" ? "Закрити" : "Скасувати"}</button>
              {phase !== "blocked" && <button type="button" className="customer-primary system-modal-danger" onClick={requestDeletion} disabled={busy}>
                {busy ? "Видаляємо..." : phase === "error" ? "Повторити" : "Видалити назавжди"}
              </button>}
            </>}
        </div>
      </section>
    </div>}
  </>;
}
