import {promises as fs} from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {products,quote,validateCustomer,orderStatuses,type Product,type Order,type CartLine} from '@saffron/core';
type Store={products:Product[];orders:Order[]};
const file=path.join(process.cwd(),'.data','preview-store.json');
let queue:Promise<unknown>=Promise.resolve();
export function requirePreview() {if(process.env.SAFFRON_DEMO_MODE!=='true'||process.env.NODE_ENV==='production') throw new Error('The local preview is not enabled. Production storage and authentication must be configured before launch.');}
async function read():Promise<Store>{try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;return {products:structuredClone(products),orders:[]};}}
async function transaction<T>(fn:(s:Store)=>T):Promise<T>{requirePreview();const operation=queue.then(async()=>{const state=await read();const result=fn(state);await fs.mkdir(path.dirname(file),{recursive:true});const temporary=file+'.tmp';await fs.writeFile(temporary,JSON.stringify(state,null,2));await fs.rename(temporary,file);return result;});queue=operation.catch(()=>{});return operation;}
export async function catalog(){if(process.env.SAFFRON_DEMO_MODE!=='true'||process.env.NODE_ENV==='production')return products;await queue;return (await read()).products;}
export async function dashboard(){requirePreview();await queue;const state=await read();return {products:state.products,orders:state.orders.map(({fingerprint,idempotencyKey,...order})=>order)};}
export async function createOrder(input:{customer:unknown;lines:CartLine[];idempotencyKey:string}){
  requirePreview();const customer=validateCustomer(input.customer);
  if(typeof input.idempotencyKey!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(input.idempotencyKey))throw new Error('Refresh checkout and try again.');
  const fingerprint=createHash('sha256').update(JSON.stringify({customer,lines:input.lines})).digest('hex');
  return transaction(state=>{const existing=state.orders.find(o=>o.idempotencyKey===input.idempotencyKey);if(existing){if(existing.fingerprint!==fingerprint)throw new Error('Your checkout changed. Please start a new checkout.');return {reference:existing.reference,total:existing.total,demo:true};}
    const totals=quote(input.lines,state.products);const id=randomUUID();const order:Order={id,reference:'SC-'+id.slice(0,8).toUpperCase(),createdAt:new Date().toISOString(),customer,...totals,status:'New',paymentMethod:'cod',demo:true,idempotencyKey:input.idempotencyKey,fingerprint};
    for(const line of order.lines)state.products.find(p=>p.id===line.productId)!.stock-=line.quantity;
    state.orders.unshift(order);return {reference:order.reference,total:order.total,demo:true};
  });
}
export async function updateProduct(input:{id:string;price:number;stock:number}){return transaction(state=>{const product=state.products.find(p=>p.id===input.id);if(!product)throw new Error('Product not found.');if(!Number.isInteger(input.price)||input.price<100||input.price>100000000||!Number.isInteger(input.stock)||input.stock<0||input.stock>100000)throw new Error('Enter a valid price and stock quantity.');product.price=input.price;product.stock=input.stock;return product;});}
export async function updateOrder(input:{id:string;status:Order['status']}){return transaction(state=>{const order=state.orders.find(o=>o.id===input.id);if(!order)throw new Error('Order not found.');if(!orderStatuses.includes(input.status))throw new Error('Choose a valid status.');const transitions:Record<Order['status'],Order['status'][]>={New:['Confirmed','Cancelled'],Confirmed:['Dispatched','Cancelled'],Dispatched:['Delivered'],Delivered:[],Cancelled:[]};if(order.status===input.status)return order;if(!transitions[order.status].includes(input.status))throw new Error('That order status change is not available.');if(input.status==='Cancelled')for(const line of order.lines){const product=state.products.find(p=>p.id===line.productId);if(product)product.stock+=line.quantity;}order.status=input.status;return order;});}
