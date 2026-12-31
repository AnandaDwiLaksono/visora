import { useId, useLayoutEffect, useRef, useState } from 'react';
import { PhotoPreview } from './PhotoPreview';
import type { Slot } from './studio-v3';
import './studio-visual.css';

const titles: Record<Slot, string> = {
  head: 'Rambut atau hijab', eyewear: 'Kacamata dan aksesori', outfit: 'Paduan busana',
  glow: 'Perapian tampilan', future10: 'Eksplorasi gaya +10', future20: 'Eksplorasi gaya +20',
};
const checks = {
  identity: 'Identitas dan ciri wajah',
  hair: 'Bentuk dan tekstur rambut',
  hijab: 'Cakupan dan tekstur hijab',
  eyewear: 'Kacamata',
  items: 'Item yang diminta',
  colors: 'Warna',
  accessories: 'Aksesori',
  framing: 'Bingkai dan sudut foto',
  anatomy: 'Anatomi dan proporsi',
  constraints: 'Batasan yang kamu pilih',
  artifacts: 'Cacat gambar',
};
const statuses = {
  'NOT VERIFIED': 'Belum diperiksa',
  MATCH: 'Sesuai',
  MISMATCH: 'Tidak sesuai',
  'NOT VISIBLE': 'Tidak terlihat',
};
type Check = keyof typeof checks;
type Status = keyof typeof statuses;
type Review = Partial<Record<Check, Status>>;
// Keep manual review across tab remounts without retaining the source canvas or writing to storage.
const reviews = new WeakMap<HTMLCanvasElement, Map<string, Review | 'rejected'>>();

type Props = {
  slot: Slot;
  photo: HTMLCanvasElement;
  body?: HTMLCanvasElement;
  url?: string;
  brief: string;
  remaining: number;
  busy: boolean;
  onGenerate: () => void;
  onReject: () => void;
  onCancel: () => void;
};

