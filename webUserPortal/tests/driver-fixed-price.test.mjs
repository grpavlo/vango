import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const mobile = fs.readFileSync(new URL('../../mobile-app/src/screens/OrderDetailScreen.js', import.meta.url), 'utf8');
const controller = fs.readFileSync(new URL('../../src/controllers/orderController.js', import.meta.url), 'utf8');

test('mobile driver can edit the price only for a negotiable order', () => {
  assert.match(mobile, /order\.status === 'CREATED' && !myResponse && order\.agreedPrice \? \(/);
  assert.match(mobile, /'Ціна встановлена замовником, змінити її не можна'/);
  assert.match(mobile, /function driverOfferPrice\(\) \{\s*if \(order\?\.agreedPrice\) return finalPrice;/);
  assert.equal((mobile.match(/const offerPrice = driverOfferPrice\(\);/g) || []).length, 2);
});

test('portal hides the price input for a fixed-price order instead of showing a read-only field', () => {
  const portal = fs.readFileSync(new URL('../app/driver/driver-order.tsx', import.meta.url), 'utf8');
  assert.match(portal, /\{order\.agreedPrice && <label>Фінальна ціна, грн<input name="finalPrice"/);
  assert.doesNotMatch(portal, /readOnly=\{!order\.agreedPrice\}/);
  assert.match(portal, /order\.agreedPrice \? "Пропозиція водія" : "Ціна замовника"/);
  assert.match(portal, /!isLocal\(order\) && !order\.agreedPrice \? "Відгукнутися" : "Запропонувати ціну"/);
  assert.match(portal, /finalPrice: order\.agreedPrice \? Number\(data\.get\("finalPrice"\)\) : Number\(order\.price\)/);
});

test('backend uses the customer price for a non-negotiable long-distance response', () => {
  const start = controller.indexOf('async function respondToOrder');
  const body = controller.slice(start, start + 6000);
  assert.match(body, /else if \(!order\.agreedPrice && customerFixedPrice && customerFixedPrice > 0\) \{[\s\S]*?finalPriceOffer = customerFixedPrice;/);
});

test('mobile order detail lifts the bottom price block above the keyboard on Android too', () => {
  assert.match(mobile, /const actionAreaBottom = keyboardHeight \+ 20;/);
  assert.match(mobile, /Platform\.OS === 'ios' \? 'keyboardWillShow' : 'keyboardDidShow'/);
});
