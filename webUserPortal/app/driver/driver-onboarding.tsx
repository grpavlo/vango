"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { portalPath } from "../portal-path";

// First-login onboarding for drivers. The flag lives on the backend and is shared
// with the mobile app (`driverOnboardingSeen` in /auth/me, PUT /auth/driver-onboarding).

export type DriverOnboardingProfile = {
  id: number;
  role?: string;
  isAdmin?: boolean;
  isDispatcher?: boolean;
  driverOnboardingSeen?: boolean;
};

const PENDING_KEY_PREFIX = "vango.webUserPortal.driverOnboardingPending:";
export const driverOnboardingPendingKey = (userId: number) => `${PENDING_KEY_PREFIX}${userId}`;

// The web driver cabinet keeps CUSTOMER users as BOTH, so the cabinet itself (not the
// role) means "driver". The profile page is the profile step: the window waits for it.
export function shouldShowWebDriverOnboarding({ profile, view, pending, dismissed }: {
  profile: DriverOnboardingProfile | null;
  view: string;
  pending: boolean;
  dismissed: boolean;
}) {
  return Boolean(profile) && view !== "profile" && !dismissed && !pending &&
    profile?.driverOnboardingSeen === false &&
    profile?.role !== "ADMIN" && !profile?.isAdmin && !profile?.isDispatcher;
}

function readPending(userId: number) {
  try { return Boolean(window.localStorage.getItem(driverOnboardingPendingKey(userId))); } catch { return false; }
}

function writePending(userId: number, value: boolean) {
  try {
    if (value) window.localStorage.setItem(driverOnboardingPendingKey(userId), "1");
    else window.localStorage.removeItem(driverOnboardingPendingKey(userId));
  } catch {}
}

async function saveSeen(userId: number, token: string) {
  // keepalive lets the request finish while the page navigates away.
  const response = await fetch("/api/auth/driver-onboarding", {
    method: "PUT",
    keepalive: true,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  writePending(userId, false);
}

export function useDriverOnboarding(profile: DriverOnboardingProfile | null, view: string, token: string) {
  const [dismissed, setDismissed] = useState(false);
  const [pending, setPending] = useState(true); // unknown until localStorage is read
  const userId = profile?.id;

  // A save that failed earlier (offline) is retried on the next load; while the
  // key exists the window stays hidden.
  useEffect(() => {
    if (!userId) return;
    const isPending = readPending(userId);
    setPending(isPending);
    if (isPending && token) {
      saveSeen(userId, token).then(() => setPending(false), () => {});
    }
  }, [userId, token]);

  const visible = shouldShowWebDriverOnboarding({ profile, view, pending, dismissed });

  function close(openFilters: boolean) {
    setDismissed(true);
    if (userId) {
      writePending(userId, true);
      if (token) void saveSeen(userId, token).catch(() => {});
    }
    const target = openFilters ? "filter" : "map";
    if (view !== target) window.location.href = portalPath(openFilters ? "/driver/map/filter" : "/driver/map");
  }

  return { visible, configureFilter: () => close(true), later: () => close(false) };
}

export function DriverOnboardingDialog({ visible, onConfigureFilter, onLater }: {
  visible: boolean;
  onConfigureFilter: () => void;
  onLater: () => void;
}) {
  const primaryRef = useRef<HTMLButtonElement>(null);
  const laterRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (visible) primaryRef.current?.focus();
  }, [visible]);

  if (!visible) return null;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onLater();
      return;
    }
    if (event.key !== "Tab") return;
    // Keep focus inside the dialog: it has only the two action buttons.
    const first = primaryRef.current;
    const last = laterRef.current;
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return <div className="driver-onboarding-backdrop" onKeyDown={onKeyDown}>
    <div className="driver-onboarding-card" role="dialog" aria-modal="true" aria-labelledby="driver-onboarding-title">
      <div className="driver-onboarding-body">
        <div className="driver-onboarding-brand">
          <strong className="driver-onboarding-logo" aria-label="VanGo"><span className="van">Van</span><span className="go">Go</span></strong>
          <span className="driver-onboarding-badge">СТАРТУЄМО</span>
        </div>
        <h2 id="driver-onboarding-title">Ми тільки починаємо!</h2>
        <h3>Дякуємо, що приєдналися до VanGo!</h3>
        <p>Зараз ми активно залучаємо замовників на платформу, тому на старті замовлення можуть з’являтися не одразу.</p>
        <h3>Збережіть пошук і не пропустіть замовлення</h3>
        <p>Налаштуйте фільтр під свої напрямки й збережіть пошук. Щойно з’явиться відповідне замовлення, ми надішлемо сповіщення, і ви зможете відгукнутися.</p>
        <h3 className="driver-onboarding-closing">Разом розвиваємо VanGo!</h3>
      </div>
      <div className="driver-onboarding-actions">
        <button ref={primaryRef} type="button" className="driver-onboarding-primary" onClick={onConfigureFilter}>Налаштувати фільтр</button>
        <button ref={laterRef} type="button" className="driver-onboarding-later" onClick={onLater}>Пізніше</button>
      </div>
    </div>
  </div>;
}
