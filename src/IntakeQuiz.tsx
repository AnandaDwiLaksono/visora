import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { covered, normalizeIntake, options, type Intake } from './studio-v3';
import './intake-quiz.css';

type Props = { answers: Intake; onChange: (p: Intake) => void; onBack: () => void; onFinish: () => void };
type NumberKey = 'age' | 'height' | 'weight';
const choices: { [K in keyof typeof options]: readonly NonNullable<Intake[K]>[] } = options;

const steps = [
  ['Profil', 'Kenali dirimu', 'Visora untuk usia 18 ke atas. Selain usia, semua jawaban bersifat opsional.'],
  ['Karakteristik', 'Kenali karakteristikmu', 'Ceritakan kondisimu sekarang, bukan tampilan yang ingin kamu capai.'],
  ['Keseharian', 'Kenali keseharianmu', 'Ceritakan seperti apa harimu supaya panduannya mudah kamu pakai.'],
] as const;
const measurements = {
  age: ['Usia', 'tahun', 18, 125, '1', 'Masukkan usia bulat antara 18 dan 125 tahun.'],
  height: ['Tinggi badan', 'cm', Number.MIN_VALUE, 300, 'any', 'Masukkan tinggi lebih dari 0 hingga 300 cm, atau kosongkan.'],
  weight: ['Berat badan', 'kg', Number.MIN_VALUE, 700, 'any', 'Masukkan berat lebih dari 0 hingga 700 kg, atau kosongkan.'],
} as const;

const strands = [
  'M19 8c9 8 15 20 17 37',
  'M19 8c-3 7 1 10 9 14s11 8 7 12-6 7 1 11',
  'M19 8c-8 4-2 14 5 12s3-12-3-9-6 10 1 14 12-1 7-5-10 3-4 10 12 6 10 0-10-2-8 5 9 11 12 6-5-9-7-3 1 7 4 8',
  'M21 7c-6 0-7 7-2 8s6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9 6-7 1-6-4 8 1 9',
];

// Hair end points: ears, shoulders, below shoulders, hidden.
const lengths = ['M22 22c0-16 24-16 24 0', 'M22 40V22c0-16 24-16 24 0v18', 'M18 53V22c0-20 32-20 32 0v31'];

function LengthExample({ index }: { index: number }) {
  return <svg aria-hidden="true" viewBox="0 0 68 54" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" focusable="false">
    <circle cx="34" cy="22" r="9" opacity=".45" />
    <path d="M14 53c2-12 10-17 20-17s18 5 20 17" opacity=".45" />
    <path d={lengths[index] ?? 'M22 22c0-16 24-16 24 0'} strokeWidth="3" strokeDasharray={index < lengths.length ? undefined : '1 6'} />
  </svg>;
}

