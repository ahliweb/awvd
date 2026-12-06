# Gaya prosedural: halftone, kertas, guratan

## Metadata

- Version: `v1.1.0`
- Last updated: `2026-12-06`
- Changeset: `Penunjuk ke gaya-visual.md: parameter gaya (tekstur halftone, kertas, guratan) kini juga bisa datang dari token gaya visual tervalidasi lewat Gaya.dariData dan Gaya.variabelCss (F10/04, #172, KP-140). Sebelumnya: dokumen baru (F8/02, KP-118).`

Referensi modul `scripts/gaya.js`, yang menyediakan `window.Gaya`: gaya editorial kolase kertas (titik halftone, tekstur kertas, tepi kertas sobek, pita lancip, guratan kuas) yang dibuat secara prosedural, ber-seed, dan murni, tanpa model gambar, tanpa pustaka gambar, dan tanpa dependensi. Contoh pemakaian utuh ada di `templates/kolase-kertas/`. Gerak stop-motion dan guratan "mendidih" memakai `tahan` dan `benihDidih` dari runtime ([api-runtime.md](api-runtime.md)).

```mermaid
flowchart LR
    RT[runtime.js<br/>tahan, benihDidih] --> D[Gaya.didih<br/>seed per kelompok didih]
    D --> G[Gaya.guratan, pita, potongKertas]
    H[Gaya.halftone, kertas] --> S[string SVG murni]
    G --> S
    S --> P[Gaya.pasang atau innerHTML<br/>di komposisi]
    KG[kurangiGerak] -.->|seed diam| D
```

## Pemakaian

Muat setelah `runtime.js`: `<script src="../../scripts/runtime.js"></script><script src="../../scripts/gaya.js"></script>`. Semua fungsi **murni**: keluaran hanya bergantung pada argumen; tidak ada `Date.now`, `Math.random`, timer, CSS animation, maupun akses DOM (kecuali `pasang`). Acak memakai hash bilangan bulat per titik (mulberry32, domain publik, atribusi sama dengan `runtime.js`), jadi nilai satu titik tidak bergantung pada urutan pemanggilan. Hasilnya string SVG yang ditempel ke elemen `<svg>` di komposisi (`elemen.innerHTML = ...` atau `Gaya.pasang(elemen, svg)`). Elemen dan atribut SVG yang dipakai hanya dari daftar izin `scripts/aset-svg.js` (uji memeriksanya dengan `periksaSvg` dan `bersihkanSvg`).

