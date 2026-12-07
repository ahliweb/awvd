# Lint statis komposisi (bun run lint-komposisi)

## Metadata

- Version: `v1.1.0`
- Last updated: `2026-12-06`
- Changeset: `Salinan modul awvd tervendor yang byte-identik dilewati dengan catatan; bidang dilewati di JSON dan di lintKomposisi (#200, KP-150). Sebelumnya: Dokumen baru: lint statis komposisi tanpa browser (#113): aturan determinisme dan jaringan dengan kode temuan stabil, pengecualian per baris dengan alasan wajib, tokenizer yang membuang komentar dan literal, CLI dan keluaran JSON.`

`bun run lint-komposisi` memindai komposisi **tanpa Chromium** dan melaporkan pelanggaran [aturan determinisme](arsitektur.md#aturan-determinisme) dan aturan jaringan ([cli.md](cli.md#jaringan-dan-font)) dengan kode temuan yang stabil. Tanpa lint, pelanggaran baru ketahuan setelah render: sebagai selisih md5 antar-run, cache segmen yang salah, atau render gagal kode keluar `3`. Lint bukan pengganti uji determinisme (dua render, `framemd5`); ia menangkap pelanggaran yang jelas lebih awal dan murah. Konsepnya terinspirasi linter statis proyek lain berlisensi Apache-2.0; rancangan, kode temuan, dan kode awvd ditulis sendiri.

## Pemakaian

```text
bun run lint-komposisi <komposisi.html|folder> [...] [--json] [--ketat]
```

- Argumen boleh berupa berkas HTML komposisi atau folder. Folder diperiksa rekursif untuk berkas bernama `index.html` (folder `node_modules`, `.git`, `out`, dan `.cache` dilewati); folder tanpa `index.html` adalah galat pemakaian. Beberapa argumen boleh diberikan sekaligus.
- Keluaran bawaan berupa tabel (berkas, baris, kode, tingkat, pesan) dan satu baris ringkasan. `--json` mencetak satu objek (`versi`, `ketat`, `berkas[]`, `dilewati[]`, `temuan[]`, `ringkasan`, `lolos`) yang identik antar-run (terurut menurut berkas, baris, kode).
- `--ketat` membuat peringatan ikut menggagalkan.

| Kode keluar | Arti |
| --- | --- |
| `0` | Tanpa galat (dan tanpa peringatan bila `--ketat`) |
| `2` | Ada galat (atau ada peringatan dengan `--ketat`) |
| `1` | Galat pemakaian: argumen salah, berkas atau folder tidak ada, folder tanpa `index.html`, berkas tak terbaca |

Pemakaian dari kode: `import { lintKomposisi, KODE } from "./scripts/lint-komposisi-lib.js"`; `lintKomposisi(jalur)` mengembalikan `{ berkas, dipindai, dilewati, temuan }` dan tidak mengubah apa pun (kelak dipakai `bun run cek`).

```mermaid
flowchart LR
    H[index.html] --> P[Pindai HTML:<br/>atribut, komentar, tag]
    P --> J[script inline<br/>dan JS lokal tertaut]
    P --> C[style, atribut style<br/>dan CSS lokal tertaut]
    J --> T[Tokenizer:<br/>buang komentar, string, regex]
    C --> T
    T --> R[Aturan + kode temuan]
    R --> I[Saring pengecualian<br/>awvd-lint-izin]
    I --> O[Tabel atau JSON<br/>kode keluar 0/1/2]
```

## Yang dipindai

- HTML komposisi: atribut `src`, `href`, `poster`, `xlink:href`, `srcset`, `style`, tag `<video>`/`<audio>`, `<script>` dan `<style>` inline.
- Berkas JS dan CSS **lokal** yang ditautkan dari HTML (`<script src>` dan `<link rel="stylesheet" href>`), relatif terhadap folder HTML. `<script type="module">` dipindai seperti skrip biasa; `import` di dalamnya tidak diikuti. `<script type>` selain JavaScript (mis. `application/json`) dilewati.
- **Modul awvd sendiri** (`scripts/runtime.js`, `transisi.js`, `ketukan.js`, `reframe.js`, `timeline.js`, dan seterusnya, yaitu semua berkas di folder `scripts/` awvd) tidak dipindai walau ditautkan komposisi; mereka memakai `requestAnimationFrame` untuk pratinjau.
- **Salinan modul awvd tervendor** (#200). Proyek yang membuat komposisi dari templat sering menyalin `runtime.js` (dan modul awvd lain) ke samping `index.html` lalu menautkannya dari sana; salinan itu memakai `requestAnimationFrame` dan sejenisnya sehingga akan dilaporkan sebagai `DET001`/`DET003`. Berkas JS tertaut yang **byte-identik** (hash SHA-256 sama) dengan salah satu berkas `.js`/`.mjs` di `scripts/` awvd yang terpasang dilewati, apa pun namanya, dan dicatat: satu baris `<berkas>  dilewati: salinan modul awvd tervendor (identik dengan scripts/<modul>)` di tabel, serta larik `dilewati` (`{ berkas, modul }`) di `--json`. Berkas yang dilewati tidak dihitung di "berkas dipindai". Berkas yang **diubah** satu byte pun tetap dipindai dan dilaporkan; begitu pula salinan dari versi awvd yang lebih lama atau lebih baru dari yang terpasang (hash berbeda), jadi perbarui salinan atau awvd yang dipakai bila ingin dilewati. Opsi `--abaikan <pola>` sengaja tidak ada: ia akan menyembunyikan pelanggaran sungguhan di berkas yang diubah; pengecualian per baris tetap lewat `awvd-lint-izin`. Hanya **salinan** yang dilewati: berkas yang realpath-nya ada di folder `scripts/` awvd itu sendiri (templat di repo awvd, atau tautan seperti `node_modules/awvd/scripts/X.js`) bukan salinan dan diperlakukan seperti sebelumnya (modul asli dilewati oleh aturan folder awvd di atas, dan tetap dipindai bila pemanggil mematikan `lewati`). Dari kode, `lintKomposisi(jalur, { tervendor: false })` mematikan pelewatan salinan ini.
- Aturan JS dijalankan pada kode **setelah komentar, isi string, isi template literal (bagian tetapnya), dan isi regex literal dibuang**. Ekspresi di dalam `${...}` tetap kode. Karena itu `Date.now` di komentar, string, atau regex tidak dilaporkan.

## Kode temuan

Kode stabil dan tidak dipakai ulang. Galat menggagalkan (kode keluar `2`); peringatan hanya dengan `--ketat`.

| Kode | Tingkat | Yang dilaporkan |
| --- | --- | --- |
| `DET001` | galat | `Date.now`, `new Date()` atau `Date()` tanpa argumen, `performance.now` |
| `DET002` | galat | `Math.random` (pakai `acak(seed)`) |
| `DET003` | galat | `setTimeout`, `setInterval`, `requestAnimationFrame` |
| `NET001` | galat | URL non-lokal (`http:`, `https:`, `ws:`, `wss:`, `ftp:`, `//`) di `src`, `href`, `poster`, `srcset`, `url()`, `@import`, atau literal string (aturan literal di bawah) |
| `STR001` | galat | Komposisi tanpa pemanggilan `defineVideo(`, di HTML maupun berkas JS lokal tertaut |
| `LINT001` | galat | Pengecualian `awvd-lint-izin` tanpa alasan |
| `LINT002` | galat | Pengecualian `awvd-lint-izin` dengan kode tak dikenal atau tanpa kode |
| `CSS001` | peringatan | CSS `animation` (termasuk `animation-*` dan awalan vendor), di CSS, atribut `style`, atau `el.style.animation = ...` |
| `CSS002` | peringatan | CSS `transition` (idem) |
| `CSS003` | peringatan | `@keyframes` |
| `MED001` | peringatan | `<video>` atau `<audio>` dengan `autoplay` |
| `NET002` | peringatan | `fetch` atau `XMLHttpRequest` |
| `BERKAS001` | peringatan | Berkas JS/CSS tertaut tidak terbaca (tidak dipindai) |

CSS animation dan transition hanya peringatan karena runtime menyuntikkan aturan yang mematikannya ([arsitektur.md](arsitektur.md#aturan-determinisme)); tetap ditandai karena gerak harus datang dari nomor frame, dan komposisi yang mengandalkannya tampil beda antara pratinjau dan render.

### Aturan URL di literal string

Sebuah literal string (termasuk bagian tetap template literal) dilaporkan `NET001` bila **seluruh string diawali URL non-lokal** (`"https://..."`, `` `//cdn.contoh.id/${frame}.png` ``), atau bila URL muncul di **konteks markup atau CSS di dalam string** (`'<img src="https://...">'`, `"url(https://...)"`, `@import`). URL di tengah kalimat biasa, mis. teks atribusi `"Sumber: https://contoh.id/foto"`, adalah data dan tidak dilaporkan. URL namespace XML/SVG (`http://www.w3.org/...`, mis. `xmlns`) adalah pengenal, bukan permintaan, dan diabaikan. Rincian dan alasannya di [log-keputusan.md](log-keputusan.md) (KP-110).

## Pengecualian per baris

Komentar `awvd-lint-izin <KODE> <alasan>` mengecualikan temuan berkode itu pada baris yang sama dengan komentar; komentar yang berdiri sendiri di satu baris berlaku untuk baris berikutnya. Alasan wajib: tanpa alasan, pengecualian tidak berlaku dan menjadi galat `LINT001`; kode tak dikenal menjadi `LINT002`. Komentar boleh berbentuk `// ...`, `/* ... */`, atau `<!-- ... -->` (untuk atribut HTML). `LINT001` dan `LINT002` tidak dapat dikecualikan. `STR001` tidak punya baris yang bermakna, jadi pengecualiannya (`<!-- awvd-lint-izin STR001 alasan -->`) berlaku untuk seluruh berkas HTML itu.

```js
const seed = Math.random(); // awvd-lint-izin DET002 hanya untuk skrip pembangkit data, bukan komposisi
```

## Batasan

- Heuristik teks, bukan parser JavaScript: tokenizer menangani string, template literal bersarang, regex literal sederhana, dan komentar, tetapi tidak menjamin kasus ekstrem (mis. regex setelah `)` diperlakukan sebagai pembagian).
- Tidak mengikuti `import`, `require`, atau skrip yang disisipkan saat jalan; tidak mengevaluasi kode. Waktu atau acak yang diambil lewat alias (`const t = Date; t.now()`) tidak tertangkap. Lint tidak menjamin determinisme; uji determinisme render tetap dasarnya.
- `STR001` mensyaratkan `defineVideo(` terbaca di HTML atau JS lokal tertaut; komposisi yang mendefinisikannya lewat modul `import` memerlukan pengecualian `STR001`.
- Integrasi ke `render.mjs` (`--lint`), JSON Lottie, dan penulisan ulang otomatis belum ada.

## Uji

`bun run uji:lint-komposisi` (bagian `bun run uji`, tanpa browser dan jaringan): satu fixture per kode temuan menghasilkan tepat kode itu; teks di komentar, string, regex, dan template tidak dilaporkan; pengecualian berlaku dengan alasan dan ditolak tanpa alasan; kode keluar 0/1/2; `--json` identik dua kali jalan; semua `templates/*/index.html` lolos tanpa galat; satu templat dipindai di bawah 1 detik.

## Changelog

### 2026-12-07 - v1.1.0

- Salinan modul awvd tervendor yang byte-identik dilewati dengan catatan (`dilewati` di tabel, `--json`, dan `lintKomposisi`); berkas yang diubah tetap dipindai; berkas yang realpath-nya modul awvd itu sendiri bukan salinan dan tidak terpengaruh (#200, KP-150). Kode temuan dan kode keluar tidak berubah.

### 2026-12-06 - v1.0.0

- Dokumen baru: pemakaian, kode temuan, aturan URL literal, pengecualian per baris, dan batasan lint statis komposisi (#113, KP-110).
