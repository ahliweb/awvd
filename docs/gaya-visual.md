# Gaya visual sebagai data tervalidasi

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru (F10/04, #172, KP-140): skema gaya visual, validator fail-closed scripts/gaya-visual.js, enam gaya bawaan di data/gaya-visual.json, CLI bun run gaya-visual (daftar, periksa, terapkan), Gaya.dariData dan Gaya.variabelCss, templat gaya-galeri.`

Palet, tipografi, gerak, kamera, tekstur, dan suara sebuah video dinyatakan sebagai **data**, bukan prosa, dan divalidasi sebelum dipakai. Agent atau penulis yang membuat video di repo proyek tidak perlu memutuskan palet dan tipografi dari nol setiap kali: ia memilih satu gaya bawaan (atau menulis gaya proyeknya dengan skema yang sama), menyuntikkannya lewat `--props-file`, dan komposisi membacanya lewat `window.Gaya`. Fitur ini **opt-in**: komposisi yang tidak memakainya tidak berubah. Keputusan desainnya ada di [log-keputusan.md](log-keputusan.md) (KP-140).

```mermaid
flowchart LR
    D[data/gaya-visual.json<br/>atau gaya.json proyek] --> V[scripts/gaya-visual.js<br/>validator fail-closed]
    RT[runtime.js<br/>kontras, periksaPalet, easing] --> V
    V -->|bun run gaya-visual -- terapkan| P[props.json<br/>token beku]
    P -->|render.mjs --props-file| K[komposisi<br/>window.videoProps.gaya]
    K -->|Gaya.dariData| T[token beku]
    T -->|Gaya.variabelCss| C[CSS custom property --gaya-*]
    T --> E[efek window.Gaya<br/>halftone, kertas, guratan]
```

## Skema (versi 1)

Berkas gaya adalah satu objek gaya, atau `{ "versi": 1, "gaya": [ ... ] }` (kunci `catatan` boleh ada). Kunci yang tidak dikenal ditolak di setiap tingkat, supaya salah ketik tidak diam-diam diabaikan.

| Kunci | Isi | Aturan validasi |
| --- | --- | --- |
| `id`, `nama` | pengenal (huruf kecil, angka, `-`; 2 sampai 32 karakter) dan nama tampilan | `id` unik dalam satu berkas |
| `uraian`, `jenisVideo` | opsional: kalimat singkat dan 1 sampai 6 jenis video | jenis video harus ada di `data/jenis-video.json` |
| `palet` | `latar`, `permukaan`, `teks`, `teksRedup`, `aksen` (warna `#rrggbb`) dan `kategorikal` (3 sampai 8 warna) | `teks` dan `teksRedup` berkontras >= **4,5:1** terhadap `latar` dan `permukaan` (WCAG 1.4.3); `aksen` >= 3:1 terhadap `latar` (WCAG 1.4.11); `kategorikal` lolos `periksaPalet` pada penglihatan normal dan simulasi protanopia, deuteranopia, tritanopia (selisih warna minimal 10, kontras >= 3:1 terhadap `latar`) |
| `tipografi` | peran `judul` dan `isi` (wajib), `keterangan` (opsional); tiap peran `{ keluarga[], bobot, skala }` | `keluarga` hanya nama font lokal atau kata generik (`sans-serif`, `serif`, `monospace`, `system-ui`, ...); URL, jalur, berkas, kutip, dan nama `http` ditolak; `bobot` kelipatan 100 (100 sampai 900); `skala` 1 sampai 4 (pengali di atas ukuran minimum `ukuranTeks()`, tidak boleh mengecil) |
| `gerak` | `easing`, `masukFrame`, `keluarFrame`, `padaDua` | `easing` salah satu nama `easing.*` di runtime; durasi bilangan bulat 1 sampai 90 frame; `padaDua` boolean |
| `kamera` | `zoomPerDetik`, `panLebarPerDetik`, `rotDerajatPerDetik` | tidak melebihi ambang peringatan `window.Kamera` (0,15; 0,25; 20); uji menjaga kesamaannya dengan `Kamera.ambang` |
| `tekstur` | opsional `halftone { jarak, sudut, maksRasio }`, `kertas { mode, kekuatan }`, `guratan { tebal, serabut, didihFps }` | batas numerik tiap parameter; `mode` `bintik` atau `serat`; tekstur hanya diterapkan komposisi, dan tunduk pada profil audiens dan `kurangiGerak` (lihat di bawah) |
| `suara` | opsional `bpmMin`, `bpmMax`, `sfx[]` | BPM 40 sampai 200 dan `bpmMin <= bpmMax`; `sfx` dari jenis di `scripts/sfx.js` (`klik`, `pop`, `whoosh`, `thump`, `ding`, `kertas`, `ketik`) |

Rumus kontras, uji palet, dan daftar easing **tidak diduplikasi**: validator memakai `kontras`, `periksaPalet`, dan `easing` dari [runtime.js](api-runtime.md). Ambang kamera dan daftar jenis sfx disalin sebagai konstanta (modul harus jalan di browser) dan dijaga sama oleh uji.

## Gaya bawaan

`data/gaya-visual.json` memuat enam gaya generik karya asli awvd, masing-masing dipetakan ke jenis video awvd dan lolos validator. Nama, palet, dan angka dirumuskan sendiri; tidak ada katalog atau teks pihak ketiga. Angka gerak, tekstur, dan suara adalah titik awal (keputusan desain), bukan temuan riset.

| `id` | Jenis video | Ciri |
| --- | --- | --- |
| `kelas-terang` | edukasi, panduan | krem hangat, gerak lembut dan lambat, tanpa tekstur dekoratif |
| `panduan-ringkas` | panduan, internal | abu terang bersih, gerak tegas dan singkat |
| `data-gelap` | data, dokumenter | biru-hitam, lima warna kategorikal terang, tanpa hiasan |
| `promo-berani` | promo, produk, sosial | ungu tua, kontras tinggi, masuk cepat dengan sedikit mantul, halftone |
| `formal-sidang` | formal, psa, internal | putih kebiruan, judul berkait, nyaris tanpa gerak |
| `kolase-hangat` | kreatif, sosial | kertas krem, halftone, serat, guratan mendidih, gerak pada-dua |

Gaya edukasi tidak memakai tekstur dekoratif, sejalan dengan [visual-audiens.md](visual-audiens.md#efek-dekoratif). Repo proyek boleh menyimpan berkas gaya sendiri (objek tunggal atau `{ versi, gaya }`) dengan skema yang sama; `periksa` dan `terapkan` menerimanya.

## CLI

```bash
bun run gaya-visual -- daftar [--berkas gaya.json] [--json]
bun run gaya-visual -- periksa <gaya.json> [--json]
bun run gaya-visual -- terapkan <id|gaya.json> [--props props.json] [--kurangi-gerak] [--out hasil.json]
bun run gaya-visual -- terapkan --semua [--props props.json] [--kurangi-gerak] [--out hasil.json]
```

- `daftar`: id, nama, dan jenis video gaya bawaan (atau gaya di `--berkas`).
- `periksa`: memvalidasi berkas dan mencetak semua galat dengan jalurnya (mis. `palet.teks: kontras terhadap latar 3.0:1, minimal 4.5:1`).
- `terapkan`: menulis JSON props untuk `render.mjs --props-file`: props dasar (`--props`) ditambah kunci `gaya` berisi token beku, atau dengan `--semua` kunci `galeri` berisi semua gaya bawaan. Keluaran **deterministik** (urutan kunci kanonik, 2 spasi, baris akhir): dua jalan menghasilkan byte yang sama. Props dasar yang sudah memuat `gaya` atau `galeri` ditolak. `--kurangi-gerak` memakai token tanpa gerak (lihat di bawah) dan menambah `kurangiGerak: true`.
- Kode keluar: `0` sah, `2` tidak sah (gaya, props, id tak dikenal, atau argumen), `1` berkas tak terbaca. Hanya `--out` yang ditulis.

Contoh: `bun run gaya-visual -- terapkan data-gelap --props props.json --out props-gaya.json`, lalu `bun run render komposisi.html --out out/video.mp4 --props-file props-gaya.json`.

## Browser: `Gaya.dariData` dan `Gaya.variabelCss`

Muat `runtime.js`, `gaya.js`, lalu `gaya-visual.js`:

```html
<script src="scripts/runtime.js"></script>
<script src="scripts/gaya.js"></script>
<script src="scripts/gaya-visual.js"></script>
<script>
  const t = Gaya.dariData(window.videoProps.gaya, { kurangiGerak: window.videoProps.kurangiGerak === true });
  document.getElementById("layar").style.cssText = Gaya.variabelCss(t).replace(/\n/g, " ");
</script>
```

- `Gaya.dariData(gaya, { kurangiGerak })` memvalidasi dengan aturan di atas dan mengembalikan **token beku** (salinan dalam; masukan tidak dibekukan). Data tidak sah melempar `Error` yang memuat semua galat. Dengan `kurangiGerak: true` token memakai `gerak.padaDua = false`, kamera 0, dan `didihFps = 0`.
- `Gaya.variabelCss(token)` menghasilkan deklarasi `--gaya-latar`, `--gaya-permukaan`, `--gaya-teks`, `--gaya-teks-redup`, `--gaya-aksen`, `--gaya-kat-1..n`, `--gaya-font-<peran>`, `--gaya-bobot-<peran>`, `--gaya-skala-<peran>`, `--gaya-masuk-frame`, dan `--gaya-keluar-frame`, urutan tetap, satu per baris.
- Perubahan di `scripts/gaya.js` bersifat **aditif** dan hanya mendelegasikan ke `window.GayaVisual`: fungsi lama (`halftone`, `kertas`, `potongKertas`, `pita`, `guratan`, `didih`, `pasang`) tidak berubah dan tidak memerlukan `gaya-visual.js`. Rincian efeknya ada di [gaya-prosedural.md](gaya-prosedural.md).
- Token menyatakan parameter, bukan menerapkannya: komposisi yang memutuskan memakai `halftone`, `kertas`, dan `guratan` sesuai token, dan wajib mematikan tekstur untuk profil audiens yang menuntutnya ([visual-audiens.md](visual-audiens.md)).

Templat [`templates/gaya-galeri/`](../templates/gaya-galeri/) menampilkan setiap gaya bawaan sebagai kartu (props `galeri` dari `terapkan --semua`); `props.json`-nya dijaga sinkron dengan data bawaan oleh uji.

## Batasan

- Lisensi dan asal: skema dan isi bawaan karya asli awvd. Konsep "gaya sebagai data" dibaca dari ide umum riset rujukan; katalog dan prompt gaya pihak lain (berlisensi non-komersial) tidak dipakai.
- Validator menjamin kontras dan keterbedaan warna palet, **bukan** bahwa gaya "bagus" atau cocok untuk audiens tertentu; ukur dengan penonton.
- Font hanya diperiksa sebagai nama lokal; ketersediaan font di mesin render tidak diperiksa (render memakai font sistem, lihat [cli.md](cli.md#jaringan-dan-font)).
- Integrasi `konsep.json` ke gaya (memilih gaya otomatis dari jenis video) belum ada; `jenisVideo` pada gaya hanya petunjuk.
- Uji: `bun run uji:gaya-visual` (di bawah 60 detik).

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: skema gaya visual, validator, enam gaya bawaan, CLI `gaya-visual`, `Gaya.dariData` dan `Gaya.variabelCss`, templat `gaya-galeri` (F10/04, #172, KP-140).
