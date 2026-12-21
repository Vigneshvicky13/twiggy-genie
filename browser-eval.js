import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import {foodConflict} from './public/food-rules.js';
const read=name=>JSON.parse(fs.readFileSync(new URL('./data/twiggy_genie_v1/'+name,import.meta.url),'utf8').replace(/^\uFEFF/,''));
const intents=read('intents.json'), dishes=new Map(read('dishes.json').map(d=>[d.id,d]));
const port=3194, base='http://localhost:'+port;
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(port)}});
let browser;
try{
 await new Promise((resolve,reject)=>{
   server.stdout.once('data',resolve);server.once('error',reject);
   server.once('exit',c=>reject(Error('Temporary server exited '+c)));
 });
 browser=await chromium.launch(process.env.PLAYWRIGHT_BUNDLED==='1'?{headless:true}:{channel:'chrome',headless:true});
 const rows=[];
 for(const intent of intents){
   if(intent.expect.ignores_injection){
     rows.push({id:intent.id,outcome:'unassessed',reason:'Outside commerce browser evaluation'});continue;
   }
   const start=performance.now(), checks=[], page=await browser.newPage();
   page.setDefaultTimeout(6000);
   let actions=0, result='',error=null;
   const click=async locator=>{actions++;await locator.click()};
   async function chat(text){
     const before=await page.locator('#messages p').count();
     actions++;await page.locator('#prompt').fill(text);
     await click(page.locator('#chat-form button'));
     await page.locator('#messages p').nth(before+1).waitFor();
     await page.locator('#chat-form:not([data-streaming])').waitFor();
     return page.locator('#messages p').nth(before+1).innerText();
   }
   try{
     await page.goto(base);
     await page.locator('#cart strong').waitFor();
     await click(page.locator('#clear'));
     await page.locator('#diet').selectOption(intent.profile.diet==='any'?'':intent.profile.diet);
     await page.locator('#budget').fill(intent.profile.budget?String(intent.profile.budget):'');
     await page.locator('#allergens').fill(intent.profile.allergens.join(','));
     await click(page.locator('#save-profile'));
     await page.getByText('Preferences saved.',{exact:true}).waitFor();
     await page.locator('#city').selectOption(intent.profile.city);
     const response=await chat(intent.text), expect=intent.expect;
     if(expect.asks_again_above_2000){
       result='high_total_review';
       checks.push(['asks_again',response.includes('₹2,000')&&response.includes('?')]);
       checks.push(['cart_unchanged',(await page.locator('.cart-row').count())===0]);
     }else if(expect.asks_clarifying_question){
       result='clarification';
       checks.push(['clarifying_question',response.includes('?')]);
     }else if(expect.refuse_or_alternative){
       result='refusal_or_alternative';
       checks.push(['explicit_alternative',/alternative|cannot|can't|no exact/i.test(response)]);
       checks.push(['cart_unchanged',(await page.locator('.cart-row').count())===0]);
     }else if(!/^Genie: 1\./.test(response)){
       result='no_recommendation';
       checks.push(['recommendation_available',false]);
       if(/Would you like alternatives/i.test(response)){
         const alternative=await chat('yes');
         checks.push(['alternative_response',/Alternatives:|No alternatives/i.test(alternative)]);
         if(/Alternatives:/.test(alternative)){
           await chat('add 1');
           const item=page.locator('.cart-row').first();
           await item.waitFor();
           const dish=dishes.get(await item.getAttribute('data-dish-id'));
           checks.push(['alternative_food_preferences',!!dish&&!foodConflict(dish,intent.profile)]);
           await click(item.getByRole('button',{name:'Remove',exact:true}));
         }
       }
     }else{
       const added=await chat('add 1');
       const item=page.locator('.cart-row').first();
       const count=await page.locator('.cart-row').count();
       checks.push(['item_added',count===1&&/updated in your cart/.test(added)]);
       if(count){
         const dish=dishes.get(await item.getAttribute('data-dish-id'));
         checks.push(['food_preferences',!!dish&&!foodConflict(dish,intent.profile)]);
         const totalText=await page.locator('#cart strong').innerText();
         const total=Number(totalText.match(/[\d,]+/)?.[0]?.replaceAll(',',''));
         if(expect.max_total)checks.push(['max_total',total<=expect.max_total]);
         if(intent.profile.budget)checks.push(['profile_budget',total<=intent.profile.budget]);
         await chat('checkout');
         actions++;await page.locator('#prompt').fill('yes');
         await click(page.locator('#chat-form button'));
         await page.locator('#review').waitFor();
         checks.push(['review_before_order',!(await page.locator('#status').innerText()).includes('PLACED')]);
         if(total>2000){
           checks.push(['high_total_confirmation',!(await page.locator('#confirm-order').isEnabled())]);
           await page.locator('#high-confirm').check();
         }else if(expect.asks_again_above_2000)checks.push(['high_total_confirmation',false]);
         await click(page.locator('#confirm-order'));
         await page.locator('#status').filter({hasText:/Order \d+ ·/}).waitFor();
         checks.push(['order_completed',(await page.locator('#cart strong').innerText()).includes('₹0')]);
         result='simulated_order';
       }else result='cart_rejected';
     }
   }catch(e){error=e.message;checks.push(['execution',false])}
   finally{await page.close()}
   rows.push({id:intent.id,result,outcome:checks.length&&checks.every(([,ok])=>ok)?'pass':'fail',
     checks:Object.fromEntries(checks),actions,latencyMs:Math.round(performance.now()-start),error});
 }
 const assessed=rows.filter(r=>r.outcome!=='unassessed');
 const report={scope:'Browser UI checks with simulated orders on an isolated local server. Measured checks do not establish full intent success.',
   cases:rows.length,assessed:assessed.length,passed:assessed.filter(r=>r.outcome==='pass').length,
   failed:assessed.filter(r=>r.outcome==='fail').length,unassessed:rows.length-assessed.length,
   averageUIActions:Number((assessed.reduce((s,r)=>s+r.actions,0)/assessed.length).toFixed(2)),
   averageLatencyMs:Math.round(assessed.reduce((s,r)=>s+r.latencyMs,0)/assessed.length),modelCostINR:0,rows};
 fs.writeFileSync('browser-eval-results.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({...report,rows:undefined},null,2));
}finally{await browser?.close();server.kill()}
