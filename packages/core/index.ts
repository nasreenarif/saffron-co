export type Category = 'Face wash' | 'Serum';
export type Product = { id: string; slug: string; name: string; category: Category; description: string; detail: string; size: string; price: number; stock: number; color: string; accent: string; label: string; sample: true };
// All monetary values are integer paisa. These are illustrative products, not approved formulations.
export const products: Product[] = [
  {id:'sc-01',slug:'daily-cloud-cleanser',name:'Daily Cloud Cleanser',category:'Face wash',description:'A softer start to your everyday ritual.',detail:'A sample face wash concept for the Saffron Co. collection. The final ingredients, suitability and directions will be added once the actual product is selected.',size:'120 ml',price:145000,stock:24,color:'#dcb98c',accent:'#71592e',label:'DAILY CLOUD',sample:true},
  {id:'sc-02',slug:'morning-dew-serum',name:'Morning Dew Serum',category:'Serum',description:'Make a little room for your morning.',detail:'A sample serum concept with a light, fresh visual identity. This preview does not make claims about an actual formula or its results.',size:'30 ml',price:220000,stock:18,color:'#b9c7a7',accent:'#42513e',label:'MORNING DEW',sample:true},
  {id:'sc-03',slug:'golden-hour-serum',name:'Golden Hour Serum',category:'Serum',description:'Your moment to slow down and glow.',detail:'An illustrative serum for exploring the shopping experience. Product benefits and ingredient information are awaiting the final supplier details.',size:'30 ml',price:260000,stock:12,color:'#df9d68',accent:'#6b3d23',label:'GOLDEN HOUR',sample:true},
  {id:'sc-04',slug:'petal-soft-cleanser',name:'Petal Soft Cleanser',category:'Face wash',description:'A fresh chapter in your daily routine.',detail:'A sample cleanser design in a warm rose palette. Ingredients, usage and skin suitability are pending product confirmation.',size:'120 ml',price:165000,stock:20,color:'#d2a5a0',accent:'#794a47',label:'PETAL SOFT',sample:true},
  {id:'sc-05',slug:'evening-pause-serum',name:'Evening Pause Serum',category:'Serum',description:'A small ritual at the end of your day.',detail:'A concept serum for the future collection. The product name, formula, size and price are placeholders for review.',size:'30 ml',price:240000,stock:10,color:'#b9adbd',accent:'#5c4c64',label:'EVENING PAUSE',sample:true},
  {id:'sc-06',slug:'fresh-start-cleanser',name:'Fresh Start Cleanser',category:'Face wash',description:'Keep the everyday beautifully simple.',detail:'A sample face wash to demonstrate category browsing and checkout. Final product specifications will replace this description before launch.',size:'120 ml',price:150000,stock:16,color:'#a6bebc',accent:'#385c5b',label:'FRESH START',sample:true}
];
export const money = (paisa: number) => `Rs. ${new Intl.NumberFormat('en-PK',{minimumFractionDigits:paisa % 100 ? 2 : 0,maximumFractionDigits:2}).format(paisa / 100)}`;
export type CartLine = {productId:string;quantity:number};
export type Customer = {name:string;email:string;phone:string;address:string;city:string};
export type Order = {id:string;reference:string;createdAt:string;customer:Customer;lines:{productId:string;name:string;quantity:number;unitPrice:number}[];subtotal:number;shipping:number;total:number;status:'New'|'Confirmed'|'Dispatched'|'Delivered'|'Cancelled';paymentMethod:'cod';demo:true;idempotencyKey:string;fingerprint:string};
export const orderStatuses = ['New','Confirmed','Dispatched','Delivered','Cancelled'] as const;
export function quote(lines: CartLine[], catalog: Product[]) {
  if (!Array.isArray(lines) || lines.length===0 || lines.length>30) throw new Error('Add at least one product to your bag.');
  const seen = new Set<string>();
  const resolved = lines.map(line=>{
    if (!line || typeof line.productId!=='string' || seen.has(line.productId)) throw new Error('Please refresh your shopping bag.');
    seen.add(line.productId);
    const product=catalog.find(p=>p.id===line.productId);
    if (!product) throw new Error('A product in your bag is no longer available.');
    if (!Number.isInteger(line.quantity) || line.quantity<1 || line.quantity>10) throw new Error('Choose between 1 and 10 of each product.');
    if (line.quantity>product.stock) throw new Error(`${product.name}: only ${product.stock} available.`);
    return {productId:product.id,name:product.name,quantity:line.quantity,unitPrice:product.price};
  });
  const subtotal=resolved.reduce((sum,line)=>sum+line.unitPrice*line.quantity,0);
  const shipping=subtotal>=300000?0:25000;
  return {lines:resolved,subtotal,shipping,total:subtotal+shipping};
}
export function validateCustomer(input: unknown): Customer {
  if(!input || typeof input!=='object') throw new Error('Enter your delivery details.');
  const record=input as Record<string,unknown>;
  const get=(key:string)=>typeof record[key]==='string'?(record[key] as string).trim():'';
  const customer={name:get('name'),email:get('email'),phone:get('phone').replace(/[\s()-]/g,''),address:get('address'),city:get('city')};
  if(customer.name.length<2 || customer.name.length>80) throw new Error('Enter a name between 2 and 80 characters.');
  if(customer.email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) throw new Error('Enter a valid email address.');
  if(!/^(\+92|0)3\d{9}$/.test(customer.phone)) throw new Error('Enter a Pakistani mobile number, such as 03001234567.');
  if(customer.address.length<8 || customer.address.length>300) throw new Error('Enter your complete street address.');
  if(customer.city.length<2 || customer.city.length>80) throw new Error('Enter your city.');
  return customer;
}
