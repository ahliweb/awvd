# Cek komposisi di browser

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru: bun run cek (F7/05, #117): kode temuan, ambang dari ukuranTeks dan data audiens, cara ukur kontras dari piksel dan batasnya, pengecualian data-cek-izin, kode keluar, format JSON.`

`bun run cek <komposisi.html>` membuka komposisi di sesi render, merender beberapa frame sampel, lalu melaporkan masalah tata letak dan keterbacaan **per elemen dan per frame** sebelum render penuh. Ini melengkapi `bun run periksa` ([pemeriksaan-mutu.md](pemeriksaan-mutu.md)) yang bekerja pada MP4 dan tidak tahu elemen mana yang bermasalah. Helper `kontras`, `areaAman`, `areaAmanVertikal`, dan `ukuranTeks` ([api-runtime.md](api-runtime.md), [visual-audiens.md](visual-audiens.md)) dipanggil otomatis di sini.

Konsep audit DOM terinspirasi alat sejenis berlisensi Apache-2.0; rancangan, nama kode temuan, dan ambang ditulis asli dari data awvd sendiri ([log-keputusan.md](log-keputusan.md), KP-114).

## Pemakaian

```text
bun run cek <komposisi.html> [--sampel N] [--frame a,b] [--props JSON | --props-file F]
                             [--audiens P[,P2]] [--konteks K] [--json] [--ketat] [--browser PATH]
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

Aturan ada di `scripts/cek-lib.js` sebagai daftar `ATURAN_FRAME` (fungsi murni dari konteks frame ke temuan), terpisah dari pengumpulan kotak (`kumpulkanKotakTeks`, dijalankan di halaman) dan dari pengukuran piksel. Mode lain, mis. sapuan keterbacaan berbasis durasi dan jeda mati, menambah aturan atau fungsi pengumpul tanpa mengubah yang ada. Itu belum ada di dokumen ini.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru untuk `bun run cek` (#117): kode temuan, ambang, cara ukur kontras dari piksel beserta batasnya, pengecualian `data-cek-izin`, kode keluar, dan format JSON.
