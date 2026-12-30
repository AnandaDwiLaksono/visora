import { useRef, useState } from 'react';
import { Quiz } from './Quiz.tsx';
import { experimentQuestions, quizSchema } from './quiz';
import { localOutfit } from './outfit';
import { OutfitCard } from './OutfitCard';

import type { QuizAnswers } from './quiz';
import type { VisionMessage } from './vision-result';
import { styleAdviceSchema } from './style-advice';
import type { StyleAdvice } from './style-advice';
import { createHybridRun } from './hybrid';
import type { VisualState } from './hybrid';

const labels = { hair: 'Rambut', glasses: 'Kacamata', outfit: 'Outfit' };
const maintenance = { low: 'Ringan', medium: 'Sedang', high: 'Tinggi' };

async function measureFixture(): Promise<VisionMessage> {
  const response = await fetch('/design-baseline/sample-atlas.webp', { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error('fixture_unavailable');
  const atlas = await createImageBitmap(await response.blob());
  let portrait: ImageBitmap;
  try { portrait = await createImageBitmap(atlas, 0, 0, 418, 418); } finally { atlas.close(); }
  let worker: Worker | undefined;
  try {
    const active = worker = new Worker('/generated/vision/worker.js');
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('tfjs_timeout')), 30_000);
      active.onmessage = ({ data }: MessageEvent<VisionMessage>) => { clearTimeout(timer); resolve(data); };
      active.onerror = () => { clearTimeout(timer); reject(new Error('tfjs_error')); };
      try { active.postMessage({ bitmap: portrait, scale: 1 }, [portrait]); }
      catch (error) { clearTimeout(timer); reject(error); }
    });
  } finally { worker?.terminate(); portrait.close(); }
}

// ponytail: deterministic, explicitly labelled local double; replace only after live synthetic quality and route gates.
function simulatedAdvice(answers: QuizAnswers, tfjs: VisionMessage): StyleAdvice {
  const cuts = [
    { id: 'side-part', title: '60:40 Side Part + Low Taper', reason: 'Belahan rapi, sisi ringan, praktis untuk rutinitas singkat.', barber: 'Sisakan panjang atas 7–9 cm bila tersedia; taper rendah pada pelipis dan tengkuk, tanpa fade tinggi.', maintenance: 'low', styling: 'Sisir belahan 60:40 saat lembap, keringkan mengikuti arah tumbuh.' },
    { id: 'short-comma', title: 'Short Comma Hair', reason: 'Poni melengkung memberi bingkai lembut sesuai preferensi.', barber: 'Pertahankan poni 6–8 cm bila tersedia, beri layer ringan dan sisi pendek natural.', maintenance: 'medium', styling: 'Bentuk ujung poni ke dalam dengan sisir bulat dan udara hangat.' },
    { id: 'textured-crop', title: 'Textured Crop', reason: 'Pilihan singkat dengan tekstur natural dan volume terkontrol.', barber: 'Bagian atas 4–6 cm bila tersedia, point-cut ringan; rapikan sisi tanpa skin fade.', maintenance: 'low', styling: 'Ratakan dengan jari mengikuti tekstur ketika lembap.' },
  ];
  if (answers.hairStyle === 'short-comma') cuts.unshift(cuts.splice(1, 1)[0]);
  const hasGeometry = typeof tfjs !== 'string' && tfjs.measurements !== null;
  return styleAdviceSchema.parse({ photo: { contour: 'unclear', visibleHair: 'Fixture stub: rambut gelap tampak; observasi Vision belum dijalankan.' }, interpretation: `Simulasi berbasis preferensi. ${hasGeometry ? 'Geometri tersedia sebagai konteks, bukan dasar kesimpulan.' : 'Geometri ditahan; saran tidak bergantung pada bentuk wajah.'}`, hair: cuts,
    glasses: { title: 'Bingkai kotak lembut', details: 'Bingkai charcoal tipis, lensa bening; pertahankan mata dan posisi kepala.' },
    outfit: localOutfit(answers) });
}

