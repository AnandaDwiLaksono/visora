import { useEffect, useState } from 'react';
import { modeNote } from './outfit';
import type { Outfit, OutfitMode } from './outfit';
import { palettes } from './report';

export type OutfitVisual = { status: 'local' | 'loading' | 'failed' } | { status: 'ready'; src: string; width: number; height: number; synthetic: boolean };
const statusText = {
  idle: 'Visual AI belum dijalankan.',
  loading: 'Menyiapkan visual outfit…',
  failed: 'Visual AI gagal ditampilkan. Rekomendasi tetap tersedia tanpa gambar.',
  local: 'Fallback lokal. Rekomendasi disusun di perangkat Anda, tanpa visual AI.',
};
const swatches = new Map(Object.values(palettes).flatMap(palette => palette.map(([name, hex]) => [name.toLowerCase(), hex] as const)));

export function OutfitCard({ outfit, mode, visual, awaitLoad = false, illustrative = false }: { outfit: Outfit; mode: OutfitMode; visual?: OutfitVisual; awaitLoad?: boolean; illustrative?: boolean }) {
  const [broken, setBroken] = useState<string>();
  const [loaded, setLoaded] = useState<string>();
  const ready = visual?.status === 'ready' && visual.src !== broken && visual.width > 0 && visual.height > 0 && (visual.width * 3 === visual.height * 2 || visual.width * 4 === visual.height * 3) ? visual : undefined;
  const pending = awaitLoad && ready && ready.src !== loaded ? ready.src : undefined;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setBroken(pending), 10_000);
    return () => clearTimeout(timer);
  }, [pending]);
  const status = visual?.status === 'ready' ? 'failed' : visual?.status ?? 'idle';
  const items = [['Atasan', outfit.top], ['Luaran', outfit.outerwear], ['Bawahan', outfit.bottom], ['Sepatu', outfit.shoes], ...outfit.accessories.map((item, index) => [outfit.accessories.length === 1 ? 'Aksesori' : `Aksesori ${index + 1}`, item] as const)] as const;
  const garments = [outfit.top, outfit.bottom, ...(outfit.outerwear ? [outfit.outerwear] : [])];
  const shared = (['material', 'fit'] as const).filter(key => garments.every(item => item[key] === outfit.top[key]));
  return <article className={`panel full-outfit${ready && !pending ? ' has-outfit-image' : ''}`}>
    <div className="outfit-visual no-print">
      {ready && <figure hidden={Boolean(pending)}><img src={ready.src} width={ready.width} height={ready.height} onLoad={awaitLoad ? () => setLoaded(ready.src) : undefined} onError={() => setBroken(ready.src)} alt="Visual outfit dari kepala hingga kedua sepatu"/><figcaption>{ready.synthetic ? illustrative ? 'Ilustrasi sintetis. Bukan hasil personal.' : 'Fixture sintetis. Bukan hasil personal.' : 'Visual outfit ilustratif.'}</figcaption></figure>}
      {(!ready || pending) && <p role="status" className="outfit-status">{statusText[pending ? 'loading' : status]}</p>}
      <p className="outfit-mode"><strong>{mode === 'face-only' ? 'Foto wajah saja' : 'Foto wajah + referensi tubuh lokal'}</strong><br/>{modeNote(mode)}</p>
    </div>
    <div className="outfit-content"><p className="report-label">Outfit dari kepala hingga kaki</p><h3>{outfit.title}</h3><p>{outfit.reason}</p>
      <ul className="outfit-palette" aria-label="Palet outfit">{outfit.palette.map((color, i) => {
        // ponytail: known palette or explicit hex only; no guessed colors for free-form names.
        const hex = swatches.get(color.toLowerCase()) ?? (/^#[\da-f]{6}$/i.test(color) ? color : undefined);
        return <li key={i}>{hex && <span aria-hidden="true" style={{ backgroundColor: hex }}/>} {color}</li>;
      })}</ul>
      <p><strong>Fit:</strong> {outfit.fit}</p>
      {shared.length > 0 && <p><strong>Pakaian:</strong> {shared.map(key => outfit.top[key]).join(' · ')}</p>}
      <dl className="outfit-items">{items.map(([label, item]) => <div key={label}><dt>{label}</dt><dd>{item ? <><strong>{item.name}</strong><p>{[item.color, ...(['material', 'fit'] as const).filter(key => !garments.includes(item) || !shared.includes(key)).map(key => item[key])].join(' · ')}</p><p>{item.reason}</p></> : outfit.outerwearReason}</dd></div>)}{!outfit.accessories.length && <div><dt>Aksesori</dt><dd>{outfit.accessoriesReason}</dd></div>}</dl>
    </div>
  </article>;
}
