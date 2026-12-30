import { useRef, useState } from 'react';
import { Palette, ReportNavigation } from './report-ui';

const samplePalette = [
  ["Navy", "#334361", "Coba overshirt navy dengan atasan cream."],
  ["Olive", "#788467", "Coba knit polo olive dengan celana stone."],
  ["Taupe", "#997f70", "Jadikan taupe sebagai warna celana atau aksesori."],
  ["Cream", "#f1e8d9", "Gunakan cream sebagai lapisan dasar yang cerah."],
  ["Charcoal", "#454953", "Pakai charcoal untuk celana bahan atau blazer."],
  ["Sage", "#a4ae99", "Pilih sage untuk atasan kasual dengan celana off-white."],
  ["Stone", "#c8c3b7", "Padukan stone dengan atasan navy atau hitam lembut."],
  ["Berry", "#86586b", "Gunakan berry sebagai aksen kecil untuk variasi."]
] as const;

const details = {
  sidepart: ['Panduan 60:40 Side Part', 'p1', ['Low taper di sekitar pelipis dan tengkuk, tidak terlalu tinggi.', 'Sisakan panjang bagian depan agar bisa ditata membelah 60:40 dan dikembangkan menjadi comma hair.', 'Kurangi volume secara bertahap, pertahankan tekstur natural.', 'Blow dry ke arah belahan; gunakan sedikit styling cream jika dibutuhkan.']],
  comma: ['Short Comma Hair', 'p2', ['Biarkan bagian depan bertambah panjang untuk lengkung yang rileks. Arahkan poni melengkung ke dalam saat mengeringkan.', 'Jangan memotong poni terlalu pendek jika ingin transisi dari side part.']],
  sweep: ['Natural Side Sweep', 'p0', ['Atur belahan mengikuti pertumbuhan rambut alami. Arahkan bagian depan ke samping saat sedikit lembap dan keringkan tanpa menarik akar terlalu kuat.']],
  glasses: ['Panduan memilih soft rectangle', 'p3', ['Frame mengikuti lebar wajah dan tidak melebihi pelipis secara berlebihan.', 'Pastikan bridge nyaman dan tidak mudah melorot.', 'Coba warna charcoal atau navy dalam cahaya sehari-hari.']],
} as const;

const futureLooks = [['Saat ini', 'p0', 'Potret model fiktif saat ini'], ['+10 tahun', 'p4', 'Ilustrasi kreatif usia bertambah sepuluh tahun'], ['+20 tahun', 'p5', 'Ilustrasi kreatif usia bertambah dua puluh tahun']] as const;

