import {useMemo,useRef,useState,type ReactNode} from 'react';
import {PhotoPreview} from './PhotoPreview';
import {Geometry} from './Report.tsx';
import {localGuide,localPrimary} from './local-guide';
import {examples} from './studio-examples';
import {StudioVisual} from './StudioVisual';
import {keyFor,useStudioGuide} from './useStudioGuide';
import {outfitPalette} from './guide-validation';
import type {Evidence,Guide,Intake,Slot} from './studio-v3';
import type {VisionResult} from './vision-result';
import './personal-guide.css';

export function SampleGuide(){
  const query=new URLSearchParams(location.search).get('profile')??'A';
  const [id,setId]=useState(Object.hasOwn(examples,query)?query:'A');
  return <><div className="example-picker no-print"><label>Profil fiktif dewasa <select value={id} onChange={e=>{
    setId(e.target.value);history.replaceState(null,'',`/sample-report?profile=${e.target.value}`);
  }}>{Object.entries(examples).map(([key,p])=><option key={key} value={key}>{key} · {p.job??'Profil minimal'}, {p.age} tahun</option>)}</select></label><a href="/upload">Mulai dengan fotomu</a></div>
    <PersonalGuide key={id} profile={examples[id]}/></>;
}

function Advice({item}:{item:Guide['grooming']}){
  return <><h3>{item.name}</h3><p>{item.why}</p><p className="rule">{item.how}</p><p><strong>Alternatif</strong> · {item.alternative}</p></>;
}

