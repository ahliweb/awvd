# Aset templat tokoh-contoh

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Baseline pencatatan aset templat tokoh-contoh: satu tokoh geometris karya asli repo (F10/03, #171, KP-139).`

Catatan sumber dan lisensi setiap aset pihak ketiga yang dipakai templat ini (AGENTS.md §Lisensi dan Aset).

| Aset | Sumber | Lisensi | Tanggal |
| --- | --- | --- | --- |
| Tokoh "Bidak" (bentuk SVG di `index.html`) | Karya asli repo awvd, digambar sendiri | Lisensi repo awvd | 2026-12-06 |

Templat ini tidak memuat aset pihak ketiga. **Tokoh "Bidak" adalah karya asli repo ini**, dibuat pada 2026-12-06: kapsul oranye sebagai badan, kepala bulat kuning, lengan dan kaki berupa garis berujung bulat, serta wajah yang digambar `Tokoh.wajah` dari data emosi. Seluruhnya bentuk geometris dasar (`rect`, `circle`, `ellipse`, `path`) tanpa tiruan karakter, maskot, atau merek mana pun, termasuk maskot pihak ketiga. Nama "Bidak" hanya label contoh. Teks label adalah nama pose dan emosi (data fiktif). Font memakai font sistem lewat `font-family: system-ui, ...` dan tidak didistribusikan. Tidak ada gambar, logo, audio, atau karya pihak ketiga.

Tokoh ini hanya contoh generik untuk dokumentasi dan uji (AGENTS.md aturan 11). Tokoh produksi dibawa repo proyek; lihat [docs/tokoh.md](../../docs/tokoh.md#membawa-tokoh-sendiri).

Props (`props.json`): `kurangiGerak` (`true`: tanpa napas idle, kedip, antisipasi, dan overshoot; pose dan emosi berganti langsung di frame yang sama). Panjang video 240 frame (8 detik pada 30 fps): berdiri dan netral (frame 0), melambai dan senang (48), berpikir dan bingung (98), kaget (148), bersorak dan bangga (196). Gerak tidak berkedip cepat dan tidak ada perpindahan besar, sehingga aman fotosensitif.

## Changelog

### 2026-12-06 - v1.0.0

- Baseline: tokoh "Bidak" karya asli repo; tidak ada aset pihak ketiga (F10/03, #171).
