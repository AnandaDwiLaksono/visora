# Visora — pengembangan lokal

## Studio V3 · AI Personal Stylist

```sh
npm ci --ignore-scripts --no-audit --no-fund
cp .env.example .env   # isi AI_API_KEY lewat editor lokal; jangan commit
npm run dev:ai         # http://127.0.0.1:5173/upload
```

- `dev:ai`: AI live lewat gateway lokal `http://localhost:20128/v1` (Vision `cx/gpt-6.2-sol`, Image `cx/gpt-image-2`). Dev server loopback saja; preview dan build produksi tidak memuat adapter AI.
- `npm run dev`: tanpa AI, panduan lokal cadangan berlabel.
- Alur: foto, kuis 3 tahap, izin satu analisis, lalu Full Glow Up. Setiap gambar meminta izin terpisah, maksimum 5 per sesi. Kemiripan hasil tidak diperiksa otomatis di aplikasi; pengguna bisa menyembunyikan gambar yang tidak sesuai.
- Uji: `npm test`, `npm run typecheck`, `npm run build`, lalu `node tests/v3-ai-browser.mjs` (tiga profil sintetis, gateway tiruan, perlu Chrome dan `npm run assets`).
- Replay offline run arsip di UI mode live (tanpa inference, perlu folder bukti lokal dan `pdftotext`): `node tests/v3-refine-browser.mjs artifacts/studio-v3/live-<id>`. Fixture rekomendasi: `tests/fixtures/studio-v3-*.json`.
- Uji live, memakai kuota: `node --env-file=.env tests/v3-ai-browser.mjs --live` (9 request: 3 Vision, 3 Image, 3 semantic match). `--only=man|woman|hijab` untuk satu profil.

Bagian di bawah adalah riwayat tahap sebelumnya.

## Local MVP · Functional First

Aplikasi utama berjalan lokal: `npm run dev -- --port 5177` → `http://127.0.0.1:5177/`. Upload, TF.js, rekomendasi lokal, report, reset, re-analysis dan PDF tidak memerlukan 9Router. Untuk fixture review, set `VISORA_MAIN_AI_STUB=true` di proses dev saja; Vision dan lima Image meminta izin masing-masing. Semua hasil AI mode ini fiktif, tidak memakai foto pengguna.

Run sintetis `a5e5c2d5-e0b9-44fb-9633-147a65528865` diterima **PASS WITH LIMITATIONS**; slot live telah terpakai. Header/sidebar/PDF membedakan mode dan status transfer. Replay memakai hasil tersimpan, bukan inference: `node tests/local-finalization.mjs` (Chrome + `pdftotext`); tambah `--native-kiosk` untuk verifikasi jalur Save as PDF Chrome tanpa dialog interaktif. [Bukti finalisasi](knowledge/08%20-%20Testing/Local%20MVP%20Finalization%20Verification.md) · [Runbook sintetis historis](MAIN-LOCAL-OPERATOR-RUNBOOK.md). Instruksi benchmark/G1 di bawah adalah riwayat, bukan izin menjalankan ulang.

Visora MVP 3.3, Frontend Design Freeze v1.0: buka `/upload`, nyatakan izin pemilik dan pilih JPEG/PNG. Isi atau lewati `/quiz`, jalankan TF.js di `/analysis`, buka `/report`. Lihat contoh di `/sample-report`. Dalam mode lokal, foto, landmark dan jawaban tetap di browser; reset atau cabut izin mengosongkan sesi, bukan menghapus PDF yang sudah disimpan. PDF teks tidak menyertakan foto, visual AI atau rasio wajah.

Integrasi 9Router (backend saja): salin `.env.example` ke `.env` setelah gate lulus. Default `http://localhost:20128/v1`, Vision `cx/gpt-6.2-sol`, Image `cx/gpt-image-2`. Isi `AI_API_KEY` khusus Visora lewat editor lokal dengan akses terbatas; jangan bagikan, commit, atau memakai `VITE_*`. Vite tidak memuat `.env`; `.gitignore` mengecualikannya. `.env` tidak mengaktifkan live mode. Biaya bukan blocker. Vercel, Cloudflare Tunnel, dan deployment publik di luar scope.

Personal AI sudah disiapkan untuk uji offline (gateway tiruan, tanpa flag live). Pipeline memakai PNG potret olahan dan preferensi gaya, tanpa foto tubuh, ukuran badan, usia atau landmark. Jangan pakai foto pribadi di harness offline. [Satu Local Personal UAT](knowledge/08%20-%20Testing/Local%20Personal%20UAT.md) menunggu konfirmasi izin pemrosesan rute Vision/Image dan persetujuan Owner terpisah. Pengecualian risiko kredensial sesi sintetis tidak berlaku untuk personal.

## Jalankan di root proyek