export function StudioVisual({ slot, photo, body, url, brief, remaining, busy, onGenerate, onReject, onCancel }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const [consent, setConsent] = useState(false);
  const [revision, refresh] = useState(0);
  const [rejected, setRejected] = useState(false);
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [alignment, setAlignment] = useState<string>();
  const [reveal, setReveal] = useState(50);
  const [zoom, setZoom] = useState<'reference' | 'face' | 'result'>();
  const key = `${slot}:${url}`;
  const saved = reviews.get(photo)?.get(key);
  const result = !busy && saved !== 'rejected' && url && /^(?:blob:|data:image\/(?:png|jpeg|webp);base64,)/i.test(url) ? url : undefined;
  const reference = (slot === 'outfit' || slot === 'glow') && body ? body : photo;
  const useBody = reference !== photo;
  const referenceLabel = useBody ? 'Foto tubuh · referensi lokal' : 'Foto wajah · referensi';
  const review = typeof saved === 'object' ? saved : {};
  const ready = !!result && loaded === result && failed !== result;
  const hidden = !result && (url === '' || rejected || saved === 'rejected');
  const alternative = hidden || (!!result && failed === result);
  const comparison = ready && alignment === result;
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

  function mark(check?: Check, status?: Status) {
    if (!result) return;
    const stored = reviews.get(photo) ?? new Map<string, Review | 'rejected'>();
    reviews.set(photo, stored);
    if (!check || status === 'MISMATCH') {
      stored.set(key, 'rejected');
      setConsent(false);
      setRejected(true);
      setAlignment(undefined);
      onReject();
    } else if (status) {
      stored.set(key, { ...review, [check]: status });
      refresh(revision + 1);
    }
  }

  return <section className="studio-visual no-print" data-slot={slot} aria-labelledby={`${id}-title`}>
    <header className="sv-heading">
      <span className="eyebrow">Simulasi lokal · foto sintetis</span>
      <h3 id={`${id}-title`}>{titles[slot]}</h3>
      <p><strong>Perubahan yang diminta:</strong> {brief}</p>
    </header>
    <div className="sv-pair" data-visual="pair">
      <figure>
        <button type="button" className="enlarge" aria-label={`Perbesar ${referenceLabel.toLowerCase()}`} onClick={() => show('reference')}>
          <PhotoPreview source={reference} label={referenceLabel} className="sv-image"/>
          <span aria-hidden="true">Perbesar</span>
        </button>
        <figcaption>{referenceLabel}</figcaption>
      </figure>
      <figure>
        {result && failed !== result ? <button type="button" className="enlarge" data-visual="output" aria-label="Perbesar ilustrasi uji" onClick={() => show('result')} disabled={!ready}>
          <img src={result} alt="Ilustrasi uji" className="sv-image" onLoad={() => setLoaded(result)} onError={() => setFailed(result)}/>
          <span aria-hidden="true">Perbesar</span>
        </button> : <div className="sv-image sv-placeholder" aria-hidden="true">{busy ? 'Menyiapkan…' : 'Tidak ditampilkan'}</div>}
        <figcaption>Ilustrasi uji · bukan foto asli</figcaption>
      </figure>
    </div>
    {useBody && <button type="button" className="text-action" onClick={() => show('face')}>Perbesar foto wajah</button>}
    {!body && <small>Tanpa foto tubuh, ilustrasi tidak menunjukkan proporsi tubuh penuh atau ukuran pakaianmu.</small>}
    {(slot === 'future10' || slot === 'future20') && <small>Eksplorasi gaya, bukan prediksi usia, bentuk wajah, atau penampilanmu di masa depan.</small>}

    {ready && <>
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
        <div className="sv-slider-key" aria-hidden="true"><span>Foto referensi</span><span>Ilustrasi</span></div>
      </div>}
    </>}
    {result && failed !== result && <fieldset className="sv-review" data-visual="review" disabled={!ready}>
      <legend>Tinjau ilustrasi</legend>
      <p>Bandingkan foto dan perubahan yang diminta. Penilaian ini kamu isi sendiri. Satu pilihan “Tidak sesuai” langsung menyembunyikan ilustrasi.</p>
      <div className="sv-checklist">{(Object.keys(checks) as Check[]).map(check => <label key={check} className="sv-check-row">
        <span>{checks[check]}</span>
        <select data-check={check} data-status={review[check] ?? 'NOT VERIFIED'} value={review[check] ?? 'NOT VERIFIED'} onChange={e => mark(check, e.currentTarget.value as Status)}>
          {(Object.keys(statuses) as Status[]).map(status => <option key={status} value={status}>{statuses[status]}</option>)}
        </select>
      </label>)}</div>
      <button type="button" className="text-action" data-visual="reject" onClick={() => mark()}>Tolak dan sembunyikan ilustrasi</button>
    </fieldset>}

    <p role="status" ref={notice} tabIndex={-1} className="sv-status">{busy ? 'Menyiapkan ilustrasi uji…' : hidden ? 'Ilustrasi tidak sesuai dan sudah disembunyikan.' : result && failed === result ? 'Ilustrasi tidak dapat dibuka.' : ''}</p>
    <small data-visual="remaining">Sisa edit gambar sesi ini: {remaining}.</small>
    {busy ? <button type="button" className="secondary" data-visual="cancel" onClick={onCancel}>Batalkan permintaan</button> : (!result || alternative) && <div className="sv-consent">
      {remaining > 0 ? <>
        <p>Foto sintetis dipakai untuk simulasi di komputer ini, tanpa pengiriman ke layanan luar.{useBody && ' Edit ini juga menggunakan foto tubuh sintetis.'}</p>
        <label className="permission sv-check"><input type="checkbox" data-visual="consent" checked={consent} onChange={e => setConsent(e.currentTarget.checked)}/>
          Aku mengizinkan satu edit gambar dari {useBody ? 'foto wajah dan tubuh sintetis' : 'foto wajah sintetis'} untuk perubahan di atas.</label>
        <button type="button" className="primary" data-visual="generate" disabled={!consent} onClick={() => {
          if (!consent || remaining <= 0 || busy) return;
          setConsent(false);
          onGenerate();
        }}>{alternative ? 'Minta ilustrasi alternatif' : 'Minta satu edit gambar'}</button>
      </> : <p>Batas edit gambar sesi ini sudah habis.</p>}
    </div>}

    <dialog ref={dialog} className="sv-dialog no-print" data-visual="zoom" aria-label="Gambar diperbesar" onClose={() => setZoom(undefined)}>
      <button type="button" onClick={() => dialog.current?.close()}>Tutup</button>
      {zoom === 'result' && result && <img src={result} className="sv-image" alt="Ilustrasi uji diperbesar"/>}
      {(zoom === 'reference' || zoom === 'face') && <PhotoPreview source={zoom === 'face' ? photo : reference} label={zoom === 'face' ? 'Foto wajah diperbesar' : referenceLabel} className="sv-image"/>}
    </dialog>
  </section>;
}
