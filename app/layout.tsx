import type {Metadata,Viewport} from 'next';
import './globals.css';
import './mobile-refinements.css';
export const metadata:Metadata={title:'MMI Studio · Your next small step',description:'Your private, personal MMI practice space. Learn, record, reflect and rest.',manifest:'/manifest.webmanifest',icons:{icon:'/favicon.svg',apple:'/app-icon.png'},appleWebApp:{capable:true,statusBarStyle:'default',title:'MMI Studio'},robots:{index:false,follow:false}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#F7F8F2',viewportFit:'cover'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
