import {bare, covered, eyewear, type Evidence, type Guide, type Intake} from './studio-v3.ts';

type Advice = NonNullable<Guide['eyewear']>;
type Look = Guide['looks'][number];

const shapeNames = {oval: 'oval', round: 'bulat', square: 'persegi', oblong: 'memanjang', heart: 'hati', diamond: 'wajik'} as const;
const palette = [
  {name: 'Biru tinta', hex: '#273950'}, {name: 'Krem oat', hex: '#E4D6BB'}, {name: 'Hijau lumut', hex: '#647554'},
];

type Head = Guide['heads'][number];
const prepCap = (p: Intake) => p.time === 'Lebih dari 30 menit' ? 90 : p.time === '15–30 menit' ? 30 : p.time === '5–15 menit' ? 15 : 4;

const restrictions = (p: Intake) => new Set(Array.from((p.limits ?? '').toLowerCase().matchAll(/(?:tanpa|hindari|tidak (?:bisa|boleh|dapat|mau|ingin) (?:pakai|menggunakan))\s+(?:bahan\s+)?(wol|wool|denim|linen|katun|satin|poliester|polyester|kulit sintetis|jersey|blazer|rok|aksesori)\b/g), m => m[1]));
const pickFabric = (avoid: Set<string>, ...choices: string[]) =>
  choices.find(choice => !Array.from(avoid).some(material => choice.toLowerCase().includes(material))) ?? 'kain ringan yang sudah cocok untuk kamu';

function hijabIdeas(p: Intake, glasses: boolean, cap: number, avoid: Set<string>): Head[] {
  const hips = p.coverage === 'Menutup pinggul';
  const target = hips ? 'sampai pinggul' : p.coverage === 'Menutup dada' ? 'sampai menutup dada' : 'sepanjang cakupan semula';
  const fold = hips ? 'Ambil segi empat ukuran ekstra panjang; lipat hanya tepi atas agar bidang depan tidak memendek.' : 'Lipat segi empat menyerong, dengan satu sudut sedikit lebih panjang untuk panel depan.';
  const measure = hips ? 'Ukur dari bahu ke pinggul saat duduk; sisakan panjang untuk pengikat samping. ' : 'Ukur bidang depan setelah satu sisi disampirkan. ';
  const reference = p.coverage === 'Seperti foto' ? ' Kalau cakupan tidak jelas di foto, jadikan hijab yang sedang kamu pakai sebagai patokan.' : '';
  const active = p.activity === 'Sangat aktif' || p.job === 'Pekerja lapangan';
  const check = `Jaga penutupan kepala dan leher, serta bidang depan ${target}. ${active ? 'Uji naik satu anak tangga dan meraih; rapikan ujung agar tidak tersangkut tanpa mengurangi cakupan.' : 'Uji dengan menoleh, duduk, dan mengangkat tangan.'}${reference}`;
  const frame = glasses ? ' Pasang kacamata sebelum mengunci sisi; sisakan ruang untuk gagang di pelipis.' : '';
  const voile = pickFabric(avoid, 'voile katun rapat', 'voile serat lain yang tidak menerawang');
  const knit = pickFabric(avoid, 'jersey ringan', 'rajut halus ringan yang tidak menerawang');
  const refine = cap >= 15 ? ' Jika sisi bergeser saat meraih, setel ulang tumpang tindih sebelum menambah klip kedua.' : '';
  const ideas = [
    {name: 'Segi empat dua panel', why: 'Dua panel rata mudah disetel ulang sebelum berangkat.',
      how: 'Bentangkan dua sisi ke depan dengan tumpang tindih lebar.', alternative: 'Coba dulu di depan cermin dengan satu klip kain yang bisa dilepas; tak perlu membeli.',
      brief: `Coba segi empat ${voile} polos warna krem oat. Pilih ukuran yang tetap menjuntai ${target}.`,
      instructions: `${fold} Bentuk tepi di wajah, satukan dengan klip kain, lalu ratakan dua panel ${target}.${refine}${frame}`,
      maintenance: 'Angin-anginkan voile setelah dipakai. Setrika bagian tepi dengan suhu sesuai label agar lipatan mudah dibentuk.',
      fit: check, minutes: refine ? 6 : 3},
    {name: 'Pashmina satu bahu', why: 'Satu sisi terjangkar di bahu tanpa menumpuk di bawah dagu.',
      how: 'Pilih kain doff yang tidak licin dan lipat hanya bagian tepi yang membingkai wajah.', alternative: 'Uji jatuh kain dengan menyampirkan panel ke bahu sebelum memasang pengikat.',
      brief: `Coba pashmina crepe ringan polos warna biru tinta. ${measure}Pastikan panel lebar tetap jatuh ${target}.`,
      instructions: `Atur dua ujung tidak sama panjang. Ratakan panel lebar ${target}; silang hanya ujung pendek ke bahu dan jepit ke lapisan kain, bukan kulit.${frame}`,
      maintenance: 'Gantung crepe hingga kering; simpan tergulung agar tidak terbentuk bekas lipatan keras.',
      fit: `${check} Panel lebar tidak boleh terseret saat duduk.`, minutes: 4},
    {name: 'Instan panel utuh', why: 'Tanpa ujung bebas, mudah dipakai saat banyak berpindah tempat.',
      how: 'Gunakan model tarik dengan panel utuh; cek ukuran bukaan wajah.', alternative: 'Jika belum punya model instan, pakai lipatan segi empat dua panel dan kunci sisi tanpa menambah gulungan.',
      brief: `Coba model instan dari ${knit} polos warna hijau lumut dengan panel utuh ${target}; cek kain tidak menerawang saat direntangkan.`,
      instructions: `Tarik model instan, ratakan bukaan wajah tanpa menekan, lalu bentangkan panel utuh ${target}. Luruskan jahitan bahu supaya panel tidak bergeser.${frame}`,
      maintenance: 'Cuci dengan cara lembut sesuai label; keringkan mendatar agar bukaan tidak melar.',
      fit: `${check} Cek sisi kain tetap rata saat bahu bergerak.`, minutes: 2},
  ];
  return active || cap === 4 ? [ideas[2], ideas[0], ideas[1]] : ideas;
}