export function PersonalGuide({photo,body,profile,vision,reanalyze}:{photo?:HTMLCanvasElement;body?:HTMLCanvasElement;profile:Intake;vision?:VisionResult;reanalyze?:()=>void}){
  const [confirmed,setConfirmed]=useState(false);
  const shape=vision?.measurements&&vision.estimates.lighting!=='clipped'?vision.estimates.shape:null;
  const evidence:Evidence={shape:confirmed?shape:null,lighting:vision?.estimates.lighting??'unverified'};
  const ai=useStudioGuide(profile,evidence,photo,body);
  const local=useMemo(()=>localGuide(profile,evidence),[profile,evidence.shape,evidence.lighting]);
  const g=ai.guide??local;
  const live=Boolean(import.meta.env.VISORA_STUDIO_LIVE);
  const [self,setSelf]=useState(false),[localOnly,setLocalOnly]=useState(false);
  // AI first: the local fallback stays behind the consent card until the user chooses it or AI fails.
  const gate=ai.enabled&&!ai.attempted&&!localOnly||ai.busy==='vision';
  const primary=ai.guide?0:localPrimary(profile);
  const [selection,setSelection]=useState({guide:g,head:0,look:primary});
  const {head,look}=selection.guide===g?selection:{head:0,look:primary};
  const h=g.heads[head],l=g.looks[look], veil=g.headType==='hijab';
  const [tab,setTab]=useState<string>(),[copy,setCopy]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const chapters:Record<string,string>={summary:'Ringkasan',glow:'Your Glow Up Look',face:'Wajah & warna',...(h?{head:veil?'Hijab':'Rambut'}:{}),...(g.eyewear?{eyewear:'Kacamata & aksesori'}:{}),outfit:'Outfit',grooming:profile.makeup&&profile.makeup!=='Tidak'?'Grooming & makeup':'Rutinitas',...(ai.guide?{future:'Future Look'}:{}),plan:'Rencana glow up'};
  const current=tab&&Object.hasOwn(chapters,tab)?tab:ai.guide?'glow':'summary';
  function open(id:string){setTab(id);requestAnimationFrame(()=>document.getElementById(id)?.focus());}
  const section=(id:string,children:ReactNode)=><section id={id} data-active={current===id} tabIndex={-1} className="guide-section" aria-label={chapters[id]}><h2>{chapters[id]}</h2>{children}</section>;
  const controls=(type:'head'|'look',items:{name:string}[])=>items.length>1&&<fieldset className="variations no-print"><legend>{type==='look'?'Pilih paduan':veil?'Pilih lipatan':'Pilih tatanan'}</legend>{items.map(({name},i)=><button key={i} disabled={!!ai.busy} aria-pressed={(type==='head'?head:look)===i} onClick={()=>{setSelection({guide:g,head,look,[type]:i});setCopy('');}}>{name}</button>)}</fieldset>;
  const swatches=(label:string,colors:{name:string;hex:string}[])=>colors.length>0&&<><h4>{label}</h4><div className="guide-colors">{colors.map((c,i)=><div key={i}><span style={{backgroundColor:c.hex}}/><strong>{c.name}</strong></div>)}</div></>;
  const lookPalette=swatches('Palet paduan ini',outfitPalette(l));
  const kept=(item?:{action?:'keep'|'change'}|null)=>item?.action==='keep';
  const verdict=(item:{action?:'keep'|'change'})=>item.action&&<p className="verdict">{item.action==='keep'?'Pertahankan · sudah cocok':'Perubahan yang disarankan'}</p>;
  const combination=[!kept(h)&&h?.name,!kept(g.eyewear)&&g.eyewear?.name,l.name].filter(Boolean).join(' · ');
  function illustration(slot:Slot){
    if(!ai.guide||!photo)return null;
    if((slot==='head'&&kept(h))||(slot==='eyewear'&&kept(g.eyewear)))return <p className="no-print">Tidak perlu simulasi: bagian ini dipertahankan seperti di fotomu.</p>;
    const key=keyFor(slot,head,look);
    const brief={head:h?.brief,eyewear:g.eyewear?.brief,outfit:l.brief,glow:combination,future10:'Eksplorasi +10 tahun, bukan prediksi.',future20:'Eksplorasi +20 tahun, bukan prediksi.'}[slot];
    return <StudioVisual key={key} slot={slot} photo={photo} body={body} url={ai.pictures[key]} brief={brief??''} remaining={ai.remaining} veil={veil} busy={ai.pending===key} locked={!!ai.busy} failure={!!ai.failures[key]} onGenerate={()=>void ai.request(slot,head,look)} onReject={()=>ai.reject(key)} onCancel={ai.cancel}/>;
  }
  return <article id="report" className="style-report personal-guide">
    <header><p className="kicker">{!photo?'Demo · Profil fiktif dewasa':ai.guide?(live?'Panduan AI personal':'Uji AI personal · Respons simulasi offline'):gate?'AI personal':'Panduan lokal cadangan · Tanpa AI generatif'}</p><h1 tabIndex={-1}>Panduan gaya kamu.</h1>
    {photo?<div className="actions no-print"><a href="/quiz">Ubah preferensi</a><a href="/upload">Ganti foto</a><button onClick={reanalyze}>Analisis ulang</button></div>:<p>{[profile.age+' tahun',profile.job,profile.environment,profile.dress,profile.time].filter(Boolean).join(' · ')}. Contoh berbasis jawaban, tanpa pembacaan foto.</p>}</header>
    <div className="editorial" data-focus={ai.guide?'result':undefined}>
      <aside className="no-print">
        {photo?!ai.guide&&<><button className="enlarge" aria-label="Perbesar foto awal" onClick={()=>dialog.current?.showModal()}><PhotoPreview source={photo} label="Foto awal" className="reference"/></button>
          <dialog ref={dialog} aria-label="Foto awal"><button onClick={()=>dialog.current?.close()}>Tutup</button><PhotoPreview source={photo} className="preview" label="Foto awal diperbesar"/></dialog>
          <p>Referensi awal, bukan simulasi. {body?'Foto tubuh tersedia; ukuran dan proporsi tidak diukur.':'Proporsi tubuh tidak diketahui.'}</p></>:<p>Profil ilustratif. Pilih contoh lain untuk membandingkan saran.</p>}
        {shape&&<label className="permission"><input id="confirm-contour" type="checkbox" checked={confirmed} disabled={!!ai.guide||!!ai.busy} onChange={e=>setConfirmed(e.target.checked)}/> Dahi dan rahang terlihat utuh. Gunakan perkiraan kontur wajah.</label>}
        <button className="secondary" disabled={gate} onClick={()=>window.print()}>Simpan PDF</button><small>Semua bagian dalam bentuk teks. Foto dan ilustrasi tidak disertakan.</small>
        {ai.guide&&<button className="text-action" onClick={ai.clear}>Hapus hasil AI dan kembali ke panduan lokal</button>}
      </aside>
      <div className="guide-content">
      {gate&&!ai.busy&&<div className="ai-consent no-print">
        <h2>Buat panduan personalmu</h2>
        <p>{live?`Satu permintaan: foto wajah${body?' dan tubuh':''}, jawaban kuis, dan hasil pemeriksaan dikirim dari perangkat ini lewat server lokal dan 9Router ke penyedia AI eksternal. Server lokal menahan foto sementara di memori (paling lama 15 menit, atau sampai Reset sesi) dan tidak menulisnya ke disk. Penyimpanan di 9Router dan penyedia mengikuti pengaturan dan kebijakan mereka; Reset tidak menarik kembali data yang sudah dikirim.`:`Uji AI personal offline. Satu analisis dengan foto sintetis${body?' wajah dan tubuh':' wajah'}, profil dan hasil pemeriksaan ke server lokal. Tidak diteruskan ke provider.`}</p>
        <label className="permission"><input type="checkbox" id="ai-consent" checked={self} onChange={e=>setSelf(e.target.checked)}/> {live?'Ini foto saya sendiri, saya berusia 18+, dan saya mengizinkan pengiriman ini.':'Ini foto sintetis dewasa dan saya mengizinkan satu analisis uji.'}</label>
        <div className="actions"><button className="primary" disabled={!self} onClick={()=>void ai.request('vision')}>Buat panduan AI</button><button className="text-action" onClick={()=>setLocalOnly(true)}>Pakai panduan lokal saja</button></div>
      </div>}
      {ai.busy&&<div role="status" className="no-print">Menyiapkan {ai.busy==='vision'?'panduan':'ilustrasi'}… <button className="text-action" onClick={ai.busy==='vision'?ai.clear:ai.cancel}>Batalkan permintaan</button></div>}
      {ai.error&&<p className="no-print" role="alert">{ai.error}</p>}
      <div className="guide-body" hidden={gate}>
      <nav className="report-menu no-print" aria-label="Bagian panduan">{Object.entries(chapters).map(([id,label])=><button key={id} aria-current={id===current?'true':undefined} onClick={()=>open(id)}>{label}</button>)}</nav>
      {section('summary',<><p className="lead">{g.summary}</p><h3>Tiga langkah pertama</h3><ol>{g.changes.map((item,i)=><li key={i}>{item}</li>)}</ol>
        {profile.limits&&<p className="no-print rule">Batasanmu: {profile.limits}. Teks bebas belum tentu dikenali. Lewati saran yang bertentangan.</p>}
        {photo&&!ai.enabled&&<p className="no-print">{live?'Isi kuis (minimal usia) untuk membuat panduan AI. ':'AI personal belum aktif. '}Saran lokal memakai pemeriksaan wajah dan konteks yang tersedia. Foto tetap di perangkat.</p>}
        <button className="primary no-print" onClick={()=>open('glow')}>Lihat paduan lengkap</button></>)}
      {section('glow',<><h3>{l.name}</h3>{illustration('glow')}<p>{l.why}</p><ul>{[h&&`${kept(h)?'Pertahankan: ':''}${h.name} — ${h.how}`,g.eyewear&&`${kept(g.eyewear)?'Pertahankan: ':''}${g.eyewear.name} — ${g.eyewear.how}`,g.grooming.how,[l.top,l.bottom,l.outer].filter(Boolean).join(' · '),`${l.shoes} · ${l.accessories}`,l.colors].filter(Boolean).map((item,i)=><li key={i}>{item}</li>)}</ul><p>{l.how}</p>
        {!ai.guide&&<p className="rule">Panduan merangkai tampilan, bukan gambar hasil perubahan. {photo?'Simulasi personal memerlukan izin AI terpisah.':'Tidak ada foto pribadi di demo ini.'}</p>}
        <div className="no-print">{lookPalette}</div>{h&&controls('head',g.heads)}{controls('look',g.looks)}</>)}
      {section('face',<><p>{g.face}</p>{vision?.measurements&&<Geometry data={vision.measurements}/>}
        {g.observed.length>0&&<p><strong>Terlihat</strong> · {g.observed.join(' ')}</p>}{g.estimates.length>0&&<p><strong>Perkiraan</strong> · {g.estimates.join(' ')}</p>}
        <p><strong>Belum diketahui</strong> · {g.unknown.join(' ')}</p>
        {swatches('Warna untuk dieksplorasi di dekat wajah',g.colors)}<p>{g.colorTip}</p></>)}
      {h&&section('head',<>{controls('head',g.heads)}{verdict(h)}<Advice item={h}/>{ai.guide&&<p><strong>Ciri visual</strong> · {h.brief}</p>}<p>{h.fit}</p><p>{h.minutes} menit · {h.maintenance}</p>
        {!ai.guide&&<p>{veil?h.brief:h.instructions}</p>}
        <h4>{veil?'Tutorial hijab':'Catatan barber atau salon'}</h4><p>{veil||ai.guide?h.instructions:h.brief}</p>
        <div className="no-print"><button className="text-action" onClick={async()=>{try{await navigator.clipboard.writeText(veil||ai.guide?h.instructions:h.brief);setCopy('Tersalin.');}catch{setCopy('Pilih dan salin teks di atas secara manual.');}}}>{veil?'Salin tutorial hijab':'Salin catatan barber atau salon'}</button> <span role="status">{copy}</span></div>{illustration('head')}</>)}
      {g.eyewear&&section('eyewear',<>{verdict(g.eyewear)}<Advice item={g.eyewear}/>{illustration('eyewear')}</>)}
      {section('outfit',<>{controls('look',g.looks)}<Advice item={l}/><div className="no-print">{lookPalette}</div><dl>{Object.entries({'Atasan atau terusan':l.top,Bawahan:l.bottom,Luaran:l.outer,Sepatu:l.shoes,Aksesori:l.accessories,Warna:l.colors,Potongan:l.fit,Bahan:l.fabric,Cuaca:l.weather}).map(([label,value])=>value&&<div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{illustration('outfit')}</>)}
      {section('grooming',<Advice item={g.grooming}/>)}
      {ai.guide&&section('future',<><p>Eksplorasi usia, bukan prediksi. Setiap pilihan memerlukan izin terpisah.</p>{illustration('future10')}{illustration('future20')}</>)}
      {section('plan',Object.entries({'Hari ini':g.plan.today,'7 hari':g.plan.week,'30 hari':g.plan.month}).map(([title,step])=><div key={title}><h3>{title}</h3><p>{step}</p></div>))}
      </div>
      </div>
    </div>
  </article>;
}
