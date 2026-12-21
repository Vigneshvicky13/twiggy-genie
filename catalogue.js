import fs from 'node:fs';
const dir=new URL('./data/twiggy_genie_v1/',import.meta.url);
const read=name=>JSON.parse(fs.readFileSync(new URL(name,dir),'utf8').replace(/^\uFEFF/,''));
const dishes=read('dishes.json');
export const restaurants=read('restaurants.json').map(r=>({...r,dishes:dishes.filter(d=>d.restaurant_id===r.id)}));
const centers=Object.fromEntries([...new Set(restaurants.map(r=>r.city))].map(city=>{
 const list=restaurants.filter(r=>r.city===city);
 return [city,{lat:list.reduce((s,r)=>s+r.lat,0)/list.length,lng:list.reduce((s,r)=>s+r.lng,0)/list.length}];
}));
export function distanceKm(r,address=centers[r.city]){
 const rad=x=>x*Math.PI/180;
 const a=Math.sin(rad(address.lat-r.lat)/2)**2+
   Math.cos(rad(r.lat))*Math.cos(rad(address.lat))*Math.sin(rad(address.lng-r.lng)/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
export function eta(r,address){return Math.min(...r.dishes.map(d=>d.prep_minutes))+Math.ceil(distanceKm(r,address)*4)}
