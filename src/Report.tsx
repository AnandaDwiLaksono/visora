import { lazy, Suspense, useState } from 'react';
import { defaults, makeReport } from './report';
import type { Option } from './report';
import type { QuizAnswers } from './quiz';
import type { VisionResult } from './vision-result';
import { Palette, ReportNavigation } from './report-ui';
import { PhotoPreview } from './PhotoPreview';
import { OutfitCard } from './OutfitCard';
import type { ReportAi } from './MainAiStub';
import { reportStatus } from './session-status';
import type { Transfer } from './session-status';

const MainAiStub = import.meta.env.VISORA_MAIN_AI_STUB ? lazy(() => import('./MainAiStub').then(({ MainAiStub }) => ({ default: MainAiStub }))) : null;
const mode = import.meta.env.VISORA_MAIN_PERSONAL_TEST ? 'personal-test' : import.meta.env.VISORA_MAIN_LIVE_ID ? 'synthetic-live' : MainAiStub ? 'stub' : 'local';

type Category = keyof ReturnType<typeof makeReport>['recommendations'];
const labels = { hairstyle: 'Gaya rambut', eyewear: 'Kacamata', outfit: 'Outfit', grooming: 'Grooming' };
const ids = { hairstyle: 'hair', eyewear: 'glasses', outfit: 'outfit', grooming: 'grooming' };
const headings = { hairstyle: 'Rekomendasi gaya rambut', eyewear: 'Kacamata & aksesori', outfit: 'Outfit untuk keseharian', grooming: 'Rutinitas grooming' };

const shapes = { oval: 'Oval', round: 'Bulat', square: 'Persegi', oblong: 'Memanjang', heart: 'Hati', diamond: 'Berlian' };
const lighting = {
  clipped: 'Sebagian area wajah terlalu terang atau gelap. Coba cahaya lembut dari depan.',
  uneven: 'Cahaya kiri dan kanan tidak merata. Coba hadap jendela tanpa sorotan langsung.',
  unverified: 'White balance dan warna sumber cahaya tidak dapat dipastikan dari satu foto.',
};

export function Geometry({ data }: { data: NonNullable<VisionResult['measurements']> }) {
  const scale = Math.min(124, 150 / Math.max(1, data.ovalToCheek, data.jawToCheek));
  const rows = [['Panjang oval', data.ovalToCheek], ['Lebar pipi', 1], ['Lebar rahang', data.jawToCheek]] as const;
  return <figure className="geometry"><svg viewBox="0 0 300 119" role="img" aria-label="Diagram rasio lokal terhadap lebar pipi">
    {rows.map(([label, ratio], i) => <g key={label} transform={`translate(0 ${i * 37 + 14})`}><text x="9" y="13" fill="currentColor" fontSize="12">{label}</text><rect x="106" y="2" width={ratio * scale} height="14" rx="7" fill={i === 1 ? '#52639e' : '#a4b6ff'}/><text x={114 + ratio * scale} y="13" fill="currentColor" fontSize="12">{ratio.toLocaleString('id-ID', { maximumFractionDigits: 2 })}</text></g>)}
  </svg><figcaption>Rasio relatif dari TF.js. Bukan ukuran fisik.</figcaption></figure>;
}

function StyleSketch({ category, alternate }: { category: Category; alternate: boolean }) {
  const shape = {
    hairstyle: alternate ? 'M19 49 Q16 13 48 14 Q80 14 77 49 M25 43 Q46 37 63 22 M48 15 Q48 35 70 43' : 'M18 58 Q11 11 48 12 Q84 12 78 58 M20 47 Q45 44 53 17 M54 18 Q60 38 76 47',
    eyewear: alternate ? 'M15 36 L37 36 Q45 36 44 46 L43 53 Q43 59 34 59 H21 Q15 59 15 52 Z M52 46 Q51 36 59 36 H81 V52 Q81 59 75 59 H62 Q53 59 53 53 Z M44 44 Q48 40 52 44' : 'M14 47 A15 11 0 1 0 44 47 A15 11 0 1 0 14 47 M52 47 A15 11 0 1 0 82 47 A15 11 0 1 0 52 47 M44 46 Q48 42 52 46',
    outfit: alternate ? 'M27 24 L14 33 L9 71 H26 V45 M69 24 L82 33 L87 71 H70 V45 M27 24 L38 16 L48 28 L58 16 L69 24 L70 75 H26 Z M48 28 V75' : 'M28 21 L13 30 L9 65 H25 V40 M68 21 L83 30 L87 65 H71 V40 M28 21 L38 17 Q48 31 58 17 L68 21 L71 74 H25 Z',
    grooming: alternate ? 'M25 31 A23 23 0 1 0 71 31 A23 23 0 1 0 25 31 M48 31 V19 M48 31 L58 36 M32 63 H65 M39 72 H57' : 'M20 59 L64 20 Q69 15 74 20 L78 24 Q83 29 78 34 L37 73 Q32 77 28 73 Z M37 45 L44 52 M44 38 L51 45 M51 31 L58 38 M58 24 L65 31',
  }[category];
  return <svg className="style-sketch" viewBox="0 0 96 86" aria-hidden="true"><path d={shape} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}


