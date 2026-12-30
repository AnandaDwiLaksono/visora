import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { OutfitCard } from './OutfitCard';
import { localOutfit } from './outfit';
import { styleAdviceSchema } from './style-advice';
import type { StyleAdvice } from './style-advice';
import './g0.css';

type Session = { phase: 'idle' | 'loading' | 'fallback' } | { phase: 'ready'; advice: StyleAdvice; imageUrl: string };

export function G0Lab() {
  const [session, setSession] = useState<Session>({ phase: 'idle' });
  const active = useRef<AbortController | null>(null);
  const attempt = useRef(0);
  const start = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const report = session.phase === 'ready' || session.phase === 'fallback';
  const advice = session.phase === 'ready' ? session.advice : null;

  function clear() {
    active.current?.abort(); active.current = null;
    setSession({ phase: 'idle' });
  }
  useEffect(() => {
    const onHide = () => flushSync(clear);
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); active.current?.abort(); };
  }, []);
  useEffect(() => { if (report) heading.current?.focus(); }, [report]);

  async function run() {
    if (active.current || session.phase !== 'idle') return;
    const request = new AbortController(); active.current = request;
    setSession({ phase: 'loading' });
    try {
      const response = await fetch('/uat/g0/vision.json', { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]) });
      if (!response.ok) throw new Error('fixture_unavailable');
      const checked = styleAdviceSchema.parse(await response.json());
      // ponytail: unique URL per run; Chrome can reuse a decoded image on the same page despite no-store.
      if (!request.signal.aborted) setSession({ phase: 'ready', advice: checked, imageUrl: `/uat/g0/outfit.png?run=${++attempt.current}` });
    } catch {
      if (!request.signal.aborted) setSession({ phase: 'fallback' });
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  return <>
    <a className="skip" href="#main">Ke konten utama</a>
    <header className="site-header shell"><img className="brand" src="/generated/wordmark.svg" alt="Visora" width="141" height="42"/><a className="nav-link" href="/">Kembali ke studio</a></header>
    <main id="main" className="shell">
      <section className="lab-intake">
        <p className="kicker">Laboratorium lokal · Fixture 04B</p><h1>G0 · Simulasi gaya sintetis</h1>
        <p className="intro">Preferensi, rekomendasi dan visual berasal dari satu kasus fiktif 04B. Vision stub memutar ulang rekomendasi tervalidasi; tidak ada unggahan foto atau request inference.</p>
        <div className="actions">
          <button className="primary" type="button" ref={start} disabled={session.phase !== 'idle'} onClick={run}>Jalankan fixture sintetis</button>
          <button className="secondary" type="button" disabled={session.phase === 'idle'} onClick={() => { flushSync(clear); start.current?.focus(); }}>Reset sesi</button>
        </div>
        <p className="status" role="status">{session.phase === 'loading' ? 'Menyiapkan rekomendasi Vision stub…' : advice ? 'Rekomendasi Vision stub tervalidasi.' : ''}</p>
        {session.phase === 'fallback' && <p className="status" data-tone="error" role="alert">Vision stub tidak tersedia atau tidak valid. Saran lokal tersedia tanpa visual.</p>}
      </section>
      {report && <section className="report" aria-labelledby="g0-report-title">
        <header className="report-header"><div><p className="kicker">Visora · {advice ? 'Fixture sintetis' : 'Fallback lokal'}</p><h2 id="g0-report-title" ref={heading} tabIndex={-1}>Laporan gaya sintetis</h2></div><button className="secondary print-trigger" type="button" onClick={() => window.print()}>Simpan PDF</button><p className="report-intro">Bukan laporan personal. PDF memuat rekomendasi teks, tanpa visual.</p></header>
        {advice && <div className="report-findings">
          <article className="finding"><p className="report-label">Observasi foto fiktif · Vision stub</p><h3>Visibilitas</h3><p>{advice.photo.visibleHair}</p></article>
          <article className="finding"><p className="report-label">Interpretasi · Vision stub</p><h3>Arah gaya</h3><p>{advice.interpretation}</p></article>
        </div>}
        <section id="g0-outfit" className="recommendations" aria-label="Outfit fixture">
          <OutfitCard outfit={advice?.outfit ?? localOutfit()} mode="face-only" awaitLoad visual={session.phase === 'ready' ? { status: 'ready', src: session.imageUrl, width: 1024, height: 1536, synthetic: true } : { status: 'local' }}/>
        </section>
      </section>}
    </main>
    <footer className="site-footer shell"><span>Visora</span><span>Discover your best look.</span></footer>
  </>;
}
