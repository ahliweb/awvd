# Aset templat aset-contoh

## Metadata

- Version: `v1.1.1`
- Last updated: `2026-12-06`
- Changeset: `Header aset-props.js memuat pengecualian lint NET001 (URL pada kredit atribusi adalah data, #113); daftar aset tidak berubah. Sebelumnya: Komposisi kini memakai helper runtime aset (logo, ikon, kreditAset, pasangGambar) dan membawa aset-props.js (salinan keluaran aset-props.json); daftar aset tidak berubah.`

Catatan sumber dan lisensi setiap aset yang dipakai templat ini (AGENTS.md §Lisensi dan Aset). Sumber kebenarannya adalah [aset.json](aset.json); tabel ini diperiksa uji (`bun run uji:aset`) agar memuat setiap `id` di manifest.

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| `logo-contoh` (`aset/logo-contoh.svg`) | Buatan Proyek awvd (logo fiktif "Contoh Karya") | MILIK-SENDIRI | 2026-11-07 |
| `ikon-centang` (`aset/ikon-centang.svg`) | Buatan Proyek awvd | CC0-1.0 | 2026-11-07 |

Tidak ada aset pihak ketiga. Logo "Contoh Karya" adalah merek fiktif dan tidak mewakili organisasi nyata. Font diambil dari font sistem lewat `font-family: system-ui, ...` dan tidak didistribusikan. Teks pada komposisi adalah data fiktif buatan sendiri.

`aset-props.js` adalah salinan `aset-props.json` hasil `bun run aset periksa templates/aset-contoh/aset.json` (props bawaan agar templat dapat dirender tanpa `--props-file`); bila manifest berubah, salin ulang isi keluarannya (uji menolak salinan yang basi). Isinya memuat URL sumber dan lisensi sebagai data, bukan sumber yang dimuat. Jangan menyertakannya pada `--komposisi`.

Jalankan `bun run aset periksa templates/aset-contoh/aset.json --komposisi templates/aset-contoh/index.html` untuk memvalidasi manifest dan menghasilkan `aset-props.json`, `atribusi.txt`, dan `font-face.css`.

## Changelog

### 2026-12-06 - v1.1.1

- Header `aset-props.js` memuat komentar `awvd-lint-izin NET001` agar `bun run lint-komposisi` tidak menandai tautan sumber dan lisensi pada teks atribusi (data, bukan permintaan jaringan); isi data tidak berubah.

### 2026-11-07 - v1.1.0

- Komposisi memakai helper runtime aset; ditambahkan `aset-props.js`.

### 2026-11-07 - v1.0.0

- Templat baru: logo dan ikon SVG buatan sendiri, manifest `aset.json`, dan komposisi `index.html`.
