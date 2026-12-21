import {spawn} from 'node:child_process';
import readline from 'node:readline';
import assert from 'node:assert/strict';
const api=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3191'}});
const mcp=spawn(process.execPath,['mcp-local.js'],{env:{...process.env,TWIGGY_API_URL:'http://localhost:3191'}});
try{
 await new Promise((resolve,reject)=>{api.stdout.once('data',resolve);api.once('error',reject);api.once('exit',c=>reject(Error('API exited '+c)))});
 const lines=readline.createInterface({input:mcp.stdout});
 let id=0;const pending=new Map();
 lines.on('line',line=>{const m=JSON.parse(line);const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
 function rpc(method,params){
   const requestId=++id;
   return new Promise((resolve,reject)=>{pending.set(requestId,{resolve,reject});mcp.stdin.write(JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})+'\n')});
 }
 const init=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'twiggy-test',version:'1'}});
 assert.equal(init.serverInfo.name,'twiggy-genie');
 mcp.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
 const list=await rpc('tools/list');assert.equal(list.tools.length,9);
 async function tool(name,arguments_={}){
   const r=await rpc('tools/call',{name,arguments:arguments_});assert.ok(!r.isError,JSON.stringify(r));return r.structuredContent;
 }
 const search=await tool('search_restaurants',{city:'Bengaluru'});
 const restaurant=search.restaurants.find(r=>r.is_open);
 const menu=await tool('get_menu',{restaurantId:restaurant.id});
 const cart=await tool('add_to_cart',{restaurantId:restaurant.id,dishId:menu.dishes[0].id});
 assert.equal(cart.total,menu.dishes[0].price);
 const preview=await tool('preview_order');assert.equal(preview.total,cart.total);
 assert.equal(preview.items[0].dishId,menu.dishes[0].id);
 assert.equal(preview.items[0].subtotal,cart.total);
 assert.equal(preview.restaurantId,restaurant.id);
 assert.ok(preview.confirmationId);
 assert.equal((await tool('view_cart')).total,cart.total);
 console.log('Local MCP discovery, search, menu, cart and preview checks passed');
}finally{mcp.kill();api.kill()}
