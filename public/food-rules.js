export const allergenNames=['gluten','tree_nut','peanut','soy','dairy','egg','shellfish'];
const ingredientNames={
 tree_nut:['almond','almonds','cashew','cashews','walnut','walnuts','pistachio','pistachios','tree nut'],
 peanut:['peanut','peanuts','groundnut','groundnuts'],
 dairy:['milk','cheese','paneer','cream','ghee','butter'],
 egg:['egg','eggs','mayonnaise','mayo'],
 soy:['soy','soya','tofu'],
 gluten:['wheat','barley','rye','maida'],
 shellfish:['prawn','prawns','shrimp','crab','lobster','oyster','oysters']
};
export function foodConflict(dish,profile={}){
 const diet=profile.diet||'any';
 if(diet==='veg'&&dish.veg_type!=='veg')return 'Dish does not match your vegetarian preference.';
 if(diet==='jain'&&!dish.jain_friendly)return 'Dish is not marked Jain-friendly.';
 if(diet==='eggetarian'&&dish.veg_type==='nonveg')return 'Dish does not match your eggetarian preference.';
 const name=dish.name.toLowerCase();
 for(const allergen of profile.allergens||[]){
   const listed=dish.allergens.some(a=>a.toLowerCase()===allergen);
   const words=ingredientNames[allergen]||[allergen];
   const mentioned=words.some(word=>new RegExp('\\b'+word+'\\b','i').test(name));
   if(listed||mentioned)return 'Dish may contain your listed allergen: '+allergen+'.';
 }
 return null;
}
export function cartConflict(items,profile){
 for(const item of items){
   const conflict=foodConflict(item,profile);
   if(conflict)return conflict;
 }
 const total=items.reduce((sum,item)=>sum+item.price*item.quantity,0);
 if(profile.budget&&total>profile.budget)return 'Cart exceeds your saved budget of ₹'+profile.budget+'.';
 return null;
}
