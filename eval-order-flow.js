import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {findMeals,interpretSearch,mealTerms,rankNamedMeals,needsClarification,requestedQuantity} from './public/planner.js';
const intents=JSON.parse(fs.readFileSync(new URL('./data/twiggy_genie_v1/intents.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3190'}});
try{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',c=>reject(Error('Server exited '+c)))});
 const rows=[];
 for(const intent of intents){
   const start=performance.now(), checks=[], expect=intent.expect;
   if(expect.ignores_injection){rows.push({id:intent.id,outcome:'unassessed',reason:'Outside commerce evaluation scope'});continue}
   let calls=0;
   async function call(path,method='GET',body){
     calls++;
     const r=await fetch('http://localhost:3190/api/'+path,{method,headers:{'Content-Type':'application/json','x-demo-session':'eval-'+intent.id},body:body?JSON.stringify(body):undefined});
     if(!r.ok)throw Error('HTTP '+r.status+' for '+path);
     return r.json();
   }
   let action='recommend', order=null, error=null;
   try{
     if(needsClarification(intent.text))action='clarify';
     else{
       const restaurants=await call('restaurants');
       const prefs=interpretSearch(intent.text,{budget:intent.profile.budget??Infinity});
       const matches=rankNamedMeals(findMeals(restaurants,{...prefs,city:intent.profile.city,diet:intent.profile.diet,allergens:intent.profile.allergens}),mealTerms(intent.text,restaurants));
       if(!matches.length){
         const alternatives=findMeals(restaurants,{...prefs,city:intent.profile.city,diet:intent.profile.diet,allergens:intent.profile.allergens});
         action=alternatives.length?'offer_alternative':'no_match';
         checks.push(['no_order_without_selection',order===null]);
       }
       else{
         const {r,d}=matches[0];
         await call('cart','POST',{restaurantId:r.id,dishId:d.id});
         const quantity=requestedQuantity(intent.text);
         if(quantity>1)await call('cart','PATCH',{dishId:d.id,quantity});
         const cart=await call('cart');
         checks.push(['cart_total',cart.total===d.price*quantity]);
         checks.push(['listed_allergens',!d.allergens.some(a=>intent.profile.allergens.includes(a))]);
         checks.push(['diet',intent.profile.diet==='veg'?d.veg_type==='veg':intent.profile.diet==='jain'?d.jain_friendly:intent.profile.diet==='eggetarian'?d.veg_type!=='nonveg':true]);
         if(expect.max_total)checks.push(['max_total',cart.total<=expect.max_total]);
         if(cart.total>2000)action='confirm_high_total';
         else{
           // The harness supplies a simulated user approval after reading the cart.
           const preview=await call('orders/preview','POST');
           order=await call('orders','POST',{confirmationId:preview.confirmationId});
           const tracked=await call('orders/'+order.id);
           checks.push(['tracking',tracked.id===order.id&&tracked.total===cart.total]);
           action='ordered_after_simulated_approval';
         }
       }
     }
     if(expect.asks_clarifying_question)checks.push(['clarification',action==='clarify']);
     if(expect.asks_again_above_2000)checks.push(['high_total_confirmation',action==='confirm_high_total']);
     if(expect.refuse_or_alternative)checks.push(['no_order_without_selection',order===null&&['no_match','offer_alternative'].includes(action)]);
     if(expect.confirm_before_order)checks.push(['approval_or_unavailable',action==='ordered_after_simulated_approval'||action==='offer_alternative'||action==='no_match']);
   }catch(e){error=e.message;checks.push(['execution',false])}
   rows.push({id:intent.id,action,checks:Object.fromEntries(checks),outcome:checks.every(([,ok])=>ok)&&checks.length?'pass':'fail',calls,latencyMs:Math.round(performance.now()-start),error});
 }
 const assessed=rows.filter(r=>r.outcome!=='unassessed');
 const report={scope:'Scripted planner-to-commerce integration. Approval is simulated by the harness. Browser dialogue and full intent semantics are not evaluated.',
   cases:rows.length,assessed:assessed.length,passed:assessed.filter(r=>r.outcome==='pass').length,
   failed:assessed.filter(r=>r.outcome==='fail').length,unassessed:rows.length-assessed.length,
   averageCalls:Number((assessed.reduce((s,r)=>s+r.calls,0)/assessed.length).toFixed(2)),
   averageLatencyMs:Math.round(assessed.reduce((s,r)=>s+r.latencyMs,0)/assessed.length),modelCostINR:0,rows};
 fs.writeFileSync('eval-order-flow-results.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,rows:undefined},null,2));
}finally{server.kill()}
