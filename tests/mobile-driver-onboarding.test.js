const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./load-mobile-module.cjs');
const React=require('../mobile-app/node_modules/react');

const onboarding=load('src/driverOnboarding.js');
const {shouldShowDriverOnboarding}=onboarding;

function elements(node,result=[]) {
  if(Array.isArray(node)) node.forEach(child=>elements(child,result));
  else if(node&&typeof node==='object'&&node.props){result.push(node);elements(node.props.children,result)}
  return result;
}
const text=node=>{
  const c=node.props.children;
  if(typeof c==='string') return c;
  return Array.isArray(c)?c.map(x=>typeof x==='string'?x:x&&x.props?text(x):'').join(''):(c&&c.props?text(c):'');
};

test('onboarding is shown only to a driver on Main after the profile step with a known unseen flag',()=>{
  const base={token:'t',loading:false,role:'DRIVER',needsProfileSetup:false,driverOnboardingSeen:false,pending:false,focused:true};
  assert.equal(shouldShowDriverOnboarding(base),true);
  assert.equal(shouldShowDriverOnboarding({...base,focused:undefined}),true);
  for(const change of [
    {token:null},{loading:true},{focused:false},
    {role:'CUSTOMER'},{role:null},{role:'BOTH'},{role:'DISPATCHER'},{role:'ADMIN'},
    {needsProfileSetup:true},
    {driverOnboardingSeen:true},{driverOnboardingSeen:null},{driverOnboardingSeen:undefined},
    {pending:true},{pending:null},
  ]) assert.equal(shouldShowDriverOnboarding({...base,...change}),false,JSON.stringify(change));
  assert.equal(onboarding.driverOnboardingPendingKey(42),'driverOnboardingPending:42');
  assert.equal(onboarding.readDriverOnboardingSeen({driverOnboardingSeen:false}),false);
  assert.equal(onboarding.readDriverOnboardingSeen({}),null);
});

function authHarness({me={},roleResult={},failOnboarding=false}={}) {
  const states=[],refs=[],items=new Map(),calls=[];
  let index=0,refIndex=0;
  const hooks={...React,useState:initial=>{
    const i=index++; if(!(i in states)) states[i]=initial;
    return [states[i],value=>{states[i]=typeof value==='function'?value(states[i]):value}];
  },useRef:initial=>{const i=refIndex++;return refs[i]||(refs[i]={current:initial})},useCallback:fn=>fn,useEffect:()=>{}};
  const storage={async setItem(k,v){items.set(k,v)},async getItem(k){return items.has(k)?items.get(k):null},
    async multiRemove(keys){keys.forEach(k=>items.delete(k))},async removeItem(k){items.delete(k)}};
  const flow={getState:()=>null,dismissBlocked(){}};
  const module=load('src/AuthContext.js',{
    react:hooks,'./personalStorage':{__esModule:true,default:storage,pausePersonalStorage(){}},
    '@react-native-async-storage/async-storage':storage,
    './accountDeletionFlow':{createAccountDeletionFlow:()=>flow,isDeletionLocked:()=>false},
    './accountDeletionApi':{},'./clearPersonalData':{},'./callbackRegistry':{clearCallbacks(){}},
    './notifications':{},'./notificationCenter':{async setNotificationCenterUser(){},pauseNotificationStorage(){}},
    './driverOnboarding':onboarding,
    './api':{async apiFetch(url,options={}){calls.push([url,options.method||'GET']);
      if(url==='/auth/driver-onboarding'){if(failOnboarding)throw Error('Offline');return {driverOnboardingSeen:true}}
      if(url==='/auth/role')return {role:'DRIVER',...roleResult};
      return {id:7,role:'BOTH',...me}},isAccountSessionUnavailable:()=>false},
  });
  const render=()=>{index=0;refIndex=0;return module.AuthProvider({children:null}).props.value};
  return {render,items,calls,setFailure:v=>{failOnboarding=v}};
}

test('auth context takes the flag from /auth/me and /auth/role; unknown stays hidden',async()=>{
  let h=authHarness({me:{driverOnboardingSeen:false}});
  await h.render().login('token','BOTH');
  assert.equal(h.render().driverOnboardingSeen,false);
  await h.render().selectRole('DRIVER',false);
  assert.equal(h.render().driverOnboardingSeen,false);

  h=authHarness({me:{driverOnboardingSeen:false},roleResult:{driverOnboardingSeen:true}});
  await h.render().login('token','BOTH');
  await h.render().selectRole('DRIVER',false);
  assert.equal(h.render().driverOnboardingSeen,true);

  h=authHarness(); // backend without the field
  await h.render().login('token','BOTH');
  assert.equal(h.render().driverOnboardingSeen,null);

  h=authHarness({me:{driverOnboardingSeen:false}});
  await h.render().login('token','BOTH');
  await h.render().logout();
  assert.equal(h.render().driverOnboardingSeen,null);
});

test('marking as seen closes at once, keeps a pending key offline and clears it after a successful save',async()=>{
  const h=authHarness({me:{driverOnboardingSeen:false},failOnboarding:true});
  await h.render().login('token','DRIVER');
  await h.render().markDriverOnboardingSeen();
  let auth=h.render();
  assert.equal(auth.driverOnboardingSeen,true);
  assert.equal(auth.driverOnboardingPending,true);
  assert.equal(h.items.get('driverOnboardingPending:7'),'1');
  assert.ok(h.calls.some(([url,method])=>url==='/auth/driver-onboarding'&&method==='PUT'));

  h.setFailure(false);
  await h.render().markDriverOnboardingSeen();
  auth=h.render();
  assert.equal(auth.driverOnboardingSeen,true);
  assert.equal(auth.driverOnboardingPending,false);
  assert.equal(h.items.has('driverOnboardingPending:7'),false);
});