export function HybridLab() {
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [phase, setPhase] = useState<'quiz' | 'ready' | 'tfjs' | 'report' | 'error'>('quiz');
  const [failure, setFailure] = useState('');
  const [tfjs, setTfjs] = useState<VisionMessage>();
  const [advice, setAdvice] = useState<StyleAdvice>();
  const [selected, setSelected] = useState('');
  const [visuals, setVisuals] = useState<VisualState[]>([]);
  const controller = useRef<ReturnType<typeof createHybridRun> | null>(null);
  const busy = useRef(false);
  async function analyze() {
    if (busy.current) return;
    busy.current = true; setPhase('tfjs');
    try {
      const measured = await measureFixture();
      if (measured === 'runtime-error') throw new Error(measured);
      setTfjs(measured);
      const result = simulatedAdvice(quizSchema.parse(answers), measured);
      setAdvice(result); setSelected(result.hair[0].id); setPhase('report');
    } catch (error) { setFailure(error instanceof Error && /^[a-z_-]+$/.test(error.message) ? error.message : 'runtime-error'); setPhase('error'); }
    finally { busy.current = false; }
  }
  async function visualize() {
    if (!advice || controller.current) return;
    let failGlasses = true;
    const run = createHybridRun(advice, selected, async (brief, signal) => {
      // Exercise real failure/retry state without masquerading sample assets as generated images.
      if (brief.id === 'glasses' && failGlasses) {
        failGlasses = false;
        return new Promise<string>((_, reject) => signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }));
      }
      return 'Simulasi selesai. Tidak ada piksel AI.';
    }, setVisuals, 700);
    controller.current = run; setVisuals(run.snapshot()); await run.start();
  }
  const complete = visuals.filter(x => x.status === 'ready').length;
  const settling = visuals.some(x => x.status === 'loading' || x.status === 'queued');
  const outfitStatus = visuals.find(v => v.id === 'outfit')?.status;
  return <><a className="skip" href="#main">Ke konten utama</a><header className="site-header shell"><img className="brand" src="/generated/wordmark.svg" alt="Visora" width="141" height="42"/><a className="nav-link" href="/">Kembali ke studio</a></header>
    <main id="main" className="shell"><section className="lab-intake"><p className="kicker">Laboratorium lokal · Simulasi</p><h1>Uji Hybrid AI 3.3</h1><p className="intro">Hanya potret fiktif Design Baseline. TF.js berjalan lokal; Vision dan Image memakai stub, bukan hasil AI. Tidak menerima unggahan atau mengirim foto.</p>
      {phase === 'quiz' && <Quiz steps={experimentQuestions} answers={answers} onChange={setAnswers} onFinish={() => setPhase('ready')} onBack={() => setPhase('ready')}/>}
      {(phase === 'ready' || phase === 'error') && <div className="actions"><button className="primary" onClick={analyze}>Jalankan simulasi</button><button className="secondary" onClick={() => setPhase('quiz')}>Ubah preferensi</button></div>}
      <p role="status" className="status">{phase === 'tfjs' ? 'Memeriksa foto fiktif dengan TF.js…' : phase === 'error' ? `Pemeriksaan gagal (${failure}). Coba ulang.` : phase === 'report' ? 'Rekomendasi stub tervalidasi.' : ''}</p>
    </section>
    {phase === 'report' && advice && tfjs && <section className="report" aria-labelledby="hybrid-title"><header className="report-header"><div><p className="kicker">Visora · Fixture sintetis</p><h2 id="hybrid-title">Laporan gaya sintetis</h2></div><p className="report-intro">Bukan laporan personal. Tidak ada gambar hasil generatif.</p></header>
      <div className="report-findings"><article className="finding"><p className="report-label">Observasi foto · Stub</p><h3>Visibilitas</h3><p>{advice.photo.visibleHair}</p></article><article className="finding"><p className="report-label">TF.js · Lokal</p><h3>Geometri 2D</h3><p>{typeof tfjs === 'string' ? `TF.js menahan pengukuran (${tfjs}).` : tfjs.measurements ? `${tfjs.measurements.method}: oval/pipi ${tfjs.measurements.ovalToCheek.toFixed(3)}, rahang/pipi ${tfjs.measurements.jawToCheek.toFixed(3)}. Bukan ukuran fisik.` : 'Pengukuran ditahan.'}</p></article><article className="finding"><p className="report-label">Preferensi · Kuis</p><h3>Pilihan pengguna</h3><p>{answers.hairStyle ? advice.hair.find(x => x.id === answers.hairStyle)?.title : 'Tidak ditentukan'}. {answers.outfitStyle ? 'Smart casual.' : 'Outfit tidak ditentukan.'}</p></article><article className="finding"><p className="report-label">Interpretasi AI · Stub</p><h3>Pilihan gaya</h3><p>{advice.interpretation}</p></article></div>
      <section className="recommendations" aria-label="Rekomendasi rambut"><h3>Tiga pilihan rambut</h3><fieldset className="recommendation-grid" disabled={visuals.length > 0}><legend>Pilih gaya untuk simulasi editor</legend>{advice.hair.map(h => <article className="recommendation" key={h.id}><label><input type="radio" name="chosen-hair" checked={selected === h.id} onChange={() => setSelected(h.id)}/> <strong>{h.title}</strong></label><p>{h.reason}</p><p><strong>Barber:</strong> {h.barber}</p><p><strong>Perawatan:</strong> {maintenance[h.maintenance]}</p><p><strong>Styling:</strong> {h.styling}</p></article>)}</fieldset></section>
      <section className="recommendations" aria-label="Outfit fixture"><h3>Outfit seluruh tubuh</h3><OutfitCard outfit={advice.outfit} mode="face-only" visual={outfitStatus === 'ready' ? { status: 'ready', src: '/uat/outfit-fixture.png', width: 640, height: 960, synthetic: true } : outfitStatus === 'timeout' || outfitStatus === 'failed' ? { status: 'failed' } : outfitStatus ? { status: 'loading' } : undefined}/><p>Fixture layout saja, bukan hasil edit rekomendasi.</p></section>
      {!visuals.length && <button className="primary" onClick={visualize}>Simulasikan visual</button>}
      {visuals.length > 0 && <section className="recommendations" aria-label="Visual simulasi"><h3>Visualisasi terarah</h3><p role="status">{complete} dari {visuals.length} visual selesai.{!settling && complete < visuals.length ? ' Laporan parsial tersedia.' : ''}</p><progress aria-label="Progres visual" value={complete} max={visuals.length}/><div className="recommendation-grid">{visuals.map(v => <article className="recommendation" key={v.id}><p className="report-label">{labels[v.id]}</p><h4>{v.title}</h4><p>{v.status === 'ready' ? v.result : v.status === 'timeout' ? 'Waktu habis.' : v.status === 'failed' ? 'Visual gagal.' : v.status === 'loading' ? 'Memproses simulasi…' : 'Menunggu.'}</p><details><summary>Instruksi editor</summary><p>{v.prompt}</p></details>{(v.status === 'timeout' || v.status === 'failed') && <button className="secondary" disabled={settling} onClick={() => void controller.current?.retry(v.id)}>Ulangi visual {labels[v.id]}</button>}</article>)}</div><p>Future Look +10/+20 menunggu kelulusan benchmark wajah.</p></section>}
    </section>}</main><footer className="site-footer shell"><span>Visora</span><span>Discover your best look.</span></footer></>;
}