export function BaselineSample() {
 const [saved, setSaved] = useState(false);
 const [count, setCount] = useState(0);
 const [detail, setDetail] = useState<keyof typeof details>('sidepart');
 const dialog = useRef<HTMLDialogElement>(null);
 const zoomDialog = useRef<HTMLDialogElement>(null);
 const [zoom, setZoom] = useState<(typeof futureLooks)[number]>(futureLooks[0]);
 function open(id: keyof typeof details) {
  setDetail(id);
  dialog.current?.showModal();
 }
 const [title, photo, steps] = details[detail];
 return <>

 <div className="report-shell">
  <aside className="report-side" aria-label="Navigasi laporan">
   <div className="side-label">Laporan gaya personal</div>
   <ReportNavigation/>
   <div className="side-bottom"><small>Contoh visual · profil fiktif</small></div>
  </aside>
  <div>
   <ReportNavigation mobile/>
   <div className="report-content">
    <div className="report-top"><div><span className="tag">Sample report · data fiktif</span><h1 tabIndex={-1} id="sample-report-title">Personal Style Report</h1><p>Contoh personalisasi untuk profil pria dewasa dengan preferensi smart casual.</p></div><div className="actions no-print"><a href="/" className="btn light">Beranda</a><button className="btn dark" type="button" onClick={() => window.print()}>Simpan PDF <span className="arrow">↓</span></button></div></div>
    <section className="r-section" id="overview">
     <div className="overview"><div className="photo p0" role="img" aria-label="Foto baseline profil fiktif"></div><div className="overview-right"><span className="baseline-inline-0 tag dark-tag">Arah gaya contoh</span><h2>Modern clean.</h2><p>Gaya rapi untuk lingkungan kantor, dengan tekstur rambut natural dan kombinasi warna tenang. Prioritasnya: side part pendek yang mudah ditata, tetapi cukup fleksibel untuk dikembangkan menjadi comma hair.</p><div className="chips"><span>Rambut bergelombang</span><span>Smart casual</span><span>5–15 menit styling</span></div></div></div>
     <div className="summary-row"><div className="summary-card"><img src="/design-baseline/brand-3.svg" alt=""/><div><small>Prioritas pertama</small><strong>60:40 side part</strong></div></div><div className="summary-card"><img src="/design-baseline/brand-4.svg" alt=""/><div><small>Palet eksplorasi</small><strong>Neutral muted</strong></div></div><div className="summary-card"><img src="/design-baseline/brand-5.svg" alt=""/><div><small>Gaya pakaian</small><strong>Smart casual</strong></div></div></div>
    </section>
    <section className="r-section" id="profile">
     <div className="r-heading"><div><h2>Profil wajah &amp; warna</h2><p>Karakteristik visual dan palet yang mendukung preferensi.</p></div><span className="tag neutral">Data contoh</span></div>
     <div className="face-color">
      <article className="panel face-card"><div className="photo p0" role="img" aria-label="Potret fiktif untuk ilustrasi profil wajah"></div><div><span className="tag neutral">Profil ilustratif</span><h3>Oval–memanjang</h3><p>Contoh kontur yang lebih panjang daripada lebar dengan rahang membulat. Arah styling: volume natural di sisi wajah.</p><ul className="face-points"><li>Tekstur ringan di bagian depan</li><li>Hindari volume atas berlebihan jika ingin kesan lebih seimbang</li></ul></div></article>
      <article className="panel palette-card"><h3>Neutral muted</h3><p>Palet berdasarkan preferensi contoh, bukan penetapan undertone. Pilih warna untuk melihat ide pemakaian.</p><Palette colors={samplePalette}/></article>
     </div>
    </section>
    <section className="r-section" id="hair">
     <div className="r-heading"><div><h2>Rekomendasi gaya rambut</h2><p>Gaya pendek yang rapi dan dapat dikembangkan saat rambut memanjang.</p></div><span className="tag neutral">Ilustrasi AI</span></div>
     <article className="panel hair-main"><div className="photo p1" role="img" aria-label="Simulasi fiktif 60:40 side part dengan low taper"></div><div className="hair-main-copy"><span className="tag">Pilihan utama · contoh</span><h3>60:40 Side Part<br/>+ Low Taper</h3><p>Untuk profil contoh yang menyukai comma hair, tetapi membutuhkan potongan pendek untuk bekerja. Taper rendah menjaga sisi terlihat rapi sementara bagian depan tetap cukup panjang untuk ditata.</p><div className="info-grid"><div><span>Tingkat perawatan</span>Ringan–menengah</div><div><span>Styling harian</span>5–10 menit</div><div><span>Tekstur</span>Natural / bergelombang</div><div><span>Hasil yang dicari</span>Rapi &amp; fleksibel</div></div><div className="actions no-print"><button className="btn dark" type="button" onClick={() => open('sidepart')}>Panduan ke barber →</button><button type="button" className="btn light bookmark" aria-pressed={saved} onClick={() => setSaved(!saved)}>{saved ? "★ Gaya tersimpan" : "☆ Simpan gaya"}</button></div></div></article>
     <div className="recommend-grid">
      <article className="panel rec-card"><div className="photo p2" role="img" aria-label="Contoh short comma hair"></div><div><span className="tag neutral">Alternatif</span><h3>Short Comma Hair</h3><p>Untuk poni yang lebih melengkung saat bagian depan bertambah panjang.</p><button className="link-button" type="button" onClick={() => open('comma')}>Lihat cara styling →</button></div></article>
      <article className="panel rec-card"><div className="photo p0" role="img" aria-label="Contoh tekstur natural rambut model"></div><div><span className="tag neutral">Tanpa potong</span><h3>Natural Side Sweep</h3><p>Eksplorasi arah belahan dan tekstur dengan rambut yang sudah ada.</p><button className="link-button" type="button" onClick={() => open('sweep')}>Lihat cara styling →</button></div></article>
     </div>
    </section>
    <section className="r-section" id="glasses">
     <div className="r-heading"><div><h2>Kacamata &amp; aksesori</h2><p>Gunakan bentuk frame sebagai arah eksplorasi, utamakan nyaman dipakai.</p></div></div>
     <article className="panel hair-main"><div className="photo p3" role="img" aria-label="Ilustrasi AI model berkacamata frame persegi lembut"></div><div className="hair-main-copy"><span className="tag neutral">Ilustrasi AI · contoh</span><h3>Soft Rectangle</h3><p>Frame persegi lembut memberi kontras dengan kontur rahang membulat dalam contoh profil. Coba ukuran yang mengikuti lebar wajah tanpa menekan pelipis.</p><div className="info-grid"><div><span>Frame</span>Tipis, persegi lembut</div><div><span>Warna</span>Charcoal / navy</div></div><div className="actions no-print"><button className="btn light" type="button" onClick={() => open('glasses')}>Panduan memilih frame →</button></div></div></article>
    </section>
    <section className="r-section" id="outfit">
     <div className="r-heading"><div><h2>Outfit untuk keseharian</h2><p>Dua formula pakaian yang bisa diulang dengan isi lemari sendiri.</p></div><span className="tag neutral">Referensi AI</span></div>
     <div className="outfits">
      <article className="panel outfit"><div className="photo p6" role="img" aria-label="Contoh outfit navy overshirt, cream shirt, stone trousers"></div><div><span className="tag">Kantor</span><h3>Smart casual</h3><p>Overshirt navy, kaus cream, celana stone. Siluet bersih, warna tenang, mudah dibawa ke suasana formal ringan.</p><div className="tiny-colors"><i className="baseline-inline-1"></i><i className="baseline-inline-10"></i><i className="baseline-inline-9"></i></div></div></article>
      <article className="panel outfit"><div className="photo p7" role="img" aria-label="Contoh outfit sage knit polo dan celana off-white"></div><div><span className="tag neutral">Akhir pekan</span><h3>Relaxed minimal</h3><p>Knit polo sage, celana off-white. Gunakan tekstur kain sebagai aksen agar sederhana tetapi berkarakter.</p><div className="tiny-colors"><i className="baseline-inline-7"></i><i className="baseline-inline-10"></i></div></div></article>
     </div>
    </section>
    <section className="r-section" id="grooming">
     <div className="r-heading"><div><h2>Rutinitas grooming</h2><p>Langkah sederhana yang sesuai dengan waktu styling contoh.</p></div></div>
     <div className="grooming"><article className="panel"><small>Rambut · 5 menit</small><h3>Rapikan belahan</h3><p>Gunakan sisir dan keringkan rambut mengikuti arah 60:40. Coba tekstur natural tanpa produk berlebihan.</p></article><article className="panel"><small>Kacamata · 1 menit</small><h3>Frame yang bersih</h3><p>Bersihkan lensa dan cek posisi frame agar tidak mudah melorot atau menekan.</p></article><article className="panel"><small>Outfit · 2 menit</small><h3>Ulangi formula</h3><p>Pilih satu warna dasar, satu lapisan luar, dan satu aksen kecil dari palet.</p></article></div>
    </section>
    <section className="r-section" id="future">
     <div className="r-heading"><div><h2>Future Look</h2><p>Eksplorasi visual kreatif pada karakter fiktif yang sama.</p></div><span className="tag neutral">Bukan prediksi</span></div>
     <div className="panel future-panel"><div className="future-grid">{futureLooks.map(look => <figure className="future-card" key={look[0]}><button type="button" className={`photo future-zoom ${look[1]}`} aria-label={`Perbesar Future Look: ${look[0]}`} onClick={() => { setZoom(look); zoomDialog.current?.showModal(); }}><span aria-hidden="true">⤢</span></button><figcaption>{look[0]}</figcaption></figure>)}</div><p>Gambar dibuat sebagai konsep visual AI. Bukan prediksi penuaan dan bukan hasil pemrosesan foto pengguna.</p></div>
    </section>
    <section className="r-section" id="plan">
     <div className="r-heading"><div><h2>Rencana aksi 7 hari</h2><p>Pilih langkah yang ingin dicoba. Checklist disimpan hanya selama halaman terbuka.</p></div></div>
     <article className="panel action-card"><div className="daylist" onChange={e => setCount(e.currentTarget.querySelectorAll("input:checked").length)}><label className="day-row"><input type="checkbox"/><div><strong>Hari 1 · Coba belahan 60:40</strong><span>Mulai dengan panjang rambut saat ini, sebelum memutuskan potong.</span></div></label><label className="day-row"><input type="checkbox"/><div><strong>Hari 2–3 · Bandingkan outfit</strong><span>Uji navy + cream dan sage + stone dalam pencahayaan yang sama.</span></div></label><label className="day-row"><input type="checkbox"/><div><strong>Hari 4–7 · Bawa referensi ke barber</strong><span>Bahas taper rendah dan panjang depan yang fleksibel.</span></div></label></div><p id="plan-status" aria-live="polite" className="baseline-inline-14">{count} dari 3 langkah ditandai.</p></article>
    </section>
    <p className="report-foot">Visora · Sample report. Semua rekomendasi, profil, dan visual adalah contoh desain.</p>
   </div>
  </div>
 </div>

 <dialog className="dialog" ref={dialog} aria-labelledby="sample-detail-title" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
  <div className="dialog-head"><h2 id="sample-detail-title">{title}</h2><button type="button" className="close" aria-label="Tutup dialog" onClick={() => dialog.current?.close()}>×</button></div>
  <div className={`photo ${photo}`} role="img" aria-label="Ilustrasi contoh, bukan foto pengguna"/>
  <ul>{steps.map(step => <li key={step}>{step}</li>)}</ul>
 </dialog>
 <dialog className="dialog future-dialog no-print" ref={zoomDialog} aria-labelledby="future-zoom-title" onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
  <div className="dialog-head"><h2 id="future-zoom-title">Future Look: {zoom[0]}</h2><button type="button" className="close" aria-label="Tutup dialog" onClick={() => zoomDialog.current?.close()}>×</button></div>
  <div className={`photo ${zoom[1]}`} role="img" aria-label={zoom[2]}/>
 </dialog>
 </>;
}
