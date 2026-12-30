import { useLayoutEffect, useRef, useState } from 'react';
import { conflicts, fields, normalize, pages } from './profile';
import type { Field, Profile } from './profile';
import { Model } from './StudioHome';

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
  function question(key:Field) {
      const {label, hint, multi, options} = fields[key];
      const values = answers[key] ?? [];
      if (['favorite','reject','frameColor'].includes(key)) return <label key={key}>{label}
        <select name={key} value={multi?'':values[0]??''} onChange={e=>{if(e.target.value) toggle(key,e.target.value);else if(!multi)onChange(normalize({...answers,[key]:[]}));}}>
          <option value="">{multi?'Tambahkan warna':'Bantu pilihkan'}</option>
          {options.map(c=><option key={c} disabled={!!multi && (values.includes(c)||values.length>=multi)}>{c}</option>)}
        </select>{multi && values.map(c=><button key={c} onClick={()=>toggle(key,c)} aria-label={`Hapus ${c}`}>{c} ×</button>)}</label>;
      return <fieldset key={key} aria-describedby={hint ? `hint-${key}` : undefined}>
        <legend>{label}{multi && <small> · hingga {multi}</small>}</legend>
        {hint && <p id={`hint-${key}`}>{hint}</p>}
        <div className="style-options">{options.map(option => {
          if (key === 'goals' && ((option === 'Rambut' && !visible.has('hair')) || (option === 'Hijab' && !visible.has('veil')))) return null;
          const checked = values.includes(option);
          if(key==='hairAvoid' && option==='Memotong') return null;
          return <label key={option}>
            <input type={multi ? 'checkbox' : 'radio'} name={key} value={option} checked={checked}
              disabled={!!multi && !checked && values.length >= multi}
              onClick={() => { if (!multi && checked) toggle(key, option); }}
              onChange={() => { if (multi || !checked) toggle(key, option); }}/>
            {key==='head' && option==='Rambut terlihat' && <><Model index={0}/><Model index={1}/></>}
            {key==='head' && option==='Hijab' && <Model index={2}/>}
            <span>{option}{key === 'goals' && values[0] === option && <small> · Utama</small>}</span>
          </label>;
        })}</div>
        {values.length > 0 && <button className="text-action" aria-label={`Kosongkan: ${label}`} onClick={() => onChange(normalize({...answers,[key]:[]}))}>Kosongkan</button>}
      </fieldset>;
  }
  const essential:Field[]=['head','goals','occasion','time','cut','drape','coverage','glasses'];
  const more:[string,Field[]][]=[['Profil lokal dan ekspresi',['gender','expression']],['Gaya dan warna',['styles','palette','favorite','reject']],['Rambut',['length','tie','texture','hair','hairAvoid','target']],['Hijab',['veil','fabric','pattern']],['Bingkai',['frame','thickness','frameColor']],['Pakaian dan aksesori',['layer','avoid','fit','comfort','top','bottom','shoes','size','accessory']],['Perawatan',['care']]];
  const last=index===groups.length-1;
  return <section className="questions" aria-labelledby="quiz-title">
    <div className="progress-line"><span>Preferensi · {index+1} dari {groups.length}</span><progress aria-label="Progres kuis" value={index+1} max={groups.length}/></div>
    <h1 id="quiz-title" tabIndex={-1} ref={title}>{group.title}</h1><p>{group.note}</p>
    {group.keys.filter(k=>essential.includes(k)).map(question)}
    {more.map(([name,keys])=>{const list=keys.filter(k=>group.keys.includes(k));return list.length>0 && <details key={name}><summary>{name} · opsional</summary>{list.map(question)}</details>;})}
    {!!issues.length && <div role="alert">{issues.map(issue=><p key={issue}>{issue}</p>)}</div>}
    <div className="style-actions">
      <button className="secondary" onClick={() => index ? setIndex(index - 1) : onBack()}>Kembali</button>
      {!last && <button disabled={!!issues.length} onClick={onFinish}>Bantu pilihkan</button>}
      <button className="primary" data-next disabled={last && !!issues.length} onClick={() => last ? onFinish() : setIndex(index + 1)}>{last?'Lihat hasil':'Lanjut'}</button>
    </div>
  </section>;
}
