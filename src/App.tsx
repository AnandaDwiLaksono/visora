import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ChangeEvent, MouseEvent } from 'react';
import { PhotoError, preparePhoto, releasePhoto } from './photo';
import type { Photo } from './photo';
import { Report } from './Report.tsx';
import type { VisionMessage, VisionResult } from './vision-result';
import { Arrow } from './Landing';
import { PhotoPreview } from './PhotoPreview';
import { BaselineLanding } from './BaselineLanding';
import { BaselineSample } from './BaselineSample';
import { Quiz } from './Quiz.tsx';
import { StyleQuiz } from './StyleQuiz';
import { StyleReport } from './StyleReport';
import { StudioHome } from './StudioHome';
import './studio.css';
import { IntakeQuiz } from './IntakeQuiz';
import { PersonalGuide, SampleGuide } from './PersonalGuide';
import { intakeSchema, type Intake } from './studio-v3';
import type { Profile } from './profile';
import { conflicts } from './profile';
import type { QuizAnswers } from './quiz';
import { initialTransfer, nextTransfer } from './session-status';
import type { Transfer } from './session-status';

const outcomes: Record<string, string> = {
  'no-face': 'Tidak ada wajah terdeteksi. Ambil ulang dengan wajah menghadap kamera.',
  multiple: 'Lebih dari satu wajah terdeteksi. Gunakan foto kamu sendiri.',
  cropped: 'Wajah terlalu dekat dengan tepi. Sisakan ruang di sekeliling wajah.',
  small: 'Wajah terlalu kecil. Dekatkan kamera tanpa memotong wajah.',
  pose: 'Posisi wajah kurang frontal. Tatap kamera dengan kepala tegak.',
  blur: 'Area wajah kurang tajam. Pilih foto dengan fokus yang lebih baik.',
  unclear: 'Detail wajah tidak dapat dipastikan. Coba foto lain.',
  'runtime-error': 'Pemeriksaan wajah gagal di perangkat ini. Coba ulang atau pilih foto lain.',
};

const routes = { '/': 'Beranda', '/upload': 'Foto', '/quiz': 'Kuis', '/analysis': 'Analisis', '/report': 'Laporan', '/sample-report': 'Contoh laporan' } as const;
type Route = keyof typeof routes;
const steps = ['/upload', '/quiz', '/analysis', '/report'] as const;
const routeFrom = (path: string): Route | null => Object.hasOwn(routes, path) ? path as Route : null;

