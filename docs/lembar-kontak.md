# Lembar kontak (`bun run lembar`)

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru: lembar kontak, banyak frame dalam satu PNG dari satu sesi browser (F7/02, #114): pemilih frame, tata letak, manifest, kesamaan piksel dengan --still, kode keluar, batas.`

`bun run lembar` menangkap banyak frame satu komposisi dalam **satu sesi Chromium** dan menyusunnya menjadi satu PNG beserta manifest JSON. Gunanya meninjau jalannya gerak, atau beberapa frame di sekitar transisi, dengan satu perintah: `render.mjs --still` hanya memberi satu frame per panggilan dan meluncurkan satu proses Chromium setiap kali. Setiap sel lembar **identik piksel** dengan `--still` frame yang sama pada ukuran yang sama (dibuktikan `bun run uji:lembar`).

## Pemakaian

```bash
bun run lembar templates/contoh-dasar/index.html --out lembar.png --rata 8
bun run lembar komposisi.html --out transisi.png --sekitar 245:3 --kolom 7 --lebar-sel 240
bun run lembar komposisi.html --out gerak.png --rentang 0:120:10 --props-file props.json
```

Pilih **tepat satu** pemilih frame:

| Pilihan | Arti |
| --- | --- |
| `--frame a,b,c` | Daftar frame; urutan dipertahankan (frame berulang boleh). |
| `--rentang a:b[:langkah]` | Frame `a` sampai `b` inklusif; langkah bawaan 1. |
| `--rata N` | `N` frame merata, termasuk frame pertama (0) dan terakhir; `N >= 2` dan tidak melebihi jumlah frame. |
| `--sekitar F[:k[:langkah]]` | Frame `F` dan `k` frame di kiri dan kanannya berjarak `langkah` (bawaan `k = 2`, langkah 1). Frame yang jatuh di luar `0..durasi-1` **dibuang**; `F` sendiri harus sah. |

Opsi lain:

| Pilihan | Bawaan | Arti |
| --- | --- | --- |
| `--out F` | wajib | PNG lembar. Folder tujuan dibuat bila belum ada. |
| `--manifest F` | `--out` dengan ekstensi `.json` | Manifest JSON. |
| `--kolom N` | `min(jumlah sel, 4)` | Jumlah kolom; baris = `ceil(sel / kolom)`. Sel kosong di baris terakhir berwarna hitam. |
| `--lebar-sel PX` | `min(320, lebar komposisi)` | Lebar tiap sel; tinggi mengikuti rasio komposisi. Tidak boleh melebihi lebar komposisi. |
| `--props JSON` / `--props-file F` | `{}` | Props komposisi, sama dengan `render.mjs`. |
| `--browser PATH`, `--izinkan-jaringan` | - | Sama dengan `render.mjs` (jaringan diblokir secara bawaan). |

Maksimal 200 sel. Kode keluar: `0` sukses; `1` galat (browser, komposisi, ffmpeg); `2` argumen tidak sah atau frame di luar rentang komposisi, **tanpa berkas keluaran**; `3` ada permintaan jaringan yang diblokir (daftar URL dicetak), tanpa berkas keluaran.

## Cara kerja

```mermaid
flowchart LR
    S[bukaSesi<br/>satu Chromium] --> H[hangatkan<br/>frame pertama]
    H --> A[ambil tiap frame<br/>PNG skala 1]
    A --> P{lebar-sel<br/>< lebar komposisi?}
    P -->|ya| K[perkecil ffmpeg<br/>lanczos, sama dengan --skala]
    P -->|tidak| T
    K --> T[ffmpeg tile<br/>tanpa drawtext]
    T --> O[lembar.png + lembar.json<br/>ditulis atomik]
```

- Sesi, pemblokiran jaringan, dan pemuatan font memakai `bukaSesi` dari `scripts/render-sesi.mjs` (jalur yang sama dengan renderer).
- **Pemanasan** dua frame (dibuang) dilakukan sekali di frame terpilih pertama, seperti `--still`; tangkapan berurutan sesudahnya terbukti identik dengan `--still` tiap frame, juga di sekitar transisi (`transisi-galeri` frame 243 sampai 247, tempat efek awal-dingin Chromium teramati).
- **Skala**: komposisi ditangkap pada skala 1 lalu diperkecil dengan filter yang sama dengan `--skala` (`filterPerkecil`: lanczos, pembulatan akurat). Ukuran sel = `round(lebar * s) x round(tinggi * s)` dengan `s = lebar-sel / lebar komposisi`; jadi `render.mjs --still N --skala <s>` menghasilkan piksel yang sama.
- **Penyusunan** dengan filter `tile` ffmpeg (tanpa jarak antar sel). Tidak ada `drawtext`, sehingga hasil tidak bergantung font sistem; label teks tidak digambar di lembar, keterangan frame dan detik ada di manifest. Parameter PNG dikunci (`-compression_level 9`, `bitexact`, tanpa metadata), jadi lembar dan manifest **byte-identik** antar-jalan untuk masukan yang sama.
- PNG dan manifest ditulis lewat berkas sementara lalu di-rename; kegagalan tidak meninggalkan berkas parsial.

## Manifest

```json
{
  "versi": 1,
  "komposisi": "index.html",
  "lebarKomposisi": 1280, "tinggiKomposisi": 720, "fps": 30, "durasiFrame": 180,
  "kolom": 3, "baris": 3, "lebarSel": 320, "tinggiSel": 180, "lebar": 960, "tinggi": 540,
  "sel": [
    { "indeks": 0, "frame": 0, "detik": 0, "x": 0, "y": 0, "lebar": 320, "tinggi": 180 }
  ]
}
```

`detik = frame / fps` (dibulatkan enam desimal); `x`, `y`, `lebar`, `tinggi` adalah posisi dan ukuran sel dalam piksel lembar, dihitung dari kiri atas, baris demi baris.

## Batasan

- Satu komposisi dan satu set props per lembar; membandingkan varian props belum didukung (jalankan dua lembar).
- Tidak ada label tergambar; baca manifest untuk memetakan sel ke frame.
- Lembar sangat besar (banyak sel pada `--lebar-sel` besar) memakan memori PNG dan waktu encode; mulailah dengan `--lebar-sel` 240 sampai 320.
- Uji dan kesamaan piksel hanya dibuktikan pada Linux x64 dengan Chromium dan ffmpeg lokal, seperti renderer.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: `bun run lembar` (#114, KP-111).