function hairIdeas(p: Intake, glasses: boolean, cap: number): Head[] {
  const curly = p.texture === 'Keriting' || p.texture === 'Keriting rapat';
  const dense = p.density === 'Tebal', fine = p.density === 'Tipis';
  const short = p.length === 'Pendek', long = p.length === 'Panjang', shoulder = p.length === 'Sebahu';
  const finish = curly
    ? p.texture === 'Keriting rapat' ? 'Bentuk gumpal dengan jari per bagian selagi lembap.' : 'Remas gumpal ke atas dengan telapak lembap.'
    : p.texture === 'Bergelombang' ? 'Remas gelombang lembap; biarkan jatuh tanpa menariknya lurus.'
      : p.texture === 'Lurus' ? 'Gunakan sisir untuk menggeser belahan, lalu ratakan sisi dengan telapak.'
        : 'Bentuk dengan jari mengikuti arah jatuh alami.';
  const care = curly ? 'Segarkan dengan air dan bentuk ulang per gumpal; urai saat lembap.' :
    p.texture === 'Bergelombang' ? 'Tekan air dengan kain halus; jangan gosok agar gelombang tetap terbentuk.' :
    'Bersihkan sisir; kurangi produk jika bagian atas cepat lepek.';
  const bulk = fine ? 'Pertahankan kepadatan ujung; hindari penipisan menyeluruh.' : dense ? 'Kurangi bobot hanya pada bagian yang menumpuk, tidak merata di seluruh sisi.' : 'Mulai dengan perubahan kecil sambil mengecek jatuh alami.';
  const cut = curly ? 'Cek hasil saat kering karena ikal menyusut. ' : '';
  const frame = glasses ? ' Coba dengan kacamata terpasang; bebaskan jalur gagang di pelipis.' : '';
  const profile = short ? 'di atas telinga' : long ? 'dengan panjang utama tetap terjaga' : shoulder ? 'tanpa mengangkat garis dari bahu' : 'setelah panjang aktual diperiksa';
  const tuck = short ? 'Ratakan satu sisi ke arah belakang dengan telapak.' : 'Jepit satu sisi di belakang telinga tanpa menarik kencang.';
  const second = short ? 'Arah tengkuk rapi' : long ? 'Ikat rendah longgar' : shoulder ? 'Setengah jepit renggang' : 'Sisi terselip';
  const gather = short ? 'Bentuk sisi ke belakang dan tekan bagian tengkuk dengan jari.' : long ? 'Satukan di tengkuk dengan ikat kain longgar, lalu longgarkan tepinya.' : shoulder ? 'Jepit hanya sepertiga bagian atas; biarkan sisi bawah jatuh.' : 'Selipkan satu sisi jika cukup panjang; jika tidak, tekan ke belakang dengan jari.';
  const reversible = /tanpa (?:perubahan permanen|potong)|tidak (?:ingin|mau) (?:potong|perubahan permanen)/i.test(p.limits ?? '');
  const salon = (request: string) => reversible ? 'Ke salon/barber: minta demonstrasi cara menata tanpa memotong atau mengubah struktur.' : `Ke salon/barber: ${request} ${cut}${bulk}`;
  const heat = cap >= 30 && p.texture === 'Lurus' && !/\b(?:tanpa|hindari)\s+(?:alat panas|heat|hair dryer|pengering|catok)\b/i.test(p.limits ?? '');
  const lift = heat ? 'Pakai pelindung panas, keringkan akar dengan suhu rendah sambil mengangkatnya dengan jari, lalu dinginkan.'
    : cap >= 15 ? 'Pasang dua klip akar pada sisi berlawanan, tanpa alat panas. Setelah bentuknya bertahan beberapa menit, lepas klip dan rapikan ujung dengan jari.'
      : curly ? 'Angkat akar perlahan dengan ujung jari tanpa memisahkan gumpal.' : 'Ubah arah akar di bagian atas dengan jari; sisakan bagian depan seperti biasa, tanpa alat panas.';
  const hand = curly ? 'Ubah arah dua gumpal depan dengan jari lembap.' : 'Uji pakai klip sementara di dekat belahan, tanpa memotong.';
  const styles = [
    {name: curly ? 'Ikal menyamping alami' : p.texture === 'Bergelombang' ? 'Sapuan gelombang samping' : 'Belah geser lembut', why: 'Perubahan arah belahan memberi fokus baru tanpa mengubah panjang.',
      how: 'Geser belahan sedikit dari posisi biasa, bukan memaksakan garis baru yang tajam.', alternative: hand,
      brief: salon(`minta bagian samping membingkai wajah ${profile}.`),
      instructions: `Geser garis belah sekitar selebar satu jari. ${finish}${frame}`, fit: `Coba belahan sedikit ke kiri dan kanan; pilih yang tidak memantul ke wajah.${frame}`,
      maintenance: `${care} Jangan paksa belahan yang sama setiap hari.`, minutes: 2},
    {name: second, why: 'Garis samping lebih terbuka tanpa harus membuat potongan pendek.',
      how: gather, alternative: curly ? 'Sematkan satu gumpal dengan klip longgar, lalu lepas setelah mencoba.' : tuck,
      brief: salon(`pertahankan bagian samping yang cukup panjang untuk diarahkan ke belakang ${profile}.`),
      instructions: `${gather} ${curly ? 'Biarkan gumpal terdekat wajah jatuh alami, jauh dari pengikat.' : 'Ratakan bagian yang belum terpegang dengan telapak.'}${frame}`, fit: 'Uji sambil menoleh; kendurkan jepit atau ikat bila terasa tertarik.',
      maintenance: `${care} Lepaskan jepit atau ikat setelah pulang.`, minutes: 3},
    {name: 'Akar ringan, ujung natural', why: fine ? 'Angkat akar sedikit tanpa mengorbankan kepadatan ujung.' : dense ? 'Pertahankan ujung yang ringan tanpa memaksa semua bagian mengembang.' : 'Sedikit volume di atas memberi pilihan selain belahan rata.',
      how: lift, alternative: curly ? 'Uji volume dengan klip akar yang mudah dilepas; jangan jepit gumpal terlalu rapat.' : 'Jepit akar dua menit lalu lepaskan untuk mencoba volume tanpa alat panas.',
      brief: salon(`minta bagian atas mudah diangkat ${profile}.`),
      instructions: `${lift}${frame}`, fit: 'Sisakan volume hanya di area yang masih nyaman bergerak dan tidak jatuh menutup mata.',
      maintenance: `${care} Coba dulu tanpa menambah produk pada akar.`, minutes: heat ? 15 : cap >= 15 ? 8 : 4},
  ];
  if(curly){
    styles[2].name='Ikal pendek bertekstur';
    if(!short) styles[2].name='Ikal bebas dengan akar terangkat';
    styles[2].how=`${finish} ${lift}`;
    styles[2].why='Gumpalan ikal tetap utuh saat dikeringkan alami, tanpa perlu menyisir ulang sebelum berangkat.';
  }
  for(const item of styles){
    if(p.activity==='Sangat aktif'||p.job==='Pekerja lapangan')item.fit+=' Uji setelah bergerak dan memakai perlengkapan wajib. Jangan ubah posisi pelindung untuk menjaga tatanan.';
    if(p.length&&p.length!=='Tidak terlihat')item.fit+=` Coba pada rambut ${p.length.toLowerCase()}${p.texture&&p.texture!=='Tidak tahu'?' '+p.texture.toLowerCase():''} dalam kondisi kering.`;
  }
  if(curly||fine)return [styles[2],styles[0],styles[1]];
  if((long||shoulder)&&p.activity!=='Lebih banyak duduk')return [styles[1],styles[0],styles[2]];
  return styles;
}

