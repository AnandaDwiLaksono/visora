import { useRef, useState } from 'react';

const examples = [
  ['Rambut pendek','Belahan 60:40','dengan low taper','Sapu bagian depan ke samping dan sedikit ke atas supaya dahi tetap terbuka.','Cek garis pelipis sambil memakai kacamata. Sisakan ruang untuk gagangnya.','Jaket navy','di atas krem','Kerah terang memberi jarak antara bingkai dan jaket gelap.','Remas gelombang saat lembap. Rapikan rambut di atas gagang kacamata, lalu bersihkan lensa.'],
  ['Rambut sebahu','Gelombang lembut','sepanjang bahu','Pisahkan dua helai depan dan arahkan ujungnya menjauh dari pipi saat mengering.','Untuk hari yang sibuk, satukan bagian belakang dengan ikatan longgar di tengkuk.','Blazer krem','dengan dasar navy','Atasan dan bawahan senada menjaga garis vertikal. Blazer terang memberi struktur pada bahu.','Lepaskan jepit setelah rambut kering, atur gelombang dengan jari, lalu ratakan kerah blazer.'],
  ['Hijab','Lipatan ringan','di sisi wajah','Ratakan tepian dari pelipis ke rahang. Bentangkan sisi yang lebih panjang ke bahu.','Gunakan pengait datar di bahu. Coba menoleh dan cek penutup tetap nyaman.','Tunik navy','dan hijab taupe','Kain buram dengan sisi longgar memberi ruang bergerak. Celana krem menyeimbangkan atasan gelap.','Rapikan kain di bawah dagu, cek lipatan bahu, lalu angkat tangan untuk memastikan cakupan tetap terjaga.'],
];
export function Model({index,full=false}:{index:number;full?:boolean}) {
  return <span aria-hidden="true" className={`model${full?' full':''}`} style={{backgroundPosition:`${index*50}% ${full?100:0}%`}}/>;
}
const featureList = [
  ['Hairstyle & Hijab','Tatanan sesuai tekstur, cakupan, dan waktu bersiap.'], ['Personal Color','Padukan warna utama, netral, dan aksen.'],
  ['Kacamata','Bandingkan bentuk bingkai yang relevan dengan rutinitasmu.'], ['Outfit','Susun paduan dari hari kerja sampai akhir pekan.'],
  ['Grooming','Temukan perawatan praktis yang bisa kamu ulang.'], ['Future Look','Jelajahi tampilan +10 dan +20 tahun dalam simulasi AI, bukan prediksi.'],
];
const profiles=[['Pria','Low taper & smart casual','A'],['Wanita','Soft waves & blazer','C'],['Wanita berhijab','Lipatan ringan & tunik','D']];
export function StudioHome({sample=false}:{sample?:boolean}) {
  return sample?<LegacyExample/>:<div className="showroom uat-home">
    <section className="opening" aria-labelledby="home-title">
      <div className="opening-copy"><p className="eyebrow">Studio gaya personal</p><h1 id="home-title" tabIndex={-1}>Gaya yang terasa <em>seperti dirimu.</em></h1>
      <p>Mulai dari satu foto. Temukan tatanan, warna, dan paduan yang pas dengan keseharianmu, tanpa harus menebak mulai dari mana.</p>
      <div className="actions"><a className="primary" href="/upload">Mulai Analisis <span aria-hidden="true">→</span></a><a className="secondary" href="/#examples">Lihat Contoh Hasil</a></div></div>
      <figure className="hero-look"><div className="hero-study"><div><Model index={0}/><small>Potret gaya</small></div><div><Model index={0} full/><small>Paduan lengkap</small></div></div><figcaption><span><strong>Smart casual</strong><br/>Krem oat, biru tinta, dan jaket ringan</span><small>Contoh ilustrasi AI</small></figcaption></figure>
    </section>
    <section id="features" className="home-section editorial-features"><div><p className="eyebrow">Fitur</p><h2>Satu gaya, <em>dari kepala hingga kaki.</em></h2><figure><Model index={2}/><figcaption>Contoh penataan hijab · Ilustrasi AI</figcaption></figure></div>
      <ol>{featureList.map(([name,description],i)=><li key={name}><span aria-hidden="true">0{i+1}</span><div><h3>{name}</h3><p>{description}</p></div>{i===2&&<img src="/editorial/frames.jpg" alt="" loading="lazy"/>}{i===3&&<img src="/editorial/layers.jpg" alt="" loading="lazy"/>}{i===1&&<div className="teaser-swatches" aria-hidden="true"><i/><i/><i/></div>}</li>)}</ol>
    </section>
    <section id="how" className="home-section"><p className="eyebrow">Cara kerja</p><h2>Dari foto ke <em>panduan gaya.</em></h2><ol className="home-steps">
      {[['Unggah foto','Pilih satu foto wajah dengan cahaya merata. Foto seluruh tubuh opsional.'],['Ceritakan keseharianmu','Jawab kuis singkat tentang karakteristik, aktivitas, dan kebutuhanmu.'],['Coba rekomendasinya','Bandingkan paduan, lihat cara mencobanya, lalu simpan rencanamu.']].map(([title,description],i)=><li key={title}><span>0{i+1}</span><h3>{title}</h3><p>{description}</p></li>)}
    </ol></section>
    <section id="examples" className="home-section home-examples"><p className="eyebrow">Personal Style Report</p><h2>Seperti apa <em>hasilnya?</em></h2><p>Mulai dari satu rekomendasi utama, bandingkan alternatif, lalu coba langkah hari ini.</p>
      <div className="report-teaser"><div><strong>Full Glow Up</strong><p>Smart casual · krem oat &amp; biru tinta</p></div><div className="teaser-swatches" aria-label="Contoh palet krem, biru, dan hijau"><i/><i/><i/></div><a href="/sample-report?profile=A">Buka contoh laporan <span aria-hidden="true">↗</span></a></div>
      <div className="home-profiles">{profiles.map(([name,look,id],index)=><a key={id} href={`/sample-report?profile=${id}`}><Model index={index}/><strong>{name}</strong><span>{look} <span aria-hidden="true">↗</span></span></a>)}</div><small>Contoh visual dibuat dengan AI; bukan hasil analisis pribadi.</small>
    </section>
    <section id="faq" className="home-section home-faq"><h2>Pertanyaan umum</h2>
      <details><summary>Apakah foto dikirim keluar perangkat?</summary><p>Pemeriksaan awal dilakukan di perangkat. Analisis AI eksternal memerlukan izin aktif dan hanya tersedia setelah layanan lolos pemeriksaan privasi. <a href="/upload#privacy">Cara Visora menggunakan foto</a>.</p></details>
      <details><summary>Bisakah saya menggunakan foto berhijab?</summary><p>Bisa. Kenakan hijab seperti biasa. Visora memakai cakupan yang kamu pilih sebagai batas rekomendasi.</p></details>
      <details><summary>Apakah ilustrasi sama dengan hasil sebenarnya?</summary><p>Tidak. Ilustrasi AI membantu membayangkan gaya. Warna, detail, dan kemiripan dapat berbeda.</p></details>
      <details><summary>Bisakah saya menyimpan panduannya?</summary><p>Bisa. Pilih Simpan PDF dari laporan untuk menyimpan panduan teks tanpa foto.</p></details>
    </section>
    <section className="home-final"><h2>Siap mencoba <em>gaya kamu?</em></h2><a className="primary" href="/upload">Mulai Analisis <span aria-hidden="true">→</span></a></section>
    <footer className="home-footer"><img src="/design-baseline/brand-1.svg" width="100" alt="Visora"/><span>Studio gaya personal · 18+</span><a href="/upload#privacy">Privasi foto</a></footer>
  </div>;
}
function LegacyExample() {
  const [index,setIndex]=useState(0), [tab,setTab]=useState(0);
  const zoom=useRef<HTMLDialogElement>(null);
  const [label,title,sub,how,tip,look,layer,why,routine]=examples[index];
  return <section className="showroom">

    <div id="example" tabIndex={-1}>
      <div className="row"><a href="/sample-report">Demo · Lihat panduan lengkap</a><div className="switches">{examples.map(([name],i)=><button key={name} aria-pressed={i===index} onClick={()=>setIndex(i)}><Model index={i}/>{name}</button>)}</div></div>
      <div className="spread"><figure><button className="enlarge" aria-label={`Perbesar contoh ${label}`} onClick={()=>zoom.current?.showModal()}><Model index={index} full={tab===1}/><span>Perbesar ↗</span></button><figcaption>Contoh ilustrasi AI</figcaption></figure>
        <div><div className="topics">{[index===2?'Hijab':'Rambut','Outfit','Rutinitas'].map((name,i)=><button key={name} aria-pressed={i===tab} onClick={()=>setTab(i)}>{name}</button>)}</div>
          <div aria-live="polite"><p className="eyebrow">Ke kantor · 5–10 menit</p>
          <h1 tabIndex={-1}>{tab===1?look:tab===2?'Sebelum':title} <em>{tab===1?layer:tab===2?'berangkat':sub}</em></h1>
          <p>{tab===1?why:tab===2?routine:how}</p>{tab===0 && <p className="rule">{tip}</p>}</div>
          <a className="primary" href="/upload">Coba dengan fotomu</a></div>
      </div>
    </div>
    <dialog ref={zoom} aria-label={label}><button onClick={()=>zoom.current?.close()}>Tutup</button><Model index={index} full={tab===1}/></dialog>
  </section>;
}