function renderModal(props){
  const native={Modal:'Modal',Pressable:'Pressable',ScrollView:'ScrollView',Text:'Text',View:'View',
    StyleSheet:{create:s=>s,hairlineWidth:1}};
  const module=load('src/components/DriverOnboardingModal.js',{
    react:React,'react-native':native,
    'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:20,bottom:34,left:0,right:0})},
    './AppButton':'Button','./Colors':load('src/components/Colors.js'),
  });
  return module.default(props);
}

test('modal shows the exact copy, accessible actions, and Android back acts as «Пізніше»',()=>{
  let configured=0,later=0;
  const root=renderModal({visible:true,onConfigureFilter:()=>{configured++},onLater:()=>{later++}});
  const nodes=elements(root);
  const texts=nodes.filter(n=>n.type==='Text').map(text);
  for(const copy of ['VanGo','СТАРТУЄМО','Ми тільки починаємо!','Дякуємо, що приєдналися до VanGo!',
    'Зараз ми активно залучаємо замовників на платформу, тому на старті замовлення можуть з’являтися не одразу.',
    'Збережіть пошук і не пропустіть замовлення',
    'Налаштуйте фільтр під свої напрямки й збережіть пошук. Щойно з’явиться відповідне замовлення, ми надішлемо сповіщення, і ви зможете відгукнутися.',
    'Разом розвиваємо VanGo!','Пізніше']) assert.ok(texts.includes(copy),copy);
  assert.equal(nodes.find(n=>n.props.accessibilityRole==='header').props.children,'Ми тільки починаємо!');
  assert.ok(nodes.some(n=>n.props.accessibilityViewIsModal===true));

  // Actions are outside the ScrollView, so they never cover the text.
  const scroll=nodes.find(n=>n.type==='ScrollView');
  const inScroll=elements(scroll.props.children);
  assert.equal(inScroll.some(n=>n.type==='Button'||n.type==='Pressable'),false);
  assert.ok(inScroll.some(n=>n.type==='Text'&&text(n)==='Разом розвиваємо VanGo!'));

  const button=nodes.find(n=>n.type==='Button');
  assert.equal(button.props.title,'Налаштувати фільтр');
  assert.equal(button.props.accessibilityRole,'button');
  button.props.onPress();assert.equal(configured,1);
  const laterButton=nodes.find(n=>n.type==='Pressable');
  assert.equal(laterButton.props.accessibilityRole,'button');
  assert.equal(laterButton.props.accessibilityLabel,'Пізніше');
  laterButton.props.onPress();assert.equal(later,1);
  root.props.onRequestClose();assert.equal(later,2);
});

test('MainTabs buttons mark the flag and open the map with or without the filter',()=>{
  const calls=[],marks=[],states=[];
  let index=0;
  const hooks={...React,useState:initial=>{const i=index++;if(!(i in states))states[i]=initial;
    return [states[i],v=>{states[i]=v}]},useEffect:fn=>{fn()}};
  const module=load('src/screens/MainTabs.js',{
    react:hooks,'react-native':{InteractionManager:{runAfterInteractions:fn=>{fn();return {cancel(){}}}},StyleSheet:{create:s=>s},View:'View'},
    '@react-navigation/bottom-tabs':{createBottomTabNavigator:()=>({Navigator:'Tabs',Screen:'Tab'})},
    '@react-navigation/native':{useIsFocused:()=>true},'@expo/vector-icons':{Ionicons:'Icon'},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:24,left:0,right:0})},
    './AllOrdersScreen':'All','./CreateOrderScreen':'Create','./SettingsScreen':'Settings','./MyOrdersScreen':'MyOrders',
    '../components/Colors':load('src/components/Colors.js'),
    '../AuthContext':{useAuth:()=>({role:'DRIVER',token:'t',loading:false,needsProfileSetup:false,
      driverOnboardingSeen:false,driverOnboardingPending:false,markDriverOnboardingSeen:()=>marks.push(1)})},
    '../orderUpdates':{async getHasUnreadOrderUpdates(){return false},subscribeOrderUpdates:()=>()=>{}},
    '../components/DriverOnboardingModal':'Onboarding','../driverOnboarding':onboarding,
  },{setTimeout:fn=>{fn();return 0},clearTimeout(){},console:{log(){}}});
  const render=()=>{index=0;return elements(module.default({navigation:{navigate:(...args)=>calls.push(args)}}))};
  // Hidden on the first render (screen transition), presented once it settles.
  assert.equal(render().find(n=>n.type==='Onboarding').props.visible,false);
  const modal=render().find(n=>n.type==='Onboarding');
  assert.equal(modal.props.visible,true);
  modal.props.onConfigureFilter();
  modal.props.onLater();
  assert.equal(marks.length,2);
  assert.equal(calls.length,2);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),['Main',{screen:'All',params:{openFilters:true}}]);
  assert.equal(calls[1][1].screen,'All');
  assert.equal(calls[1][1].params,undefined);
});
