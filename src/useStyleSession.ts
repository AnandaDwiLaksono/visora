import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { Profile } from './profile';
import { buildPlan, imageBrief, variantSchema } from './style-plan';
import type { Slot } from './style-plan';

const digest=z.string().regex(/^[a-f0-9]{64}$/);
const binding={session:z.uuidv4(),recommendation:z.uuidv4(),reference:digest};
const analysis=z.strictObject({...binding,variant:variantSchema});
const visual=z.strictObject({...binding,slot:z.string(),brief:z.string(),png:z.base64().max(12_000_000),output:digest});
const bytes=(png:string)=>Uint8Array.from(atob(png),ch=>ch.charCodeAt(0));
async function hash(data:Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
}
function reference(photo:HTMLCanvasElement) {
  const canvas=document.createElement('canvas'), scale=Math.min(1,640/Math.max(photo.width,photo.height));
  canvas.width=Math.round(photo.width*scale); canvas.height=Math.round(photo.height*scale);
  try {
    canvas.getContext('2d',{alpha:false})!.drawImage(photo,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  } finally {canvas.width=canvas.height=0;}
}
const send=(body:object,signal?:AbortSignal)=>fetch('/_visora/style',{method:'POST',headers:{'Content-Type':'application/json','x-visora-intent':'style-v1'},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',body:JSON.stringify(body),signal,keepalive:!signal});
export type Review = 'NOT VERIFIED'|'Sesuai menurut pengguna'|'Tidak sesuai';
type Picture={url:string; review:Review; digest:string};
export function useStyleSession(photo:HTMLCanvasElement,profile:Profile,shape:string|null) {
  const current=useRef<AbortController|null>(null), session=useRef('');
  const urls=useRef(new Set<string>());
  const [result,setResult]=useState<z.infer<typeof analysis>>();
  const [pictures,setPictures]=useState<Partial<Record<Slot,Picture>>>({});
  const [busy,setBusy]=useState<Slot|'vision'>();
  const [error,setError]=useState('');
  const [attempted,setAttempted]=useState(false);
  const plan=buildPlan(profile,shape,result?.variant);
  function release() {
    current.current?.abort(); current.current=null;
    if(session.current) void send({action:'clear',session:session.current}).catch(()=>{});
    session.current=''; urls.current.forEach(url=>URL.revokeObjectURL(url)); urls.current.clear();
  }
  useEffect(()=>release,[]);
  function clear() {release(); setResult(undefined);setPictures({});setBusy(undefined);setError('');}
  function review(slot:Slot, verdict:Review) {
    const item=pictures[slot]; if(!item) return;
    if(verdict==='Tidak sesuai'){URL.revokeObjectURL(item.url);urls.current.delete(item.url);}
    setPictures(old=>({...old,[slot]:{...item,review:verdict,url:verdict==='Tidak sesuai'?'':item.url}}));
  }
  async function generate(slot:Slot|'vision') {
    if(!import.meta.env.VISORA_STYLE_MODE || current.current || (slot==='vision'?!!result:!result)) return;
    const ctrl=new AbortController();current.current=ctrl;
    const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(slot==='vision'?65000:190000)]);
    setBusy(slot);setError('');setAttempted(true);
    try {
      if(slot==='vision') {
        const id=session.current=crypto.randomUUID();
        const {gender:_,size:__,...prefs}=profile;
        const png=reference(photo);
        const response=await send({action:'vision',adultSelfPhoto:true,consent:true,session:id,profile:prefs,shape,png},signal);
        if(!response.ok) throw Error();
        const payload=analysis.parse(await response.json());
        if(payload.session!==id || payload.reference!==await hash(bytes(png))) throw Error();
        signal.throwIfAborted();setResult(payload);
      } else if(result) {
        const {session,recommendation,reference:ref}=result;
        const response=await send({action:'image',consent:true,session,recommendation,reference:ref,slot,replace:pictures[slot]?.digest},signal);
        if(!response.ok) throw Error();
        const img=visual.parse(await response.json());
        if(img.session!==session || img.recommendation!==recommendation || img.reference!==ref || img.slot!==slot || img.brief!==imageBrief(plan,slot)) throw Error();
        const data=bytes(img.png);
        if(img.output!==await hash(data) || img.output===ref || Object.values(pictures).some(x=>x.digest===img.output)) throw Error();
        const blob=new Blob([data],{type:'image/png'}), decoded=await createImageBitmap(blob); decoded.close();
        signal.throwIfAborted();
        const url=URL.createObjectURL(blob);urls.current.add(url);
        setPictures(old=>({...old,[slot]:{url,review:'NOT VERIFIED',digest:img.output}}));
      }
    } catch {
      if(current.current!==ctrl) return;
      if(slot==='vision') release();
      setError(signal.aborted?'Permintaan dibatalkan atau waktu habis. Hasil sebelumnya tetap tersedia.':'Hasil tidak tersedia atau tidak lolos pemeriksaan. Coba dengan izin baru. Jika sesi berakhir, kembali ke mode lokal.');
    } finally {if(current.current===ctrl || !current.current){current.current=null;setBusy(undefined);}}
  }
  return {plan,pictures,busy,attempted,error,generate,review,clear,ready:!!result,cancel:()=>current.current?.abort()};
}
