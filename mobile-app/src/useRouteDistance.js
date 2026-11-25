import { useEffect, useState } from 'react';

export async function fetchRouteDistance(pickup, dropoff, signal, request = fetch) {
  const res = await request(`https://router.project-osrm.org/route/v1/driving/${pickup.lon},${pickup.lat};${dropoff.lon},${dropoff.lat}?overview=false`, { signal });
  if (!res.ok) throw new Error('Сервіс маршруту тимчасово недоступний');
  const data = await res.json();
  const meters = data.routes?.[0]?.distance;
  if (data.code !== 'Ok' || typeof meters !== 'number' || !Number.isFinite(meters) || meters < 0) {
    throw new Error('Не знайдено автомобільного маршруту між адресами');
  }
  return Math.round(meters / 1000);
}

export function useRouteDistance(pickup, dropoff, savedRoute = null) {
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
    fetchRouteDistance(pickup, dropoff, controller.signal).then(distance => {
      if (active) setState({ key, distance });
    }).catch(err => {
      if (active) setState({ key, error: err.name === 'AbortError' ? 'Час очікування маршруту вичерпано' : err.message === 'Network request failed' || err instanceof TypeError ? 'Не вдалося з’єднатися із сервісом маршруту. Перевірте інтернет' : err.message });
    }).finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [key, ready, pickup, dropoff]);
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
