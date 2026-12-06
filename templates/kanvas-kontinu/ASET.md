# Aset templat kanvas-kontinu

## Metadata

- Version: `v1.0.1`
- Last updated: `2026-12-06`
- Changeset: `Catatan: templat menyatakan defineVideo({ subFrame: true }) untuk motion blur --blur-gerak (F9/08, #157); keluaran tanpa flag tidak berubah. Sebelumnya: Baseline pencatatan aset.`

Catatan sumber dan lisensi setiap aset pihak ketiga yang dipakai templat ini (AGENTS.md §Lisensi dan Aset).

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| - | - | - | - |

Templat ini tidak memuat aset pihak ketiga. Semua panel adalah bentuk CSS dan SVG buatan sendiri; teks adalah label umum dan data fiktif (angka 12.847, enam batang grafik, tiga simpul diagram). Font memakai font sistem lewat `font-family: system-ui, ...` dan tidak didistribusikan. Tidak ada gambar, logo, merek, atau karya pihak ketiga.

Props (`props.json`): `kurangiGerak` (`true`: kamera potong lalu tahan tanpa pan kontinu) dan `getar` (piksel layar; 0 mematikan getar). Panjang video 660 frame (22 detik pada 30 fps); kamera tiba di panel pada frame 0, 180, 360, dan 540. Templat menyatakan `defineVideo({ subFrame: true })` (semua gerak kontinu dari frame), sehingga boleh dirender dengan `--blur-gerak N` (motion blur sub-frame, `docs/cli.md`); tanpa flag itu keluarannya tidak berubah.

## Changelog

### 2026-12-06 - v1.0.1

- Catatan `subFrame: true` untuk `--blur-gerak` (F9/08, #157). Tidak ada aset baru.

### 2026-12-06 - v1.0.0

- Baseline: tidak ada aset pihak ketiga.