Prasyarat Node.js ≥24 dan npm. Diuji dengan Node 26.7.0 / npm 11.19.0 di Windows. Gunakan `npm.cmd` jika shell Windows memetakan `npm` ke skrip yang tidak bisa dijalankan.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run dev
```

Buka http://127.0.0.1:5173/. Server dev harus direstart setelah edit worker atau regenerasi assets dengan `npm run assets`. `experiments/` dan brand kit tetap sumber baseline read-only. `npm run backend` opsional, terminal terpisah; http://127.0.0.1:3001/api/status. Backend tidak diperlukan untuk pemeriksaan lokal.

## Riwayat review A/B — fixture sintetis saja

Untuk UAT semua slot, gunakan runbook di atas. Perintah A/B di bawah merujuk pengujian historis.

- Dari root, jalankan `VISORA_MAIN_AI_STUB=true npm run dev` (Git Bash) atau `$env:VISORA_MAIN_AI_STUB = 'true'; npm.cmd run dev` (PowerShell). Jangan set flag lab lain. Jangan mulai backend AI/9Router atau pakai foto pribadi.
- Buka http://127.0.0.1:5173/upload di Windows Chrome. Beri izin pemeriksaan lokal, pilih `artifacts/visora-main-ab/22d981a6-872d-40e9-8200-530412b26ad0/review-input.png`, isi atau lewati kuis, jalankan analisis, lalu buka report.
- Pada Outfit, periksa fallback lokal. Pilih `Simulasikan Vision`, baca dan beri izin Vision. Setelah rekomendasi tampil, periksa visual belum jalan; pilih `Simulasikan visual Outfit`, beri izin Image tersendiri. Coba `Simpan PDF`, `Bersihkan simulasi`, `Analisis ulang` dan `Reset sesi`.
- Stop dev untuk rollback. Gunakan `npm run dev` tanpa flag; hapus `VISORA_MAIN_AI_STUB` dari PowerShell dengan `Remove-Item Env:VISORA_MAIN_AI_STUB`. Produksi/preview tetap default off meski flag disetel.
- Otomasi: `node --test tests/main-ai.test.ts` dan `node tests/main-ai-browser.mjs` (Node 26 teruji, Chrome + `pdftotext`, aset dari `npm run assets`, ACL `artifacts/visora-main-ab` terbatas). Paket baru per run, tidak menimpa arsip. [Status L-UAT, pins, PDF dan screenshot](knowledge/08%20-%20Testing/Main%20Application%20AI%20A-B%20Verification.md). Review operator sebelum expiry; cleanup lokal manual setelah TTL, tanpa menyentuh arsip G0/G1/EP.

## Verifikasi build

```sh
npm test
npm run build
npm run preview
```

UAT build: http://127.0.0.1:4173/. Di terminal terpisah dengan Chrome desktop dan `pdftotext` di PATH, jalankan `npm run test:browser`. Set `VISORA_TEST_ORIGIN` jika port preview bukan 4173. Bukti terbaru: `artifacts/visora-mvp31/`; baseline di `artifacts/visora-mvp3/` dan `artifacts/visora-hybrid/`. Kamera in-app dan HEIC belum didukung; holdout foto berizin, Android Chrome, dan iOS Safari fisik masih menjadi release gates.

`node scripts/discover-image.ts` memeriksa katalog umum, katalog gambar khusus, metadata tiap model termasuk capabilities, dan respons rute 9Router lokal tanpa kredensial atau gambar (POST kosong tanpa model). `npm test` menguji adapter generate/edit terhadap stub sintetis. Try-on, Future Look +10/+20 dan transfer pengguna tetap nonaktif; katalog bukan bukti inference atau kualitas.

## G0 — lab integrasi lokal sintetis

**PASS 8/8; resmi ditutup setelah review lokal Project Owner (2026-12-26 WIB).** Default off, hanya Vite dev loopback, tidak tersedia di preview/build produksi. Tidak perlu pengujian ulang. [Bukti G0](knowledge/08%20-%20Testing/G0%20Local%20Integration%20Verification.md) · [Keputusan penutupan](knowledge/10%20-%20Decisions/ADR-028%20-%20G0%20Closure%20and%20G1%20Planning%20Boundary.md).

Git Bash: `VISORA_G0_LAB=true npm run dev`; PowerShell: `$env:VISORA_G0_LAB = 'true'; npm run dev`. Buka `http://127.0.0.1:5173/uat/g0`. Jangan aktifkan flag lab lain. Tidak perlu backend terpisah, kredensial, atau 9Router. G0 memutar ulang pasangan `occasion` 04B yang sudah disetujui, tanpa inference, unggah, atau perubahan evidence. `Reset sesi` menghapus hasil sementara; hentikan dev lalu hapus `VISORA_G0_LAB` untuk menonaktifkan lab (`Remove-Item Env:VISORA_G0_LAB` di PowerShell).

Verifikasi historis: `npm run test`, `npm run typecheck`, `VISORA_G0_LAB=true npm run build`, lalu `node tests/g0-browser.mjs` (Chrome dan `pdftotext` di PATH). Screenshot, PDF dan hasil pengujian dipertahankan di `artifacts/visora-g0/browser/`; artefak benchmark di `artifacts/visora-mvp33/`.

