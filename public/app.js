import {findMeals,interpretSearch,mealTerms,rankNamedMeals,rankAlternatives,needsClarification,requestedQuantity} from './planner.js';
const $=id=>document.getElementById(id);
let restaurants=[];
let authToken=localStorage.getItem('twiggy_token')||'', authMode='login';
function authHeaders(){const h={'Content-Type':'application/json'};if(authToken)h['Authorization']='Bearer '+authToken;return h}
async function api(path,method='GET',body){const r=await fetch('/api/'+path,{method,headers:authHeaders(),body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.error);return data}
function setAuthMode(mode){
 authMode=mode;
 $('tab-login').classList.toggle('active',mode==='login');
 $('tab-signup').classList.toggle('active',mode==='signup');
 $('name-wrap').hidden=mode==='login';
 $('addr-wrap').hidden=mode==='login';
 $('btn-auth-submit').textContent=mode==='login'?'Log in':'Create account';
 $('auth-status').textContent='';
 $('auth-status').classList.remove('auth-error');
}
$('tab-login').onclick=()=>setAuthMode('login');
$('tab-signup').onclick=()=>setAuthMode('signup');
$('btn-toggle-pw').onclick=()=>{
 const pw=$('auth-password'),show=pw.type==='password';
 pw.type=show?'text':'password';
 $('btn-toggle-pw').textContent=show?'Hide password':'Show password';
};
async function refreshAuthUI(){
 if(!authToken){$('auth-out').hidden=false;$('auth-in').hidden=true;return}
 try{
  const {user}=await api('auth/me');
  $('auth-out').hidden=true;$('auth-in').hidden=false;
  $('user-avatar').textContent=(user.name||user.email||'U').charAt(0).toUpperCase();
  $('user-name').textContent=user.name||user.email.split('@')[0];
  $('user-email').textContent=user.email;
  $('user-addr').textContent=user.address?'Deliver to: '+user.address+(user.city?', '+user.city:''):'No saved address yet';
  const chips=$('user-chips');chips.innerHTML='';
  if(user.diet&&user.diet!=='any')chips.append(Object.assign(el('span',user.diet),{className:'chip'}));
  if(user.budget)chips.append(Object.assign(el('span','Budget ₹'+user.budget),{className:'chip'}));
  for(const a of user.allergens||[])chips.append(Object.assign(el('span','No '+a),{className:'chip'}));
 }catch{
  authToken='';localStorage.removeItem('twiggy_token');
  $('auth-out').hidden=false;$('auth-in').hidden=true;
 }
}
$('btn-auth-submit').onclick=async()=>{
 $('auth-status').classList.remove('auth-error');
 const email=$('auth-email').value.trim(),password=$('auth-password').value;
 if(!email||password.length<6){
  $('auth-status').textContent='Enter a valid email and a password of at least 6 characters.';
  $('auth-status').classList.add('auth-error');return;
 }
 try{
  const res=authMode==='login'
   ?await api('auth/login','POST',{email,password})
   :await api('auth/signup','POST',{email,password,name:$('auth-name').value.trim(),address:$('auth-address').value.trim(),city:$('city').value});
  authToken=res.token;localStorage.setItem('twiggy_token',authToken);
  $('auth-password').value='';
  $('auth-status').textContent=authMode==='login'?'Welcome back!':'Account created and signed in.';
  await refreshAuthUI();
  if(typeof loadProfile==='function')await loadProfile();
  if(typeof loadCart==='function')await loadCart();
 }catch(e){$('auth-status').textContent=e.message;$('auth-status').classList.add('auth-error')}
};
$('btn-logout').onclick=async()=>{
 try{await api('auth/logout','POST')}catch{}
 authToken='';localStorage.removeItem('twiggy_token');
 $('auth-status').textContent='Logged out.';$('auth-status').classList.remove('auth-error');
 await refreshAuthUI();
};
void refreshAuthUI();
function el(tag,txt){const n=document.createElement(tag);n.textContent=txt;return n}
const trace=el('details','');trace.id='tool-trace';
trace.append(el('summary','Genie tool calls'));
const traceList=el('ol','');trace.append(traceList);
$('chat-form').insertAdjacentElement('afterend',trace);
async function agentTool(name,args={}){
 const entry=el('li',name+' · '+JSON.stringify(args)+' · running');traceList.append(entry);
 try{
   const result=await api('genie/tool','POST',{name,args});
   entry.textContent=name+' · completed';return result;
 }catch(e){entry.textContent=name+' · '+e.message;throw e}
}
async function streamSearch(){
 $('chat-form').dataset.streaming='true';
 try{
 const response=await fetch('/api/genie/search',{method:'POST',headers:authHeaders(),
   body:JSON.stringify({city:$('city').value,preferences,terms:searchTerms,quantity:suggestedQuantity})});
 if(!response.ok||!response.body)throw Error('Could not start Genie search.');
 const reader=response.body.getReader(), decoder=new TextDecoder();
 let buffer='', message=null, entry=null;
 function receive(event){
   if(event.type==='tool'){
     if(event.state==='running'){entry=el('li',event.name+' · running');traceList.append(entry)}
     else if(entry)entry.textContent=event.name+' · '+event.state;
   }else if(event.type==='state'){
     suggestions=event.matches.flatMap(({restaurantId,dishId})=>{
       const r=restaurants.find(r=>r.id===restaurantId),d=r?.dishes.find(d=>d.id===dishId);
       return d?[{r,d}]:[];
     });
     alternativePending=event.pending;awaitingOrder=false;
   }else if(event.type==='delta'){
     if(!message){message=el('p','Genie: ');$('messages').append(message)}
     message.textContent+=event.text;$('messages').scrollTop=$('messages').scrollHeight;
   }else if(event.type==='error')throw Error(event.message);
 }
 while(true){
   const {value,done}=await reader.read();
   buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
   const lines=buffer.split('\n');buffer=lines.pop();
   for(const line of lines)if(line)receive(JSON.parse(line));
   if(done)break;
 }
 }finally{delete $('chat-form').dataset.streaming}
}
function render(){const root=$('restaurants');root.replaceChildren();const q=$('query').value.toLowerCase();for(const r of restaurants.filter(r=>r.city===$('city').value&&(r.name+' '+r.cuisine).toLowerCase().includes(q))){const a=el('article','');a.append(el('h3',r.name),el('p',r.cuisine+' · ★ '+r.rating+' · '+r.eta+' min estimate · '+(r.is_open?'Open':'Closed')));const details=document.createElement('details');details.append(el('summary','View menu'));for(const d of r.dishes){const row=el('div','');row.className='dish';row.append(el('span',d.name+' · ₹'+d.price+' · '+d.veg_type));const b=el('button','Add');b.disabled=!r.is_open;b.onclick=async()=>{try{await api('cart','POST',{restaurantId:r.id,dishId:d.id});await cart()}catch(e){$('status').textContent=e.message}};row.append(b);details.append(row)}a.append(details);root.append(a)}}
async function cart(){
 const c=await api('cart'), root=$('cart');root.replaceChildren();
 for(const x of c.items){
   const row=el('div','');row.className='cart-row';row.dataset.dishId=x.id;
   row.append(el('p',x.name+' × '+x.quantity+' · ₹'+x.price*x.quantity));
   for(const [label,quantity] of [['−',x.quantity-1],['+',x.quantity+1],['Remove',0]]){
     const b=el('button',label);b.type='button';b.disabled=quantity>20;
     b.onclick=async()=>{try{await api('cart','PATCH',{dishId:x.id,quantity});await cart()}catch(e){$('status').textContent=e.message}};
     row.append(b);
   }
   root.append(row);
 }
 root.append(el('strong','Total ₹'+c.total));
}
$('city').onchange=render;$('query').oninput=render;$('clear').onclick=async()=>{await api('cart','DELETE');await cart()};
let activeOrder=null, trackingStream=null;
$('order').onclick=async()=>{
 try{
   const c=await agentTool('preview_order');
   if(!c.items.length){$('status').textContent='Your cart is empty.';return}
   $('review-items').replaceChildren(...c.items.map(x=>el('p',x.name+' × '+x.quantity+' · ₹'+x.price*x.quantity)));
   $('review-total').textContent='Total ₹'+c.total;
   if(c.total>2000)$('review-total').textContent+=' · High total. Please confirm this amount.';
   $('high-label').hidden=c.total<=2000;
   $('high-confirm').checked=false;
   $('confirm-order').disabled=c.total>2000;
   $('high-confirm').onchange=()=>{$('confirm-order').disabled=!$('high-confirm').checked};
   const dialog=$('review');dialog.returnValue='back';
   dialog.onclose=async()=>{
     if(dialog.returnValue!=='confirm')return;
     try{
       const o=await agentTool('place_order',{confirmationId:c.confirmationId,confirmHighTotal:$('high-confirm').checked});activeOrder=o.id;
       $('status').textContent='Order '+o.id+' · '+o.status;
       $('cancel-order').hidden=false;await cart();
       trackingStream?.close();
       trackingStream=new EventSource('/api/orders/'+o.id+'/events');
       trackingStream.onmessage=event=>{
         const s=JSON.parse(event.data);
         $('status').textContent='Order '+o.id+' · '+s.status;
         $('cancel-order').hidden=!['PLACED','ACCEPTED','PREPARING'].includes(s.status);
         if(['DELIVERED','CANCELLED'].includes(s.status))trackingStream?.close();
       };
     }catch(e){$('status').textContent=e.message}
   };
   if(!dialog.open)dialog.showModal();
 }catch(e){$('status').textContent=e.message}
};
$('cancel-order').onclick=async()=>{
 if(!activeOrder||!confirm('Cancel this order?'))return;
 try{
   const o=await agentTool('cancel_order',{orderId:activeOrder});
   $('status').textContent='Order '+o.id+' · '+o.status;
   $('cancel-order').hidden=true;trackingStream?.close();activeOrder=null;
 }catch(e){$('status').textContent=e.message}
};
let savedProfile={diet:'any',allergens:[],budget:null};
function displayProfile(p){
 savedProfile=p;$('diet').value=p.diet==='any'?'':p.diet;
 $('budget').value=p.budget??'';$('allergens').value=p.allergens.join(', ');
}
displayProfile(await api('profile'));
$('save-profile').onclick=async()=>{
 try{
   const allergens=$('allergens').value.toLowerCase().split(',').map(a=>a.trim()).filter(Boolean);
   const budget=$('budget').value?Number($('budget').value):null;
   displayProfile(await api('profile','POST',{diet:$('diet').value||'any',allergens,budget}));
   $('profile-status').textContent='Preferences saved.';
 }catch(e){$('profile-status').textContent=e.message}
};
restaurants=await api('restaurants');render();await cart();
let preferences={budget:Infinity,spicy:false};
let suggestions=[], selected=null, awaitingOrder=false, searchTerms=[], suggestedQuantity=1, alternativePending=false;
function say(message){$('messages').append(el('p','Genie: '+message));$('messages').scrollTop=$('messages').scrollHeight}
$('chat-form').onsubmit=async event=>{
 event.preventDefault();
 const q=$('prompt').value.trim().toLowerCase();
 if(!q)return;
 $('messages').append(el('p','You: '+$('prompt').value));
 $('prompt').value='';
 try{
 if(alternativePending&&/^(yes|show alternatives|alternatives)$/.test(q)){
   alternativePending=false;
   const {allergens}=savedProfile;
   suggestions=rankAlternatives(findMeals(restaurants,{...preferences,diet:savedProfile.diet==='any'?preferences.diet:savedProfile.diet,
     budget:Math.min(preferences.budget??Infinity,savedProfile.budget??Infinity),allergens,city:$('city').value}),searchTerms).slice(0,3);
   searchTerms=[];suggestedQuantity=1;
   say(suggestions.length?'Alternatives: '+suggestions.map(({r,d},i)=>(i+1)+'. '+d.name+' at '+r.name+' (₹'+d.price+')').join(' · ')+'. Say add 1 to choose.':'No alternatives fit your current preferences in this city. Would you like to change the budget or city?');
   return;
 }
 alternativePending=false;
 if(awaitingOrder&&/^(yes|confirm|place order)$/.test(q)){
   awaitingOrder=false;
   $('order').click();
   return;
 }
 if(/^(cancel|never mind|nevermind)$/.test(q)){
   awaitingOrder=false;say('Order request cancelled. Your cart is unchanged.');return;
 }
 if(/^(checkout|order now|place order)$/.test(q)){
   const c=await agentTool('view_cart');
   if(!c.items.length){say('Your cart is empty. Add a suggestion first.');return}
   awaitingOrder=true;say(c.items.map(x=>x.name+' × '+x.quantity).join(', ')+' · ₹'+c.total+'. Say yes to review the order confirmation.');return;
 }
 if(/^(show cart|view cart|cart)$/.test(q)){
   const c=await agentTool('view_cart');say(c.items.length?c.items.map((x,i)=>(i+1)+'. '+x.name+' × '+x.quantity).join(', ')+' · ₹'+c.total:'Your cart is empty.');return;
 }
 const remove=q.match(/^remove(?:\s+item)?\s+(\d+)$/);
 if(remove){
   const c=await api('cart'), item=c.items[Number(remove[1])-1];
   if(!item){say('Use show cart to see item numbers.');return}
   await api('cart','PATCH',{dishId:item.id,quantity:0});await cart();awaitingOrder=false;say(item.name+' removed.');return;
 }
 if(/^(clear cart|empty cart)$/.test(q)){
   await api('cart','DELETE');await cart();selected=null;awaitingOrder=false;say('Cart cleared.');return;
 }
 if(/\b(?:my|your|the) usual\b/.test(q)){
   const {orders}=await agentTool('order_history'), counts=new Map();
   const named=restaurants.find(r=>q.includes(r.name.toLowerCase()));
   for(const order of orders)for(const item of order.items){
     if(named&&item.restaurantId!==named.id)continue;
     counts.set(item.id,(counts.get(item.id)||0)+item.quantity);
   }
   const available=findMeals(restaurants,{city:$('city').value,diet:savedProfile.diet,
     allergens:savedProfile.allergens,budget:savedProfile.budget??Infinity});
   suggestions=available.filter(({d})=>counts.has(d.id)).sort((a,b)=>counts.get(b.d.id)-counts.get(a.d.id)).slice(0,3);
   suggestedQuantity=1;awaitingOrder=false;alternativePending=false;
   say(suggestions.length?'From your past orders: '+suggestions.map(({r,d},i)=>(i+1)+'. '+d.name+' at '+r.name+' (₹'+d.price+')').join(' · ')+'. Say add 1 to choose.':'No previous matching orders in this city yet.');
   return;
 }
 const swap=q.match(/^swap (.+?) (?:for|with) (?:something )?(?:less spicy|milder|mild)$/);
 if(swap){
   const c=await api('cart'), old=c.items.find(x=>x.name.toLowerCase().includes(swap[1]))||
     (swap[1]==='it'?c.items.find(x=>x.id===selected?.d.id):undefined);
   if(!old){say('Tell me which cart item to swap.');return}
   const r=restaurants.find(r=>r.id===old.restaurantId);
   const replacement=r?.dishes.filter(d=>d.spice_level<old.spice_level&&d.veg_type===old.veg_type&&
     d.price*old.quantity+c.total-old.price*old.quantity<=preferences.budget)
     .sort((a,b)=>a.spice_level-b.spice_level||b.rating-a.rating)[0];
   if(!replacement){say('No less spicy match in this restaurant within your search budget.');return}
   await api('cart','PATCH',{dishId:old.id,quantity:0});
   for(let i=0;i<old.quantity;i++)await api('cart','POST',{restaurantId:r.id,dishId:replacement.id});
   selected={r,d:replacement};await cart();awaitingOrder=false;
   say('Swapped '+old.name+' for '+replacement.name+'.');return;
 }
 const add=q.match(/^add(?:\s+(\d+|one|two|three))?(?:\s+(?:number|option))?\s+(\d+)$/);
 const quantity=q.match(/^(?:make it|quantity)\s+(one|two|three|\d+)$/);
 if(add||quantity){
   const number=s=>({one:1,two:2,three:3}[s]||Number(s));
   const item=add?suggestions[Number(add[2])-1]:selected;
   const count=number(add?(add[1]||String(suggestedQuantity)):quantity[1]);
   if(quantity&&!item){say('Which dish should I change the quantity of?');return}
   if(!item||!Number.isInteger(count)||count<1||count>20){say('Choose a listed option and a quantity between 1 and 20.');return}
   const c=await api('cart');
   const current=c.items.find(x=>x.id===item.d.id)?.quantity||0;
   if(quantity){
     if(!current){say('That dish is no longer in your cart.');return}
     await api('cart','PATCH',{dishId:item.d.id,quantity:count});
   }else{
     if(current+count>20){say('The maximum quantity is 20.');return}
   await agentTool('add_to_cart',{restaurantId:item.r.id,dishId:item.d.id,quantity:count});
   }
   awaitingOrder=false;
   selected=item;await cart();say(item.d.name+' updated in your cart. Say checkout to review.');return;
 }
 if(q==='reset'||q==='start over'){preferences={budget:Infinity,spicy:false};suggestions=[];searchTerms=[];suggestedQuantity=1;selected=null;awaitingOrder=false;say('Search preferences reset.');return}
 preferences=interpretSearch(q,preferences);
 if(needsClarification(q)){
   say('What dish or cuisine would you like?');return;
 }
 const {allergens}=savedProfile;
 const diet=savedProfile.diet==='any'?preferences.diet:savedProfile.diet;
 const budget=Math.min(preferences.budget??Infinity,savedProfile.budget??Infinity);
 const terms=mealTerms(q,restaurants);
 if(terms.length)searchTerms=terms;
 suggestedQuantity=requestedQuantity(q);
 await streamSearch();
 if($('voice-read')?.checked&&'speechSynthesis' in window){
   const last=$('messages').lastElementChild?.textContent||'';
   if(last){window.speechSynthesis.cancel();window.speechSynthesis.speak(new SpeechSynthesisUtterance(last.replace(/^Genie:\s*/,'')))}
 }
 }catch(e){say(e.message)}
};

// Bonus 1: Time-of-day suggestions
(function renderTimeSuggestions(){
 const hour=new Date().getHours();
 let label,prompts;
 if(hour>=5&&hour<11){label='Morning';prompts=['veg dosa under 200','light breakfast under 250','coffee and snack under 200']}
 else if(hour>=11&&hour<16){label='Lunch';prompts=['spicy veg meal under 300','biryani under 350','jain lunch under 300']}
 else if(hour>=16&&hour<19){label='Evening';prompts=['chaat under 200','kuch teekha veg dikhao','dessert under 200']}
 else if(hour>=19&&hour<23){label='Dinner';prompts=['paneer dinner under 350','spicy veg under 300 in 30 minutes','mild veg meal under 300']}
 else{label='Late night';prompts=['quick veg meal under 300','biryani under 350','dessert under 250']}
 const box=$('time-suggestions');if(!box)return;
 box.append(el('small',label+' picks: '));
 for(const p of prompts){
   const btn=el('button',p);btn.type='button';btn.className='suggest-chip';
   btn.onclick=()=>{$('prompt').value=p;$('chat-form').requestSubmit()};
   box.append(btn);
 }
})();

// Bonus 2: Voice ordering (Web Speech API)
if($('voice-btn')){
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR){$('voice-btn').hidden=true}
 else{
   let rec=null, listening=false, handled=false;
   const resetBtn=()=>{listening=false;$('voice-btn').textContent='🎙 Speak'};
   $('voice-btn').onclick=()=>{
     if(listening&&rec){rec.stop();resetBtn();return}
     rec=new SR();rec.lang='en-IN';rec.interimResults=false;rec.continuous=false;rec.maxAlternatives=1;
     handled=false;listening=true;$('voice-btn').textContent='Stop…';
     rec.onresult=e=>{
       if(handled)return;
       const last=e.results?.[e.results.length-1];
       if(!last||!last.isFinal)return;
       const text=(last[0]?.transcript||'').trim();
       handled=true;
       try{rec.stop()}catch{}
       resetBtn();
       if(text){$('prompt').value=text;$('chat-form').requestSubmit()}
     };
     rec.onerror=rec.onend=resetBtn;
     try{rec.start()}catch{resetBtn()}
   };
 }
}

