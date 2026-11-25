import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
function loadFunction(source, name) {
  const ast = ts.createSourceFile('source.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const node = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name);
  assert.ok(node, name);
  const js = ts.transpileModule(node.getText(ast), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  return vm.runInNewContext(`${js}; ${name}`, { Number, Math, exports: {} });
}
const driver = read('../app/driver/driver-order.tsx');
const customer = read('../app/customer/customer-portal.tsx');
const mobile = read('../../mobile-app/src/screens/OrderDetailScreen.js');
test('execution status supersedes confirmed response; negotiation keeps response status', () => {
  const label = loadFunction(driver, 'statusText');
  for (const [status, text] of Object.entries({ACCEPTED:'Прийнято', IN_PROGRESS:'В роботі', DELIVERED:'Доставлено', COMPLETED:'Виконано'})) {
    assert.equal(label({status, myResponseStatus:'CONFIRMED'}, 'active'), text);
  }
  assert.equal(label({status:'CREATED', myResponseStatus:'COUNTER_OFFERED'}, 'active'), 'Зустрічна пропозиція');
});
test('Ukrainian proposal counts include teens and compound numbers', () => {
  const label = loadFunction(customer, 'proposalCount');
  for (const [n, form] of [[0,'пропозицій'],[1,'пропозиція'],[2,'пропозиції'],[5,'пропозицій'],[11,'пропозицій'],[21,'пропозиція'],[22,'пропозиції'],[25,'пропозицій'],[111,'пропозицій']]) assert.equal(label(n), `${n} ${form}`);
});
test('post-call display reads submitted offer, not customer price or draft', () => {
  const format = loadFunction(mobile, 'formatResponseFinalPrice');
  assert.equal(format({finalPriceOffer:3500}), '3500 грн');
  assert.equal(format({}), null);
  const start = mobile.indexOf('  function renderResultScreen()');
  const end = mobile.indexOf('  //', start + 5);
  const render = mobile.slice(start, end);
  assert.match(render, /formatResponseFinalPrice\(myResponse\)/);
  assert.doesNotMatch(render, /Number\(finalPrice\)/);
});
test('route HTTP, empty route, network failure and valid distance', async () => {
  const source = read('../../mobile-app/src/useRouteDistance.js');
  const route = loadFunction(source, 'fetchRouteDistance');
  const point = {lat:50,lon:30};
  const call = request => route(point,point,undefined,request);
  assert.equal(await call(async()=>({ok:true,json:async()=>({code:'Ok',routes:[{distance:12345}]})})),12);
  await assert.rejects(call(async()=>({ok:false})), /недоступний/);
  await assert.rejects(call(async()=>({ok:true,json:async()=>({code:'NoRoute',routes:[]})})), /Не знайдено/);
  await assert.rejects(call(async()=>{throw new TypeError('Network request failed')}), /Network/);
});
test('changed addresses immediately hide old distance; stale requests cannot overwrite retry', async () => {
  const source = read('../../mobile-app/src/useRouteDistance.js');
  let slots=[], index=0, effect, cleanup, deps, requestResolvers=[];
  const context = {Number, JSON, AbortController, setTimeout, clearTimeout,
    fetchRouteDistance: () => new Promise(resolve=>requestResolvers.push(resolve)),
    useState(initial) {const i=index++; if (!(i in slots)) slots[i]=initial; return [slots[i], value=>{slots[i]= typeof value==='function'?value(slots[i]):value;}];},
    useEffect(fn, next) {if (!deps || next.some((v,i)=>v!==deps[i])) {cleanup?.(); deps=next; effect=fn;}}
  };
  const hookText = source.slice(source.indexOf('export function useRouteDistance')).replace('export ', '');
  vm.runInNewContext(hookText+'; this.hook = useRouteDistance;',context);
  function render(p,d) {index=0; const result=context.hook(p,d); if(effect){const f=effect;effect=null;cleanup=f();} return result;}
  const p={lon:30,lat:50}, a={lon:31,lat:51}, b={lon:32,lat:52};
  render(p,a); requestResolvers.shift()(20); await new Promise(setImmediate);
  assert.equal(render(p,a).distance,20);
  assert.equal(render(p,b).distance,null);
  const stale=requestResolvers.shift();
  render(p,b).retry(); render(p,b); const latest=requestResolvers.shift();
  latest(40); await new Promise(setImmediate); stale(30); await new Promise(setImmediate);
  assert.equal(render(p,b).distance,40);
  assert.equal(render(null,b).distance,null); cleanup?.();
});

test('editing keeps saved distance during loading, failure and retry only for unchanged coordinates', async () => {
  const source = read('../../mobile-app/src/useRouteDistance.js');
  let slots = [], index = 0, effect, cleanup, deps;
  const requests = [];
  const context = { Number, JSON, AbortController, setTimeout, clearTimeout,
    fetchRouteDistance: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    useState(initial) { const i = index++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useEffect(fn, next) { if (!deps || next.some((v, i) => v !== deps[i])) { cleanup?.(); deps = next; effect = fn; } },
  };
  vm.runInNewContext(source.slice(source.indexOf('export function useRouteDistance')).replace('export ', '') + '; this.hook = useRouteDistance;', context);
  function render(p, d, saved) {
    index = 0;
    const result = context.hook(p, d, saved);
    if (effect) { const fn = effect; effect = null; cleanup = fn(); }
    return result;
  }
  const pickup = { lat: '50', lon: '30', city: 'Київ' };
  const dropoff = { lat: '51', lon: '31', city: 'Київ' };
  const saved = { pickup, dropoff, distance: '100' };
  let result = render(pickup, dropoff, saved);
  assert.equal(result.distance, 100); // >70 keeps the existing long-distance classification
  assert.equal(result.loading, true);
  requests.shift().reject(new Error('offline'));
  await new Promise(setImmediate);
  result = render(pickup, dropoff, saved);
  assert.equal(result.distance, 100);
  assert.equal(result.error, 'offline');
  result.retry();
  assert.equal(render(pickup, dropoff, saved).distance, 100);
  requests.shift().resolve(110);
  await new Promise(setImmediate);
  assert.equal(render(pickup, dropoff, saved).distance, 110);
  const changed = { ...dropoff, lon: 32 };
  assert.equal(render(pickup, changed, saved).distance, null);
  requests.shift().reject(new Error('offline'));
  await new Promise(setImmediate);
  assert.equal(render(pickup, changed, saved).distance, null);
  assert.equal(render(null, dropoff, saved).distance, null);
  const equivalent = { ...dropoff, lat: 51, lon: 31 };
  assert.equal(render(pickup, equivalent, saved).distance, 100);
  cleanup?.();
});
