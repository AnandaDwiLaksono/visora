import { useState } from 'react';
import { PhotoPreview } from './PhotoPreview';
import { Palette, ReportNavigation } from './report-ui';
import { Geometry } from './Report.tsx';
import type { ReactNode } from 'react';
import { swatches } from './profile';
import type { Profile } from './profile';
import type { Slot } from './style-plan';
import { useStyleSession } from './useStyleSession';
import type { VisionResult } from './vision-result';
import './style-report.css';

const shapes={oval:'Oval',round:'Bulat',square:'Persegi',oblong:'Memanjang',heart:'Hati',diamond:'Berlian'};
const enabled=Boolean(import.meta.env.VISORA_STYLE_MODE);
function ReportSection({id,number,title,children}:{id:string;number:string;title:string;children:ReactNode}) {
  return <section id={id} className="r-section"><div className="r-heading"><h2><small>{number} / </small>{title}</h2></div>{children}</section>;
}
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
  const source=ai.ready?'Pilihan simulasi Vision dan aturan gaya':'Preferensi dan panduan lokal';
  const steps=[cards[primary].how,cards[plan.priority[1] ?? (primary==='profile'?'outfit':'profile')].how,plan.priority[2]?cards[plan.priority[2]].how:'Pakai kombinasi ini selama satu aktivitas. Catat satu hal yang nyaman dan satu yang perlu diubah.'];
  const picture=(slot:Slot)=>{
    if(!ai.ready || !plan.slots.includes(slot)) return null;
    const item=ai.pictures[slot], waiting=ai.busy===slot;
    const caption=slot==='future10'||slot==='future20'?`${cards.hair.title} · ${cards.outfit.title}`:cards[slot].title;
    return <div className="no-print style-visual" data-slot={slot}>
      {waiting && <div className="drawing" role="status">Menyiapkan {labels[slot]}…</div>}
      {item && !waiting && <figure>{item.url && <img src={item.url} alt={`Ilustrasi uji ${labels[slot]}, perlu dibandingkan dengan saran`}/>}
        <figcaption>{labels[slot]} · {item.review} · {caption}</figcaption>
        {item.url && <><p>Periksa wajah, bentuk, warna, item, cakupan, proporsi dan artefak. Tandai tidak sesuai bila ada perbedaan.</p><div className="actions">
          {item.review==='NOT VERIFIED' && <button className="secondary" onClick={()=>ai.review(slot,'Sesuai menurut pengguna')}>Sesuai</button>}
          <button className="text-action" onClick={()=>ai.review(slot,'Tidak sesuai')}>Tidak sesuai, sembunyikan</button></div></>}
      </figure>}
      {!item?.url && !waiting && <button className="secondary" disabled={!!ai.busy} onClick={()=>void ai.generate(slot)}>Izinkan {item?'buat ulang':'satu ilustrasi'} · {labels[slot]}</button>}
      {waiting && <button className="text-action" onClick={ai.cancel}>Batalkan ilustrasi</button>}
    </div>;
  };
  const description=(key:keyof typeof cards)=>{
    const c=cards[key];
    return <div className="style-copy"><h3>{c.title}</h3><p>{c.why}</p><p><strong>Cara mencoba</strong> · {c.how}</p><p><strong>Alternatif</strong> · {c.alternative}</p><p className="style-note">{c.effort} · {c.caution}</p></div>;
  };
  return <article className="personal-report style-report" id="report" aria-labelledby="report-title"><div className="report-shell">
    <aside className="report-side"><div className="side-label">Laporan gaya personal</div><ReportNavigation headLabel={head} glassesLabel={labels.glasses}/><div className="side-bottom"><small>{mode}<br/>{source}</small></div></aside>
    <div><ReportNavigation mobile headLabel={head} glassesLabel={labels.glasses}/>
    <div className="report-content"><header className="report-top"><div><span className="tag">{mode}</span><h1 id="report-title" tabIndex={-1}>Laporan gaya Anda</h1>
      <p role="status">{ai.attempted?'Simulasi hanya menggunakan server lokal. Tidak ada transfer ke penyedia AI.':'Foto tetap di browser. Tidak dikirim ke AI.'} PDF tidak menyertakan foto atau ilustrasi.</p></div>
      <div className="actions no-print"><a className="btn light" href="/quiz">Ubah preferensi</a><button className="btn dark" onClick={()=>window.print()}>Simpan PDF</button></div></header>
    <section id="overview" className="r-section style-lead" data-category={primary}>
      <div><small>{source}</small><h2>{plan.goals[0] ?? 'Gaya sehari-hari'}</h2><strong>{cards[primary].title}</strong><p>{cards[primary].why}</p>
      {plan.goals.length>1 && <p>Juga diprioritaskan: {plan.goals.slice(1).join(' · ')}</p>}
      {plan.advice.map(x=><p key={x}>{x}</p>)}<a className="no-print" href={`#${primary}`}>Lihat panduan ↓</a></div>
      <PhotoPreview source={photo} className="style-reference no-print" label="Foto referensi Anda"/>
    </section>
    {enabled && <section className="panel no-print style-copy"><h2>Uji offline · hanya foto sintetis</h2>
      {!ai.ready && <><p>Setelah diizinkan, foto wajah sintetis, preferensi gaya dan estimasi yang Anda konfirmasi akan diproses di server komputer ini. Gender, ukuran dan foto tubuh tidak dikirim. Sesi uji berakhir setelah 15 menit.</p>
      <label><input type="checkbox" checked={adult} disabled={!!ai.busy} onChange={e=>setAdult(e.target.checked)}/> Simulasikan persetujuan untuk model fiktif dewasa (18+). Pilihan rambut atau hijab sesuai foto.</label>
      <button className="primary" disabled={!adult||!!ai.busy} onClick={()=>{setAdult(false);setDone([]);void ai.generate('vision');}}>Izinkan satu analisis Vision</button></>}
      {ai.ready && <><p>Rekomendasi siap. Setiap tombol ilustrasi memberi izin sekali untuk memakai foto wajah dan kombinasi ini. Hasil uji bukan bukti kesesuaian visual.</p><button className="secondary" onClick={()=>{ai.clear();setDone([]);}}>Hapus hasil uji dan kembali ke lokal</button></>}
      {ai.busy && <div role="status">{ai.busy==='vision'?'Menganalisis preferensi…':`Menyiapkan ${labels[ai.busy]}…`} <button className="text-action" onClick={ai.cancel}>Batalkan permintaan</button></div>}
      {ai.error && <p role="alert">{ai.error}</p>}
    </section>}
    <ReportSection id="profile" number="01" title="Profil wajah & warna"><div className="panel style-copy">
      <h3>{shape?`Estimasi sementara: ${shapes[shape]}`:'Belum dapat dipastikan'}</h3>
      <p>Pengukuran lokal 2D · {vision.measurements?'Sudut kamera dan bagian yang tertutup bisa memengaruhi hasil.':'Kontur belum cukup jelas untuk saran berdasarkan bentuk wajah.'}</p>
      {vision.measurements && <details className="measurements no-print"><summary>Pengukuran geometri 2D</summary><Geometry data={vision.measurements}/></details>}
      {vision.measurements && vision.estimates.shape && vision.estimates.lighting!=='clipped' && <label className="no-print"><input type="checkbox" disabled={ai.ready || !!ai.busy} checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setDone([]);}}/> Kontur dahi dan rahang terlihat utuh. Gunakan estimasi lokal.</label>}
      <p><strong>Estimasi warna belum tersedia</strong> · {vision.estimates.lighting==='uneven'?'Cahaya tidak merata.':vision.estimates.lighting==='clipped'?'Area terang atau gelap kehilangan detail.':'Keseimbangan putih kamera belum terverifikasi.'} Warna berikut untuk eksplorasi, bukan hasil pengukuran kulit.</p>
      <div className="no-print"><Palette colors={colors.map((c,i)=>[c,swatches[c],['Aksen dekat wajah','Dasar pakaian','Penyeimbang'][i]])}/></div>
      {description('profile')}</div></ReportSection>
    <ReportSection id="hair" number="02" title={head}><div className="panel">{description('hair')}{picture('hair')}</div></ReportSection>
    <ReportSection id="glasses" number="03" title={labels.glasses}><div className="panel">{description('glasses')}{picture('glasses')}</div></ReportSection>
    <ReportSection id="outfit" number="04" title="Outfit untuk aktivitas Anda"><div className="panel">{description('outfit')}
      {body && <figure className="no-print"><PhotoPreview source={body} className="style-reference" label="Referensi outfit lokal"/><figcaption>Referensi lokal untuk Anda bandingkan, bukan dasar ukuran.</figcaption></figure>}{picture('outfit')}</div></ReportSection>
    <ReportSection id="grooming" number="05" title="Rutinitas perawatan"><div className="panel">{description('grooming')}</div></ReportSection>
    <ReportSection id="future" number="06" title="Future Look"><div className="panel style-copy"><p>+10 dan +20 tahun · Ilustrasi kreatif untuk dewasa, bukan prediksi ilmiah. {!ai.ready && 'Ilustrasi belum tersedia dalam mode lokal.'}</p>
      <div className="time-grid no-print"><figure><PhotoPreview source={photo} className="style-reference" label="Foto saat ini"/><figcaption>Saat ini</figcaption></figure>{picture('future10')}{picture('future20')}</div></div></ReportSection>
    <ReportSection id="plan" number="07" title="Tiga langkah pertama"><div className="panel style-copy">
      {steps.map((step,i)=><label key={i}><input className="no-print" type="checkbox" checked={!!done[i]} onChange={e=>setDone(steps.map((_,n)=>n===i?e.target.checked:!!done[n]))}/><span><strong>{['Hari ini','Besok','Minggu ini'][i]}</strong> · {step}</span></label>)}
      <p className="no-print" role="status">{done.filter(Boolean).length} dari 3 langkah ditandai.</p>
      <p>{source} · Saran gaya, bukan diagnosis, penilaian daya tarik, atau pengukuran tubuh.</p>
      <div className="no-print"><button className="secondary" onClick={reanalyze}>Analisis ulang</button></div>
    </div></ReportSection></div>
  </div></div></article>;
}
