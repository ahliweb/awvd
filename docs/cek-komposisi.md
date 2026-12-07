# Cek komposisi di browser

## Metadata

- Version: `v1.3.0`
- Last updated: `2026-12-07`
- Changeset: `Mode sapuan: lapisan peralihan (atribut data-cek-peralihan, dipasang otomatis oleh Transisi.terapkan) tidak memulai blok teks; daftar dilewati di keluaran (#199, KP-149). Sebelumnya: Mode sapuan: identitas blok teks dari jejak struktural elemen dan penyambungan blok yatim, sehingga peralihan antar adegan berselektor kembar tidak memecah teks (#185, KP-143). Sebelumnya: Instrumentasi lewat hook sesi.evaluasi (#142, KP-125).`

`bun run cek <komposisi.html>` membuka komposisi di sesi render, merender beberapa frame sampel, lalu melaporkan masalah tata letak dan keterbacaan **per elemen dan per frame** sebelum render penuh. Ini melengkapi `bun run periksa` ([pemeriksaan-mutu.md](pemeriksaan-mutu.md)) yang bekerja pada MP4 dan tidak tahu elemen mana yang bermasalah. Helper `kontras`, `areaAman`, `areaAmanVertikal`, dan `ukuranTeks` ([api-runtime.md](api-runtime.md), [visual-audiens.md](visual-audiens.md)) dipanggil otomatis di sini.

Konsep audit DOM terinspirasi alat sejenis berlisensi Apache-2.0; rancangan, nama kode temuan, dan ambang ditulis asli dari data awvd sendiri ([log-keputusan.md](log-keputusan.md), KP-114).

## Pemakaian

```text
bun run cek <komposisi.html | file:///.../komposisi.html?query> [--sampel N] [--frame a,b] [--props JSON | --props-file F]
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

**Komposisi.** Berkas lokal, diberikan sebagai jalur atau sebagai URL `file://`. Bentuk URL dipakai bila komposisi membaca `location.search` (mis. `file:///abs/komposisi.html?ukuran=12`); berkas pada jalur URL harus ada. URL `http://` dan `https://` ditolak (galat pemakaian).

**Kode keluar:** `0` tanpa galat; `2` ada galat (atau peringatan dengan `--ketat`); `1` galat pemakaian atau komposisi gagal dibuka (berkas tidak ada, `window.video` tidak terdefinisi, jaringan diblokir, browser tidak ditemukan). Keluaran tabel: frame, tingkat, kode, selektor ringkas, kotak (`x,y lebarxtinggi`), pesan.

