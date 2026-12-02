const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./load-mobile-module.cjs');

const {getOrderStatusView}=load('src/orderStatus.js');
const now=new Date('2026-12-01T12:00:00Z');
const view=(order,role)=>{const v=getOrderStatusView(order,role,now);return `${v.tone}:${v.label}`};

test('статус DELIVERED вимагає дії лише від замовника', () => {
  assert.equal(view({status:'DELIVERED'},'CUSTOMER'),'action:Підтвердьте доставку');
  assert.equal(view({status:'DELIVERED'},'DRIVER'),'progress:Чекаємо підтвердження');
});

test('етапи перевезення мають однакові назви для обох ролей', () => {
  for (const role of ['CUSTOMER','DRIVER']) {
    assert.equal(view({status:'ACCEPTED'},role),'progress:Водій в дорозі');
    assert.equal(view({status:'IN_PROGRESS'},role),'progress:Вантаж у водія');
    assert.equal(view({status:'COMPLETED'},role),'done:Виконано');
    assert.equal(view({status:'CANCELLED'},role),'danger:Скасовано');
  }
});

test('створене замовлення з відгуками або резервом чекає рішення замовника', () => {
  assert.equal(view({status:'CREATED'},'CUSTOMER'),'neutral:Шукаємо водія');
  assert.equal(view({status:'CREATED',responseCount:2},'CUSTOMER'),'action:Очікує вашого рішення');
  assert.equal(view({status:'CREATED',reservedBy:5,reservedUntil:'2026-12-01T13:00:00Z'},'CUSTOMER'),'action:Очікує вашого рішення');
  assert.equal(view({status:'CREATED',reservedBy:5,reservedUntil:'2026-12-01T11:00:00Z'},'CUSTOMER'),'neutral:Шукаємо водія');
  assert.equal(view({status:'PENDING'},'CUSTOMER'),'action:Очікує вашого рішення');
  assert.equal(view({status:'PENDING'},'DRIVER'),'neutral:Очікує рішення замовника');
});

test('зустрічна ціна замовника чекає рішення водія', () => {
  assert.equal(view({status:'CREATED',myResponseStatus:'COUNTER_OFFERED'},'DRIVER'),'action:Очікує вашого рішення');
  assert.equal(view({status:'CREATED',myResponseStatus:'PENDING_CONFIRM'},'DRIVER'),'neutral:Очікує рішення замовника');
  assert.equal(view({status:'CREATED',myResponseStatus:'RESPONDED'},'DRIVER'),'action:Зателефонуйте замовнику');
  assert.equal(view({status:'CREATED',myResponseStatus:'CALL_MADE'},'DRIVER'),'action:Вкажіть результат розмови');
  assert.equal(view({status:'CREATED',myResponseStatus:'DISCUSSING'},'DRIVER'),'neutral:Обговорюється');
});

test('смуга етапів показує пройдені кроки лише після вибору водія', () => {
  const {getOrderStageIndex}=load('src/components/OrderStageProgress.js',{
    react:{},'react-native':{View:'View',Text:'Text',StyleSheet:{create:s=>s}},
    './Colors':{colors:{green:'#16a34a'}},
  });
  assert.equal(getOrderStageIndex('CREATED'),0);
  assert.equal(getOrderStageIndex('PENDING'),0);
  assert.equal(getOrderStageIndex('ACCEPTED'),2);
  assert.equal(getOrderStageIndex('IN_PROGRESS'),3);
  assert.equal(getOrderStageIndex('DELIVERED'),4);
  assert.equal(getOrderStageIndex('COMPLETED'),4);
});
