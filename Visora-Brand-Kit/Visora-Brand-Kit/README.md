# Visora — Brand & Icon Kit v1.0

Tagline: **Discover your best look.**

Identitas visual untuk AI-powered personal appearance & style intelligence platform. Logo telah digambar ulang sebagai vektor mandiri dari konsep yang disetujui.

## Struktur aset

- `logos/svg/`: logo horizontal (light/dark background, monochrome hitam-navy dan putih, versi tagline). Seluruh wordmark merupakan path vektor, tidak bergantung pada font.
- `logos/png/`: ekspor transparan, lebar 1800 px.
- `marks/`: simbol V dan glint dalam empat warna; SVG dan PNG transparan 1024 px.
- `app-icons/`: icon dark, light, monochrome, square; SVG dan PNG berbagai ukuran. Untuk icon native Android/iOS gunakan varian square dan biarkan OS memberikan masking.
- `feature-icons/`: delapan icon fitur, SVG 24×24 dengan stroke currentColor dan PNG transparan 128×128 dalam navy dan putih.
- `web/`: favicon SVG, ICO (16/32/48), PNG, Apple Touch Icon, PWA icon 192 dan 512, maskable icon 512 dan Web App Manifest.
- `design-tokens/`: palet warna dan tipografi dalam CSS dan JSON.
- `preview/`: preview brand system.

## Penggunaan logo

Gunakan primary-dark pada background navy; primary-light pada background terang. Kedua file transparan. Mono-light untuk latar gelap atau media cetak satu warna; mono-dark untuk latar terang. Pertahankan proporsi asli dan beri ruang kosong minimal setara tinggi glint di sekeliling logo. Gunakan wordmark tanpa tagline pada ukuran kecil; hanya mark untuk favicon dan avatar. Jangan menambahkan shadow, gradient, atau distorsi.

## Warna

| Nama | HEX |
| --- | --- |
| Midnight Navy | #12182B |
| Periwinkle | #A4B6FF |
| Cloud White | #F7F8FC |
| Slate Grey | #6D7487 |

Periwinkle adalah warna aksen. Untuk teks kecil di atas putih, gunakan Navy; jangan gunakan Periwinkle sebagai warna teks kecil karena kontras rendah.

Tipografi UI yang direkomendasikan: Plus Jakarta Sans untuk headings dan Inter untuk body. Wordmark hasil final menggunakan konstruksi berbasis Manrope Bold yang sudah diubah menjadi path; font tidak perlu diinstal untuk menampilkan logo.

## Website

Salin seluruh isi `web/` ke public root, lalu gunakan:

```html
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#12182B">
```

Jika memakai PWA, sesuaikan metadata manifest dan routing dengan aplikasi saat implementasi. Manifest sendiri bukan service worker.

## Feature icons

Face Analysis, Skin Analysis, Personal Color, Hairstyle, Outfit, Grooming, Analysis Report, My Profile. SVG dengan viewBox 0 0 24 24 dan stroke 1.65. Untuk warna dinamis, inline SVG atau import sebagai komponen dan set CSS `color`; pada tag img, stroke currentColor tidak mewarisi warna dari parent HTML. PNG adalah opsi untuk dokumen dan aplikasi non-vektor.

Status: aset final berdasarkan arah desain yang disetujui, belum termasuk pemeriksaan merek dagang.