### G1 — Live Synthetic AI Integration (dev, default off)

Satu run live `0db86c20-6d14-4335-87b4-8ea562117963` berhasil untuk fixture fiktif `occasion` 04B, Outfit Face-only, melalui 9Router `0.6.5` (1 Vision + 1 Image). **Offline: PASS (8/8). Verdict live Project Owner: PASS WITH LIMITATIONS. Administratif: CLOSED WITH EVIDENCE EXCEPTION.** Owner menyetujui exception satu kali, khusus run ini. Screenshot report dan PDF teks dipulihkan; structured Vision asli **NOT RECOVERABLE** dalam cakupan audit. AC-G1-03 tetap **NOT VERIFIED**: exception bukan bukti lineage atau perubahan acceptance criteria. [ADR-029](knowledge/10%20-%20Decisions/ADR-029%20-%20G1%20Administrative%20Closure%20with%20Evidence%20Exception.md) · [Verifikasi live](knowledge/08%20-%20Testing/G1%20Live%20Verification.md) · [Audit pemulihan](knowledge/08%20-%20Testing/G1%20Evidence%20Recovery%20and%20Exception%20Proposal.md) · [Review Owner](knowledge/08%20-%20Testing/G1%20Live%20Project%20Owner%20Review.md).

Slot live sudah terpakai. Jangan jalankan kembali instruksi live di [runbook](G1-OPERATOR-RUNBOOK.md) atau hapus reservasi. Default off, Vite dev loopback saja; build dan preview tidak memuat G1. EP-01–06 lulus secara offline, tidak mengubah AC-G1-03. [Proposal gate privasi](knowledge/07%20-%20Implementation/Pre-Pilot%20Personal%20AI%20Privacy%20and%20Consent%20Gate%20Proposal.md) tetap draft. Personal AI, inference tambahan, transfer personal, flag produksi dan deployment tetap **NO-GO**.

## Remediasi provenance G2 — hanya offline

EP-01–06 `PASS_OFFLINE_STUB`. Paket asli diterima Owner sebelum TTL; dua PNG asli dan keseluruhan 15 pin cocok secara lokal. [Hasil, paket dan pin reviewer](knowledge/08%20-%20Testing/Evidence%20Provenance%20Remediation%20Verification.md). Tidak menghubungi 9Router, tidak menyalakan server/lab. Prasyarat: Node v26.7.0 teruji dengan network permission, ACL folder evidence baru yang diverifikasi (akun pemilik, SYSTEM, Administrators saja), Chrome dan `pdftotext` di PATH. Git Bash, dari root proyek (sesuaikan `scratch` dan `chrome` ke path lokal yang sudah diverifikasi):

```sh
node --permission --allow-fs-read=. --allow-fs-write=artifacts/visora-g2-provenance --test-isolation=none --test tests/ep-provenance.test.ts
scratch="$(cygpath -am "$LOCALAPPDATA/hermes/profiles/visora/cache/scratch")"
chrome='C:/Program Files/Google/Chrome/Application'
TEMP="$scratch" TMP="$scratch" node --permission --allow-child-process --allow-fs-read=. --allow-fs-read="$chrome" --allow-fs-read="$scratch" --allow-fs-write="$scratch" --allow-fs-write=artifacts/visora-g2-provenance tests/ep-capture.mjs
```

Default capture menghapus paket uji baru; `--retain` opsional menyimpan satu paket sintetis. Verifikasi: `node --permission --allow-fs-read=. scripts/ep-provenance.ts --verify RUN_ID MANIFEST_SHA256` memakai pin reviewer yang direkam terpisah. Operator bersihkan setelah TTL 7 hari dengan `node --permission --allow-fs-read=. --allow-fs-write=artifacts/visora-g2-provenance scripts/ep-provenance.ts --purge-expired`; simpan hanya receipt `DELETED` sebagai evidence. Tidak ada scheduler. G0/G1 tidak disentuh.

## Kebijakan AI live (D-024)

Gunakan 9Router yang diizinkan di `http://localhost:20128/v1`, dengan Vision `cx/gpt-6.2-sol` dan Image `cx/gpt-image-2`. 9Router mengelola akun, routing, kuota dan failover. Tidak ada hard cap Rp0 atau attestasi audit operasional sebagai gate benchmark/pengembangan AI; ini bukan jaminan bebas biaya. Visora tidak mengganti model atau mengulang otomatis saat provider menolak. Jangan mengubah konfigurasi global atau melewati pembatasan provider. Gunakan kredensial backend yang diizinkan, bukan key profil Hermes atau `VITE_`. Tidak ada transfer foto pribadi atau turunannya; jalur personal memerlukan penilaian privasi/pemrosesan/retensi dan persetujuan transfer eksplisit terpisah.

