import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { mainAiBase, mainAiNotice, mainLiveBase, mainLiveNotice, mainPersonalBase, mainPersonalNotice, mainPortraits, mainVisionSchema, receiptSchema } from './main-ai-contract';
import type { MainVision, MainPortrait } from './main-ai-contract';
import type { QuizAnswers } from './quiz';
import type { Transfer } from './session-status';

import { canonicalJson } from './canonical-json';
import { outfitPrompt } from './outfit';
import { OutfitCard } from './OutfitCard';
import type { OutfitVisual } from './OutfitCard';

const digest = async (bytes: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
const utf8 = new TextEncoder();

export type ReportAi = Partial<Record<'hair' | 'glasses' | 'outfit' | 'future' | 'grooming' | 'color' | 'plan', ReactNode>>;
const liveId = import.meta.env.VISORA_MAIN_LIVE_ID as string;
const personal = Boolean(import.meta.env.VISORA_MAIN_PERSONAL_TEST);
const source = liveId ? 'Vision sintetis live' : personal ? 'Vision personal · uji offline' : 'Vision stub';
const imageLabel = liveId ? 'Image sintetis live' : personal ? 'Image personal · uji offline' : 'Image stub';
const labels = { outfit: 'Outfit', hair: 'Rambut', glasses: 'Kacamata', future10: 'Future Look +10', future20: 'Future Look +20' };
type Slot = keyof typeof labels;
type Visual = { status: 'loading' | 'failed' | 'removed'; message?: string } | { status: 'ready'; src: string; width: number; height: number; sha: string; synthetic: true };
const pathFor = (slot: Slot) => slot === 'outfit' ? '/image' : `/image/${slot}`;
function proofFor(vision: MainVision, slot: Slot, parent?: string): Record<string, string> {
  return slot === 'outfit' ? { 'X-Visora-Outfit-Sha256': vision.outfitSha256, 'X-Visora-Brief-Sha256': vision.briefSha256 } :
    { 'X-Visora-Advice-Sha256': vision.adviceSha256, 'X-Visora-Choice': mainPortraits[slot].choice, ...(parent ? { 'X-Visora-Parent-Sha256': parent } : {}) };
}

export function MainAiStub({ children, photo, answers, onTransfer }: { children: (ai: ReportAi) => ReactNode; photo: HTMLCanvasElement; answers: QuizAnswers; onTransfer: (transfer: Transfer) => void }) {
  const [result, setResult] = useState<MainVision>();
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'failed' | 'timeout' | 'cancelled'>('idle');
  const dialog = useRef<HTMLDialogElement>(null), trigger = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null), run = useRef<string | null>(null);
  const attempted = useRef(false);
  const [visuals, setVisuals] = useState<Partial<Record<Slot, Visual>>>({});
  const [selection, select] = useState<Slot>('outfit');
  const imageDialog = useRef<HTMLDialogElement>(null), imageTrigger = useRef<HTMLButtonElement>(null);
  const urls = useRef<Partial<Record<Slot, string>>>({}), used = useRef(new Set<Slot>()), job = useRef<Slot | null>(null);
  const session = useRef<string | undefined>(undefined);
  const eligibility = useRef<HTMLInputElement>(null);

  function call(path: string, id: string, options: { method?: 'POST' | 'DELETE'; receipt?: string; signal?: AbortSignal; keepalive?: boolean; proof?: Record<string, string>; body?: string } = {}) {
    const { method = 'POST', receipt, signal, keepalive, proof, body } = options;
    return fetch(`${liveId ? mainLiveBase : personal ? mainPersonalBase : mainAiBase}${path}`, { method, signal, keepalive, body, credentials: 'omit', cache: 'no-store', redirect: 'error',
      headers: { 'X-Visora-Run': id, 'X-Visora-Notice': liveId ? mainLiveNotice : personal ? mainPersonalNotice : mainAiNotice, ...(session.current && { 'X-Visora-Session': session.current }), ...(receipt && { 'X-Visora-Receipt': receipt }), ...(body && { 'Content-Type': 'application/json' }),
        ...proof } });
  }

  function invalidate() {
    const id = run.current;
    run.current = null;
    active.current?.abort(); active.current = null;
    for (const src of Object.values(urls.current)) URL.revokeObjectURL(src);
    urls.current = {}; used.current.clear(); job.current = null;
    if (id) void call('/run', id, { method: 'DELETE', keepalive: true }).catch(() => {});
  }
  useEffect(() => invalidate, []);

  async function start() {
    if (personal && !eligibility.current?.checked) { eligibility.current?.focus(); return; }
    dialog.current?.close();
    if (attempted.current || active.current) return;
    attempted.current = true;
    const id = run.current = liveId || crypto.randomUUID();
    if (liveId || personal) session.current = crypto.randomUUID();
    const request = active.current = new AbortController();
    const deadline = AbortSignal.timeout(liveId ? 65_000 : 5_000);
    const signal = AbortSignal.any([request.signal, deadline]);
    setState('loading');
    try {
      const grant = await call('/vision/consent', id, { signal });
      if (!grant.ok) throw Error('consent');
      const { receipt } = receiptSchema.parse(await grant.json());
      signal.throwIfAborted();
      const body = personal ? personalPayload(photo, answers) : undefined;
      if (liveId || personal) onTransfer('attempted');
      const response = await call('/vision', id, { receipt, signal, body });
      if (!response.ok) throw Error('vision');
      const checked = mainVisionSchema.parse(await response.json());
      const outfit = checked.advice.outfit;
      if (checked.runId !== id || await digest(utf8.encode(canonicalJson(checked.advice)).buffer) !== checked.adviceSha256 ||
          await digest(utf8.encode(canonicalJson(outfit)).buffer) !== checked.outfitSha256 ||
          await digest(utf8.encode(outfitPrompt(outfit, 'face-only')).buffer) !== checked.briefSha256) throw Error('lineage');
      signal.throwIfAborted();
      if (liveId || personal) onTransfer('confirmed');
      setResult(checked); setState('ready');
    } catch {
      if (!request.signal.aborted) {
        setState(deadline.aborted ? 'timeout' : 'failed'); invalidate();
      }
    } finally {
      if (active.current === request) active.current = null;
    }
  }

  const ten = visuals.future10, parentSha = ten?.status === 'ready' ? ten.sha : undefined;
  function clearImage(slot: Slot, status: 'failed' | 'removed', message: string) {
    const affected = slot === 'future10' ? [slot, 'future20'] as const : [slot];
    if (job.current && affected.some(key => key === job.current)) { active.current?.abort(); active.current = null; job.current = null; }
    for (const key of affected) {
      const src = urls.current[key];
      if (src) URL.revokeObjectURL(src);
      delete urls.current[key]; used.current.add(key);
    }
    if (run.current && result) void call(pathFor(slot), run.current, { method: 'DELETE', proof: proofFor(result, slot) }).catch(() => {});
    setVisuals(v => ({ ...v, [slot]: { status, message }, ...(slot === 'future10' && { future20: undefined }) }));
  }

  async function startImage(slot: Slot) {
    imageDialog.current?.close();
    const id = run.current, lineage = result;
    if (!id || !lineage || lineage.runId !== id || active.current || used.current.has(slot) || (slot === 'future20' && !parentSha)) return;
    used.current.add(slot); job.current = slot;
    const path = pathFor(slot), parent = slot === 'future20' ? parentSha : undefined, proof = proofFor(lineage, slot, parent);
    const request = active.current = new AbortController(), deadline = AbortSignal.timeout(liveId ? 125_000 : 5_000);
    const signal = AbortSignal.any([request.signal, deadline]);
    setVisuals(v => ({ ...v, [slot]: { status: 'loading' } }));
    try {
      const grant = await call(`${path}/consent`, id, { signal, proof });
      if (!grant.ok) throw Error('consent');
      const { receipt } = receiptSchema.parse(await grant.json());
      signal.throwIfAborted();
      const response = await call(path, id, { receipt, signal, proof });
      const h = response.headers;
      const width = Number(h.get('x-visora-width')), height = Number(h.get('x-visora-height')), size = Number(h.get('content-length'));
      const outfit = slot === 'outfit', stage = outfit ? 'image' : `image-${slot}`;
      if (!response.ok || h.get('content-type') !== 'image/png' || h.get('x-visora-run') !== id ||
          h.get('x-visora-parent') !== (parent ? 'image-future10-result' : lineage.stageId) || h.get('x-visora-parent-sha256') !== (parent ?? null) ||
          h.get('x-visora-attempt') !== `${stage}-attempt` || h.get('x-visora-stage') !== `${stage}-result` ||
          Object.entries(proof).some(([key, value]) => h.get(key) !== value) ||
          (!outfit && (h.get('x-visora-slot') !== slot || !/^[a-f0-9]{64}$/.test(h.get('x-visora-brief-sha256') ?? ''))) ||
          (!liveId && !personal ? width !== (outfit ? 1024 : 1254) || height !== (outfit ? 1536 : 1254) :
          !(width > 0 && height > 0 && width * height <= 16_000_000 && (outfit ? width * 3 === height * 2 || width * 4 === height * 3 : width === height && width <= 2048))) ||
          !Number.isInteger(size) || size <= 0 || size > 4_000_000) throw Error('image lineage');
      const bytes = await boundedImage(response, size), sha256 = await digest(bytes);
      if (bytes.byteLength !== size || sha256 !== h.get('x-visora-output-sha256')) throw Error('image digest');
      const blob = new Blob([bytes], { type: 'image/png' });
      const decoded = await createImageBitmap(blob);
      const valid = decoded.width === width && decoded.height === height;
      decoded.close();
      if (!valid) throw Error('image dimensions');
      signal.throwIfAborted();
      const src = urls.current[slot] = URL.createObjectURL(blob);
      setVisuals(v => ({ ...v, [slot]: { status: 'ready', src, width, height, sha: sha256, synthetic: true } }));
    } catch {
      if (!request.signal.aborted) {
        clearImage(slot, 'failed', deadline.aborted ? `Waktu ${imageLabel} habis.` : `${imageLabel} gagal. Rekomendasi tetap tersedia.`);
      }
    } finally { if (active.current === request) { active.current = null; job.current = null; } }
  }

  const status = {
    idle: '', loading: `Menyiapkan rekomendasi ${source}…`, ready: `Rekomendasi ${source} tervalidasi.`,
    failed: `${source} gagal. Rekomendasi lokal tetap tersedia.`, timeout: `Waktu ${source} habis. Rekomendasi lokal tetap tersedia.`,
    cancelled: 'Simulasi Vision dibatalkan. Rekomendasi lokal tetap tersedia.',
  }[state];
  const canClear = state !== 'idle';
  const waiting = Object.values(visuals).some(visual => visual?.status === 'loading');
  const hair = liveId || personal ? result?.advice.hair[0] : result?.advice.hair.find(item => item.id === mainPortraits.hair.choice);
  const stopped = Boolean(liveId || personal) && Object.values(visuals).some(visual => visual?.status === 'failed' || visual?.status === 'removed');
  function controls(slot: Slot) {
    const visual = visuals[slot], label = labels[slot];
    const unavailable = slot === 'future20' && !parentSha || slot === 'hair' && !hair;
    const disabled = stopped || waiting || !!visual || unavailable;
    return <div className="stack no-print"><div className="actions">
      <button type="button" className="btn dark" aria-disabled={disabled} onClick={event => {
        if (disabled || active.current) return;
        imageTrigger.current = event.currentTarget; select(slot); imageDialog.current?.showModal();
      }}>Simulasikan visual {label}</button>
      {(visual?.status === 'loading' || visual?.status === 'ready') && <button type="button" className="btn light" onClick={event => {
        const target = event.currentTarget.previousElementSibling as HTMLElement;
        const loading = visual.status === 'loading';
        clearImage(slot, loading ? 'failed' : 'removed', loading ? `${imageLabel} dibatalkan. Rekomendasi tetap tersedia.` : 'Visual dihapus.'); target.focus();
      }}>{visual.status === 'loading' ? slot === 'outfit' ? 'Batalkan Image' : `Batalkan ${label}` : `Hapus visual ${label}`}</button>}
    </div><p role="status">{visual?.status === 'loading' ? `Menyiapkan visual ${label}…` : visual?.status === 'ready' ? `Visual ${label} siap.` : visual?.message ?? (unavailable ? slot === 'future20' ? 'Tampilkan +10 terlebih dahulu.' : 'Fixture tidak tersedia untuk rekomendasi ini.' : '')}</p></div>;
  }
  function portrait(slot: MainPortrait) {
    const visual = visuals[slot], item = mainPortraits[slot];
    const title = (liveId || personal) && slot === 'hair' ? hair?.title : (liveId || personal) && slot === 'glasses' ? result?.advice.glasses.title : item.title;
    return <article className="panel stack main-ai-stub main-portrait-panel" data-visual={slot} data-output-sha256={visual?.status === 'ready' ? visual.sha : undefined}>
      <div><p className="report-label">Sumber: {source}{personal ? ' · respons tiruan' : ' · fiktif'}</p><h3>{title}</h3>
        {slot === 'hair' && <><p>{hair?.reason}</p><p>{hair?.barber}</p></>}{slot === 'glasses' && <p>{result?.advice.glasses.details}</p>}
        <p>{personal && slot === 'future20' ? 'Ilustrasi, bukan prediksi. +10 dan +20 memakai referensi yang sama.' : item.description}</p></div>
      {controls(slot)}
      {visual?.status === 'ready' && <figure className="main-portrait no-print"><img src={visual.src} width={visual.width} height={visual.height} alt={`${title} pada karakter fiktif`} onError={() => clearImage(slot, 'failed', 'Visual gagal ditampilkan.')}/><figcaption>{personal ? 'Visual fixture dari gateway tiruan. Bukan hasil personal.' : 'Karakter fiktif. Bukan hasil personal.'}</figcaption></figure>}
    </article>;
  }
  const outfit = visuals.outfit;
  const guidance = result?.advice.guidance;
  const extra = (title: string, detail: ReactNode) => <article className="panel stack main-ai-stub main-portrait-panel"><div><p className="report-label">Sumber: {liveId || personal ? source : 'fixture panduan lokal'}{personal ? ' · respons tiruan' : ' · fiktif'}</p><h3>{title}</h3>{detail}</div></article>;
  const outfitVisual: OutfitVisual | undefined = outfit?.status === 'ready' ? outfit : outfit?.status === 'failed' || outfit?.status === 'loading' ? { status: outfit.status } : undefined;
  return <>{children({ outfit: <div className="stack main-ai-stub" data-main-ai="outfit" data-run-id={result?.runId} data-outfit-sha256={result?.outfitSha256} data-brief-sha256={result?.briefSha256} data-output-sha256={outfit?.status === 'ready' ? outfit.sha : undefined}>
    <div className={`panel stack${result ? '' : ' no-print'}`}>
    <h3>{liveId ? 'UAT live · fixture sintetis' : personal ? 'Personal AI · uji offline' : 'Simulasi AI · fixture sintetis'}</h3>
    <p>{personal ? 'Gunakan fixture saja. Foto uji dan preferensi masuk ke backend Visora; gateway tiruan tidak mengirim data ke luar.' : 'Tambahan untuk review lokal, bukan analisis foto Anda. Saran lokal tetap mengikuti preferensi Anda.'}</p>
    <div className="actions no-print">
      <button type="button" ref={trigger} className="btn dark" aria-disabled={state !== 'idle' || attempted.current} onClick={() => { if (state === 'idle' && !attempted.current) dialog.current?.showModal(); }}>Simulasikan Vision</button>
      {canClear && <button type="button" className="btn light" onClick={() => {
        invalidate(); setResult(undefined); setVisuals({}); setState(state === 'loading' ? 'cancelled' : 'idle');
        if (state !== 'loading' && !liveId) attempted.current = false;
        trigger.current?.focus();
      }}>{state === 'loading' ? 'Batalkan Vision' : 'Bersihkan simulasi'}</button>}
    </div>
    <p role="status" className="no-print">{status}</p>
    {result && <div className="stack">
      <p><strong>Sumber: {source} · {personal ? 'respons tiruan' : 'rekomendasi fixture'}</strong> · {result.advice.interpretation}</p>
      <p className="no-print">Run uji: <span className="main-ai-run">{result.runId}</span></p>
      {controls('outfit')}
    </div>}
    </div>
    {result && <OutfitCard outfit={result.advice.outfit} mode="face-only" visual={outfitVisual} illustrative awaitLoad/>}
  </div>, hair: result && portrait('hair'), glasses: result && portrait('glasses'),
    future: result && <div className="main-portrait-pair">{portrait('future10')}{portrait('future20')}</div>,
    grooming: guidance && extra('Panduan grooming', <p>{guidance.grooming}</p>),
    color: guidance && extra('Panduan eksplorasi warna', <p>{guidance.color}</p>),
    plan: guidance && extra('Contoh rencana gaya', <ol>{guidance.plan.map((item, index) => <li key={index}>{item}</li>)}</ol>),
  })}
    <dialog ref={dialog} className="dialog no-print main-ai-dialog" aria-labelledby="vision-consent-title" onClose={() => trigger.current?.focus()}>
      <h3 id="vision-consent-title">Izin simulasi Vision</h3>
      <p>{liveId ? 'Visora meneruskan satu potret fiktif terpin dan preferensi sintetis tetap ke 9Router lokal dan provider CX. Foto, pengukuran dan jawaban Anda tidak dikirim. Pembatalan tidak menarik kembali request terkirim.' : personal ? 'Uji lokal: backend Visora menerima PNG potret uji dan preferensi gaya, tanpa foto tubuh, usia, ukuran tubuh atau landmark. Referensi sementara di memori, maksimal lima menit pada backend. Hanya gateway tiruan.' : 'Visora lokal hanya menerima ID run sintetis dan izin sekali pakai. Foto, pengukuran, dan jawaban tidak dikirim. Hasil contoh dihapus dari laporan saat simulasi dibersihkan; PDF tersimpan tidak ikut terhapus.'}</p>
      {personal && <label><input ref={eligibility} type="checkbox"/> Ini fixture yang mewakili foto diri pengguna dewasa.</label>}
      <div className="actions"><button type="button" autoFocus className="btn light" onClick={() => dialog.current?.close()}>Tetap lokal</button><button type="button" className="btn dark" onClick={() => void start()}>Izinkan {source}</button></div>
    </dialog>
    <dialog ref={imageDialog} className="dialog no-print main-ai-dialog" aria-labelledby="image-consent-title" onClose={() => imageTrigger.current?.focus()}>
      <h3 id="image-consent-title">Izin simulasi Image</h3>
      <p><strong>{labels[selection]}.</strong> {liveId ? '9Router lokal dan provider CX menerima potret fiktif terpin dan brief sintetis slot ini. Foto Anda tidak dikirim. Pembatalan tidak menarik kembali request terkirim.' : personal ? 'Gateway tiruan memakai PNG potret uji yang sama dan brief aksi ini. Tidak ada transfer eksternal.' : 'Visora lokal menerima ID run, referensi fixture dan izin Image sekali pakai. Tidak ada foto wajah atau tubuh yang dikirim.'} Visual tidak termasuk PDF.</p>
      {selection === 'future20' && <p>+10 yang tampil dalam sesi ini menjadi syarat. Kedua contoh memakai referensi yang sama, bukan edit berantai.</p>}
      <div className="actions"><button type="button" autoFocus className="btn light" onClick={() => imageDialog.current?.close()}>Tetap tanpa visual</button><button type="button" className="btn dark" onClick={() => void startImage(selection)}>Izinkan {imageLabel}</button></div>
    </dialog>
  </>;
}

function personalPayload(photo: HTMLCanvasElement, answers: QuizAnswers) {
  const { age: _age, heightCm: _height, weightKg: _weight, waistCm: _waist, clothingSize: _size, ...preferences } = answers;
  const canvas = document.createElement('canvas'), scale = Math.min(1, 640 / Math.max(photo.width, photo.height));
  canvas.width = Math.max(1, Math.round(photo.width * scale)); canvas.height = Math.max(1, Math.round(photo.height * scale));
  try {
    canvas.getContext('2d', { alpha: false })!.drawImage(photo, 0, 0, canvas.width, canvas.height);
    return JSON.stringify({ adultSelfPhoto: true, preferences, png: canvas.toDataURL('image/png').slice('data:image/png;base64,'.length) });
  } finally { canvas.width = canvas.height = 0; }
}

async function boundedImage(response: Response, size: number) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('image body');
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) throw Error('image size');
      bytes.set(value, offset); offset += value.length;
    }
    if (offset !== size) throw Error('image size');
    return bytes.buffer;
  } catch (error) { void reader.cancel().catch(() => {}); throw error; }
  finally { reader.releaseLock(); }
}
