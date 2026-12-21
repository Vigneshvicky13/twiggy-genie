import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3187'}});
try{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',c=>reject(Error('Server exited '+c)))});
 const base='http://localhost:3187/api/';
 const call=async(p,method='GET',body)=>{const r=await fetch(base+p,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return [r.status,await r.json()]};
 const [,rs]=await call('restaurants');assert.equal(rs.length,120);assert.equal(rs.reduce((n,r)=>n+r.dishes.length,0),3000);
 const r=rs.find(r=>r.is_open);const d=r.dishes[0];
 const [code,c]=await call('cart','POST',{restaurantId:r.id,dishId:d.id});assert.equal(code,200);assert.equal(c.total,d.price);
 const [,two]=await call('cart','PATCH',{dishId:d.id,quantity:2});assert.equal(two.total,d.price*2);
 const [,one]=await call('cart','PATCH',{dishId:d.id,quantity:1});assert.equal(one.total,d.price);
 const [,filtered]=await call('restaurants?city=Bengaluru&minRating=4');assert.ok(filtered.every(r=>r.city==='Bengaluru'&&r.rating>=4&&Number.isFinite(r.eta)));
 const [,preview]=await call('orders/preview','POST');
 const [noPreview]=await call('orders','POST');assert.equal(noPreview,400);
 await call('cart','PATCH',{dishId:d.id,quantity:2});
 const [changedCart]=await call('orders','POST',{confirmationId:preview.confirmationId});assert.equal(changedCart,400);
 await call('cart','PATCH',{dishId:d.id,quantity:1});
 const [,currentPreview]=await call('orders/preview','POST');
 const [,o]=await call('orders','POST',{confirmationId:currentPreview.confirmationId});assert.equal(o.status,'PLACED');
 const events=await fetch(base+'orders/'+o.id+'/events');
 const reader=events.body.getReader();const firstEvent=await reader.read();
 assert.ok(new TextDecoder().decode(firstEvent.value).includes('PLACED'));await reader.cancel();
 const [,history]=await call('order-history');assert.equal(history.orders[0].id,o.id);
 const [,tracked]=await call('orders/'+o.id);assert.equal(tracked.id,o.id);
 const [cancelCode,cancelled]=await call('orders/'+o.id+'/cancel','POST');assert.equal(cancelCode,200);assert.equal(cancelled.status,'CANCELLED');
 const [,afterCancel]=await call('orders/'+o.id);assert.equal(afterCancel.status,'CANCELLED');
 await call('profile','POST',{diet:'veg',allergens:[],budget:1000});
 const nonveg=r.dishes.find(d=>d.veg_type==='nonveg');
 if(nonveg){
   const [blocked]=await call('cart','POST',{restaurantId:r.id,dishId:nonveg.id});assert.equal(blocked,400);
 }
 const veg=r.dishes.find(d=>d.veg_type==='veg');
 await call('cart','POST',{restaurantId:r.id,dishId:veg.id});
 const [overBudget]=await call('cart','PATCH',{dishId:veg.id,quantity:20});assert.equal(overBudget,400);
 await call('cart','DELETE');
 const allergenRestaurant=rs.find(r=>r.is_open&&r.dishes.some(d=>d.allergens.includes('peanut')));
 const peanutDish=allergenRestaurant.dishes.find(d=>d.allergens.includes('peanut'));
 await call('profile','POST',{diet:'any',allergens:['peanut'],budget:null});
 const [allergenBlocked]=await call('cart','POST',{restaurantId:allergenRestaurant.id,dishId:peanutDish.id});assert.equal(allergenBlocked,400);
 await call('profile','POST',{diet:'any',allergens:[],budget:null});
 await call('cart','POST',{restaurantId:r.id,dishId:veg.id});
 await call('cart','PATCH',{dishId:veg.id,quantity:20});
 const [needsReview]=await call('orders','POST');assert.equal(needsReview,400);
 const [,highPreview]=await call('orders/preview','POST');
 const [highNeedsReview]=await call('orders','POST',{confirmationId:highPreview.confirmationId});assert.equal(highNeedsReview,400);
 const [confirmed]=await call('orders','POST',{confirmationId:highPreview.confirmationId,confirmHighTotal:true});assert.equal(confirmed,200);
 console.log('Catalogue, cart, order and tracking smoke tests passed');
}finally{server.kill()}
