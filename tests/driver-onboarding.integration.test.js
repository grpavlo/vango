const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
// Tests never load .env and only connect to this disposable test database.
const databaseUrl = process.env.DRIVER_ONBOARDING_TEST_DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== '/vango_driver_onboarding_test') {
  throw new Error('Set DRIVER_ONBOARDING_TEST_DATABASE_URL to the isolated vango_driver_onboarding_test database');
}
require('dotenv').config = () => ({ parsed: {} });
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = databaseUrl;
process.env.JWT_SECRET = 'driver-onboarding-test-only';
const { Sequelize } = require('sequelize');
const express = require('express');
const jwt = require('jsonwebtoken');
const db = require('../src/config/db');
const User = require('../src/models/user');
const Order = require('../src/models/order');
const OrderResponse = require('../src/models/orderResponse');
const DriverProfile = require('../src/models/driverProfile');
const migration = require('../src/migrations/20261124000000-add-driver-onboarding-seen-at');

const app = express();
app.use(express.json());
app.use('/api/auth', require('../src/routes/authRoutes'));
app.use('/api/orders', require('../src/routes/orderRoutes'));
app.use((error, req, res, next) => { res.status(error.status || 500).send(error.message); });

let server, base;
const token = (user) => jwt.sign({ id: user.id }, process.env.JWT_SECRET);
async function request(url, user, options = {}) {
  const headers = { ...options.headers };
  if (user) headers.Authorization = `Bearer ${token(user)}`;
  if (options.body) headers['Content-Type'] = 'application/json';
  const result = await fetch(base + url, { ...options, headers, body: options.body ? JSON.stringify(options.body) : undefined });
  const text = await result.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: result.status, body, text };
}
let seq = 0;
async function user(role, extra = {}) {
  seq += 1;
  return User.create({ name: `u${seq}`, email: `u${seq}@test.invalid`, password: 'private-password', role, ...extra });
}
async function order(customerId, extra = {}) {
  return Order.create({ customerId, pickupLocation: 'A', dropoffLocation: 'B', cargoType: 'test', price: 100,
    loadFrom: new Date(), loadTo: new Date(), unloadFrom: new Date(), unloadTo: new Date(), ...extra });
}
const seenAt = async (u) => (await User.unscoped().findByPk(u.id, { attributes: ['id', 'driverOnboardingSeenAt'] })).driverOnboardingSeenAt;

before(async () => {
  await db.sync({ force: true });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await db.close();
});

test('migration backfills existing drivers only and is reversible', async () => {
  const driverRole = await user('DRIVER');
  const customerWithProfile = await user('CUSTOMER');
  await DriverProfile.create({ userId: customerWithProfile.id });
  const customerWithDriverOrder = await user('CUSTOMER');
  const someCustomer = await user('CUSTOMER');
  await order(someCustomer.id, { driverId: customerWithDriverOrder.id });
  const undecided = await user('BOTH');
  const deletedDriver = await user('DRIVER', { deletedAt: new Date() });
  const testAccount = await user('DRIVER', { phone: '380000000001' });
  await DriverProfile.create({ userId: testAccount.id });
  const driverWithPhone = await user('DRIVER', { phone: '+38 (050) 000-00-02' });

  const q = db.getQueryInterface();
  await migration.down(q, Sequelize);
  assert.equal((await q.describeTable('users')).driverOnboardingSeenAt, undefined);
  await migration.down(q, Sequelize); // repeated down is a no-op

  await migration.up(q, Sequelize);
  assert.ok(await seenAt(driverRole));
  assert.ok(await seenAt(customerWithProfile));
  assert.ok(await seenAt(customerWithDriverOrder));
  assert.equal(await seenAt(someCustomer), null);
  assert.equal(await seenAt(undecided), null);
  assert.equal(await seenAt(deletedDriver), null);
  assert.equal(await seenAt(testAccount), null);
  assert.ok(await seenAt(driverWithPhone));

  // A repeated `up` must not mark drivers created after the release.
  const newDriver = await user('DRIVER');
  await migration.up(q, Sequelize);
  assert.equal(await seenAt(newDriver), null);
});

