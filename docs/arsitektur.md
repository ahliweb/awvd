# Arsitektur awvd

## Metadata

- Version: `v1.10.0`
- Last updated: `2026-12-07`
- Changeset: `§Memakai awvd di repo proyek: repo proyek boleh mengunci tag rilis (v0.1.0) selain SHA; tag tidak dipindah; baca CHANGELOG sebelum memperbarui selama 0.y.z (KP-147). Sebelumnya: Alur render, Protokol window.video dan renderFrame, dan Aturan determinisme: `<img>` yang baru muncul atau berganti src di dalam render() ditunggu sebelum tangkapan, batas 15 detik, dan batas untuk sumber daya selain `<img>` (#189, KP-145).`

Dokumen ini menjelaskan cara awvd bekerja: dari komposisi web sampai MP4, kontrak antara komposisi dan renderer, aturan yang menjaga hasil tetap deterministik, serta peran awvd sebagai upstream bagi repo proyek video. Referensi rinci ada di [api-runtime.md](api-runtime.md) dan [cli.md](cli.md).

## Alur render

```mermaid
flowchart LR
    K[Komposisi HTML<br/>defineVideo + render] --> O[render.mjs<br/>probe, bagi segmen tetap]
    L[Kunci keluaran out.lock<br/>kode 4 bila dipegang lain] -.sebelum Chromium.-> O
    O --> P1[Pekerja 1..N<br/>Chromium + renderFrame n<br/>screenshot PNG]
    P1 --> F[ffmpeg per segmen<br/>x264 video-saja -> MPEG-TS]
    F --> G[Gabung -c copy<br/>+faststart, verifikasi PTS]
    A[Audio / subtitle<br/>opsional] --> Z[Tahap akhir tunggal<br/>-c:v copy]
    G --> Z
    Z --> M[MP4 H.264 High<br/>yuv420p, BT.709]
    CS[(Cache segmen<br/>opsional)] -.hit: lewati pekerja.-> G
    F -.simpan.-> CS
```