function Idea({ item }: { item: Option }) {
  return <div className="hair-main-copy"><span className="tag neutral">{item.source} · {item.effort}</span><h3>{item.title}</h3><p>{item.reason}</p><p><strong>Coba:</strong> {item.step}</p></div>;
}

export function Report({ photo, bodyReference, vision, answers, confirmed, transfer, onTransfer, onConfirm, onReanalyze }: {
  photo: HTMLCanvasElement; bodyReference: boolean; vision: VisionResult; answers: QuizAnswers; confirmed: boolean;
  transfer: Transfer; onTransfer: (next: Transfer) => void;
  onConfirm: (value: boolean) => void; onReanalyze: () => void;
}) {
  const report = makeReport(vision, defaults, confirmed, answers);
  const status = reportStatus(mode, transfer);
  const [done, mark] = useState<Record<string, boolean>>({});
  const first = report.priority[0];
  const choice = report.recommendations[first][0];
  const shape = report.shape ? `${shapes[report.shape]} · tentatif` : 'Belum dapat dipastikan';
  const steps = [choice.step, 'Bandingkan dua warna di cahaya alami yang sama.', 'Ulangi kombinasi yang paling nyaman.'];
  const render = (ai: ReportAi = {}) => <section className="personal-report" aria-labelledby="report-title" id="report">
   <div className="report-shell">
    <aside className="report-side"><div className="side-label">Laporan gaya personal</div><ReportNavigation/><div className="side-bottom"><small>{status.label}<br/>{status.transfer}</small></div></aside>
    <div>
     <ReportNavigation mobile/>
     <div className="report-content">
      <header className="report-top"><div><span className="tag">{status.label}</span><h1 id="report-title" tabIndex={-1}>Laporan gaya Anda</h1><p>Preferensi gaya dan eksplorasi proporsi 2D dengan TF.js lokal.</p><p role="status">{status.transfer}</p></div><div className="actions no-print"><button type="button" className="btn light" onClick={onReanalyze}>Analisis ulang</button><button type="button" className="btn dark" onClick={() => window.print()}>Simpan PDF</button></div></header>
      <p className="report-print-note no-print">Pilih Simpan sebagai PDF di dialog cetak. Foto, visual AI, dan rasio wajah tidak disertakan.</p>
      <section id="overview" className="r-section">
       <div className="overview"><PhotoPreview source={photo} className="local-photo no-print" label="Pratinjau foto Anda pada ringkasan"/><div className="overview-right"><span className="tag dark-tag">Ringkasan · {choice.source}</span><h2>{choice.title}</h2><p>{choice.reason} {choice.step}</p><div className="actions no-print"><a className="btn tinted" href={`#${ids[first]}`}>Lihat saran utama</a><a className="btn light" href="/quiz">Ubah preferensi</a></div></div></div>
       <div className="summary-row"><article className="panel summary-card"><small>Profil wajah</small><strong>{shape}</strong></article><article className="panel summary-card"><small>Mulai dari</small><strong>{labels[first]}</strong></article><article className="panel summary-card"><small>Sumber palet</small><strong>{report.color.source}</strong></article></div>
      </section>
      <section id="profile" className="r-section">
       <div className="r-heading"><div><h2>Profil wajah &amp; warna</h2><p>Pengukuran lokal dan palet untuk dicoba.</p></div><span className="tag neutral">Estimasi terbatas</span></div>
       <div className="face-color">
        <article className="panel face-card"><div className="local-illustration" aria-hidden="true"><img src="/design-baseline/brand-2.svg" alt="" width="48" height="48"/></div><div><span className="tag neutral">Proporsi 2D</span><h3>{shape}</h3><p>{report.shape ? 'Kategori tentatif, belum tervalidasi. Gunakan hanya sebagai ide eksplorasi.' : vision.estimates.shape ? 'Konfirmasi visibilitas kontur untuk membuka estimasi tentatif.' : 'Sinyal geometri belum cukup stabil untuk menetapkan kategori.'}</p>{vision.estimates.shape && <label className="confirmation"><input type="checkbox" checked={confirmed} onChange={e => onConfirm(e.target.checked)}/> Kontur dahi dan rahang terlihat utuh, tidak tertutup rambut atau benda.</label>}{report.measurements && <details className="measurements"><summary>Pengukuran geometri 2D</summary><Geometry data={report.measurements}/></details>}</div></article>
        <article className="panel palette-card"><span className="tag neutral">{report.color.source}</span><h3>Palet eksplorasi</h3><p><strong>Estimasi foto ditahan</strong>. {lighting[report.lighting]} Palet ini bukan penentuan undertone.</p><Palette colors={report.color.palette.map(([name, hex], i) => [name, hex, report.recommendations.outfit[i % 2].step] as const)}/></article>
       </div>{ai.color}
      </section>
      {report.priority.map(category => <section id={ids[category]} key={category} className="r-section" data-category={category}>
       <div className="r-heading"><div><h2>{headings[category]}</h2><p>{category === 'outfit' ? 'Padukan item yang sudah Anda miliki.' : category === 'grooming' ? 'Rutinitas sesuai kenyamanan dan waktu Anda.' : 'Opsi untuk dieksplorasi. Sketsa bukan visualisasi wajah atau tubuh Anda.'}</p></div></div>
       {category === 'outfit' ? <div className="report-outfit-stack"><OutfitCard outfit={report.outfit} mode={bodyReference ? 'body-reference' : 'face-only'} visual={{ status: 'local' }}/>{ai.outfit}</div> : <div className={category === 'grooming' ? 'grooming' : 'outfits'}>{report.recommendations[category].map((item, i) => <article key={item.title} className={`panel ${category === 'grooming' ? '' : 'outfit'}`}>{category !== 'grooming' && <div className="local-illustration"><StyleSketch category={category} alternate={category === 'eyewear' ? item.title.includes('bersudut') : i === 1}/></div>}<Idea item={item}/></article>)}</div>}
       {category === 'hairstyle' ? ai.hair : category === 'eyewear' ? ai.glasses : category === 'grooming' ? ai.grooming : null}
      </section>)}
      <section id="future" className="r-section"><div className="r-heading"><div><h2>Future Look</h2><p>Ilustrasi kreatif, bukan prediksi ilmiah.</p></div></div><div className="panel future-panel local-future"><figure className="future-card no-print"><PhotoPreview source={photo} className="local-photo" label="Pratinjau foto Anda saat ini"/><figcaption>Saat ini · Pratinjau lokal</figcaption></figure><div><h3>+10 dan +20 tahun</h3><p>Mode lokal tidak membuat simulasi usia.</p><a className="no-print" href="/sample-report#future">Lihat contoh fiktif</a></div></div>{ai.future}</section>
      <section id="plan" className="r-section"><div className="r-heading"><div><h2>Rencana aksi 7 hari</h2><p>Tiga langkah pertama. Checklist hanya selama laporan terbuka.</p></div></div><div className="panel action-card"><div className="daylist">{steps.map((step, i) => <label className="day-row" key={step}><input type="checkbox" checked={Boolean(done[step])} onChange={e => mark({ ...done, [step]: e.target.checked })}/><span><strong>{['Hari ini', 'Besok', 'Minggu ini'][i]}</strong><span>{step}</span></span></label>)}</div><p className="report-progress" aria-live="polite">{steps.filter(step => done[step]).length} dari 3 langkah ditandai.</p></div>{ai.plan}</section>
     </div>
    </div>
   </div>
  </section>;
  return MainAiStub ? <Suspense fallback={render()}><MainAiStub photo={photo} answers={answers} onTransfer={onTransfer}>{render}</MainAiStub></Suspense> : render();
}
