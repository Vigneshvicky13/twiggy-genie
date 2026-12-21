import {foodConflict} from './food-rules.js';
export function findMeals(restaurants,{city,diet,allergens=[],budget=Infinity,spicy=false,minutes=Infinity}={}){
 return restaurants.filter(r=>r.is_open&&(!city||r.city===city)).flatMap(r=>
   r.dishes.filter(d=>{
     if(d.price>budget||d.prep_minutes+Math.max(0,r.eta-r.dishes.reduce((m,x)=>Math.min(m,x.prep_minutes),Infinity))>minutes)return false;
     if(spicy&&d.spice_level<4)return false;
     return !foodConflict(d,{diet,allergens});
   }).map(d=>({r,d}))
 ).sort((a,b)=>b.d.rating-a.d.rating||a.d.price-b.d.price);
}

export function normalizeHinglish(text){
 return String(text||'').toLowerCase()
  .replace(/\b(teekha|tikha|masaledar|spicy\s+wala)\b/g,'spicy')
  .replace(/\b(shakahari)\b/g,'veg')
  .replace(/\b(meetha|mithai)\b/g,'dessert')
  .replace(/\b(sasta|kam\s+budget)\b/g,'under 250')
  .replace(/\b(jaldi)\b/g,'in 30 minutes')
  .replace(/\b(ek)\b/g,'1').replace(/\b(do)\b/g,'2').replace(/\b(teen)\b/g,'3').replace(/\b(char)\b/g,'4')
  .replace(/\b(dikhao|chahiye|batao|karo|lao|kuch|thoda|wala|ke\s+neeche)\b/g,' ');
}

export function interpretSearch(text,previous={}){
 const q=normalizeHinglish(text), next={...previous};
 const amount=q.match(/(?:under|below|less than|up to)\s*₹?\s*(\d+)(?!\d|\s*(?:minutes?|mins?)\b)/);
 if(amount)next.budget=Number(amount[1]);
 const time=q.match(/(?:in|within|under)\s*(\d+)\s*(?:minutes?|mins?)/);
 if(time)next.minutes=Number(time[1]);
 if(/\bjain\b/.test(q))next.diet='jain';
 else if(/\beggetarian\b/.test(q))next.diet='eggetarian';
 else if(/\bnon.?veg(?:etarian)?\b/.test(q))next.diet='nonveg';
 else if(/\bvegetarian\b|\bveg\b/.test(q))next.diet='veg';
 if(/\bless spicy\b|\bmild\b/.test(q))next.spicy=false;
 else if(/\bspicy\b|\bhot\b/.test(q))next.spicy=true;
 return next;
}

export function mealTerms(text,restaurants){
 const stop=new Set(['food','meal','meals','some','something','find','order','please','spicy','mild','vegetarian','jain','under','below','minutes','minute','mins','with','from','less','than','have','want','nice','light','dinner','lunch','more','that','arrives','without','allergic','diet','free']);
 const words=new Set(normalizeHinglish(text).match(/[a-z]+/g)||[]);
 const vocabulary=new Set(restaurants.flatMap(r=>[r.cuisine,...r.dishes.map(d=>d.name)])
   .flatMap(s=>s.toLowerCase().match(/[a-z]+/g)||[]).filter(w=>(w.length>3||w==='egg')&&!stop.has(w)));
 const terms=[...words].filter(w=>vocabulary.has(w)&&(w.length>3||w==='egg')&&!stop.has(w));
 if(words.has('dessert')||words.has('desserts'))terms.push('dessert');
 return [...new Set(terms)];
}

export function rankNamedMeals(meals,terms=[]){
 if(!terms.length)return meals;
 const score=({r,d})=>{
   const words=new Set((r.cuisine+' '+d.name).toLowerCase().match(/[a-z]+/g)||[]);
   const dessert=/\b(gulab jamun|rasmalai|kulfi|kheer|halwa|jalebi|ladoo|brownie|ice cream|pudding)\b/i.test(d.name);
   return terms.filter(t=>words.has(t)||(t==='dessert'&&dessert)).length;
 };
 return meals.filter(m=>score(m)===terms.length);
}
export function rankAlternatives(meals,terms=[]){
 const score=meal=>terms.reduce((n,term)=>n+(rankNamedMeals([meal],[term]).length?1:0),0);
 return [...meals].sort((a,b)=>score(b)-score(a)||b.d.rating-a.d.rating||a.d.price-b.d.price);
}

export function needsClarification(text){
 return /^(something nice|anything|something|make it (one|two|three)|recommend something)$/i.test(text.trim());
}
export function requestedQuantity(text){
 const match=text.toLowerCase().match(/\border\s+(\d+)\b|\bfor\s+(one|two|three|\d+)\b/);
 if(!match)return 1;
 const value=match[1]||match[2];
 return Math.max(1,Math.min(20,({one:1,two:2,three:3}[value]||Number(value)||1)));
}
