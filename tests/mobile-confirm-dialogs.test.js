const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./load-mobile-module.cjs');

const dialogs=load('src/orderDialogs.js',{'./format':load('src/format.js')});

function loadDialog(calls) {
  return load('src/components/ConfirmDialog.js',{
    react:{useCallback:f=>f,useEffect(){},useRef:v=>({current:v}),useState:v=>[v,()=>{}]},
    'react-native':{Alert:{alert:(...args)=>calls.push(args)},Modal:'Modal',Platform:{OS:'android'},Pressable:'Pressable',StyleSheet:{create:s=>s},Text:'Text',View:'View'},
    '@expo/vector-icons':{Ionicons:'Ionicons'},
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({bottom:0})},
    './Colors':{colors:{green:'#16a34a',danger:'#c62828'}},
  });
}

test('кожне підтвердження називає дію і номер замовлення', () => {
  for (const [name, make] of Object.entries(dialogs)) {
    const d=make(42);
    assert.match(`${d.title} ${d.message}`, /№ 42/, name);
    assert.ok(d.title.endsWith('?'), name);
    assert.notEqual(d.confirmLabel.toUpperCase(), 'OK', name);
    assert.ok(d.message.length > 0, name);
  }
});

test('незворотні дії мають червону кнопку', () => {
  assert.equal(dialogs.deleteOrderDialog(1).destructive, true);
  assert.equal(dialogs.cancelDriverDialog(1).destructive, true);
  assert.equal(dialogs.rejectCounterOfferDialog(1).destructive, true);
  assert.ok(!dialogs.receivedDialog(1).destructive);
  assert.equal(dialogs.deleteOrderDialog(8).title, 'Видалити замовлення № 8?');
  assert.equal(dialogs.deleteOrderDialog(8).confirmLabel, 'Видалити');
});

test('без змонтованого хоста діалог показує системне вікно з тими самими текстами', async () => {
  const calls=[];
  const {confirmDialog}=loadDialog(calls);
  const pending=confirmDialog(dialogs.deleteOrderDialog(8));
  const [title,message,buttons]=calls[0];
  assert.equal(title,'Видалити замовлення № 8?');
  assert.match(message,/Відновити замовлення не можна/);
  assert.equal(JSON.stringify(buttons.map(b=>[b.text,b.style])),JSON.stringify([['Залишити','cancel'],['Видалити','destructive']]));
  buttons[1].onPress();
  assert.equal(await pending,true);
});

test('вибір джерела фото повертає значення варіанта або null при скасуванні', async () => {
  const calls=[];
  const {chooseDialog}=loadDialog(calls);
  const options=[{label:'Зробити фото',value:'camera'},{label:'Вибрати з галереї',value:'library'}];
  const picked=chooseDialog({title:'Додати фото',options});
  calls[0][2][1].onPress();
  assert.equal(await picked,'library');
  const cancelled=chooseDialog({title:'Додати фото',options});
  calls[1][2][2].onPress();
  assert.equal(await cancelled,null);
});

test('діалоги показують номер замовлення, а не внутрішній id', () => {
  assert.equal(dialogs.receivedDialog({id: 87, orderNumber: 1042}).title, 'Ви отримали вантаж за замовленням № 1042?');
  assert.equal(dialogs.deleteOrderDialog({id: 87}).title, 'Видалити замовлення № 87?');
  assert.equal(dialogs.deliveredDialog(15).title.includes('№ 15'), true);
});
