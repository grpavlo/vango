const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./load-mobile-module.cjs');
const c=load('src/calendar.js');

test('місяць починається з понеділка і має повні тижні', () => {
  const weeks=c.buildMonthGrid(2026,11); // грудень 2026: 1-ше — вівторок
  assert.equal(weeks[0][0],null);
  assert.equal(weeks[0][1].getDate(),1);
  assert.ok(weeks.every(w=>w.length===7));
  assert.equal(weeks.flat().filter(Boolean).length,31);
  const feb=c.buildMonthGrid(2027,1); // лютий 2027 починається з понеділка
  assert.equal(feb[0][0].getDate(),1);
  assert.equal(feb.length,4);
});

test('перехід між місяцями через рік', () => {
  const next=c.shiftMonth(2026,11,1), prev=c.shiftMonth(2026,0,-1);
  assert.equal(next.year,2027); assert.equal(next.month,0);
  assert.equal(prev.year,2025); assert.equal(prev.month,11);
});

test('межі дат і збереження часу при виборі дня', () => {
  const min=new Date(2026,11,5,18,0), max=new Date(2026,11,10,9,0);
  assert.equal(c.isOutOfRange(new Date(2026,11,4),min,max),true);
  assert.equal(c.isOutOfRange(new Date(2026,11,5),min,max),false);
  assert.equal(c.isOutOfRange(new Date(2026,11,10,23),min,max),false);
  assert.equal(c.isOutOfRange(new Date(2026,11,11),min,max),true);
  const picked=c.withDate(new Date(2026,11,2,23,55),new Date(2026,11,7));
  assert.equal(picked.getDate(),7); assert.equal(picked.getHours(),23); assert.equal(picked.getMinutes(),55);
  const time=c.withTime(new Date(2026,11,2,9,0),18,30);
  assert.equal(time.getDate(),2); assert.equal(time.getHours(),18); assert.equal(time.getMinutes(),30);
  assert.equal(c.formatDayTitle(new Date(2026,11,2)),'2 грудня 2026');
});

test('циферблат: зовнішнє коло 12, 1…11, внутрішнє 00, 13…23', () => {
  const at = (dx, dy) => c.pointAngle(dx, dy);
  assert.equal(c.angleToHour(at(0, -1), false), 12);
  assert.equal(c.angleToHour(at(0, -1), true), 0);
  assert.equal(c.angleToHour(at(1, 0), false), 3);
  assert.equal(c.angleToHour(at(1, 0), true), 15);
  assert.equal(c.angleToHour(at(-1, 0), false), 9);
  assert.equal(c.angleToHour(at(-1, 0), true), 21);
  assert.equal(c.angleToHour(at(0, 1), true), 18);
  assert.equal(c.angleToMinute(at(1, 0)), 15);
  assert.equal(c.angleToMinute(at(0, -1)), 0);
  assert.equal(c.angleToMinute(at(-1, -0.0001)), 45);
  assert.equal(c.isInnerHour(0), true); assert.equal(c.isInnerHour(12), false); assert.equal(c.isInnerHour(13), true);
  const p = c.clockPoint(3, 100, 130);
  assert.ok(Math.abs(p.x - 230) < 1e-9); assert.ok(Math.abs(p.y - 130) < 1e-9);
  assert.equal(c.hourHandDegrees(15), 90); assert.equal(c.minuteHandDegrees(45), 270);
});