| Fungsi | Isi dan kontrak |
| --- | --- |
| `titikHalftone({ lebar, tinggi, jarak = 12, sudut = 45, nilai = 1, maksR, jitter = 0, seed = 1 })` | Larik `{ x, y, r, v }` pada kisi berputar `sudut` derajat dengan jarak antar-pusat `jarak`. `nilai` adalah angka 0..1 atau fungsi `(x, y) => 0..1` (dijepit ke 0..1). Radius `r = maksR * sqrt(v)` (bawaan `maksR = 0,62 * jarak`), jadi **luas titik sebanding dengan nilai** dan radius monoton tak turun terhadap nilai. Titik berradius di bawah 0,2 px dibuang (`nilai` 0 tidak menggambar). `jitter` (pecahan dari `jarak`) menggeser titik ber-seed. |
| `halftone({ ...titikHalftone, bentuk = "titik" \| "garis", warna = "#222222", id })` | String SVG `<g fill=warna>`. `titik`: satu `<circle>` per titik. `garis`: satu `<path>` per baris kisi, tebal garis sebanding nilai (tebal penuh `2 * maksR`), cocok untuk gaya cetak garis. |
| `kertas({ lebar, tinggi, seed = 1, mode = "bintik" \| "serat", frekuensi, oktaf = 3, warna = "#3b2f1e", kekuatan = 0.12, id = "kertas" })` | Tekstur kertas lewat `feTurbulence` (fractalNoise) dengan **seed bilangan bulat tetap** (seed pecahan melempar galat). `bintik`: noda halus berwarna `warna` beralfa `kekuatan * derau` (bawaan `frekuensi` 0,8). `serat`: derau menjadi relief `feDiffuseLighting`, bagian gelapnya jadi alfa, frekuensi y 20 kali x sehingga serat memanjang (bawaan 0,04). Mengembalikan `<defs><filter>` dan `<rect>` berfilter seluas `lebar` x `tinggi`; letakkan di atas elemen lain. Biaya render: lihat [Batasan](#batasan). |
| `potongKertas({ lebar, tinggi, x = 0, y = 0, poligon, seed = 1, gerigi = 4, langkah = 16, warna = "#f4ead5", keyline = "#ffffff", lebarKeyline = 6, bayangan = {}, id = "potong" })` | `{ d, titik, svg }`. Keliling (persegi panjang, atau `poligon` berupa larik `{ x, y }` bebas arah) dipecah tiap sekitar `langkah` px; tiap titik digeser tegak lurus tepi sejauh `+-gerigi` (titik ke-i memakai `acak(seed, i)`, stabil terhadap urutan). `svg`: keyline (kontur tebal `2 * lebarKeyline` berwarna `keyline`, `null` untuk tanpa), bayangan lembut `feDropShadow` (`bayangan: { dx = 4, dy = 6, blur = 6, opasitas = 0.35, warna }`, `false` untuk tanpa), lalu kertas berwarna `warna`. `d` dipakai ulang untuk `clipPath` (isi halftone di dalam potongan). |
| `pita({ titik: [{ x, y }, ...], lebarAwal = 0, lebarMaks, lebarAkhir = 0, puncak = 0.35, langkah = 12, getar = 0, seed = 1, warna })` | `{ d, tengah, kiri, kanan, panjang, svg }`. Pita lancip sepanjang kurva Catmull-Rom (kardinal, tegangan 0,5) yang melewati semua `titik` (minimal 2). Tebal naik mulus dari `lebarAwal` di ujung awal ke `lebarMaks` di posisi relatif `puncak`, lalu turun ke `lebarAkhir`. **Jarak tepi kiri-kanan di kedua ujung persis `lebarAwal` dan `lebarAkhir`**, juga dengan `getar` (getar tepi dikalikan `sin(pi * t)`, nol di ujung). `lebarMaks` bawaan `max(lebarAwal, lebarAkhir, 1)`. Semua titik berimpit melempar galat. |
| `guratan({ dari, ke \| titik, tebal = 14, kekasaran = 0.4 * tebal, serabut = 6, seed = 1, warna = "#222222", opasitas = 0.9 })` | `{ d, svg }`. Guratan kuas: badan pita lancip (tebal awal 0,3, maks 1, akhir 0,12 kali `tebal`) di sepanjang kurva yang sedikit melengkung (titik tengah digeser ber-seed hingga `kekasaran`; atau beri `titik` sendiri), ditambah `serabut` garis tipis sejajar yang berhenti sebelum ujung. Berubah hanya bila `seed` berubah. |
| `didih(kunci, frame, { fps, fpsDidih = 12, kurangiGerak = false })` | Seed uint32 untuk `seed` fungsi di atas: pembungkus `benihDidih` runtime (konstan dalam satu kelompok didih `floor(frame * fpsDidih / fps)`, berbeda antar-kelompok dan antar-`kunci`). Dengan `kurangiGerak: true` selalu seed kelompok pertama (**tekstur diam**). Melempar galat bila `runtime.js` belum dimuat. |
| `pasang(elemen, svg)` | Satu-satunya helper yang menyentuh DOM: `elemen.innerHTML = svg`. |

Argumen divalidasi dan melempar galat berawalan `gaya.js:`: warna wajib `#rgb` atau `#rrggbb`, `id` wajib huruf diikuti huruf, angka, `_`, atau `-`, `seed` wajib bilangan bulat, ukuran positif. Nilai yang ditulis ke atribut SVG hanya berasal dari angka terhingga atau string yang sudah lolos pola itu, sehingga data props tak tepercaya tidak bisa menyisipkan markup.

## Pola kolase kertas

```js
const seedGaris = Gaya.didih("garis-bawah", frame, { fps: ctx.fps, fpsDidih: 10, kurangiGerak: props.kurangiGerak });
const f = props.kurangiGerak ? ctx.durationInFrames - 1 : tahan(frame, 2); // gerak "pada dua"
const kertas1 = Gaya.potongKertas({ lebar: 560, tinggi: 380, seed: 11, warna: "#f2a65a" });
const titik   = Gaya.halftone({ lebar: 560, tinggi: 380, jarak: 14, nilai: (x, y) => 1 - y / 380, warna: "#c4621f" });
// isi halftone dipotong bentuk kertas: <clipPath><path d="${kertas1.d}"/></clipPath>
```

- **Satu warna latar datar**, potongan kertas sebagai blok warna, aksen (pita, guratan) sedikit; tekstur kertas satu lapisan di atas semuanya.
- **Pada dua dan didih:** gerak potongan memakai `tahan(frame, 2)`; guratan mendidih dengan seed dari `Gaya.didih` (di templat 10 kelompok per detik). Tepi kertas tidak mendidih (kertas fisik tidak bergoyang), hanya guratan.
- **Lapisan tekstur dipasang sekali**, di elemen `<svg>` sendiri di luar yang di-`innerHTML` ulang tiap frame (lihat Batasan).
- **Gotcha:** `id` filter (`kertas`, `potong-b`, dst.) tidak boleh sama dengan `id` elemen lain di halaman. Di templat, `id="tekstur"` pada elemen `<svg>` bertabrakan dengan filter `tekstur` dan seluruh lapisan tampil hitam; elemennya sekarang `lapis-tekstur`. Beri `id` berbeda bila memakai beberapa potongan atau tekstur.

`templates/kolase-kertas/` (data fiktif, tanpa aset pihak ketiga; 1280x720, 30 fps, 120 frame) memakai semuanya. Props: `kurangiGerak` (`true`: semua elemen di posisi akhir, tanpa didih dan tanpa gerak pada-dua, sehingga frame mana pun identik) dan `tanpaFilter` (`true`: tanpa tekstur kertas dan bayangan; hanya untuk mengukur biaya filter). Contoh: `bun run render templates/kolase-kertas/index.html --out out/kolase.mp4`.

## Aksesibilitas dan efek dekoratif

- `kurangiGerak` mematikan didih (seed tetap) dan, di templat, gerak pada-dua; modul sendiri tidak membaca preferensi apa pun, komposisi yang meneruskan flag-nya ke `didih`.
- Tekstur kertas, halftone, dan guratan bergoyang tergolong efek dekoratif: ikuti tabel di [visual-audiens.md](visual-audiens.md#efek-dekoratif) (mati untuk edukasi, panduan, data, dan formal).
- Tekstur kertas menaikkan bitrate walaupun statis (lihat Batasan); halftone halus berkontras tinggi dengan tebal garis di bawah 2 px terkena batas ketajaman chroma 4:2:0 ([visual-audiens.md](visual-audiens.md#ketajaman-dan-encode)).

## Gaya visual sebagai data

Parameter efek di atas (`jarak`, `sudut`, `maksR`, mode dan `kekuatan` kertas, `tebal` dan `serabut` guratan, laju didih) juga dapat berasal dari **token gaya visual** yang divalidasi: `Gaya.dariData(gaya)` mengembalikan token beku, dan `Gaya.variabelCss(token)` menghasilkan CSS custom property. Keduanya aditif (fungsi di atas tidak berubah) dan memerlukan `scripts/gaya-visual.js`. Skema, gaya bawaan, dan CLI ada di [gaya-visual.md](gaya-visual.md).

## Batasan

**Biaya render filter (terukur lokal, 2026-12-06; bukan janji untuk mesin lain).** `feTurbulence` dan `feDiffuseLighting` dihitung Chromium di CPU per bidang filter. Pada templat `kolase-kertas` (1280x720, `--paralel 1`, 60 frame pertama, dua lapisan tekstur seluas layar ditambah `feDropShadow` tiga potongan; dua kali ukur per kondisi, lewat `ci-lokal`):

| Kondisi | Waktu render 60 frame | Per frame | MP4 |
| --- | --- | --- | --- |
| `tanpaFilter: true` (tanpa tekstur dan bayangan) | 3,1 dan 3,4 detik | sekitar 0,054 detik | 0,39 MB |
| Bawaan, tekstur di lapisan `<svg>` terpisah yang dipasang sekali | 6,0 dan 6,3 detik | sekitar 0,10 detik | 1,49 MB |
| Tekstur di `<svg>` yang di-`innerHTML` ulang tiap frame (varian awal) | 7,3 dan 7,9 detik | sekitar 0,13 detik | 1,49 MB |

Jadi filter di templat ini menambah sekitar 0,05 detik per frame (hampir menggandakan waktu per frame) dan menaikkan ukuran MP4 sekitar 3,8 kali pada CRF bawaan walaupun derau statis; memasang lapisan tekstur sekali menghemat sekitar 20 persen waktu dibandingkan membangunnya ulang tiap frame. Angka `tanpaFilter` juga menghilangkan bayangan, sehingga biaya tekstur dan bayangan tidak terpisah. Saran: satu atau dua lapisan tekstur saja, jangan menumpuk banyak `feTurbulence` seluas layar, kecilkan `lebar`/`tinggi` lapisan bila hanya perlu menutup sebagian layar, dan ukur di mesin target dengan props `tanpaFilter`.

- Derau `feTurbulence` dihitung Chromium dari seed integer; hasil piksel diuji identik antar-render di mesin yang sama (dua still md5 identik), tetapi tidak diuji antar-versi atau antar-platform Chromium.
- Bukan simulasi cat air atau kuas fisik: guratan adalah pita ber-seed dengan serabut garis tipis. WebGL, p5.brush, foto halftone dari model gambar, dan generasi daring tidak dipakai (KP-109).
- Fungsi membangun string, bukan DOM: ribuan titik halftone per frame mahal; hitung sekali di luar `render` bila tidak berubah per frame (seperti templat).
- `kertas` dan `potongKertas` bergantung pada `id` unik; tabrakan id tidak dideteksi.
- Tidak ada pemeriksaan otomatis bahwa efek ini mati untuk jenis video edukasi (lihat [visual-audiens.md](visual-audiens.md#efek-dekoratif)).

## Sumber

Karya asli awvd (F8/02, KP-118). Konsep gaya kolase kertas dan guratan dibaca dari ide umum dua proyek rujukan berlisensi MIT yang hanya dibaca pada tingkat ide ([riset-rujukan-eksternal.md](riset-rujukan-eksternal.md)); tidak ada kode yang disalin, dan p5.js (LGPL-2.1) tidak dipakai. Catmull-Rom kardinal dan halftone kisi berputar adalah teknik publik; mulberry32 oleh Tommy Ettinger (2017, domain publik). Uji di `scripts/uji-gaya.mjs` (`bun run uji:gaya`): kemurnian dan seed, radius halftone monoton, lebar ujung pita, didih konstan per kelompok, `kurangiGerak` tanpa didih, seed `feTurbulence` bilangan bulat, keluaran lolos daftar izin SVG, validasi argumen, dan dua still templat md5 identik.

## Changelog

### 2026-12-06 - v1.1.0

- Penunjuk ke [gaya-visual.md](gaya-visual.md): `Gaya.dariData` dan `Gaya.variabelCss` (aditif; F10/04, #172, KP-140).

### 2026-12-06 - v1.0.0

- Dokumen baru: modul `scripts/gaya.js` (`window.Gaya`), templat `templates/kolase-kertas/`, aturan didih dan `kurangiGerak`, serta hasil ukur biaya render filter (F8/02, #121, KP-118).
