// Driving distance between two points, calculated on the server so that mobile
// clients never talk to third-party routing services directly (old Android TLS
// stacks fail the handshake with some of them).
//
// Primary provider: Google Routes API (needs GOOGLE_MAPS_API_KEY on the server
// with "Routes API" enabled). Fallback: public OSRM demo server, used only when
// the Google key is missing or Google is unreachable.

const GOOGLE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";
const REQUEST_TIMEOUT_MS = 10000;

const NO_ROUTE = "NO_ROUTE";
const UNAVAILABLE = "UNAVAILABLE";

class RouteDistanceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RouteDistanceError";
    this.code = code;
  }
}

function googleApiKey() {
  return String(process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_ROUTES_API_KEY || "").trim();
}

function parseCoordinate(value, limit) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

function parseRoutePoints(pickupLat, pickupLon, dropoffLat, dropoffLon) {
  const points = {
    pickupLat: parseCoordinate(pickupLat, 90),
    pickupLon: parseCoordinate(pickupLon, 180),
    dropoffLat: parseCoordinate(dropoffLat, 90),
    dropoffLon: parseCoordinate(dropoffLon, 180),
  };
  return Object.values(points).every((value) => value !== null) ? points : null;
}

async function fetchGoogleDistanceKm(points, request) {
  const res = await request(GOOGLE_ROUTES_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": googleApiKey(),
      "X-Goog-FieldMask": "routes.distanceMeters",
    },
    body: JSON.stringify({
      origin: { location: { latLng: { latitude: points.pickupLat, longitude: points.pickupLon } } },
      destination: { location: { latLng: { latitude: points.dropoffLat, longitude: points.dropoffLon } } },
      travelMode: "DRIVE",
      languageCode: "uk",
      regionCode: "UA",
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new RouteDistanceError(UNAVAILABLE, `Google Routes HTTP ${res.status}`);
  }
  const data = await res.json();
  const route = Array.isArray(data?.routes) ? data.routes[0] : null;
  if (!route) throw new RouteDistanceError(NO_ROUTE, "Google Routes: no route");
  // Google omits zero-valued fields, so a missing distanceMeters means 0 m.
  const meters = Number(route.distanceMeters ?? 0);
  if (!Number.isFinite(meters) || meters < 0) {
    throw new RouteDistanceError(UNAVAILABLE, "Google Routes: invalid distance");
  }
  return meters / 1000;
}

async function fetchOsrmDistanceKm(points, request) {
  const res = await request(
    `${OSRM_URL}/${points.pickupLon},${points.pickupLat};${points.dropoffLon},${points.dropoffLat}?overview=false`,
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
  );
  if (!res.ok) {
    throw new RouteDistanceError(UNAVAILABLE, `OSRM HTTP ${res.status}`);
  }
  const data = await res.json();
  const meters = Number(data?.routes?.[0]?.distance);
  if (data?.code !== "Ok" || !Number.isFinite(meters) || meters < 0) {
    throw new RouteDistanceError(NO_ROUTE, "OSRM: no route");
  }
  return meters / 1000;
}

// Returns the driving distance in km, or throws RouteDistanceError with code
// NO_ROUTE (addresses are not connected by road) or UNAVAILABLE.
async function computeRouteDistanceKm(pickupLat, pickupLon, dropoffLat, dropoffLon, request = fetch) {
  const points = parseRoutePoints(pickupLat, pickupLon, dropoffLat, dropoffLon);
  if (!points) throw new RouteDistanceError(NO_ROUTE, "Invalid coordinates");

  if (googleApiKey()) {
    try {
      return await fetchGoogleDistanceKm(points, request);
    } catch (err) {
      if (err instanceof RouteDistanceError && err.code === NO_ROUTE) throw err;
      console.warn("[routeDistance] Google Routes failed, falling back to OSRM:", err?.message || err);
    }
  }

  try {
    return await fetchOsrmDistanceKm(points, request);
  } catch (err) {
    if (err instanceof RouteDistanceError) throw err;
    throw new RouteDistanceError(UNAVAILABLE, err?.message || "Route service unavailable");
  }
}

// Lenient variant for order create/update: null when the distance is unknown.
async function getDrivingDistanceKm(pickupLat, pickupLon, dropoffLat, dropoffLon, request = fetch) {
  try {
    return await computeRouteDistanceKm(pickupLat, pickupLon, dropoffLat, dropoffLon, request);
  } catch (err) {
    console.log("[routeDistance]", err?.message || err);
    return null;
  }
}

module.exports = {
  RouteDistanceError,
  ROUTE_NO_ROUTE: NO_ROUTE,
  ROUTE_UNAVAILABLE: UNAVAILABLE,
  parseRoutePoints,
  computeRouteDistanceKm,
  getDrivingDistanceKm,
};
