import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quote,products,validateCustomer,money} from './index.ts';
test('preserves fractional rupees in displayed totals',()=>{assert.equal(money(145050),'Rs. 1,450.50');assert.equal(money(145000),'Rs. 1,450');});
test('uses catalog prices and applies the shipping threshold',()=>{
  assert.equal(quote([{productId:'sc-01',quantity:1}],products).total,170000);
  assert.equal(quote([{productId:'sc-01',quantity:3}],products).shipping,0);
  assert.equal(quote([{productId:'sc-01',quantity:1,price:1} as never],products).subtotal,145000);
});
test('rejects duplicate, fractional, negative and unavailable quantities',()=>{
  for(const quantity of [-1,0,1.5,11,NaN]) assert.throws(()=>quote([{productId:'sc-01',quantity}],products));
  assert.throws(()=>quote([{productId:'missing',quantity:1}],products));
  assert.throws(()=>quote([{productId:'sc-01',quantity:1},{productId:'sc-01',quantity:1}],products));
  assert.throws(()=>quote([{productId:'sc-01',quantity:1}],products.map(p=>({...p,stock:0}))));
});
test('validates and normalizes Pakistan delivery information',()=>{
  const customer={name:' Sample Customer ',email:'sample@example.com',phone:'+92 300 1234567',address:'123 Sample Street',city:'Lahore'};
  assert.equal(validateCustomer(customer).phone,'+923001234567');
  assert.equal(validateCustomer(customer).name,'Sample Customer');
  for(const invalid of [{...customer,email:'invalid'},{...customer,phone:'123'},{...customer,address:''}]) assert.throws(()=>validateCustomer(invalid));
});
