# Kamera kanvas kontinu

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru: modul scripts/kamera.js (window.Kamera) dan templat kanvas-kontinu (F8/03, #122, KP-119).`

Referensi modul `scripts/kamera.js`, yang menyediakan `window.Kamera`: kamera dunia 2D yang bergerak kontinu melintasi satu kanvas besar dari ketukan ke ketukan ("satu pengambilan", tanpa potong), dihitung seluruhnya dari nomor frame. Modul dimuat setelah `runtime.js` ([api-runtime.md](api-runtime.md)) dan memakai `keyframe`, `kurvaMonoton`, `benihDidih`, dan `acak` dari sana. Contoh utuh ada di `templates/kanvas-kontinu/`. Aturan determinisme: [arsitektur.md](arsitektur.md#aturan-determinisme).

Rancangan asli repo ini. Gagasan umumnya (kamera tunggal yang berpindah antar-ketukan di kanvas besar) hanya ide; tidak ada kode, nama, atau angka proyek lain yang dipakai.

## Model

Dunia adalah bidang piksel 2D (y ke bawah). Keadaan kamera: `{ x, y, zoom, rot }`.

- `(x, y)` = titik dunia yang tepat di pusat bingkai.
- `zoom > 0` (1 = piksel dunia sama dengan piksel layar).
- `rot` = derajat searah jarum jam di sekitar pusat bingkai.

Posisi layar sebuah titik dunia `p`: `layar = pusat bingkai + getar + R(rot) * zoom * (p - (x, y))`. Lapisan dunia (satu `div` berisi semua panel) diberi `transform-origin: 0 0` dan `transform` dari `Kamera.jalur`; panel-panel diletakkan dengan `left`/`top` di koordinat dunia.

```mermaid
flowchart LR
    T[titik kunci<br/>pada, x, y, zoom, rot] --> J[Kamera.jalur frame]
    J --> S[keadaan + transform CSS]
    G[Kamera.getar<br/>benihDidih + acak] -->|gx, gy| J
    K[kurangiGerak] -->|potong lalu tahan| J
    S --> D[lapisan dunia]
    B[Kamera.bingkaiKe kotak] --> T
    P[Kamera.periksaLaju] -.->|peringatan| T
```

## API

| Fungsi | Isi |
| --- | --- |
| `jalur(frame, titik, { lebar, tinggi, fps, mulus, kurangiGerak, profil, getar })` | Keadaan kamera di frame itu: `{ x, y, zoom, rot, lebar, tinggi, gx, gy, transform, transformOrigin, kurangiGerak }`. `titik` = `[{ pada, x, y, zoom = 1, rot = 0, easing }]`, `pada` naik tegas; kamera tepat di titik pada frame `pada`, ditahan di ujung sebelum titik pertama dan sesudah titik terakhir. Tanpa `mulus`: `keyframe` dengan easing per segmen (bawaan `masukKeluarCubic`, `easing` titik i berlaku untuk segmen i ke i+1), kamera berhenti di tiap titik. `mulus: true`: `kurvaMonoton` melewati semua titik tanpa patah kecepatan (cocok untuk lintasan panjang tanpa jeda). Zoom diinterpolasi di ruang log supaya terasa seragam. `getar: { besar, kunci, fpsGetar, langkah }` menambah getar (butuh `fps`). |
| `keLayar(keadaan, { x, y })` | Titik dunia menjadi piksel layar. |
| `keDunia(keadaan, { x, y })` | Piksel layar menjadi titik dunia; kebalikan tepat `keLayar` (galat di bawah 1e-9, rotasi dan getar ikut). |
| `bingkaiKe({ x, y, w, h }, { lebar, tinggi, margin = 0, rot = 0 })` | Keadaan yang memusatkan kotak dunia dan memuatnya utuh dengan `margin` piksel layar di tiap sisi (zoom = rasio terkecil; dengan `rot` kotak diukur sebagai selubung terputarnya). Pakai untuk menghitung titik kunci tiap panel. |
| `getar(frame, { kunci, besar, fps, fpsGetar = 12, langkah = 0.5, kurangiGerak })` | Getar layar `{ x, y }` ber-seed: seed dari `benihDidih(kunci, frame, { fps, fpsDidih: fpsGetar })`, dua nilai dari `acak(seed)` dikali `besar` (piksel layar), dibulatkan ke kelipatan `langkah`. Tetap dalam satu kelompok didih, berganti antar-kelompok, murni (urutan panggilan tak berpengaruh). Nol bila `besar = 0` atau `kurangiGerak`. |
| `periksaLaju(titik, { lebar, tinggi, fps, mulus })` | `{ ok, peringatan[], segmen[], ambang }`; periksa tiap segmen terhadap ambang laju (lihat di bawah). `puncakPan` per segmen (dicuplik per frame) hanya informasi. |
| `ambang` | `{ zoomPerDetik: 0.15, panLebarPerDetik: 0.25, rotDerajatPerDetik: 20 }`. |

Pemakaian ringkas:

```js
const b = Kamera.bingkaiKe({ x: 250, y: 240, w: 900, h: 520 }, { lebar: 1280, tinggi: 720, margin: 60 });
const titik = [{ pada: 0, x: b.x, y: b.y, zoom: b.zoom }, { pada: 120, x: 1700, y: 580, zoom: b.zoom }];
// di render(frame):
const s = Kamera.jalur(frame, titik, { lebar: 1280, tinggi: 720, fps: 30, kurangiGerak: props.kurangiGerak === true });
dunia.style.transformOrigin = s.transformOrigin;
dunia.style.transform = s.transform;
```

Untuk jeda di sebuah panel, tulis dua titik dengan keadaan sama (`pada` tiba dan `pada` berangkat). Ada tiga galat yang paling sering: titik tidak naik tegas, `zoom <= 0`, dan memakai `getar` tanpa `fps`; semuanya melempar galat berawalan `Kamera.<fungsi>:`.

## Laju dan ambang peringatan

`periksaLaju` menghitung rata-rata per segmen (seperti `Transisi.kamera`):

- zoom: `|zoom akhir - zoom awal| / detik` di atas 0,15 (15 %/detik) diperingatkan;
- pan: jarak dunia kali zoom rata-rata, dibagi lebar bingkai dan detik, di atas 0,25 (25 % lebar/detik) diperingatkan. Berbeda dari `Transisi.kamera` (hanya sumbu x), jarak dihitung dua sumbu;
- rotasi: di atas 20 derajat/detik diperingatkan (angka baru, keputusan desain KP-119).

Angka zoom dan pan sama dengan peringatan `Transisi.kamera` di `scripts/transisi.js`; nilainya disalin (modul mandiri) dan `scripts/uji-kamera.mjs` memeriksa keduanya memberi putusan yang sama di sekitar ambang. Ambang ini keputusan desain, bukan standar; lihat [aksesibilitas.md](aksesibilitas.md). Peringatan tidak menghentikan render; templat `kanvas-kontinu` sendiri menolak dimuat bila jalurnya melewati ambang (kecuali `kurangiGerak`), supaya suntingan yang membuat gerak terlalu cepat langsung ketahuan.

## Aksesibilitas

Gerak kamera yang besar, terus-menerus, dan menutupi seluruh bingkai adalah pemicu gangguan vestibular (mual, pusing) bagi sebagian penonton. Pedoman:

- **`kurangiGerak`** (opsi `kurangiGerak: true` atau `profil: "kurangiGerak"` pada `jalur`; di templat, props `kurangiGerak`): perpindahan kamera menjadi **potong lalu tahan**. Tiap titik berlaku sejak frame `pada`-nya sampai titik berikutnya tiba, tanpa pan, zoom, atau rotasi kontinu, dan getar mati. Potong jatuh tepat di frame tiba sehingga konten tetap berganti pada ketukan yang sama.
- Pertahankan laju di bawah ambang, beri jeda tinggal di tiap panel, dan jangan menggabungkan pan, zoom, dan rotasi cepat sekaligus.
- Getar kecil (beberapa piksel, 12 Hz) sudah cukup; getar besar dan rotasi adalah gerak yang paling memicu. Getar bukan kilatan, tetapi tetap mati pada `kurangiGerak`.
- Ini praktik terbaik, bukan klaim kepatuhan WCAG 2.3.3. Keputusan di KP-119.

Baris peta fitur di [aksesibilitas.md](aksesibilitas.md) menyusul dari orchestrator.

## Hubungan dengan fitur kamera lain

| Fitur | Untuk apa | Beda dengan `Kamera` |
| --- | --- | --- |
| `kenBurns` (runtime) | Pan dan zoom satu gambar diam di dalam wadah `overflow:hidden`, nilai persentase | Satu gambar, satu gerakan; tidak ada dunia berpanel, titik kunci banyak, rotasi, atau getar |
| `Transisi.kamera` / `Transisi.paralaks` | Gerak kamera pendek sebagai bagian transisi antar-adegan, `dari` ke `ke` dengan peringatan laju | Dua keadaan dan satu easing; adegan tetap terpisah. `Kamera` satu lintasan banyak titik di satu dunia tanpa adegan |
| `kameraSasaran` (`templates/panduan-langkah/`) | Zoom dan pan ke kotak sorotan pada layar tangkapan di templat panduan langkah | Khusus templat itu dan tidak diubah; konsepnya sepadan dengan `bingkaiKe` + `jalur`, tetapi `Kamera` dapat dipakai di komposisi apa pun |

Pilih `Kamera` bila seluruh video adalah satu pengambilan di kanvas besar; pilih transisi bila adegan terpisah.

## Templat `templates/kanvas-kontinu/`

Satu kanvas 4500 x 1100 piksel dunia berisi empat panel fiktif (angka, grafik, diagram, penutup). Kamera tiba di panel pada frame 0, 180, 360, dan 540 (tinggal 60 frame, perjalanan 120 frame; total 660 frame, 22 detik pada 30 fps, 1280 x 720). Tiap panel punya balok sasaran berwarna solid tepat di pusatnya, sehingga piksel pusat bingkai pada frame tiba berwarna sasaran (jangkar uji). Di tiap batas ada satu elemen "jembatan" yang separuh di panel kiri dan separuh di panel kanan: ia terlihat di kedua bingkai, jadi mata mengikutinya ke ketukan berikutnya, dan warnanya warna sasaran berikutnya. Props: `kurangiGerak` (boolean) dan `getar` (piksel layar, 0 mati). Render:

```bash
bun run render templates/kanvas-kontinu/index.html --props-file templates/kanvas-kontinu/props.json --out out/kanvas.mp4
```

## Uji

`bun run uji:kamera` (`scripts/uji-kamera.mjs`, sekitar 4 detik, ikut `bun run uji`): kebalikan `keLayar`/`keDunia` dalam 1e-9, `bingkaiKe` memusatkan dan memuat kotak, `jalur` tepat di titik kunci (dua mode), `periksaLaju` menandai pan, zoom, dan rotasi terlalu cepat serta selaras dengan `Transisi.kamera`, `kurangiGerak` tanpa frame antara, getar ber-seed dan terkuantisasi, validasi argumen, dua still templat identik md5, dan piksel pusat bingkai di frame ketukan berwarna sasaran.

## Batas

Kamera 3D, motion blur, dan penggantian `kameraSasaran` di `panduan-langkah` di luar cakupan.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: model kamera, API `window.Kamera`, ambang laju, aksesibilitas (`kurangiGerak`), hubungan dengan `kenBurns`, `Transisi.kamera`, dan `kameraSasaran`, templat `kanvas-kontinu`, dan uji.
