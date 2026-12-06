# Batasan yang diketahui

## Metadata

- Version: `v1.16.0`
- Last updated: `2026-12-07`
- Changeset: `Batasan renderer: start dingin di bawah beban dan sumber daya yang dimuat tertunda (#189, KP-145). Sebelumnya: Batasan motion blur sub-frame `--blur-gerak`: biaya render sekitar N kali (terukur), hanya mp4 dan komposisi ber-subFrame, rata-rata di ruang sRGB, frame pecahan di tepi rentang, helper tangga dan bilangan bulat (F9/08, #157). Sebelumnya: Batasan format keluaran: WebM beralfa, urutan PNG, dan GIF (F9/07, #156).`

Batasan lintas fitur. Batasan khusus tiap fitur ada di dokumen fiturnya (lihat bagian akhir).

## Renderer dan keluaran

- Determinisme `--skala` di atas 1 (clip.scale) diuji pada contoh-dasar saja (tiga render, 30 frame, dua kali percobaan, skala 1,5 dan 2, tanpa selisih); tidak ada uji otomatis dan jaminannya lebih lemah daripada skala 1 dan di bawah 1.
- Kecepatan render dibatasi tangkapan layar Chromium (sekitar 90-95% waktu per frame; sekitar 21 fps per proses pada mesin pengembangan, komposisi contoh). Paralelisasi dilakukan antar segmen (satu proses Chromium per segmen, `--paralel N`), bukan antar frame; percepatan tidak linear karena CPU dibagi dengan ffmpeg dan Chromium lain. Segmentasi punya biaya tetap (sekitar 30% pada klip panjang dengan 1 pekerja, dibanding renderer serial lama), jadi klip pendek (kurang dari sekitar 100 frame) tidak mendapat untung. Angka bergantung mesin dan beban; memori puncak per proses Chromium belum diukur, dan tangkapan identik antar proses baru dibuktikan pada satu mesin dengan satu versi Chromium (GPU, driver, atau versi lain belum diuji); lihat [cli.md](cli.md#render-paralel-dan-segmen).
- `--tangkap jpeg` (draf pratinjau) lossy dan mengubah semua piksel dibanding PNG; jangan untuk rilis. Pemanasan 2 frame menetapkan satu perilaku tangkapan di semua mode. Chromium diluncurkan dengan `--disable-partial-raster` ([cli.md](cli.md#render-paralel-dan-segmen)) supaya piksel frame tidak bergantung riwayat tangkapan; frame yang peka (mis. `transisi-galeri`) dapat berbeda hingga sekitar 25 piksel (selisih maks 5/255) dibanding renderer sebelum flag itu, dan MP4 lama berubah byte satu kali. Independensi diukur dan diuji pada `contoh-dasar` dan `transisi-galeri` di Chromium 159; komposisi lain atau versi Chromium lain belum diukur, dan `bun run uji:independensi-frame` dapat dijalankan terhadap Chromium yang dipakai.
- Cache segmen (`--cache-segmen`, [cli.md](cli.md#cache-segmen)): opt-in; hanya segmen video-saja (audio, subtitle, dan kenyaringan selalu diproses ulang di tahap akhir). Kebenarannya bersandar pada determinisme komposisi: masukan yang lolos dari kunci (sumber acak atau waktu di komposisi, keadaan luar yang tak lewat berkas lokal) membuat segmen basi terpakai. Kunci memuat versi Chromium, ffmpeg, libx264, font sistem, platform, dan `TZ`/`LANG`, jadi cache tidak dimaksudkan untuk dibagi lintas mesin (kesamaan piksel lintas GPU atau driver belum diuji) dan hit hilang bila salah satunya berubah (mis. pembaruan paket font). Halaman dengan `iframe`, `video`, `audio`, `object`, `embed`, Web Worker, atau berkas yang berubah selama render tidak disimpan ke cache (selalu dirender ulang), dan komposisi `http(s)` mematikan cache. Pemeriksaan berkas bergantung pada ukuran dan mtime (nanodetik) untuk mendeteksi perubahan selama render; sistem berkas dengan mtime kasar dapat luput dari perubahan dalam rentang yang sangat singkat. Belum diuji pada komposisi klip tertanam nyata berukuran besar (hash ribuan frame klip per render ulang menambah waktu verifikasi). Tidak ada pembersihan selain `--cache-maks` (pangkas LRU).
- Motion blur sub-frame (`--blur-gerak N`, [cli.md](cli.md#motion-blur-sub-frame)): opt-in. (1) Biaya: N tangkapan dan render per frame, jadi waktu render naik mendekati N kali untuk komposisi yang didominasi tangkapan; terukur pada `templates/kanvas-kontinu` (1280x720, 40 frame, satu pekerja, mesin pengembangan): 2,3 detik tanpa blur, 5,9 detik N=4, 10,4 detik N=8 (kurang dari N kali karena pemanasan, encode, dan peluncuran Chromium tetap sekali). `--paralel` dan cache segmen tetap bekerja (segmen blur punya kunci sendiri). (2) Hanya `--format mp4` dan komposisi yang menyatakan `subFrame: true`; webm, png, gif, dan `--still` ditolak (kode 2): alfa tidak dirata-ratakan benar tanpa pra-kali, dan webm/gif dirender serial. (3) Perata-rataan di ruang sRGB (gamma), bukan cahaya linear, dan bobot rata (rana kotak): jejak benda terang di latar gelap sedikit lebih gelap daripada rana fisik; N kecil pada gerak cepat tampak sebagai gema bertingkat (N-1 langkah antar-sampel = `kecepatan x rana / N`), jadi pilih N sehingga langkah itu beberapa piksel saja. (4) Frame pecahan dapat sedikit negatif di frame 0 dan melewati `durationInFrames - 1` di frame terakhir (sampai 0,5 frame); komposisi yang mengindeks larik atau berkas dengan frame harus membulatkannya. (5) `tahan`, `benihDidih`, dan klip tertanam bersifat tangga atau bilangan bulat pada frame pecahan ([api-runtime.md](api-runtime.md#frame-pecahan-subframe)); blur klip video sumber tidak dipalsukan. (6) Tidak ada blur per objek atau berbasis vektor gerak; benda yang bergerak lebih cepat daripada tepi gambar yang dilindungi interval rana tetap bisa tampak tersendat.
- **Determinisme `--still` dan segmen pada start dingin di bawah beban berlaku untuk komposisi yang memuat semua sumber dayanya sejak awal.** Chromium menggambar di thread terpisah dan memuat sumber daya secara asinkron; yang ditunggu renderer sebelum tangkapan hanya font (`@font-face`) dan `<img>` (dimuat dan didekode). Sumber daya lain yang baru dipakai di dalam `render()` (`background-image` CSS, `<video>`, `fetch`, gambar di `<canvas>` atau Lottie) dapat belum siap saat tangkapan pertama sebuah frame, sehingga `--still` di frame itu pada mesin berbeban (render lain berjalan paralel) kadang berbeda antar start dingin. Pada templat repo ini tidak teramati selisih (120 start dingin di bawah beban pada `transisi-galeri`, frame tengah peralihan `tumpuk`, tanpa beda); selisih hanya terukur pada fixture dengan gambar yang baru dibuat di frame target sebelum perbaikan #189 (20 dari 160 start dingin berbeda, 0 dari 160 sesudahnya). Mitigasi: pra-muat sumber daya di luar `render()`, dan untuk frame yang harus tepat bandingkan hash dua kali `--still` ([cli.md](cli.md#jaringan-dan-font)).
- Hanya Linux yang diuji.
- Elemen `<video>` di DOM tidak di-seek per frame. Untuk video di dalam video pakai fitur klip tertanam ([video-tertanam-audio.md](video-tertanam-audio.md): frame diekstrak ke cache lalu digambar per nomor frame); untuk gambar diam pakai `<img>` atau `<canvas>`.
- Keluaran bawaan H.264 (MP4); `--format` menambah WebM VP9 beralfa, urutan PNG, dan GIF ([cli.md](cli.md#format-keluaran)). Tidak ada ProRes, HDR, atau alfa di MP4. Batasan format tambahan: (1) `webm` dan `gif` dirender serial oleh satu pekerja (tanpa segmen paralel dan tanpa cache segmen), jadi lebih lambat dari mp4 untuk klip panjang; hanya `png` dan `mp4` yang paralel. (2) Dukungan alfa VP9 bergantung penampil dan penyunting dan tidak diuji di repo ini (yang diuji: tag AlphaMode dan piksel terdekode lewat ffmpeg); bila penampil tak mendukung, pakai urutan PNG. `ffprobe` dengan dekoder bawaan melapor `yuv420p` untuk webm beralfa; alfa terlihat lewat tag `ALPHA_MODE` atau dekoder libvpx. (3) Tangkapan transparan memakai antialias teks abu-abu (tanpa subpiksel) dan alfa terkuantisasi VP9 (konversi RGB ke YUV 4:2:0 melemahkan tepi tajam 1 px; piksel opak bergeser hingga beberapa nilai terhadap PNG). (4) GIF dibatasi 256 warna per berkas, jeda 1/100 detik (fps di atas 50 tidak cocok), latar selalu opak, dan ukuran berkas bisa jauh lebih besar dari webm. (5) Determinisme per byte webm dan gif diuji pada ffmpeg dan libvpx terpasang di mesin ini; versi ffmpeg lain dapat menghasilkan byte berbeda walau gambarnya sama (sama seperti MP4 dan x264).
- Hanya SDR BT.709; tidak ada HDR atau ruang warna lain. Normalisasi kenyaringan memakai `loudnorm` linear; bila mode linear tidak dapat dicapai tanpa melewati batas true peak, ffmpeg beralih ke mode dinamis, dan hasil ukur bisa menyimpang dari target (periksa laporan `kenyaringan:`). Hasil dikodekan AAC setelah normalisasi, jadi true peak akhir dapat berbeda sedikit.
- Tidak ada akses jaringan saat render: semua permintaan selain `file:`, `data:`, `about:`, `blob:` diblokir dan menggagalkan render (kode keluar `3`; [cli.md](cli.md#jaringan-dan-font)). Font web, CDN, dan gambar jarak jauh harus diunduh manual dan dimasukkan sebagai aset lokal ([aset.md](aset.md)); `--izinkan-jaringan` hanya untuk pratinjau.
- Resolusi dasar diambil dari `width`/`height` komposisi; ubah ukuran akhir dengan `--skala`. `--skala` di atas 1 membuat raster tajam pada ukuran akhir tetapi keluaran ikut membesar; `--skala` di bawah 1 menangkap pada skala 1 lalu memperkecil lewat `ffmpeg` (deterministik; waktu render sama dengan skala 1, bukan lebih cepat); supersampling (render lebih besar lalu diperkecil ke ukuran keluaran) belum didukung renderer. Garis berwarna 1 px melemah pada 4:2:0 (pakai >= 2 px); lihat [visual-audiens.md](visual-audiens.md#ketajaman-dan-encode).

## Batasan di dokumen lain

| Fitur | Batasan |
| --- | --- |
| Klip tertanam | [video-tertanam-audio.md](video-tertanam-audio.md#batasan) |
| Konsep dan preset | [konsep-jenis-alur.md](konsep-jenis-alur.md#batasan-konsep) |
| Pemeriksaan mutu | [pemeriksaan-mutu.md](pemeriksaan-mutu.md#batasan) |
| Kilatan fotosensitif | [pemeriksaan-mutu.md](pemeriksaan-mutu.md#kilatan-fotosensitif) |
| Transisi dan animasi | [transisi-animasi.md](transisi-animasi.md#keterbatasan-dan-hal-yang-belum-terverifikasi) |
| SOP | [sop.md](sop.md#keputusan-desain-bukan-aturan-regulasi) |
| Visual dan audiens (ukuran teks, palet buta warna, profil, efek) | [visual-audiens.md](visual-audiens.md#kesenjangan) |
| Aset (gambar, logo, ikon, SVG, font, audio) | [aset.md](aset.md#batasan) |
| Narasi dan caption sinkron (estimasi timing, mesin suara, TTS dan ASR lokal opsional) | [narasi-caption.md](narasi-caption.md#batasan) |
| Deteksi ketukan musik (hanya sinyal sintetis yang diuji, tempo tetap) | [ketukan.md](ketukan.md#batasan) |
| Timeline deklaratif (`timeline.json`, validator; render menyusul) | [timeline.md](timeline.md#batasan) |
| Mempelajari gaya video dan kutipan wajar | [pelajari-reaction.md](pelajari-reaction.md#batasan) |
| Segmentasi latar lokal (hanya Linux x64; bukti hanya sintetis; ORT opsional) | [segmentasi-latar.md](segmentasi-latar.md#batas-bukti) dan [bagian ini](#segmentasi-latar-lokal) |
| Citra render referensi Docker (MP4 kontainer tidak dijamin identik dengan luar kontainer; bukti satu komposisi, linux/amd64) | [docker.md](docker.md#batasan) |
| Gaya prosedural (biaya render filter `feTurbulence` dan bayangan, bitrate tekstur, gotcha `id` filter) | [gaya-prosedural.md](gaya-prosedural.md#batasan) |

## Segmentasi latar lokal

Modul `scripts/segmentasi-lib.js` ([segmentasi-latar.md](segmentasi-latar.md#modul-segmentasi-libjs)) bersifat opsional dan dipakai efek klip `hapusLatar` ([olah-klip.md](olah-klip.md#skema-efek), #89).

- **Hanya Linux x64** yang diuji dan dijamin. macOS, Windows, dan ARM tidak diuji (paket `onnxruntime-node` memuat biner untuk platform itu, tetapi awvd tidak menjalankannya di sana).
- **Bukan dependensi.** `onnxruntime-node` dan bobot model tidak dibundel dan tidak ada di `package.json`: pemakai memasangnya sendiri (`AWVD_ORT`, `AWVD_MODEL_DIR`). Tanpa itu fitur gagal tertutup (kode keluar 1, tanpa keluaran); CI tidak memasangnya sehingga uji inferensi nyata hanya jalan secara lokal.
- **Bukti hanya sintetis.** Uji dan angka di repo memakai bingkai sintetis pada satu mesin dan satu versi ORT (1.31.1). Determinisme antar-run, antar-proses, dan antar-jumlah thread (1, 4, bawaan) terbukti di sana; antar-CPU (AVX2 vs AVX-512), antar-versi ORT, antar-OS, dan model int8 atau fp16 belum diuji. **Kualitas mask pada orang nyata (tepi rambut, tangan, banyak orang, cahaya buruk, kedip antar-bingkai) belum diukur**; manfaat EMA pada footage nyata belum dibuktikan.
- Mask bergantung pada urutan bingkai (EMA): tidak dapat dihitung paralel antar-bingkai dalam satu klip; ekstraksi berjalan di CPU dan berurutan (MODNet 512x288 sekitar 70 ms per frame pada satu mesin 20 inti), jadi klip panjang berarti ekstraksi panjang, sekali, lalu di-cache.
- `hapusLatar` membutuhkan `AWVD_ORT` dan bobot yang cocok sha256 **juga pada cache hit** (kunci cache memuat sha256 bobot dan versi ORT); tanpa itu manifest ditolak sebelum ffprobe (kode keluar 1 atau 2). Cache hit sendiri tidak memanggil model.
- Mask sementara `mask.gray` memakai `lebar x tinggi` byte per frame di folder kerja (klip 1920x1080, 10 detik, 30 fps: sekitar 622 MB) dan dihapus setelah ekstraksi. Mask dihitung pada frame ukuran klip (maksimal 8192 per sisi dan 16 juta piksel); frame PNG RGBA jauh lebih besar daripada JPEG.
- `halus` hanya feather (`boxblur` 0..32 piksel) pada mask; erosi, mode "tahan", dan despill belum ada. Hash bobot yang dikunci adalah hash berkas konversi komunitas, bukan rilis resmi penulis.

## Changelog

### 2026-12-07 - v1.16.0

- Bagian Renderer dan keluaran: batasan start dingin di bawah beban dan sumber daya yang dimuat tertunda di dalam `render()` (#189, KP-145).

### 2026-12-06 - v1.15.0

- Butir motion blur sub-frame `--blur-gerak` (biaya render terukur, batasan format dan komposisi, ruang sRGB, frame pecahan, helper tangga; F9/08, #157).

### 2026-12-06 - v1.14.0

- Butir keluaran diperbarui: `--format webm|png|gif` dan batasannya (serial, tanpa cache segmen, dukungan alfa penampil, palet GIF, byte per versi ffmpeg; F9/07, #156).

### 2026-12-06 - v1.13.0

- Batasan di dokumen lain: penunjuk ke [docker.md](docker.md#batasan) (citra render referensi, #155).

### 2026-12-06 - v1.12.0

- Batasan di dokumen lain: penunjuk ke [gaya-prosedural.md](gaya-prosedural.md#batasan) (biaya render filter `feTurbulence` dan bayangan, bitrate tekstur; #121).

### 2026-12-06 - v1.11.1

- Bagian Renderer dan keluaran: batasan efek awal-dingin diperbarui untuk `--disable-partial-raster` dan uji independensi frame (#119, KP-116); cakupan pengukuran dicatat.

### 2026-11-08 - v1.11.0

- Bagian Segmentasi latar lokal: `hapusLatar` terhubung ke klip (#89); batasan cache hit, disk sementara, ukuran klip, CPU berurutan, dan `halus`.

### 2026-11-08 - v1.10.0

- Menambahkan bagian Segmentasi latar lokal (#88): hanya Linux x64, bukan dependensi, bukti hanya sintetis, EMA berurutan, hash bobot konversi komunitas.

### 2026-11-08 - v1.9.0

- Menambahkan batasan cache segmen (#46).

### 2026-11-08 - v1.8.1

- Menghapus batasan pemotongan video oleh `-shortest` pada `--audio` bersama `--subtitle` yang lebih pendek: tahap akhir kini membatasi durasi dengan `-t` dari jumlah frame (isu #79).

### 2026-11-08 - v1.8.0

- Batasan renderer: paralelisasi per segmen menggantikan "render serial"; overhead segmentasi, bukti determinisme antar proses terbatas pada satu mesin, `--tangkap jpeg` draf, dan pemotongan video oleh `-shortest` bila `--audio` bersama `--subtitle` yang lebih pendek.

### 2026-11-07 - v1.7.0

- Menambahkan penunjuk batasan timeline deklaratif.

### 2026-11-07 - v1.6.1

- Penunjuk batasan narasi memuat ASR lokal opsional (koreksi in-sample, belum diuji suara manusia, hasil transkripsi wajib ditinjau).

### 2026-11-07 - v1.6.0

- Menambahkan penunjuk batasan deteksi ketukan (bukti hanya dari sinyal sintetis, tempo tetap, ketukan lemah).

### 2026-11-07 - v1.5.1

- Penunjuk batasan narasi memuat TTS lokal opsional (keluaran tidak deterministik, kata di luar leksikon, label dan konten medis).

### 2026-11-07 - v1.5.0

- Menambahkan penunjuk batasan narasi dan caption.

### 2026-11-07 - v1.4.1

- Batasan `--skala` diperbarui setelah perbaikan determinisme skala di bawah 1 (isu #26); menambahkan catatan bahwa determinisme skala di atas 1 hanya diuji pada sampel.

### 2026-11-07 - v1.4.0

- Menambahkan penunjuk batasan pelajari dan kebijakan kutipan wajar.

### 2026-11-07 - v1.3.0

- Menambahkan batasan jaringan dan penunjuk ke batasan aset.

### 2026-11-07 - v1.2.0

- Menambahkan penunjuk batasan transisi dan animasi.

### 2026-11-07 - v1.1.0

- Menambahkan batasan `--skala` dan supersampling, garis berwarna 1 px, dan penunjuk ke batasan visual dan audiens.

### 2026-11-07 - v1.0.0

- Dokumen baru, dipindah dari README v1.10.0 (§Batasan yang diketahui); isi dipertahankan, rujukan silang diperbarui.
- Menambahkan tabel Batasan di dokumen lain.
