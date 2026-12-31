import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PhotoPreview } from './PhotoPreview';
import type { Slot } from './studio-v3';
import './studio-visual.css';

const titles: Record<Slot, string> = {
  head: 'Simulasi rambut', eyewear: 'Simulasi kacamata', outfit: 'Simulasi paduan busana',
  glow: 'Full Glow Up', future10: 'Eksplorasi gaya +10', future20: 'Eksplorasi gaya +20',
};
const actions: Record<Slot, string> = {
  head: 'Simulasikan rambut ini', eyewear: 'Coba bingkai ini', outfit: 'Lihat paduan ini dipakai',
  glow: 'Buat Full Glow Up', future10: 'Lihat eksplorasi +10', future20: 'Lihat eksplorasi +20',
};
// Keep rejections across tab remounts without retaining the source canvas or writing to storage.
const rejections = new WeakMap<HTMLCanvasElement, Set<string>>();
const live = Boolean(import.meta.env.VISORA_STUDIO_LIVE);

type Props = {
  slot: Slot;
  photo: HTMLCanvasElement;
  body?: HTMLCanvasElement;
  url?: string;
  brief: string;
  remaining: number;
  veil: boolean;
  busy: boolean;
  locked: boolean;
  failure: boolean;
  onGenerate: () => void;
  onReject: () => void;
  onCancel: () => void;
};

