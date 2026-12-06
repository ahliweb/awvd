# Cek komposisi di browser

## Metadata

- Version: `v1.1.0`
- Last updated: `2026-12-06`
- Changeset: `Mode sapuan --sapu [langkah] (F7/06, #118): kode teks-singkat, teks-tak-utuh, jeda-mati, pelacakan blok teks, ambang dan cara hitung, atribut data-caption dan data-cek-caption, format JSON sapuan. Sebelumnya: Dokumen baru: bun run cek (F7/05, #117).`

`bun run cek <komposisi.html>` membuka komposisi di sesi render, merender beberapa frame sampel, lalu melaporkan masalah tata letak dan keterbacaan **per elemen dan per frame** sebelum render penuh. Ini melengkapi `bun run periksa` ([pemeriksaan-mutu.md](pemeriksaan-mutu.md)) yang bekerja pada MP4 dan tidak tahu elemen mana yang bermasalah. Helper `kontras`, `areaAman`, `areaAmanVertikal`, dan `ukuranTeks` ([api-runtime.md](api-runtime.md), [visual-audiens.md](visual-audiens.md)) dipanggil otomatis di sini.

Konsep audit DOM terinspirasi alat sejenis berlisensi Apache-2.0; rancangan, nama kode temuan, dan ambang ditulis asli dari data awvd sendiri ([log-keputusan.md](log-keputusan.md), KP-114).

## Pemakaian

```text
bun run cek <komposisi.html> [--sampel N] [--frame a,b] [--props JSON | --props-file F]
                             [--audiens P[,P2]] [--konteks K] [--json] [--ketat] [--browser PATH]
bun run cek <komposisi.html> --sapu [langkah] [--props JSON | --props-file F] [--audiens P[,P2]]
                             [--json] [--ketat] [--browser PATH]
```

