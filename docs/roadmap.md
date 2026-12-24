# Roadmap awvd

## Metadata

- Version: `v1.33.0`
- Last updated: `2026-12-24`
- Changeset: `Paritas tokoh memuat avatar bawaan Nusa dan bun run lip-sync; kandidat lip-sync dipersempit ke penyelarasan fonem (#215, KP-152). Sebelumnya: F10 selesai (F10/01–F10/06); paritas fitur memuat potong per kata, tokoh beranimasi, gaya visual konsisten, perlakuan dan lembar fakta, serta kontinuitas elemen antar-potongan. Sebelumnya: Fase baru F10 Penyutradaraan terstruktur (epik #168, KP-136) dari empat kandidat ditunda terakhir dengan cakupan pilihan pemilik; Kandidat ditunda kini memuat bagian di luar cakupan F10; milestone F1 sampai F10.`

## Visi

awvd menjadi alat produksi video terprogram yang **setara penyunting video konsumen** (misalnya CapCut) untuk video penjelasan, edukasi, promosi, SOP, data, dan reaction, **dengan metode repo ini**:

- deterministik, frame demi frame;
- dapat ditinjau sebagai kode;
- Bun-only;
- patuh lisensi;
- diperiksa mutunya secara otomatis.

Yang **tidak** dikejar:

- **Penyuntingan real-time.** awvd menggambar setiap frame dengan Chromium, jadi tidak bisa secepat penyunting yang merender langsung saat menyunting.
- **Pustaka musik dan stiker berlisensi komersial.** Mengelolanya butuh lisensi dari pemegang hak dan tidak sesuai peran awvd sebagai upstream.
- **Layanan cloud dan aplikasi ponsel.** awvd tetap alat CLI lokal.

## Prinsip

- **Bukan janji tanggal.** Fase berurutan menurut ketergantungan; tanggal milestone, bila ada, hanya indikatif.
- **Fase selesai ditentukan kriteria keluar**, bukan oleh nol issue terbuka.
- **Angka kemajuan dibaca dari GitHub**, tidak diketik di dokumen ini:

  ```bash
  gh api repos/ahliweb/awvd/milestones --jq '.[] | "\(.title): \(.closed_issues)/\(.open_issues + .closed_issues)"'
  ```

- **Satu issue, satu PR.** Setiap issue berformat Context, Goal, Scope, Steps, Acceptance Criteria, Definition of Done, Dependensi, References, Size (ukuran S/M; L dipecah). PR menutup issue dengan `Closes #n`.
- **Fitur cerdas dan mesin pihak ketiga bersifat opsional dan tidak dibundel** (keputusan pemilik untuk TTS, 2026-11-07). Model dengan lisensi membatasi dicatat syaratnya di dokumen fitur.
- Roadmap ditinjau setiap kali milestone selesai.

## Fase

Status memakai `rencana | berjalan | selesai | ditunda | dibatalkan`.

