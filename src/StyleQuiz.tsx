import { useLayoutEffect, useRef, useState } from 'react';
import { conflicts, fields, normalize, pages, swatches } from './profile';
import type { Field, Profile } from './profile';
import './style-quiz.css';

type Props = { answers: Profile; onChange: (value: Profile) => void; onBack: () => void; onFinish: () => void };

export function StyleQuiz({answers, onChange, onBack, onFinish}: Props) {
  const groups = pages(answers);
  const [index, setIndex] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const group = groups[index];
  const issues = conflicts(answers);
  const visible = new Set(groups.flatMap(step => step.keys));
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    title.current?.focus({ preventScroll: true });
  }, [index]);

  function toggle(key: Field, value: string) {
    const values = answers[key] ?? [];
    const next = values.includes(value) ? values.filter(v => v !== value) : fields[key].multi ? [...values, value] : [value];
    onChange(normalize({...answers, [key]: next}));
  }
  return <section className="quiz-card style-quiz" aria-labelledby="quiz-title">
    <div className="quiz-progress"><span>{group ? 'Preferensi gaya' : 'Tinjau jawaban'}</span><span>{index + 1} / {groups.length + 1}</span></div>
    <progress aria-label="Progres kuis" value={index + 1} max={groups.length + 1}/>
    <h1 id="quiz-title" tabIndex={-1} ref={title}>{group?.title ?? 'Sudah sesuai?'}</h1>
    <p className="intro">{group?.note ?? 'Periksa prioritas dan batasan Anda. Bagian yang kosong memakai panduan umum.'}</p>
    {group ? group.keys.map(key => {
      const {label, hint, multi, options} = fields[key];
      const values = answers[key] ?? [];
      return <fieldset key={key} aria-describedby={hint ? `hint-${key}` : undefined}>
        <legend>{label}{multi && <small> · hingga {multi}</small>}</legend>
        {hint && <p id={`hint-${key}`}>{hint}</p>}
        <div className="style-options">{options.map(option => {
          if (key === 'goals' && ((option === 'Rambut' && !visible.has('hair')) || (option === 'Hijab' && !visible.has('veil')))) return null;
          const checked = values.includes(option);
          const color = ['favorite','reject','frameColor'].includes(key) && swatches[option];
          return <label key={option}>
            <input type={multi ? 'checkbox' : 'radio'} name={key} value={option} checked={checked}
              disabled={!!multi && !checked && values.length >= multi}
              onClick={() => { if (!multi && checked) toggle(key, option); }}
              onChange={() => { if (multi || !checked) toggle(key, option); }}/>
            {color && <svg width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill={color} stroke="currentColor" strokeOpacity=".24"/></svg>}
            <span>{option}{key === 'goals' && values[0] === option && <small> · Utama</small>}</span>
          </label>;
        })}</div>
        {values.length > 0 && <button className="text-action" aria-label={`Kosongkan: ${label}`} onClick={() => onChange(normalize({...answers,[key]:[]}))}>Kosongkan</button>}
      </fieldset>;
    }) : <>
      {!!issues.length && <div className="style-conflicts" role="alert"><strong>Ada pilihan yang bertentangan</strong>{issues.map(issue => <p key={issue}>{issue}</p>)}</div>}
      {groups.map(({title,keys},i) => <section className="style-summary" key={title}>
        <div><h2>{title}</h2>{keys.some(key => answers[key]) ? <dl>{keys.map(key => answers[key] && <div key={key}><dt>{fields[key].label}</dt><dd>{answers[key]!.join(' · ')}</dd></div>)}</dl> : <p>Tanpa preferensi</p>}</div>
        <button className="text-action" aria-label={`Ubah: ${title}`} onClick={() => setIndex(i)}>Ubah</button>
      </section>)}
    </>}
    <div className="style-actions">
      <button className="secondary" onClick={() => index ? setIndex(index - 1) : onBack()}>Kembali</button>
      {group && index < groups.length - 1 && <button className="text-action" data-review onClick={() => setIndex(groups.length)}>Tinjau sekarang</button>}
      <button className="primary" data-next disabled={!group && !!issues.length} onClick={() => group ? setIndex(index + 1) : onFinish()}>{!group ? 'Gunakan jawaban' : index === groups.length - 1 ? 'Tinjau' : 'Lanjut'}</button>
    </div>
  </section>;
}
