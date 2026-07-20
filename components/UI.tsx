'use client';
import {useEffect,useRef,ReactNode} from 'react';
import {X,Info} from 'lucide-react';
import {isNative,nativeStatus} from './native-connection';
import {createNativeMetadataMerge} from '@/lib/native-metadata.mjs';
export const time=(n:number)=>`${Math.floor(Math.max(0,n)/60)}:${String(Math.floor(Math.max(0,n)%60)).padStart(2,'0')}`;
export function Notice({children,error=false}:{children:ReactNode;error?:boolean}){return <div className={`notice ${error?'error':''}`} role={error?'alert':undefined}><Info size={18}/><div>{children}</div></div>;}