| Fase | Milestone | Tujuan | Kriteria keluar | Status | Epik |
| --- | --- | --- | --- | --- | --- |
| F1 | F1 Fondasi produksi | Melengkapi alat produksi dasar | Pemeriksa visual, transisi, aset (P0–P1 dan helper runtime), reaction dan kutipan wajar, serta narasi (caption sinkron voice over, adaptor TTS opsional) ter-merge dengan uji dan dokumen; bug determinisme `--skala` diperbaiki | selesai | [#17](https://github.com/ahliweb/awvd/issues/17) |
| F2 | F2 Timeline deklaratif | Mengubah "tulis kode per video" menjadi "isi `timeline.json`" yang dirender templat generik | Format `timeline.json` (track video/audio/teks/overlay; klip in, out, speed, reverse, freeze; keyframe; transisi) tervalidasi dan dirender templat generik; contoh dan uji determinisme lolos | selesai | [#29](https://github.com/ahliweb/awvd/issues/29) |
| F3 | F3 Pemrosesan klip | Olah klip di tahap ekstraksi dengan cache | `klip.mjs` mendukung LUT/filter warna, chroma key, stabilisasi, peredam bising, dan speed ramp; uji lolos | selesai | [#37](https://github.com/ahliweb/awvd/issues/37) |
| F4 | F4 Kinerja render | Render footage panjang dalam waktu layak | Render lewat segmen dengan MP4 byte-identik untuk jumlah pekerja berapa pun dan tangkapan PNG per frame identik dengan tangkapan serial (KP-068); percepatan terukur dan didokumentasikan | selesai | [#43](https://github.com/ahliweb/awvd/issues/43) |
| F5 | F5 Fitur cerdas lokal | Fitur cerdas lokal yang opsional | ASR whisper.cpp opsional, deteksi ketukan, reframe, dan hapus latar opsional dengan model berlisensi permisif yang tidak dibundel; masing-masing beruji dan terdokumentasi | selesai (F5/01 sampai F5/06 selesai, epik ditutup; hapus latar: modul segmentasi ([#88](https://github.com/ahliweb/awvd/issues/88)) dan efek klip `hapusLatar` ([#89](https://github.com/ahliweb/awvd/issues/89)) ada, [segmentasi-latar.md](segmentasi-latar.md)) | [#47](https://github.com/ahliweb/awvd/issues/47) |
| F6 | F6 Penyunting pratinjau | Alat bantu visual penyusun timeline | Halaman pratinjau lokal dengan scrubber dan daftar track yang mengekspor `timeline.json`; uji E2E Playwright lolos | selesai (F6/01 rancangan, F6/02 tampilan, F6/03 penyuntingan dan ekspor, dan F6/04 perbaikan tampilan butir sangat pendek, dan F6/05 tombol unduh cadangan selesai, [penyunting.md](penyunting.md); kriteria keluar terpenuhi) | [#52](https://github.com/ahliweb/awvd/issues/52) |
| F7 | F7 Tinjau mutu otomatis | Alat tinjau dan pemeriksaan otomatis sebelum dan sesudah render, dari riset rujukan eksternal ([riset-rujukan-eksternal.md](riset-rujukan-eksternal.md)) | Lint statis komposisi, lembar kontak, pemeriksaan kontinuitas di `periksa` (hitam, beku, senyap, potongan keras), audit komposisi di browser (tata letak, kontras, keterbacaan), dan uji independensi frame ter-merge dengan uji dan dokumen | selesai (F7/01–F7/08, 2026-12-06) | [#111](https://github.com/ahliweb/awvd/issues/111) |
| F8 | F8 Gaya, gerak, dan suara prosedural | Helper dan modul generik yang murni dari nomor frame atau ber-seed, dari riset rujukan eksternal | Helper gerak runtime, modul gaya prosedural dan kamera kanvas kontinu dengan templat generik, efek suara prosedural dan trek efek di rencana audio, audit ketukan, analisis audio per frame, dan skema props bertipe ter-merge dengan uji dan dokumen | selesai (F8/01–F8/08, 2026-12-06) | [#112](https://github.com/ahliweb/awvd/issues/112) |
| F9 | F9 Keluaran dan produksi lanjutan | Kemampuan keluaran dan produksi yang ditunda dari riset rujukan eksternal, dikerjakan atas keputusan pemilik (KP-127) | Kunci berkas keluaran, render massal dari daftar props, rencana potong jeda senyap, alur persetujuan bertahap B-roll ringkas, adaptor Lottie opsional, Dockerfile render referensi, format keluaran webm beralfa/urutan PNG/gif, dan motion blur sub-frame opt-in ter-merge dengan uji dan dokumen; keluaran bawaan tanpa flag baru tetap byte-identik | selesai (F9/01–F9/08, 2026-12-06) | [#149](https://github.com/ahliweb/awvd/issues/149) |
| F10 | F10 Penyutradaraan terstruktur | Alat penyutradaraan berbasis data dari empat kandidat ditunda terakhir riset rujukan eksternal, dengan cakupan yang diputuskan pemilik per kandidat (KP-136) | Potong per kata dan pengisi ucapan dari stempel kata (hasil wajib ditinjau manusia), rig tokoh generik dengan pose dan emosi sebagai data serta satu tokoh contoh asli, gaya visual sebagai data tervalidasi, artefak perlakuan dan lembar fakta opt-in di `bun run konsep`, dan metadata elemen terbawa per batas di `timeline.json` ter-merge dengan uji dan dokumen; keluaran fitur yang ada tidak berubah | selesai (F10/01–F10/06, 2026-12-07) | [#168](https://github.com/ahliweb/awvd/issues/168) |

```mermaid
flowchart LR
    F1[F1 Fondasi produksi] --> F2[F2 Timeline deklaratif]
    F1 --> F3[F3 Pemrosesan klip]
    F2 --> F3
    F1 --> F4[F4 Kinerja render]
    F1 --> F5[F5 Fitur cerdas lokal]
    F2 --> F5
    F2 --> F6[F6 Penyunting pratinjau]
    F4 -.->|disarankan sebelum footage panjang| F6
    F4 --> F7[F7 Tinjau mutu otomatis]
    F2 --> F7
    F1 --> F8[F8 Gaya, gerak, dan suara]
    F5 --> F8
    F4 --> F9[F9 Keluaran dan produksi lanjutan]
    F8 --> F9
    F7 --> F9
    F8 --> F10[F10 Penyutradaraan terstruktur]
    F9 --> F10
```

F3 boleh dimulai untuk butir yang tidak bergantung pada timeline (LUT, chroma key, peredam bising). Speed ramp (F3/05) memakai pemetaan frame F2/04 dan sudah selesai. F4 tidak bergantung pada F2 dan boleh berjalan paralel.

F7 dan F8 berasal dari [riset rujukan eksternal](riset-rujukan-eksternal.md) pada 2026-12-06 dan boleh berjalan paralel. Di dalam fase, ketergantungan antar-issue tertulis di masing-masing issue (mis. F7/04 setelah F7/03 karena berkas yang sama, F8/02 dan F8/03 setelah F8/01).

F9 berisi delapan kandidat yang semula ditunda (lihat [Kandidat ditunda](#kandidat-ditunda)), dipindah atas keputusan pemilik pada 2026-12-06 (KP-127). Kunci keluaran (F9/01), format keluaran (F9/07), dan motion blur (F9/08) menyentuh pipa `render.mjs` dan dikerjakan berurutan; sisanya boleh paralel.

F10 berisi empat kandidat ditunda terakhir, dipindah pada 2026-12-06 dengan cakupan yang dipilih pemilik per kandidat (KP-136), dan selesai pada 2026-12-07. Templat tokoh contoh (F10/03) menunggu rig tokoh (F10/02); sisanya berjalan paralel karena berkasnya terpisah. Selama fase ini juga diperbaiki uji kunci berkas keluaran yang flaky ([#181](https://github.com/ahliweb/awvd/issues/181)).

## Paritas fitur

Peta kesiapan awvd terhadap kelompok fitur penyunting video konsumen. Status mengikuti kondisi `main`.

| Kelompok fitur | Status di `main` | Fase atau issue |
| --- | --- | --- | --- | --- | --- |
| Teks, judul, animasi teks | ada | — |
| Transisi dan animasi elemen | ada ([transisi-animasi.md](transisi-animasi.md)) | F1/02 (selesai) |
| Grafik data, tabel, angka, rupiah | ada ([api-runtime.md](api-runtime.md)) | — |
| SOP dan diagram alir | ada ([sop.md](sop.md)) | — |
| Gambar, Ken Burns | ada | — |
| Logo, ikon, aset berlisensi | ada: CLI aset dan helper runtime ([aset.md](aset.md#helper-runtime)); animasi Lottie lewat adaptor opsional ([lottie.md](lottie.md)); uji-tayang per frame belum | F1/03 (selesai), F1/04 (selesai), F9/05 (selesai) |
| Video di dalam video | ada ([video-tertanam-audio.md](video-tertanam-audio.md)) | — |
| Reaction dan kutipan wajar | ada ([pelajari-reaction.md](pelajari-reaction.md)) | F1/05 (selesai) |
| Pemeriksa visual dan profil audiens | ada ([visual-audiens.md](visual-audiens.md)) | F1/01 (selesai) |
| Caption sinkron voice over | sebagian: naskah, estimasi timing, cue VTT/SRT, rencana audio, serta mode dan posisi tampil caption ada ([narasi-caption.md](narasi-caption.md)); adaptor TTS belum | F1/06A (selesai), F1/06B (selesai), F1/06C |
| Text-to-speech | ada sebagai adaptor opsional yang tidak dibundel ([narasi-caption.md](narasi-caption.md#tts-lokal-sherpa-onnx)); layanan daring dan suara kustom belum | F1/06C (selesai) |
| Ducking, fade, kenyaringan | ada | — |
| QC kenyaringan, kilatan, subtitle | ada ([pemeriksaan-mutu.md](pemeriksaan-mutu.md)), termasuk bingkai hitam, frame beku, senyap, potongan keras, dan kadens shot | F7/03, F7/04 (selesai) |
| Timeline multitrack | ada: format `timeline.json`, validator `bun run timeline periksa`, templat render generik `templates/timeline/` (track video, overlay, teks, transisi), dan rencana audio turunan `bun run audio -- --timeline` ([timeline.md](timeline.md)) | F2/02, F2/03, F2/05, F2/07 (selesai) |
| Trim, speed, reverse, freeze | ada sebagai helper pemetaan frame ([api-runtime.md](api-runtime.md#pemetaan-waktu-klip); `petaWaktuKlip`, `frameSumber`, ramp kecepatan); audio speed konstan dan ramp diregangkan dengan `atempo` sinkron dengan frame (0,5 sampai 4x; [video-tertanam-audio.md](video-tertanam-audio.md#audio-klip-ber-speed-atempo)); reverse dan freeze tanpa audio (bisu); tanpa interpolasi gerak | F2/04, F3/05 (selesai) |
| Keyframe generik | ada (`keyframe`) | F2/06 |
| Filter dan LUT warna | ada ([olah-klip.md](olah-klip.md)) | F3/01 (selesai) |
| Chroma key | ada ([olah-klip.md](olah-klip.md); `kunciWarna`, keluaran PNG beralfa) | F3/02 (selesai) |
| Stabilisasi | ada ([olah-klip.md](olah-klip.md); `stabil`: vidstab, cadangan deshake) | F3/03 (selesai) |
| Peredam bising, pengubah suara | ada ([video-tertanam-audio.md](video-tertanam-audio.md#olah-suara-per-trek)); `arnndn` butuh model milik pengguna | F3/04 (selesai) |
| Render cepat untuk footage panjang | ada: render paralel per segmen `--paralel N` (sekitar 2,6x dengan 4 pekerja pada klip 480 frame; [cli.md](cli.md#render-paralel-dan-segmen)); cache ekstraksi klip ada ([video-tertanam-audio.md](video-tertanam-audio.md#scriptsklipmjs): hit/miss, `--verifikasi`, `--bersihkan`); cache segmen hasil render ada, opt-in `--cache-segmen` ([cli.md](cli.md#cache-segmen): hit 0,4 s berbanding 4,9 s render pada 180 frame 720p, MP4 identik) | F4/01 (selesai), F4/02 (selesai), F4/03 (selesai) |
| Caption otomatis dari audio (ASR) | ada sebagai adaptor opsional yang tidak dibundel ([narasi-caption.md](narasi-caption.md#asr-lokal-whispercpp)): whisper.cpp lokal untuk caption dari audio tanpa naskah (wajib ditinjau manusia) dan stempel kata narasi; belum diuji pada suara manusia | F5/01 (selesai) |
| Sinkron ketukan musik | sebagian: deteksi ketukan dan tempo tetap dari audio lokal ke `ketukan.json` dengan helper komposisi ada ([ketukan.md](ketukan.md)); diuji pada sinyal sintetis, musik nyata dan tempo berubah belum diuji; audit potongan `timeline.json` terhadap ketukan ada (`bun run ketukan audit`) | F5/02, F8/06 (selesai) |
| Reframe 16:9 ke 9:16 | sebagian: crop berkeyframe manual deterministik dengan validasi teks terpotong dan area aman 9:16 (`window.Reframe`, `bun run reframe`) dan saran fokus heuristik tanpa model ([reframe.md](reframe.md)); diuji pada video sintetis, pelacakan wajah atau objek belum | F5/03 (selesai) |
| Hapus latar tanpa layar hijau | sebagian: modul segmentasi lokal ada (`scripts/segmentasi-lib.js`, registri `selfie` dan `modnet` bersha256, ORT opsional lewat `AWVD_ORT`, EMA deterministik, `bun run segmentasi periksa`; hanya Linux x64, uji sintetis) di [segmentasi-latar.md](segmentasi-latar.md); efek klip `hapusLatar` ada di `scripts/klip.mjs` ([#89](https://github.com/ahliweb/awvd/issues/89); mask beku ke PNG RGBA, render tidak memanggil model, [olah-klip.md](olah-klip.md#skema-efek)); kualitas mask pada orang nyata belum diukur | F5/04 (riset, selesai), F5/05 (selesai), F5/06 (selesai) |
| Penyunting visual | ada (dasar): `bun run penyunting` menampilkan scrubber, daftar track, panel masalah dari validator, dan frame identik piksel dengan render (#54), serta menyunting dasar (pindah, potong butir sederhana, ubah durasi, urungkan dan ulangi; semua tanpa seret, seret hanya tambahan) dan mengekspor `timeline.json` hanya bila validator lolos (#55), serta tombol unduh cadangan dari peramban bila server gagal menulis (#98); bukan NLE penuh (tanpa menambah butir atau track, efek, keyframe visual, multi-seleksi, audio); [penyunting.md](penyunting.md) | F6/02, F6/03, F6/05 (selesai) |
| Tinjau komposisi otomatis | ada: lint statis tanpa browser ([lint-komposisi.md](lint-komposisi.md)), cek di browser untuk tata letak, area aman, ukuran teks, kontras, keterbacaan teks layar, dan jeda mati ([cek-komposisi.md](cek-komposisi.md)), lembar kontak ([lembar-kontak.md](lembar-kontak.md)), dan uji independensi frame | F7/01, F7/02, F7/05, F7/06, F7/07, F7/08 (selesai) |
| Efek suara | ada: sintesis prosedural `bun run sfx` tanpa sampel pihak ketiga ([sfx.md](sfx.md)) dan trek `efek` di rencana audio dan timeline ([video-tertanam-audio.md](video-tertanam-audio.md)); mutu bunyi subjektif dan tidak diuji otomatis | F8/04, F8/05 (selesai) |
| Visual reaktif audio | ada: `bun run analisis-audio` dan `window.AnalisisAudio` ([analisis-audio.md](analisis-audio.md)); hanya sinyal sintetis yang diuji | F8/07 (selesai) |
| Gaya kolase kertas dan gerak pada dua | ada: `window.Gaya` dan helper runtime `tahan`, `benihDidih`, `kurvaMonoton`, `sampul` ([gaya-prosedural.md](gaya-prosedural.md), [api-runtime.md](api-runtime.md)) | F8/01, F8/02 (selesai) |
| Kamera kanvas kontinu ("satu pengambilan") | ada: `window.Kamera` dan templat `kanvas-kontinu` ([kamera-kontinu.md](kamera-kontinu.md)) | F8/03 (selesai) |
| Variabel komposisi bertipe dan render massal | ada: `props.skema.json` divalidasi sebelum render ([props-skema.md](props-skema.md)) dan `bun run render-massal` untuk satu MP4 per butir daftar props ([render-massal.md](render-massal.md)) | F8/08, F9/02 (selesai) |
| Format keluaran tambahan | ada: `--format webm|png|gif` (WebM VP9 beralfa dengan Opus, urutan PNG beralfa, GIF palet dua-pass); MP4 tetap bawaan ([cli.md](cli.md)) | F9/07 (selesai) |
| Motion blur | ada sebagai opt-in: `--blur-gerak N` dan `--sudut-rana S` untuk komposisi yang menyatakan `defineVideo({ subFrame: true })`, hanya MP4; biaya render naik sekitar N kali ([cli.md](cli.md), [api-runtime.md](api-runtime.md)) | F9/08 (selesai) |
| Render serentak aman | ada: kunci `<out>.lock` dengan kode keluar 4 untuk render kedua ke `--out` yang sama ([cli.md](cli.md#kunci-berkas-keluaran)) | F9/01 (selesai) |
| Potong jeda senyap dan per kata | ada: `bun run potong-senyap` membuat rencana potong deterministik dan menerapkannya ke satu butir klip ([potong-senyap.md](potong-senyap.md)); `bun run potong-kata` memotong pengisi ucapan dan kata pilihan dari stempel kata `kata.json` dalam format rencana yang sama, wajib ditinjau manusia sebelum diterapkan ([potong-kata.md](potong-kata.md)); hanya diuji dengan transkrip sintetis, mutu stempel ASR pada suara manusia belum diukur | F9/03, F10/01 (selesai) |
| Persetujuan bertahap B-roll ringkas | ada: alur `broll-ringkas` dengan gerbang metafora, still, dan render berhash di `bun run konsep` ([konsep-jenis-alur.md](konsep-jenis-alur.md)) | F9/04 (selesai) |
| Reproduksibilitas lintas mesin | ada: Dockerfile render referensi terpin dengan workflow bukti dua render identik ([docker.md](docker.md)); citra tidak dipublikasikan | F9/06 (selesai) |
| Tokoh beranimasi (pose dan emosi) | ada: rig generik `window.Tokoh` dengan 8 pose dan 12 emosi sebagai data, antisipasi dan take, kedip dan napas ber-seed, serta `kurangiGerak` ([tokoh.md](tokoh.md)); satu tokoh contoh asli di `templates/tokoh-contoh/`; avatar pemandu bawaan Nusa (`templates/avatar-nusa/`, KP-152) dengan sinkron bibir pendekatan lewat `bun run lip-sync` (hanya diuji dengan nada sintetis); tokoh produksi boleh dibawa repo proyek | F10/02, F10/03 (selesai), [#215](https://github.com/ahliweb/awvd/issues/215) |
| Gaya visual konsisten (tema) | ada: `gaya-visual.json` tervalidasi fail-closed (kontras, palet buta warna, font lokal) dengan enam gaya generik asli, `bun run gaya-visual`, `Gaya.dariData`, dan templat `gaya-galeri` ([gaya-visual.md](gaya-visual.md)); rujukan gaya dari `konsep.json` belum | F10/04 (selesai) |
| Perlakuan dan lembar fakta | ada sebagai opt-in di `bun run konsep`: `perlakuan.json` divalidasi terhadap durasi target dan batas baca, `fakta.json` dengan sumber dan pencocokan angka naskah berformat Indonesia ([konsep-jenis-alur.md](konsep-jenis-alur.md)); pencocokan angka di layar belum | F10/05 (selesai) |
| Kontinuitas elemen antar-potongan | ada sebagai validator: `elemen` dan `bawa` di `timeline.json` dengan aturan R18, W10, dan W11; pecahan potong membawa elemen butirnya ([timeline.md](timeline.md#elemen-terbawa-per-batas)); pemeriksaan posisi di browser belum | F10/06 (selesai) |

## Kandidat ditunda

Ide dari [riset rujukan eksternal](riset-rujukan-eksternal.md) yang bernilai tetapi belum dijadikan issue karena risiko, biaya, atau perlu keputusan pemilik. F7 dan F8 selesai pada 2026-12-06. Pada hari yang sama pemilik memindahkan delapan kandidat ke fase F9 (KP-127, selesai 2026-12-06) dan empat kandidat terakhir ke fase F10 (KP-136, selesai 2026-12-07) dengan cakupan yang dipilih per kandidat:

| Kandidat | Cakupan F10 (KP-136) | Issue |
| --- | --- | --- |
| Potong per kata dan filler berbasis transkrip ASR | Rencana potong dari stempel kata `kata.json` dalam format `potong-senyap`, diuji dengan transkrip sintetis, wajib ditinjau manusia | F10/01 [#169](https://github.com/ahliweb/awvd/issues/169) |
| Pustaka pose dan emosi tokoh generik | Rig generik `window.Tokoh` (pose dan emosi sebagai data) dan satu tokoh geometris asli sebagai contoh; proyek membawa tokohnya sendiri | F10/02 [#170](https://github.com/ahliweb/awvd/issues/170), F10/03 [#171](https://github.com/ahliweb/awvd/issues/171) |
| Gaya visual sebagai data tervalidasi, artefak perlakuan dan lembar fakta | Ketiganya opt-in, tanpa gerbang wajib baru | F10/04 [#172](https://github.com/ahliweb/awvd/issues/172), F10/05 [#173](https://github.com/ahliweb/awvd/issues/173) |
| Metadata elemen yang terbawa per batas di `timeline.json` | Validator saja, tanpa pemeriksaan piksel | F10/06 [#174](https://github.com/ahliweb/awvd/issues/174) |

Bagian yang sengaja tidak masuk cakupan F10 tetap ditunda sampai ada kebutuhan konkret atau keputusan pemilik:

| Kandidat | Alasan ditunda |
| --- | --- |
| Pengukuran mutu stempel kata ASR pada suara manusia | Butuh korpus suara berlisensi dan model yang tidak dibundel; tidak dapat berjalan di CI |
| Penyelarasan fonem untuk lip-sync, dan pengisian `mulut` rig tokoh proyek dari audio (`bun run lip-sync` hanya pendekatan dari kenyaringan dan huruf) | Menunggu avatar Nusa dipakai di produksi |
| Pemeriksaan posisi elemen terbawa di browser | Validator data (F10/06) dinilai cukup sampai ada kebutuhan; akan menyentuh `bun run cek` |
| Pencocokan angka di layar dengan lembar fakta | F10/05 mencocokkan angka naskah saja; pencocokan layar butuh ekstraksi teks lewat `bun run cek` dan rawan positif palsu pada angka dekoratif |
| Rujukan gaya visual dari `konsep.json` | Integrasi konsep dan gaya menunggu kedua fitur F10 ter-merge |

## Label dan milestone

- **Milestone:** satu per fase (`F1` sampai `F10`). Deskripsinya memuat kriteria keluar.
- **Label:** setiap issue punya tepat satu label dari masing-masing kelompok berikut:
  - `jenis:` (`feat`, `fix`, `docs`, `test`, `ci`, `chore`, `refactor`, `riset`);
  - `prioritas:` (`P0` sampai `P3`);
  - `ukuran:` (`S`, `M`).

  Label pelengkap:
  - `area:` (`runtime`, `render`, `audio`, `klip`, `aset`, `transisi`, `konsep`, `sop`, `periksa`, `timeline`, `narasi`, `cerdas`);
  - `status:diblokir` dan `status:perlu-keputusan`;
  - `epik` untuk issue induk per fase.
- **Judul:** `[F<n>/<SEQ>] <jenis>: <ringkasan>`. Sub-issue ditautkan ke epiknya sebagai sub-issue GitHub.
- **Formulir issue** ada di [`.github/ISSUE_TEMPLATE/`](../.github/ISSUE_TEMPLATE/): tugas, bug, riset, dan epik.

## Changelog

### 2026-12-24 - v1.33.0

- Paritas "Tokoh beranimasi" memuat avatar bawaan Nusa dan sinkron bibir pendekatan; baris ditunda lip-sync dipersempit (#215, KP-152).

### 2026-12-07 - v1.32.0

- F10 Penyutradaraan terstruktur selesai (F10/01–F10/06, PR #176 sampai #180 dan #183); paritas fitur memuat potong per kata, tokoh beranimasi, gaya visual konsisten, perlakuan dan lembar fakta, serta kontinuitas elemen antar-potongan; catatan perbaikan uji kunci keluaran (#181).

### 2026-12-06 - v1.31.0

- Fase F10 Penyutradaraan terstruktur (epik #168, issue #169 sampai #174, KP-136): potong per kata dari stempel kata, rig tokoh generik dan tokoh contoh asli, gaya visual sebagai data, perlakuan dan lembar fakta opt-in, serta metadata elemen terbawa di `timeline.json`. Kandidat ditunda diganti tabel pemindahan ke F10 dan daftar bagian di luar cakupan yang tetap ditunda; milestone `F1` sampai `F10`.

### 2026-12-06 - v1.30.0

- Status F9 menjadi selesai; paritas fitur: baris aset (Lottie), variabel komposisi dan render massal, serta enam baris baru (format keluaran tambahan, motion blur, render serentak aman, potong jeda senyap, persetujuan bertahap B-roll ringkas, reproduksibilitas lintas mesin).

### 2026-12-06 - v1.29.0

- Fase baru F9 Keluaran dan produksi lanjutan (epik #149, issue #150 sampai #157, KP-127) beserta diagram fase; kandidat ditunda tersisa empat (potong per kata berbasis ASR, pose dan emosi tokoh, gaya visual sebagai data, metadata elemen terbawa); milestone satu per fase F1 sampai F9.

### 2026-12-06 - v1.28.0

- Status F7 dan F8 menjadi selesai; paritas fitur: QC (hitam, beku, senyap, potongan, kadens), audit ketukan, dan enam baris baru (tinjau komposisi, efek suara, visual reaktif audio, gaya kolase kertas, kamera kanvas kontinu, variabel komposisi bertipe); kandidat ditunda: alasan yang prasyaratnya kini ada diperbarui, dan alur persetujuan bertahap B-roll ringkas ditambahkan (KP-126).

### 2026-12-06 - v1.27.0

- Fase baru F7 Tinjau mutu otomatis (epik #111, F7/01 sampai F7/07) dan F8 Gaya, gerak, dan suara prosedural (epik #112, F8/01 sampai F8/08) dari [riset rujukan eksternal](riset-rujukan-eksternal.md); diagram fase diperbarui.
- Bagian baru Kandidat ditunda; milestone satu per fase `F1` sampai `F8`.

### 2026-11-08 - v1.26.1

- Status F1 dikoreksi dari berjalan menjadi selesai: epik #17 dan semua sub-issue F1 sudah tertutup (status basi).

### 2026-11-08 - v1.26.0

- Status F5 menjadi selesai (epik #47 ditutup) dan F6/05 selesai (#98): tombol unduh cadangan timeline hasil suntingan; F6/01 sampai F6/05 selesai.

### 2026-11-08 - v1.25.0

- Status F6/04 selesai (#94): butir sangat pendek tidak lagi saling menumpuk di daftar track; F6 menjadi selesai.

### 2026-11-08 - v1.24.0

- Status F5/06 selesai (#89): efek klip `hapusLatar`; paritas "Hapus latar tanpa layar hijau" tetap sebagian (kualitas pada orang nyata belum diukur); F5/01 sampai F5/06 selesai.

### 2026-11-08 - v1.23.0

- Status F6/03 selesai (#55): penyuntingan dasar dan ekspor ber-validator; paritas "Penyunting visual" menjadi ada (dasar); kriteria keluar F6 terpenuhi, F6 tetap berjalan sampai F6/04 (#94).

### 2026-11-08 - v1.22.0

- Status F5/05 selesai (#88): modul segmentasi lokal; paritas "Hapus latar tanpa layar hijau" menjadi sebagian (efek klip `hapusLatar`, #89, belum ada).

### 2026-11-08 - v1.21.0

- Status F6/02 selesai (#54): tampilan baca-saja penyunting pratinjau; paritas "Penyunting visual" menjadi sebagian (penyuntingan dan ekspor menunggu #55).

### 2026-11-08 - v1.20.0

- Status F4 menjadi selesai: F4/03 (#46) selesai dengan cache segmen render opt-in (KP-083 sampai KP-085); paritas "Render cepat untuk footage panjang" mencakup cache segmen.

### 2026-11-08 - v1.19.0

- Status F5 menjadi berjalan (F5/01 sampai F5/03 selesai, F5/04 riset selesai); paritas "Hapus latar tanpa layar hijau" merujuk `segmentasi-latar.md`, #88, dan #89 (belum ada kode).

### 2026-11-08 - v1.18.1

- Paritas "Render cepat untuk footage panjang": cache ekstraksi klip dirinci; cache segmen render belum, F4/03 (#46) baru sebagian (sisi klip).

### 2026-11-08 - v1.18.0

- Status F2 menjadi selesai: dokumen penutup F2/07 (#36) selesai, sehingga F2/01 sampai F2/07 tertutup; paritas "Timeline multitrack" merujuk F2/07.

### 2026-11-08 - v1.17.0

- Paritas "Trim, speed, reverse, freeze": audio speed konstan dan ramp diregangkan dengan `atempo` (F3/05); reverse dan freeze tetap tanpa audio.
- Status F3 menjadi selesai (F3/01 sampai F3/05); catatan urutan F3/05 diperbarui.

### 2026-11-08 - v1.16.0

- Status F6 menjadi berjalan: rancangan penyunting pratinjau F6/01 (#53) selesai dan disetujui pemilik (KP-074 sampai KP-076); paritas "Penyunting visual" merujuk [penyunting.md](penyunting.md).

### 2026-11-08 - v1.15.0

- Paritas "Timeline multitrack": ada (templat render generik `templates/timeline/`, F2/03 selesai, bersama validator dan rencana audio).
- Status F2 menjadi berjalan; sisa F2/06 sudah selesai, tinggal dokumen penutup F2/07.

### 2026-11-08 - v1.14.0

- Kriteria keluar F4 diganti: "framemd5 identik terhadap render serial" menjadi MP4 byte-identik untuk jumlah pekerja berapa pun dan tangkapan PNG per frame identik dengan tangkapan serial (keputusan pemilik KP-068); status F4 berjalan.
- Paritas "Render cepat untuk footage panjang": ada (render paralel per segmen, F4/01 dan F4/02 selesai); cache segmen menyusul (F4/03).

### 2026-11-08 - v1.13.0

- Paritas "Timeline multitrack": rencana audio turunan dari `timeline.json` ada (`bun run audio -- --timeline`, F2/05 selesai).

### 2026-11-08 - v1.12.0

- Paritas: reframe 16:9 ke 9:16 berstatus sebagian (crop berkeyframe manual deterministik dan saran fokus heuristik tanpa model, F5/03).

### 2026-11-08 - v1.11.0

- Paritas: keyframe generik berstatus ada (`keyframe` dengan easing per segmen, F2/06).

### 2026-11-07 - v1.10.0

- Paritas "Timeline multitrack" diubah menjadi sebagian (format, validator, dan contoh `timeline.json` ada, F2/02; render menyusul, F2/03).

### 2026-11-07 - v1.9.0

- Paritas "Caption otomatis dari audio (ASR)" diubah menjadi ada (adaptor whisper.cpp lokal opsional, F5/01).

### 2026-11-07 - v1.8.0

- Paritas "Sinkron ketukan musik" diubah menjadi sebagian (deteksi ketukan F5/02; tempo tetap, bukti hanya sinyal sintetis).

### 2026-11-07 - v1.7.0

- Paritas "Trim, speed, reverse, freeze" diubah menjadi ada (helper pemetaan frame, F2/04).

### 2026-11-07 - v1.6.0

- Paritas "Text-to-speech" diubah menjadi ada (adaptor TTS lokal opsional, F1/06C).

### 2026-11-07 - v1.5.0

- Tabel paritas: caption sinkron voice over memuat mode dan posisi tampil caption (F1/06B selesai).

### 2026-11-07 - v1.4.0

- Tabel paritas: chroma key (F3/02) dan stabilisasi (F3/03) menjadi ada.

### 2026-11-07 - v1.3.0

- Tabel paritas: peredam bising dan pengubah suara menjadi ada (F3/04: `bersih` dan `suara` di rencana audio).

### 2026-11-07 - v1.2.0

- Tabel paritas: caption sinkron voice over menjadi sebagian (F1/06A selesai).

### 2026-11-07 - v1.1.0

- Paritas "Filter dan LUT warna" diubah menjadi ada (F3/01: `klip[].efek` jenis `lut`, `warna`, `keseimbangan`).

### 2026-11-07 - v1.0.1

- Baris paritas Logo, ikon, aset berlisensi: helper runtime aset ada (F1/04 selesai); uji-tayang per frame dan Lottie belum.

### 2026-11-07 - v1.0.0

- Baseline roadmap enam fase, tabel paritas fitur, label dan milestone, dipetakan ke epik #17, #29, #37, #43, #47, #52.