### MVP 3.1 / 3.2 B — probe relevansi Vision (tanpa pengulangan discovery atau probe warna)

`node backend/vision-style-probe.ts` menyiapkan tiga PNG avatar geometris, konteks TF.js simulasi, preferensi dan expected checks di `artifacts/visora-mvp31/vision-*/`; tidak melakukan inference (`PREPARED_NO_INFERENCE`). Untuk live, gunakan PowerShell yang sudah memiliki `AI_API_KEY`; CLI ini tidak membaca `.env`.

```powershell
Set-Location 'D:/Portofolio/Visora'
if ([string]::IsNullOrWhiteSpace($env:AI_API_KEY)) { throw 'AI_API_KEY belum tersedia di sesi ini.' }
$env:AI_BASE_URL = 'http://localhost:20128/v1'
$env:AI_MODEL = 'cx/gpt-6.2-sol'
$env:AI_APPROVED_MODELS = 'cx/gpt-6.2-sol'
$env:AI_TIMEOUT_MS = '60000'
node backend/vision-style-probe.ts --live
if ($LASTEXITCODE -ne 0) { throw 'Vision probe gagal atau terblokir.' }
```

Tidak memerlukan server Visora atau mengulangi `npm run probe`. Maksimum tiga request dari Visora ke gateway tanpa retry/fallback aplikasi. Berhenti saat transport/auth/kuota/skema gagal. Timeout tidak menjamin pekerjaan upstream dibatalkan. `PASS_AUTOMATIC_ONLY` belum merupakan kelulusan kualitas: nilai setiap output dengan rubrik di `knowledge/08 - Testing/MVP 3.1 AI Intelligence Verification.md`; kirim hanya lokasi file hasil sintetis, bukan key. Untuk pengguna nyata tetap diperlukan penilaian pemrosesan/retensi, consent terpisah dan integrasi tervalidasi.

### MVP 3.2 — probe image generation dan edit, sintetis saja

Pada 9Router v0.6.3, model `cx/gpt-image-2` memakai JSON di `/v1/images/generations`; edit menambahkan satu `image` data URL PNG. Gunakan key 9Router yang diizinkan untuk Image. Jangan tempel key ke chat atau command history; gunakan sesi PowerShell yang sudah memuat `AI_API_KEY`.

```powershell
Set-Location 'D:/Portofolio/Visora'
if ([string]::IsNullOrWhiteSpace($env:AI_API_KEY)) { throw 'AI_API_KEY belum tersedia di sesi ini.' }
$env:AI_IMAGE_MODEL = 'cx/gpt-image-2'
node backend/image-fixture-probe.ts --live
if ($LASTEXITCODE -ne 0) { throw 'Image probe gagal. Jangan ulangi sebelum jelas penyebabnya.' }
```

Maksimum dua request dari Visora. Timeout klien bukan pembatalan upstream. Bandingkan grid keluaran: `generate.png` harus punya empat kuadran warna; `edit.png` harus menukar kiri atas dengan kanan bawah, mempertahankan dua kuadran lain. Buka PNG secara lokal; jangan kirim foto pribadi. `PENDING_VISUAL_REVIEW` berarti transport berhasil, bukan kualitas edit atau bukti upstream. Bukti sintetis di `artifacts/visora-mvp32/image-*/`.

## MVP 3.3 — Benchmark 01–06 (termasuk 04B)

Benchmark 01 ditutup: **PASS WITH LIMITATIONS** untuk inspirasi gaya rambut MVP. Jangan jalankan `--retry` lagi. Bukti: `artifacts/visora-mvp33/benchmark-01/retry-01/{results.json,review.json,comparison.png}`. Panel p1 hanya untuk review lokal; tidak dikirim ke model.

Benchmark 02 dan 03 **PASS**, tanpa retry. Benchmark 04 **PASS untuk upper-body saja**: overshirt navy terbuka dan kaus cream, bukan bukti full body. Bukti `artifacts/visora-mvp33/benchmark-{02,03,04}/live/`. Jangan ubah evidence atau jalankan ulang 01–04.

04B (D-025): `node scripts/outfit-benchmark.ts` memeriksa fixture dan matriks tanpa inference. Komposit ilustratif hanya untuk regresi/stub. Ikuti [runbook 04B](BENCHMARK-04B-RUNBOOK.md): satu request fixture fotorealistik fiktif, review, lima kasus Vision, keputusan ID oleh Project Owner, lalu satu request Image per mode. Mode A memakai wajah saja; Mode B menambah referensi tubuh fiktif hanya dengan consent fixture eksplisit. Tidak ada foto pribadi, perubahan model atau deployment.

04B **PASS dengan accepted limitations** (Project Owner, 2026-12-23); kedua mode dan regresi AC-04B-01–08 terikat SHA-256 di `artifacts/visora-mvp33/benchmark-04B/review.json`. Jangan jalankan ulang fixture, Vision atau Image A/B. Bukti UI D-025 yang sudah ditutup dipertahankan; tidak ada redesign.

