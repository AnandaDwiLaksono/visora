import { useLayoutEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import { normalize } from './profile';
import type { Profile } from './profile';
import { buildPlan, imageBrief } from './style-plan';
import type { Slot } from './style-plan';
import { allowedVariants, analysis, hasMismatch, maxImages, selectVariant, visual, visualRejection } from './style-session-contract';

export const bytes=(png:string)=>Uint8Array.from(atob(png),ch=>ch.charCodeAt(0));
export async function hash(data:Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
}
export function reference(photo:HTMLCanvasElement) {
  const canvas=document.createElement('canvas'), scale=Math.min(1,640/Math.max(photo.width,photo.height));
  canvas.width=Math.round(photo.width*scale); canvas.height=Math.round(photo.height*scale);
  try {
    canvas.getContext('2d',{alpha:false})!.drawImage(photo,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  } finally {canvas.width=canvas.height=0;}
}
const send=(body:object,signal?:AbortSignal)=>fetch('/_visora/style',{method:'POST',headers:{'Content-Type':'application/json','x-visora-intent':'style-v1'},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',body:JSON.stringify(body),signal,keepalive:!signal});
export type Review = 'NOT VERIFIED'|'Sesuai menurut pengguna'|'Tidak sesuai';
type Picture={url:string; review:Review; digest:string;checks:z.infer<typeof visual>['checks']};
export function useStyleSession(photo:HTMLCanvasElement,profile:Profile,shape:string|null) {
  const current=useRef<AbortController|null>(null), session=useRef('');
  const urls=useRef(new Set<string>()), seen=useRef(new Set<string>()), imageCalls=useRef(0);
  const [result,setResult]=useState<{binding:z.infer<typeof analysis>;plan:ReturnType<typeof buildPlan>;photo:HTMLCanvasElement;key:string}>();
  const [pictures,setPictures]=useState<Partial<Record<Slot,Picture>>>({});
  const [rejectedChecks,setRejectedChecks]=useState<Partial<Record<Slot,Picture['checks']>>>({});
  const [busy,setBusy]=useState<Slot|'vision'>();
  const [error,setError]=useState('');
  const [attempted,setAttempted]=useState(false);
  const key=JSON.stringify([profile,shape]), ready=result?.photo===photo && result.key===key;
  const plan=ready?result.plan:buildPlan(profile,shape);
  function revoke(url:string) {if(url){URL.revokeObjectURL(url);urls.current.delete(url);}}
  function release() {
    current.current?.abort(); current.current=null;
    if(session.current) void send({action:'clear',session:session.current}).catch(()=>{});
    session.current=''; urls.current.forEach(revoke);seen.current.clear();imageCalls.current=0;
  }
  function reset() {setResult(undefined);setPictures({});setRejectedChecks({});setBusy(undefined);setError('');}
  useLayoutEffect(()=>{reset();setAttempted(false);return release;},[photo,key]);
  function clear() {release();reset();}
  function available(slot:Slot) {
    return ready&&plan.slots.includes(slot)&&imageCalls.current<maxImages&&(slot!=='future20'||!!pictures.future10?.url);
  }
  function review(slot:Slot, verdict:Review) {
    const item=pictures[slot]; if(!ready||!item?.url) return;
    const rejected=verdict==='Tidak sesuai';
    if(rejected){
      revoke(item.url);
      const {session,recommendation,reference}=result.binding;
      void send({action:'reject',session,recommendation,reference,slot,output:item.digest}).catch(()=>{});
      if(slot==='future10'){
        revoke(pictures.future20?.url??'');
        if(busy==='future20') current.current?.abort();
      }
    }
    setPictures(old=>({...old,[slot]:{...item,review:verdict,url:rejected?'':item.url},
      ...(rejected&&slot==='future10'&&old.future20?{future20:{...old.future20,url:'',review:'Tidak sesuai' as const}}:{})}));
  }
  async function generate(slot:Slot|'vision') {
    if(!import.meta.env.VISORA_STYLE_MODE || current.current || (slot==='vision'?ready:!available(slot))) return;
    const ctrl=new AbortController();current.current=ctrl;
    const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(slot==='vision'?65000:190000)]);
    setBusy(slot);setError('');setAttempted(true);
    try {
      if(slot==='vision') {
        const id=session.current=crypto.randomUUID();
        const {gender:_,size:__,...prefs}=normalize(profile);
        const choices=allowedVariants(prefs,shape);
        const png=reference(photo);
        const response=await send({action:'vision',adultSelfPhoto:true,consent:true,session:id,profile:prefs,shape,png},signal);
        if(!response.ok) throw Error();
        const payload=analysis.parse(await response.json());
        const revised=selectVariant(choices,payload.variant);
        if(!revised||JSON.stringify(revised)!==JSON.stringify(payload.recommendationData)||payload.session!==id||payload.reference!==await hash(bytes(png))||current.current!==ctrl) throw Error();
        const display=buildPlan(profile,shape,payload.variant);
        if(revised.slots.some(slot=>imageBrief(revised,slot)!==imageBrief(display,slot))) throw Error();
        signal.throwIfAborted();setResult({binding:payload,plan:display,photo,key});
      } else if(ready) {
        const {session,recommendation,reference:ref}=result.binding;
        const previous=slot==='future20'?pictures.future10?.digest:undefined;
        imageCalls.current++;
        setRejectedChecks(old=>({...old,[slot]:undefined}));
        const response=await send({action:'image',consent:true,session,recommendation,reference:ref,slot,replace:pictures[slot]?.digest,previous},signal);
        if(!response.ok) {
          const rejected=visualRejection.safeParse(await response.json());
          if(current.current===ctrl&&!signal.aborted&&rejected.success&&rejected.data.session===session&&rejected.data.reference===ref&&
            rejected.data.recommendation===recommendation&&rejected.data.slot===slot&&hasMismatch(rejected.data.checks)) {
            setRejectedChecks(old=>({...old,[slot]:rejected.data.checks}));
          }
          throw Error();
        }
        const img=visual.parse(await response.json());
        if(img.session!==session || img.recommendation!==recommendation || img.reference!==ref || img.slot!==slot ||
          img.previous!==previous || img.brief!==imageBrief(result.plan,slot) || hasMismatch(img.checks)) throw Error();
        const data=bytes(img.png);
        if(img.output!==await hash(data) || img.output===ref || seen.current.has(img.output)) throw Error();
        const blob=new Blob([data],{type:'image/png'}), decoded=await createImageBitmap(blob); decoded.close();
        signal.throwIfAborted();
        if(current.current!==ctrl) return;
        revoke(pictures[slot]?.url??'');
        if(slot==='future10') revoke(pictures.future20?.url??'');
        const url=URL.createObjectURL(blob);urls.current.add(url);seen.current.add(img.output);
        setPictures(old=>({...old,[slot]:{url,review:'NOT VERIFIED',digest:img.output,checks:img.checks},
          ...(slot==='future10'&&old.future20?{future20:{...old.future20,url:'',review:'Tidak sesuai' as const}}:{})}));
      }
    } catch {
      if(current.current!==ctrl) return;
      if(slot==='vision') {release();setBusy(undefined);}
      setError(signal.aborted?'Permintaan dibatalkan atau waktu habis. Hasil sebelumnya tetap tersedia.':'Hasil tidak tersedia atau tidak lolos pemeriksaan. Coba dengan izin baru. Jika sesi berakhir, kembali ke mode lokal.');
    } finally {if(current.current===ctrl){current.current=null;setBusy(undefined);}}
  }
  return {plan,pictures:ready?pictures:{},rejectedChecks:ready?rejectedChecks:{},busy,attempted,error,generate,review,clear,ready,available,cancel:()=>current.current?.abort()};
}
