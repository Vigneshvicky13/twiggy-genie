import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'twiggy-test-'));
let server;
async function start(){
 server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3197',TWIGGY_DATA_FILE:path.join(dir,'data.json')}});
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',c=>reject(Error('Server exited '+c)))});
}
async function stop(){if(server&&server.exitCode===null){server.kill();await once(server,'exit')}}
async function api(p,method='GET',body){
 const r=await fetch('http://127.0.0.1:3197/api/'+p,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=await r.json();if(!r.ok)throw Error(data.error);return data;
}
try{
 await start();
 await api('profile','POST',{diet:'veg',allergens:['peanut'],budget:1000});
 const restaurants=await api('restaurants');
 const r=restaurants.find(r=>r.is_open&&r.dishes.some(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&d.price<=1000&&!/peanut/i.test(d.name)));
 const d=r.dishes.find(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')&&d.price<=1000&&!/peanut/i.test(d.name));
 await api('cart','POST',{restaurantId:r.id,dishId:d.id});
 const preview=await api('orders/preview','POST');
 const order=await api('orders','POST',{confirmationId:preview.confirmationId});
 await stop();await start();
 assert.equal((await api('profile')).diet,'veg');
 assert.equal((await api('order-history')).orders[0].id,order.id);
 console.log('Local persistence restart check passed');
}finally{await stop();fs.rmSync(dir,{recursive:true,force:true})}
