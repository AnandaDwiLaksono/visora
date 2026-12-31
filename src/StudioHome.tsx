import { useRef, useState } from 'react';

const examples = [
  ['Rambut pendek','Belahan 60:40','dengan low taper','Sapu bagian depan ke samping dan sedikit ke atas supaya dahi tetap terbuka.','Cek garis pelipis sambil memakai kacamata. Sisakan ruang untuk gagangnya.','Jaket navy','di atas krem','Kerah terang memberi jarak antara bingkai dan jaket gelap.','Remas gelombang saat lembap. Rapikan rambut di atas gagang kacamata, lalu bersihkan lensa.'],
  ['Rambut sebahu','Gelombang lembut','sepanjang bahu','Pisahkan dua helai depan dan arahkan ujungnya menjauh dari pipi saat mengering.','Untuk hari yang sibuk, satukan bagian belakang dengan ikatan longgar di tengkuk.','Blazer krem','dengan dasar navy','Atasan dan bawahan senada menjaga garis vertikal. Blazer terang memberi struktur pada bahu.','Lepaskan jepit setelah rambut kering, atur gelombang dengan jari, lalu ratakan kerah blazer.'],
  ['Hijab','Lipatan ringan','di sisi wajah','Ratakan tepian dari pelipis ke rahang. Bentangkan sisi yang lebih panjang ke bahu.','Gunakan pengait datar di bahu. Coba menoleh dan cek penutup tetap nyaman.','Tunik navy','dan hijab taupe','Kain buram dengan sisi longgar memberi ruang bergerak. Celana krem menyeimbangkan atasan gelap.','Rapikan kain di bawah dagu, cek lipatan bahu, lalu angkat tangan untuk memastikan cakupan tetap terjaga.'],
];
export function Model({index,full=false}:{index:number;full?:boolean}) {
  return <span aria-hidden="true" className={`model${full?' full':''}`} style={{backgroundPosition:`${index*50}% ${full?100:0}%`}}/>;
}
export function StudioHome({sample=false}:{sample?:boolean}) {
  const [index,setIndex]=useState(0), [tab,setTab]=useState(0);
  const zoom=useRef<HTMLDialogElement>(null);
  const [label,title,sub,how,tip,look,layer,why,routine]=examples[index];
  return <section className="showroom">
    {!sample && <div className="opening"><div><p className="eyebrow">Studio gaya personal</p><h1 tabIndex={-1}>Gaya yang cocok <em>untuk harimu.</em></h1>
      <p>Mulai dari satu foto. Dapatkan cara menata rambut atau hijab, memadukan warna dan memilih pakaian sesuai waktumu.</p>
      <a className="primary" href="/upload">Mulai analisis <span aria-hidden="true">→</span></a><small>{import.meta.env.VISORA_STUDIO_LIVE?'AI aktif · Foto dikirim hanya setelah izinmu':'Mode lokal · Foto tetap di perangkat'} · Untuk usia 18+</small></div>
      <div><div className="triptych">{examples.map(([name],i)=><button key={name} aria-pressed={i===index} onClick={()=>{setIndex(i);setTab(0);document.getElementById('example')?.focus();}}><Model index={i}/>{name}</button>)}</div><small>Ilustrasi AI · Tiga model fiktif. Pilih untuk melihat contoh.</small></div>
    </div>}
    <div id="example" tabIndex={-1}>
      <div className="row"><a href="/sample-report">Demo · Lihat panduan lengkap</a><div className="switches">{examples.map(([name],i)=><button key={name} aria-pressed={i===index} onClick={()=>setIndex(i)}><Model index={i}/>{name}</button>)}</div></div>
      <div className="spread"><figure><button className="enlarge" aria-label={`Perbesar contoh ${label}`} onClick={()=>zoom.current?.showModal()}><Model index={index} full={tab===1}/><span>Perbesar ↗</span></button><figcaption>Ilustrasi AI · Model fiktif, bukan hasil personal</figcaption></figure>
        <div><div className="topics">{[index===2?'Hijab':'Rambut','Outfit','Rutinitas'].map((name,i)=><button key={name} aria-pressed={i===tab} onClick={()=>setTab(i)}>{name}</button>)}</div>
          <div aria-live="polite"><p className="eyebrow">Ke kantor · 5–10 menit</p>
          {sample?<h1 tabIndex={-1}>{tab===1?look:tab===2?'Sebelum':title} <em>{tab===1?layer:tab===2?'berangkat':sub}</em></h1>:<h2>{tab===1?look:tab===2?'Sebelum':title} <em>{tab===1?layer:tab===2?'berangkat':sub}</em></h2>}
          <p>{tab===1?why:tab===2?routine:how}</p>{tab===0 && <p className="rule">{tip}</p>}</div>
          <a className={sample?'primary':'secondary'} href="/upload">Coba dengan fotomu</a></div>
      </div>
    </div>
    <dialog ref={zoom} aria-label={label}><button onClick={()=>zoom.current?.close()}>Tutup</button><Model index={index} full={tab===1}/></dialog>
  </section>;
}