### Benchmark 05 — Future Look +10

Ditutup: **PASS WITH LIMITATIONS** oleh Project Owner. `artifacts/visora-mvp33/benchmark-05/live/review.json` menyimpan verdict dan SHA-256 terpisah; jangan jalankan ulang 05. Blok 05 di bawah adalah riwayat prosedur.

Gunakan runner yang ada, dengan `benchmark-01/input.png` (418×418, karakter dewasa fiktif asli), bukan output 04B. Ilustrasi kreatif fotorealistis sepuluh tahun kemudian, bukan prediksi ilmiah. Perubahan usia halus; ciri wajah, ekspresi, pose, framing, kemeja, latar dan cahaya baseline dipertahankan. Tidak ada perubahan prompt atau model.

Preflight offline (tanpa key dan tanpa inference):

```powershell
Set-Location -LiteralPath 'D:/Portofolio/Visora' -ErrorAction Stop
if (Test-Path -LiteralPath 'artifacts/visora-mvp33/benchmark-05/live') { throw '05 sudah terreservasi. Jangan ulangi.' }
node --input-type=module -e "import { requireOutfitReview } from './backend/outfit-review.ts'; await requireOutfitReview(); console.log('04B_GATE_PASS')"
if ($LASTEXITCODE -ne 0) { throw 'Gate approval 04B gagal.' }
node backend/portrait-benchmark.ts --stage 05
if ($LASTEXITCODE -ne 0) { throw 'Preflight 05 gagal.' }
```

Pastikan `04B_GATE_PASS`, `PREPARED_NO_INFERENCE`, stage `05`, `inferenceAttempts: 0` dan model `cx/gpt-image-2`. Hanya setelah preflight lulus dan operator memastikan belum pernah menjalankan 05, satu eksekusi terpisah berikut di sesi PowerShell lokal dengan `AI_API_KEY` Visora yang sudah dimuat melalui jalur aman. **Jangan dieksekusi selama persiapan offline.**

```powershell
Set-Location -LiteralPath 'D:/Portofolio/Visora' -ErrorAction Stop
if (Test-Path -LiteralPath 'artifacts/visora-mvp33/benchmark-05/live') { throw '05 sudah terreservasi. Jangan ulangi.' }
if ([string]::IsNullOrWhiteSpace($env:AI_API_KEY)) { throw 'AI_API_KEY belum tersedia di sesi ini.' }
if ($env:AI_FALLBACK_MODEL) { throw 'AI_FALLBACK_MODEL harus kosong untuk benchmark 05.' }
node backend/portrait-benchmark.ts --stage 05 --live
if ($LASTEXITCODE -ne 0) { throw '05 gagal atau terblokir. Simpan bukti; jangan ulangi.' }
```

Runner memvalidasi kembali gate 04B, SHA-256 baseline dan versi gateway 0.6.3, mereservasi direktori live secara atomik, kemudian maksimum satu POST Image dari Visora (`n: 1`, timeout 120 detik). Tidak ada retry/fallback aplikasi. Pada error, timeout atau penolakan kebijakan, berhenti, jangan hapus reservasi, jangan ubah prompt/rute untuk mengakali pembatasan. Jangan cetak key atau ubah konfigurasi global. Jumlah attempt upstream bukan scope verifikasi.

`benchmark-05/live/{results.json,output.png}` tetap mentah. `PENDING_VISUAL_REVIEW` pada hasil mentah bukan verdict Project Owner. Benchmark Vision fotorealistik tambahan di bawah bukan 04B dan bukan gate Image.

### Benchmark 06 — Future Look +20

**Ditutup 2026-12-26 WIB — PASS WITH LIMITATIONS. Jangan jalankan ulang.** Satu inference Image melalui 9Router `0.6.5` (23.086 ms). Review Project Owner terpisah di `artifacts/visora-mvp33/benchmark-06/live/review.json`. Run terjadi sebelum live readiness check dan approval inference terpisah; penyimpangan diterima owner setelah kejadian, tanpa klaim readiness atau otorisasi retrospektif. Langkah di bawah adalah runbook historis, bukan instruksi aktif. Lihat `knowledge/08 - Testing/Final Generative AI Benchmark Report.md`.

Baseline tetap `benchmark-01/input.png`; output 05 hanya pembanding lokal. Prompt dan model tidak berubah. Target: garis ekspresi dan uban lebih kentara daripada +10, tetap natural, tanpa penuaan ekstrem. Ini ilustrasi kreatif, bukan prediksi.

Gate khusus 05→06 (D-026): `PASS` atau `PASS_WITH_LIMITATIONS` dengan `approvedBy: Project Owner`, baseline terpin, dan SHA-256 raw `results.json` serta `output.png` yang cocok dengan review 05. Hasil mentah harus menunjukkan stage 05, satu attempt, model/input/output asli dan `PENDING_VISUAL_REVIEW`; header PNG harus valid. FAIL, review belum disetujui/hilang, approval atau evidence tidak valid memblokir. Verdict dan accepted limitations 05 tetap asli. Gate benchmark lain tidak berubah.