```mermaid
flowchart LR
    K[komposisi.html<br/>URL asli + query] --> B[bukaSesi + buatJaring<br/>jaringan diblokir seperti render]
    B --> F[renderFrame f-1 lalu f<br/>+ tangkapan PNG]
    F --> E[sesi.evaluasi<br/>kumpulkanKotakTeks]
    E --> A[aturan murni<br/>cek-lib.js]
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

**Identitas blok pada mode sapuan.** Pengumpul memberi tiap kotak `jejak`: tag dan urutan di antara saudara elemen dari `<body>` (mis. `div0/div1/h20`). `analisisSapuan` memakai jejak sebagai kunci blok, bukan selektor ringkas (yang dibatasi empat leluhur dan sering kembar antar adegan), sehingga satu teks tetap satu blok selama peralihan pudar silang atau tumpuk. Bila adegan lain dipasang atau dilepas dari DOM dan urutan saudara bergeser, blok yatim (jejak lama tak lagi dipakai) disambung ke elemen baru yang selektor dan teksnya persis sama. Sampel tanpa `jejak` tetap memakai selektor ditambah urutan di antara selektor yang sama. Ambang opasitas 0,9, mode sampel, dan aturan jeda mati tidak berubah; kilasan singkat sungguhan tetap `teks-singkat`.

**Lapisan peralihan (`data-cek-peralihan`).** Selama jendela transisi, lapisan adegan yang sedang keluar (dan overlay peralihan yang memudar) masih memuat teks dengan opasitas turun, sehingga teks yang hanya terlihat di sana dinilai sebagai blok pendek (`teks-singkat`) atau tak utuh (`teks-tak-utuh`) walau adegannya sudah menampilkannya penuh. Elemen dengan atribut `data-cek-peralihan` (atau leluhurnya) menandai kotak teks di bawahnya sebagai peralihan: kotak itu **tetap menyambung dan memperpanjang blok yang sudah ada, tetapi tidak pernah memulai blok baru**. Teks yang hanya terlihat di dalam lapisan bertanda tidak dinilai; daftarnya ada di `dilewati` pada `--json` (`{ frame, selektor, teks }`, satu entri per selektor dan teks) dan ditulis satu baris di keluaran tabel. Blok yang sudah ada tetap dinilai dari sampelnya di luar peralihan, jadi teks yang sungguh terlalu singkat di adegannya sendiri (mis. kilasan 0,5 detik) tetap ditandai walau kemudian memudar di lapisan keluar. `Transisi.terapkan` memasang atribut ini otomatis pada lapisan keluar (bila `hasil.aktif` benar) dan overlay yang sedang tampil, dan mencabutnya di luar jendela ([transisi-animasi.md](transisi-animasi.md#penanda-peralihan-untuk-cek---sapu)); komposisi yang mengatur DOM sendiri memasangnya dengan `el.toggleAttribute("data-cek-peralihan", a.keluar === true)`. Lapisan **masuk** sengaja tidak ditandai: teks adegan baru dinilai sejak ia mulai terlihat, sehingga adegan yang terlalu singkat tetap ketahuan. Hanya penanda eksplisit yang dipakai; menebak "blok identik dengan yang baru tampil penuh" ditolak karena akan menyembunyikan pengulangan teks yang sungguh terlalu singkat (KP-149).

Keterbatasan yang diketahui:

- Mode sapuan: DOM yang dibangun ulang dengan struktur berbeda di tiap frame (jejak berubah) dan teksnya tidak persis sama memecah blok; teks yang dipasang ulang dengan isi berbeda dihitung blok baru.

- Latar foto atau gradien tajam hanya didekati oleh bin dominan; gradien yang searah ruas latar-teks (mis. abu gelap ke abu terang di bawah teks putih) tidak terukur, demi menghindari positif palsu dari tepi huruf yang di-anti-alias dan huruf yang diredupkan lapisan lain.
- Bayangan atau garis tepi teks yang besar dapat dihitung sebagai latar.
- Pengukuran memakai warna CSS teks; efek yang mengubah warna tampak tanpa mengubah CSS (filter, `mix-blend-mode`) hanya ditangani lewat aturan campuran di atas.
- Ini penyaringan, bukan sertifikasi kepatuhan WCAG.

**Ambang ukuran teks.** Diambil dari `ukuranTeks` (sudut pandang, konteks tonton, dan pengali audiens, [visual-audiens.md](visual-audiens.md#ukuran-teks)) tanpa angka baru. Pada 1080p, profil `umum`, konteks `ponselLanskap`, peran terkecil ("keterangan") bernilai 39 px; pada 720p, 26 px. Konteks tonton adalah asumsi geometri perangkat, sehingga `teks-kecil` adalah peringatan, bukan galat.

**Bagaimana halaman diinstrumentasi.** Sesi dibuka lewat `bukaSesi` dan `buatJaring` dari `render-sesi.mjs` (pemblokiran jaringan sama dengan render) langsung pada URL komposisi, sehingga `<base>` bawaan komposisi, `location.search`, dan jalur relatif berlaku seperti saat render, dan berkas komposisi maupun foldernya tidak disentuh (tanpa salinan sementara). Setelah tiap `sesi.ambil(f)`, `cek.mjs` memanggil hook `sesi.evaluasi(kumpulkanKotakTeks, { lebar, tinggi })`: fungsi pengumpul milik awvd (`cek-lib.js`) dijalankan di halaman yang tepat berada pada frame itu dan hasilnya dikembalikan sebagai nilai JSON, tanpa kanal `console.error`. Kontrak hook (KP-125): hanya fungsi dari kode awvd sendiri (string ditolak dengan `TypeError`), argumen dan hasil JSON-aman, baca-saja (tanpa mengubah DOM, memasang timer, atau memanggil `renderFrame`). Hook tidak memengaruhi `ambil`, `hangatkan`, `sinkron`, flag peluncuran, maupun byte tangkapan; `render.mjs`, `render-segmen.mjs`, dan `lembar.mjs` tidak memakainya. Pembukaan komposisi dari http/https tetap ditolak oleh aturan `cek`, bukan lagi karena instrumentasi.

## Perluasan

Aturan mode sampel ada di `scripts/cek-lib.js` sebagai daftar `ATURAN_FRAME` (fungsi murni dari konteks frame ke temuan), terpisah dari pengumpulan kotak (`kumpulkanKotakTeks`, dijalankan di halaman lewat `sesi.evaluasi`) dan dari pengukuran piksel. Mode sapuan memakai pengumpul yang sama (yang kini juga mengembalikan teks penuh, penanda caption, status terpotong, dan `data-cek-izin` dokumen) dan fungsi murni `analisisSapuan` (pelacakan blok, durasi baca, jeda mati) tanpa mengubah `ATURAN_FRAME`. Mode lain menambah fungsi sejenis.

## Changelog

### 2026-12-07 - v1.3.0

- Mode sapuan: atribut `data-cek-peralihan` (lapisan keluar dan overlay peralihan) tidak memulai blok teks; `dilewati` di JSON dan satu baris di tabel; `kotak.peralihan` dari pengumpul (#199, KP-149). Kode temuan dan format lain tidak berubah.

### 2026-12-07 - v1.2.1

- Mode sapuan: kunci blok memakai jejak struktural elemen dan blok yatim disambung (#185, KP-143); menghilangkan `teks-singkat` dan `teks-tak-utuh` palsu pada peralihan antar adegan. Kode temuan, JSON, dan flag tidak berubah.

### 2026-12-06 - v1.2.0

- Instrumentasi diganti hook `sesi.evaluasi` (#142, KP-125): komposisi dimuat dari URL aslinya (`<base>` dan query komposisi berlaku), URL `file://` dengan query diterima, tanpa salinan sementara dan tanpa kanal `console.error`. Keluaran `--json` templat contoh (mode sampel dan `--sapu`) tidak berubah.

### 2026-12-06 - v1.1.0

- Mode sapuan `--sapu [langkah]` (#118): kode `teks-singkat`, `teks-tak-utuh`, `jeda-mati`; pelacakan blok teks, atribut `data-caption` dan `data-cek-caption`, ambang dan cara hitung, format JSON sapuan, dan batasannya.

### 2026-12-06 - v1.0.0

- Dokumen baru untuk `bun run cek` (#117): kode temuan, ambang, cara ukur kontras dari piksel beserta batasnya, pengecualian `data-cek-izin`, kode keluar, dan format JSON.
