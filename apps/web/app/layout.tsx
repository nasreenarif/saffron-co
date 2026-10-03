import type {Metadata} from 'next';
import './globals.css';
import {ShopProvider} from '@/components/shop-context';
export const metadata:Metadata={title:{default:'Saffron Co. — A little care, every day.',template:'%s | Saffron Co.'},description:'Discover the Saffron Co. skincare store preview. Face washes and serums, thoughtfully presented.',robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:React.ReactNode}) {return <html lang="en"><body><ShopProvider>{children}</ShopProvider></body></html>}