export function StudioVisual({ slot, photo, body, url, brief, remaining, veil, busy, locked, failure, onGenerate, onReject, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const [consent, setConsent] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [loaded, setLoaded] = useState<{ url: string; ratio: number }>();
  const [failed, setFailed] = useState<string>();
  const [alignment, setAlignment] = useState<string>();
  const [reveal, setReveal] = useState(50);
  const [zoom, setZoom] = useState<'reference' | 'face' | 'result'>();
  const key = `${slot}:${url}`;
  const refused = !!rejections.get(photo)?.has(key);
  const result = !busy && !refused && url && /^(?:blob:|data:image\/(?:png|jpeg|webp);base64,)/i.test(url) ? url : undefined;
  const reference = (slot === 'outfit' || slot === 'glow') && body ? body : photo;
  const useBody = reference !== photo;
  const referenceLabel = useBody ? 'Foto tubuh · referensi lokal' : 'Foto wajah · referensi';
  const ready = !!result && loaded?.url === result && failed !== result;
  const hidden = !result && (url === '' || rejected || refused);
  const broken = !!result && failed === result;
  const state = busy ? 'busy' : failure || broken ? 'failed' : result ? 'ready' : hidden ? 'rejected' : 'empty';
  const retry = state === 'failed' || state === 'rejected';
  // A full-length result never lines up with a face photo, and different aspect ratios cannot be overlaid.
  const comparable = ready && (useBody || (slot !== 'outfit' && slot !== 'glow')) && Math.abs(loaded.ratio / (reference.width / reference.height) - 1) < .05;
  const comparison = comparable && alignment === result;
  const show = (image: NonNullable<typeof zoom>) => {
    setZoom(image);
    dialog.current?.showModal();
  };
  useLayoutEffect(() => {
    if (!result && zoom === 'result') dialog.current?.close();
  }, [result, zoom]);
  useLayoutEffect(() => {
    if (hidden && rejected) notice.current?.focus();
  }, [hidden, rejected]);

  function reject() {
    if (!result) return;
    rejections.set(photo, (rejections.get(photo) ?? new Set<string>()).add(key));
    setConsent(false);
    setRejected(true);
    setAlignment(undefined);
    onReject();
  }

  return <section className="studio-visual no-print" data-slot={slot} data-layout={ready && !comparable ? 'result' : undefined} aria-labelledby={`${id}-title`}>
    <header className="sv-heading">
      <span className="eyebrow">{live ? 'Ilustrasi AI' : 'Simulasi lokal · foto sintetis'}</span>
      <h3 id={`${id}-title`}>{slot === 'head' && veil ? 'Simulasi hijab' : titles[slot]}</h3>
      <p><strong>Perubahan yang diminta:</strong> {brief}</p>
    </header>
    {result && !broken && <div className="sv-pair" data-visual="pair">
      <figure>
        <button type="button" className="enlarge" aria-label={`Perbesar ${referenceLabel.toLowerCase()}`} onClick={() => show('reference')}>
          <PhotoPreview source={reference} label={referenceLabel} className="sv-image"/>
          <span aria-hidden="true">Perbesar</span>
        </button>
        <figcaption>Sebelum · {referenceLabel.toLowerCase()}</figcaption>
      </figure>
      <figure>
        <button type="button" className="enlarge" data-visual="output" aria-label="Perbesar ilustrasi" onClick={() => show('result')} disabled={!ready}>
          <img src={result} alt="Ilustrasi" className="sv-image" onLoad={e => setLoaded({ url: result, ratio: e.currentTarget.naturalWidth / e.currentTarget.naturalHeight })} onError={() => setFailed(result)}/>
          <span aria-hidden="true">Perbesar</span>
        </button>
        <figcaption>Sesudah · ilustrasi, bukan foto asli</figcaption>
      </figure>
    </div>}
    {state !== 'ready' && <p className="sv-state" data-visual="state" data-state={state} role={state === 'failed' ? 'alert' : undefined}>{{ empty: 'Belum dibuat', busy: 'Sedang dibuat…', failed: 'Gagal dibuat. Permintaan tetap dihitung.', rejected: 'Ditolak olehmu' }[state]}</p>}
    {ready && useBody && <button type="button" className="text-action" onClick={() => show('face')}>Perbesar foto wajah</button>}
    {!body && <small>Tanpa foto tubuh, ilustrasi tidak menunjukkan proporsi tubuh penuh atau ukuran pakaianmu.</small>}
    {(slot === 'future10' || slot === 'future20') && <small>Eksplorasi gaya, bukan prediksi usia, bentuk wajah, atau penampilanmu di masa depan.</small>}

    {ready && !comparable && <small data-visual="side-by-side">Bingkai kedua gambar berbeda, jadi ditampilkan terpisah tanpa penggeser. Ketuk gambar untuk memperbesar.</small>}
    {comparable && <>
      <label className="permission sv-check"><input type="checkbox" data-visual="framing" checked={comparison} onChange={e => {
        setAlignment(e.currentTarget.checked ? result : undefined);
        setReveal(50);
      }}/> Sudut, jarak, dan bingkai kedua gambar cukup serupa untuk dibandingkan dengan penggeser.</label>
      {comparison && <div className="sv-slider">
        <div className="sv-overlay" aria-hidden="true">
          <PhotoPreview source={reference} label={referenceLabel} className="sv-image"/>
          <img src={result} alt="" className="sv-image" style={{ clipPath: `inset(0 ${100 - reveal}% 0 0)` }}/>
          <i style={{ left: `${reveal}%` }}/>
        </div>
        <label htmlFor={`${id}-reveal`}>Banyaknya ilustrasi yang terlihat</label>
        <input id={`${id}-reveal`} data-visual="slider" type="range" min="0" max="100" value={reveal}
          aria-valuetext={`${reveal}% ilustrasi`} onChange={e => setReveal(e.currentTarget.valueAsNumber)}/>
        <div className="sv-slider-key" aria-hidden="true"><span>Ilustrasi</span><span>Foto referensi</span></div>
      </div>}
    </>}
    {ready && <div className="sv-review" data-visual="review">
      <p>Kemiripan tidak diperiksa otomatis. Kalau wajah, penutup kepala, atau item berbeda dari saran, sembunyikan ilustrasinya.</p>
      <button type="button" className="text-action" data-visual="reject" onClick={reject}>Tidak sesuai, sembunyikan</button>
    </div>}

    <p role="status" ref={notice} tabIndex={-1} className="sv-status">{state === 'rejected' ? 'Ilustrasi tidak sesuai dan sudah disembunyikan.' : broken ? 'Ilustrasi tidak dapat dibuka.' : ''}</p>
    <small data-visual="remaining">Sisa edit gambar sesi ini: {remaining}.</small>
    {busy ? <button type="button" className="secondary" data-visual="cancel" onClick={onCancel}>Batalkan permintaan</button> : (!result || broken) && <div className="sv-consent">
      {remaining > 0 ? <>
        <p>{live ? 'Foto dan saran terpilih dikirim lewat server lokal Visora dan 9Router ke penyedia AI gambar eksternal. Satu permintaan memakai kuota.' : 'Foto sintetis dipakai untuk simulasi di komputer ini, tanpa pengiriman ke layanan luar.'}{useBody && ' Edit ini juga menggunakan foto tubuh.'}</p>
        <label className="permission sv-check"><input type="checkbox" data-visual="consent" checked={consent} onChange={e => setConsent(e.currentTarget.checked)}/>
          Aku mengizinkan satu edit gambar dari {useBody ? 'foto wajah dan tubuh' : 'foto wajah'} untuk perubahan di atas.</label>
        <button type="button" className="primary" data-visual="generate" disabled={!consent || locked} onClick={() => {
          if (!consent || remaining <= 0 || locked) return;
          setConsent(false);
          onGenerate();
        }}>{retry ? 'Coba buat lagi' : actions[slot] === actions.head && veil ? 'Simulasikan hijab ini' : actions[slot]}</button>
      </> : <p>Batas edit gambar sesi ini sudah habis.</p>}
    </div>}

    <dialog ref={dialog} className="sv-dialog no-print" data-visual="zoom" aria-label="Gambar diperbesar" onClose={() => setZoom(undefined)}>
      <button type="button" onClick={() => dialog.current?.close()}>Tutup</button>
      {zoom === 'result' && result && <img src={result} className="sv-image" alt="Ilustrasi diperbesar"/>}
      {(zoom === 'reference' || zoom === 'face') && <PhotoPreview source={zoom === 'face' ? photo : reference} label={zoom === 'face' ? 'Foto wajah diperbesar' : referenceLabel} className="sv-image"/>}
    </dialog>
  </section>;
}
