import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {createCommerceMcpServer} from './mcp-server.js';
import {restaurants,eta} from './catalogue.js';
import {allergenNames,cartConflict} from './public/food-rules.js';
import {commerceApi,runCommerceTool} from './commerce-tools.js';
import {findMeals,rankNamedMeals} from './public/planner.js';
const carts=new Map(), orders=new Map(), profiles=new Map(), previews=new Map(), users=new Map(), tokens=new Map(), groupOrders=new Map();
function hashPassword(password,salt=randomBytes(16).toString('hex')){
 return {salt,passwordHash:scryptSync(String(password),salt,64).toString('hex')};
}
function verifyPassword(password,salt,expectedHash){
 const actual=scryptSync(String(password),salt,64);
 const expected=Buffer.from(expectedHash,'hex');
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
function safeUser(u){const {passwordHash,salt,...rest}=u;return rest}
function extractBearer(req){
 const auth=String(req.headers['authorization']||'');
 return auth.startsWith('Bearer ')?auth.slice(7).trim():null;
}
function profile(session){return profiles.get(session)||{diet:'any',allergens:[],budget:null,address:'',city:''}}
let next=1;
const dataFile=process.env.TWIGGY_DATA_FILE;
if(dataFile&&fs.existsSync(dataFile)){
 const saved=JSON.parse(fs.readFileSync(dataFile,'utf8'));
 for(const [key,value] of saved.carts||[])carts.set(key,value);
 for(const [key,value] of saved.orders||[])orders.set(key,value);
 for(const [key,value] of saved.profiles||[])profiles.set(key,value);
 for(const [key,value] of saved.users||[])users.set(key,value);
 for(const [key,value] of saved.tokens||[])tokens.set(key,value);
 next=saved.next||1;
}
function persist(){
 if(!dataFile)return;
 fs.mkdirSync(path.dirname(path.resolve(dataFile)),{recursive:true});
 const temp=dataFile+'.tmp';
 fs.writeFileSync(temp,JSON.stringify({carts:[...carts],orders:[...orders],profiles:[...profiles],users:[...users],tokens:[...tokens],next}));
 fs.renameSync(temp,dataFile);
}
const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
function cart(session){if(!carts.has(session)) carts.set(session,[]);return carts.get(session)}
function status(o){return o.cancelled?'CANCELLED':stages[Math.min(4,Math.floor((Date.now()-o.created)/10000))]}
function reply(res,code,obj){res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))}
http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost'), p=url.pathname;
 if(p==='/mcp'){
  if(req.method!=='POST'){res.writeHead(405,{'Allow':'POST'});return res.end()}
  const bearer=extractBearer(req);
  if(!bearer||!tokens.has(bearer))return reply(res,401,{error:'Valid bearer token required for MCP'});
  const apiBase='http://127.0.0.1:'+req.socket.localPort;
  const mcp=createCommerceMcpServer(apiBase,bearer);
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.on('close',()=>{void transport.close();void mcp.close()});
  try{
   await mcp.connect(transport);
   await transport.handleRequest(req,res);
  }catch(e){
   if(!res.headersSent)reply(res,500,{error:e.message});
  }
  return;
 }
 if(p.startsWith('/api/')){
  let body={};try{let raw='';for await(const chunk of req) raw+=chunk; if(raw)body=JSON.parse(raw)}catch{return reply(res,400,{error:'Invalid JSON'})}
  if(p==='/api/eval/token'&&req.method==='POST'){
   const diet=body.diet||'any';
   if(!['any','veg','jain','eggetarian','nonveg'].includes(diet))return reply(res,400,{error:'Invalid diet'});
   const allergens=Array.isArray(body.allergens)?[...new Set(body.allergens.filter(a=>typeof a==='string'))]:[];
   const budget=body.budget===undefined||body.budget===null?null:Number(body.budget);
   if(!(budget===null||(Number.isFinite(budget)&&budget>0)))return reply(res,400,{error:'Invalid budget'});
   const city=typeof body.city==='string'?body.city:'';
   const userId='eval-'+randomUUID();
   const token='tw_'+randomBytes(24).toString('hex');
   const user={id:userId,email:userId+'@eval.local',name:'Eval User',address:'',city,diet,allergens,budget,eval:true};
   users.set(userId,user);
   tokens.set(token,userId);
   profiles.set('user:'+userId,{diet,allergens,budget,address:'',city});
   persist();
   return reply(res,200,{token});
  }
  if(p==='/api/auth/signup'&&req.method==='POST'){
   const email=String(body.email||'').trim().toLowerCase();
   const password=String(body.password||'');
   if(!email||!email.includes('@')||password.length<6)return reply(res,400,{error:'Valid email and password (min 6 chars) required'});
   if([...users.values()].some(u=>u.email===email))return reply(res,409,{error:'Email already registered'});
   const diet=['any','veg','jain','eggetarian','nonveg'].includes(body.diet)?body.diet:'any';
   const allergens=Array.isArray(body.allergens)?[...new Set(body.allergens.filter(a=>typeof a==='string'&&allergenNames.includes(a)))]:[];
   const budget=body.budget===undefined||body.budget===null?null:Number(body.budget);
   if(!(budget===null||(Number.isFinite(budget)&&budget>0)))return reply(res,400,{error:'Budget must be positive'});
   const userId=randomUUID();
   const {salt,passwordHash}=hashPassword(password);
   const user={id:userId,email,name:String(body.name||'').trim()||email.split('@')[0],passwordHash,salt,address:String(body.address||'').trim(),city:String(body.city||'').trim(),diet,allergens,budget};
   const token='tw_'+randomBytes(24).toString('hex');
   users.set(userId,user);
   tokens.set(token,userId);
   profiles.set('user:'+userId,{diet,allergens,budget,address:user.address,city:user.city});
   persist();
   return reply(res,200,{token,user:safeUser(user)});
  }
  if(p==='/api/auth/login'&&req.method==='POST'){
   const email=String(body.email||'').trim().toLowerCase();
   const password=String(body.password||'');
   const user=[...users.values()].find(u=>u.email===email&&!u.eval);
   if(!user||!verifyPassword(password,user.salt,user.passwordHash))return reply(res,401,{error:'Invalid email or password'});
   const token='tw_'+randomBytes(24).toString('hex');
   tokens.set(token,user.id);
   persist();
   return reply(res,200,{token,user:safeUser(user)});
  }
  const bearer=extractBearer(req);
  if(bearer&&!tokens.has(bearer))return reply(res,401,{error:'Invalid or expired token'});
  const authUserId=bearer?tokens.get(bearer):null;
  if(p==='/api/auth/me'&&req.method==='GET'){
   if(!authUserId)return reply(res,401,{error:'Authentication required'});
   return reply(res,200,{user:safeUser(users.get(authUserId))});
  }
  if(p==='/api/auth/logout'&&req.method==='POST'){
   if(bearer){tokens.delete(bearer);persist()}
   return reply(res,200,{ok:true});
  }
  const session=authUserId?'user:'+authUserId:String(req.headers['x-demo-session']||'demo');
  const c=cart(session), total=()=>c.reduce((s,x)=>s+x.price*x.quantity,0);
  if(p==='/api/genie/search'&&req.method==='POST'){
   res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-cache'});
   const event=data=>res.write(JSON.stringify(data)+'\n');
   try{
    event({type:'tool',name:'search_restaurants',state:'running'});
    const api=commerceApi('http://127.0.0.1:'+req.socket.localPort,bearer);
    const found=await runCommerceTool('search_restaurants',{city:body.city},api);
    event({type:'tool',name:'search_restaurants',state:'completed'});
    const ids=new Set(found.restaurants.map(r=>r.id)), saved=profile(session), prefs=body.preferences||{};
    const diet=saved.diet==='any'?prefs.diet:saved.diet;
    const budget=Math.min(prefs.budget??Infinity,saved.budget??Infinity);
    const matches=rankNamedMeals(findMeals(restaurants.filter(r=>ids.has(r.id)).map(r=>({...r,eta:eta(r)})),
      {...prefs,budget,minutes:prefs.minutes??Infinity,diet,allergens:saved.allergens}),body.terms||[]).slice(0,3);
    const quantity=body.quantity||1, high=matches.length&&quantity>1&&matches[0].d.price*quantity>2000;
    const message=high?'That quantity would cost ₹'+matches[0].d.price*quantity+', above ₹2,000. Would you like a smaller quantity?':
      matches.length?matches.map(({r,d},i)=>(i+1)+'. '+d.name+' at '+r.name+' (₹'+d.price+')').join(' · ')+'. Say “add 1” to choose'+(quantity>1?' with quantity '+quantity:'')+'.':
      'No exact match in the selected city. Would you like alternatives within your preferences?';
    event({type:'state',matches:high?[]:matches.map(({r,d})=>({restaurantId:r.id,dishId:d.id})),pending:!matches.length});
    const chars=Array.from(message);
    for(let i=0;i<chars.length;i+=24){event({type:'delta',text:chars.slice(i,i+24).join('')});await delay(12)}
    event({type:'done'});res.end();
   }catch(e){event({type:'error',message:e.message});res.end()}
   return;
  }
  if(p==='/api/genie/tool'&&req.method==='POST'){
   try{
    const api=commerceApi('http://127.0.0.1:'+req.socket.localPort,bearer);
    return reply(res,200,await runCommerceTool(body.name,body.args,api));
   }catch(e){return reply(res,400,{error:e.message})}
  }
  if(p==='/api/profile'&&req.method==='GET')return reply(res,200,profile(session));
  if(p==='/api/profile'&&req.method==='POST'){
   if(!['any','veg','jain','eggetarian','nonveg'].includes(body.diet)||
      !Array.isArray(body.allergens)||body.allergens.some(a=>typeof a!=='string'||!allergenNames.includes(a))||
      !(body.budget===null||(Number.isFinite(body.budget)&&body.budget>0)))
    return reply(res,400,{error:'Choose a valid diet, listed allergens and positive budget.'});
   const current=profile(session);
   const next={diet:body.diet,allergens:[...new Set(body.allergens)],budget:body.budget,address:typeof body.address==='string'?body.address.trim():current.address||'',city:typeof body.city==='string'?body.city.trim():current.city||''};
   const conflict=cartConflict(c,next);
   if(conflict)return reply(res,400,{error:'Current cart conflicts with these preferences. Clear or edit it first. '+conflict});
   profiles.set(session,next);
   if(authUserId&&users.has(authUserId))Object.assign(users.get(authUserId),next);
   persist();return reply(res,200,next);
  }
  if(p==='/api/group-orders'&&req.method==='POST'){
   const groupId=randomBytes(4).toString('hex');
   groupOrders.set(groupId,{id:groupId,created:Date.now(),items:[]});
   return reply(res,200,{groupId,sharePath:'/?group='+groupId});
  }
  if(/^\/api\/group-orders\/[a-f0-9]+$/.test(p)&&req.method==='GET'){
   const g=groupOrders.get(p.split('/')[3]);
   if(!g)return reply(res,404,{error:'Group order not found'});
   const total=g.items.reduce((s,x)=>s+x.price*x.quantity,0);
   return reply(res,200,{...g,total,count:g.items.reduce((s,x)=>s+x.quantity,0)});
  }
  if(/^\/api\/group-orders\/[a-f0-9]+\/items$/.test(p)&&req.method==='POST'){
   const g=groupOrders.get(p.split('/')[3]);
   if(!g)return reply(res,404,{error:'Group order not found'});
   const r=restaurants.find(r=>r.id===body.restaurantId),d=r?.dishes.find(d=>d.id===body.dishId);
   if(!r?.is_open||!d)return reply(res,400,{error:'Dish unavailable'});
   const qty=Number.isInteger(body.quantity)&&body.quantity>=1&&body.quantity<=20?body.quantity:1;
   const member=String(body.memberName||'Friend').trim().slice(0,40)||'Friend';
   g.items.push({member,restaurantId:r.id,restaurantName:r.name,dishId:d.id,name:d.name,price:d.price,quantity:qty});
   const total=g.items.reduce((s,x)=>s+x.price*x.quantity,0);
   return reply(res,200,{...g,total,count:g.items.reduce((s,x)=>s+x.quantity,0)});
  }
  if(p==='/api/restaurants'&&req.method==='GET'){
   const f=url.searchParams, city=f.get('city'), cuisine=f.get('cuisine'), diet=f.get('diet');
   const maxPrice=f.has('maxPrice')?Number(f.get('maxPrice')):Infinity;
   const minRating=Number(f.get('minRating')||0);
   const lat=Number(f.get('lat')),lng=Number(f.get('lng'));
   const address=f.has('lat')&&f.has('lng')&&Math.abs(lat)<=90&&Math.abs(lng)<=180?{lat,lng}:undefined;
   const results=restaurants.filter(r=>(!city||r.city===city)&&(!cuisine||r.cuisine.toLowerCase().includes(cuisine.toLowerCase()))&&r.rating>=minRating)
    .filter(r=>r.dishes.some(d=>d.price<=maxPrice&&(!diet||(diet==='jain'?d.jain_friendly:d.veg_type===diet))))
    .map(r=>({...r,eta:eta(r,address)}));
   return reply(res,200,results);
  }
  if(p==='/api/cart'&&req.method==='GET')return reply(res,200,{items:c,total:total()});
  if(p==='/api/cart'&&req.method==='POST'){
   const r=restaurants.find(r=>r.id===body.restaurantId),d=r?.dishes.find(d=>d.id===body.dishId);
   if(!r?.is_open||!d)return reply(res,400,{error:'Dish unavailable'});
   if(c.length&&c[0].restaurantId!==r.id)return reply(res,400,{error:'Clear your cart before changing restaurants'});
   const quantity=body.quantity??1;
   if(!Number.isInteger(quantity)||quantity<1||quantity>20)return reply(res,400,{error:'Quantity must be between 1 and 20'});
   const candidate=structuredClone(c), existing=candidate.find(x=>x.id===d.id);
   if(existing&&existing.quantity+quantity>20)return reply(res,400,{error:'Maximum quantity is 20'});
   if(existing)existing.quantity+=quantity;else candidate.push({...d,restaurantId:r.id,quantity});
   const conflict=cartConflict(candidate,profile(session));
   if(conflict)return reply(res,400,{error:conflict});
   const x=c.find(x=>x.id===d.id);if(x)x.quantity+=quantity;else c.push({...d,restaurantId:r.id,quantity});
   persist();
   return reply(res,200,{items:c,total:total()});
  }
  if(p==='/api/cart'&&req.method==='DELETE'){c.splice(0);persist();return reply(res,200,{items:c,total:0})}
  if(p==='/api/cart'&&req.method==='PATCH'){
   const index=c.findIndex(x=>x.id===body.dishId);
   if(index<0)return reply(res,404,{error:'Dish not in cart'});
   if(!Number.isInteger(body.quantity)||body.quantity<0||body.quantity>20)return reply(res,400,{error:'Quantity must be between 0 and 20'});
   const candidate=structuredClone(c);
   if(body.quantity===0)candidate.splice(index,1);else candidate[index].quantity=body.quantity;
   const conflict=cartConflict(candidate,profile(session));
   if(conflict)return reply(res,400,{error:conflict});
   if(body.quantity===0)c.splice(index,1);else c[index].quantity=body.quantity;
   persist();
   return reply(res,200,{items:c,total:total()});
  }
  if(p==='/api/order-history'&&req.method==='GET'){
   return reply(res,200,{orders:[...orders.values()].filter(o=>o.session===session&&!o.cancelled)
     .sort((a,b)=>b.created-a.created).map(o=>({...o,status:status(o)}))});
  }
  if(p==='/api/orders/preview'&&req.method==='POST'){
   if(!c.length)return reply(res,400,{error:'Cart is empty'});
   const conflict=cartConflict(c,profile(session));
   if(conflict)return reply(res,400,{error:conflict});
   const confirmationId=randomUUID(), expires=Date.now()+5*60*1000;
   for(const [id,preview] of previews)if(preview.expires<Date.now())previews.delete(id);
   previews.set(confirmationId,{session,expires,cart:JSON.stringify(c)});
   const items=c.map(x=>({...x,dishId:x.id,unitPrice:x.price,subtotal:x.price*x.quantity}));
   return reply(res,200,{confirmationId,expires,restaurantId:c[0].restaurantId,items,total:total(),currency:'INR',highTotal:total()>2000});
  }
  if(p==='/api/orders'&&req.method==='POST'){
   if(!c.length)return reply(res,400,{error:'Cart is empty'});
   const preview=previews.get(body.confirmationId);
   if(!preview||preview.session!==session||preview.expires<Date.now()||preview.cart!==JSON.stringify(c))
    return reply(res,400,{error:'Review the current cart again before ordering.'});
   const conflict=cartConflict(c,profile(session));
   if(conflict)return reply(res,400,{error:conflict});
   if(total()>2000&&body.confirmHighTotal!==true)return reply(res,400,{error:'Please confirm the total above ₹2,000.'});
   previews.delete(body.confirmationId);
   const o={id:next++,items:structuredClone(c),total:total(),created:Date.now(),session};orders.set(o.id,o);c.splice(0);persist();return reply(res,200,{...o,status:status(o)});
  }
  if(/^\/api\/orders\/\d+\/events$/.test(p)&&req.method==='GET'){
   const o=orders.get(Number(p.split('/')[3]));
   if(!o||o.session!==session)return reply(res,404,{error:'Order not found'});
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
   let last='';
   const emit=()=>{
    const current=status(o);
    if(current!==last){res.write('data: '+JSON.stringify({id:o.id,status:current})+'\n\n');last=current}
    if(['DELIVERED','CANCELLED'].includes(current)){clearInterval(timer);res.end()}
   };
   const timer=setInterval(emit,1000);
   res.on('close',()=>clearInterval(timer));emit();return;
  }
  if(p.startsWith('/api/orders/')&&req.method==='GET'){
   const o=orders.get(Number(p.split('/').at(-1)));return o&&o.session===session?reply(res,200,{...o,status:status(o)}):reply(res,404,{error:'Order not found'});
  }
  if(/^\/api\/orders\/\d+\/cancel$/.test(p)&&req.method==='POST'){
   const o=orders.get(Number(p.split('/')[3]));
   if(!o||o.session!==session)return reply(res,404,{error:'Order not found'});
   if(!['PLACED','ACCEPTED','PREPARING'].includes(status(o)))return reply(res,400,{error:'Order can no longer be cancelled'});
   o.cancelled=true;persist();return reply(res,200,{...o,status:status(o)});
  }
  return reply(res,404,{error:'Not found'});
 }
 const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/planner.js':['planner.js','text/javascript'],'/food-rules.js':['food-rules.js','text/javascript'],'/style.css':['style.css','text/css']};
 const file=files[p];if(!file){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':file[1]});fs.createReadStream(new URL('./public/'+file[0],import.meta.url)).pipe(res);
}).listen(process.env.PORT||3000,()=>console.log('Twiggy Genie at http://localhost:'+(process.env.PORT||3000)));


