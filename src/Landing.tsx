import { useState } from 'react';

export const visuals = {
  portrait: ['/editorial/portrait.jpg', 'Potret editorial dengan belahan rambut alami'],
  hair: ['/editorial/hair.jpg', 'Potret studio dengan tatanan rambut bertekstur'],
  frames: ['/editorial/frames.jpg', 'Bingkai kacamata gelap pada potret jalanan'],
  layers: ['/editorial/layers.jpg', 'Jaket cokelat dalam padu padan berlapis'],
} as const;

export function Reference({ name, eager = false }: { name: keyof typeof visuals; eager?: boolean }) {
  const [src, alt] = visuals[name];
  return <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'}/>;
}
export function Arrow() { return <span aria-hidden="true" className="arrow-chip">↗</span>; }

const features = [
  { title: 'Bingkai wajah', text: 'Lihat bagaimana rambut dan kacamata mengubah siluet.', image: 'frames' },
  { title: 'Palet dan outfit', text: 'Uji kombinasi warna dengan pakaian yang sudah Anda miliki.', image: 'layers' },
  { title: 'Rutinitas nyata', text: 'Temukan satu perubahan kecil yang bisa Anda ulang besok.', image: 'hair' },
] as const;
const previews = [
  { title: 'Warna', headline: 'Mulai dengan palet yang ingin Anda pakai.', text: 'Slate blue, berry, dan chalk adalah palet contoh, bukan pembacaan foto.' },
  { title: 'Rambut', headline: 'Coba bingkai lembut tanpa memotong.', text: 'Alihkan arah belahan dan amati perbedaan siluet dalam cahaya yang sama.' },
  { title: 'Outfit', headline: 'Ulangi satu warna, ubah teksturnya.', text: 'Padukan lapisan netral dengan satu aksen warna yang sudah Anda punya.' },
];

export function Landing() {
  const [selected, setSelected] = useState(0);
  return <div className="landing">
    <section className="hero editorial-hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="kicker">Visora / Studio gaya personal</p>
        <h1 id="hero-title">Kenali wajah.<br/><em>Temukan gaya.</em></h1>
        <p className="intro">Mulai dari satu foto. Temukan ide rambut, warna, kacamata dan outfit yang bisa langsung Anda coba.</p>
        <div className="hero-actions"><a className="primary" href="/upload">Mulai analisis <Arrow/></a><a className="secondary" href="/sample-report">Lihat contoh laporan</a></div>
        <p className="hero-trust"><span aria-hidden="true">●</span> Foto diproses di perangkat Anda.</p>
      </div>
      <figure className="hero-frame"><Reference name="portrait" eager/><figcaption><span>VISORA / STYLE STUDY</span><span>01 — Foto referensi</span></figcaption></figure>
    </section>
    <section className="landing-block" id="fitur"><div className="section-lead"><p className="kicker">01 / Eksplorasi gaya</p><h2>Detail kecil, arah gaya yang jelas.</h2><p>Bandingkan pilihan, pahami alasannya, mulai dari yang mudah dicoba.</p></div>
      <div className="feature-grid">{features.map((item, i) => <article key={item.title} className="feature-card"><Reference name={item.image}/><div><p className="kicker">0{i + 1} / Referensi</p><h3>{item.title}</h3><p>{item.text}</p></div></article>)}</div>
    </section>
    <section className="landing-block sequence" id="cara-kerja"><div className="section-lead"><p className="kicker">02 / Cara kerja</p><h2>Foto dulu. Gaya menyusul.</h2></div><ol className="step-cards">
      <li><span>01</span><h3>Pilih foto</h3><p>Gunakan satu potret wajah dalam cahaya merata.</p></li><li><span>02</span><h3>Tambahkan konteks</h3><p>Isi kuis singkat atau langsung lanjut ke analisis.</p></li><li><span>03</span><h3>Buka panduan Anda</h3><p>Jelajahi rekomendasi, pilih langkah pertama, simpan PDF.</p></li>
    </ol></section>
    <section className="landing-block preview-block" id="contoh"><div className="section-lead"><p className="kicker">03 / Pratinjau laporan</p><h2>Seperti apa hasilnya?</h2><p>Jelajahi cara laporan menyajikan pilihan. Ini contoh, bukan hasil dari foto Anda.</p><a className="secondary" href="/sample-report">Buka laporan lengkap <Arrow/></a></div>
      <div className="preview-panel"><div className="preview-controls" role="group" aria-label="Kategori pratinjau">{previews.map((item, i) => <button key={item.title} type="button" aria-pressed={selected === i} onClick={() => setSelected(i)}>{item.title}</button>)}</div><div aria-live="polite"><h3>{previews[selected].headline}</h3><p>{previews[selected].text}</p></div>{selected === 0 ? <div className="large-swatches" aria-hidden="true"><i className="slate-swatch"/><i className="berry-swatch"/><i className="chalk-swatch"/></div> : <Reference name={selected === 1 ? 'hair' : 'layers'}/>}</div>
    </section>
    <section className="landing-block faq-block" id="faq"><div className="section-lead"><p className="kicker">04 / Teknologi & privasi</p><h2>Lebih jelas sebelum mulai.</h2></div><div>
      <details open id="privasi"><summary>Ke mana foto saya dikirim?</summary><p>Tidak dikirim. TensorFlow.js memeriksa foto di browser. Saat sesi direset atau halaman dimuat ulang, data sesi dikosongkan. PDF yang Anda simpan tetap ada di perangkat.</p></details>
      <details><summary>Apa yang bisa dibaca dari foto?</summary><p>Visora mencoba membaca proporsi 2D. Sudut dan pencahayaan bisa membatasi hasil. Palet warna ditampilkan sebagai pilihan untuk dicoba, bukan hasil pengukuran undertone.</p></details>
      <details><summary>Apakah kuis wajib?</summary><p>Tidak. Jawaban opsional memberi konteks pada saran gaya dan rutinitas, bukan mengubah hasil pemeriksaan foto.</p></details>
      <details><summary>Apakah tersedia virtual try-on?</summary><p>Belum. Foto di galeri adalah referensi, bukan render dari foto Anda. Future Look dirancang sebagai eksplorasi kreatif, bukan prediksi usia.</p></details>
    </div></section>
    <section className="closing"><p className="kicker">Visora Studio</p><h2>Mulai dari satu foto.</h2><a className="primary" href="/upload">Mulai analisis <Arrow/></a></section>
  </div>;
}
