import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { DragEvent, MouseEvent } from 'react';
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
import { studioAiAvailable, useStudioGuide } from './useStudioGuide';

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

function dropFile(event: DragEvent<HTMLElement>, pick?: (file: File) => void) {
  event.preventDefault();
  if (event.type==='dragover') event.dataTransfer.dropEffect=pick?'copy':'none';
  const file=event.type==='drop'?event.dataTransfer.files[0]:undefined;
  if(file)pick?.(file);
}

export function App() {
  const [route, setRoute] = useState(() => routeFrom(location.pathname));
  const [answers, setAnswers] = useState<QuizAnswers>({});
  const [profile,setProfile] = useState<Profile>({});
  const [draft,setDraft] = useState<Profile>({});
  const [context,setContext]=useState<Intake>({}), [intake,setIntake]=useState<Intake>({});
  const replay=Boolean(import.meta.env.VISORA_STYLE_MODE);
  const legacy = Boolean(import.meta.env.VISORA_MAIN_AI_STUB);
  const studio = !legacy && !replay;
  const ai=useStudioGuide();
  const [analyzing,setAnalyzing]=useState(false);
  const [dropZone,setDropZone]=useState('');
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
  const [bodyBusy,setBodyBusy]=useState(false);
  const bodyInput = useRef<HTMLInputElement>(null), bodyImage = useRef<Photo | null>(null), bodyRevision = useRef(0);

  function discardBody() {
    bodyRevision.current++;
    releasePhoto(bodyImage.current?.canvas); bodyImage.current = null;
    if (bodyInput.current) bodyInput.current.value = '';
  }

  function clearBody() {
    discardBody(); setBody(null); setBodyConsent(false); setBodyNotice('');setBodyBusy(false);
  }

  async function selectBody(file?: File) {
    if (!file || (!studio&&!bodyConsent) || !image.current) return;
    ai.clear();
    discardBody(); setBody(null);setBodyBusy(true);setBodyNotice('Membaca foto seluruh tubuh.');
    const current = bodyRevision.current;
    try {
      const selected = await preparePhoto(file, { bodyReference: true });
      if (current !== bodyRevision.current) { releasePhoto(selected.canvas); return; }
      bodyImage.current = selected; setBody(selected);if(studio)setBodyConsent(true);setBodyNotice('Foto seluruh tubuh siap.');
    } catch (error) {
      if (current === bodyRevision.current) setBodyNotice(`${error instanceof PhotoError ? error.message : 'Foto tidak dapat dibaca.'} Kamu bisa lanjut dengan foto wajah saja.`);
    }finally{if(current===bodyRevision.current)setBodyBusy(false);}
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
    ai.clear();setAnalyzing(false);setDropZone('');
    setProfile({}); setDraft({});
    discard(); setPhoto(null); setResult(null); setAnswers({}); setConfirmed(false); setPermission(false); setTransfer(initialTransfer); setBusy(false); setTone('neutral'); setNotice('Sesi foto dikosongkan.');
  }
  useEffect(() => {
    const onHide = () => flushSync(clear);
    window.addEventListener('pagehide', onHide);
    return () => { window.removeEventListener('pagehide', onHide); discard(true); };
  }, []);

  function changeRoute(next: Route | null) {
    if (studio && next!==route && ((route==='/analysis'&&analyzing)||next==='/quiz'||next==='/upload')) {
      ai.clear();setAnalyzing(false);revision.current++;
      if(next==='/upload')setNotice('');
    }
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
  }, [route, busy, analyzing]);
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
    const next = routeFrom(path.split('?')[0]);
    if (!next) return;
    event.preventDefault();
    if(path.includes('?')){
      if(location.pathname+location.search!==path)history.pushState(null,'',href);
      changeRoute(next);
    }else if (!hash) go(next);
    else {
      if (location.pathname + location.hash !== href) history.pushState(null, '', href);
      changeRoute(next);
      if (next === route) document.getElementById(hash)?.scrollIntoView();
    }
  }

  async function select(file?: File) {
    if (!file || (!studio&&!permission)) return;
    ai.clear();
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

  async function check(selected: Photo, intakeForReport?:Intake, withAi=false) {
    const current = ++revision.current;
    setResult(null); setConfirmed(false);
    setBusy(true); setNotice('Memeriksa wajah di perangkat…'); setTone('neutral');
    async function finish(result: VisionMessage | string) {
      if (current !== revision.current) return;
      window.clearTimeout(timer.current); setBusy(false);
      if (typeof result === 'string') { setNotice(outcomes[result] ?? result); setTone('error'); }
      else {
        setResult(result);
        if(studio&&withAi&&intakeForReport){
          setAnalyzing(true);setNotice('Menyusun rekomendasi sesuai profilmu…');
          await ai.analyze(intakeForReport,{shape:null,lighting:result.estimates.lighting},selected.canvas,bodyImage.current?.canvas,true);
          if(current!==revision.current)return;
          setAnalyzing(false);
        }
        setNotice('Pemeriksaan selesai.');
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

  function start(profileForReport?:Intake,withAi=false) {
    if (!image.current || (!studio&&!permission)) { go('/upload'); return; }
    if (studio){
      ai.clear();go('/analysis');void check(image.current,profileForReport,withAi);return;
    }
    if (result && !legacy) { go('/report'); return; }
    go('/analysis');
    if (!result) void check(image.current);
  }
  function reset() { go('/upload'); clear(); }
  const step = steps.findIndex(item => item === route);
  const localOnly = <details className="privacy" id="privacy"><summary>Bagaimana foto digunakan?</summary><p>Pemeriksaan awal dilakukan di perangkatmu. Dalam mode AI eksternal, foto dan profil hanya dikirim setelah kamu memberi izin. {!import.meta.env.VISORA_STUDIO_LIVE&&'Pengiriman ke layanan eksternal tidak tersedia di versi ini.'}</p><details><summary>Penyimpanan dan penghapusan</summary><p>Reset sesi atau tutup halaman untuk mengosongkan sesi. PDF yang sudah disimpan tidak ikut dihapus. Jika data sudah diteruskan ke layanan AI, reset tidak menariknya kembali. {studioAiAvailable&&'Salinan untuk analisis disimpan sementara di sesi lokal, paling lama 15 menit.'}</p></details></details>;
  function picker(id:string,ref:typeof input,selected:Photo|null,pick:(file?:File)=>void,bodyPicker=false){
    const enabled=studio||(bodyPicker?bodyConsent:permission);
    return <div className="picker">
      <input className="sr-only" id={id} ref={ref} type="file" accept="image/jpeg,image/png" disabled={!enabled} onChange={e=>void pick(e.currentTarget.files?.[0])} aria-label={`${selected?'Ganti':'Pilih'} ${bodyPicker?'foto seluruh tubuh':'foto'}`} aria-describedby="photo-format" aria-invalid={!bodyPicker&&tone==='error'||undefined}/>
      <label className="choose" htmlFor={id} data-drag={dropZone===id||undefined} onDragOver={e=>dropFile(e,enabled?pick:undefined)} onDragEnter={e=>{e.preventDefault();if(enabled)setDropZone(id);}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDropZone('');}} onDrop={e=>{setDropZone('');dropFile(e,enabled?pick:undefined);}}>
        <span aria-hidden="true" className="upload-mark">↑</span><strong>{selected?'Ganti foto':bodyPicker?'Pilih foto seluruh tubuh':'Pilih foto'}</strong><span>{enabled?'atau seret file ke sini':'Centang izin terlebih dahulu'}</span>
      </label>
    </div>;
  }
  const needsPhoto = <section className="flow-card"><p className="kicker">Studio lokal</p><h1 tabIndex={-1}>Mulai dengan foto.</h1><p className="intro">Belum ada foto dalam sesi ini. Pilih foto untuk melanjutkan.</p><a href="/upload" className="primary">Siapkan foto <Arrow/></a> <a href="/sample-report" className="secondary">Buka contoh</a></section>;
  const reportRoute = route === '/sample-report' || route === '/report' && result && photo;
  return <div className={legacy ? `baseline experience${step >= 0 ? ' studio-flow' : ''}` : 'atelier'} onClick={navigate}>
    <a className="skip" href="#main">Lewati ke konten</a>
    {!legacy ? <header className={`mast${route==='/'&&studio?' mast-home':''}`}><a href="/" aria-label="Visora, beranda"><img width="124" src="/design-baseline/brand-1.svg" alt="Visora"/></a>
      {route==='/'&&studio?<><nav aria-label="Navigasi utama"><a href="/#features">Fitur</a><a href="/#how">Cara kerja</a><a href="/#faq">FAQ</a></nav><a className="primary" href="/upload">Mulai Analisis</a></>:step<0?<a href="/">Beranda</a>:<>{import.meta.env.VISORA_STUDIO_TEST&&<small>UAT sintetis · Tanpa layanan eksternal</small>}{(photo||permission)&&<button onClick={reset}>Reset sesi</button>}</>}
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
          <p className="kicker">01 · Foto</p>
          <h1 id="studio-title" tabIndex={-1}>Siapkan satu foto wajah.</h1>
          <p className="studio-note">Gunakan fotomu sendiri. Hijab boleh tetap dikenakan. {import.meta.env.VISORA_STUDIO_TEST?'Di mode uji ini, gunakan foto sintetis dewasa saja.':'Foto diperiksa di perangkat ini.'}</p>
          <ul className="guides">
            <li><span aria-hidden="true">01</span> Hadap kamera dengan kepala tegak.</li>
            <li><span aria-hidden="true">02</span> Cari cahaya lembut dan merata.</li>
            <li><span aria-hidden="true">03</span> Pastikan wajah terlihat utuh, tanpa filter.</li>
          </ul>
        </div>
        <div className="intake">
          <h2>{photo?'Foto pilihanmu':'Pilih dari perangkat'}</h2>
          {photo && <PhotoPreview source={photo.canvas} className="preview" label="Pratinjau foto terpilih"/>}
          {!studio&&<label className="permission"><input id="photo-permission" type="checkbox" checked={permission} onChange={e=>e.target.checked?setPermission(true):clear()}/> Ini foto saya, atau saya punya izin eksplisit dari pemiliknya untuk analisis lokal.</label>}
          {picker('photo',input,photo,select)}
          <p id="photo-format">JPEG atau PNG · Maksimal 10 MB · Min. 320 px per sisi</p>
            {photo && <details className="outfit-profile body-reference"><summary>Foto seluruh tubuh <span>Opsional</span></summary>
            <div className="outfit-profile-inner"><p>Pilih foto dari kepala sampai sepatu. Foto wajah saja sudah cukup.</p>
              {!studio&&<label className="permission"><input type="checkbox" checked={bodyConsent} onChange={e=>e.target.checked?setBodyConsent(true):clearBody()}/> Gunakan foto seluruh tubuh sebagai referensi lokal untuk outfit.</label>}
              {body && <PhotoPreview source={body.canvas} className="body-preview" label="Pratinjau foto seluruh tubuh"/>}
              {picker('body-photo',bodyInput,body,selectBody,true)}
              {body && <button type="button" className="text-action" onClick={() => { clearBody(); setBodyNotice('Foto seluruh tubuh dihapus.'); bodyInput.current?.closest('details')?.querySelector('summary')?.focus(); }}>Hapus foto seluruh tubuh</button>}
              <p role="status">{bodyNotice}</p>
            </div></details>}
          {(photo || busy) && <div className="actions">
            {photo && <><button type="button" className="primary" disabled={bodyBusy} onClick={() => go('/quiz')}>Lanjut ke kuis <Arrow/></button>{!studio&&<button type="button" className="secondary" onClick={()=>{if(!legacy){setDraft({});setProfile({});}start();}}>Analisis tanpa kuis</button>}</>}
            <button type="button" className="text-action" onClick={() => { clear(); (studio?input.current:document.getElementById('photo-permission'))?.focus(); }}>Hapus foto</button>
          </div>}
          <div className="status" role="status" aria-live="polite" aria-atomic="true" data-tone={tone}>{notice}</div>
        </div>
      </section>{localOnly}</>}
      {route === '/quiz' && (photo ? legacy ? <Quiz answers={answers} onChange={setAnswers} onFinish={() => result ? go('/report') : start()} onBack={() => go(result?'/report':'/upload')}/> : !replay ? <IntakeQuiz answers={intake} body={!!body} aiAvailable={studioAiAvailable} mockAi={Boolean(import.meta.env.VISORA_STUDIO_TEST)} onChange={setIntake} onBack={()=>go(result?'/report':'/upload')} onFinish={withAi=>{
        const parsed=intakeSchema.safeParse(intake);
        if(!parsed.success||!parsed.data.age)return;
        setContext(parsed.data);start(parsed.data,withAi);
      }}/> : <StyleQuiz answers={draft} onChange={setDraft} onFinish={() => {
        if (conflicts(draft).length) return;
        setProfile(draft); if (result) go('/report'); else start();
      }} onBack={() => { setDraft(profile); go(result ? '/report' : '/upload'); }}/> : needsPhoto)}
      {route === '/analysis' && (photo ? <section className="flow-card analysis-card">
        <p className="kicker">03 · Analisis</p><h1 tabIndex={-1}>{analyzing?'Merangkai gaya untukmu.':result?'Laporan kamu siap.':busy?'Memeriksa foto.':'Pemeriksaan foto'}</h1>
        <p className="intro">{analyzing?'Rekomendasi akan tampil lebih dulu. Ilustrasi menyusul.':'Visora memeriksa apakah wajah terlihat jelas.'}</p>
        {(busy||analyzing)&&<progress aria-label="Analisis sedang berjalan"/>}<p className="status" role="status" aria-atomic="true" data-tone={tone}>{notice}</p>
        <div className="actions"><a className="secondary" href="/upload">Kembali ke foto</a>
          {analyzing&&<button className="secondary" onClick={()=>{revision.current++;ai.clear();setAnalyzing(false);go('/report');}}>Batalkan AI, lihat panduan lokal</button>}
          {!result&&!busy&&!analyzing&&(studio?<a className="primary" href="/quiz">Kembali ke kuis <Arrow/></a>:<button className="primary" onClick={()=>{if(image.current)void check(image.current);}}>Analisis ulang</button>)}
          {result&&!analyzing&&<a className="primary" href="/report">Buka laporan <Arrow/></a>}</div></section> : needsPhoto)}
      {route === '/report' && (result && photo ? legacy ? <Report photo={photo.canvas} bodyReference={bodyConsent && !!body} vision={result} answers={answers} confirmed={confirmed} transfer={transfer} onTransfer={next => setTransfer(current => nextTransfer(current, next))} onConfirm={setConfirmed} onReanalyze={() => { if (image.current && permission) { go('/analysis'); void check(image.current); } }}/>
        : replay ? <StyleReport photo={photo.canvas} body={bodyConsent ? body?.canvas : undefined} vision={result} profile={profile} reanalyze={() => { if(image.current && permission){go('/analysis'); void check(image.current);} }}/>
        : context.age?<PersonalGuide photo={photo.canvas} body={body?.canvas} vision={result} profile={context} ai={ai} reanalyze={()=>go('/quiz')}/>:needsPhoto : needsPhoto)}
      {route === '/sample-report' && (legacy?<BaselineSample/>:replay?<StudioHome sample/>:<SampleGuide/>)}
      {route === null && <section className="flow-card"><p className="kicker">404 / Visora</p><h1 tabIndex={-1}>Halaman tidak ditemukan.</h1><a className="primary" href="/">Kembali ke beranda <Arrow/></a></section>}
    </main>
    {legacy && <footer className="container footer"><a href="/" aria-label="Visora, beranda"><img className="logo" src="/design-baseline/brand-1.svg" alt="Visora"/></a><small>Visora · Visual contoh fiktif · Pemeriksaan TF.js lokal.</small><a href="/">Kembali ke beranda ↑</a></footer>}
  </div>;
}