ADR-027 / D-027: **hanya 06** menerima `currentVersion` eksak `0.6.3` atau `0.6.5` dari `GET http://localhost:20128/api/version` (timeout 5 detik, tanpa redirect). Versi lain, metadata invalid, timeout, atau HTTP error memblokir sebelum reservasi dan POST. Evidence 06 mencatat `gatewayVersion` saat eksekusi, terpisah dari `transportContract: 9router-codex-v063`. Satu hasil sukses tidak membuktikan kompatibilitas/stabilitas `0.6.5` yang lebih luas atau identitas model upstream.

**1. Preflight offline.** Tanpa key, jaringan, reservasi, atau inference. `PREPARED_NO_INFERENCE` memverifikasi baseline dan gate ADR-026 saja.

```powershell
Set-Location -LiteralPath 'D:/Portofolio/Visora' -ErrorAction Stop
node backend/portrait-benchmark.ts --stage 06
if ($LASTEXITCODE -ne 0) { throw 'Preflight 06 atau gate approval/integritas 05 gagal. Jangan jalankan live.' }
```

**2. Live readiness — tanpa inference.** Dari sesi dengan `AI_API_KEY` Visora yang dimuat secara aman, jalankan setelah preflight lulus. `READY_NO_INFERENCE` memverifikasi konektivitas metadata, versi, keberadaan key (bukan validasi autentikasi upstream), gate, dan ketiadaan reservasi saat dicek. GET tidak membawa key atau gambar. Readiness tidak membuat atau mengunci reservasi.

```powershell
Set-Location -LiteralPath 'D:/Portofolio/Visora' -ErrorAction Stop
if ($env:AI_FALLBACK_MODEL) { throw 'AI_FALLBACK_MODEL harus kosong untuk benchmark 06.' }
node backend/portrait-benchmark.ts --stage 06 --live-readiness
if ($LASTEXITCODE -ne 0) { throw 'Live readiness 06 gagal. Jangan jalankan live.' }
```

**3. Live execution — hanya setelah otorisasi inference terpisah dari Project Owner.** Preflight dan readiness harus baru saja lulus di sesi operator yang sama; jangan jalankan langkah ini selama persiapan atau jika 06 sudah pernah dicoba. Runner memeriksa ulang baseline, gate, key, dan versi, lalu mereservasi secara atomik. Maksimum satu POST Image `cx/gpt-image-2`, tanpa retry/fallback aplikasi. Jika gagal atau timeout, simpan evidence dan reservasi; jangan ulangi.

```powershell
Set-Location -LiteralPath 'D:/Portofolio/Visora' -ErrorAction Stop
if ((Read-Host 'Setelah otorisasi terpisah dari Project Owner, ketik RUN-06 untuk satu inference') -cne 'RUN-06') { throw 'Live execution dibatalkan.' }
if (Test-Path -LiteralPath 'artifacts/visora-mvp33/benchmark-06/live') { throw '06 sudah terreservasi. Jangan ulangi.' }
if ([string]::IsNullOrWhiteSpace($env:AI_API_KEY)) { throw 'AI_API_KEY belum tersedia di sesi ini.' }
if ($env:AI_FALLBACK_MODEL) { throw 'AI_FALLBACK_MODEL harus kosong untuk benchmark 06.' }
node backend/portrait-benchmark.ts --stage 06 --live
if ($LASTEXITCODE -ne 0) { throw '06 gagal atau terblokir. Simpan bukti; jangan ulangi.' }
```

### MVP 3.3 — live Vision, kontrak rekomendasi terbaru

Gunakan sesi PowerShell dengan `AI_API_KEY` Visora yang diizinkan. Probe ini terpisah dari benchmark Image dan lab browser; tiga avatar sintetis terkontrol, tanpa foto pribadi atau pengaktifan feature flag.

```powershell
Set-Location -LiteralPath 'D:/Portofolio/Visora' -ErrorAction Stop
if ([string]::IsNullOrWhiteSpace($env:AI_API_KEY)) { throw 'AI_API_KEY belum tersedia di sesi ini.' }
$env:AI_BASE_URL = 'http://localhost:20128/v1'
$env:AI_MODEL = 'cx/gpt-6.2-sol'
$env:AI_APPROVED_MODELS = 'cx/gpt-6.2-sol'
$env:AI_TIMEOUT_MS = '60000'
node backend/vision-hybrid.ts
if ($LASTEXITCODE -ne 0) { throw 'Preflight Vision gagal.' }
node backend/vision-hybrid.ts --live
if ($LASTEXITCODE -ne 0) { throw 'Vision live gagal atau terblokir. Periksa results.json; jangan ulang otomatis.' }
```

