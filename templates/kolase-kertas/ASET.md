# Aset templat kolase-kertas

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Baseline pencatatan aset: templat kolase kertas tidak memuat aset pihak ketiga (F8/02, #121).`

Catatan sumber dan lisensi setiap aset pihak ketiga yang dipakai templat ini (AGENTS.md §Lisensi dan Aset).

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| - | - | - | - |

Templat ini tidak memuat aset pihak ketiga. Semua bentuk (potongan kertas, titik dan garis halftone, pita, guratan, tekstur) dibuat prosedural oleh `scripts/gaya.js` dari seed bilangan bulat tetap; tidak ada gambar, foto, atau model gambar. Teks adalah label fiktif ("Pasar Pagi", "tiga hal singkat") tanpa merek atau data nyata. Font diambil dari font sistem lewat `font-family: system-ui, ...` dan tidak didistribusikan.

Props (`props.json`): `kurangiGerak` (`true`: semua elemen di posisi akhir, tanpa didih dan tanpa gerak pada-dua) dan `tanpaFilter` (`true`: tanpa tekstur kertas dan bayangan; hanya untuk mengukur biaya filter, lihat [docs/gaya-prosedural.md](../../docs/gaya-prosedural.md#batasan)). Durasi 120 frame pada 30 fps (4 detik), 1280x720.

## Changelog

### 2026-12-06 - v1.0.0

- Baseline: tidak ada aset pihak ketiga.
