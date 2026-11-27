import { useEffect, useState } from 'react';
import { apiFetch } from './api';

// Distance is calculated by our backend (Google Routes). The app must not call
// third-party routing hosts directly: on Android 9 the TLS handshake with
// router.project-osrm.org fails (SSLV3_ALERT_HANDSHAKE_FAILURE).
export async function fetchRouteDistance(pickup, dropoff, signal, token, request = apiFetch) {
  const params = new URLSearchParams({
    pickupLat: String(pickup.lat),
    pickupLon: String(pickup.lon),
    dropoffLat: String(dropoff.lat),
    dropoffLon: String(dropoff.lon),
  });
  let data;
  try {
    data = await request(`/orders/route-distance?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || err instanceof TypeError || err?.message === 'Network request failed') throw err;
    if (err?.status === 404) throw new Error('Не знайдено автомобільного маршруту між адресами');
    throw new Error('Сервіс маршруту тимчасово недоступний');
  }
  const km = Number(data?.distanceKm);
  if (!Number.isFinite(km) || km < 0) throw new Error('Сервіс маршруту тимчасово недоступний');
  return Math.round(km);
}

export function useRouteDistance(pickup, dropoff, savedRoute = null, token = null) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});
  const key = JSON.stringify([pickup?.lon, pickup?.lat, dropoff?.lon, dropoff?.lat, attempt]);
  const ready = [pickup?.lon, pickup?.lat, dropoff?.lon, dropoff?.lat].every(v => v !== null && v !== undefined && Number.isFinite(Number(v)));
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    setState({ key, loading: true });
    fetchRouteDistance(pickup, dropoff, controller.signal, token).then(distance => {
      if (active) setState({ key, distance });
    }).catch(err => {
      if (active) setState({ key, error: err.name === 'AbortError' ? 'Час очікування маршруту вичерпано' : err.message === 'Network request failed' || err instanceof TypeError ? 'Не вдалося розрахувати маршрут. Перевірте інтернет' : err.message });
    }).finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [key, ready, pickup, dropoff, token]);
  const current = ready && state.key === key ? state : {};
  // A saved calculation belongs only to its original coordinates. Keep it while
  // refreshing that route, but never attach it to newly selected addresses.
  const savedCoordinates = savedRoute && [savedRoute.pickup?.lon, savedRoute.pickup?.lat, savedRoute.dropoff?.lon, savedRoute.dropoff?.lat];
  const coordinates = [pickup?.lon, pickup?.lat, dropoff?.lon, dropoff?.lat];
  const matchesSavedRoute = ready && savedCoordinates && coordinates.every((value, index) =>
    savedCoordinates[index] != null && Number(value) === Number(savedCoordinates[index]));
  const savedDistance = matchesSavedRoute && savedRoute.distance != null && savedRoute.distance !== '' &&
    Number.isFinite(Number(savedRoute.distance)) && Number(savedRoute.distance) >= 0
    ? Number(savedRoute.distance) : null;
  return { distance: current.distance ?? savedDistance, error: current.error, loading: ready && (current.loading || state.key !== key), retry: () => setAttempt(n => n + 1) };
}
