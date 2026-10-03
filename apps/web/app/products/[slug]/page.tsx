import {notFound} from 'next/navigation';
import {products} from '@saffron/core';
import {Shell} from '@/components/shell';
import {ProductDetail} from '@/components/catalog';
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){const {slug}=await params;return {title:products.find(p=>p.slug===slug)?.name||'Product'};}
export default async function ProductPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;if(!products.some(p=>p.slug===slug))notFound();return <Shell><div className="container page-section"><ProductDetail slug={slug}/></div></Shell>}
