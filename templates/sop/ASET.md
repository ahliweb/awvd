# Aset templat sop

## Metadata

- Version: `v1.0.1`
- Last updated: `2026-12-06`
- Changeset: `Contoh sop.json kini berstatus draf tanpa nomor dan tanggal efektif; tidak ada aset pihak ketiga baru.`

Catatan sumber dan lisensi setiap aset pihak ketiga yang dipakai templat ini (AGENTS.md §Lisensi dan Aset).

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| - | - | - | - |

Templat ini tidak memuat aset pihak ketiga. Font diambil dari font sistem lewat `font-family`, dan tidak didistribusikan. Tidak ada logo: kolom logo pada `sop.json` (`identitas.logo`) dikosongkan. `sop.json` memakai data fiktif buatan sendiri ("Dinas Contoh Kabupaten Fiktif", status `draf` tanpa nomor dan tanggal efektif, layanan fiktif); tidak ada data pribadi nyata. `props.json` adalah keluaran `scripts/sop.mjs` dari `sop.json` dan dijaga sinkron oleh uji (`bun run uji:sop`).

Regulasi nasional pada contoh (PermenPAN-RB 35/2012, UU 25/2009) hanya dirujuk lewat judul dan nomornya sebagai dasar hukum contoh.

## Changelog

### 2026-12-06 - v1.0.1

- Contoh `sop.json` berstatus draf (tanpa nomor dan tanggal efektif; satu nilai waktu usulan); `props.json` dibuat ulang. Tidak ada aset pihak ketiga.

### 2026-11-07 - v1.0.0

- Baseline: tidak ada aset pihak ketiga.
