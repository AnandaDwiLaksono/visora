/* Approved baseline landing, wired to the local photo flow. */
export function BaselineLanding() {
 return <>

 <div className="container">
  <section className="hero">
   <div className="hero-copy">
    <div className="demo-notice">Studio gaya personal · contoh visual</div>
    <h1 tabIndex={-1}>Temukan gaya yang <span>paling kamu.</span></h1>
    <p>Temukan gaya rambut atau hijab, warna, dan kombinasi pakaian yang sesuai dengan aktivitas dan pilihanmu.</p>
    <div className="actions"><a className="btn dark" href="/upload">Mulai analisis <span className="arrow" aria-hidden="true">→</span></a><a className="btn light" href="/sample-report">Lihat contoh hasil</a></div>
    <div className="trust"><span>Foto tetap lokal</span><span>Tanpa pembayaran</span><span>Kontrol data pribadi</span></div>
   </div>
   <div className="hero-board" aria-label="Contoh laporan visual yang menggunakan model fiktif">
    <div className="board-primary">
     <figure><div className="photo p1" role="img" aria-label="Contoh rambut dengan belahan samping"></div><figcaption><span>Rambut</span><span className="tag">60:40</span></figcaption></figure>
     <div className="hero-note"><strong>Clean &amp; effortless.</strong><small>Rambut rapi, warna netral, cocok untuk aktivitas kantor.</small></div>
    </div>
    <div className="board-right">
     <figure><div className="photo p8" role="img" aria-label="Contoh model dengan gaya editorial"></div><figcaption>Gaya personal</figcaption></figure>
     <div className="mini-palette"><h3>Warna untuk dieksplorasi</h3><div className="mini-colors" aria-label="Palet navy, olive, taupe, cream"><i className="baseline-inline-1"></i><i className="baseline-inline-3"></i><i className="baseline-inline-8"></i><i className="baseline-inline-10"></i></div></div>
    </div>
    <p className="hero-caption">Ilustrasi AI dengan model fiktif. Mode lokal memberi panduan teks tanpa membuat gambar baru.</p>
   </div>
  </section>
  <div className="strip" aria-label="Kategori analisis"><span><img src="/design-baseline/brand-2.svg" alt=""/>Profil wajah</span><span><img src="/design-baseline/brand-3.svg" alt=""/>Rambut &amp; hijab</span><span><img src="/design-baseline/brand-4.svg" alt=""/>Palet warna</span><span><img src="/design-baseline/brand-5.svg" alt=""/>Gaya personal</span></div>
  <section className="section" id="features">
   <div className="section-heading"><div><h2>Satu foto. Banyak kemungkinan.</h2><p>Jelajahi pilihan yang relevan dengan fitur wajah, preferensi, dan keseharianmu.</p></div><a className="btn light" href="/sample-report">Jelajahi semua bagian <span className="arrow">→</span></a></div>
   <div className="features">
    <article className="panel feature"><div className="photo p1" role="img" aria-label="Contoh rambut pendek dengan belahan samping"></div><div className="feature-body"><h3>Rambut atau hijab</h3><p>Pilih panduan potongan rambut atau cara menata hijab sesuai panjang penutup yang diinginkan.</p></div></article>
    <article className="panel feature"><div className="feature-image-palette" role="img" aria-label="Sampel palet navy, olive, taupe, dan cream"><div className="baseline-inline-1 fabric">Navy</div><div className="baseline-inline-3 fabric">Olive</div><div className="baseline-inline-5 fabric">Taupe</div><div className="baseline-inline-11 fabric">Cream</div></div><div className="feature-body"><h3>Palet warna personal</h3><p>Eksplorasi kombinasi yang mudah diterapkan pada pakaian.</p></div></article>
    <article className="panel feature"><div className="photo p3" role="img" aria-label="Bingkai kacamata persegi lembut pada model pria"></div><div className="feature-body"><h3>Kacamata &amp; aksesori</h3><p>Bandingkan bingkai berbeda sesuai proporsi dan selera.</p></div></article>
    <article className="panel feature"><div className="photo p6" role="img" aria-label="Outfit smart casual navy dan cream"></div><div className="feature-body"><h3>Personal style guide</h3><p>Ide outfit yang bisa dipakai ulang dari hari kerja hingga akhir pekan.</p></div></article>
   </div>
  </section>
  <section className="section" id="how">
   <div className="workflow">
    <div><h2>Gaya personal, dalam tiga langkah.</h2><p>Siapkan foto, tambahkan preferensi, lalu jelajahi panduan.</p></div>
    <div className="steps">
     <div className="step"><div className="step-no">1</div><h3>Siapkan foto</h3><p>Pilih potret yang jelas dengan pencahayaan merata.</p></div>
     <div className="step"><div className="step-no">2</div><h3>Kenali tujuanmu</h3><p>Isi kuis gaya sesuai kebutuhan, atau lewati.</p></div>
     <div className="step"><div className="step-no">3</div><h3>Jelajahi hasil</h3><p>Temukan gaya, palet, dan langkah yang bisa dicoba.</p></div>
    </div>
   </div>
  </section>
  <section className="section" id="preview">
   <div className="peek">
    <div className="peek-copy"><h2>Lebih dari sekadar hasil analisis.</h2><p>Laporan dirancang seperti personal style guide: dari alasan rekomendasi hingga contoh visual dan langkah praktis.</p><a className="btn dark" href="/sample-report">Buka contoh personal report <span className="arrow">→</span></a></div>
    <figure className="peek-mock">
     <div className="peek-inner"><div className="photo p0" role="img" aria-label="Foto baseline model fiktif"></div><div className="peek-title"><span className="tag">Contoh report</span><strong className="baseline-inline-12">Modern clean</strong><p>Rambut pendek · Smart casual · Perawatan ringan</p></div><div className="peek-tile"><div className="photo p1" role="img" aria-label="Contoh side part"></div><h3 className="baseline-inline-15">60:40 Side Part</h3><p>Prioritas gaya</p></div><div className="peek-tile"><div className="photo p6" role="img" aria-label="Outfit navy cream"></div><h3 className="baseline-inline-15">Smart casual</h3><p>Palet netral</p></div></div>
     <figcaption className="baseline-inline-13">Contoh data dan ilustrasi — bukan hasil analisis pengguna.</figcaption>
    </figure>
   </div>
  </section>
  <section className="section" id="faq">
   <div className="faq"><div><h2>Yang perlu kamu tahu.</h2></div><div>
    <details><summary>Bisakah saya melihat contoh tanpa foto?</summary><p>Bisa. Foto baru diperlukan untuk analisis personal bagi pengguna dewasa. Hijab boleh tetap dikenakan.</p></details>
    <details><summary>Apakah hasil rekomendasinya pasti cocok?</summary><p>Tidak selalu. Coba satu perubahan dulu. Jika kontur wajah kurang jelas, panduan tetap bisa mengikuti aktivitas dan preferensimu.</p></details>
    <details><summary>Apakah gambar Future Look merupakan prediksi?</summary><p>Tidak. Future Look dirancang sebagai simulasi visual kreatif, bukan prediksi penuaan atau kesehatan.</p></details>
    <details><summary>Apakah foto saya dikirim ke AI eksternal?</summary><p>Tidak dalam mode lokal. Foto diperiksa di browser. Gunakan Reset sesi untuk menghapus foto dan jawaban dari sesi ini.</p></details>
   </div></div>
  </section>
  <div className="cta-bar"><div><h2>Mulai dari gaya yang kamu sukai.</h2><p>Mulai dengan foto Anda, atau jelajahi laporan contoh.</p></div><a className="btn dark" href="/upload">Mulai analisis <span className="arrow">↗</span></a></div>
 </div>

 </>;
}
