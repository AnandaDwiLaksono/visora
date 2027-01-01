import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {localGuide,localPrimary} from './local-guide';
import {examples} from './studio-examples';
import {StudioVisual} from './StudioVisual';
import {Model} from './StudioHome';
import {outfitPalette} from './guide-validation';
import {keyFor,visualChoice,type Evidence,type Guide,type Intake,type Slot} from './studio-v3';
import type {useStudioGuide} from './useStudioGuide';
import type {VisionResult} from './vision-result';
import './personal-guide.css';

const labels:Record<string,string>={A:'Pria · Kantoran',B:'Pria · Lapangan',C:'Wanita · Kampus',D:'Wanita berhijab · Kantoran',E:'Wanita berhijab · Lapangan',F:'Wanita · Formal'};
export function SampleGuide(){
  const query=new URLSearchParams(location.search).get('profile')??'A';
  const [id,setId]=useState(Object.hasOwn(examples,query)?query:'A');
  return <><div className="example-picker no-print"><label>Profil contoh <select value={id} onChange={e=>{
    setId(e.target.value);history.replaceState(null,'',`/sample-report?profile=${e.target.value}`);
  }}>{Object.keys(examples).map(key=><option key={key} value={key}>{labels[key]??'Profil '+key}</option>)}</select></label><a href="/upload">Mulai dengan fotomu</a></div>
    <PersonalGuide key={id} profile={examples[id]} example={id}/></>;
}

