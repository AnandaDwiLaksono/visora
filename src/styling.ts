import type { Profile } from './profile.ts';

export function styling(p:Profile, covered:boolean, visible:boolean, active:boolean,line:string) {
  const time=p.time?.[0] ?? '5–10 menit', fast=time==='<5 menit', long=time==='>20 menit';
  const short=(p.length??p.target)?.[0]==='Pendek', shoulder=p.length?.[0]==='Sebahu';
  const canTie=shoulder || p.length?.[0]==='Panjang';
  const noCut=p.cut?.[0]==='Tidak mau potong' || p.hairAvoid?.includes('Memotong');
  const noSide=p.hairAvoid?.includes('Belahan samping'), clear=p.hairAvoid?.includes('Poni');
  const wish=p.hair?.[0], transition=short && fast && wish==='Comma hair';
  const side=transition || wish==='Belahan 60:40' || (!wish && (short || (!canTie && line==='structured')) && !noSide);
  const glasses=['Harian','Untuk gaya'].includes(p.glasses?.[0] ?? '');
  const texture=p.texture?.[0];
  const finish=texture==='Bergelombang' ? 'Remas gelombang saat lembap agar bentuknya bertahan.' :
    texture?.startsWith('Keriting') ? 'Bentuk ikal dengan jari basah, bukan sisir kering.' : texture==='Lurus' ? 'Angkat akar dengan ujung jari agar tidak lepek.' : 'Atur dengan jari saat masih lembap.';
  const tie=canTie && (p.tie || active || (!wish && noCut));
  const title=tie?(wish && wish!=='Ikuti arah tumbuh'?`${wish} dengan ikatan rendah`:'Ikat rendah di tengkuk'):side?'Belahan 60:40':wish && wish!=='Ikuti arah tumbuh'?wish:canTie?'Setengah ikat longgar':'Sapuan ke belakang';
  const front=
    side?'Buat garis belah sedikit di luar tengah. Sapu bagian yang lebih lebar ke samping.':
    wish==='Comma hair'?'Lengkungkan ujung depan ke arah alis membentuk koma.':wish==='Poni tirai'?'Belah poni di tengah, lalu lengkungkan kedua ujungnya ke luar.':
    wish==='Layer lembut'?'Arahkan ujung rambut depan menjauh dari pipi untuk memberi kesan berlapis.':
    canTie&&!tie?'Satukan bagian atas di belakang kepala dengan jepit kecil. Biarkan sisanya terurai.':'Sapu bagian depan ke belakang mengikuti arah tumbuh.';
  const action=tie?`${wish?front+' ':''}Kumpulkan rambut dengan tangan, lalu ikat longgar di tengkuk dengan karet kain.`:
    p.tie?`${front} Jika belum cukup panjang, jepit sisi di belakang telinga tanpa menarik akar.`:front;
  const veil=p.veil?.[0] ?? (active?'Sport hijab':'Segi empat');
  const drape=p.drape?.[0] ?? 'Seperti foto';
  const veilStart=veil==='Segi empat'?'Lipat kain membentuk segitiga, sejajarkan kedua ujungnya.':veil==='Pashmina'?'Sisakan satu sisi lebih panjang, lalu bentangkan melintasi dada.':'Sejajarkan bukaan wajah, lalu ratakan bahu dan bagian depan.';
  const move=active?'Angkat lengan dan bungkuk untuk memastikan kain tidak tersingkap.':'Coba menoleh dan duduk. Pastikan kain tetap menutup saat bergerak.';
  const edge=glasses?(covered?' Selipkan gagang di bawah lipatan tanpa menekan telinga.':' Rapikan helai di atas gagang kacamata.') : '';
  const extra=long?'Bagi rambut, lalu keringkan per bagian dengan aliran udara rendah.':time==='10–20 menit'?'Bentuk kedua sisi memakai jepit sementara sampai kering.':fast?'Biarkan kering alami.':finish;
  const caution=covered?`Panjang penutup: ${drape}. Jaga leher dan rambut tetap tertutup.`:visible?
    `Pertahankan warna asli.${p.tie?' Sisakan panjang yang cukup untuk diikat.':''}${clear?' Jaga dahi terbuka.':''}`:'Pertahankan penutup dan panjang seperti di foto.';
  const how=covered?`${veilStart} ${active?'Gunakan pengait datar yang tertutup bila perlu.':'Ratakan lipatan di bawah dagu.'} ${move}`:
    visible?`${action}${clear?' Angkat bagian depan agar dahi terbuka.':''} ${extra}`:'Rapikan bagian yang terlihat di sekitar kerah, tanpa mengubah penutup kepala.';
  const alternative=covered?'Jika kain bergeser, gunakan dalaman yang pas dan cek lagi panjang bagian depan.':
    !visible?'Coba kerah datar agar tidak bertumpuk.':tie?'Lipat ekor ikatan ke dalam dan sematkan dengan jepit datar.':
    short && !noSide && (transition || wish!=='Comma hair')?'Menuju comma hair: biarkan bagian depan memanjang. Untuk sekarang, lengkungkan ujung ke samping, tetap di atas garis dahi.':
    canTie?'Coba jepit kedua sisi ke belakang agar leher lebih sejuk.':'Tekan sisi dengan telapak lembap untuk hasil yang lebih rata.';
  const reason=covered?`${p.fabric?.[0] ?? 'Kain yang ringan'} dengan ${active?'lipatan pendek di sisi mengurangi tarikan saat bergerak':'lipatan rata memberi ruang di sekitar kerah'}.`:
    !visible?'Bentuk atau tekstur rambut tidak diasumsikan dari foto.':tie?`${shoulder?'Pada rambut sebahu, ikatan rendah':'Ikatan rendah'} menjangkau lebih banyak helai pendek dan menjaga wajah tetap bebas.`:
    side?`Belahan sedikit menyamping memberi arah ${texture==='Bergelombang'?'pada gelombang alami':'tanpa perlu banyak produk'}${clear?' sambil menjaga dahi terbuka':''}.`:
    short?'Volume cukup di depan supaya sisi pendek tetap rapi.':'Bentuk ini bisa dicoba dulu dengan jari sebelum mengubah panjang.';
  const salon=visible && !noCut && (p.cut || p.target || (short && wish)) ?
    `${short && !p.tie && (!p.target || p.target[0]==='Pendek')?'Rapikan pelipis dan tengkuk bertahap (low taper). Sisakan bagian atas agar bisa disapu.':'Tunjukkan batas panjang saat kering sebelum mulai.'} ${title}.${p.target?` Tujuan: ${p.target[0]}.`:''}${p.tie?' Tes ikatan sebelum dirapikan.':''}${glasses?' Cek panjang sisi saat kacamata terpasang.':''} ${caution}`:null;
  const routine=fast?['60 detik · '+(covered?'Ratakan bagian depan.':visible?action:'Rapikan kerah.'),'60 detik · Periksa lipatan pakaian.',`30 detik · ${glasses?'Bersihkan lensa.':'Cek alas kaki.'}`]:[
    covered?veilStart:visible?finish:'Ratakan kerah dan bahu.',
    covered?(long?'Uji lipatan dengan dalaman berbeda. ':'')+move:visible?(long || time==='10–20 menit'?extra:action):'Pastikan ujung pakaian tidak menghambat langkah.',
    `${glasses?'Bersihkan lensa. ':''}${active?'Coba jongkok dan melangkah lebar.':'Periksa bagian depan sambil duduk.'}`];
  if(p.care?.includes('Alis')) routine[2]+=' Sikat alis mengikuti arahnya.';
  if(p.care?.includes('Perawatan pakaian')) routine[2]+=' Bersihkan serat dengan sikat pakaian.';
  if(p.makeup && !['Tanpa makeup','Terbuka'].includes(p.makeup[0])) routine[2]+=` Untuk riasan ${p.makeup[0].toLowerCase()}, mulai dengan satu warna bibir.`;
  return {salon,routine,time,hair:{title:covered?[veil,p.pattern?.[0],drape].filter(Boolean).join(' · '):visible?title:'Pertahankan tampilan saat ini',reason,how:how+edge,alternative,caution},
    grooming:{title:fast?'Siap dalam tiga menit':long?'Persiapan tanpa terburu-buru':'Sebelum berangkat',reason:`Untuk ${time}, dahulukan yang paling terlihat.`,how:routine.join(' '),alternative:'Jika terburu-buru, cukup lakukan langkah pertama.',caution:'Gunakan yang sudah tersedia di rumah.'}};
}