function frameAdvice(p: Intake, shape: Evidence['shape']): Advice {
  const angular = shape === 'round' || shape === 'oval';
  return {
    name: angular ? 'Soft Rectangle' : 'Oval Wire',
    why: p.glasses === 'Setiap hari' ? 'Untuk pemakaian harian, utamakan tekanan yang merata, bukan hanya bentuk bingkai.' : 'Uji dengan pakaian yang sering kamu pakai agar bingkai sesekali tetap mudah dipadukan.',
    how: `Coba tepi tipis ${angular?'cokelat tua':'abu arang'} selebar pelipis. ${covered(p)?'Selipkan gagang di bawah lipatan tanpa menekannya. ':''}Cek dudukan di pangkal hidung dan lebar pelipis. Tersenyum, menunduk, lalu menoleh: bingkai tidak boleh terdorong pipi atau melorot.`,
    alternative: angular ? 'Bandingkan dengan oval tipis memakai cermin dan cahaya yang sama.' : 'Bandingkan dengan persegi bersudut bulat dengan ukuran serupa.',
    brief: angular ? 'Bingkai persegi panjang bersudut lembut dari asetat cokelat tua.' : 'Bingkai oval tipis dari logam abu arang.',
  };
}

function outfits(p: Intake, avoid: Set<string>): Guide['looks'] {
  const looks: Look[] = [
    {
      name: 'Harian · Terang dan tinta', top: 'Kemeja lengan panjang poplin krem oat', bottom: 'Celana lurus biru tinta',
      outer: null, shoes: 'Sneaker kanvas bersol lentur', accessories: 'Tas silang kecil',
      colors: 'Krem oat + biru tinta', fabric: pickFabric(avoid, 'Poplin katun ringan yang tidak menerawang', 'Poplin lyocell tenun rapat'),
      why: 'Dua warna mudah diulang dan poplin ringan untuk berpindah tempat.',
      how: 'Pakai kemeja di luar celana. Letakkan warna terang dekat wajah dan warna gelap di bawahan.',
      alternative: 'Ganti poplin dengan kemeja bergaris halus yang sudah ada.',
      fit: 'Raih ke depan; jahitan bahu tidak boleh menarik dan ujung celana tidak boleh menyapu lantai.',
      brief: 'Bawa atasan lama yang nyaman sebagai pembanding lebar bahu.',
      weather: 'Untuk udara lembap, satu lapis kain ringan lebih nyaman daripada dua lapis tebal.',
    },
    {
      name: 'Kerja/kampus · Satu garis', top: 'Kemeja berkerah biru tinta', bottom: 'Celana lurus krem dengan lipit depan',
      outer: null, shoes: 'Loafer bersol karet', accessories: 'Tas dengan kompartemen dokumen',
      colors: 'Biru tinta + krem oat', fabric: pickFabric(avoid, 'Twill katun ringan atau campuran lyocell', 'Twill lyocell ringan'),
      why: 'Lipit depan memberi ruang saat duduk dan menjaga garis celana rapi.',
      how: 'Ulangi warna biru tinta pada tas atau sepatu. Sisakan ruang di pinggang untuk duduk.',
      alternative: 'Pakai celana bahan tanpa lipit yang tidak berkerut saat berdiri dari kursi.',
      fit: 'Duduk dan raih ke depan; pinggang tidak menekan dan bahu tidak tertarik.',
      brief: 'Minta ujung celana berhenti di atas bagian atas sepatu tanpa menumpuk.',
      weather: 'Untuk perjalanan lembap, pilih lapisan atasan tipis yang bisa diangin-anginkan setelah sampai.',
    },
    {
      name: 'Akhir pekan · Aksen lumut', top: 'Atasan lengan panjang rileks warna hijau lumut', bottom: 'Celana santai krem berpinggang tali',
      outer: null, shoes: 'Sepatu slip-on bersol karet', accessories: 'Tas kain lipat',
      colors: 'Hijau lumut + krem oat', fabric: pickFabric(avoid, 'Linen-katun tenun rapat', 'Lyocell tenun rapat bertekstur'),
      why: 'Tenun bertekstur dan pinggang yang bisa disetel nyaman untuk jalan santai.',
      how: 'Jadikan hijau lumut aksen tunggal. Pilih tas krem agar tidak perlu menambah warna.',
      alternative: 'Tukar atasan dengan kemeja hijau yang sudah ada; biarkan jatuh natural tanpa dibentuk kaku.',
      fit: 'Setel tali saat duduk, lalu berjalan; tumit tidak boleh terangkat dari sepatu.',
      brief: 'Uji kelegaan pinggang dan lihat tekstur kain di bawah cahaya sebelum membeli.',
      weather: 'Untuk akhir pekan gerah, pilih tenun tipis dan hindari lapisan tebal kecuali hujan.',
    },
  ];
  const [daily, work, weekend] = looks;
  if (p.dress === 'Formal') Object.assign(work, {
    top: 'Kemeja berkerah tegak dengan kancing senada', bottom: 'Celana bahan biru tinta berlipit rapi',
    colors: 'Krem oat dekat wajah + biru tinta pada bawahan dan sepatu',
    shoes: 'Derby atau loafer polos dengan sol karet', fabric: pickFabric(avoid, 'Poplin rapat dan wol tropis ringan', 'Poplin rapat dan rayon suiting ringan'),
    why: 'Garis kerah dan lipit terarah menjaga tampilan formal tanpa kain berat.',
    how: 'Samakan warna celana dan sepatu; pakai tas minim detail. Setrika kerah dan garis lipit, bukan seluruh atasan sampai kaku.',
    alternative: 'Pilih kemeja polos dan celana bahan yang sudah ada; pakai sepatu yang bersih sebelum membeli baru.',
  });
  if (p.dress === 'Kasual' || p.dress === 'Bebas') Object.assign(work, {
    top: 'Kemeja kasual berkerah lunak warna biru tinta', bottom: 'Celana lurus gaya chino warna pasir',
    shoes: 'Sneaker polos tertutup', fabric: pickFabric(avoid, 'Oxford katun ringan dan twill tipis', 'Lyocell ringan dan twill tipis'),
    why: 'Kerah lunak tetap rapi tanpa terasa kaku sepanjang hari.',
    how: 'Biarkan kemeja jatuh di luar chino. Ulangi warna pasir pada barang kecil, bukan pada seluruh pakaian.',
    alternative: 'Tukar chino dengan celana ringan polos yang sudah ada.',
  });
  if (p.dress === 'Semi-formal') {
    work.top = covered(p)?'Kemeja biru tinta dengan kerah datar di bawah panel hijab':'Kemeja biru tinta berkerah terbuka satu kancing dengan bahu rapi';
    work.how = 'Padukan kerah rileks dengan celana berlipit dan sepatu polos; cukup ulangi satu warna di tas.';
  }
  const field = p.job === 'Pekerja lapangan';
  if (field) Object.assign(work, {
    shoes: 'Sepatu keselamatan atau APD kaki sesuai ketentuan lokasi; jangan diganti sneaker biasa.',
    accessories: 'Tas tertutup dengan ritsleting bila diizinkan; amankan tali lepas dan pakai APD yang diwajibkan.',
    why: 'Di lapangan, langkah leluasa dan perlengkapan yang tidak mudah tersangkut lebih penting dari detail styling.',
    fit: 'Uji jongkok, meraih, dan mengambil langkah panjang; pastikan pakaian tidak tersangkut, tanpa mengubah APD.',
    alternative: 'Gunakan barang kerja yang sudah disetujui lokasi. Uji styling lain setelah dinas.',
    brief: 'Konfirmasi aturan lokasi dan kebutuhan APD sebelum membeli perlengkapan.',
    how: 'Mulai dari pakaian dan APD yang disetujui lokasi; hanya padukan warna dari pilihan yang diizinkan.',
  });
  else if (p.job === 'Mahasiswa') work.accessories = 'Ransel dua tali dengan ruang buku dan botol terpisah';
  else if (p.job === 'Pekerja kantoran') work.accessories = 'Tas laptop atau dokumen dengan kompartemen charger';
  else if (p.job === 'Wirausaha' || p.job === 'Freelancer') work.accessories = 'Tas dengan kantong terpisah untuk barang kerja dan barang pribadi';
  else if (p.job === 'Mengurus rumah tangga') work.accessories = 'Tas kecil yang bisa dipakai tanpa memenuhi tangan';

  if (p.activity === 'Sangat aktif') {
    daily.shoes = 'Sneaker bertali dengan sol bercengkeram';
    daily.accessories = 'Tas silang dengan ritsleting yang bisa dirapatkan ke badan';
    daily.fit = 'Uji langkah lebar dan meraih; tas tetap dekat badan dan ujung celana bebas dari sol.';
    Object.assign(weekend, {
      bottom: 'Celana lurus ringan dengan sisipan lentur untuk langkah lebar',
      shoes: 'Sneaker bertali dengan traksi untuk pijakan basah', accessories: 'Tas pinggang datar dengan ritsleting',
      fit: 'Jongkok, naik satu anak tangga, dan ambil langkah panjang; hindari kain menumpuk di pergelangan.',
      why: 'Lebih mudah berjalan cepat dengan kedua tangan bebas dan pakaian yang tidak tersangkut.',
      how: 'Rapatkan tas ke badan dan pilih ujung celana yang tidak menyentuh sol saat melangkah.',
    });
  } else if (p.activity === 'Cukup aktif') {
    weekend.shoes = 'Sneaker ringan dengan tumit yang stabil';
    weekend.fit = 'Coba naik satu anak tangga; periksa apakah pinggang dan lutut masih leluasa.';
  }

  const ac = p.environment === 'Indoor ber-AC', outdoor = p.environment === 'Outdoor';
  const mixed = p.environment === 'Kombinasi indoor dan outdoor';
  for (const [i, look] of looks.entries()) {
    if (ac) {
      const layers = ['Kardigan tipis warna biru tinta', p.dress === 'Formal' && !avoid.has('blazer') ? 'Blazer ringan tanpa lapisan tebal' : 'Overshirt tipis yang bisa dilepas', 'Jaket ringan warna krem oat'];
      look.outer = i === 1 && field ? 'Lapisan yang disetujui lokasi bila diperlukan' : layers[i];
      look.weather = 'Pakai lapisan lepas-pasang di ruang ber-AC jika diizinkan; lipat saat perjalanan supaya tidak gerah.';
    } else if (outdoor || mixed) {
      look.fabric = `${look.fabric}; pilih variasi tenun ringan, cepat kering, dan tidak menerawang saat lembap.`;
      if (!avoid.has('aksesori')) look.accessories += '; payung lipat bila diperbolehkan';
      const rain = avoid.has('aksesori') ? 'Pilih rute beratap saat hujan.' : 'Bawa payung lipat untuk hujan mendadak bila diizinkan.';
      look.weather = outdoor ? `Cari teduh saat matahari terik; siapkan kaus kaki kering jika perlu. ${rain}` : `Lepas lapisan tambahan saat pindah ke luar. ${rain}`;
      if (mixed) look.outer = i === 1 && field ? 'Lapisan yang disetujui lokasi bila diperlukan' : 'Lapisan tipis yang mudah dilipat; pakai hanya jika diperlukan';
    } else if (p.environment === 'Indoor tanpa AC') {
      look.weather = 'Untuk ruang tanpa AC, utamakan ventilasi dan satu lapisan yang tidak melekat saat berkeringat.';
    }
  }
  if (p.dress === 'Seragam') Object.assign(work, {
    top: 'Atasan seragam resmi', bottom: 'Bawahan sesuai ketentuan seragam',
    outer: ac || mixed ? 'Lapisan resmi yang diizinkan; lepas jika tidak diperlukan' : null,
    shoes: field ? work.shoes : 'Sepatu yang diwajibkan aturan seragam',
    accessories: field ? work.accessories : 'Tas seperlunya sesuai aturan',
    colors: 'Palet resmi; jangan menambah warna bila tidak diizinkan',
    fabric: 'Bahan seragam resmi; pilih varian ringan hanya jika tersedia dan diizinkan',
    why: 'Detail kecil yang diizinkan menjaga kenyamanan tanpa mengubah tampilan resmi.',
    how: 'Siapkan seragam lengkap. Rapikan kerah, jahitan dan ujung bawahan; pastikan item tambahan tidak melanggar aturan.',
    alternative: 'Jika tidak boleh menambah lapisan, pakai set resmi apa adanya dan cek kelonggaran ukuran yang tersedia.',
    brief: 'Cek aturan dan minta izin sebelum memilih varian potongan, lapisan atau penyesuaian.',
  });
  if (covered(p)) {
    const hips = p.coverage === 'Menutup pinggul';
    for (const [i, look] of looks.entries()) {
      const uniform = i === 1 && p.dress === 'Seragam';
      if (hips) look.top += uniform ? '; cari varian resmi yang menutup pinggul bila tersedia' : '; pilih kelim yang tetap menutup pinggul saat bergerak';
      if (uniform) look.how += ' Konfirmasi pilihan penutupan dengan pengelola seragam.';
      else if (hips) look.how += ' Pertahankan kelim atasan di luar bawahan; jangan diselipkan.';
      if (hips && !uniform) look.alternative += ' Pilih panjang yang tetap menutup pinggul.';
      look.fit += hips ? ' Cek sambil meraih: atasan atau panel harus tetap menutup pinggul.'
        : p.coverage === 'Menutup dada' ? ' Cek panel depan tetap menutup dada saat menoleh dan meraih.' : ' Cek penutupan tetap sesuai pilihan kamu saat meraih.';
    }
  }
  if (avoid.has('aksesori')) {
    for (const look of looks) look.accessories = look === work && field ? 'Hanya APD dan perlengkapan wajib sesuai ketentuan lokasi' : 'Tidak perlu tambahan; gunakan saku yang tersedia';
    if (p.activity === 'Sangat aktif') {
      daily.fit = daily.fit.replace('tas tetap dekat badan dan ', '');
      weekend.how = 'Gunakan saku yang bisa ditutup dan pilih ujung celana yang tidak menyentuh sol saat melangkah.';
      weekend.why = 'Lebih mudah berjalan cepat dengan pakaian yang tidak tersangkut.';
    } else weekend.how = 'Jadikan hijau lumut aksen tunggal; cukup ulangi warna krem di bawahan.';
    if (!field && p.dress !== 'Seragam') work.how = 'Ulangi satu warna di atasan dan bawahan. Cek kelonggaran pinggang saat duduk.';
  }
  for(const look of looks){
    if(p.height)look.fit+=' Bandingkan jatuh kelim di depan cermin dengan sepatu yang akan dipakai.';
    if(p.weight)look.fit+=' Uji ruang pinggang saat duduk, bukan ukuran dari angka timbangan.';
  }
  return looks;
}

