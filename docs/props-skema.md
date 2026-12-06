# Skema props bertipe

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru: skema props bertipe props.skema.json (jenis, bawaan, kunci wajib dan tak dikenal), validasi fail-closed di render.mjs sebelum Chromium, --skema-props, bun run props periksa, hubungan dengan kunci cache, batas bukti (F8/08, #127, KP-124).`

Props komposisi (`--props`, `--props-file`) adalah JSON bebas: salah ketik kunci atau jenis menghasilkan video yang salah tanpa pesan, dan nilai bawaan tersebar di kode komposisi. **Skema props** adalah berkas pendamping yang menyatakan kunci, jenis, batas, dan nilai bawaan props sebuah komposisi. `render.mjs` memvalidasinya **sebelum Chromium diluncurkan** (fail-closed) dan menyuntikkan props yang sudah diberi nilai bawaan. Fitur ini opt-in: tanpa berkas skema tidak ada yang berubah. Ringkasan flag ada di [cli.md](cli.md#flag), kontrak `window.videoProps` di [arsitektur.md](arsitektur.md#protokol-windowvideo-dan-renderframe) dan [api-runtime.md](api-runtime.md#props-dan-skema-props); keputusannya KP-124 di [log-keputusan.md](log-keputusan.md).

## Alur

```mermaid
flowchart TD
    A[--props / --props-file] --> B{Ada props.skema.json<br/>di folder komposisi<br/>atau --skema-props?}
    B -->|tidak| H[props apa adanya]
    B -->|ya| C[Periksa skema itu sendiri]
    C -->|tak sah| X[Kode keluar 2<br/>tanpa Chromium]
    C -->|sah| D[Validasi props:<br/>jenis, batas, kunci wajib,<br/>kunci tak dikenal]
    D -->|ada galat| X
    D -->|sah| E[Terapkan nilai bawaan,<br/>urutan kunci kanonik]
    E --> F[Props hasil]
    H --> G[Probe, pekerja segmen,<br/>kunci cache]
    F --> G
```

Props hasil adalah satu-satunya props yang dilihat probe, `--still`, semua pekerja segmen, dan kunci cache segmen; pekerja menerimanya lewat berkas props sementara dan tidak memvalidasi ulang.

## Berkas skema

Berkas `props.skema.json` di folder yang sama dengan komposisi lokal ditemukan otomatis. `--skema-props <berkas>` menunjuk skema lain dan **menggantikan** berkas pendamping; ini juga satu-satunya cara untuk komposisi `http(s)` (yang tidak mencari berkas pendamping). Berkas yang ditunjuk `--skema-props` tetapi tidak ada, bukan JSON, atau tidak sah membuat render berhenti dengan kode keluar 2.

```json
{
  "skema": 1,
  "label": "Contoh dasar: judul, subjudul, dan warna aksen",
  "tambahan": false,
  "properti": {
    "judul": { "jenis": "teks", "label": "Judul utama", "bawaan": "Judul Video", "min": 1, "maks": 60 },
    "warnaAksen": { "jenis": "warna", "bawaan": "#38bdf8" },
    "butir": { "jenis": "daftar", "min": 1, "maks": 5, "butir": { "jenis": "objek", "properti": { "nama": { "jenis": "teks", "min": 1 } } } }
  }
}
```

Akar skema: `skema` (wajib, `1`), `properti` (kunci ke entri), `tambahan` (bawaan `false`: kunci props di luar `properti` ditolak; `true` meneruskannya apa adanya setelah kunci yang dideklarasikan), dan `label`. Kunci akar atau entri yang tak dikenal membuat **skema** ditolak (anti salah ketik, mis. `mkas`).

### Jenis entri

| Jenis | Nilai props yang sah | Kunci entri |
| --- | --- | --- |
| `teks` | string; panjang dihitung dalam titik kode (satu emoji = 1) | `min`, `maks` (bilangan bulat `>= 0`) |
| `angka` | angka JSON terhingga | `min`, `maks` (inklusif), `bulat` (`true` menolak pecahan) |
| `boolean` | `true` atau `false` | - |
| `warna` | string `#rgb` atau `#rrggbb` (huruf besar atau kecil); tidak dinormalisasi | - |
| `pilihan` | salah satu string di `nilai` | `nilai`: larik string unik, minimal satu |
| `daftar` | larik; tiap butir diperiksa terhadap `butir` | `butir` (entri, wajib), `min`, `maks` (jumlah butir) |
| `objek` | objek biasa | `properti` (kunci ke entri), `tambahan` (bawaan `false`) |

Setiap entri boleh punya `label` (teks, untuk dokumentasi dan alat) dan `bawaan`. `null` bukan nilai sah untuk jenis mana pun.

### Kunci wajib, bawaan, dan kunci tak dikenal

- Kunci **tanpa `bawaan` wajib ada**; `wajib: false` membuatnya opsional dan dihilangkan dari props hasil bila tidak diberikan. `wajib: true` bersama `bawaan` bertentangan dan ditolak sebagai galat skema; `bawaan` dan `wajib` tidak berlaku pada `butir` daftar.
- `bawaan` harus sah menurut entrinya sendiri, dan diperiksa saat skema diperiksa (bawaan di luar batas atau salah jenis menolak skema, bukan props). Bawaan `objek` dan `daftar` diselesaikan melalui entrinya, sehingga bawaan kunci anak ikut diterapkan (`bawaan: {}` pada objek mengisi seluruh anaknya yang ber-`bawaan`).
- Kunci props yang tidak dikenal (pada akar atau objek ber-`tambahan: false`) ditolak dengan jalur kuncinya; bila ada kunci skema yang mirip (jarak sunting `<= 2`), pesan menyarankannya.

### Props hasil

Props hasil memuat kunci yang dideklarasikan **dalam urutan skema**, lalu kunci tambahan (bila `tambahan: true`) dalam urutan masukan. Urutan kanonik ini membuat dua props yang setara secara nilai menghasilkan teks JSON yang sama, sehingga kunci cache segmen stabil terhadap urutan kunci di `--props`. Hasilnya salinan baru: masukan tidak berubah dan tidak berbagi referensi.

## Memeriksa tanpa render

```text
bun run props periksa <props.json> [--skema <berkas>] [--json] [--out hasil.json]
```

Memakai validator yang sama dengan `render.mjs`, tanpa browser. Skema bawaan: `props.skema.json` di folder `props.json`. `--json` mencetak `{ sah, tahap, skema, galat[], diterapkan[], props }` ke stdout; `--out` menulis props dengan nilai bawaan diterapkan, hanya bila sah. Kode keluar `0` bila sah dan `2` bila props, skema, atau argumen tidak sah.

Contoh keluaran galat (juga dipakai `render.mjs`, dengan awalan `render.mjs:`):

```text
props.mjs: props tidak sah menurut skema templates/contoh-dasar/props.skema.json, 3 galat:
  - subjudul: harus teks, diterima angka 3
  - warnaAksen: harus warna #rgb atau #rrggbb, diterima "merah"
  - judull: kunci tak dikenal (maksudnya "judul"?)
```

Jalur kunci memakai `a.b` untuk objek dan `a[2].b` untuk butir daftar; `daftar[]` menandai galat pada skema butir.

## Perilaku di render.mjs

| Keadaan | Hasil |
| --- | --- |
| Tanpa berkas skema | Tidak ada yang berubah: props, pesan, kunci cache, dan byte MP4 sama dengan sebelum fitur ini |
| Skema dan props sah | Props hasil dipakai; satu baris `props: skema <berkas> dipakai (N nilai bawaan diterapkan: ...)` di stderr |
| Props tak sah atau skema tak sah | Kode keluar `2`, semua galat dicetak (paling banyak 25 baris) dengan jalur kunci; **tidak ada Chromium, ffmpeg, atau berkas keluaran** |
| `--still` | Divalidasi dengan cara yang sama |
| `?props=` saat pratinjau di browser | Tidak divalidasi (hanya `render.mjs` dan `props periksa`) |

Validasi berjalan setelah props dibaca dan sebelum browser dicari, jadi props tak sah selalu keluar `2` walau `--browser` salah atau Chromium tidak ada.

**Kunci cache segmen** memakai props **setelah** nilai bawaan diterapkan (teks JSON props hasil masuk kunci global, [cli.md](cli.md#cache-segmen)). Akibatnya props `{}` dan props eksplisit yang setara dengan bawaan skema, dalam urutan kunci apa pun, memakai entri cache yang sama; nilai berbeda membatalkannya. Tidak ada perubahan di `render-cache.mjs` dan `SKEMA_CACHE` tidak dinaikkan: kunci tanpa skema persis seperti sebelumnya.

## Skema contoh

| Templat | Skema | Catatan |
| --- | --- | --- |
| `templates/contoh-dasar/props.skema.json` | `judul` (teks 1-60), `subjudul` (teks maks 90), `warnaAksen` (warna) | Bawaan sama dengan bawaan di kode komposisi, jadi render tanpa props tidak berubah |
| `templates/transisi-galeri/props.skema.json` | `profil` (`standar`, `lansia`, `anak`, `kurangiGerak`), `hud` (boolean) | `tambahan: true` karena preset `bun run konsep -- preset` menambahkan kunci lain ke props yang sama |

Skema bawaan lain tidak perlu dibuat untuk memakai fitur ini; skema tiap komposisi proyek ditulis di repo proyek.

## Batasan

- Hanya bentuk data yang diperiksa; skema tidak mengeksekusi apa pun dan tidak membaca berkas yang disebut props.
- Belum ada jenis `aset` yang memeriksa rujukan ke `aset.json` (dapat menyusul), pola teks (regex), nilai gabungan (`oneOf`), atau ketergantungan antarkunci.
- Skema tidak menggantikan validator khusus (`timeline periksa`, `aset periksa`, `sop`, `narasi`): props yang dihasilkan alat itu tetap diperiksa alatnya, dan skema hanya menjaga bentuk di pintu `render.mjs`.
- Komposisi tidak otomatis tahu skemanya; bawaan skema hanya sampai ke komposisi lewat props hasil.

## Uji

`scripts/uji-props-skema.mjs` (`bun run uji:props-skema`, ikut `bun run uji`, sekitar 10 detik): validator tiap jenis dan batasnya, jalur kunci bersarang, bawaan bersarang, urutan kunci kanonik, masukan tidak berubah, `__proto__`, skema tak sah; semua `templates/*/props.skema.json` sah dan props templatnya lolos; CLI `props periksa`; `render.mjs` keluar `2` dengan jalur kunci tanpa meluncurkan Chromium (peluncur palsu penghitung, video dan `--still`); `--still` dengan bawaan md5 sama dengan `--still` berprops eksplisit setara (dengan dan tanpa skema); MP4 tanpa skema byte-identik dengan MP4 ber-skema yang bawaannya sama; dan kunci cache memakai props setelah bawaan.

Bukti bahwa tanpa skema hasil tidak berubah (dijalankan sekali saat implementasi, bukan bagian uji): komposisi tanpa skema dirender dengan `render.mjs` dari `origin/main` dan dari cabang ini (`--cache-segmen --paralel 2`): MP4 byte-identik, stderr sama (selain waktu), dan nama entri cache (kunci) sama; `contoh-dasar` (`--props {}`) dan `transisi-galeri` (frame 612-650, props berkunci tambahan) yang kini bersekema juga byte-identik dengan hasil kode lama.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: skema props bertipe (F8/08, #127, KP-124): jenis entri, kunci wajib, bawaan, dan kunci tak dikenal, validasi fail-closed di `render.mjs` sebelum Chromium (juga `--still`), `--skema-props`, `bun run props periksa`, hubungan dengan kunci cache segmen, skema contoh, dan batasan.
