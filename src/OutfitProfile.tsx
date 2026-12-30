import { useState } from 'react';
import { quizSchema } from './quiz';
import type { QuizAnswers } from './quiz';

const choices = {
  outfitStyle: ['Gaya outfit', 'Smart casual', 'Minimalis', 'Streetwear', 'Klasik'],
  fit: ['Preferensi potongan', 'Slim', 'Regular', 'Relaxed', 'Oversized'],
  budget: ['Budget', 'Pakai yang ada', 'Hemat', 'Fleksibel'],
  shoePreference: ['Preferensi sepatu', 'Sneakers', 'Loafers', 'Boots', 'Sandal'],
  materialComfort: ['Bahan dan kenyamanan', 'Sejuk', 'Lembut', 'Tahan pakai', 'Mudah dirawat'],
  clothingSize: ['Ukuran pakaian biasa', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'Lainnya'],
} as const;
const numbers = { heightCm: 'Tinggi badan (cm)', weightKg: 'Berat badan (kg)', waistCm: 'Lingkar pinggang (cm)' } as const;
const styling = ['outfitStyle','fit','budget','shoePreference','materialComfort'] as const;

function OptionalNumber({ label, value, min, max, change }: { label: string; value?: number; min: number; max: number; change: (val?: number) => void }) {
  const [draft, setDraft] = useState(value?.toString() ?? '');
  const [invalid, setInvalid] = useState(false);
  return <label>{label}<input type="number" inputMode="decimal" min={min} max={max} step="any" value={draft} aria-invalid={invalid || undefined} onChange={event => {
    const el = event.currentTarget;
    setDraft(el.value);
    setInvalid(!el.validity.valid);
    change(el.validity.valid && el.value ? el.valueAsNumber : undefined);
  }}/>{invalid && <small role="alert">Isi antara {min} dan {max}, atau kosongkan.</small>}</label>;
}

export function OutfitProfile({ answers, onChange }: { answers: QuizAnswers; onChange: (answers: QuizAnswers) => void }) {
  const hasSizes = Boolean(answers.clothingSize || answers.heightCm || answers.weightKg || answers.waistCm);
  const [open, setOpen] = useState(() => answers.goal === 'outfit' || hasSizes || styling.some(key => answers[key]));
  const [sizes, setSizes] = useState(hasSizes);
  const apply = (key: keyof QuizAnswers, value: string | number | undefined) => {
    const next = { ...answers, [key]: value };
    if (value === undefined) delete next[key];
    onChange(quizSchema.parse(next));
  };
  const select = (key: keyof typeof choices) => <label key={key}>{choices[key][0]}<select value={answers[key] ?? ''} onChange={e => apply(key, e.target.value || undefined)}><option value="">Lewati</option>{quizSchema.shape[key].unwrap().options.map((value, i) => <option key={value} value={value}>{choices[key][i+1]}</option>)}</select></label>;
  return <details className="outfit-profile" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Body &amp; Outfit Profile <span>Opsional</span></summary>
    <div className="outfit-profile-inner">
      <p>Sesuaikan outfit dari atasan hingga sepatu. Aktivitas dan palet memakai jawaban di Lemari.</p>
      <div className="outfit-fields">{styling.map(select)}</div>
      <details open={sizes} onToggle={e => setSizes(e.currentTarget.open)}><summary>Tambahkan ukuran pakaian dan tubuh</summary>
        <p>Hanya konteks styling, bukan pengukuran dari foto atau jaminan pakaian akan pas. Semua kolom boleh kosong.</p>
        <div className="outfit-fields">{select('clothingSize')}{(Object.keys(numbers) as (keyof typeof numbers)[]).map(key => {
          const schema = quizSchema.shape[key].unwrap();
          return <OptionalNumber key={key} label={numbers[key]} value={answers[key]} min={schema.minValue!} max={schema.maxValue!} change={val => apply(key, val)}/>;
        })}</div>
      </details>
    </div>
  </details>;
}