export function App() {
  const [route, setRoute] = useState(() => routeFrom(location.pathname));
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [profile,setProfile] = useState<Profile>({});
  const [draft,setDraft] = useState<Profile>({});
  const [context,setContext]=useState<Intake>({}), [intake,setIntake]=useState<Intake>({});
  const replay=Boolean(import.meta.env.VISORA_STYLE_MODE);
  const legacy = Boolean(import.meta.env.VISORA_MAIN_AI_STUB);
  const aiLive = Boolean(import.meta.env.VISORA_STUDIO_LIVE);
  const firstPaint = useRef(true);
  const input = useRef<HTMLInputElement>(null);
  const image = useRef<Photo | null>(null), engine = useRef<Worker | null>(null);
  const timer = useRef<number | undefined>(undefined), revision = useRef(0);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [tone, setTone] = useState('neutral');
  const [result, setResult] = useState<VisionResult | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [permission, setPermission] = useState(false);
  const [transfer, setTransfer] = useState<Transfer>(initialTransfer);
  const [body, setBody] = useState<Photo | null>(null), [bodyConsent, setBodyConsent] = useState(false);
  const [bodyNotice, setBodyNotice] = useState('');
  const bodyInput = useRef<HTMLInputElement>(null), bodyImage = useRef<Photo | null>(null), bodyRevision = useRef(0);

  function discardBody() {
    bodyRevision.current++;
    releasePhoto(bodyImage.current?.canvas); bodyImage.current = null;
    if (bodyInput.current) bodyInput.current.value = '';
  }

  function clearBody() {
    discardBody(); setBody(null); setBodyConsent(false); setBodyNotice('');
  }

  async function selectBody(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file || !bodyConsent || !image.current) return;
    discardBody(); setBody(null); setBodyNotice('Membaca foto seluruh tubuh.');
    const current = bodyRevision.current;
    try {
      const selected = await preparePhoto(file, { bodyReference: true });
      if (current !== bodyRevision.current) { releasePhoto(selected.canvas); return; }
      bodyImage.current = selected; setBody(selected); setBodyNotice('Foto seluruh tubuh terpilih. Referensi tersedia di perangkat ini.');
    } catch (error) {
      if (current === bodyRevision.current) setBodyNotice(`${error instanceof PhotoError ? error.message : 'Foto tidak dapat dibaca.'} Kamu bisa lanjut dengan foto wajah saja.`);
    }
  }

  function discard(unmount = false) {
    if(!unmount){setContext({});setIntake({});}
    if (unmount) discardBody(); else clearBody();
    revision.current++; window.clearTimeout(timer.current);
    engine.current?.terminate(); engine.current = null;
    releasePhoto(image.current?.canvas); image.current = null;
    if (input.current) input.current.value = '';
  }
  function clear() {
    setProfile({}); setDraft({});
    discard(); setPhoto(null); setResult(null); setAnswers({}); setConfirmed(false); setPermission(false); setTransfer(initialTransfer); setBusy(false); setTone('neutral'); setNotice('Sesi foto dikosongkan.');
  }
  useEffect(() => {
    const onHide = () => flushSync(clear);
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); discard(true); };
  }, []);

  function changeRoute(next: Route | null) {
    if (next !== route && busy && (route === '/analysis' || route === '/upload')) {
      revision.current++; window.clearTimeout(timer.current); engine.current?.terminate(); engine.current = null;
      setBusy(false); setNotice(''); setTone('neutral');
    }
    setRoute(next);
  }
  function go(next: Route) {
    if (location.pathname !== next || location.hash) history.pushState(null, '', next);
    changeRoute(next);
  }
  useEffect(() => {
    const onPop = () => changeRoute(routeFrom(location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [route, busy]);
  useEffect(() => {
    document.title = route === '/' ? 'Visora — Studio gaya personal' : `Visora — ${route ? routes[route] : 'Halaman tidak ditemukan'}`;
    if (location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    } else if (!firstPaint.current) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      document.querySelector<HTMLElement>('#main h1')?.focus({ preventScroll: true });
    }
    firstPaint.current = false;
  }, [route]);

  function navigate(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element).closest('a');
    const href = anchor?.getAttribute('href');
    if (!href?.startsWith('/') || anchor?.target || anchor?.hasAttribute('download')) return;
    const [path, hash] = href.split('#');
    const next = routeFrom(path);
    if (!next) return;
    event.preventDefault();
    if (!hash) go(next);
    else {
      if (location.pathname + location.hash !== href) history.pushState(null, '', href);
      changeRoute(next);
      if (next === route) document.getElementById(hash)?.scrollIntoView();
    }
  }

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !permission) return;
    discard(); setPhoto(null); setResult(null); setConfirmed(false); setProfile({}); setDraft({}); setAnswers({}); setTransfer(initialTransfer);
    setBusy(true); setTone('neutral'); setNotice('Membaca foto di perangkat…');
    const current = revision.current;
    try {
      const next = await preparePhoto(file);
      if (current !== revision.current) { releasePhoto(next.canvas); return; }
      image.current = next; setPhoto(next);
      setBusy(false); setNotice('Foto siap.');
    } catch (error) {
      if (current === revision.current) { setBusy(false); setTone('error'); setNotice(error instanceof PhotoError ? error.message : 'Foto tidak dapat dibaca di perangkat ini.'); }
    }
  }

  async function check(selected: Photo) {
    const current = ++revision.current;
    setResult(null); setConfirmed(false);
    setBusy(true); setNotice('Memeriksa wajah di perangkat…'); setTone('neutral');
    function finish(result: VisionMessage | string) {
      if (current !== revision.current) return;
      window.clearTimeout(timer.current); setBusy(false);
      if (typeof result === 'string') { setNotice(outcomes[result] ?? result); setTone('error'); }
      else {
        setResult(result); setNotice('Pemeriksaan selesai. Panduan gaya lokal tersedia.');
        if (!legacy) { history.replaceState(null,'','/report'); setRoute('/report'); }
      }
    }
    function fail(message = 'runtime-error') {
      if (current !== revision.current) return;
      engine.current?.terminate(); engine.current = null; finish(message);
    }
    try {
      const bitmap = await createImageBitmap(selected.canvas);
      if (current !== revision.current) { bitmap.close(); return; }
      try {
        const active = engine.current ??= new Worker('/generated/vision/worker.js');
        active.onmessage = ({ data }: MessageEvent<VisionMessage>) => data === 'runtime-error' ? fail() : finish(data);
        active.onerror = event => { event.preventDefault(); fail(); };
        timer.current = window.setTimeout(() => fail('Pemeriksaan terlalu lama. Coba lagi dengan foto yang lebih kecil.'), 30_000);
        active.postMessage({ bitmap, scale: selected.scale }, [bitmap]);
      } catch { bitmap.close(); fail(); }
    } catch { fail(); }
  }

  function start() {
    if (!image.current || !permission) { go('/upload'); return; }
    if (result && !legacy) { go('/report'); return; }
    go('/analysis');
    if (!result) void check(image.current);
  }
  function reset() { go('/upload'); clear(); }
  const step = steps.findIndex(item => item === route);
  const localOnly = <details className="privacy"><summary>Bagaimana foto digunakan?</summary><p>Pemeriksaan TF.js berjalan di browser. Izin ini hanya untuk analisis lokal, bukan transfer ke AI. Reset sesi atau cabut izin untuk mengosongkan data lokal. PDF yang sudah disimpan tidak ikut dihapus.</p></details>;
  const needsPhoto = <section className="flow-card"><p className="kicker">Studio lokal</p><h1 tabIndex={-1}>Mulai dengan foto.</h1><p className="intro">Belum ada foto dalam sesi ini. Pilih foto untuk melanjutkan.</p><a href="/upload" className="primary">Siapkan foto <Arrow/></a> <a href="/sample-report" className="secondary">Buka contoh</a></section>;
  const reportRoute = route === '/sample-report' || route === '/report' && result && photo;
  return <div className={legacy ? `baseline experience${step >= 0 ? ' studio-flow' : ''}` : 'atelier'} onClick={navigate}>
    <a className="skip" href="#main">Lewati ke konten</a>
    {!legacy ? <header className="mast"><a href="/" aria-label="Visora, beranda"><img width="124" src="/design-baseline/brand-1.svg" alt="Visora"/></a>
      {step<0 ? <a href={route==='/'?'/sample-report':'/'}>{route==='/'?'Contoh hasil':'Beranda'}</a> : <><span>{import.meta.env.VISORA_STUDIO_TEST?'Uji sintetis · Offline':aiLive?'Studio gaya · AI personal':'Studio gaya'}</span>{permission && <button onClick={reset}>Reset sesi</button>}</>}
    </header> : <header className="nav"><div className="container nav-inner">
      <a href="/" aria-label="Visora, beranda"><img className="logo" src="/design-baseline/brand-1.svg" alt="Visora"/></a>
      <nav className="main-links" aria-label="Navigasi utama"><a href="/#features">Fitur</a><a href="/#how">Cara kerja</a><a href="/#faq">FAQ</a></nav>
      <div className="nav-cta"><a className="btn light sample-nav" href="/sample-report" aria-current={route === '/sample-report' ? 'page' : undefined}>Contoh laporan</a><a className="btn dark" href="/upload">Mulai analisis <span className="arrow" aria-hidden="true">↗</span></a></div>
    </div>
    </header>}
    <main id="main" tabIndex={-1} className={reportRoute || route === '/' ? undefined : 'flow-shell'}>
      {legacy && step >= 0 && <nav className={`journey${reportRoute ? ' personal-steps' : ''}`} aria-label="Tahapan studio"><ol>{steps.map((path, i) => <li key={path} aria-current={step === i ? 'step' : undefined}><span>{i + 1}</span>{routes[path]}</li>)}</ol>{(photo || permission || Object.keys(answers).length > 0) && <button type="button" className="text-action" onClick={reset}>Reset sesi</button>}</nav>}
      {route === '/' && (legacy?<BaselineLanding/>:<StudioHome/>)}
      {route === '/upload' && <><section className="studio upload-studio" id="studio" aria-labelledby="studio-title">
        <div className="studio-copy">
          <p className="kicker">Foto · Di perangkat ini</p>
          <h1 id="studio-title" tabIndex={-1}>Siapkan satu foto wajah.</h1>
          <p className="studio-note">Untuk pengguna dewasa (18+). Hijab boleh tetap dikenakan. Foto diperiksa di perangkat ini.</p>
          <ul className="guides">
            <li><span aria-hidden="true">01</span> Hadap kamera dengan kepala tegak.</li>
            <li><span aria-hidden="true">02</span> Cari cahaya lembut dan merata.</li>
            <li><span aria-hidden="true">03</span> Pastikan wajah terlihat utuh, tanpa filter.</li>
          </ul>
        </div>
        <div className="intake">
          <h2>{photo?'Foto pilihanmu':'Pilih dari perangkat'}</h2>
          {photo && <PhotoPreview source={photo.canvas} className="preview" label="Pratinjau foto terpilih"/>}
          <div className="picker">
            <label className="permission"><input id="photo-permission" type="checkbox" checked={permission} onChange={e => e.target.checked ? setPermission(true) : clear()}/> {import.meta.env.VISORA_STUDIO_TEST?'Hanya foto sintetis dewasa untuk uji lokal. Jangan gunakan foto pribadi.':aiLive?'Saya berusia 18+ dan ini foto saya sendiri. Pemeriksaan awal di perangkat; pengiriman ke AI meminta izin terpisah.':!legacy&&!replay?'Saya berusia 18+ dan berhak menggunakan foto orang dewasa ini untuk analisis lokal.':'Ini foto saya, atau saya punya izin eksplisit dari pemiliknya untuk analisis lokal.'}</label>
            <input className="sr-only" id="photo" ref={input} type="file" accept="image/jpeg,image/png" disabled={!permission} onChange={select} aria-label="Pilih foto" aria-describedby="photo-format" aria-invalid={tone === 'error' || undefined}/>
            <label className="choose" htmlFor="photo"><img src="/design-baseline/brand-2.svg" alt="" width="36" height="36"/><strong>Pilih foto</strong><span>{photo ? 'Ganti foto yang dipilih' : permission ? 'Buka galeri atau file' : 'Centang izin terlebih dahulu'}</span></label>
            <p id="photo-format">JPEG atau PNG · Maksimal 10 MB · <span>Min. 320 px per sisi</span></p>
            </div>
            {photo && <details className="outfit-profile body-reference"><summary>Foto seluruh tubuh <span>Opsional</span></summary>
            <div className="outfit-profile-inner"><p>Pilih foto dari kepala sampai sepatu. Foto wajah saja sudah cukup.</p>
              <label className="permission"><input type="checkbox" checked={bodyConsent} onChange={e => e.target.checked ? setBodyConsent(true) : clearBody()}/> Izinkan penggunaan lokal foto seluruh tubuh sebagai referensi visual outfit. {aiLive?'Foto hanya dikirim ke AI setelah izin terpisah.':'Foto tidak dikirim ke AI.'}</label>
              {body && <PhotoPreview source={body.canvas} className="body-preview" label="Pratinjau foto seluruh tubuh"/>}
              <div className="picker">
                <input className="sr-only" id="body-photo" ref={bodyInput} type="file" accept="image/jpeg,image/png" aria-label={body ? 'Ganti foto seluruh tubuh' : 'Pilih foto seluruh tubuh'} aria-describedby="photo-format" disabled={!bodyConsent} onChange={selectBody}/>
                <label className="choose" htmlFor="body-photo"><img src="/design-baseline/brand-2.svg" alt="" width="36" height="36"/><strong>{body ? 'Ganti foto seluruh tubuh' : 'Pilih foto seluruh tubuh'}</strong><span>{bodyConsent ? 'Buka galeri atau file' : 'Centang izin terlebih dahulu'}</span></label>
              </div>
              {body && <button type="button" className="text-action" onClick={() => { clearBody(); setBodyNotice('Foto seluruh tubuh dihapus.'); bodyInput.current?.closest('details')?.querySelector('summary')?.focus(); }}>Hapus foto seluruh tubuh</button>}
              <p role="status">{bodyNotice}</p>
            </div></details>}
          {(photo || busy) && <div className="actions">
            {photo && <><button type="button" className="primary" onClick={() => go('/quiz')}>Lanjut ke kuis <Arrow/></button><button type="button" className="secondary" onClick={()=>{if(!legacy){setDraft({});setProfile({});setContext({});setIntake({});}start();}}>Analisis tanpa kuis</button></>}
            <button type="button" className="text-action" onClick={() => { clear(); document.getElementById('photo-permission')?.focus(); }}>Hapus foto</button>
          </div>}
          <div className="status" role="status" aria-live="polite" aria-atomic="true" data-tone={tone}>{notice}</div>
        </div>
      </section>{localOnly}</>}
      {route === '/quiz' && (photo ? legacy ? <Quiz answers={answers} onChange={setAnswers} onFinish={() => result ? go('/report') : start()} onBack={() => go(result ? '/report' : '/upload')}/> : !replay ? <IntakeQuiz answers={intake} onChange={setIntake} onBack={()=>go(result?'/report':'/upload')} onFinish={()=>{
        const parsed=intakeSchema.safeParse(intake);
        if(!parsed.success||!parsed.data.age)return;
        setContext(parsed.data);start();
      }}/> : <StyleQuiz answers={draft} onChange={setDraft} onFinish={() => {
        if (conflicts(draft).length) return;
        setProfile(draft); if (result) go('/report'); else start();
      }} onBack={() => { setDraft(profile); go(result ? '/report' : '/upload'); }}/> : needsPhoto)}
      {route === '/analysis' && (photo ? <section className="flow-card analysis-card">
        <p className="kicker">Analisis lokal</p><h1 tabIndex={-1}>{result ? 'Laporan kamu siap.' : busy ? 'Memeriksa foto.' : 'Pemeriksaan foto'}</h1>
        <p className="intro">Visora memeriksa kejelasan foto dan proporsi wajah 2D di browser.</p>
        {busy && <progress aria-label="Analisis sedang berjalan"/>}<p className="status" role="status" aria-atomic="true" data-tone={tone}>{notice}</p>
        <div className="actions"><a className="secondary" href="/upload">Kembali ke foto</a>
          {!result && !busy && <button className="primary" onClick={() => { if (image.current) void check(image.current); }}>{tone === 'error' ? 'Analisis ulang' : 'Mulai pemeriksaan'}</button>}
          {result && <a className="primary" href="/report">Buka laporan <Arrow/></a>}</div></section> : needsPhoto)}
      {route === '/report' && (result && photo ? legacy ? <Report photo={photo.canvas} bodyReference={bodyConsent && !!body} vision={result} answers={answers} confirmed={confirmed} transfer={transfer} onTransfer={next => setTransfer(current => nextTransfer(current, next))} onConfirm={setConfirmed} onReanalyze={() => { if (image.current && permission) { go('/analysis'); void check(image.current); } }}/>
        : replay ? <StyleReport photo={photo.canvas} body={bodyConsent ? body?.canvas : undefined} vision={result} profile={profile} reanalyze={() => { if(image.current && permission){go('/analysis'); void check(image.current);} }}/>
        : <PersonalGuide photo={photo.canvas} body={bodyConsent?body?.canvas:undefined} vision={result} profile={context} reanalyze={()=>{if(image.current&&permission){go('/analysis');void check(image.current);}}}/> : needsPhoto)}
      {route === '/sample-report' && (legacy?<BaselineSample/>:replay?<StudioHome sample/>:<SampleGuide/>)}
      {route === null && <section className="flow-card"><p className="kicker">404 / Visora</p><h1 tabIndex={-1}>Halaman tidak ditemukan.</h1><a className="primary" href="/">Kembali ke beranda <Arrow/></a></section>}
    </main>
    {legacy && <footer className="container footer"><a href="/" aria-label="Visora, beranda"><img className="logo" src="/design-baseline/brand-1.svg" alt="Visora"/></a><small>Visora · Visual contoh fiktif · Pemeriksaan TF.js lokal.</small><a href="/">Kembali ke beranda ↑</a></footer>}
  </div>;
}
