# Aset templat gaya-galeri

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Baseline pencatatan aset: templat galeri gaya visual tidak memuat aset pihak ketiga (F10/04, #172).`

Catatan sumber dan lisensi setiap aset pihak ketiga yang dipakai templat ini (AGENTS.md §Lisensi dan Aset).

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| - | - | - | - |

Templat ini tidak memuat aset pihak ketiga. Setiap kartu digambar dari token gaya bawaan awvd (`data/gaya-visual.json`, karya asli repo ini) lewat `Gaya.dariData` dan `Gaya.variabelCss`; titik halftone dibuat prosedural oleh `scripts/gaya.js`. Tidak ada gambar, foto, logo, atau model gambar. Teks adalah label fiktif tanpa merek atau data nyata. Font diambil dari font sistem lewat `font-family` bernama lokal dan tidak didistribusikan.

Props (`props.json`) dibuat oleh `bun run gaya-visual -- terapkan --semua --out templates/gaya-galeri/props.json`: `galeri` (larik token gaya) dan, bila diminta, `kurangiGerak`. Uji `scripts/uji-gaya-visual.mjs` memastikan `props.json` sinkron dengan data bawaan. Durasi 90 frame pada 30 fps (3 detik), 1280x720.

## Changelog

### 2026-12-06 - v1.0.0

- Baseline: tidak ada aset pihak ketiga.
