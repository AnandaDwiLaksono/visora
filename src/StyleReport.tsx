import { useState, useRef } from 'react';
import { PhotoPreview } from './PhotoPreview';

import { Geometry } from './Report.tsx';

import { swatches } from './profile';
import type { Profile } from './profile';
import type { Slot } from './style-plan';
import { useStyleSession } from './useStyleSession';
import type { VisionResult } from './vision-result';


const shapes={oval:'Oval',round:'Bulat',square:'Persegi',oblong:'Memanjang',heart:'Hati',diamond:'Berlian'};
const enabled=Boolean(import.meta.env.VISORA_STYLE_MODE);

export function StyleReport({photo,body,profile,vision,reanalyze}:{photo:HTMLCanvasElement;body?:HTMLCanvasElement;profile:Profile;vision:VisionResult;reanalyze:()=>void}) {
  const [confirmed,setConfirmed]=useState(false);
  const [adult,setAdult]=useState(false);
  const [done,setDone]=useState<boolean[]>([]);
  const shape=confirmed && vision.measurements && vision.estimates.lighting!=='clipped'?vision.estimates.shape:null;
  const ai=useStyleSession(photo,profile,shape);
  const {plan}=ai, {cards,colors,primary}=plan;
  const head=plan.covered?'Gaya hijab':plan.visible?'Gaya rambut':'Tampilan kepala';
  const labels={hair:head,glasses:plan.glasses?'Kacamata & aksesori':'Aksesori',outfit:'Outfit',future10:'Future Look +10',future20:'Future Look +20'};
  const mode=enabled?'Personal AI · uji offline':'Analisis lokal';
  const source=ai.ready?'Simulasi dengan panduan gaya':Object.keys(profile).some(k=>k!=='gender')?'Berdasarkan pilihanmu':'Panduan umum';
  type Topic=keyof typeof cards;
  const [topic,setTopic]=useState<Topic>(primary);
  const [zoom,setZoom]=useState<string|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const [feedback,setFeedback]=useState('');
  const topics:Topic[]=['outfit','profile','grooming'];
  if(plan.visible||plan.covered) topics.unshift('hair');
  if(plan.glasses || plan.priority.includes('glasses')) topics.push('glasses');
  if(ai.ready) topics.push('future');
  const active=topics.includes(topic)?topic:primary;
  const names={hair:plan.covered?'Hijab':'Rambut',outfit:'Outfit',glasses:'Kacamata',grooming:'Rutinitas',profile:'Warna',future:'Future Look'};
  const slot=active==='hair'||active==='outfit'||active==='glasses'?active:null;
  const reference=active==='outfit'&&body?body:photo;
  const show=(url='')=>{setZoom(url);dialog.current?.showModal();};
  const picture=(slot:Slot)=>{
    if(!ai.ready || !plan.slots.includes(slot)) return null;
    const item=ai.pictures[slot], waiting=ai.busy===slot;
    const caption=slot==='future10'||slot==='future20'?`${cards.hair.title} · ${cards.outfit.title}`:cards[slot].title;
    return <div className="no-print style-visual" data-slot={slot}>
      {waiting && <div className="drawing" role="status">Menyiapkan {labels[slot]}…</div>}
      {item && !waiting && <figure>{item.url && <button className="enlarge" onClick={()=>show(item.url)}><img src={item.url} alt={`Perbesar ilustrasi uji ${labels[slot]}`}/></button>}
        <figcaption>{labels[slot]} · {item.review} · {caption}</figcaption>
        {item.url && <><p>Periksa wajah, bentuk, warna, item, cakupan, proporsi dan artefak. Tandai tidak sesuai bila ada perbedaan.</p><div className="actions">
          {item.review==='NOT VERIFIED' && <button className="secondary" onClick={()=>ai.review(slot,'Sesuai menurut pengguna')}>Sesuai</button>}
          <button className="text-action" onClick={()=>ai.review(slot,'Tidak sesuai')}>Tidak sesuai, sembunyikan</button></div></>}
      </figure>}
      {ai.rejectedChecks[slot] && <p>Ilustrasi tidak sesuai dan disembunyikan.</p>}
      {!item?.url && !waiting && (ai.available(slot)?<button className="secondary" disabled={!!ai.busy} onClick={()=>void ai.generate(slot)}>Izinkan {item?'buat ulang':'satu ilustrasi'} · {labels[slot]}</button>:<p>{slot==='future20'&&!ai.pictures.future10?.url?'Mulai dengan +10.':'Izin sesi ini sudah digunakan.'}</p>)}
      {waiting && <button className="text-action" onClick={ai.cancel}>Batalkan ilustrasi</button>}
    </div>;
  };
  const order=[...new Set([primary,...plan.priority,...topics])].filter(k=>topics.includes(k));
  const copy=async()=>{try{await navigator.clipboard.writeText(plan.salon!);setFeedback('Catatan tersalin.');}catch{setFeedback('Pilih teks catatan untuk menyalinnya secara manual.');}};
  return <article className="edition" id="report">
    <header className="row no-print"><small>{mode} · {ai.attempted?'Simulasi di server lokal':'Foto tetap di browser'}</small><div className="actions"><a href="/quiz">Ubah preferensi</a><button className="secondary" onClick={()=>window.print()}>Simpan PDF</button></div></header>
    <div className="paper-only">VISORA · {source} · {plan.occasion} · {plan.time}</div>
    <div className="spread" id="overview" data-category={primary}>
      <div className="no-print visual">
        {active==='future'?<div className="future"><figure><PhotoPreview source={photo} className="reference" label="Foto saat ini"/><figcaption>Saat ini</figcaption></figure>{picture('future10')}{picture('future20')}</div>:<>
          {!(slot&&ai.pictures[slot]?.url) && <figure><button className="enlarge" onClick={()=>show()}><PhotoPreview source={reference} label="Perbesar foto referensi" className="reference"/><span>Perbesar ↗</span></button><figcaption>{reference===photo?'Foto referensi · Bukan simulasi':'Referensi outfit lokal · Bukan dasar ukuran'}</figcaption></figure>}
          {active!=='profile' && <div className="tones" aria-label="Palet pilihan">{colors.map(color=><span key={color}><i style={{background:swatches[color]}}/>{color}</span>)}</div>}
          {slot && picture(slot)}</>}
      </div>
      <div><nav className="topics no-print" aria-label="Panduan gaya">{order.map(k=><button key={k} aria-pressed={active===k} onClick={()=>setTopic(k)}>{names[k]}</button>)}</nav>
        <p className="eyebrow no-print">{source} · {plan.occasion} · {plan.time}</p>
        {order.map(k=>{const c=cards[k];return <section key={k} id={k} className={active===k?'selected':'paper-only'}>
          <strong className="paper-only">{names[k]}</strong>
          {active===k?<h1 tabIndex={-1} aria-live="polite">{c.title}</h1>:<h2>{c.title}</h2>}
          <p>{c.why} {k===primary && plan.advice[0]}</p>
          {k==='profile' && <div className="tones">{colors.map(color=><span key={color}><i style={{background:swatches[color]}}/>{color}</span>)}</div>}
          {k==='outfit' && <ul>{plan.layers.map(layer=><li key={layer}>{layer}</li>)}{plan.accessory!=='Tanpa aksesori' && <li>{plan.accessory}</li>}</ul>}
          {k==='grooming'?<ol>{plan.routine.map((step,i)=><li key={i}><label><input type="checkbox" className="no-print" checked={!!done[i]} onChange={e=>setDone(plan.routine.map((_,n)=>n===i?e.target.checked:!!done[n]))}/>{step}</label></li>)}</ol>:<p className="rule">{c.how}</p>}
          {k==='hair' && plan.salon && <div className="note"><strong>Catatan untuk {profile.length?.[0]==='Pendek'?'barber':'salon'}</strong><p>{plan.salon}</p><button className="no-print" onClick={copy}>Salin catatan</button><small role="status">{feedback}</small></div>}
          {!(k==='hair' && plan.salon) && <small>{c.caution}</small>}<p>{c.alternative}</p>
        </section>})}
        <div className="actions no-print"><button className="primary" onClick={()=>setTopic(active==='grooming'?'outfit':'grooming')}>Lihat {active==='grooming'?'outfit':'rutinitas'} →</button><a href="/upload">Ganti foto</a></div>
      </div>
    </div>
    <dialog className="no-print" ref={dialog} aria-label="Foto diperbesar" onClose={()=>setZoom(null)}><button onClick={()=>dialog.current?.close()}>Tutup</button>{zoom!==null && (zoom?<img alt="Ilustrasi uji" src={zoom}/>:<PhotoPreview source={reference} label="Referensi" className="reference"/>)}</dialog>
    {enabled && <section className="panel no-print style-copy"><h2>Uji offline · hanya foto sintetis</h2>
      {!ai.ready && <><p>Setelah diizinkan, foto wajah sintetis, preferensi gaya dan estimasi yang kamu konfirmasi akan diproses di server komputer ini. Gender, ukuran dan foto tubuh tidak dikirim. Sesi uji berakhir setelah 15 menit.</p>
      <label><input type="checkbox" checked={adult} disabled={!!ai.busy} onChange={e=>setAdult(e.target.checked)}/> Simulasikan persetujuan untuk model fiktif dewasa (18+). Pilihan rambut atau hijab sesuai foto.</label>
      <button className="primary" disabled={!adult||!!ai.busy} onClick={()=>{setAdult(false);setDone([]);void ai.generate('vision');}}>Izinkan satu analisis Vision</button></>}
      {ai.ready && <><p>Rekomendasi siap. Setiap tombol ilustrasi memberi izin sekali untuk memakai foto wajah dan kombinasi ini. Hasil uji bukan bukti kesesuaian visual.</p><button className="secondary" onClick={()=>{ai.clear();setDone([]);}}>Hapus hasil uji dan kembali ke lokal</button></>}
      {ai.busy && <div role="status">{ai.busy==='vision'?'Menganalisis preferensi…':`Menyiapkan ${labels[ai.busy]}…`} <button className="text-action" onClick={ai.cancel}>Batalkan permintaan</button></div>}
      {ai.error && <p role="alert">{ai.error}</p>}
    </section>}
    <details className="no-print"><summary>Foto, estimasi dan privasi</summary>
      <h3>{shape?`Estimasi sementara: ${shapes[shape]}`:'Belum dapat dipastikan'}</h3>
      <p>Pengukuran lokal 2D · {vision.measurements?'Sudut kamera dan bagian yang tertutup bisa memengaruhi hasil.':'Kontur belum cukup jelas untuk saran berdasarkan bentuk wajah.'} Coba foto setinggi mata dengan cahaya merata dari depan.</p>
      {vision.measurements && <details className="measurements no-print"><summary>Pengukuran geometri 2D</summary><Geometry data={vision.measurements}/></details>}
      {vision.measurements && vision.estimates.shape && vision.estimates.lighting!=='clipped' && <label className="no-print"><input type="checkbox" disabled={ai.ready || !!ai.busy} checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setDone([]);}}/> Kontur dahi dan rahang terlihat utuh. Gunakan estimasi lokal.</label>}
      <p><strong>Estimasi warna belum tersedia</strong> · {vision.estimates.lighting==='uneven'?'Cahaya tidak merata.':vision.estimates.lighting==='clipped'?'Area terang atau gelap kehilangan detail.':'Keseimbangan putih kamera belum terverifikasi.'} Warna berikut untuk eksplorasi, bukan hasil pengukuran kulit.</p>
      <p>{source}. {profile.gender && `Profil lokal: ${profile.gender[0]}.`} PDF tidak menyertakan foto atau ilustrasi.</p>
      <button className="secondary" onClick={reanalyze}>Analisis ulang</button>
    </details>
  </article>;
}