// Bonus 4: Group orders (shared link)
let activeGroupId=new URLSearchParams(location.search).get('group')||'';
async function refreshGroupOrder(){
 if(!activeGroupId)return;
 try{
   const g=await api('group-orders/'+activeGroupId);
   const link=$('group-link');
   link.value=location.origin+'/?group='+activeGroupId;
   link.hidden=false;$('btn-refresh-group').hidden=false;
   const box=$('group-items');box.innerHTML='';
   if(!g.items.length){box.textContent='No items in this group order yet. Share the link above!';return}
   for(const item of g.items){
     box.append(el('div',item.member+': '+item.name+' ×'+item.quantity+' (₹'+item.price*item.quantity+')'));
   }
   box.append(el('strong','Group total: ₹'+g.total+' ('+g.count+' items)'));
 }catch(e){$('group-status').textContent=e.message}
}
if($('btn-create-group')){
 $('btn-create-group').onclick=async()=>{
   try{
     const res=await api('group-orders','POST',{});
     activeGroupId=res.groupId;
     const url=location.origin+res.sharePath;
     $('group-link').value=url;$('group-link').hidden=false;$('btn-refresh-group').hidden=false;
     try{await navigator.clipboard.writeText(url);$('group-status').textContent='Group link created and copied!'}
     catch{$('group-status').textContent='Group link created! Copy the URL above to share.'}
     await refreshGroupOrder();
   }catch(e){$('group-status').textContent=e.message}
 };
 $('btn-refresh-group').onclick=()=>void refreshGroupOrder();
 if(activeGroupId)void refreshGroupOrder();
}
