import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const api=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3195'}});
const bridge=spawn(process.execPath,['mcp-http.js'],{env:{...process.env,MCP_PORT:'3196',TWIGGY_API_URL:'http://127.0.0.1:3195'}});
const ready=child=>new Promise((resolve,reject)=>{child.stdout.once('data',resolve);child.once('error',reject);child.once('exit',c=>reject(Error('Process exited '+c)))});
const client=new Client({name:'twiggy-http-test',version:'1.0.0'});
try{
 await Promise.all([ready(api),ready(bridge)]);
 await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:3196/mcp')));
 const list=await client.listTools();assert.equal(list.tools.length,9);
 async function call(name,args={}){
   const r=await client.callTool({name,arguments:args});assert.ok(!r.isError,JSON.stringify(r));return r.structuredContent;
 }
 const {restaurants}=await call('search_restaurants',{city:'Bengaluru'});
 const r=restaurants.find(x=>x.is_open);
 const menu=await call('get_menu',{restaurantId:r.id});
 const d=menu.dishes.find(x=>x.veg_type==='veg');
 await call('add_to_cart',{restaurantId:r.id,dishId:d.id});
 const preview=await call('preview_order');assert.equal(preview.total,d.price);
 const order=await call('place_order',{confirmationId:preview.confirmationId});
 assert.equal((await call('track_order',{orderId:order.id})).id,order.id);
 assert.equal((await call('order_history')).orders[0].id,order.id);
 assert.equal((await call('cancel_order',{orderId:order.id})).status,'CANCELLED');
 assert.equal((await call('order_history')).orders.length,0);
 console.log('Streamable HTTP MCP commerce flow passed');
}finally{await client.close();bridge.kill();api.kill()}