const icons:Record<string,string>={summary:'≡',glow:'✦',face:'◐',head:'∿',eyewear:'∞',outfit:'◇',grooming:'✧',future:'◷',plan:'✓',pdf:'↓'};
const keys=(c:ReturnType<typeof visualChoice>)=>keyFor(c.slot,c.head,c.look,c.frame);
type Item=Guide['grooming']&{action?:'keep'|'change'};
export function PersonalGuide({photo,body,profile,vision,ai,reanalyze,example}:{photo?:HTMLCanvasElement;body?:HTMLCanvasElement;profile:Intake;vision?:VisionResult;ai?:ReturnType<typeof useStudioGuide>;reanalyze?:()=>void;example?:string}){
  const [confirmed,setConfirmed]=useState(false);
  const shape=vision?.measurements&&vision.estimates.lighting!=='clipped'?vision.estimates.shape:null;
  const evidence:Evidence={shape:confirmed?shape:null,lighting:vision?.estimates.lighting??'unverified'};
  const local=useMemo(()=>localGuide(profile,evidence),[profile,evidence.shape,evidence.lighting]);
  const g=ai?.guide??local, primary=ai?.guide?0:localPrimary(profile);
  const [chapter,setChapter]=useState(''),[toc,setToc]=useState(false),[copy,setCopy]=useState('');
  const [selection,setSelection]=useState({head:0,frame:0,look:primary,glow:primary});
  const {head,frame,look,glow}=selection;
  const h=g.heads[head]??g.heads[0],veil=g.headType==='hijab';
  const frames=g.eyewear?[g.eyewear,...g.eyewearAlternatives??[]]:[];
  const f=frames[frame]??frames[0],l=g.looks[look],full=g.looks[glow];
  const chapters:Record<string,string>={summary:'Ringkasan',glow:'Full Glow Up',face:'Wajah & Warna',...(h?{head:veil?'Hijab':'Hairstyle'}:{}),...(f?{eyewear:'Kacamata & Aksesori'}:{}),outfit:'Outfit',grooming:profile.makeup&&profile.makeup!=='Tidak'?'Grooming & Makeup':'Grooming',future:'Future Look',plan:'Glow Up Plan'};
  const current=Object.hasOwn(chapters,chapter)?chapter:ai?.guide?'glow':'summary';
  const choice=(slot:Slot)=>slot==='glow'?visualChoice(slot,0,glow,0):visualChoice(slot,head,look,frame);
  useEffect(()=>{
    if(!ai?.guide)return;
    const slots:Slot[]=current==='future'?['future10','future20']:current==='head'||current==='outfit'||current==='eyewear'||current==='glow'?[current]:[];
    slots.forEach(slot=>ai.request(choice(slot)));
  });
  function open(id:string){setChapter(id);setToc(false);requestAnimationFrame(()=>document.getElementById(id)?.focus());}
  const section=(id:string,children:ReactNode)=><section id={id} data-active={current===id} tabIndex={-1} className="guide-section" aria-label={chapters[id]}><h2>{chapters[id]}</h2>{children}</section>;
  const controls=(type:keyof typeof selection,items:Item[])=>items.length>1&&<fieldset className="variations no-print"><legend>Jelajahi alternatif</legend>{items.map((item,i)=><button key={i} aria-pressed={selection[type]===i} onClick={()=>{setSelection(old=>({...old,[type]:i}));setCopy('');requestAnimationFrame(()=>document.querySelector<HTMLElement>(`#${current} h3`)?.focus());}}><strong>{item.name}</strong><small>{i===(type==='glow'||type==='look'?primary:0)?'Rekomendasi Utama':item.why}</small></button>)}</fieldset>;
  const title=(item:Item,main:boolean)=><>{main&&<p className="verdict">Rekomendasi Utama</p>}<h3 tabIndex={-1}>{item.name}</h3></>;
  const reasons=(item:Item)=><p>{item.action==='keep'&&<strong>Yang sudah cocok: </strong>}{item.why}</p>;
  const practical=(item:Item)=><><p className="rule">{item.how}</p><p><strong>Opsi praktis</strong> · {item.alternative}</p></>;
  const swatches=(label:string,colors:{name:string;hex:string}[])=>colors.length>0&&<div><h4>{label}</h4><div className="guide-colors">{colors.map((c,i)=><div key={i}><span style={{backgroundColor:c.hex}}/><strong>{c.name}</strong></div>)}</div></div>;
  const sampleIndex=example==='A'?0:example==='C'?1:example==='D'?2:undefined;
  function illustration(slot:Slot){
    if(!ai?.guide||!photo){
      if(sampleIndex!==undefined&&(slot==='glow'||slot==='head'||slot==='outfit'))return <figure className="guide-example no-print"><Model index={sampleIndex} full={slot!=='head'}/><figcaption>Referensi gaya · Ilustrasi AI, bukan hasil pribadi</figcaption></figure>;
      const reference=slot==='eyewear'?'/editorial/frames.jpg':slot==='outfit'?'/editorial/layers.jpg':slot==='head'&&!veil?'/editorial/hair.jpg':undefined;
      if(reference)return <figure className="guide-example no-print"><img src={reference} alt="Referensi editorial umum" loading="lazy"/><figcaption>Referensi umum, bukan simulasi gaya terpilih</figcaption></figure>;
      return null;
    }
    const key=keys(choice(slot));
    return <StudioVisual key={key} slot={slot} image={ai.images[key]} photo={photo} body={body} onReject={()=>ai.reject(key)} onCancel={ai.cancel}/>;
  }
  const groomNote=profile.makeup&&profile.makeup!=='Tidak';
  return <article id="report" className="style-report personal-guide">
    <header><p className="kicker">{example?'Contoh laporan':ai?.guide?'Personal Style Report':'Panduan lokal'}</p><h1 tabIndex={-1}>Panduan gaya kamu.</h1>
    {photo?<div className="actions no-print"><a href="/quiz">Ubah Profil</a><a href="/upload">Ganti Foto</a><button onClick={reanalyze}>Analisis Ulang</button></div>:<p>{[profile.age+' tahun',profile.job,profile.environment,profile.dress,profile.time].filter(Boolean).join(' · ')}</p>}</header>
    <div className="editorial"><aside className="report-toc no-print" data-expanded={toc}>
      <p className="toc-title">Daftar isi</p><button className="toc-toggle" aria-expanded={toc} aria-controls="report-menu" onClick={()=>setToc(!toc)}>Daftar isi <small>{chapters[current]}</small><span aria-hidden="true">⌄</span></button>
      <nav className="report-menu" id="report-menu" aria-label="Bagian panduan">{Object.entries(chapters).map(([id,label])=><button key={id} aria-current={id===current?'true':undefined} onClick={()=>open(id)}><span aria-hidden="true">{icons[id]}</span>{label}</button>)}
        <button className="pdf-action" onClick={()=>window.print()}><span aria-hidden="true">{icons.pdf}</span>Simpan PDF</button><small>Versi teks, tanpa foto.</small></nav>
    </aside><div className="guide-content">
      {ai?.error&&<p className="rule no-print" role="alert">{ai.error}</p>}
      <div className="guide-body">
      {section('summary',<><p className="lead">{g.summary}</p><h3>Tiga langkah pertama</h3><ol>{g.changes.map((item,i)=><li key={i}>{item}</li>)}</ol>{profile.limits&&<p className="rule">Batasanmu: {profile.limits}. Lewati saran yang bertentangan.</p>}<button className="primary no-print" onClick={()=>open('glow')}>Lihat Full Glow Up</button></>)}
      {section('glow',<>{title(full,glow===primary)}{illustration('glow')}{reasons(full)}{controls('glow',g.looks)}{swatches('Palet paduan',outfitPalette(full))}<h4>Cara merangkainya</h4><ul>{[g.heads[0]?.name,frames[0]?.name,[full.top,full.bottom,full.outer].filter(Boolean).join(' · '),`${full.shoes} · ${full.accessories}`].filter(Boolean).map(item=><li key={item}>{item}</li>)}</ul>{practical(full)}</>)}
      {section('face',<><h3>Warna di dekat wajah</h3>{swatches('Palet utama',g.colors)}{swatches('Netral', [{name:'Krem oat',hex:'#e9ddcb'},{name:'Biru tinta',hex:'#25344b'}])}{swatches('Aksen', [{name:'Terakota',hex:'#a8624b'},{name:'Hijau lumut',hex:'#687355'}])}<p>{g.face}</p>
        {shape&&!ai?.guide&&<label className="permission no-print"><input id="confirm-contour" type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Gunakan perkiraan kontur jika dahi dan rahang terlihat utuh.</label>}
        <details className="guide-details no-print"><summary>Catatan pengamatan</summary><p>{[...g.observed,...g.estimates,...g.unknown].join(' ')}</p></details>
        <p className="paper-only">{[...g.observed,...g.estimates,...g.unknown].join(' ')}</p>
        {swatches('Contoh kombinasi alternatif',outfitPalette(g.looks[(primary+1)%g.looks.length]))}<p className="rule">{g.colorTip}</p></>)}
      {h&&section('head',<>{title(h,head===0)}{illustration('head')}{reasons(h)}<p>{h.fit}</p>{controls('head',g.heads)}{practical(h)}<p>{h.minutes} menit · {h.maintenance}</p>
        <h4>{veil?'Tutorial hijab':'Catatan barber atau salon'}</h4><p>{h.instructions}</p><div className="no-print"><button className="text-action" onClick={async()=>{try{await navigator.clipboard.writeText(h.instructions);setCopy('Tersalin.');}catch{setCopy('Salin teks di atas secara manual.');}}}>Salin panduan</button> <span role="status">{copy}</span></div></>)}
      {f&&section('eyewear',<>{title(f,frame===0)}{illustration('eyewear')}{reasons(f)}{controls('frame',frames)}<p>{f.brief}</p>{practical(f)}</>)}
      {section('outfit',<>{title(l,look===primary)}{illustration('outfit')}{reasons(l)}{controls('look',g.looks)}{swatches('Palet paduan',outfitPalette(l))}<dl>{Object.entries({'Atasan atau terusan':l.top,Bawahan:l.bottom,Luaran:l.outer,Sepatu:l.shoes,Aksesori:l.accessories,Warna:l.colors,Potongan:l.fit,Bahan:l.fabric,Cuaca:l.weather}).map(([label,value])=>value&&<div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{practical(l)}</>)}
      {section('grooming',<>{title(g.grooming,true)}<figure className="routine-reference no-print" aria-label="Referensi rutinitas grooming"><img src={groomNote?'/editorial/portrait.jpg':'/editorial/layers.jpg'} alt="Referensi editorial penampilan rapi" loading="lazy"/><figcaption><span>01 · Persiapan</span><span>02 · Rapikan</span><span>03 · Cek di cahaya alami</span></figcaption></figure>{reasons(g.grooming)}{practical(g.grooming)}{groomNote&&<p>Pakai produk yang sudah nyaman digunakan.</p>}</>)}
      {section('future',<><p>Eksplorasi gaya, bukan prediksi penampilan.</p>{!ai?.guide&&<p>Ilustrasi tidak tersedia dalam panduan lokal.</p>}{(['future10','future20'] as const).map((slot,i)=><div key={slot}><h3>+{(i+1)*10} tahun</h3>{ai?.guide&&illustration(slot)}</div>)}</>)}
      {section('plan',Object.entries({'Harian':g.plan.today,'Mingguan':g.plan.week,'Bulanan':g.plan.month}).map(([label,step])=><div key={label}><h3>{label}</h3><p>{step}</p></div>))}
      </div>
    </div></div>
  </article>;
}
