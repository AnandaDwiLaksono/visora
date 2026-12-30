import { useEffect, useRef, useState } from 'react';
import { questions, quizSchema } from './quiz';
import type { QuizAnswers } from './quiz';
import { Arrow } from './Landing';
import { OutfitProfile } from './OutfitProfile';

export function Quiz({ answers, onChange, onFinish, onBack, steps = questions }: { answers: QuizAnswers; onChange: (answers: QuizAnswers) => void; onFinish: () => void; onBack: () => void; steps?: typeof questions }) {
  const [index, setIndex] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const question = steps[index];
  useEffect(() => { title.current?.focus(); }, [index]);
  const next = () => index === steps.length - 1 ? onFinish() : setIndex(index + 1);
  return <section className="quiz-card" aria-labelledby="quiz-title">
    <div className="quiz-progress"><span>{question.group}</span><span>{index + 1} / {steps.length}</span></div>
    <progress aria-label="Progress kuis" value={index + 1} max={steps.length}/>
    <h1 id="quiz-title" ref={title} tabIndex={-1}>{question.title}</h1><p className="intro">{question.note}</p>
    <fieldset className="quiz-options"><legend className="sr-only">{question.title}</legend>{question.choices.map(([value, label, note, icon]) => <label className="quiz-option" key={value}>
      <input type="radio" name={question.key} value={value} checked={answers[question.key] === value} onChange={() => onChange(quizSchema.parse({ ...answers, [question.key]: value }))}/>
      <span aria-hidden="true" className={`option-icon option-${question.key}-${value}`}>{icon}</span><span><strong>{label}</strong><small>{note}</small></span>
    </label>)}</fieldset>
    {question.key === 'palette' && <OutfitProfile answers={answers} onChange={onChange}/>}
    <div className="quiz-actions"><button className="secondary" onClick={() => index ? setIndex(index - 1) : onBack()}>Kembali</button><button className="text-action" onClick={next}>Lewati</button><button className="primary" disabled={!answers[question.key]} onClick={next}>{index === steps.length - 1 ? 'Selesai' : 'Lanjut'} <Arrow/></button></div>
    <button className="text-action skip-quiz" onClick={onFinish}>Selesai dengan jawaban ini</button>
  </section>;
}
