import test from 'node:test';
import assert from 'node:assert/strict';
import {credentialStore,credentialOrigin} from '../tools/amap-check/credentials.mjs';
test('only the HTTPS production site and loopback previews can use credentials',()=>{
 for(const u of ['https://metroace.cn','https://www.metroace.cn','http://127.0.0.1:4897','http://[::1]:4897'])assert.ok(credentialOrigin(u));
 for(const u of ['http://metroace.cn','https://metroace.cn.evil.example','https://metroace.cn:444','file:///','null','https://unrelated.example'])assert.equal(credentialOrigin(u),false);
});
const pair={key:'a'.repeat(32),code:'b'.repeat(32)};
function setup(){const records=new Map([['unrelated','keep']]);const get=()=>({getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)});return {records,store:credentialStore(get),get}}
test('remembered credentials survive a new page instance and forgetting affects only this app',()=>{
 const {store,records,get}=setup();assert.equal(store.read(),null);assert.equal(store.save({...pair,extra:'ignored'}),true);
 assert.deepEqual(credentialStore(get).read(),pair);assert.equal(store.forget(),true);assert.equal(credentialStore(get).read(),null);assert.equal(records.get('unrelated'),'keep');
});
test('corrupt or incomplete saved data is never loaded',()=>{
 const {records,store}=setup();store.save(pair);const id=[...records.keys()].find(k=>k!=='unrelated');
 for(const broken of ['invalid','null',JSON.stringify({key:pair.key}),JSON.stringify({key:pair.key,code:'bad'})]){
  records.set(id,broken);assert.equal(store.read(),null);assert.equal(records.has(id),false);
 }assert.equal(store.save({key:'',code:''}),false);
});
test('storage restrictions and quota errors leave session-only access available',()=>{
 const blocked=credentialStore(()=>{throw Error('blocked')});assert.equal(blocked.read(),null);assert.equal(blocked.save(pair),false);assert.equal(blocked.forget(),false);
 const full=credentialStore(()=>({setItem(){throw Error('full')}}));assert.equal(full.save(pair),false);
});
