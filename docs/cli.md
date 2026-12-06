# Flag CLI renderer

## Metadata

- Version: `v1.20.0`
- Last updated: `2026-12-07`
- Changeset: `Bagian Jaringan dan font: jaring pengaman gambar yang muncul atau berganti src di dalam render(), batas 15 detik, dan batas yang tersisa (#189, KP-145). Sebelumnya: Tabel Perintah lain memuat bun run potong-kata dan bun run gaya-visual, serta subperintah perlakuan dan fakta di baris bun run konsep (F10).`

Referensi CLI `scripts/render.mjs` (`bun run render`). Alur di balik perintah ini ada di [arsitektur.md](arsitektur.md).

## Flag

```text
bun scripts/render.mjs <komposisi.html|URL> --out hasil.mp4 [opsi]
```

| Flag | Bawaan | Keterangan |
| --- | --- | --- |
| `--out F` | wajib | Berkas keluaran (`.mp4`, `.webm` untuk `--format webm`, `.gif` untuk `--format gif`, atau `.png` bersama `--still`); untuk `--format png` berupa **folder** urutan PNG. Folder tujuan dibuat otomatis bila belum ada. |
| `--format F` | `mp4` | Format keluaran: `mp4` (H.264 + AAC, perilaku dan byte tidak berubah), `webm` (VP9 beralfa `yuva420p`, Opus bila `--audio`), `png` (folder `frame-<nomor>.png` beralfa), `gif` (palet dua-pass). Kombinasi tidak sah (mis. `--subtitle` dengan `webm`, `png`, atau `gif`) ditolak dengan kode keluar `2` sebelum Chromium diluncurkan. Rincian, syarat latar transparan, dan perilaku paralel/cache per format: [Format keluaran](#format-keluaran). |
| `--blur-gerak N` | mati | Motion blur sub-frame (opt-in): tiap frame ditangkap `N` kali (bilangan bulat `2..16`) pada waktu pecahan di sekitar waktu frame lalu dirata-ratakan. Hanya `--format mp4` dan komposisi yang menyatakan `defineVideo({ subFrame: true })`; waktu render naik sekitar `N` kali. Tanpa flag ini semuanya (pesan, kunci cache, byte MP4) tidak berubah. Lihat [Motion blur sub-frame](#motion-blur-sub-frame). |
| `--sudut-rana S` | `180` | Sudut rana (derajat, `1..360`): rana terbuka `S / 360` frame, dipusatkan pada waktu frame. Hanya bersama `--blur-gerak`; tanpa itu kode keluar `2`. |
| `--props JSON` / `--props-file F` | `{}` | Props komposisi; pakai salah satu, harus objek JSON. Bila komposisi punya skema props (lihat `--skema-props`), props divalidasi dan diberi nilai bawaan sebelum Chromium diluncurkan. |
| `--skema-props F` | `props.skema.json` di folder komposisi lokal, bila ada | Skema props bertipe ([props-skema.md](props-skema.md)): props divalidasi **sebelum Chromium diluncurkan** (juga `--still`); jenis salah, kunci wajib hilang, dan kunci tak dikenal menghentikan render dengan kode keluar `2` dan jalur kuncinya di pesan; nilai bawaan skema diterapkan ke props yang disuntikkan ke halaman, dipakai pekerja, dan masuk kunci cache segmen. `--skema-props` menggantikan berkas pendamping dan satu-satunya cara untuk komposisi `http(s)`. Tanpa skema, perilaku dan byte MP4 tidak berubah. Periksa tanpa render: `bun run props periksa`. |
| `--dari N` / `--sampai M` | `0` / frame terakhir | Rentang frame (inklusif). Audio dan subtitle diselaraskan ke frame awal. |
| `--skala X` | `1` | Faktor skala keluaran (min 0,1); layout tetap. `X >= 1`: raster dibuat ulang tajam pada ukuran akhir. `X < 1`: tangkapan skala 1 diperkecil `ffmpeg` (lanczos), sehingga deterministik. Dimensi ganjil dipotong 1 px ke genap. |
| `--crf N` | `18` | Kualitas x264, `0..51`. |
| `--audio F` | - | Trek audio, di-encode AAC-LC 48 kHz stereo 384 kbps (Opus 192 kbps untuk `--format webm`; ditolak untuk `png` dan `gif`); yang pendek diberi senyap (setelah normalisasi), yang panjang dipotong sesuai durasi video (rentang frame yang dirender). |
| `--kenyaringan M` | `web` | Normalisasi kenyaringan audio dengan `loudnorm` dua-pass (mode `linear`); hanya berlaku bersama `--audio`, diabaikan (dengan peringatan) tanpa `--audio`. `web`: -16 LUFS, true peak -1,5 dBTP, LRA 11. `siaran`: -23 LUFS, -1 dBTP, LRA 11 (EBU R 128; toleransi R 128 ±1 LU). `mati`: tanpa normalisasi. Nilai lain: kode keluar `2`. Pass 1 mengukur segmen audio yang sama dengan yang dipakai video (offset `--dari`, dipotong sepanjang video); audio senyap total dilewati dengan peringatan. |
| `--subtitle F` | - | `.vtt` atau `.srt`, disematkan sebagai trek lunak `mov_text`. Cue yang berakhir sebelum video habis tidak memendekkan keluaran; durasi MP4 tetap sama dengan rentang frame. |
| `--bahasa KODE` | `ind` | Kode bahasa trek subtitle. |
| `--paralel N` | `min(4, inti/2)`, minimal 1 | Jumlah pekerja (proses Chromium) yang merender segmen secara bersamaan, bilangan bulat `>= 1`. **Tidak memengaruhi keluaran**: MP4 sama persis untuk N berapa pun; serial adalah `--paralel 1`. Lihat [Render paralel dan segmen](#render-paralel-dan-segmen). Diabaikan (dengan peringatan) bersama `--still`. |
| `--tangkap png\|jpeg` | `png` | Format tangkapan layar yang dialirkan ke encoder. `png`: lossless (bawaan, untuk rilis). `jpeg`: **draf pratinjau**, lossy (kualitas 95, sekitar 42 dB PSNR terhadap PNG pada contoh terukur), 6-38% lebih cepat; mencetak peringatan, jangan dipakai untuk rilis. Nilai lain atau bersama `--still`: kode keluar `2`. |
| `--md5-tangkapan F` | - | Diagnostik: tulis ke `F` satu baris `nomor-frame md5` untuk setiap tangkapan frame (tidak termasuk pemanasan; bersama `--blur-gerak N`: satu baris `<frame>.<sampel> md5` per tangkapan, N per frame). Dipakai uji determinisme (bukti tangkapan sama untuk jumlah pekerja berbeda); tidak diperlukan untuk render biasa. |
| `--cache-segmen` | mati | Hanya `--format mp4` (format lain: diabaikan dengan peringatan). Simpan segmen video-saja (MPEG-TS) di cache berkunci dan pakai ulang hanya bila seluruh kunci sama; render ulang yang identik, atau lanjutan setelah gagal atau terhenti, melewati segmen yang sudah jadi. MP4 hasilnya byte-identik dengan render tanpa cache. Opt-in; dimatikan dengan peringatan bersama `--md5-tangkapan`, `--izinkan-jaringan`, komposisi `http(s)`, atau bila lingkungan tak bisa dibaca lengkap, dan diabaikan bersama `--still`. Lihat [Cache segmen](#cache-segmen). |
| `--cache-dir DIR` | `.cache/awvd/segmen` | Folder cache segmen (relatif terhadap folder kerja). Diabaikan (dengan peringatan) tanpa `--cache-segmen`. |
| `--cache-maks MB` | `2048` | Batas ukuran cache; setelah render yang berhasil, entri terlama (LRU) di luar yang dipakai render itu dihapus sampai di bawah batas. Bilangan `> 0`, selain itu kode keluar `2`. Diabaikan tanpa `--cache-segmen`. |
| `--still N` | - | Render satu frame N sebagai PNG, bukan video. Memakai pemanasan 2 frame yang sama dengan segmen video (lihat di bawah), jadi PNG-nya identik dengan tangkapan frame itu di dalam video. |
| `--browser PATH` | otomatis | Jalur Chromium. Tanpa ini: `PLAYWRIGHT_BROWSERS_PATH` atau `~/.cache/ms-playwright`, lalu `google-chrome`/`chromium` sistem. |
| `--izinkan-jaringan` | mati | Mematikan pemblokiran jaringan (lihat [Jaringan dan font](#jaringan-dan-font)). Hanya untuk pratinjau; mencetak peringatan, dan hasil bisa tidak deterministik. |
| `-h`, `--help` | - | Tampilkan petunjuk. |

## Laporan kenyaringan

Setelah encode berhasil dan ada audio, renderer mengukur hasil akhir dan mencetak `kenyaringan: I=.. LUFS, TP=.. dBTP (target ..)`. Ini hanya laporan; kegagalan pengukuran tidak menggagalkan render.

## Render paralel dan segmen

Semua render video (bukan `--still`) memakai satu jalur: rentang frame dibagi menjadi **segmen berukuran tetap**, tiap segmen dirender pekerja di proses Chromium sendiri, lalu segmen digabung tanpa encode ulang. Serial hanyalah satu pekerja di jalur yang sama, sehingga **MP4 hasilnya byte-identik untuk `--paralel` berapa pun** dan tangkapan PNG per frame sama dengan tangkapan berurutan satu proses.

```mermaid
flowchart LR
    R[render.mjs<br/>probe konfigurasi, bagi segmen] --> W1[Pekerja 1<br/>Chromium + ffmpeg]
    R --> W2[Pekerja 2<br/>Chromium + ffmpeg]
    R --> Wn[Pekerja N<br/>Chromium + ffmpeg]
    W1 --> T[segmen .ts]
    W2 --> T
    Wn --> T
    T --> G[concat demuxer -c copy<br/>+faststart, verifikasi frame dan PTS]
    G --> A[Tahap akhir tunggal<br/>audio, subtitle, kenyaringan, -c:v copy]
    A --> M[MP4 akhir]
```

Yang membuat keluaran tidak bergantung pada jumlah pekerja:

- **Ukuran segmen tetap** `CH = 4 x round(fps/2)` frame (kelipatan GOP; 60 frame pada 30 fps), dihitung dari `--dari`. `--paralel` hanya mengatur berapa segmen yang dikerjakan bersamaan, bukan batas segmen. Setiap aliran x264 diawali IDR dan GOP tertutup, jadi segmen bisa disambung dengan `-c copy` tanpa mengubah aliran.
- **`-threads 2` x264 per segmen**: jumlah thread otomatis mengubah byte keluaran dan bergantung jumlah inti mesin; dipatok agar keluaran sama di mesin berbeda.
- **Raster penuh** (`--disable-partial-raster` pada peluncuran Chromium di `scripts/render-sesi.mjs`): raster parsial menggambar ulang hanya bagian tile yang tak valid di atas isi tangkapan sebelumnya, sehingga piksel sebuah frame bergantung pada riwayat tangkapan (urutan, lompatan, awal-dingin). Dengan raster penuh, tangkapan frame N sama untuk urutan apa pun; `scripts/uji-independensi-frame.mjs` menjaganya (maju, mundur, acak ber-seed, sesi baru tanpa pemanasan, dan `--still`). Terukur di Chromium 159 pada `contoh-dasar` dan `transisi-galeri`; `--disable-lcd-text` dan `--force-device-scale-factor=1` diukur dan tidak dipakai (KP-116 memuat tabel angkanya). Flag ini masuk kunci cache segmen lewat hash `render-sesi.mjs`, jadi cache lama tidak dipakai ulang.
- **Pemanasan 2 frame** (dirender dan ditangkap lalu dibuang) sebelum tiap segmen, juga di render serial dan `--still`. Sebelum raster penuh, dua tangkapan pertama sebuah proses Chromium dapat berbeda sekitar 20 piksel (selisih maksimum 5/255) dari frame yang sama di tengah proses (terukur pada `transisi-galeri` frame 245-246); dengan raster penuh selisih itu terukur nol dan pemanasan dipertahankan sebagai jaring pengaman (mencabutnya keputusan terpisah). Frame pemanasan adalah dua frame tepat sebelum segmen (dua frame pertama komposisi bila segmen mulai di frame 0 atau 1).
- Tiap segmen **proses browser sendiri** dengan pemblokiran jaringan dan pemuatan font yang sama dengan sebelumnya (kode bersama di `scripts/render-sesi.mjs`).

Langkah orkestrasi:

1. `render.mjs` membuka halaman sekali (probe) untuk membaca `window.video` dan menutupnya; kegagalan halaman, font, gambar, dan jaringan di tahap ini dilaporkan seperti biasa.
2. Pengukuran kenyaringan pass 1 (bila `--audio`), lalu pekerja `scripts/render-segmen.mjs` (internal, bukan antarmuka publik) dijalankan sampai `--paralel` proses bersamaan. Tiap pekerja menghasilkan MP4 video-saja (x264 sama dengan [Encode video](#encode-video)) lalu me-remux ke MPEG-TS.
3. Segmen digabung dengan concat demuxer `-c copy` ke MP4 `+faststart`. Hasilnya diverifikasi: jumlah frame sama dengan rentang dan PTS rapat (selisih tetap, tanpa lubang atau duplikat); bila tidak, render gagal dengan kode keluar `1`.
4. Bila ada `--audio` atau `--subtitle`, satu tahap akhir memasang audio (AAC, normalisasi kenyaringan dua-pass), subtitle, dan `faststart` dengan `-c:v copy`. Tidak ada encode video ulang. Durasi keluaran dikunci dengan `-t` = jumlah frame / fps (bukan `-shortest`, yang ikut menghitung trek subtitle dan memotong video di akhir cue terakhir), jadi durasi dan jumlah frame MP4 selalu sama dengan rentang yang dirender: audio panjang dipotong, audio pendek di-pad senyap.
5. Keluaran ditulis ke `<out>.sementara` lalu di-rename ke `--out` hanya bila semuanya berhasil; kegagalan tidak meninggalkan MP4 setengah jadi atau menimpa `--out` yang sudah ada.

**Kegagalan fail-closed.** Satu pekerja gagal (galat render, permintaan jaringan diblokir, ffmpeg gagal) berarti seluruh render gagal: pekerja lain dihentikan (SIGTERM, lalu SIGKILL setelah 3 detik), berkas sementara dihapus, tidak ada sisa proses Chromium, dan pesan galat pekerja yang gagal dicetak (kode keluar `3` bila penyebabnya jaringan, selain itu `1`). Ctrl+C membersihkan hal yang sama dan keluar dengan `130`. Berkas sementara ada di folder unik `awvd-render-*` di `$TMPDIR` (atau `/tmp`).

**Memilih `--paralel`.** Bawaannya `min(4, inti/2)`. Segmentasi punya biaya tetap (tiap segmen meluncurkan Chromium, memuat halaman, dan memanaskan 2 frame), jadi `--paralel 1` lebih lambat daripada renderer serial lama pada klip panjang dan klip pendek (kurang dari sekitar 100 frame) tidak mendapat untung dari paralel. Di atas sekitar 8 pekerja hasilnya menurun dan memori Chromium belum diukur.

Percepatan terukur (satu mesin 20 thread yang dipakai bersama, beban tidak terkontrol; angka bergantung mesin dan beban, rasio lebih bermakna daripada detik absolut):

| Skenario (`transisi-galeri`, frame 200-379 = 180 frame, 720p) | Waktu dinding | Terhadap renderer serial lama |
| --- | --- | --- |
| Renderer serial lama (satu proses, tanpa segmen) | 12,4 s dan 11,7 s | 1,0x |
| `--paralel 1` (3 segmen, satu pekerja) | 15,9 s | 0,75x (overhead segmentasi sekitar 30%) |
| `--paralel 4` (3 segmen, 3 pekerja efektif) | 6,8 s dan 7,2 s | sekitar 1,7x |

Dua pengukuran per konfigurasi (satu untuk `--paralel 1`), `loadavg` sekitar 12 selama pengukuran pada mesin 20 thread. Pada 180 frame hanya ada 3 segmen sehingga paling banyak 3 pekerja yang terpakai; klip lebih panjang dengan segmen lebih banyak memberi percepatan lebih tinggi (riset awal pada klip 480 frame, mesin lebih longgar: serial 22,6 s menjadi 8,7 s dengan 4 pekerja dan 6,6 s dengan 8 pekerja). Ukuran berkas keluaran sekitar 5% lebih kecil daripada renderer lama (717 KB dibanding 751 KB pada contoh ini).

## Cache segmen

Segmen video-saja hasil pekerja disimpan di cache dan dipakai ulang pada render berikutnya, dengan `--cache-segmen` (opt-in; bawaan mati sampai terbukti aman di komposisi nyata). Hit tidak meluncurkan Chromium dan ffmpeg per segmen; hasil akhirnya **byte-identik** dengan render tanpa cache (diuji, lihat bawah). Yang di-cache hanya video-saja sebelum penggabungan, jadi `--audio`, `--subtitle`, `--kenyaringan`, `--bahasa`, `--paralel`, dan `--out` **tidak** masuk kunci: mengganti audio atau subtitle tetap hit.

```mermaid
flowchart TD
    P[Probe: cfg + versi Chromium] --> K[Kunci global<br/>lingkungan, props, cfg, flag, ukuran segmen]
    K --> C{Per segmen:<br/>entri kunci+rentang ada?}
    C -->|tidak| R[Render oleh pekerja<br/>+ manifest berkas]
    C -->|ya| V{Manifest berkas dan<br/>sha256 segmen cocok?}
    V -->|ya| H[Hit: salin ke folder sementara,<br/>tanpa Chromium]
    V -->|tidak: berubah atau rusak| R
    R -->|sukses| S[Simpan atomik<br/>langsung, walau render gagal nanti]
    H --> G[Gabung -c copy,<br/>verifikasi frame dan PTS]
    S --> G
    G -->|gagal verifikasi| D[Hapus entri yang terpakai]
```

**Kunci.** Kunci segmen = `sha256(kunci global | dari | sampai)`; segmen tetap yang sama pada rentang yang digeser ke batas segmen yang sama (mis. `--dari 20` setelah render `0..99` pada 10 fps) memakai ulang entri. Kunci global memuat (semua harus sama, hash tunggal):

| Kelompok | Isi |
| --- | --- |
| Lingkungan | versi Chromium (dari browser yang dipakai probe) dan `playwright-core`; seluruh keluaran `ffmpeg -version` dan string versi libx264 yang dibaca dari keluaran encode uji; hash isi `render-segmen.mjs` dan `render-sesi.mjs` (parameter encode, tangkapan, pemblokiran jaringan); sidik font sistem (nama, ukuran, mtime setiap berkas yang dikenal `fc-list`, dan hasil `fc-match` untuk `sans-serif`, `serif`, `monospace`, `emoji`, `system-ui`); platform dan arsitektur; `TZ`, `LANG`, `LC_ALL`, `LANGUAGE` |
| Masukan render | URL komposisi (jalur mutlak, termasuk query), props **persis** seperti teks JSON yang dibaca halaman, yaitu setelah nilai bawaan skema props diterapkan (urutan kunci berbeda berarti kunci berbeda; props hasil skema berurutan kanonik, jadi `{}` dan props eksplisit yang setara memakai entri yang sama), `width`/`height`/`fps`/`durationInFrames`, `--skala`, `--crf`, `--tangkap`, ukuran segmen, dan, **hanya bila `--blur-gerak` dipakai**, jumlah sampel dan sudut rana (tanpa flag itu bidangnya tidak ada dan kunci sama persis dengan sebelumnya) |
| Per segmen | rentang `dari`..`sampai` |

**Berkas yang dimuat halaman: manifest per segmen, direkam saat render.** Kunci global tidak dapat memuat daftar berkas yang dibaca halaman, karena probe hanya melihat berkas yang dimuat saat halaman dibuka dan tidak melihat berkas yang dimuat malas per frame (mis. frame klip lewat `klipGambar`, atau `fetch` yang dipicu frame tertentu). Karena itu tiap pekerja merekam setiap permintaan `file:` yang dibuat proses Chromium-nya sepanjang hidupnya (muat halaman, pemanasan, semua frame): dokumen, skrip, CSS, `@import`, font, gambar, media, `fetch`, modul, iframe, dan permintaan worker, termasuk yang gagal atau berkas yang tidak ada. Saat selesai, ia menulis manifest `jalur`, `ada`, dan `sha256` ke `meta.json` entri. Entri sah hanya bila setiap berkas masih berisi hal yang sama dan berkas yang dulu tidak ada masih tidak ada. Karena komposisi deterministik, eksekusi yang membaca isi berkas yang sama membaca berkas yang sama dan menghasilkan piksel yang sama. Akibatnya mengubah berkas yang hanya dimuat dari frame tertentu hanya membatalkan segmen yang memuatnya, sedangkan HTML, `runtime.js`, atau aset yang dimuat di setiap segmen membatalkan semuanya. Pengukuran (Chromium 158): `request` konteks Playwright mencakup semua jenis di atas.

**Fail-safe.** Lebih baik cache miss daripada segmen basi. Segmen **tidak disimpan** (render tetap berjalan dan sukses, dengan peringatan `tidak disimpan ke cache`) bila ada hal yang isinya tak bisa dijamin: berkas berubah selama render (ukuran atau mtime berbeda antara saat diminta dan saat di-hash), berkas bukan berkas biasa (direktori), permintaan non-lokal, Web Worker, service worker, popup, atau elemen `iframe`/`video`/`audio`/`object`/`embed` di halaman. Seluruh cache **dimatikan** dengan peringatan bila: `--md5-tangkapan` (butuh tangkapan nyata), `--izinkan-jaringan`, komposisi bukan berkas lokal (`http(s)`), atau lingkungan tak bisa dibaca (ffmpeg, libx264, `fc-list`, atau versi Chromium).

**Integritas dan penulisan.** Entri ditulis ke folder `.tmp-*` lalu di-rename (atomik); render lain yang berjalan bersamaan tidak melihat entri setengah jadi. Saat dipakai, `seg.ts` disalin ke folder sementara render dan salinannya diverifikasi (ukuran dan sha256 sesuai `meta.json`); `meta.json` yang tak terbaca, tak cocok dengan kunci dan rentang, atau `seg.ts` yang hilang, terpotong, atau berubah byte dihitung `rusak`, tidak dipakai, dan ditulis ulang. Gabungan segmen tetap diverifikasi (jumlah frame dan PTS); bila gagal, semua entri yang dipakai render itu dihapus. Segmen yang berhasil langsung disimpan walau render gagal di segmen lain, sehingga render ulang melanjutkan dari segmen yang belum ada.

**Laporan.** Sebelum render: `cache segmen: H hit, R render (n baru, n berubah, n rusak)` (`baru`: tak ada entri; `berubah`: berkas di manifest berbeda, alasan dicetak; `rusak`: lihat di atas). Ringkasan akhir: `(N segmen, P pekerja, cache segmen: H hit, R render)`; `0 pekerja` berarti tidak ada Chromium segmen yang diluncurkan (probe konfigurasi tetap satu kali). Lalu `cache segmen: K disimpan[, M tidak disimpan] (folder)`.

**Pangkas.** Tidak ada pembersihan lain: `--cache-maks` memangkas entri terlama (menurut mtime `meta.json`, yang diperbarui setiap hit) di luar yang dipakai render itu, dan sisa `.tmp-*` lebih tua dari satu jam. Folder cache boleh dihapus kapan saja; `.cache/` sudah di `.gitignore`.

Terukur (`transisi-galeri` frame 200-379, 180 frame 720p, 3 segmen, mesin pengembangan yang dipakai bersama): render tanpa cache 4,9 s, cache miss 5,1 s (termasuk menyimpan), cache hit 0,4 s, ketiganya MP4 identik (`md5` sama). Komposisi mungil uji (100 frame 160x90, 5 segmen): miss 3,5 s, hit 0,5 s. Waktu hit terutama probe konfigurasi, verifikasi manifest (hash berkas yang dimuat), dan verifikasi gabungan; hampir tidak bergantung jumlah frame yang di-cache.

Diuji di `scripts/uji-render-paralel.mjs` (h)-(m): miss lalu hit byte-identik dengan tanpa cache, hit tanpa pekerja (statistik `0 pekerja`), rentang bergeser memakai ulang segmen, props/aset global/berkas termuat malas/HTML/`--crf`/`--skala`/`--tangkap` membatalkan, empat jenis kerusakan entri, kegagalan di tengah lalu lanjut, fail-safe, dan pangkas.

Batasan: lihat [batasan.md](batasan.md). Keputusan di balik desain ini ada di [log-keputusan.md](log-keputusan.md).

## Encode video

Piksel PNG sRGB rentang penuh dari browser dikonversi eksplisit ke YUV 4:2:0 matriks BT.709 rentang TV (`scale=in_range=full:out_range=tv:out_color_matrix=bt709`) dan ditandai SDR BT.709 (primaries, transfer, matriks, rentang `tv`), sehingga warna sama di semua pemutar. Profil H.264 High, progresif, B-frame 2, GOP tertutup sepanjang setengah fps, x264 `medium` dengan `-threads 2`, `faststart`. Audio AAC-LC 48 kHz stereo 384 kbps. Parameter ini mengikuti YouTube Help "Recommended upload encoding settings" (support.google.com/youtube/answer/1722171). Target kenyaringan mengikuti EBU R 128 (-23 LUFS, true peak maks -1 dBTP) untuk siaran dan AES TD1004/TD1008 (streaming -14 sampai -20 LUFS, dipilih -16) untuk web.

**Catatan migrasi.** Jalur segmen menjadi satu-satunya jalur sejak versi dokumen ini: byte MP4 berubah satu kali dibanding renderer serial lama (isi gambar setara: PSNR sekitar 53 dB dan SSIM 0,999 pada contoh terukur, ukuran berkas sekitar 5% lebih kecil). Sesudahnya byte stabil untuk jumlah pekerja berapa pun. Video yang sudah dirilis tidak perlu dirender ulang; render ulang menghasilkan byte berbeda walau tampilannya sama.

## Format keluaran

`--format` memilih bentuk keluaran. **Bawaan `mp4` adalah jalur yang dijelaskan di atas dan tidak berubah sedikit pun**: tanpa `--format` (atau dengan `--format mp4`) pesan, kunci cache segmen, dan byte MP4 sama persis dengan sebelum flag ini ada (dibuktikan dengan membandingkan md5 render yang sama dari versi sebelumnya; lihat issue #156). Format lain memakai pekerja segmen yang sama (`render-segmen.mjs`) dengan akhir berbeda:

```mermaid
flowchart LR
    C[Tangkapan PNG per frame<br/>Chromium, latar transparan<br/>untuk webm dan png] --> M[mp4: x264 yuv420p, segmen paralel,<br/>gabung -c copy, AAC, subtitle]
    C --> W[webm: libvpx-vp9 yuva420p,<br/>satu segmen serial, Opus]
    C --> P[png: berkas tangkapan apa adanya,<br/>segmen paralel, folder frame-N.png]
    C --> G[gif: berkas antara tanpa rugi,<br/>palettegen lalu paletteuse]
```

| | `mp4` (bawaan) | `webm` | `png` | `gif` |
| --- | --- | --- | --- | --- |
| `--out` | berkas (ekstensi bebas) | berkas `.webm` | **folder** | berkas `.gif` |
| Isi | H.264 High, yuv420p BT.709 | VP9 `yuva420p` BT.709 rentang TV, tag AlphaMode | `frame-<nomor>.png` RGBA | GIF 256 warna, ulang tanpa henti |
| Alfa | tidak | ya | ya | tidak (latar opak putih) |
| `--audio` | AAC-LC 48 kHz stereo 384 kbps | **Opus** 48 kHz stereo 192 kbps (kenyaringan `--kenyaringan` sama dengan mp4) | ditolak | ditolak |
| `--subtitle` | `mov_text` | ditolak | ditolak | ditolak |
| `--tangkap jpeg` | ya (draf) | ditolak (membuang alfa) | ditolak | ya (draf) |
| Segmen dan `--paralel` | segmen tetap, paralel | **satu segmen serial** (`--paralel` diabaikan dengan peringatan) | segmen tetap, paralel | **satu segmen serial** (diabaikan dengan peringatan) |
| `--cache-segmen` | ya | diabaikan dengan peringatan | diabaikan dengan peringatan | diabaikan dengan peringatan |
| Dimensi ganjil | dipotong ke genap | dipotong ke genap | tidak dipotong | tidak dipotong |

**Latar transparan (webm dan png).** Untuk `webm` dan `png`, renderer menjadikan latar bawaan halaman transparan saat tangkapan (CDP `Emulation.setDefaultBackgroundColorOverride`, alfa 0), sehingga PNG hasil tangkapan memuat alfa asli (RGBA, tidak premultiplied) dan dibawa utuh ke VP9 (`yuva420p`). Syaratnya ada di komposisi: **jangan memberi `background` pada `html` dan `body`** (atau pakai `background: transparent`); bagian yang tidak dilukis komposisi menjadi transparan, dan elemen berlatar tetap opak. `runtime.js` tidak mengisi latar. Templat bawaan yang berlatar opak menghasilkan alfa 255 di seluruh frame (tetap sah, hanya tidak transparan). Tepi teks pada latar transparan memakai antialias abu-abu (Chromium mematikan antialias subpiksel tanpa latar opak). `--format gif` dan `mp4` tidak mengubah latar, jadi komposisi tanpa latar tampil putih seperti biasa.

**webm.** `libvpx-vp9 -pix_fmt yuva420p -crf <--crf> -b:v 0 -deadline good -cpu-used 2 -row-mt 0 -tile-columns 0 -threads 2 -auto-alt-ref 0 -lag-in-frames 0`, GOP sama dengan segmen mp4, konversi warna sama dengan mp4 (RGB penuh ke YUV BT.709 rentang TV). `--crf` memakai angka yang sama (`0..51` adalah bagian dari rentang VP9 `0..63`). `-auto-alt-ref 0` wajib untuk alfa; `-fflags +bitexact`, `-flags +bitexact`, dan `-map_metadata -1` menghilangkan versi penulis dan UID acak di wadah, jadi **dua render identik byte demi byte** (diuji). Dengan `--audio`, tahap akhir memasang trek Opus (normalisasi, apad, dan durasi `-t` sama dengan mp4) dengan `-c:v copy` dan memasang ulang tag AlphaMode. Memeriksa alfa: `ffprobe` melapor `yuv420p` dan tag `ALPHA_MODE=1` (ffprobe memakai dekoder VP9 bawaan yang tidak menampilkan kanal alfa); dekoder libvpx menunjukkannya: `ffmpeg -c:v libvpx-vp9 -i hasil.webm ...` melapor `yuva420p`. Dukungan alfa VP9 bergantung penampil dan penyunting dan tidak diuji di repo ini (yang diuji: tag dan piksel terdekode lewat ffmpeg); bila penampil tak mendukung, pakai urutan PNG.

**png.** `--out DIR`: tiap tangkapan ditulis apa adanya sebagai `DIR/frame-<nomor>.png`; nomor adalah nomor frame komposisi (bukan indeks dalam rentang, jadi `--dari 4` menghasilkan `frame-000004.png`), berlebar 6 digit atau lebih. Jumlah berkas sama dengan rentang (diverifikasi). Tangkapan PNG Chromium byte-identik untuk jumlah pekerja berapa pun, jadi **urutan PNG deterministik per byte**. Hanya dengan `--skala < 1` frame dilewatkan ke `ffmpeg` untuk diperkecil (lanczos, alfa dipertahankan). Penulisan ke folder `DIR.sementara` lalu dipasang sebagai `DIR` setelah semua frame lengkap; render ulang ke folder yang sama mengganti frame lama. Bila `DIR` sudah ada dan berisi berkas selain `frame-<nomor>.png`, render ditolak (kode `2`) dan tidak ada yang dihapus. Kunci keluaran: `DIR.lock` di sebelah folder.

**gif.** Tangkapan diperkecil bila perlu lalu disimpan tanpa rugi di berkas antara, kemudian dua pass: `palettegen=max_colors=256:stats_mode=full` (palet dari seluruh frame) dan `paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, ulang tanpa henti (`-loop 0`), tanpa metadata penulis (byte keluaran deterministik, diuji). Jeda frame GIF berresolusi 1/100 detik, jadi fps yang tidak membagi 100 dibulatkan per frame (rata-rata tetap benar); fps di atas 50 diperingatkan karena banyak penampil memutar jeda di bawah 2/100 detik lebih lambat. GIF 256 warna tidak cocok untuk gradasi halus; pakai untuk pratinjau ringan.

**Kombinasi tidak sah** keluar dengan kode `2` dan pesan `--format F: ...` sebelum kunci keluaran dan Chromium (tanpa berkas keluaran, tanpa kunci): `--format` selain `mp4|webm|png|gif`; `--still` dengan format selain `mp4` (`--still` selalu satu PNG); `--subtitle` dengan `webm|png|gif`; `--audio` atau `--kenyaringan` dengan `png|gif`; `--tangkap jpeg` dengan `webm|png`; `--out` webm atau gif dengan ekstensi salah atau berupa folder; `--out` png berupa berkas atau folder berisi berkas selain `frame-<nomor>.png`.

Diuji di `scripts/uji-format-keluaran.mjs` (`bun run uji:format-keluaran`): properti tiap format lewat `ffprobe`, piksel alfa terdekode, determinisme per byte per format (termasuk png untuk 1 dan 3 pekerja), kombinasi tidak sah, kunci png, dan `--format mp4` sama dengan bawaan.

## Motion blur sub-frame

`--blur-gerak N` menggabungkan `N` tangkapan pada waktu pecahan menjadi satu frame, sehingga pan kamera cepat (`window.Kamera`) dan gerak elemen besar tidak tampak tersendat. Opt-in sepenuhnya: **tanpa `--blur-gerak`, pesan, kunci cache segmen, dan byte MP4 sama persis dengan sebelum flag ini ada** (dibuktikan dengan membandingkan md5 render yang sama dari `main` dan dari cabang fitur, termasuk kunci cache lewat uji).

```mermaid
flowchart LR
    A["Probe: window.video.subFrame?"] -->|tidak| X["Kode 2, sebelum pekerja"]
    A -->|ya| B["Tiap frame n:<br/>N tangkapan pada n + offset(k)"]
    B --> C["ffmpeg tmix (rata) -> 1 frame<br/>fps x N masuk, fps keluar"]
    C --> D["Encode x264 yang sama,<br/>gabung segmen, audio"]
```

- **Syarat komposisi.** Komposisi harus menyatakan `defineVideo({ subFrame: true })` ([api-runtime.md](api-runtime.md#frame-pecahan-subframe)). Komposisi tanpa itu ditolak dengan kode keluar `2` dan pesan yang menyebut `subFrame: true`, setelah probe dan sebelum pekerja segmen diluncurkan (pernyataan itu hanya terbaca setelah halaman dibuka); tanpa berkas keluaran dan kunci. Templat contoh: `templates/kanvas-kontinu` (keluarannya tanpa flag tidak berubah).
- **Sudut rana.** Rana terbuka `s = --sudut-rana / 360` frame, **dipusatkan** pada waktu frame; bawaan `180` derajat (`s = 0,5`, setara kamera film) dan batas `1..360`. Interval rana dibagi `N` bagian sama, sampel ke-k (k = 0..N-1) diambil di tengah bagiannya: `offset(k) = ((2k + 1) / (2N) - 1/2) x s` frame. Offset simetris, berbobot rata, dan seluruhnya dalam `[-s/2, s/2]`, jadi frame pecahan tetap dalam `[n - 0,5; n + 0,5]` (rentang yang diterima `renderFrame`). Karena dipusatkan, benda diam tidak bergeser dan benda bergerak lurus tampil dengan jejak `v x s` piksel di sekitar posisinya pada frame n.
- **Perata-rataan.** N tangkapan PNG dialirkan ke ffmpeg pada laju `fps x N`; `tmix` (bobot 1 semua) merata-ratakan jendela N tangkapan dalam bilangan bulat 8 bit, hanya keluaran ke-N tiap kelompok yang dipertahankan, dan filter dan encode berikutnya sama dengan jalur tanpa blur. Rata-rata dihitung pada nilai sRGB (gamma), bukan cahaya linear, seperti pencampuran frame pada kebanyakan penyunting video: jejak benda terang di atas latar gelap sedikit lebih gelap daripada rana fisik. Benda diam menghasilkan MP4 yang **sama byte** dengan tanpa blur.
- **Biaya.** N kali tangkapan dan render per frame (waktu render sekitar N kali; lihat [batasan.md](batasan.md)); pemanasan tetap dua frame.
- **Format dan flag lain.** Hanya `--format mp4`. Ditolak sebelum Chromium (kode `2`): `--blur-gerak` di luar `2..16` atau bukan bilangan bulat, `--sudut-rana` di luar `1..360` atau tanpa `--blur-gerak`, `--still`, dan `--format webm|png|gif` (alfa tidak dirata-ratakan benar tanpa pra-kali, dan webm/gif serial). `--audio`, `--subtitle`, `--kenyaringan`, `--skala`, `--crf`, `--dari`/`--sampai`, dan `--tangkap` bekerja seperti biasa (tangkapan `jpeg` tetap draf lossy).
- **`--paralel` dan cache.** Segmen tetap berisi frame utuh dan tiap pekerja mengambil seluruh N tangkapan sebuah frame, sehingga MP4 byte-identik untuk `--paralel` berapa pun dan antar-render. Kunci cache segmen memuat `N` dan sudut rana hanya bila `--blur-gerak` dipakai; tanpa flag kuncinya tidak berubah. Segmen blur tidak dipakai render tanpa blur, dengan N lain, atau dengan sudut lain.

Diuji di `scripts/uji-blur-gerak.mjs` (`bun run uji:blur-gerak`): protokol runtime dan perilaku helper pada frame pecahan, panjang jejak untuk tiga pasangan kecepatan x sudut (toleransi 2,5 px), benda diam identik, determinisme dan `--paralel 1` vs `3`, kunci dan hit cache, serta penolakan kode 2.

## Kode keluar

Kode keluar `0` bila berhasil, `2` untuk argumen tidak valid (termasuk props yang tidak sah menurut skema props atau skema props yang tidak sah atau hilang, selalu sebelum Chromium diluncurkan; `--paralel` bukan bilangan bulat `>= 1`, `--cache-maks` bukan bilangan `> 0`, `--tangkap` selain `png`/`jpeg`, `--format` tidak valid atau kombinasi flag yang tidak sah untuk format itu; lihat [Format keluaran](#format-keluaran), dan `--blur-gerak` atau `--sudut-rana` tidak sah, atau `--blur-gerak` pada komposisi tanpa `subFrame: true`; lihat [Motion blur sub-frame](#motion-blur-sub-frame)), `3` bila ada permintaan jaringan yang diblokir (lihat di bawah), `4` bila `--out` sedang dikunci render lain (lihat [Kunci berkas keluaran](#kunci-berkas-keluaran)), `1` untuk galat saat render lainnya (termasuk halaman tanpa `window.video` setelah 15 detik, `@font-face` yang gagal dimuat, satu pekerja segmen yang gagal, dan gabungan segmen yang gagal verifikasi), `130` bila dihentikan Ctrl+C (SIGINT) dan `143` bila dihentikan SIGTERM.

## Kunci berkas keluaran

Dua `render.mjs` yang menulis ke `--out` yang sama akan saling menimpa berkas sementara (`<out>.sementara`) dan hasil akhir tanpa pesan. Karena itu setiap render (video maupun `--still`) mengambil kunci eksklusif `<out>.lock` di folder `--out` **sebelum** Chromium diluncurkan dan sebelum berkas apa pun ditulis:

- **Render kedua ditolak** dengan kode keluar `4` dan pesan `--out ... sedang dipakai render lain (kunci ...: PID n, di host, mulai ...). Tunggu sampai selesai, atau pakai --out lain.` Ia tidak menyentuh berkas keluaran, berkas sementara, maupun kunci milik render pertama. Validasi argumen dan props (kode keluar `2`) terjadi sebelum kunci diambil, jadi tidak pernah membuat atau menghapus kunci.
- **Atomik beserta isinya:** isi kunci ditulis lebih dulu ke berkas sementara unik `<out>.lock.baru-<pid>-<token>` di folder yang sama, lalu dipasang sebagai kunci dengan `link` (gagal bila kunci sudah ada, jadi tetap eksklusif); render lain tidak pernah melihat kunci kosong milik render yang hidup. Berkas sementara dihapus di semua jalur. Di sistem berkas tanpa hard link dipakai `open` eksklusif (`wx`) sebagai cadangan. Isinya JSON (`pid`, `host`, `mulai`, `token`, `out`) hanya untuk diagnosis dan pemeriksaan kunci basi; isi kunci tidak memengaruhi keluaran, dan byte MP4 atau PNG tanpa kontensi sama persis dengan sebelum fitur ini. Nama jalur ke folder yang sama lewat symlink berbagi satu kunci (folder dinormalkan dengan `realpath`).
- **Dilepas** saat render selesai, gagal, atau dihentikan SIGINT/SIGTERM (kode keluar `130`/`143`), setelah berkas sementara dibersihkan, dan hanya bila isi kunci masih memuat token pemegangnya (kunci milik render lain tidak pernah dihapus oleh kesalahan). Kunci tidak dilepas bila proses mati tanpa sempat membersihkan (mis. SIGKILL atau mesin mati); itu ditangani sebagai kunci basi.
- **Kunci basi:** bila pemilik tercatat (PID, host sama) sudah tidak berjalan, kunci diambil alih dengan peringatan `kunci basi diambil alih: ...` dan render berjalan. Pemeriksaan hanya membaca (`process.kill(pid, 0)` tidak mengirim sinyal); renderer tidak pernah menghentikan proses mana pun karena kunci. Kunci dari host lain, atau dari PID yang kebetulan dipakai ulang proses lain, dianggap masih hidup (render ditolak, bukan menimpa); hapus berkas `.lock` itu secara manual bila yakin tidak ada render yang berjalan. Kunci yang kosong atau rusak ditolak selama lebih muda dari 10 detik (pemiliknya mungkin sedang menulis) dan diambil alih setelahnya.
- **Cakupan:** hanya satu jalur `--out`. Folder cache segmen sudah aman per entri (penulisan atomik) dan tidak dikunci; berkas `--md5-tangkapan` tidak dikunci. Render ke `--out` berbeda tetap boleh berjalan serentak. Render massal (beberapa keluaran sekaligus) bukan bagian dari kunci ini.
- Berkas `<out>.lock` ada selama render; jangan commit (folder `out/` sudah dikecualikan).

## Jaringan dan font

Render tidak boleh bergantung pada sumber luar. Secara bawaan Chromium dijalankan dengan semua permintaan selain `file:`, `data:`, `about:`, dan `blob:` dicegat dan dibatalkan: HTTP/HTTPS (gambar, CSS, skrip, font, `fetch`, `sendBeacon`, ...) lewat `context.route`, dan WebSocket lewat `routeWebSocket` (route biasa tidak menutup WebSocket). Setiap permintaan yang diblokir dicatat.

- Render **gagal dengan kode keluar `3`** dan mencetak jumlah serta daftar URL yang diblokir (metode, URL, jenis sumber; maksimal 20 baris). Pemeriksaan berjalan di probe dan di setiap pekerja segmen: setelah halaman dimuat, setelah setiap frame, dan sebelum encode selesai, jadi render berhenti segera (pekerja lain dihentikan) dan tidak ada `.mp4` yang ditulis; mode `--still` tidak menulis PNG. Bila ada galat lain yang menyertai, ia dicetak sebagai "galat yang menyertai".
- **Komposisi yang dibuka lewat `http(s)://`** (mis. server pengembangan) hanya boleh meminta asalnya sendiri (host dan port yang sama, termasuk `ws:`); asal lain diblokir.
- `--izinkan-jaringan` mematikan semua pemblokiran dengan peringatan. Pakai hanya untuk pratinjau; jangan untuk render rilis.
- Aset harus berupa berkas lokal yang tercatat: lihat [aset.md](aset.md) dan `bun run aset`.
- Batasan: yang dicegat adalah permintaan yang dikirim halaman lewat jaringan browser. Pra-koneksi (`<link rel="preconnect">`, DNS prefetch) tidak lewat mekanisme pencegat dan tidak dicatat (tidak ada data halaman yang terkirim lewatnya); perilaku pencegat pada `<iframe>`/`<object>` bersumber `file:` belum diuji.

Sebelum frame pertama renderer memuat eksplisit setiap `@font-face` (`FontFace.load()` untuk semua `document.fonts`), baru menunggu `document.fonts.ready` dan semua gambar. `document.fonts.ready` saja tidak memuat face yang belum dipakai DOM awal, sehingga elemen berfont yang dibuat di dalam `render()` bisa diukur dengan font cadangan (terukur: lebar 168,6 px lalu 189,8 px). `@font-face` yang gagal dimuat (berkas hilang atau format tak didukung) menggagalkan render (kode keluar `1`, pesan `font gagal dimuat: ...`) alih-alih diam-diam memakai font cadangan. Sebagai jaring pengaman, setelah `renderFrame(n)` face yang baru ditambahkan di dalam `render()` (mis. `new FontFace(...)` + `document.fonts.add`) juga dimuat sebelum tangkapan; ukuran teks yang diukur di dalam render yang sama tetap tanggung jawab komposisi (tunggu `face.load()` di `render` async).

**Gambar yang muncul saat `render()` (KP-145).** Gambar yang sudah ada di DOM sebelum frame pertama ditunggu seperti di atas. `<img>` yang baru dibuat atau berganti `src` di dalam `render()` dimuat dan didekode Chromium secara asinkron, sehingga di mesin berbeban tangkapan pertama yang memakainya bisa terjadi sebelum gambar tergambar (terukur pada fixture 1920x1080 yang membuat `<img>` tepat di frame target, start dingin dengan pemanasan: 49 dan 56 dari 160 tangkapan berbeda dari mayoritas pada 16 sesi paralel, dan 4 dari 30 tanpa beban). Karena itu, sesudah `renderFrame(n)` dan jaring pengaman font, renderer menunggu setiap `<img>` yang baru muncul di dokumen atau berganti sumber: tiap pasangan (elemen, `currentSrc`) satu kali, sampai `load` atau `error`, lalu `decode()`. Pada fixture yang sama hasilnya 1 hash unik dari 160 tangkapan, dua kali pengulangan. `<img loading="lazy">` dilewati karena Chromium sengaja tidak memuatnya sampai mendekati viewport. Gambar yang gagal dimuat tidak menahan tangkapan dan tidak menggagalkan render (galat sumber tetap tercetak sebagai `[halaman] ...`, seperti sebelumnya); gambar yang belum selesai dalam **15 detik** menggagalkan render (kode keluar `1`, pesan `gambar belum selesai dimuat dalam 15 detik setelah renderFrame(n): <URL>`) alih-alih menangkap frame tanpa gambar. Jaring ini ada di `scripts/render-sesi.mjs`, jadi berlaku untuk semua pemakai sesi (render, segmen, `--still`, `lembar`, `cek`); bila semua gambar sudah siap saat tangkapan, byte PNG dan MP4 tidak berubah (md5 templat contoh sama sebelum dan sesudah). Hash `render-sesi.mjs` ada di kunci global cache segmen, jadi cache segmen yang dibuat sebelum perubahan ini tidak dipakai ulang (benar secara semantik; byte hasil render ulang tetap sama). Uji: `scripts/uji-independensi-frame.mjs` kasus (f), dengan gambar yang ditahan server loopback sampai uji melepasnya.

**Batas yang tersisa (belum ada jaminan).** Hanya `<img>` yang ada di dokumen yang ditunggu. Tidak ditunggu: CSS `background-image` dan `mask-image`, `<image>` di dalam SVG, `<video>` (poster dan frame), `fetch` atau `XMLHttpRequest` yang dipicu di `render()`, gambar yang digambar ke `<canvas>` (termasuk `new Image()` yang tidak dipasang di dokumen, dan frame klip lewat `klipGambar`), dan animasi atau gambar Lottie. awvd tidak mengklaim `--still` atau tangkapan pertama sebuah frame deterministik di start dingin berbeban untuk komposisi yang memuat sumber daya itu secara tertunda di dalam `render()`. Mitigasi: pra-muat sumber daya di luar `render()` (sebelum `defineVideo`, dan tunggu `load` atau `decode()` di komposisi), pakai `<img>` untuk gambar, dan untuk frame yang penting bandingkan md5 dua kali `--still`.

## Perintah lain

| Perintah | Fungsi | Dokumen |
| --- | --- | --- |
| `bun run periksa <video.mp4>` | Pemeriksaan mutu pasca-render | [pemeriksaan-mutu.md](pemeriksaan-mutu.md) |
| `bun run render-massal <komposisi> --daftar daftar.json --out-dir DIR` | Satu MP4 per butir daftar props lewat subproses `render.mjs`, validasi semua butir lebih dulu, manifest deterministik, `--lanjut` | [render-massal.md](render-massal.md) |
| `bun run sop <sop.json> --out DIR` | SOP menjadi dokumen cetak dan bahan video | [sop.md](sop.md) |
| `bun run klip <sumber.json> --fps N [--draf]` | Validasi sumber (termasuk kebijakan kutipan dan gerbang GH) dan ekstraksi frame klip | [video-tertanam-audio.md](video-tertanam-audio.md) |
| `bun run audio <rencana.json> --fps N --out F` | Perakit timeline audio | [video-tertanam-audio.md](video-tertanam-audio.md) |
| `bun run narasi <naskah.json> --out DIR [--cache DIR] [--sintesis-ulang] [--selaras whisper]` | Naskah narasi dan WAV beku (atau TTS lokal opsional `sherpa-onnx`, dengan cache dan label suara sintetis) menjadi cue caption VTT/SRT, stempel kata, dan rencana audio; `--selaras whisper` memakai ASR whisper.cpp lokal opsional untuk stempel kata (flag `--whisper-bin`, `--whisper-model`, `--cache-asr`, `--asr-ulang`, `--koreksi-asr`) | [narasi-caption.md](narasi-caption.md#asr-lokal-whispercpp) |
| `bun run narasi transkripsi <audio> --out DIR [--bahasa id] [--fps 30] [--audiens umum]` | Caption dari audio tanpa naskah lewat whisper.cpp lokal opsional; semua keluaran ditandai "hasil ASR, wajib ditinjau manusia" | [narasi-caption.md](narasi-caption.md#caption-dari-audio-tanpa-naskah) |
| `bun run ketukan <audio> [--fps N] [--out ketukan.json]` | Deteksi onset dan ketukan musik (fluks spektral, tempo autokorelasi) menjadi `ketukan.json` berisi tempo, ketukan, dan onset dalam detik dan frame untuk sinkron potongan | [ketukan.md](ketukan.md) |
| `bun run ketukan audit <timeline.json> <ketukan.json> [--ambang-ms N] [--json] [--rapatkan --out F]` | Audit awal butir timeline (track video, overlay, teks, awal transisi) terhadap ketukan terdekat: selisih ms bertanda, kode keluar 0, 1 (melebihi ambang), 2 (masukan tidak sah); `--rapatkan` menulis timeline yang digeser ke ketukan dan divalidasi, tanpa menimpa sumber | [ketukan.md](ketukan.md#audit-potongan-terhadap-ketukan) |
| `bun run analisis-audio <audio> [--fps N] [--out F] [--pita N] [--ambang-db D] [--senyap-min-ms M]` | Analisis audio per frame: level RMS, energi pita logaritmik, dan interval senyap sebagai `analisis-audio.json` berbilangan bulat; helper komposisi `window.AnalisisAudio` (`scripts/analisis-audio.js`). Kode keluar 0, 2 (argumen tidak valid), 1 (galat dekode). Rincian: [analisis-audio.md](analisis-audio.md). |
| `bun run potong-senyap <analisis-audio.json \| audio> [--timeline F --butir ID --out F]` | Rencana potong jeda senyap deterministik (frame bilangan bulat) dan penerapan ke satu butir klip `timeline.json` yang divalidasi sebelum ditulis | [potong-senyap.md](potong-senyap.md) |
| `bun run potong-kata <kata.json> [--adegan ID \| --offset-frame N] [--buang 12-15,40] [--analisis analisis-audio.json] [--rencana F]`, `bun run potong-kata --terapkan rencana.json --timeline F --butir ID --out F` | Rencana potong per kata dari stempel kata (pengisi ucapan dan kata pilihan, opsional digabung dengan senyap) dalam format rencana `potong-senyap`; penerapan ke timeline hanya dari rencana berstatus `ditinjau` | [potong-kata.md](potong-kata.md) |
| `bun run timeline periksa [timeline.json] [--klip-props F] [--ketat] [--json] [--draf]` | Validator `timeline.json` (skema 1) fail-closed: skema, rujukan ke `aset.json` dan `sumber.json` nyata, tumpang tindih dan transisi, waktu klip, audio, atribusi, kutipan; kode keluar 2 untuk timeline tidak valid. Tidak menulis berkas; render menyusul | [timeline.md](timeline.md) |
| `bun run reframe periksa <reframe.json> [--durasi N]`, `bun run reframe saran <video> [--keluar 1080x1920] [--fps N] [--out reframe.json]` | Reframe 16:9 ke 9:16: validasi `reframe.json` (skema, teks sumber terpotong, teks keluaran di area aman 9:16) dan saran keyframe fokus heuristik tanpa model (opsional, wajib ditinjau) | [reframe.md](reframe.md) |
| `bun run pelajari <video-lokal> --sumber-sah CARA` | Statistik gaya dari video lokal yang sah dimiliki (ritme potongan, palet, kenyaringan, pola); laporan JSON/Markdown | [pelajari-reaction.md](pelajari-reaction.md) |
| `bun run kutipan -- periksa\|hash <sumber.json>` | Periksa kebijakan kutipan wajar; hitung hash gerbang hukum GH | [pelajari-reaction.md](pelajari-reaction.md#bun-run-kutipan) |
| `bun run konsep -- <subperintah>` | Konsep video: jenis, alur, brief, persetujuan; artefak opsional `perlakuan` (`baru`, `periksa`) dan `fakta periksa [--naskah]` | [konsep-jenis-alur.md](konsep-jenis-alur.md) |
| `bun run props periksa <props.json> [--skema F] [--json] [--out F]` | Periksa props terhadap skema props bertipe (validator yang sama dengan `render.mjs`, tanpa browser); `--out` menulis props dengan nilai bawaan diterapkan; kode keluar 0 sah, 2 tidak sah | [props-skema.md](props-skema.md) |
| `bun run gaya-visual -- daftar \| periksa <gaya.json> \| terapkan <id\|gaya.json\|--semua> [--props F] [--kurangi-gerak] [--out F]` | Gaya visual sebagai data: daftar gaya bawaan, validasi fail-closed (kontras, palet buta warna, font lokal), dan props deterministik untuk `--props-file` | [gaya-visual.md](gaya-visual.md) |
| `bun run aset tambah\|impor\|periksa` | Aset (gambar, logo, ikon, SVG, font, audio): manifest `aset.json`, validasi, pembersih SVG, konversi sRGB, atribusi | [aset.md](aset.md) |
| `bun run uji` | Seluruh uji otomatis | [README](../README.md#perintah-utama) |

## Changelog

### 2026-12-07 - v1.20.0

- Bagian Jaringan dan font: jaring pengaman gambar (`<img>` baru atau berganti `src` di dalam `render()` ditunggu `load`/`error` lalu `decode()` sebelum tangkapan, batas 15 detik gagal dengan kode keluar `1`, `loading="lazy"` dilewati) dan daftar batas yang tersisa (sumber daya selain `<img>` tidak ditunggu) beserta mitigasinya (#189, KP-145).

### 2026-12-07 - v1.19.0

- Tabel Perintah lain memuat `bun run potong-kata` (#169), `bun run gaya-visual` (#172), dan subperintah `perlakuan` serta `fakta` di baris `bun run konsep` (#173); `render.mjs` tidak berubah.

### 2026-12-06 - v1.18.1

- §Kunci berkas keluaran: mekanisme atomik dijelaskan ulang. Isi kunci ditulis ke berkas sementara unik lalu dipasang dengan `link`, sehingga render lain tidak pernah melihat kunci kosong milik render yang hidup (sebelumnya penolakan sesekali bertuliskan `isi kunci tidak terbaca`). Perilaku, kode keluar `4`, dan format isi kunci tidak berubah (#181).

### 2026-12-06 - v1.18.0

- Tabel Perintah lain memuat `bun run potong-senyap` (rencana potong jeda senyap, #152); `render.mjs` tidak berubah.

### 2026-12-06 - v1.17.0

- Flag `--blur-gerak N` dan `--sudut-rana S` serta bagian Motion blur sub-frame (F9/08, #157, KP-135): N tangkapan pecahan per frame dirata-ratakan `tmix`, sudut rana bawaan 180 derajat dipusatkan, hanya mp4 dan komposisi `subFrame: true`, biaya sekitar N kali, penolakan kode 2, N dan sudut masuk kunci cache hanya bila dipakai; `--md5-tangkapan` per tangkapan; kode keluar 2 diperluas. Perilaku tanpa flag tidak berubah.

### 2026-12-06 - v1.16.0

- Flag `--format mp4|webm|png|gif` dan bagian baru Format keluaran: WebM VP9 beralfa `yuva420p` dengan Opus, urutan PNG beralfa di folder (`--out` folder, `frame-<nomor>.png`), GIF berpalet dua-pass; syarat latar transparan di komposisi; webm dan gif serial, png paralel, hanya mp4 yang memakai cache segmen; kombinasi tidak sah keluar dengan kode 2 sebelum Chromium (F9/07, #156, KP-134). **Memengaruhi repo proyek:** flag baru dan `render-sesi.mjs` memperoleh opsi `transparan`. Tanpa `--format`, pesan, kunci cache, dan byte MP4 tidak berubah.

### 2026-12-06 - v1.15.0

- Tabel Perintah lain memuat `bun run render-massal` (render massal dari daftar props, #151); `render.mjs` tidak berubah.

### 2026-12-06 - v1.14.0

- Bagian baru Kunci berkas keluaran dan kode keluar `4`: render kedua ke `--out` yang sama ditolak sebelum Chromium, kunci basi diambil alih dengan peringatan, kunci dilepas saat selesai, galat, dan sinyal (F9/01, #150, KP-128). **Memengaruhi repo proyek:** kode keluar baru dan berkas `<out>.lock` sementara di folder keluaran. Byte MP4 dan PNG tanpa kontensi tidak berubah.

### 2026-12-06 - v1.13.0

- Flag `--skema-props` dan penemuan otomatis `props.skema.json` di folder komposisi: props divalidasi sebelum Chromium diluncurkan (kode keluar 2 dengan jalur kunci), nilai bawaan skema diterapkan sebelum probe, pekerja, dan kunci cache segmen; baris `bun run props periksa` di Perintah lain (F8/08, #127, KP-124). Tanpa skema, perilaku, pesan, kunci cache, dan byte MP4 tidak berubah.

### 2026-12-06 - v1.12.0

- Tabel Perintah lain memuat `bun run analisis-audio` (analisis audio per frame, #126); `render.mjs` tidak berubah.

### 2026-12-06 - v1.11.0

- Bagian Render paralel dan segmen: `--disable-partial-raster` pada peluncuran Chromium (tangkapan frame tidak bergantung riwayat, #119, KP-116), kunci cache segmen berubah otomatis, dan catatan pemanasan 2 frame yang tetap dipertahankan. **Byte MP4 dapat berubah satu kali** untuk komposisi yang peka (mis. `transisi-galeri`).

### 2026-12-06 - v1.10.0

- Tabel Perintah lain memuat `bun run ketukan audit` (audit potongan timeline terhadap ketukan, #125); `render.mjs` tidak berubah.

### 2026-11-08 - v1.9.0

- Menambahkan `--cache-segmen`, `--cache-dir`, dan `--cache-maks` (opt-in, bawaan mati) dan bagian Cache segmen: kunci global dan per segmen, manifest berkas yang dimuat halaman direkam per pekerja saat render, fail-safe, integritas (atomik, sha256), lanjut setelah gagal, pangkas LRU, pengukuran. Kode keluar `2` juga untuk `--cache-maks` tidak valid (isu #46).

### 2026-11-08 - v1.8.1

- Tahap akhir audio dan subtitle memakai `-t` dari jumlah frame alih-alih `-shortest`; subtitle yang berakhir lebih awal tidak lagi memotong video dan audio (isu #79).

### 2026-11-08 - v1.8.0

- Semua render video memakai jalur segmen (segmen tetap `4 x round(fps/2)` frame, tiap segmen satu proses Chromium dan encode video-saja, gabung `-c copy`, audio dan kenyaringan di tahap akhir `-c:v copy`); serial adalah `--paralel 1` dan keluaran MP4 sama untuk N berapa pun. Menambahkan flag `--paralel`, `--tangkap png|jpeg` (jpeg = draf), dan `--md5-tangkapan`, bagian Render paralel dan segmen, pemanasan 2 frame di semua mode, `-threads 2` x264, keluaran ditulis atomik (`.sementara`), dan kode keluar `130`/`143`. Byte MP4 berubah satu kali dibanding renderer lama (catatan migrasi di Encode video).

### 2026-11-08 - v1.7.0

- Tabel Perintah lain: `bun run reframe periksa|saran`; `render.mjs` tidak berubah.

### 2026-11-07 - v1.6.0

- Tabel Perintah lain: `bun run timeline periksa`; `render.mjs` tidak berubah.

### 2026-11-07 - v1.5.0

- Baris `bun run narasi`: flag `--selaras whisper` dan flag ASR; baris baru `bun run narasi transkripsi`; `render.mjs` tidak berubah.

### 2026-11-07 - v1.4.0

- Tabel Perintah lain: `bun run ketukan`; `render.mjs` tidak berubah.

### 2026-11-07 - v1.3.1

- Baris `bun run narasi`: flag `--cache` dan `--sintesis-ulang` untuk mesin TTS; `render.mjs` tidak berubah.

### 2026-11-07 - v1.3.0

- Tabel Perintah lain: `bun run narasi`; `render.mjs` tidak berubah.

### 2026-11-07 - v1.2.1

- `--skala X` dengan `X < 1` kini menangkap frame pada skala 1 lalu memperkecilnya dengan `ffmpeg` (lanczos); sebelumnya `clip.scale < 1` menghasilkan raster yang berbeda acak antar render (isu #26). Keluaran skala 1 tidak berubah.

### 2026-11-07 - v1.2.0

- Tabel Perintah lain: `bun run pelajari`, `bun run kutipan`, dan flag `--draf` pada `bun run klip`; `render.mjs` tidak berubah.

### 2026-11-07 - v1.1.0

- Menambahkan `--izinkan-jaringan`, kode keluar `3`, dan bagian Jaringan dan font: pemblokiran semua permintaan non-lokal (HTTP, HTTPS, WebSocket) secara bawaan, pemuatan eksplisit setiap `@font-face` sebelum frame pertama, dan galat jelas untuk font yang gagal dimuat.
- Menambahkan `bun run aset` ke tabel Perintah lain.

### 2026-11-07 - v1.0.0

- Dokumen baru, dipindah dari README v1.10.0 (§Flag CLI); isi dipertahankan.
- Menambahkan tabel Perintah lain sebagai penunjuk ke dokumen perintah masing-masing.
