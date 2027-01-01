import {useEffect,useRef,useState} from 'react';
import {z} from 'zod';
import {bytes,hash,reference} from './useStyleSession';
import {binding} from './style-session-contract';
import {guideSchema,keyFor,mockStudioImageLimit,slotSchema,studioImageLimit,visualChoice,type Evidence,type Intake,type VisualChoice} from './studio-v3';
import {imagePrompt,validateGuide} from './guide-validation';

const analysis=z.strictObject({...binding,guide:guideSchema});
const visual=z.strictObject({...binding,slot:slotSchema,head:z.int(),look:z.int(),frame:z.int(),brief:z.string().max(6000),output:binding.reference,png:z.base64().max(8000000)});
const send=(body:object,signal?:AbortSignal)=>fetch('/_visora/studio-v3',{method:'POST',headers:{'Content-Type':'application/json','x-visora-intent':'studio-v3'},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',body:JSON.stringify(body),signal,keepalive:!signal});
export const studioAiAvailable=Boolean(import.meta.env.VISORA_STUDIO_TEST||import.meta.env.VISORA_STUDIO_LIVE);
const cap=import.meta.env.VISORA_STUDIO_TEST?mockStudioImageLimit:studioImageLimit;
export type ImageState={state:'loading'|'ready'|'failed'|'cancelled'|'limited'|'rejected';url?:string};
type Run={id:string;profile:Intake;images:Map<string,ImageState>;queued:Map<string,VisualChoice>;seen:Set<string>;used:number;active?:{ctrl:AbortController;key?:string};result?:z.infer<typeof analysis>};

export function useStudioGuide(){
  const run=useRef<Run|undefined>(undefined);
  const [guide,setGuide]=useState<z.infer<typeof guideSchema>>();
  const [images,setImages]=useState<Record<string,ImageState>>({});
  const [error,setError]=useState('');
  const publish=(r:Run,key:string,value:ImageState)=>{r.images.set(key,value);setImages(old=>({...old,[key]:value}));};
  function dispose(){
    const r=run.current;
    run.current=undefined;
    if(!r)return;
    r.active?.ctrl.abort();
    for(const img of r.images.values())if(img.url)URL.revokeObjectURL(img.url);
    void send({action:'clear',session:r.id}).catch(()=>{});
  }
  useEffect(()=>dispose,[]);
  function clear(){dispose();setGuide(undefined);setImages({});setError('');}
  function cancel(){
    const r=run.current;
    if(!r?.active)return;
    const {ctrl,key}=r.active;
    if(key)publish(r,key,{state:'cancelled'});
    ctrl.abort(); // Keep the single-flight reservation until the fetch unwinds.
  }
  function reject(key:string){
    const r=run.current;
    if(!r)return;
    const url=r.images.get(key)?.url;
    if(url)URL.revokeObjectURL(url);
    publish(r,key,{state:'rejected'});
  }
  function request(choice:VisualChoice){
    const r=run.current;
    if(!r?.result)return;
    const key=keyFor(choice.slot,choice.head,choice.look,choice.frame);
    if(r.images.has(key)||r.queued.has(key))return;
    r.queued.set(key,choice);
    void next(r);
  }
  async function next(r:Run){
    if(run.current!==r||!r.result||r.active)return;
    const choice=r.queued.values().next().value;
    if(!choice)return;
    const {slot,head,look,frame}=choice;
    const key=keyFor(slot,head,look,frame);
    r.queued.delete(key);
    if(r.used>=cap){publish(r,key,{state:'limited'});void next(r);return;}
    const {session,recommendation,reference:ref,guide}=r.result;
    const ctrl=new AbortController(), signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(130_000)]);
    r.active={ctrl,key};
    publish(r,key,{state:'loading'});
    try{
      const brief=imagePrompt(guide,r.profile,slot,head,look,frame);
      r.used++;
      const res=await send({action:'image',session,recommendation,reference:ref,...choice,consent:true},signal);
      if(res.status===429){if(run.current===r&&!ctrl.signal.aborted)publish(r,key,{state:'limited'});return;}
      if(!res.ok)throw Error('Image unavailable');
      const img=visual.parse(await res.json());
      if(img.session!==session||img.recommendation!==recommendation||img.reference!==ref||img.head!==head||img.look!==look||img.frame!==frame||img.slot!==slot||img.brief!==brief)throw Error('Image binding');
      const data=bytes(img.png);
      if(img.output===ref||img.output!==await hash(data)||r.seen.has(img.output))throw Error('Image digest');
      const blob=new Blob([data],{type:'image/png'}), bitmap=await createImageBitmap(blob);bitmap.close();
      signal.throwIfAborted();
      if(run.current!==r)return;
      r.seen.add(img.output);
      publish(r,key,{state:'ready',url:URL.createObjectURL(blob)});
    }catch{
      if(run.current===r&&!ctrl.signal.aborted)publish(r,key,{state:'failed'});
    }finally{
      if(r.active?.ctrl===ctrl)r.active=undefined;
      void next(r);
    }
  }
  async function analyze(profile:Intake,evidence:Evidence,photo:HTMLCanvasElement,body:HTMLCanvasElement|undefined,consent:boolean){
    if(!studioAiAvailable||!consent||!profile.age||profile.age<18)return;
    clear();
    const ctrl=new AbortController(), signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(160_000)]);
    const r:Run={id:crypto.randomUUID(),profile,images:new Map(),queued:new Map(),seen:new Set(),used:0,active:{ctrl}};
    run.current=r;
    try{
      const png=reference(photo);
      const res=await send({action:'vision',session:r.id,consent:true,adultSelfPhoto:true,visuals:'automatic',png,bodyPng:body?reference(body):undefined,profile,evidence},signal);
      if(!res.ok)throw Error('Guide unavailable');
      const data=analysis.parse(await res.json());
      if(data.session!==r.id||data.reference!==await hash(bytes(png)))throw Error('Guide binding');
      signal.throwIfAborted();
      if(run.current!==r)return;
      r.result={...data,guide:validateGuide(data.guide,profile,evidence)};
      r.active=undefined;
      setGuide(r.result.guide);
      void request(visualChoice('glow'));
    }catch{
      if(run.current!==r)return;
      clear();
      setError('Analisis AI tidak tersedia. Panduan lokal tetap bisa digunakan.');
    }
  }
  return {guide,images,error,request,analyze,cancel,clear,reject};
}