test('/auth/me and /auth/role expose only the boolean flag', async () => {
  const fresh = await user('BOTH');
  const me = await request('/api/auth/me', fresh);
  assert.equal(me.status, 200);
  assert.equal(me.body.driverOnboardingSeen, false);
  assert.equal('driverOnboardingSeenAt' in me.body, false);

  const role = await request('/api/auth/role', fresh, { method: 'PUT', body: { role: 'DRIVER' } });
  assert.equal(role.status, 200);
  assert.equal(role.body.role, 'DRIVER');
  assert.equal(role.body.driverOnboardingSeen, false);
  assert.equal('driverOnboardingSeenAt' in role.body, false);
});

test('PUT /auth/driver-onboarding is idempotent and keeps the first timestamp', async () => {
  const driver = await user('DRIVER');
  const first = await request('/api/auth/driver-onboarding', driver, { method: 'PUT' });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { driverOnboardingSeen: true });
  const stamp = await seenAt(driver);
  assert.ok(stamp);

  const second = await request('/api/auth/driver-onboarding', driver, { method: 'PUT' });
  assert.equal(second.status, 200);
  assert.deepEqual(second.body, { driverOnboardingSeen: true });
  assert.equal((await seenAt(driver)).getTime(), stamp.getTime());

  assert.equal((await request('/api/auth/me', driver)).body.driverOnboardingSeen, true);
  const switched = await request('/api/auth/role', driver, { method: 'PUT', body: { role: 'CUSTOMER' } });
  assert.equal(switched.body.driverOnboardingSeen, true);

  // Customers and dispatchers can call it without breaking anything.
  const dispatcher = await user('CUSTOMER', { isDispatcher: true });
  assert.equal((await request('/api/auth/driver-onboarding', dispatcher, { method: 'PUT' })).status, 200);
  assert.equal((await request('/api/auth/driver-onboarding', null, { method: 'PUT' })).status, 401);
});

test('the private field never leaks into driver data shown to customers', async () => {
  const customer = await user('CUSTOMER');
  const driver = await user('DRIVER');
  await request('/api/auth/driver-onboarding', driver, { method: 'PUT' });
  assert.ok(await seenAt(driver));

  const assigned = await order(customer.id, { driverId: driver.id, status: 'ACCEPTED' });
  const pending = await order(customer.id);
  await OrderResponse.create({ orderId: pending.id, driverId: driver.id, respondedAt: new Date() });

  const responses = await request(`/api/orders/${pending.id}/responses`, customer);
  assert.equal(responses.status, 200);
  assert.ok(JSON.stringify(responses.body).includes(`"id":${driver.id}`));
  assert.equal(responses.text.includes('driverOnboardingSeen'), false);

  const detail = await request(`/api/orders/${assigned.id}`, customer);
  assert.equal(detail.status, 200);
  assert.equal(detail.text.includes('driverOnboardingSeen'), false);

  // Direct and nested serialization of model instances.
  assert.equal('driverOnboardingSeenAt' in (await User.findByPk(driver.id)).toJSON(), false);
  assert.equal('driverOnboardingSeenAt' in (await User.unscoped().findByPk(driver.id)).toJSON(), false);
  const created = await user('DRIVER', { driverOnboardingSeenAt: new Date() });
  assert.equal('driverOnboardingSeenAt' in created.toJSON(), false);
  const nested = await Order.findByPk(assigned.id, { include: [{ model: User, as: 'driver' }, { model: User, as: 'customer' }] });
  assert.equal(JSON.stringify(nested.toJSON()).includes('driverOnboardingSeen'), false);
  const listed = await User.findAll({ attributes: { exclude: ['password', 'pushToken'] } });
  assert.equal(JSON.stringify(listed).includes('driverOnboardingSeen'), false);
});
