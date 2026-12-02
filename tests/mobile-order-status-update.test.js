const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./load-mobile-module.cjs');

const calls=[];
const m=load('src/orderStatusUpdate.js',{'./api':{apiFetch:async(path,options)=>{calls.push([path,options]);return {id:1};}}});

test('статус без фото надсилається як JSON', async () => {
  calls.length=0;
  await m.patchOrderStatus({id:7,status:'IN_PROGRESS',photoUris:[],token:'t'});
  assert.equal(calls[0][0],'/orders/7/status');
  assert.equal(calls[0][1].method,'PATCH');
  assert.equal(calls[0][1].body,JSON.stringify({status:'IN_PROGRESS'}));
});

test('одне фото йде як statusPhoto, кілька — як statusPhotos', () => {
  const one=m.buildStatusBody('DELIVERED',['file:///a/1.jpg']);
  assert.equal(one.get('status'),'DELIVERED');
  assert.ok(one.get('statusPhoto'));
  const many=m.buildStatusBody('DELIVERED',['file:///a/1.jpg','file:///a/2.png']);
  assert.equal(many.getAll('statusPhotos').length,2);
});
