import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
function functionCode(source, name) {
  const ast = ts.createSourceFile('source.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(n) { if (ts.isFunctionDeclaration(n) && n.name?.text === name) found = n; else ts.forEachChild(n, visit); }
  visit(ast); assert.ok(found, name);
  return ts.transpileModule(found.getText(ast), {fileName:'source.tsx',compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
}
function load(source, name, bindings = {}) { return vm.runInNewContext(`${functionCode(source,name)}; ${name}`, {Number, String, Date, Math, console, ...bindings}); }
const controller = read('../../src/controllers/orderController.js');
const mobile = read('../../mobile-app/src/screens/OrderFormScreen.js');
function res() { return {code:200, status(code){this.code=code;return this;}, send(body){this.body=body;return this;}, json(body){this.body=body;return this;}}; }
// Every value the form passes to buildOrderFormData.
const formFields = () => ({effectiveOrderType:'LOCAL',localTiming:'ASAP',pickup:null,dropoff:null,description:'cargo',
  cargoLength:'',cargoWidth:'',cargoHeight:'',cargoWeight:'',cargoVolume:'0',distance:20,freeDate:false,
  loadFrom:new Date(),loadTo:new Date(),unloadFrom:new Date(),unloadTo:new Date(),
  loadHelp:false,unloadHelp:false,payment:'cash',systemPrice:null,agreedPrice:false,photos:[]});
test('create executes real POST, reset and navigation in order; failed POST retains form', async () => {
  for (const fails of [false,true]) {
    const calls=[]; const defaults={loadFrom:new Date(),loadTo:new Date(),unloadFrom:new Date(),unloadTo:new Date()};
    const context={...formFields(), FormData, console:{log(){}}, buildDefaultSchedule:()=>defaults,TIMING_ASAP:'ASAP',token:'test',
      isLocalQuickOrder:false,freeDate:false,...defaults, effectiveOrderType:'LOCAL',isLocalSelected:true,localTiming:'ASAP',
      pickup:{text:'A',lat:1,lon:2,city:'A'},dropoff:{text:'B',lat:2,lon:3,city:'B'}, description:'cargo',
      cargoLength:'',cargoWidth:'',cargoHeight:'',cargoWeight:'',cargoVolume:'0',parseLocaleNumber:Number,
      distance:20,loadHelp:false,unloadHelp:false,payment:'cash',isEffectiveLocalOrder:true,photos:[],
      apiFetch:async(path,options)=>{calls.push('POST');assert.equal(path,'/orders');assert.equal(options.body.get('distance'),'20');if(fails)throw Error('offline');},
      navigation:{navigate:screen=>calls.push(screen)},
      submittingRef:{current:false},setSubmitting(){},toast:{show(){}},infoDialog:t=>{calls.push('ERROR_DIALOG');return Promise.resolve();},loadErrorMessage:()=>'',
      isEdit:false,mode:'create',order:null,emitOrderChange(){calls.push('EMIT');},
      buildOrderFormData:form=>{const fd=new FormData();fd.append('distance',String(form.distance));return fd;}};
    for (const setter of functionCode(mobile,'resetForm').matchAll(/\b(set\w+)\(/g)) context[setter[1]]=v=>calls.push([setter[1],v]);
    vm.runInNewContext(`${functionCode(mobile,'resetForm')}\n${functionCode(mobile,'submit')}; this.createOrder = submit;`,context);
    await context.createOrder();
    if (fails) assert.deepEqual(calls,['POST','ERROR_DIALOG']);
    else {assert.equal(calls[0],'POST');assert.equal(calls.at(-1),'MyOrders');assert.ok(calls.some(v=>v[0]==='setPickup'&&v[1]===null));assert.ok(calls.some(v=>v[0]==='setDropoff'&&v[1]===null));}
  }
});
test('edit sends PATCH, refreshes listeners and returns without resetting the form', async () => {
  for (const fails of [false,true]) {
    const calls=[];
    const context={...formFields(), FormData, console:{log(){}}, token:'test', isEdit:true, mode:'edit', order:{id:7},
      distance:20, submittingRef:{current:false}, setSubmitting(){}, toast:{show(){}}, loadErrorMessage:()=>'',
      infoDialog:()=>{calls.push('ERROR_DIALOG');return Promise.resolve();},
      emitOrderChange:event=>calls.push(['EMIT',event.orderId]), resetForm:()=>calls.push('RESET'),
      buildOrderFormData:(form,opts)=>{assert.equal(opts.mode,'edit');return new FormData();},
      apiFetch:async(path,options)=>{calls.push([options.method,path]);if(fails)throw Error('offline');},
      navigation:{goBack:()=>calls.push('BACK'),navigate:screen=>calls.push(screen)}};
    vm.runInNewContext(`${functionCode(mobile,'submit')}; this.save = submit;`,context);
    await context.save();
    if (fails) assert.deepEqual(calls,[['PATCH','/orders/7'],'ERROR_DIALOG']);
    else assert.deepEqual(calls,[['PATCH','/orders/7'],['EMIT',7],'BACK']);
  }
});
test('own response and legacy reserve reject BOTH before any mutation', async () => {
  for (const name of ['respondToOrder','reserveOrder']) {
    const handler=load(controller,name,{Order:{findByPk:async()=>({customerId:7,status:'CREATED'})},User:{},require:()=>({})});
    const response=res();await handler({params:{id:'1'},user:{id:7,role:'BOTH'},body:{}},response);
    assert.equal(response.code,403);assert.match(response.body,/власне/);
  }
});
function counterHarness(user, {price=2350, status='COUNTER_OFFERED', responseOrderId=1, orderStatus='CREATED'}={}) {
  let saved=0, broadcast=0;
  const order={id:1,customerId:10,status:orderStatus,isIntraCity:false};
  const response={id:2,orderId:responseOrderId,driverId:20,status,customerCounterPrice:500,save:async()=>{saved++;}};
  const handler=load(controller,'customerCounterOffer',{
    Order:{findByPk:async()=>order},OrderResponse:{findByPk:async()=>response},User:{findByPk:async()=>null},
    roundPriceValue:v=>Number.isFinite(Number(v))?Math.round(Number(v)):null,
    ACTIVE_RESPONSE_STATUSES:['RESPONDED','CALL_MADE','PENDING_CONFIRM','DISCUSSING','COUNTER_OFFERED'],
    ResponseStatus:{COUNTER_OFFERED:'COUNTER_OFFERED',DISCUSSING:'DISCUSSING'},DISCUSSING_TIMEOUT_MS:60000,
    broadcastOrder:()=>broadcast++,sendUserNotification:()=>{}
  });
  return {response,run:async()=>{const result=res();await handler({params:{id:'1',responseId:'2'},body:{finalPrice:price},user},result);return {result,saved,broadcast};}};
}
test('driver and BOTH response owners counter; equal amount remains a discussion, not acceptance', async () => {
  for (const role of ['DRIVER','BOTH']) for (const price of [2350,500]) {
    const h=counterHarness({id:20,role},{price});const {result,saved,broadcast}=await h.run();
    assert.equal(result.code,200);assert.equal(saved,1);assert.equal(broadcast,1);
    assert.equal(h.response.status,'DISCUSSING');assert.equal(h.response.finalPriceOffer,price);assert.equal(h.response.customerCounterPrice,null);
  }
});
test('customer owner counters as customer; unrelated users and wrong roles cannot act for driver', async () => {
  for (const role of ['CUSTOMER','BOTH']) { const h=counterHarness({id:10,role});await h.run();assert.equal(h.response.status,'COUNTER_OFFERED');assert.equal(h.response.customerCounterPrice,2350);assert.equal(h.response.finalPriceOffer,undefined); }
  for (const user of [{id:30,role:'DRIVER'},{id:30,role:'BOTH'},{id:30,role:'CUSTOMER'},{id:20,role:'CUSTOMER'},{id:10,role:'DRIVER'}]) {
    const {result,saved}=await counterHarness(user).run();assert.equal(result.code,400);assert.equal(saved,0);
  }
  for (const options of [{price:0},{price:-1},{price:'bad'},{status:'CONFIRMED'},{responseOrderId:99},{orderStatus:'COMPLETED'}]) {
    const {result,saved}=await counterHarness({id:20,role:'BOTH'},options).run();assert.equal(result.code,400);assert.equal(saved,0);
  }
});
test('list/history and detail formatters prioritize execution status', () => {
  const portal=read('../app/driver/driver-portal.tsx'); const detail=read('../app/driver/driver-order.tsx');const customer=read('../app/customer/customer-portal.tsx');
  for (const [status,text] of [['DELIVERED','Чекаємо підтвердження'],['COMPLETED','Виконано']]) {
    assert.equal(load(portal,'driverStatusLabel')({status,myResponseStatus:'CONFIRMED'}),text);
    assert.equal(load(detail,'statusText')({status,myResponseStatus:'CONFIRMED'},'completed'),text);
  }
  const entries=load(customer,'customerTimelineEntries')({status:'COMPLETED',history:[{status:'DELIVERED'},{status:'COMPLETED'}]});
  assert.equal(entries.length,2);assert.equal(entries.at(-1).status,'COMPLETED');
});
const scheduleModule={exports:{}};
vm.runInNewContext(ts.transpileModule(read('../app/customer/order-schedule.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module:scheduleModule,exports:scheduleModule.exports,Date,Error});
test('edit form round-trips modes and overnight windows through submitted PATCH in local time', async () => {
  const {createRequire}=await import('node:module');const require=createRequire(import.meta.url);const jsx=require('react/jsx-runtime');
  const source=read('../app/customer/customer-portal.tsx');
  for (const timingOption of ['ASAP','WITHIN_1_HOUR','SCHEDULED']) for (const freeDate of [false,true]) {
    const start=new Date(2026,10,23,23,55), end=new Date(2026,10,24,0,55), unload=new Date(2026,10,24,8), unloadEnd=new Date(2026,10,24,10);
    const order={id:1,requestedOrderType:'LOCAL',timingOption,freeDate,loadFrom:start.toISOString(),loadTo:end.toISOString(),unloadFrom:unload.toISOString(),unloadTo:unloadEnd.toISOString(),freeDateUntil:new Date(2026,10,30,23,55).toISOString()};
    let slot=0;const states=[];let submitted,saved;
    class TestFormData extends FormData { constructor(values) {super();for(const [k,v] of values||[])this.set(k,v);} }
    const context={require:()=>jsx,exports:{},FormData:TestFormData,Number,String,Date,Math,
      useState(initial){const i=slot++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],v=>states[i]=v];},useEffect(){},
      ...scheduleModule.exports,normalizedTimingOption:load(source,'normalizedTimingOption'),dateInputValue:load(source,'dateInputValue'),timeInputValue:load(source,'timeInputValue'),
      getStoredUserToken:()=> 'test',customerApiFetch:async(path,token,options)=>{assert.equal(path,'/orders/1');assert.equal(options.method,'PATCH');submitted=options.body;return order;},
      VIcon:()=>null,GooglePlacePicker:()=>null,GoogleAddressInput:()=>null,AddressFields:()=>null};
    vm.runInNewContext(ts.transpileModule(functionCode(source,'OrderEditForm'),{fileName:'form.tsx',compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText+';this.Form=OrderEditForm;',context);
    const tree=context.Form({order,onSaved:v=>saved=v,onCancel(){}});
    function nodes(n){if(!n||typeof n!=='object')return [];return [n,...[n.props?.children].flat(Infinity).flatMap(nodes)];}
    const all=nodes(tree);assert.equal(all.find(n=>n.type==='button'&&n.props['aria-pressed']).props.children, timingOption==='ASAP'?'Якнайшвидше':timingOption==='WITHIN_1_HOUR'?'До 1 год':'Запланувати');
    const values=new Map([['pickupLocation','A'],['dropoffLocation','B'],['cargoType','cargo']]);
    for(const n of all.filter(n=>n.type==='input'&&n.props.name&&n.props.defaultValue!=null))values.set(n.props.name,String(n.props.defaultValue));
    await tree.props.onSubmit({preventDefault(){},currentTarget:values});
    assert.ok(submitted);assert.equal(saved,order);assert.equal(submitted.get('timingOption'),timingOption);assert.equal(submitted.get('freeDate'),timingOption==='SCHEDULED'&&freeDate?null:'false');
    if(timingOption==='SCHEDULED') {
      assert.equal(submitted.get('loadFrom'),order.loadFrom);assert.equal(submitted.get('loadTo'),order.loadTo);
      assert.equal(submitted.get('unloadFrom'),order.unloadFrom);assert.equal(submitted.get('unloadTo'),order.unloadTo);
      if(freeDate)assert.equal(submitted.get('freeDateUntil'),order.freeDateUntil);
    }
  }
});
test('counter middleware admits both working roles and BOTH but excludes customer-only response creation', () => {
  const authorize=load(read('../../src/middlewares/auth.js'),'authorize',{isTestAccountPhone:()=>false});
  for(const role of ['CUSTOMER','DRIVER','BOTH']) {let allowed=false;authorize(['CUSTOMER','DRIVER'])({user:{role}},res(),()=>allowed=true);assert.equal(allowed,true);}
  let allowed=false;authorize(['DRIVER'])({user:{role:'CUSTOMER'}},res(),()=>allowed=true);assert.equal(allowed,false);
});
test('route timeout exposes an error and retry succeeds without stale distance', async () => {
  const source=read('../../mobile-app/src/useRouteDistance.js');let slots=[],index=0,effect,cleanup,deps,timer;const pending=[];
  const context={Number,JSON,AbortController,TypeError,
    setTimeout(fn){timer=fn;return 1;},clearTimeout(){},
    fetchRouteDistance:(p,d,signal)=>new Promise((resolve,reject)=>{pending.push(resolve);signal.addEventListener('abort',()=>reject(Object.assign(Error('timeout'),{name:'AbortError'})));}),
    useState(initial){const i=index++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>slots[i]=typeof v==='function'?v(slots[i]):v];},
    useEffect(fn,next){if(!deps||next.some((v,i)=>v!==deps[i])){cleanup?.();deps=next;effect=fn;}}
  };
  vm.runInNewContext(source.slice(source.indexOf('export function useRouteDistance')).replace('export ','')+';this.hook=useRouteDistance;',context);
  const p={lat:50,lon:30},d={lat:51,lon:31};
  function render(){index=0;const result=context.hook(p,d);if(effect){const fn=effect;effect=null;cleanup=fn();}return result;}
  render();timer();await new Promise(setImmediate);let result=render();assert.match(result.error,/Час очікування/);assert.equal(result.distance,null);
  result.retry();render();pending.at(-1)(25);await new Promise(setImmediate);assert.equal(render().distance,25);cleanup?.();
});
