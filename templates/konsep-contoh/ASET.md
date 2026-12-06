# Aset templat konsep-contoh

## Metadata

- Version: `v1.2.0`
- Last updated: `2026-12-06`
- Changeset: `Menambahkan perlakuan.json, fakta.json, dan naskah.json (contoh fiktif artefak opsional, #173); tetap tanpa aset pihak ketiga. Sebelumnya: Menambahkan visual-spec.json (contoh fiktif skema alur broll-ringkas, #153).`

Catatan sumber dan lisensi setiap aset pihak ketiga yang dipakai templat ini (AGENTS.md §Lisensi dan Aset).

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| - | - | - | - |

Templat ini hanya berisi `konsep.json`, `brief.md`, `visual-spec.json` (contoh skema alur `broll-ringkas`, divalidasi `bun run konsep -- periksa-spec`), serta `perlakuan.json`, `fakta.json`, dan `naskah.json` (contoh artefak opsional, divalidasi `bun run konsep -- perlakuan periksa` dan `-- fakta periksa --naskah`; `konsep.json` sengaja tidak merujuknya agar `brief.md` tetap sama) berdata fiktif buatan sendiri (peran, tujuan, dan audiens karangan); tidak ada aset pihak ketiga. `brief.md` dihasilkan oleh `bun run konsep -- brief konsep.json --out brief.md` dan diuji agar tidak basi.

## Changelog

### 2026-12-06 - v1.2.0

- Menambahkan `perlakuan.json`, `fakta.json`, dan `naskah.json` (contoh fiktif perlakuan dan lembar fakta, #173). Tidak ada aset pihak ketiga.

### 2026-12-06 - v1.1.0

- Menambahkan `visual-spec.json` (contoh fiktif untuk alur `broll-ringkas`, #153). Tidak ada aset pihak ketiga.

### 2026-11-07 - v1.0.2

- `konsep.json` memuat `kurangiGerak: false`; `brief.md` dihasilkan ulang (bagian Transisi dan gerak). Tidak ada aset pihak ketiga.

### 2026-11-07 - v1.0.1

- `konsep.json` memuat `audiens.profil: ["umum"]`; `brief.md` dihasilkan ulang (profil audiens, rujukan cps Netflix Indonesia). Tidak ada aset pihak ketiga.

### 2026-11-07 - v1.0.0

- Baseline: tidak ada aset pihak ketiga.
