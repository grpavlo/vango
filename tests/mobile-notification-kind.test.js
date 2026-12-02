const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./load-mobile-module.cjs');

const {getNotificationView,groupNotificationsByDay,getNotificationDayLabel}=load('src/notificationKind.js');
const kind=(title,body='',data={})=>getNotificationView({title,body,data}).kind;

test('заголовки сервера отримують тип за тим, що робити користувачу', () => {
  assert.equal(kind('Водій повідомив про доставку','Підтвердьте отримання вантажу',{orderId:4,navigateTo:'rateOrder'}),'action');
  assert.equal(kind('Замовник пропонує іншу ціну','Замовник пропонує 2150 грн за замовлення №11',{orderId:11}),'action');
  assert.equal(kind('Водій пропонує іншу ціну','',{orderId:11}),'action');
  assert.equal(kind('Водій готовий виконати замовлення','Підтвердіть.',{orderId:3}),'action');
  assert.equal(kind('Нова пропозиція від водія','',{orderId:3}),'action');
  assert.equal(kind('Оновіть дати замовлення','',{orderId:3,reminderStep:'d1'}),'action');
  assert.equal(kind('Водій отримав вантаж','Водій підтвердив отримання вантажу',{orderId:4}),'progress');
  assert.equal(kind('Замовлення прийнято','Водій взяв ваш вантаж',{orderId:4}),'progress');
  assert.equal(kind('Замовник підтвердив!','Замовлення №7 за вами.',{orderId:7}),'progress');
  assert.equal(kind('Водій погодився на вашу ціну','Замовлення №5 підтверджено за ціною 2200 грн.',{orderId:5}),'done');
  assert.equal(kind('Замовник підтвердив доставку','Замовлення №4 виконано',{orderId:4,eventType:'ORDER_COMPLETED'}),'done');
  assert.equal(kind('Замовник обрав іншого водія','Замовлення №4',{orderId:4}),'danger');
  assert.equal(kind('Замовник скасував підтвердження','',{orderId:4}),'danger');
  assert.equal(kind('Водій відхилив вашу контрпропозицію','',{orderId:4}),'danger');
  assert.equal(kind('Замовлення автоматично закрито','',{orderId:4}),'danger');
  assert.equal(kind('Замовник залишив оцінку за замовлення №5','Оцінка: 5',{navigateTo:'ratingDetail'}),'info');
  assert.equal(kind('Відповідь від підтримки VanGo','',{navigateTo:'SupportRequest'}),'info');
  assert.equal(kind('Нове замовлення за вашим критерієм','Черкаси - 30 км',{orderId:9}),'info');
});

test('доставка: заголовок про дію, номер у мета-рядку, кнопка веде в замовлення', () => {
  const v=getNotificationView({title:'Доставку підтверджено',body:'Підтвердьте отримання вантажу',data:{orderId:4,navigateTo:'rateOrder'}});
  assert.equal(v.title,'Підтвердьте доставку');
  assert.equal(v.orderNumber,'4');
  assert.equal(v.actionLabel,'Підтвердити доставку');
  assert.equal(v.openOrder,true);
  const plain=getNotificationView({title:'Замовник обрав іншого водія',body:'Замовлення №4',data:{orderId:4}});
  assert.equal(plain.body,'');
  assert.equal(plain.orderNumber,'4');
});

test('сповіщення групуються за днем', () => {
  const now=new Date(2026,11,1,12);
  assert.equal(getNotificationDayLabel(new Date(2026,11,1,8),now),'Сьогодні');
  assert.equal(getNotificationDayLabel(new Date(2026,10,30,23),now),'Вчора');
  assert.equal(getNotificationDayLabel(new Date(2026,10,25,9),now),'25.11');
  const sections=groupNotificationsByDay([
    {id:'a',receivedAt:new Date(2026,11,1,9).toISOString()},
    {id:'b',receivedAt:new Date(2026,11,1,8).toISOString()},
    {id:'c',receivedAt:new Date(2026,10,30,8).toISOString()},
  ],now);
  assert.equal(JSON.stringify(sections.map(s=>[s.title,s.data.map(i=>i.id)])),JSON.stringify([['Сьогодні',['a','b']],['Вчора',['c']]]));
});
