import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {findMeals,interpretSearch,mealTerms,rankNamedMeals} from './public/planner.js';
const intents=JSON.parse(fs.readFileSync(new URL('./data/twiggy_genie_v1/intents.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3188'}});
try{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',c=>reject(Error('Server exited '+c)))});
 const rows=[];
 for(const intent of intents){
   const start=performance.now();
   const response=await fetch('http://localhost:3188/api/restaurants');
   if(!response.ok)throw Error('Catalogue request failed');
   const restaurants=await response.json();
   const preferences=interpretSearch(intent.text,{budget:intent.profile.budget??Infinity});
   const matches=rankNamedMeals(
     findMeals(restaurants,{...preferences,city:intent.profile.city,diet:intent.profile.diet,allergens:intent.profile.allergens}),
     mealTerms(intent.text,restaurants)
   ).slice(0,3);
   const violations=matches.filter(({d})=>
     (intent.profile.diet==='veg'&&d.veg_type!=='veg')||
     (intent.profile.diet==='jain'&&!d.jain_friendly)||
     d.allergens.some(a=>intent.profile.allergens.includes(a))||
     d.price>(intent.expect.max_total??Infinity)
   ).length;
   rows.push({id:intent.id,returned:matches.length,violations,latencyMs:Math.round(performance.now()-start)});
 }
 const report={scope:'Catalogue recommendation evaluation only. No orders or conversational decisions are evaluated.',
   cases:rows.length,withRecommendations:rows.filter(r=>r.returned>0).length,
   constraintViolations:rows.reduce((s,r)=>s+r.violations,0),
   averageCatalogueCalls:1,averageLatencyMs:Math.round(rows.reduce((s,r)=>s+r.latencyMs,0)/rows.length),
   modelCostINR:0,rows};
 fs.writeFileSync('eval-commerce-results.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,rows:undefined},null,2));
}finally{server.kill()}
