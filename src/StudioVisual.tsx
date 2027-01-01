import {useRef,useState} from 'react';
import {PhotoPreview} from './PhotoPreview';
import type {Slot} from './studio-v3';
import type {ImageState} from './useStudioGuide';

const status={loading:'Ilustrasi sedang disiapkan…',failed:'Ilustrasi belum tersedia. Panduan tetap bisa kamu gunakan.',cancelled:'Pembuatan ilustrasi dibatalkan.',limited:'Simulasi tambahan tidak tersedia dalam sesi ini.',rejected:'Ilustrasi disembunyikan.'};
export function StudioVisual({slot,image,photo,body,onCancel,onReject}:{slot:Slot;image?:ImageState;photo:HTMLCanvasElement;body?:HTMLCanvasElement;onCancel:()=>void;onReject:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const notice=useRef<HTMLParagraphElement>(null);
  const [broken,setBroken]=useState(false);
  const full=slot==='glow'||slot==='outfit';
  const fixture=Boolean(import.meta.env.VISORA_STUDIO_TEST);
  const state=broken?'failed':image?.state??'loading';
  const url=state==='ready'?image?.url:undefined;
  return <div className="studio-visual no-print" data-slot={slot} data-state={state}>
    {url?<><figure className={full?'sv-full':''}>
      <button type="button" className="enlarge" onClick={()=>dialog.current?.showModal()}><img src={url} alt={fixture?'Ilustrasi contoh untuk uji tampilan':'Ilustrasi rekomendasi gaya'} onError={()=>setBroken(true)}/><span>Perbesar</span></button>
      <figcaption>{fixture?'Ilustrasi contoh · UAT sintetis':'Ilustrasi AI, bukan foto asli'}</figcaption>
    </figure><div className="sv-actions"><button className="text-action" onClick={()=>dialog.current?.showModal()}>Bandingkan referensi</button><button className="text-action" data-visual="reject" onClick={()=>{onReject();requestAnimationFrame(()=>notice.current?.focus());}}>Sembunyikan ilustrasi</button></div>
    <dialog ref={dialog} className="sv-dialog" aria-label="Bandingkan ilustrasi dan referensi"><button type="button" onClick={()=>dialog.current?.close()}>Tutup</button><div><figure><PhotoPreview source={full&&body?body:photo} label={full&&body?'Foto seluruh tubuh':'Foto wajah'} className="sv-reference"/><figcaption>Foto referensi</figcaption></figure><figure><img src={url} alt="Ilustrasi gaya diperbesar"/><figcaption>{fixture?'Contoh uji, bukan transformasi personal':'Ilustrasi AI'}</figcaption></figure></div>{!fixture&&<p>Kemiripan dan detail tidak dijamin.</p>}</dialog></>:<div className="sv-placeholder"><p ref={notice} tabIndex={-1} role="status">{state==='ready'?status.failed:status[state]}</p>{image?.state==='loading'&&<button className="text-action" data-visual="cancel" onClick={onCancel}>Batalkan ilustrasi</button>}</div>}
  </div>;
}