function grooming(p: Intake, glasses: boolean): Advice {
  const steps = ['Rapikan kerah dan cek noda di bagian depan.'];
  if (p.beard === 'Kumis' || p.beard === 'Keduanya') steps.push('Rapikan ujung kumis yang melewati garis bibir; mulai dengan setelan pemangkas yang lebih panjang.');
  if (p.beard === 'Janggut' || p.beard === 'Keduanya') steps.push('Rapikan ujung janggut yang keluar dari garis utama; pertahankan panjang yang biasa kamu pakai.');
  if (p.makeup === 'Setiap hari') steps.push('Untuk riasan harian, coba satu lapis tipis warna mawar lembut di bibir dari produk yang sudah cocok; cek hasilnya dekat jendela.');
  if (p.makeup === 'Sesekali') steps.push('Untuk hari saat ingin riasan, coba satu aksen bibir dari barang yang sudah ada dan cek di cahaya luar.');
  if (glasses) steps.push('Bersihkan lensa dengan kain mikrofiber bersih.');
  return {
    name: 'Cek rapi sebelum keluar', why: 'Pertahankan langkah yang terasa nyaman dan mudah diulang.',
    how: steps.join(' '), alternative: 'Siapkan pakaian dan perlengkapan dari malam sebelumnya; lewati langkah tambahan saat terburu-buru.',
    brief: 'Uji dulu dengan barang yang tersedia; isi ulang hanya yang rutin kamu pakai.',
  };
}