Maksimum tiga POST, berhenti pada kegagalan transport atau skema, tanpa fallback aplikasi. `PASS_AUTOMATIC_ONLY` bukan kelulusan kualitas; keputusan owner disimpan terpisah dari hasil mentah. Probe ini tetap menggunakan ilustrasi, bukan fixture benchmark Vision fotorealistik. Simpan bukti dari `artifacts/visora-mvp33/vision-*/results.json`.

Untuk benchmark tambahan fotorealistik fiktif, gunakan environment Vision yang sama. Ganti dua pemanggilan `backend/vision-hybrid.ts` dengan `scripts/vision-photorealistic.ts` (preflight lalu `--live`). Maksimum lima POST, tanpa retry otomatis. Lihat protokol dan rubrik di `knowledge/08 - Testing/MVP 3.3 Vision Photorealistic Benchmark.md`. Bukan blocker Image 03–06.

Lab stub lokal tetap opsional: `$env:VISORA_HYBRID_EXPERIMENT = 'true'; npm run dev -- --port 4195`, buka `http://127.0.0.1:4195/uat/hybrid`. Tidak menerima upload dan tidak diperlukan untuk benchmark live.

## Validasi AI (fixture sintetis saja)

1. Pastikan jalur 9Router yang diizinkan aktif di `http://localhost:20128/v1`. Gunakan model Vision yang dipin; jangan mengubah rute, konfigurasi global, atau akses provider.
2. Dari PowerShell yang sudah memiliki `AI_API_KEY`, jalankan blok berikut. Jangan gunakan awalan `VITE_` atau masukkan key ke chat. Port 3002 menghindari konflik dengan backend default 3001.

```powershell
Set-Location 'D:/Portofolio/Visora'
if (-not $env:AI_API_KEY) { throw 'AI_API_KEY belum tersedia di sesi PowerShell ini.' }
$env:AI_BASE_URL = 'http://localhost:20128/v1'
$env:AI_MODEL = 'cx/gpt-6.2-sol'
$env:AI_APPROVED_MODELS = 'cx/gpt-6.2-sol'
$env:AI_ENABLE_SYNTHETIC_FIXTURE = 'true'
$env:VISORA_BACKEND_PORT = '3002'
node backend/server.ts
```

3. Dari PowerShell kedua: `Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3002/api/analysis/fixture' -Headers @{'x-visora-fixture'='synthetic'}`. Tanpa body. Sukses mengembalikan `source: synthetic` dan `version: visora.hybrid.v1`. Hentikan server dengan Ctrl+C setelah uji. `npm run probe` tetap probe terpisah untuk katalog, teks, JSON, kontrol tanpa gambar, dan 3 PNG acak. Tes fixture bukan bukti kelulusan analisis foto, privasi provider, atau biaya.

### Browser UAT sintetis

1. Pertahankan server fixture langkah 2 berjalan. Dari terminal lain tanpa kredensial provider, jalankan `$env:VISORA_SYNTHETIC_LAB = 'true'; npm run dev -- --port 4195` di PowerShell.
2. Buka `http://127.0.0.1:4195/uat/synthetic`. Baca pemberitahuan data, lalu klik Jalankan fixture sintetis. Satu klik memicu satu request; tidak ada foto atau preferensi yang bisa dipilih/dikirim dari lab. Periksa sumber, fokus, urutan rekomendasi, dan PDF.
3. Alternatif otomatis pengganti klik manual (satu request live): `$env:VISORA_LIVE_UAT_ORIGIN = 'http://127.0.0.1:4195'; npm run test:synthetic`. Uji membutuhkan Chrome dan `pdftotext`. Tanpa variabel origin itu, perintah hanya memakai stub loopback; tidak mengakses 9Router. Hentikan kedua server setelah uji.

Lab hanya dimuat pada Vite dev dengan opt-in dan bind `127.0.0.1`. Relay tidak meneruskan body, cookie, atau Origin ke backend. `NODE_ENV=production` menutup endpoint backend, dan build statis tidak memuat UI/API fixture. Jangan publikasikan atau meneruskan port dev/backend.

### UAT foto berizin dan perangkat fisik

Gunakan studio di `/` tanpa backend, dengan foto diri sendiri atau izin eksplisit pemilik untuk analisis lokal. Semua transfer eksternal tetap diblokir; centang izin lokal bukan persetujuan mengirim data. Untuk protokol holdout, audit provider sebelum transfer, dan matriks Android Chrome/iOS Safari, baca `knowledge/08 - Testing/Local Photo and Device UAT.md`. Jangan gunakan tunnel atau publikasikan server untuk membuka akses perangkat.

Catatan proyek: `knowledge/00 - Project Overview/Visora Home.md`. Tidak ada production deploy.

## Verifikasi Git bersih: inti dan bukti historis