| Opsi | Arti |
| --- | --- |
| `--sampel N` | `N` frame merata dari 0 sampai frame terakhir (bawaan 9; frame 0 selalu termasuk bila `N` >= 1) |
| `--frame a,b` | Frame tertentu (menggantikan `--sampel`; frame di luar rentang adalah galat pemakaian) |
| `--props`, `--props-file` | Props komposisi, sama dengan `render.mjs` |
| `--audiens P[,P2]` | Profil audiens dari `data/audiens.json` (bawaan `umum`); beberapa profil digabung yang paling ketat (pengali ukuran teks dan kontras = maksimum) |
| `--konteks K` | Konteks tonton `ukuranTeks` (`tv`, `laptop`, `ponselLanskap`, `ponselVertikalPenuh`, `ponselPotret169`); bawaan `ponselLanskap`, atau `ponselVertikalPenuh` untuk bingkai potret |
| `--json` | Keluaran JSON (lihat di bawah) |
| `--ketat` | Peringatan juga membuat kode keluar 2 |
| `--sapu [langkah]` | Mode sapuan keterbacaan dan jeda mati ([lihat di bawah](#mode-sapuan---sapu)); `langkah` dalam frame, tidak dapat digabung dengan `--sampel` atau `--frame` |

**Kode keluar:** `0` tanpa galat; `2` ada galat (atau peringatan dengan `--ketat`); `1` galat pemakaian atau komposisi gagal dibuka (berkas tidak ada, `window.video` tidak terdefinisi, jaringan diblokir, browser tidak ditemukan). Keluaran tabel: frame, tingkat, kode, selektor ringkas, kotak (`x,y lebarxtinggi`), pesan.

```mermaid
flowchart LR
    K[komposisi.html] --> S[salinan sementara<br/>+ pengumpul kotak teks]
    S --> B[bukaSesi + buatJaring<br/>jaringan diblokir seperti render]
    B --> F[renderFrame f-1 lalu f<br/>+ tangkapan PNG]
    F --> A[aturan murni<br/>cek-lib.js]
    A --> T[temuan: galat dan peringatan<br/>tabel atau JSON]
```

## Kode temuan

Kode bersifat stabil (dipakai oleh `data-cek-izin`, skrip, dan JSON).

| Kode | Tingkat | Kapan |
| --- | --- | --- |
| `galat-halaman` | galat | `pageerror` atau `console.error` selama sampel, atau `renderFrame` gagal; `frame` kosong (`muat` di tabel) bila terjadi saat memuat halaman |
| `teks-luber` | galat | Kotak teks tampak sebagian keluar dari kanvas lebih dari 1 px |
| `teks-luar-area-aman` | peringatan | Kotak teks keluar dari area aman: `areaAman(...).aksi` (93%, EBU R 95) untuk lanskap, `areaAmanVertikal` untuk potret (toleransi 1 px) |
| `teks-kecil` | peringatan | Ukuran font efektif di bawah `ukuranTeks(tinggi, "keterangan", pengali audiens, konteks).px`, yaitu ukuran peran terkecil |
| `kontras-rendah` | peringatan | Kontras teks terukur dari piksel di bawah 4,5:1 (3:1 untuk teks besar); profil dengan `kontrasTeksMin` 7 (lansia, low vision) memakai 7:1 dan 4,5:1 (WCAG 2.2 SC 1.4.3 dan 1.4.6) |
| `frame0-kosong` | peringatan | Frame 0 tanpa teks atau gambar tampak **dan** piksel seragam (toleransi 3 per kanal); thumbnail dan pratinjau akan kosong |
| `izin-tanpa-alasan` | peringatan | `data-cek-izin` untuk suatu kode tanpa alasan: izin tidak menekan temuan |
| `teks-singkat` | peringatan | (sapuan) blok teks utuh terlihat lebih singkat dari `durasiBaca` profil audiens ditambah jeda masuk |
| `teks-tak-utuh` | peringatan | (sapuan) blok teks tidak pernah utuh terlihat |
| `jeda-mati` | peringatan | (sapuan) tangkapan tidak berubah selama sedikitnya 3 detik |

"Teks besar" menurut WCAG: font efektif >= 24 px, atau >= 18,66 px dan bobot >= 700 (piksel bingkai video, bukan piksel CSS perangkat).

## Cara kerja dan batasnya

**Kotak teks.** Untuk tiap elemen yang punya simpul teks langsung dan tidak `display: none` atau `visibility` tersembunyi, halaman mengukur gabungan persegi panjang teks (`Range`), dipotong oleh leluhur ber-`overflow` yang lebih kecil dari kanvas (leluhur seukuran kanvas, mis. `#layar`, tidak memotong supaya luber tetap terlihat). Ukuran font dikalikan skala transform efektif (teks SVG: skala `getScreenCTM`, warna dari `fill`; `fill` tanpa warna polos tidak diukur kontrasnya). Teks yang seluruhnya di luar kanvas dianggap belum atau tidak tampak, bukan luber.

**Elemen yang bergerak dilewati.** Tiap frame sampel dibandingkan dengan frame sebelumnya (frame 0 dengan frame 1): elemen yang persegi panjang, ukuran font, atau opasitas efektifnya berubah, atau yang tidak ada di frame pembanding, tidak dinilai pada frame itu. Teks yang meluncur masuk atau memudar tidak memicu peringatan palsu, tetapi **teks yang terus bergerak tidak pernah dinilai**; luber dan kontras hanya terdeteksi pada elemen yang diam di frame sampel. Pilih frame dengan `--frame` untuk memeriksa keadaan tertentu.

**Kontras dari piksel.** Tangkapan PNG frame sampel (skala 1) didekode, lalu tiap kotak teks (maksimal sekitar 20.000 piksel sampel) dikelompokkan per bin warna (8 tingkat per kanal). Latar utama = bin terpadat yang bukan warna teks. Bin lain dihitung sebagai latar bila bukan campuran teks dan latar utama (jarak > 24 ke ruas latar-teks di ruang RGB) dan memuat sedikitnya 5% piksel latar; kontras terburuk di antara bin latar dilaporkan. Warna teks = warna terhitung CSS, dicampur dengan latar bila alfa total (alfa warna kali opasitas efektif) < 1. Rumus rasio dari `kontras` runtime (WCAG 2.2 SC 1.4.3). Teks yang tak tampak (alfa total < 5%: `opacity` 0, warna transparan, `fill` tanpa warna polos) tidak dinilai oleh aturan mana pun.

Keterbatasan yang diketahui:

- Latar foto atau gradien tajam hanya didekati oleh bin dominan; gradien yang searah ruas latar-teks (mis. abu gelap ke abu terang di bawah teks putih) tidak terukur, demi menghindari positif palsu dari tepi huruf yang di-anti-alias dan huruf yang diredupkan lapisan lain.
- Bayangan atau garis tepi teks yang besar dapat dihitung sebagai latar.
- Pengukuran memakai warna CSS teks; efek yang mengubah warna tampak tanpa mengubah CSS (filter, `mix-blend-mode`) hanya ditangani lewat aturan campuran di atas.
- Ini penyaringan, bukan sertifikasi kepatuhan WCAG.

**Ambang ukuran teks.** Diambil dari `ukuranTeks` (sudut pandang, konteks tonton, dan pengali audiens, [visual-audiens.md](visual-audiens.md#ukuran-teks)) tanpa angka baru. Pada 1080p, profil `umum`, konteks `ponselLanskap`, peran terkecil ("keterangan") bernilai 39 px; pada 720p, 26 px. Konteks tonton adalah asumsi geometri perangkat, sehingga `teks-kecil` adalah peringatan, bukan galat.

**Bagaimana halaman diinstrumentasi.** Sesi dibuka lewat `bukaSesi` dan `buatJaring` dari `render-sesi.mjs` (hanya impor; pemblokiran jaringan sama dengan render). Karena sesi tidak mengekspor halaman, `cek.mjs` menulis salinan sementara komposisi di folder sementara dengan `<base href>` ke folder asli dan skrip yang membungkus `window.video.renderFrame`; hasil pengukuran dikirim lewat `console.error` berpenanda yang ditangkap `log` sesi. Berkas asli tidak diubah. Akibatnya: hanya berkas lokal (bukan URL http/https), `<base>` bawaan komposisi ditimpa, dan komposisi yang membaca `location.search` tidak melihat query aslinya.

## Mode sapuan (`--sapu`)

Mode sampel menilai tata letak di beberapa frame, tetapi tidak tahu **berapa lama** teks terlihat. `--sapu [langkah]` menelusuri frame berurutan dengan langkah tetap, melacak blok teks antar frame, dan melaporkan teks yang hilang sebelum sempat dibaca, teks yang tidak pernah utuh, dan jeda mati. Teks dibaca dari DOM; komposisi tidak perlu mendaftarkan teksnya. Mode ini terpisah dari mode sampel: aturan tata letak, ukuran, dan kontras di atas tidak dijalankan (jalankan `cek` tanpa `--sapu` untuk itu), dan keluaran mode sampel tidak berubah.

```text
bun run cek templates/contoh-dasar/index.html --props-file templates/contoh-dasar/props.json --sapu
bun run cek komposisi.html --sapu 10 --audiens lansia --json
```

**Langkah.** Dalam frame. Bawaan `round(fps / 5)` (0,2 detik; 6 frame pada 30 fps), dinaikkan bila perlu supaya paling banyak 600 sampel; frame terakhir selalu ikut. Langkah eksplisit dipakai apa adanya. Biaya sekitar satu render dan tangkapan per sampel: templat `contoh-dasar` (180 frame) selesai dalam sekitar 3 detik. Blok yang tampil lebih singkat dari satu langkah dapat tidak terlihat sama sekali; perkecil langkah bila perlu.

```mermaid
flowchart LR
    F[frame 0, L, 2L ... akhir] --> K[kotak teks + isi penuh<br/>tangkapan diperkecil 64 kolom]
    K --> B[pelacakan blok<br/>per elemen dan teks bersambung]
    K --> J[jeda mati<br/>sel grid vs jangkar]
    B --> D{utuh terlihat >= durasiBaca + jeda masuk?}
    D -->|tidak| T[teks-singkat atau teks-tak-utuh]
    J -->|>= 3 detik| M[jeda-mati]
```

**Blok teks.** Satu blok = satu elemen (selektor dan urutannya di antara selektor yang sama) selama teksnya bersambung: sama, tumbuh atau menyusut sebagai **awalan** (efek ketik), atau sama-sama tanpa huruf (angka berjalan, mis. penghitung `0%` sampai `100%`). Teks akhir blok = teks terpanjang (angka berjalan: yang terakhir). Blok ditutup bila elemen hilang, tak tampak (alfa total < 5%), atau teksnya berganti ke teks yang tak bersambung (blok baru). Teks yang diketik karena itu dinilai dari saat **teks akhirnya lengkap**, bukan dari awal mengetik.

**Elemen caption dikecualikan** karena diatur lint subtitle (`periksa --subtitle`, [narasi-caption.md](narasi-caption.md)). Penandanya: atribut `data-caption` (dipasang otomatis oleh `captionHtml` runtime) atau `data-cek-caption` (untuk caption buatan sendiri) pada elemen teks atau leluhurnya.

**Utuh terlihat.** Sampel dihitung utuh bila teks sama dengan teks akhir blok, kotaknya seluruhnya di dalam kanvas (toleransi 1 px), **tidak terpotong** leluhur ber-`overflow` yang lebih kecil dari kanvas (lebih dari 1 px), dan opasitas efektif >= 0,9. Durasi utuh = deret sampel utuh berurutan terpanjang, dihitung sebagai batas bawah `(frame akhir - frame awal + 1) / fps`, sehingga temuan tidak muncul karena kuantisasi langkah.

**Durasi minimum.** `durasiBaca(teks akhir, { cps }).detik + 0,4 detik`, dengan `cps` profil audiens (bawaan 17; `lansia` 14, `anak` 13; beberapa profil memakai yang terkecil) dan 0,4 detik jeda masuk untuk mata menemukan teks yang baru muncul. Batas bawah dan atas `durasiBaca` (5/6 detik sampai 7 detik) berlaku. `teks-singkat` memuat durasi terukur dan minimum di pesannya; `frame` adalah awal deret utuh. `teks-tak-utuh` berlaku bagi blok yang tidak pernah memenuhi syarat utuh: teks berjalan yang lebih lebar dari kanvas, teks terpotong pagar, atau teks yang tetap redup (opasitas < 0,9); `frame` adalah kemunculan pertama.

**Jeda mati.** Tiap tangkapan diperkecil ke grid rata-rata kotak 64 kolom (baris mengikuti rasio bingkai). Sampel berurutan dianggap tidak berubah selama tidak ada sel dengan selisih kanal lebih dari 3 (dari 255) terhadap sampel **jangkar** (sampel pertama deret); membandingkan dengan jangkar, bukan sampel sebelumnya, membuat pergeseran lambat yang menumpuk memutus deret. Deret yang batas bawahnya `(frame akhir - frame awal + 1) / fps` mencapai 3 detik dilaporkan sekali, `frame` = awal deret. Layar diam yang disengaja (kartu judul statis, jeda dramatis) ditekan dengan `data-cek-izin="jeda-mati <alasan>"` pada `<html>` atau `<body>`; izin tanpa alasan menambah `izin-tanpa-alasan`.

**Pengecualian.** `data-cek-izin="teks-singkat <alasan>"` atau `teks-tak-utuh` pada elemen teks atau leluhurnya, sama seperti di atas.

Batasan:

- Penyaringan: teks yang tertutup elemen lain, teks di dalam gambar atau kanvas, dan kecepatan baca yang sebenarnya (naratif, bahasa, tipografi) tidak dinilai; `cps` adalah pedoman subtitle, bukan batas baca teks bebas.
- Teks dekoratif redup (opasitas < 0,9 yang disengaja) menjadi `teks-tak-utuh`; tekan dengan `data-cek-izin`.
- Elemen yang bertukar teks tak bersambung tiap beberapa frame (mis. label yang berganti isi) dilacak sebagai banyak blok singkat dan menghasilkan banyak `teks-singkat`; itu akurat bagi pembaca, tetapi bisa ramai pada HUD.
- Gerak sangat lambat (selisih per sel di bawah ambang sepanjang 3 detik terhadap jangkar) dihitung diam.
- Pencocokan angka di layar dengan sumber fakta dan asersi gerak di luar cakupan.

**Format JSON sapuan.** Kepala sama dengan mode sampel (`versi`, `komposisi`, `kanvas`, `audiens`, `konteks`), lalu `mode: "sapu"`, `sapuan: { langkah, jumlahSampel, cps }`, `blok` (tiap blok: `selektor`, `teks` ringkas, `mulai`, `akhir`, `utuhDetik`, `perluDetik`), `temuan`, dan `ringkasan`; tanpa kunci `sampel`. Keluaran deterministik (dua kali jalan identik).

## Pengecualian per elemen

`data-cek-izin="<KODE> <alasan>"` pada elemen atau leluhurnya menekan temuan berkode itu untuk elemen tersebut. Beberapa izin dipisah `;`:

```html
<div id="kredit" data-cek-izin="teks-kecil kredit hukum sengaja kecil; teks-luar-area-aman hiasan tepi">...</div>
```

Alasan wajib. Izin tanpa alasan tidak menekan apa pun dan menambah peringatan `izin-tanpa-alasan`. Izin berlaku per elemen teks, bukan untuk `galat-halaman` atau `frame0-kosong`.

## Format JSON

```json
{
  "versi": 1,
  "komposisi": "templates/contoh-dasar/index.html",
  "kanvas": { "lebar": 1280, "tinggi": 720, "fps": 30, "durasiFrame": 180 },
  "audiens": ["umum"],
  "konteks": "ponselLanskap",
  "sampel": [0, 22, 45],
  "temuan": [
    { "frame": 22, "kode": "teks-kecil", "tingkat": "peringatan", "selektor": "div#kredit",
      "kotak": { "x": 64, "y": 620, "w": 593.6, "h": 66 }, "pesan": "ukuran font 24 px di bawah minimum 26 px ..." }
  ],
  "ringkasan": { "galat": 0, "peringatan": 1 }
}
```

`kontras-rendah` menambah `rasio`. Keluaran deterministik: tanpa waktu atau data mesin, temuan terurut menurut frame lalu urutan dokumen, sehingga dua kali jalan menghasilkan JSON identik.

## Hasil pada templat

Uji `bun run uji:cek` menjalankan `cek` pada templat yang bisa dibuka tanpa persiapan klip (`contoh-dasar`, `aset-contoh`, `reframe-contoh`, `sop`, `transisi-galeri`, `panduan-langkah`, `narasi-contoh` dengan props dari `buat-props.mjs`) dengan `--sampel 3` dan menegaskan **tidak ada galat**; peringatan diperbolehkan. Peringatan yang muncul pada 9 frame sampel adalah temuan nyata menurut ukurannya, bukan cacat alat, dan templat tidak diubah: `teks-kecil` pada kredit `aset-contoh`, halaman dokumen `sop` (teks 16 sampai 24 px pada 720p), label HUD `transisi-galeri` dan `narasi-contoh` (juga di luar area aman); `kontras-rendah` pada angka dan huruf putih di atas hijau saat transisi `bentuk` di `transisi-galeri`; `frame0-kosong` pada `panduan-langkah` (frame 0 polos gelap). `klip-tertanam`, `reaction`, dan `timeline` butuh `props` hasil `bun run klip` atau `siapkan.mjs`; jalankan `bun run cek` pada komposisi itu dengan props hasil persiapan.

## Perluasan

Aturan mode sampel ada di `scripts/cek-lib.js` sebagai daftar `ATURAN_FRAME` (fungsi murni dari konteks frame ke temuan), terpisah dari pengumpulan kotak (`kumpulkanKotakTeks`, dijalankan di halaman) dan dari pengukuran piksel. Mode sapuan memakai pengumpul yang sama (yang kini juga mengembalikan teks penuh, penanda caption, status terpotong, dan `data-cek-izin` dokumen) dan fungsi murni `analisisSapuan` (pelacakan blok, durasi baca, jeda mati) tanpa mengubah `ATURAN_FRAME`. Mode lain menambah fungsi sejenis.

## Changelog

### 2026-12-06 - v1.1.0

- Mode sapuan `--sapu [langkah]` (#118): kode `teks-singkat`, `teks-tak-utuh`, `jeda-mati`; pelacakan blok teks, atribut `data-caption` dan `data-cek-caption`, ambang dan cara hitung, format JSON sapuan, dan batasannya.

### 2026-12-06 - v1.0.0

- Dokumen baru untuk `bun run cek` (#117): kode temuan, ambang, cara ukur kontras dari piksel beserta batasnya, pengecualian `data-cek-izin`, kode keluar, dan format JSON.