export const localPrimary=(p:Intake)=>p.dress==='Seragam'||p.dress==='Formal'||p.job==='Pekerja kantoran'||p.job==='Pekerja lapangan'||p.job==='Mahasiswa'?1:0;

export function localGuide(p: Intake, e: Evidence): Guide {
  const shape = e.lighting === 'clipped' ? null : e.shape;
  const glasses = eyewear(p);
  const cap = prepCap(p);
  const avoid = restrictions(p);
  const headType = covered(p) ? 'hijab' : (bare(p)||p.length||p.texture) && p.length !== 'Tidak terlihat' ? 'hair' : 'none';
  const heads = headType === 'hijab' ? hijabIdeas(p, glasses, cap, avoid) : headType === 'hair' ? hairIdeas(p, glasses, cap) : [];
  const looks = outfits(p, avoid);
  const frame = glasses ? frameAdvice(p, shape) : null;
  const frames = frame ? [
    {name:'Round Wire', brief:'Bingkai lingkaran tipis dari logam cokelat tua.', why:covered(p)?'Gagang tipis memberi ruang di sisi lipatan.':'Tepi bulat tipis memberi kontras ringan tanpa garis atas yang dominan.',how:'Coba logam bulat dengan bantalan hidung. Senyum dan pastikan tepi bawahnya tidak menyentuh pipi.',alternative:'Bandingkan ukuran sedikit lebih kecil dalam bentuk bulat yang sama.'},
    {name:'Soft Square', brief:'Bingkai persegi dengan sudut membulat dari asetat biru tinta.', why:p.glasses==='Setiap hari'?'Garis atas lebih tegas untuk pemakaian harian; uji agar beratnya tetap nyaman.':'Asetat biru tinta memberi aksen yang mudah dipadukan dengan busana netral.',how:'Pakai asetat persegi selama beberapa menit. Cek bobot di hidung dan ruang di pelipis saat menoleh.',alternative:'Coba asetat tipis dengan sudut membulat untuk mengurangi bobot.'},
  ] : undefined;
  const contour = shape && {
    round:'Untuk kontur melengkung, coba garis samping yang lebih tegak sebagai pembanding.',
    oval:'Coba sisi asimetris tipis agar ada titik fokus dekat pelipis.',
    oblong:'Uji sedikit lebar di samping wajah, bukan tambahan tinggi di puncak.',
    square:'Coba tepi melengkung lembut untuk mengimbangi garis rahang yang tegas.',
    heart:'Coba garis lebih lapang di sekitar rahang daripada di dahi.',
    diamond:'Hindari tumpukan tepat di pipi; coba arahkan fokus ke pelipis.',
  }[shape];
  if(contour)for(const head of heads)head.fit+=` ${contour}`;
  const primary=looks[localPrimary(p)];
  const focus=heads[0];
  const tint=p.environment==='Outdoor'?[palette[2],palette[1],palette[0]]:p.dress==='Formal'?[palette[1],palette[0],palette[2]]:palette;
  const face = shape
    ? `Perkiraan bentuk wajah: ${shapeNames[shape]}. Sudut kamera bisa mengubah kesannya; bandingkan dari depan sebelum memilih.`
    : 'Belum cukup bukti untuk memperkirakan bentuk wajah; uji proporsi di cermin dari depan.';
  const quick = cap === 4;
  const practice = headType === 'hijab'
    ? quick ? 'Coba model instan yang sudah ada sambil menoleh dan meraih.' : 'Latih dua lipatan di depan cermin dan cek mana yang tidak bergeser.'
    : headType === 'hair' ? quick ? 'Uji satu belahan dengan jari tanpa potong atau alat panas.' : 'Uji dua cara tata, lalu catat waktu dan hasil setelah dipakai beberapa jam.'
      : quick ? 'Cek bahu dan pinggang satu padanan sambil duduk.' : 'Uji dua padanan dengan berjalan, duduk, dan mengangkat tangan.';
  return {
    summary: `${focus?`Coba ${focus.name.toLowerCase()} dalam ${focus.minutes} menit. ${focus.why}`:'Mulai dari dua warna dan satu lapisan agar mudah bersiap.'} ${primary.why} ${contour??''}`.trim(),
    changes: [focus?.how??'Siapkan pakaian dari malam sebelumnya agar tidak terburu-buru.',
      `${primary.top} · ${primary.bottom.toLowerCase()}. ${primary.how}`,
      p.job==='Pekerja lapangan'?primary.shoes:glasses?'Kenakan bingkai saat menata sisi wajah. Pastikan gagang tidak menekan pelipis.':primary.weather],
    observed: e.lighting === 'uneven' ? ['Pencahayaan foto tidak merata.'] : e.lighting === 'clipped' ? ['Detail foto hilang pada area dengan pencahayaan ekstrem.'] : [],
    estimates: contour ? [contour] : [],
    unknown: ['Nuansa dasar kulit tidak dipastikan dari foto; palet ini hanya titik awal untuk dicoba.', ...(p.limits ? ['Cocokkan setiap pilihan dengan batasan kamu sebelum mencoba; panduan lokal tidak menafsirkan semua catatan bebas.'] : [])],
    face, colors: tint.map(color => ({...color})),
    colorTip: 'Dekat jendela tanpa matahari langsung, bandingkan krem oat dan biru tinta di bawah dagu. Pakai cahaya yang sama dan pilih warna yang kamu suka; pindahkan warna yang terasa terlalu kontras ke bawahan.',
    headType, heads, eyewear: frame, ...(frames ? {eyewearAlternatives: frames} : {}), looks, grooming: grooming(p, glasses),
    plan: {
      today: `Rp0: ambil satu padanan dari lemari. ${practice}`,
      week: p.job === 'Pekerja lapangan' ? 'Cek persyaratan lokasi. Pakai perlengkapan yang disetujui; catat yang perlu disetel sebelum belanja.' : 'Pakai padanan dua kali. Manfaatkan yang sudah ada; bandingkan ongkos jahit ringan dengan harga pengganti sebelum belanja.',
      month: `Bandingkan dua hari memakai ${primary.name.split(' · ').at(-1)?.toLowerCase()}. Catat bagian yang sering kamu rapikan. ${/anggaran terbatas|tanpa biaya/i.test(p.limits??'')?'Tukar satu bagian dengan isi lemari, tanpa belanja.':'Opsional: minta perkiraan biaya penyesuaian kecil hanya jika masalahnya berulang.'}`,
    },
  };
}