function TextureExample({ index }: { index: number }) {
  return <svg aria-hidden="true" viewBox="0 0 68 54" fill="none" focusable="false">
    {index < strands.length
      ? <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <path d={strands[index]} transform="translate(1 1)" opacity=".45" />
        <path d={strands[index]} transform="translate(8)" />
        <path d={strands[index]} transform="translate(15 -1)" opacity=".65" />
      </g>
      : <path d="M28 20a6 6 0 1 1 9 5c-3 2-3 4-3 6m0 6v.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
  </svg>;
}

export function IntakeQuiz({ answers, onChange, onBack, onFinish }: Props) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [page, setPage] = useState(0);
  const [invalid, setInvalid] = useState<NumberKey>();
  const p = normalizeIntake(answers);
  const [topic, title, description] = steps[page];
  const last = page === steps.length - 1;

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
  }, [page]);

  function update<K extends keyof Intake>(key: K, value: Intake[K]) {
    const next = { ...p, [key]: value };
    if (value === undefined) delete next[key];
    onChange(normalizeIntake(next));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.querySelector<HTMLInputElement>('input:invalid');
    if (field) {
      setInvalid(field.name as NumberKey);
      field.focus();
      return;
    }
    setInvalid(undefined);
    if (last) onFinish();
    else setPage(page + 1);
  }

  function number(key: NumberKey) {
    const [label, unit, min, max, step, message] = measurements[key];
    const age = key === 'age';
    const error = `${id}-${key}-error`;
    return <label className="iq-field">
      <span>{label} <small>({unit}){age && ' · Wajib'}</small></span>
      <input type="number" name={key} inputMode={age ? 'numeric' : 'decimal'} defaultValue={p[key]}
        min={min} max={max} step={step} required={age} aria-invalid={invalid === key || undefined}
        aria-describedby={invalid === key ? error : undefined} onChange={event => {
          const input = event.currentTarget;
          update(key, input.validity.valid && input.value !== '' ? input.valueAsNumber : undefined);
          if (invalid === key && input.validity.valid) setInvalid(undefined);
        }} />
      {invalid === key && <span className="iq-error" id={error} role="alert">{message}</span>}
    </label>;
  }

  function select<K extends keyof typeof options>(key: K, label: string, hint?: string) {
    const hintId = `${id}-${key}-hint`;
    return <label className="iq-field">
      <span>{label}</span>
      {hint && <small id={hintId}>{hint}</small>}
      <select name={key} value={p[key] ?? ''} aria-describedby={hint ? hintId : undefined}
        onChange={event => update(key, choices[key].find(option => option === event.currentTarget.value))}>
        <option value="">Pilih jawaban</option>
        {choices[key].map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>;
  }

  function cards<K extends 'gender' | 'texture' | 'length'>(key: K, label: string) {
    const Example = key === 'texture' ? TextureExample : key === 'length' ? LengthExample : undefined;
    return <fieldset className="iq-group">
      <legend>{label}</legend>
      <div className={`iq-cards${key === 'texture' ? ' iq-textures' : ''}`}>
        {choices[key].map((option, index) => <label className="iq-choice" key={option}>
          {Example && <Example index={index} />}
          <span><input type="radio" name={key} value={option} checked={p[key] === option} onChange={() => update(key, option)} />{option}</span>
        </label>)}
      </div>
    </fieldset>;
  }

  return <section className="intake-quiz" aria-labelledby={`${id}-title`}>
    <div className="iq-progress">
      <div><span>{topic}</span><span>Langkah {page + 1} dari {steps.length}</span></div>
      <progress aria-label="Progres kuis" max={steps.length} value={page + 1} />
    </div>
    <header className="iq-heading">
      <h1 id={`${id}-title`} tabIndex={-1} ref={heading}>{title}</h1>
      <p>{description}</p>
    </header>
    <form className="iq-form" noValidate onSubmit={submit}>
      {page === 0 && <div className="iq-page" key="profile">
        {cards('gender', 'Apa gendermu?')}
        <div className="iq-grid iq-profile">
          {number('age')}
          {p.gender !== 'Pria' && select('hijab', p.gender === 'Wanita' ? 'Apakah kamu biasa memakai hijab?' : 'Hijab dalam keseharianmu', 'Opsional')}
        </div>
        <fieldset className="iq-group iq-inset">
          <legend>Ukuran tubuh <small>Opsional</small></legend>
          <div className="iq-grid iq-pair">{number('height')}{number('weight')}</div>
        </fieldset>
      </div>}
      {page === 1 && <div className="iq-page" key="features">
        {covered(p) ? select('coverage', 'Seberapa panjang cakupan hijabmu?', 'Pilih cakupan yang biasa kamu pakai.') : <>
          <fieldset className="iq-group iq-inset">
            <legend>Rambut saat ini</legend>
            {cards('length', 'Panjang rambut')}
            {p.length !== 'Tidak terlihat' && select('density', 'Kepadatan rambut', 'Seberapa rapat rambut tumbuh di kulit kepala, bukan tebal tiap helai.')}
          </fieldset>
          {p.length !== 'Tidak terlihat' && cards('texture', 'Seperti apa tekstur rambut alamimu?')}
        </>}
        <fieldset className="iq-group iq-inset">
          <legend>Kebiasaan sehari-hari</legend>
          <div className="iq-grid">
            {select('glasses', 'Seberapa sering kamu memakai kacamata?')}
            {p.gender !== 'Wanita' && select('beard', 'Apakah kamu punya kumis atau janggut?')}
            {p.gender !== 'Pria' && select('makeup', 'Seberapa sering kamu memakai riasan?', 'Opsional')}
          </div>
        </fieldset>
      </div>}
      {page === 2 && <div className="iq-page" key="routine">
        <div className="iq-grid">
          {select('job', 'Apa kegiatan utamamu?')}
          {select('environment', 'Di mana kamu paling sering beraktivitas?')}
          {select('dress', 'Apa aturan berpakaian sehari-harimu?')}
          {select('activity', 'Seberapa aktif kamu biasanya?')}
          {select('time', 'Berapa waktu yang kamu punya untuk bersiap?')}
        </div>
        <label className="iq-field iq-inset">
          <span>Batasan yang perlu kami hormati <small>· Opsional</small></span>
          <small id={`${id}-limits-hint`}>Misalnya, tidak bisa memakai sepatu terbuka di tempat kerja. Maks. 240 karakter.</small>
          <textarea name="limits" rows={3} maxLength={240} defaultValue={p.limits} aria-describedby={`${id}-limits-hint`}
            onChange={event => update('limits', event.currentTarget.value.trim() || undefined)} />
        </label>
      </div>}
      <div className="iq-actions">
        <button type="button" className="secondary" onClick={() => {
          setInvalid(undefined);
          if (page) setPage(page - 1);
          else onBack();
        }}>Kembali</button>
        <button type="submit" className="primary" data-next>{last ? 'Lihat hasil' : 'Lanjut'} <span aria-hidden="true">→</span></button>
      </div>
    </form>
  </section>;
}
