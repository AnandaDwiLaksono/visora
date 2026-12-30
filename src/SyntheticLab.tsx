import { useEffect, useRef, useState } from 'react';
import { fixtureReportSchema } from './analysis-contract';
import type { FixtureReport } from './analysis-contract';
import { moduleNames } from './report';

const shapeNames = { oval: 'Oval', round: 'Bulat', square: 'Persegi', oblong: 'Memanjang', heart: 'Hati', diamond: 'Berlian' };
const colorNames = { warm: 'Hangat', cool: 'Dingin', neutral: 'Netral' };
const focusNames = { framing: 'Bingkai wajah', palette: 'Palet warna', routine: 'Rutinitas' };

export function SyntheticLab() {
  const [report, setReport] = useState<FixtureReport | null>(null);
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => { if (report) document.getElementById('report-title')?.focus(); }, [report]);
  async function run() {
    if (active.current) return;
    const cancel = new AbortController(); active.current = cancel;
    setReport(null); setFailed(false); setBusy(true);
    try {
      const response = await fetch('/api/analysis/fixture', { method: 'POST', headers: { 'x-visora-fixture': 'synthetic' }, cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(65_000)]) });
      if (!response.ok) throw new Error('unavailable');
      const checked = fixtureReportSchema.parse(await response.json());
      if (!cancel.signal.aborted) setReport(checked);
    } catch { if (!cancel.signal.aborted) setFailed(true); }
    finally { if (active.current === cancel) { active.current = null; setBusy(false); } }
  }
  return <>
    <a className="skip" href="#main">Ke konten utama</a>
    <header className="site-header shell"><img className="brand" src="/generated/wordmark.svg" alt="Visora" width="141" height="42"/><a className="nav-link" href="/">Kembali ke studio</a></header>
    <main id="main" className="shell">
      <section className="lab-intake">
        <p className="kicker">Laboratorium lokal · Development only</p><h1>Uji Hybrid AI</h1>
        <p className="intro">Hanya geometri, patch warna, dan PNG buatan server dikirim ke provider yang dikonfigurasi. Tidak ada foto, pengukuran wajah manusia, atau preferensi sesi yang dikirim. Jalankan hanya setelah rute sintetis dan biaya disetujui.</p>
        <div className="actions"><button className="primary" type="button" disabled={busy} onClick={run}>Jalankan fixture sintetis</button>{failed && <button className="secondary" type="button" onClick={run}>Coba lagi</button>}</div>
        <div className="status" role="status">{busy ? 'Menjalankan fixture sintetis…' : ''}</div>
        {failed && <p className="status" data-tone="error" role="alert">AI atau backend tidak tersedia, atau respons tidak valid. Laporan tidak dibuat. Periksa konfigurasi lokal lalu coba lagi.</p>}
      </section>
      {report && <section className="report" aria-labelledby="report-title" id="report">
        <header className="report-header"><div><p className="kicker">Visora · Validasi fixture</p><h2 id="report-title" tabIndex={-1}>Laporan Hybrid sintetis</h2></div><button className="secondary print-trigger" type="button" onClick={() => window.print()}>Simpan PDF</button>
          <p className="report-intro">Bukan analisis foto manusia. Pengukuran dibuat Computer Vision dari geometri sintetis; model hanya memilih fokus dan mengurutkan saran dari katalog Visora. Hasil tidak menunjukkan akurasi pada manusia.</p>
        </header>
        <dl className="report-meta"><div><dt>Sumber</dt><dd>Sintetis</dd></div><div><dt>Model</dt><dd>{report.model}</dd></div><div><dt>Kontrak / latensi provider</dt><dd>{report.version} · {report.elapsedMs.toLocaleString('id-ID')} ms</dd></div></dl>
        <div className="report-findings">
          <article className="finding"><p className="report-label">Computer Vision · fixture</p><h3>Geometri 2D</h3><p className="finding-result">{shapeNames[report.estimates.shape]}</p><p>Rasio panjang oval / lebar pipi: {report.measurements.ovalToCheek.toLocaleString('id-ID', { maximumFractionDigits: 3 })}. Tanpa satuan; bukan ukuran fisik.</p></article>
          <article className="finding"><p className="report-label">Warna · fixture</p><h3>Arah warna</h3><p className="finding-result">{colorNames[report.estimates.color]}</p><p>Patch sintetis dengan iluminan terkontrol. Tidak memberikan estimasi undertone manusia.</p></article>
        </div>
        <section className="recommendations" aria-labelledby="ideas-title"><h3 id="ideas-title">Prioritas gaya</h3><p className="report-intro">Fokus interpretasi Generative AI: {focusNames[report.interpretation.focus]}. Urutan ditentukan model; isi rekomendasi bersumber dari katalog.</p>
          <div className="recommendation-grid">{report.recommendations.map((item, index) => <article className="recommendation" key={item.category}><p className="report-label">0{index + 1} / {moduleNames[item.category]}</p><div className="idea"><h4 lang="en">{item.title}</h4><p className="idea-source">{item.source === 'synthetic-estimate' ? 'Estimasi sintetis' : 'Panduan umum'}</p><p><strong>Coba:</strong> <span lang="en">{item.step}</span></p></div></article>)}</div>
        </section>
      </section>}
    </main>
    <footer className="site-footer shell"><span>Visora</span><span>Discover your best look.</span></footer>
  </>;
}
