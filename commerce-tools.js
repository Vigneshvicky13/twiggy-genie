import {z} from 'zod';
export function commerceApi(base='http://localhost:3000',token){
 return async(path,method='GET',body)=>{
   const headers={'Content-Type':'application/json'};
   if(token)headers['Authorization']='Bearer '+token;
   const response=await fetch(base+'/api/'+path,{method,headers,body:body?JSON.stringify(body):undefined});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'Commerce request failed');
   return data;
 };
}
const record=z.record(z.unknown());
const cart=z.object({items:z.array(record),total:z.number()}).passthrough();
const order=z.object({id:z.number(),items:z.array(record),total:z.number(),status:z.string()}).passthrough();
export const commerceTools={
 search_restaurants:{
  description:'Search restaurants by city, cuisine, price, diet and rating.',
  input:z.object({city:z.string().optional(),cuisine:z.string().optional(),maxPrice:z.number().optional(),minRating:z.number().optional(),diet:z.string().optional()}),
  output:z.object({restaurants:z.array(record)})
 },
 get_menu:{description:'Read a restaurant menu.',input:z.object({restaurantId:z.string()}),
  output:z.object({restaurantId:z.string(),name:z.string(),dishes:z.array(record)})},
 add_to_cart:{description:'Add a dish and optional quantity to the cart.',
  input:z.object({restaurantId:z.string(),dishId:z.string(),quantity:z.number().int().min(1).max(20).optional()}),output:cart},
 view_cart:{description:'Read cart items and total.',input:z.object({}),output:cart},
 preview_order:{description:'Prepare an itemized order review. Returns a confirmation ID and expiry. Ask the user before placing the order.',
  input:z.object({}),output:z.object({confirmationId:z.string(),expires:z.number(),restaurantId:z.string(),items:z.array(record),total:z.number(),currency:z.string(),highTotal:z.boolean()})},
 place_order:{description:'Place the reviewed order after the user confirms. Use the confirmation ID from preview_order.',
  input:z.object({confirmationId:z.string(),confirmHighTotal:z.boolean().optional()}),output:order},
 track_order:{description:'Read an order status.',input:z.object({orderId:z.number().int()}),output:order},
 cancel_order:{description:'Cancel an eligible order.',input:z.object({orderId:z.number().int()}),output:order},
 order_history:{description:'Read previous non-cancelled orders for preference suggestions.',input:z.object({}),output:z.object({orders:z.array(order)})}
};
export async function runCommerceTool(name,args,api){
 const tool=commerceTools[name];
 if(!tool)throw Error('Unknown commerce tool');
 const a=tool.input.parse(args||{});
 let result;
 switch(name){
  case 'search_restaurants':{
   const query=new URLSearchParams(Object.entries(a).map(([k,v])=>[k,String(v)]));
   const restaurants=await api('restaurants?'+query);
   result={restaurants:restaurants.map(({dishes,...r})=>r)};break;
  }
  case 'get_menu':{
   const r=(await api('restaurants')).find(r=>r.id===a.restaurantId);
   if(!r)throw Error('Restaurant not found');
   result={restaurantId:r.id,name:r.name,dishes:r.dishes};break;
  }
  case 'add_to_cart':result=await api('cart','POST',a);break;
  case 'view_cart':result=await api('cart');break;
  case 'preview_order':result=await api('orders/preview','POST');break;
  case 'place_order':result=await api('orders','POST',a);break;
  case 'track_order':result=await api('orders/'+a.orderId);break;
  case 'cancel_order':result=await api('orders/'+a.orderId+'/cancel','POST');break;
  case 'order_history':result=await api('order-history');break;
 }
 return tool.output.parse(result);
}
