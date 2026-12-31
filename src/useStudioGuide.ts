import {useLayoutEffect,useRef,useState} from 'react';
import {z} from 'zod';
import {bytes,hash,reference} from './useStyleSession';
import {binding,maxImages} from './style-session-contract';
import {guideSchema,slotSchema,type Evidence,type Intake,type Slot} from './studio-v3';
import {imagePrompt,validateGuide} from './guide-validation';

const analysis=z.strictObject({...binding,guide:guideSchema});
const visual=z.strictObject({...binding,slot:slotSchema,head:z.int(),look:z.int(),brief:z.string().max(6000),output:binding.reference,png:z.base64().max(8000000)});
const send=(body:object,signal?:AbortSignal)=>fetch('/_visora/studio-v3',{method:'POST',headers:{'Content-Type':'application/json','x-visora-intent':'studio-v3'},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'same-origin',body:JSON.stringify(body),signal,keepalive:!signal});
export const keyFor=(slot:Slot,head:number,look:number)=>`${slot}:${head}:${look}`;

export function useStudioGuide(profile:Intake,evidence:Evidence,photo?:HTMLCanvasElement,body?:HTMLCanvasElement){
  const enabled=Boolean((import.meta.env.VISORA_STUDIO_TEST||import.meta.env.VISORA_STUDIO_LIVE)&&photo&&profile.age&&profile.age>=18);
  const [result,setResult]=useState<z.infer<typeof analysis>>();
  const [busy,setBusy]=useState<Slot|'vision'>(), [error,setError]=useState('');
  const [pending,setPending]=useState(''), [failures,setFailures]=useState<Record<string,boolean>>({});
  const [remaining,setRemaining]=useState(maxImages);
  const [pictures,setPictures]=useState<Record<string,string>>({});
  const active=useRef<AbortController|null>(null), session=useRef('');
  const urls=useRef(new Set<string>()),seen=useRef(new Set<string>());
  const [attempted,setAttempted]=useState(false);
  function cancel(){active.current?.abort();active.current=null;setBusy(undefined);setPending('');}
  function clear(){
    cancel();
    if(session.current)void send({action:'clear',session:session.current}).catch(()=>{});
    session.current='';
    urls.current.forEach(url=>URL.revokeObjectURL(url));urls.current.clear();seen.current.clear();
    setPictures({});setFailures({});setResult(undefined);setError('');
  }
  useLayoutEffect(()=>clear,[photo,body,profile,evidence.shape,evidence.lighting]);
  function reject(key:string){
    const url=pictures[key];if(url){URL.revokeObjectURL(url);urls.current.delete(url);}
    setPictures(old=>({...old,[key]:''}));
  }
  async function request(slot:'vision'|Slot,head=0,look=0){
    if(!enabled||!photo||active.current||(slot==='vision'?attempted:!result||remaining<=0))return;
    const ctrl=active.current=new AbortController();
    const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(slot==='vision'?160000:130000)]);
    const key=slot==='vision'?'':keyFor(slot,head,look);
    setBusy(slot);setPending(key);setError('');setFailures(old=>({...old,[key]:false}));
    try{
      if(slot==='vision'){
        setAttempted(true);
        const id=session.current=crypto.randomUUID(),png=reference(photo);
        const res=await send({action:slot,session:id,consent:true,adultSelfPhoto:true,png,bodyPng:body?reference(body):undefined,profile,evidence},signal);
        if(!res.ok)throw Error();
        const data=analysis.parse(await res.json());
        if(data.session!==id||data.reference!==await hash(bytes(png)))throw Error();
        signal.throwIfAborted();
        setResult({...data,guide:validateGuide(data.guide,profile,evidence)});
      }else if(result){
        const {session,recommendation,reference:ref,guide}=result;
        const brief=imagePrompt(guide,profile,slot,head,look);
        setRemaining(n=>n-1);
        const res=await send({action:'image',session,recommendation,reference:ref,slot,head,look,consent:true},signal);
        if(!res.ok)throw Error();
        const img=visual.parse(await res.json());
        if(img.session!==session||img.recommendation!==recommendation||img.reference!==ref||img.head!==head||img.look!==look||img.slot!==slot||img.brief!==brief)throw Error();
        const data=bytes(img.png);
        if(img.output===ref||img.output!==await hash(data)||seen.current.has(img.output))throw Error();
        const blob=new Blob([data],{type:'image/png'}), bitmap=await createImageBitmap(blob);bitmap.close();
        signal.throwIfAborted();
        const url=URL.createObjectURL(blob);
        reject(key);urls.current.add(url);seen.current.add(img.output);setPictures(old=>({...old,[key]:url}));
      }
    }catch{
      if(active.current===ctrl){
        if(slot==='vision'){clear();setError('Panduan AI tidak dapat digunakan. Yang tampil adalah panduan lokal. Pilih “Analisis ulang” untuk mencoba lagi.');}
        else setFailures(old=>({...old,[key]:true}));
      }
    }finally{if(active.current===ctrl){setBusy(undefined);setPending('');active.current=null;}}
  }
  return {enabled,attempted,guide:result?.guide,remaining,pictures,busy,pending,failures,error,request,cancel,clear,reject};
}
