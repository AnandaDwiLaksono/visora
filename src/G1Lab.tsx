import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { z } from 'zod';
import { OutfitCard } from './OutfitCard';
import type { OutfitVisual } from './OutfitCard';
import { localOutfit } from './outfit';
import { styleAdviceSchema } from './style-advice';
import type { StyleAdvice } from './style-advice';
import './g0.css';

const visionResult = z.strictObject({ runId: z.uuidv4(), advice: styleAdviceSchema });
const fallback = localOutfit({ goal: 'outfit', fit: 'slim', context: 'formal', clothingSize: 'M', outfitStyle: 'smart-casual', palette: 'cool' });
const action = (route: 'vision' | 'image' | 'run', id?: string, signal?: AbortSignal) => fetch(`/uat/g1/${route}`, {
  method: route === 'run' ? 'DELETE' : 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error', signal, keepalive: route === 'run',
  headers: { 'X-Visora-G1-Intent': 'synthetic-outfit', ...(id && { 'X-Visora-G1-Run': id }) },
});
const clear = (run: Run | null) => {
  run?.controller.abort();
  if (run?.src) URL.revokeObjectURL(run.src);
  if (run?.id) void action('run', run.id).catch(() => {});
};
type Run = { controller: AbortController; id?: string; src?: string };
type State = { phase: 'idle' | 'vision' | 'fallback'; timeout?: boolean } | { phase: 'report'; advice: StyleAdvice; visual: OutfitVisual; timeout?: boolean };

export function G1Lab() {
  const [session, setSession] = useState<State>({ phase: 'idle' });
  const [spent, setSpent] = useState(false);
  const active = useRef<Run | null>(null);
  const started = useRef(false);
  const start = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const report = session.phase === 'report' || session.phase === 'fallback';
  const advice = session.phase === 'report' ? session.advice : null;

  function reset() {
    const run = active.current; active.current = null;
    clear(run);
    setSession({ phase: 'idle' });
  }
  useEffect(() => {
    const onHide = () => flushSync(reset);
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); const run = active.current; active.current = null; clear(run); };
  }, []);
  useEffect(() => { if (report) heading.current?.focus(); }, [report]);

  async function run() {
    if (started.current) return;
    started.current = true;
    setSpent(true);
    const current: Run = { controller: new AbortController() }; active.current = current;
    const valid = () => active.current === current && !current.controller.signal.aborted;
    const visionSignal = AbortSignal.any([current.controller.signal, AbortSignal.timeout(70_000)]);
    let next: StyleAdvice;
    setSession({ phase: 'vision' });
    try {
      const response = await action('vision', undefined, visionSignal);
      if (!response.ok) throw new Error(response.status === 504 ? 'timeout' : 'vision_failed');
      const checked = visionResult.parse(await response.json());
      if (!valid() || visionSignal.aborted) {
        void action('run', checked.runId).catch(() => {});
        visionSignal.throwIfAborted(); return;
      }
      current.id = checked.runId;
      next = checked.advice;
    } catch (error) {
      if (valid()) setSession({ phase: 'fallback', timeout: visionSignal.aborted || (error instanceof Error && error.message === 'timeout') });
      return;
    }
    setSession({ phase: 'report', advice: next, visual: { status: 'loading' } });
    const imageSignal = AbortSignal.any([current.controller.signal, AbortSignal.timeout(130_000)]);
    try {
      const response = await action('image', current.id, imageSignal);
      if (!response.ok) throw new Error(response.status === 504 ? 'timeout' : 'image_failed');
      const width = Number(response.headers.get('x-visora-image-width')), height = Number(response.headers.get('x-visora-image-height'));
      if (response.headers.get('content-type') !== 'image/png' || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width * height > 16_000_000 || (width * 3 !== height * 2 && width * 4 !== height * 3)) throw new Error('invalid_image');
      const blob = await response.blob();
      if (!valid()) return;
      imageSignal.throwIfAborted();
      if (!blob.size || blob.size > 4_000_000) throw new Error('invalid_image');
      const decoded = await createImageBitmap(blob);
      const matches = decoded.width === width && decoded.height === height; decoded.close();
      if (!valid()) return;
      imageSignal.throwIfAborted();
      if (!matches) throw new Error('invalid_image');
      current.src = URL.createObjectURL(blob);
      setSession({ phase: 'report', advice: next, visual: { status: 'ready', src: current.src, width, height, synthetic: true } });
    } catch (error) {
      if (valid()) setSession({ phase: 'report', advice: next, visual: { status: 'failed' }, timeout: imageSignal.aborted || (error instanceof Error && error.message === 'timeout') });
    }
  }

  return <>
    <a className="skip" href="#main">Ke konten utama</a>
    <header className="site-header shell"><img className="brand" src="/generated/wordmark.svg" alt="Visora" width="141" height="42"/><a className="nav-link" href="/">Kembali ke studio</a></header>
    <main id="main" className="shell">
      <section id="g1-intake" className="lab-intake">
        <p className="kicker">Laboratorium lokal · Fixture 04B</p><h1>G1 · Integrasi AI sintetis</h1>
        <p className="intro">Satu kasus fiktif 04B, satu visual Outfit Face-only. Jalankan hanya setelah persetujuan Project Owner. Tidak ada unggahan foto.</p>
        <div className="actions">
          <button className="primary" type="button" ref={start} aria-disabled={spent} onClick={run}>Jalankan fixture sintetis</button>
          <button className="secondary" type="button" disabled={session.phase === 'idle'} onClick={() => { flushSync(reset); start.current?.focus(); }}>Reset sesi</button>
        </div>
        <p className="status" role="status">{session.phase === 'vision' ? 'Menyiapkan rekomendasi Vision…' : advice ? 'Rekomendasi Vision tervalidasi.' : spent && session.phase === 'idle' ? 'Sesi direset. Reset tidak membuka percobaan baru.' : ''}</p>
        {session.phase === 'fallback' && <p className="status" data-tone="error" role="alert">Vision tidak tersedia atau tidak valid. Saran lokal tersedia tanpa visual.</p>}
        {session.timeout && <p className="status" data-tone="error" role="alert">Batas waktu terlampaui. Gateway mungkin masih memproses atau mengenakan biaya.</p>}
      </section>
      {report && <section className="report" aria-labelledby="g1-report-title">
        <header className="report-header"><div><p className="kicker">Visora · {advice ? 'AI live · Kasus fiktif' : 'Fallback lokal'}</p><h2 id="g1-report-title" ref={heading} tabIndex={-1}>Laporan gaya sintetis</h2></div><button className="secondary print-trigger" type="button" onClick={() => window.print()}>Simpan PDF</button><p className="report-intro">Bukan laporan personal. PDF memuat rekomendasi teks, tanpa visual.</p></header>
        {advice && <div className="report-findings">
          <article className="finding"><p className="report-label">Observasi foto fiktif · Vision gateway</p><h3>Visibilitas</h3><p>{advice.photo.visibleHair}</p></article>
          <article className="finding"><p className="report-label">Interpretasi · Vision gateway</p><h3>Arah gaya</h3><p>{advice.interpretation}</p></article>
        </div>}
        <section id="g1-outfit" className="recommendations" aria-label="Outfit fixture">
          <OutfitCard outfit={advice?.outfit ?? fallback} mode="face-only" visual={session.phase === 'report' ? session.visual : { status: 'local' }}/>
        </section>
      </section>}
    </main>
    <footer className="site-footer shell"><span>Visora</span><span>Discover your best look.</span></footer>
  </>;
}