- `npm test`: menemukan `tests/**/*.test.ts` otomatis. Test baru masuk suite inti kecuali baris pertama `// @historical: <alasan>`. Inti tidak membaca arsip, kredensial, atau `.env`. Transport memakai mock atau HTTP loopback milik tes. PNG sintetis dibuat dari piksel RGB, bukan foto.
- `npm run test:historical`: replay dan validasi bukti yang dipin; tetap offline, bukan verifikasi model live. Gunakan Node v26.7.0 (versi teruji dengan pembatasan network); EP dijalankan terpisah dengan `--permission` tanpa `--allow-net`. Tidak perlu API key. Jalankan dari root workspace yang sudah memiliki bukti asli; jangan unduh atau unggah arsip. Bila arsip hilang atau byte berubah, suite historis gagal, bukan dilewati diam-diam.

Prasyarat historis di bawah `artifacts/visora-mvp33/`:

| Suite | Input asli yang diperlukan |
| --- | --- |
| G1, EP, dan main synthetic replay | `benchmark-01/input.png`; untuk G1 juga `benchmark-04B/review.json` dan `benchmark-04B/face-only/vision-selection.json`; G1, EP, dan main juga memakai `benchmark-04B/face-only/live/output.png` |
| Main AI replay | `benchmark-04B/vision/results.json`, `benchmark-04B/face-only/live/results.json` dan PNG-nya; `results.json`, `review.json`, `output.png` di `benchmark-01/retry-01/`, `benchmark-03/live/`, `benchmark-05/live/`, `benchmark-06/live/`, serta input Benchmark 01 |
| Benchmark 01/03/06, Outfit, Vision fotorealistik | `benchmark-01/input.png`; Outfit juga `benchmark-04/live/` dan `benchmark-04B/input-body.png`; Vision juga `vision-photorealistic/{wider,narrower,control}.png` |

Reproduksi baseline dari Git Bash menggunakan direktori baru (contoh Windows). `node_modules` harus sudah tersedia dengan versi yang sesuai dengan lockfile; jangan hubungkan atau salin arsip:

```bash
set -o pipefail
mkdir -p artifacts
mkdir artifacts/clean-v2-repro &&
  git archive d27b074 .gitignore README.md Visora-Brand-Kit backend index.html \
    package-lock.json package.json public scripts src tests tsconfig.json vite.config.ts .env.example \
    experiments/ai-feasibility/algorithms.ts experiments/tfjs-feasibility/assets \
    experiments/tfjs-feasibility/evidence/model-inventory.json | tar -xf - -C artifacts/clean-v2-repro
# Salin dependensi terpasang lokal saja. Jangan jalankan npm install atau npm ci.
cp -R node_modules artifacts/clean-v2-repro/node_modules
cd artifacts/clean-v2-repro
npm test
npm run typecheck
npm run build
node.exe --test tests/style-plan.test.ts tests/style-session.test.ts tests/vision-style.test.ts
node.exe --test tests/main-ai.test.ts
```

Baseline `d27b074`, Windows, Node v26.7.0: build dan typecheck lulus; style 23/23; suite lama 54 lulus, 74 gagal. Penyebab: 31 kegagalan `mkdtemp` karena direktori induk belum ada; 38 kegagalan I/O yang melaporkan input hilang; 3 kegagalan lain akibat input arsip hilang (dua modul tidak bisa dimuat dan satu `fixture_blocked`); satu kegagalan induk G1 merangkum subtes gagal; satu pengujian main AI menerima `[403, 503]`, bukan `[200, 403]`.

`503` berasal dari pembacaan server untuk `benchmark-04B/vision/results.json` yang tidak ada di salinan Git bersih. Satu receipt tetap hanya bisa dipakai sekali. Suite inti menyuntikkan fixture sintetis ke middleware yang sama; replay historis tetap memverifikasi file, hash, dan lineage asli. Mode replay tetap menolak bukti hilang atau berubah; tidak ada pengganti sintetis untuk arsip.

Verifikasi pemisahan pada baseline dengan perubahan tes ini saja, tanpa arsip: inti 59/59, main AI 2/2, typecheck dan build lulus. Replay terpisah dari workspace dengan bukti asli: 74/74 dan EP 14/14. Log lokal: `artifacts/clean-v2/` (diabaikan Git).

### Studio v2 · alur utama lokal

- Dari root tanpa flag lab: `npm run build`, lalu `npm run preview -- --port 5182`. Buka `http://127.0.0.1:5182/`. Untuk development gunakan `npm run dev`. Pemeriksaan foto di browser, bukan generasi gambar personal.
- `npm test` mencakup aturan A–D, T01–T15 dan adapter offline. `node tests/studio-browser.mjs` setelah build memerlukan Chrome dan `pdftotext` di PATH. Screenshot, PDF dan metrik di `artifacts/studio-v2/<id>/`. Gunakan checkout di luar folder bernama `artifacts` karena Vite memblokir penyajian arsip.
- `npm run test:historical` dan `node tests/style-browser.mjs` terpisah, memerlukan bukti lokal terverifikasi. Replay ini memakai respons tiruan dan gambar lama sebagai kontrol negatif. Penolakan gambar yang tidak cocok bukan bukti bahwa model menghasilkan visual yang benar.
