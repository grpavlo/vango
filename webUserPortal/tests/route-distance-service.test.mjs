import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const service = require('../../src/services/routeDistance.js');
const ok = body => ({ ok: true, json: async () => body });
const args = [50.1, 30.1, 51.2, 31.2];

function withKey(key, fn) {
  const prev = process.env.GOOGLE_MAPS_API_KEY;
  if (key) process.env.GOOGLE_MAPS_API_KEY = key; else delete process.env.GOOGLE_MAPS_API_KEY;
  return Promise.resolve(fn()).finally(() => { if (prev === undefined) delete process.env.GOOGLE_MAPS_API_KEY; else process.env.GOOGLE_MAPS_API_KEY = prev; });
}

test('uses Google Routes API with server key when configured', () => withKey('k', async () => {
  const calls = [];
  const km = await service.computeRouteDistanceKm(...args, async (url, opts) => { calls.push({ url, opts }); return ok({ routes: [{ distanceMeters: 12345 }] }); });
  assert.equal(km, 12.345);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /routes\.googleapis\.com/);
  assert.equal(calls[0].opts.headers['X-Goog-Api-Key'], 'k');
  const body = JSON.parse(calls[0].opts.body);
  assert.deepEqual(body.origin.location.latLng, { latitude: 50.1, longitude: 30.1 });
  assert.deepEqual(body.destination.location.latLng, { latitude: 51.2, longitude: 31.2 });
}));

test('Google "no route" is reported as NO_ROUTE without fallback', () => withKey('k', async () => {
  let n = 0;
  await assert.rejects(service.computeRouteDistanceKm(...args, async () => { n++; return ok({}); }), e => e.code === service.ROUTE_NO_ROUTE);
  assert.equal(n, 1);
}));

test('Google failure falls back to OSRM; without key OSRM is used directly', async () => {
  await withKey('k', async () => {
    const urls = [];
    const km = await service.computeRouteDistanceKm(...args, async url => { urls.push(url); return url.includes('googleapis') ? { ok: false, status: 403 } : ok({ code: 'Ok', routes: [{ distance: 2000 }] }); });
    assert.equal(km, 2);
    assert.equal(urls.length, 2);
  });
  await withKey('', async () => {
    const urls = [];
    assert.equal(await service.computeRouteDistanceKm(...args, async url => { urls.push(url); return ok({ code: 'Ok', routes: [{ distance: 1500 }] }); }), 1.5);
    assert.match(urls[0], /router\.project-osrm\.org\/route\/v1\/driving\/30\.1,50\.1;31\.2,51\.2/);
  });
});

test('total outage is UNAVAILABLE; lenient helper returns null; bad coordinates rejected', () => withKey('', async () => {
  const down = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(service.computeRouteDistanceKm(...args, down), e => e.code === service.ROUTE_UNAVAILABLE);
  assert.equal(await service.getDrivingDistanceKm(...args, down), null);
  assert.equal(service.parseRoutePoints('', 30, 51, 31), null);
  assert.equal(service.parseRoutePoints(95, 30, 51, 31), null);
}));