Rentang frame dibagi menjadi segmen berukuran tetap (`4 x round(fps/2)` frame, kelipatan GOP) yang tidak bergantung jumlah pekerja. Setiap segmen dirender pekerja `scripts/render-segmen.mjs` di proses Chromium sendiri: PNG dialirkan langsung ke stdin ffmpeg (tidak ada berkas sementara per frame) dan menghasilkan satu aliran H.264 video-saja yang diremux ke MPEG-TS. `render.mjs` menggabung segmen dengan concat demuxer `-c copy` (tanpa encode ulang), memverifikasi jumlah frame dan PTS, lalu, bila ada audio atau subtitle, memasangnya di satu tahap akhir dengan `-c:v copy` (kenyaringan dua-pass tetap tahap tunggal). Serial adalah satu pekerja di jalur yang sama, sehingga MP4 byte-identik untuk jumlah pekerja berapa pun. Alasan, parameter, dan batasannya ada di [cli.md](cli.md#render-paralel-dan-segmen).

Sebelum Chromium diluncurkan (juga untuk `--still`), `render.mjs` mengambil kunci eksklusif `<out>.lock` supaya dua render ke `--out` yang sama tidak saling menimpa berkas sementara dan hasil: render kedua keluar dengan kode 4 tanpa menyentuh berkas pertama, kunci basi (pemilik tidak lagi berjalan, hanya dibaca tanpa sinyal) diambil alih dengan peringatan, dan kunci dilepas saat selesai, galat, dan sinyal. Isi kunci hanya untuk diagnosis sehingga keluaran tanpa kontensi sama persis; rincian di [cli.md](cli.md#kunci-berkas-keluaran).

**Format keluaran (`--format`, bawaan `mp4` = seluruh alur di atas, tanpa perubahan).** Pekerja segmen yang sama menghasilkan bentuk lain dengan akhir berbeda; hanya mp4 yang punya penggabungan segmen MPEG-TS dan cache:

```mermaid
flowchart LR
    T[Tangkapan PNG per frame<br/>Chromium] --> X{--format}
    X -->|mp4| M[x264 per segmen, gabung -c copy]
    X -->|webm| W[satu segmen: libvpx-vp9 yuva420p<br/>latar transparan, Opus di tahap akhir]
    X -->|png| P[berkas tangkapan apa adanya<br/>frame-N.png, latar transparan]
    X -->|gif| G[berkas antara tanpa rugi,<br/>palettegen lalu paletteuse]
```

`webm` dan `png` meminta sesi browser menjadikan latar bawaan halaman transparan (`bukaSesi({ transparan: true })`, satu panggilan CDP; tanpa itu jalur tangkapan tidak berubah), sehingga komposisi tanpa `background` pada `html`/`body` menghasilkan alfa asli. `webm` dan `gif` dirender serial sebagai satu segmen utuh (tanpa penggabungan wadah, jadi `--paralel` diabaikan); `png` memakai segmen tetap yang sama dengan mp4 dan tiap pekerja menulis berkas `frame-<nomor>.png` ke folder sementara yang dipasang atomik setelah lengkap. Kombinasi flag yang tidak sah ditolak sebelum Chromium (kode keluar 2). Rincian: [cli.md](cli.md#format-keluaran).

**Motion blur sub-frame (`--blur-gerak N`, opt-in, hanya mp4; bawaan mati = seluruh alur di atas tanpa perubahan).** Untuk komposisi yang menyatakan `defineVideo({ subFrame: true })`, tiap frame ditangkap N kali pada waktu pecahan di sekitar waktu frame, lalu N tangkapan dirata-ratakan menjadi satu frame sebelum encode yang sama:

```mermaid
flowchart LR
    S["Frame n"] --> K["N tangkapan pada frame<br/>n + offset(k), k = 0..N-1<br/>renderFrame(f, pecahan)"]
    K --> I["ffmpeg pada fps x N:<br/>tmix bobot rata, ambil tiap N"]
    I --> E["Filter dan x264 yang sama<br/>satu frame per n"]
```

`render.mjs` membaca pernyataan `subFrame` di probe (sebelum pekerja; komposisi tanpa itu ditolak dengan kode keluar 2) dan menolak lebih dulu, sebelum Chromium, `--blur-gerak` di luar 2..16, `--sudut-rana` di luar 1..360, `--still`, dan `--format` selain mp4. Pekerja segmen mengirim N tangkapan per frame ke ffmpeg dengan laju masukan `fps x N`; filter `tmix` (bobot 1 semua, pembagi tetap, bilangan bulat 8 bit) merata-ratakan jendela N tangkapan, hanya keluaran ke-N tiap kelompok yang dipertahankan, dan PTS kembali ke kelipatan frame, sehingga segmen tetap (berisi frame utuh) tidak bergantung segmen lain dan penggabungan segmen, verifikasi PTS, audio, dan cache berjalan seperti biasa. N dan sudut rana masuk kunci cache segmen hanya bila dipakai. Rincian flag, sudut rana, dan biaya ada di [cli.md](cli.md#motion-blur-sub-frame) dan [batasan.md](batasan.md).

Dengan `--cache-segmen` (opt-in), `render.mjs` mencari tiap segmen di cache sebelum meluncurkan pekerja: segmen yang kunci globalnya (lingkungan, props, konfigurasi, flag, ukuran segmen) dan rentangnya sama, serta manifest berkas yang dimuat halaman (direkam pekerja saat render, sha256) masih cocok, diambil dari cache tanpa Chromium dan ffmpeg; sisanya dirender pekerja lalu disimpan atomik segera setelah selesai. Hasil akhirnya byte-identik dengan render tanpa cache karena segmen yang sama dikunci oleh semua masukan yang memengaruhi byte-nya dan gabungan tetap diverifikasi. Kunci, fail-safe, dan integritasnya ada di [cli.md](cli.md#cache-segmen).

## Konsep komposisi

Video adalah fungsi murni dari nomor frame. Komposisi memuat `scripts/runtime.js`, memanggil `defineVideo`, dan menggambar ulang DOM di `render(frame, ctx)`.

```html
<script src="../../scripts/runtime.js"></script>
<script>
  defineVideo({
    width: 1280, height: 720, fps: 30, durationInFrames: 180,
    render(frame, ctx) {
      const { judul } = ctx.props;
      document.getElementById("judul").textContent = judul ?? "";
      document.getElementById("judul").style.opacity =
        fade(frame, ctx.durationInFrames);
    },
  });
</script>
```

- `render` boleh `async`; renderer menunggu hasilnya dan `document.fonts.ready` sebelum mengambil screenshot.
- `props` datang dari `--props`/`--props-file` (menjadi `window.videoProps`) atau `?props=` saat pratinjau.
- Contoh lengkap: [`templates/contoh-dasar/`](../templates/contoh-dasar/).

## Protokol window.video dan renderFrame

Kontrak antara komposisi dan renderer hanya tiga hal: `window.videoProps` (masuk), `window.video` (keluar), dan `renderFrame(n)` (dipanggil per frame). `defineVideo` ([api-runtime.md](api-runtime.md)) membuat `window.video`. Urutan berikut dijalankan dalam satu sesi browser (`scripts/render-sesi.mjs`): oleh `render.mjs` untuk probe konfigurasi dan mode `--still`, dan oleh setiap pekerja segmen (`scripts/render-segmen.mjs`) untuk segmennya sendiri; `R` di bawah adalah proses yang memegang sesi itu.

```mermaid
sequenceDiagram
    participant R as render.mjs
    participant H as Halaman komposisi
    participant F as ffmpeg
    R->>H: pasang pemblokiran jaringan (hanya file:, data:, about:, blob:)
    R->>H: suntik window.videoProps sebelum skrip halaman berjalan
    R->>H: buka halaman (file:// atau URL)
    H-->>R: window.video siap (batas 15 detik)
    R->>H: muat setiap @font-face, lalu tunggu document.fonts.ready dan semua gambar
    Note over R,H: pekerja segmen: 2 frame pemanasan (dirender, ditangkap, dibuang)
    loop setiap frame n pada segmen
        R->>H: await renderFrame(n)
        H-->>R: DOM digambar ulang untuk n
        R->>H: tunggu face font dan <img> yang baru muncul atau berganti src (batas 15 detik)
        R->>F: screenshot PNG ke stdin
        Note over R: ada permintaan diblokir? render gagal, kode keluar 3
    end
    R->>F: tutup stdin, tunggu encode selesai
```

| Elemen | Arah | Isi |
| --- | --- | --- |
| `window.videoProps` | renderer ke komposisi | Objek props dari `--props`/`--props-file`, disuntik sebelum skrip halaman berjalan; tersedia sebagai `ctx.props` di `render`. Bila komposisi punya skema props (`props.skema.json` atau `--skema-props`), yang disuntik adalah props **setelah** divalidasi dan diberi nilai bawaan oleh `render.mjs`, sebelum Chromium diluncurkan ([props-skema.md](props-skema.md)). Saat pratinjau datang dari `?props=` (tidak divalidasi). |
| `window.video` | komposisi ke renderer | `{ width, height, fps, durationInFrames, subFrame, renderFrame(n, opsi) }`. Renderer menunggu paling lama 15 detik; tanpa itu render gagal dengan kode keluar `1`. Keempat angka harus positif. `subFrame` (boolean, bawaan `false`) menyatakan komposisi aman menerima frame pecahan; bukan bagian konfigurasi yang masuk kunci cache. |
| `renderFrame(n)` | renderer memanggil | Membulatkan `n`, menolak di luar `0..durationInFrames-1`, dan berjalan berurutan (satu pada satu waktu). Boleh `async`; renderer menunggu hasilnya. |
| `renderFrame(f, { pecahan: true })` | renderer memanggil, hanya untuk `--blur-gerak` | Memakai `f` pecahan apa adanya (`ctx.frame` dan `ctx.detik = f / fps`), hanya bila komposisi menyatakan `subFrame: true`; selain itu ditolak dengan galat jelas. Rentang sama dengan `renderFrame(n)` (`Math.round(f)` di `0..durationInFrames-1`). Tanpa opsi itu perilaku lama tidak berubah. Perilaku helper pada frame pecahan: [api-runtime.md](api-runtime.md#frame-pecahan-subframe). |

Langkah renderer sesudah `window.video` siap: viewport diatur ke `width` x `height` komposisi; renderer memuat eksplisit setiap `@font-face` (`FontFace.load()` untuk semua `document.fonts`; render gagal bila ada yang gagal dimuat), menunggu `document.fonts.ready` dan semua `<img>` (render gagal bila ada gambar rusak); tiap frame ditangkap sebagai PNG lewat CDP dengan `clip.scale` = `max(--skala, 1)` (layout tetap, raster dibuat ulang tajam untuk skala di atas 1); untuk `--skala` di bawah 1 `ffmpeg` memperkecil tangkapan skala 1 ke ukuran akhir (lanczos), karena `clip.scale` di bawah 1 menghasilkan raster yang berbeda acak pada batas tile; PNG dialirkan ke stdin ffmpeg tanpa berkas sementara. Chromium diluncurkan dengan `--disable-partial-raster` (raster parsial membuat piksel frame bergantung pada riwayat tangkapan; KP-116). Sebelum frame pertama setiap segmen, dua frame pemanasan dirender dan ditangkap lalu dibuang; sebelum raster penuh, dua tangkapan pertama sebuah proses Chromium bisa berbeda beberapa piksel dari frame yang sama di tengah proses, kini terukur nol dan pemanasan tetap sebagai jaring pengaman. `--tangkap jpeg` mengganti PNG dengan JPEG hanya untuk pratinjau draf. Setelah setiap `renderFrame(n)` dan sebelum tangkapan, renderer menunggu face font yang baru ditambahkan dan setiap `<img>` yang baru muncul di dokumen atau berganti `src` (load atau error, lalu `decode()`; `loading="lazy"` dilewati; lewat 15 detik render gagal dengan kode keluar `1`), karena Chromium memuat dan mendekode gambar secara asinkron dan tangkapan pertama yang memakainya di mesin berbeban bisa mendahuluinya (KP-145; rincian dan batas di [cli.md](cli.md#jaringan-dan-font)). Mode `--still N` menjalankan pemanasan yang sama lalu `renderFrame(N)` satu kali dan menyimpan PNG.

Validasi props terjadi di `render.mjs` sebelum sesi browser mana pun dibuka (probe, `--still`, dan pekerja segmen semuanya menerima props hasil yang sama, dan kunci cache segmen memakainya): props yang tidak sah menurut skema menghentikan render dengan kode keluar `2` tanpa meluncurkan Chromium. Tanpa skema, props disuntikkan apa adanya.

Mode URL untuk pratinjau dan debug (tanpa query, halaman diam menunggu renderer): `?preview`, `?frame=N`, `?props={...}`. Rinciannya ada di [api-runtime.md](api-runtime.md#mode-url).

## Aturan determinisme

Dua render dari komposisi dan props yang sama harus menghasilkan frame identik (diverifikasi oleh `bun run uji` lewat `framemd5`), untuk jumlah pekerja `--paralel` berapa pun: MP4 byte-identik dan tangkapan PNG per frame sama dengan tangkapan berurutan satu proses (diverifikasi oleh `scripts/uji-render-paralel.mjs`). Syaratnya ada di renderer: segmen berukuran tetap, `-threads` x264 dipatok, raster penuh, dan pemanasan 2 frame ([cli.md](cli.md#render-paralel-dan-segmen)); `scripts/uji-independensi-frame.mjs` menguji bahwa tangkapan sebuah frame sama untuk urutan tangkapan apa pun; komposisi hanya perlu mematuhi aturan di bawah. Pelanggaran yang jelas (waktu nyata, acak tak ber-seed, timer, CSS animation atau transition, URL non-lokal, komposisi tanpa `defineVideo`) dapat ditangkap lebih awal, tanpa browser, oleh `bun run lint-komposisi` ([lint-komposisi.md](lint-komposisi.md)); lint heuristik dan tidak menggantikan uji determinisme.

- Seluruh gerak hanya berasal dari `frame` atau `ctx.detik`.
- Motion blur sub-frame (`--blur-gerak`) tidak melonggarkan aturan ini: `render(frame)` tetap fungsi murni dari `frame`, yang kini boleh pecahan. Sampel berada pada offset tetap `((2k + 1) / (2N) - 1/2) x sudut / 360` frame (k = 0..N-1; simetris, berbobot rata), dihitung dari N dan sudut saja, dan perata-rataannya bilangan bulat dengan pembagi tetap di ffmpeg (`tmix`); jadi dua render, `--paralel` berapa pun, dan render dari cache menghasilkan MP4 byte-identik (diuji `scripts/uji-blur-gerak.mjs`). Komposisi yang menyatakan `subFrame: true` bertanggung jawab agar `render` benar-benar kontinu dari waktu.
- Jangan pakai `Date.now()`, `performance.now()`, `setTimeout`/`setInterval`, atau `requestAnimationFrame` untuk menggerakkan animasi.
- Jangan pakai `Math.random()`; pakai `acak(seed)`.
- Jangan pakai CSS animation atau transition; runtime menyuntikkan aturan yang mematikannya.
- Font dan gambar harus termuat sebelum frame pertama; renderer memuat eksplisit setiap `@font-face`, menunggu `document.fonts.ready` dan semua `<img>`, dan gagal bila ada gambar atau font rusak. `<img>` yang baru dibuat atau berganti `src` di dalam `render()` juga ditunggu sebelum tangkapan (KP-145). Sumber daya lain yang dimuat tertunda di dalam `render()` (CSS `background-image`, `<video>`, `fetch`, gambar di `<canvas>` atau Lottie) tidak ditunggu dan tidak dijamin deterministik di start dingin berbeban; pra-muat di luar `render()` ([cli.md](cli.md#jaringan-dan-font)).
- Tidak ada sumber luar: semua permintaan selain `file:`, `data:`, `about:`, dan `blob:` (HTTP, HTTPS, WebSocket, `fetch`, `sendBeacon`) diblokir dan menggagalkan render dengan kode keluar `3` beserta daftar URL-nya. Aset berupa berkas lokal yang tercatat ([aset.md](aset.md)); rinciannya di [cli.md](cli.md#jaringan-dan-font).
- Cache segmen (`--cache-segmen`) bersandar pada aturan di atas: komposisi yang membaca isi berkas yang sama harus menghasilkan piksel yang sama. Masukan yang tak lewat berkas lokal atau kunci cache (mis. sumber acak, waktu, atau keadaan luar yang lolos dari aturan determinisme) membuat segmen basi dipakai; cache hanya menjamin hasil yang sama untuk masukan yang sama, bukan menutup komposisi yang tidak deterministik ([cli.md](cli.md#cache-segmen)).
- Frame klip digambar ke `<canvas>` lewat `klipGambar` (bukan `<img>`, yang kadang tertangkap dengan frame sebelumnya). Teramati di Chromium mesin pengembangan: kotak berlatar dengan `border-radius` pada posisi pecahan (mis. caption `inline-block` di tengah) menghasilkan 1-2 piksel tepi yang berubah antar-run pada render berurutan; latar bersudut siku atau posisi bulat tidak. Templat `klip-tertanam` memakai latar caption bersudut siku dan lolos uji frame identik.

## Peran repo: upstream

awvd hanya menjadi **upstream**: mesin renderer, runtime, template contoh generik, dan uji. awvd **bukan** repo proyek pengembangan atau pembuatan video. Pekerjaan proyek video berada di repo proyek terpisah, privat atau publik, dengan lisensi pilihan pemilik proyek itu. Penetapan ini adalah keputusan pemilik pada 2026-11-07.

| Masuk awvd | Tidak masuk awvd (masuk repo proyek) |
| --- | --- |
| Renderer `scripts/render.mjs` dan runtime `scripts/runtime.js` | Komposisi proyek (halaman HTML video milik proyek) |
| Uji otomatis dan CI | Props dan naskah proyek |
| Template contoh generik berdata fiktif di `templates/` untuk dokumentasi dan uji | Aset klien atau merek (logo, font, gambar, musik, footage) |
| Dokumentasi API runtime, flag CLI, dan aturan determinisme | Narasi, TTS, dan subtitle proyek |
| Perbaikan dan fitur generik yang berguna bagi semua proyek | Hasil render (MP4, PNG) dan kode khusus proyek |

```mermaid
flowchart LR
    U[awvd<br/>upstream: renderer, runtime,<br/>template generik, uji] -->|bun add, dikunci ke SHA commit| RP[Repo proyek video<br/>privat atau publik]
    RP -->|render.mjs + runtime.js| H[Hasil render<br/>out/*.mp4, tidak di-commit]
    RP -.->|perbaikan atau fitur generik<br/>lewat PR| U
```

Kode khusus proyek tidak masuk awvd. Perbaikan atau fitur yang bersifat generik, yang ditemukan saat mengerjakan proyek, dikirim balik sebagai pull request ke awvd (ikuti [AGENTS.md](../AGENTS.md) §Git dan PR).

### Memakai awvd di repo proyek

Repo proyek memasang awvd sebagai dependensi git Bun yang dikunci ke satu commit:

```bash
bun add "github:ahliweb/awvd#<sha-commit>"
```

Sejak rilis bertag pertama, repo proyek juga boleh mengunci tag rilis, mis. `bun add "github:ahliweb/awvd#v0.1.0"`. Tag tidak dipindah setelah dibuat (KP-147), tetapi SHA commit tetap pilihan paling ketat. Selama versi `0.y.z`, kenaikan minor boleh memuat perubahan tak kompatibel; baca [CHANGELOG.md](../CHANGELOG.md) sebelum memperbarui.

Contoh struktur repo proyek:

```text
package.json                 dependensi awvd (dikunci ke SHA commit)
video/<nama>/index.html      komposisi proyek
video/<nama>/props.json      props dan naskah proyek (data fiktif untuk contoh)
video/<nama>/aset/           font, gambar, audio milik proyek, dicatat lisensinya
out/                         hasil render; diabaikan git (tambahkan ke .gitignore)
```

Komposisi memuat runtime dari paket yang terpasang, dengan jalur relatif dari `video/<nama>/index.html`:

```html
<script src="../../node_modules/awvd/scripts/runtime.js"></script>
```

Render dijalankan dengan renderer dari paket yang sama:

```bash
bun node_modules/awvd/scripts/render.mjs video/<nama>/index.html \
  --out out/<nama>.mp4 --props-file video/<nama>/props.json
```

Prasyarat (Bun, `ffmpeg`, Chromium untuk Playwright) sama dengan [Mulai cepat di README](../README.md#mulai-cepat); flag CLI sama dengan [cli.md](cli.md).

**Menaikkan versi.** Baca [CHANGELOG.md](../CHANGELOG.md) awvd, terutama butir yang ditandai memengaruhi repo proyek, lalu ulangi `bun add "github:ahliweb/awvd#<sha-baru>"` dan render ulang video yang terdampak. Cara lain sengaja tidak dipakai: git submodule (alurnya lebih rumit) serta menyalin atau mem-fork awvd (menyimpang dari upstream).

**Lisensi.** awvd berlisensi MIT. Pemberitahuan MIT ikut terpasang di `node_modules/awvd/LICENSE` dan wajib dipertahankan. Repo proyek boleh memakai lisensi lain, termasuk non-komersial atau source-available, hanya untuk materi orisinal proyeknya sendiri, bukan untuk kode awvd.

## Pemakaian di AhliWeb

- Proyek video AhliWeb dikerjakan di repo proyek terpisah yang memakai awvd sebagai dependensi (lihat [Peran repo: upstream](#peran-repo-upstream)), bukan di repo ini.
- AI agent AhliWeb memakai awvd lewat skill internal `video-terprogram`, yang berisi prosedur membuat dan merevisi video.
- Panduan video formal untuk pemerintah dan swasta mengikuti standar dokumen formal internal AhliWeb; awvd menjadi alat render videonya.

## Changelog

### 2026-12-07 - v1.10.0

- §Memakai awvd di repo proyek: pilihan mengunci tag rilis (`v0.1.0`) selain SHA commit, tag tidak dipindah, dan catatan kenaikan minor yang boleh tak kompatibel selama `0.y.z` (KP-147).

### 2026-12-07 - v1.9.0

- Alur render (diagram dan paragraf) dan Aturan determinisme: `<img>` yang baru muncul atau berganti `src` di dalam `render()` ditunggu sebelum tangkapan (batas 15 detik); sumber daya selain `<img>` tidak ditunggu dan tidak diklaim deterministik di start dingin berbeban (#189, KP-145).

### 2026-12-06 - v1.8.0

- Alur render: diagram dan paragraf Motion blur sub-frame (`--blur-gerak N`, N tangkapan pecahan per frame dirata-ratakan `tmix`, hanya mp4; F9/08, #157, KP-135). Protokol: `window.video.subFrame` dan `renderFrame(f, { pecahan: true })`. Aturan determinisme: offset sampel tetap dan perata-rataan bilangan bulat. Alur bawaan tanpa flag tidak berubah.

### 2026-12-06 - v1.7.0

- Alur render: paragraf dan diagram Format keluaran (`--format mp4|webm|png|gif`, `bukaSesi({ transparan })`, serial untuk webm dan gif, folder atomik untuk png; F9/07, #156, KP-134). Alur mp4 bawaan tidak berubah.

### 2026-12-06 - v1.6.0

- Alur render: kunci berkas keluaran `<out>.lock` sebelum Chromium (juga `--still`), kode keluar 4 untuk render kedua ke `--out` yang sama (F9/01, #150, KP-128). Byte keluaran tanpa kontensi tidak berubah.

### 2026-12-06 - v1.5.0

- Protokol window.video dan renderFrame: `window.videoProps` adalah props setelah validasi skema props dan nilai bawaan diterapkan, dan validasi mendahului sesi browser mana pun (F8/08, #127, KP-124). Tanpa skema tidak ada perubahan.

### 2026-12-06 - v1.4.0

- Aturan determinisme merujuk ke lint statis `bun run lint-komposisi` ([lint-komposisi.md](lint-komposisi.md), #113).

### 2026-12-06 - v1.3.1

- Alur render dan aturan determinisme: `--disable-partial-raster` dan uji independensi frame (#119, KP-116); pemanasan 2 frame tetap.

### 2026-11-08 - v1.3.0

- Alur render: cache segmen opt-in (diagram dan paragraf), dan butir aturan determinisme tentang ketergantungan cache pada determinisme komposisi (isu #46).

### 2026-11-08 - v1.2.0

- Alur render: segmen tetap dengan pekerja paralel (proses Chromium per segmen), gabung `-c copy`, tahap akhir tunggal untuk audio dan subtitle; serial = satu pekerja di jalur yang sama.
- Protokol: sesi browser bersama (`render-sesi.mjs`), pemanasan 2 frame sebelum tiap segmen dan `--still`, `--tangkap jpeg` sebagai draf.
- Aturan determinisme: keluaran identik untuk jumlah pekerja berapa pun dan syarat sisi renderer-nya.

### 2026-11-07 - v1.1.1

- Langkah penangkapan frame memuat jalur skala di bawah 1 (isu #26).

### 2026-11-07 - v1.1.0

- Protokol renderer: pemblokiran semua permintaan non-lokal (kode keluar `3`) dan pemuatan eksplisit setiap `@font-face` sebelum frame pertama ditambahkan ke diagram urutan, langkah renderer, dan aturan determinisme.

### 2026-11-07 - v1.0.0

- Dokumen baru, dipindah dari README v1.10.0 (§Alur render, §Konsep komposisi, §Aturan determinisme, §Peran repo: upstream, §Pemakaian di AhliWeb); isi dipertahankan.
- Menambahkan bagian Protokol window.video dan renderFrame (diagram urutan dan tabel kontrak) berdasarkan perilaku `scripts/render.mjs` dan `scripts/runtime.js`.
