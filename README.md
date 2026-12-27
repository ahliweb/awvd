# awvd — AhliWeb Video Dev

## Metadata

- Version: `v2.81.2`
- Last updated: `2026-12-28`
- Changeset: `Indeks dokumentasi: `docker.md` v1.0.1 (Bun 1.5.0 di citra) dan `docs/README.md` v1.66.2.`

Video MP4 dari kode web (HTML/CSS/JS) yang digambar per nomor frame, untuk dibuat dan dirawat oleh manusia maupun AI agent. awvd adalah renderer sendiri berbasis Chromium headless dan ffmpeg: sebuah komposisi adalah halaman web yang menggambar ulang dirinya untuk setiap nomor frame, sehingga hasilnya deterministik dan bisa ditinjau sebagai kode.

## Klasifikasi repo

| Atribut | Nilai |
| --- | --- |
| Status | `active` |
| Kelas repo | `internal` |
| Domain operasional | `internal-ops` |
| Tingkat risiko | `low` |
| Source of truth | `primary` untuk kode renderer awvd |
| Owner operasional | AhliWeb (akun GitHub `ahliweb`) |
| Risiko dan batasan | Tidak menyentuh production dan tidak di-deploy. Repo publik: tanpa secret, data nyata, aset tanpa lisensi jelas, atau rujukan ke repo internal yang privat. Bukan tempat proyek video: pekerjaan proyek ada di repo proyek terpisah (lihat Peran repo: upstream). |

Klasifikasi ditetapkan pemilik pada 2026-11-07.

## Peran repo: upstream

awvd hanya menjadi **upstream**: mesin renderer, runtime, template contoh generik berdata fiktif, uji, dan dokumentasinya. Komposisi proyek, props dan naskah, aset klien atau merek, narasi, dan hasil render berada di repo proyek terpisah yang memasang awvd sebagai dependensi git terkunci SHA commit. Perbaikan generik dari proyek masuk lewat pull request. Penjelasan lengkap, tabel batas isi, dan cara memakai awvd di repo proyek: [docs/arsitektur.md](docs/arsitektur.md#peran-repo-upstream).

## Mulai cepat

Prasyarat: Linux, [Bun](https://bun.sh), `ffmpeg` (termasuk `ffprobe`; `libvidstab` opsional untuk stabilisasi klip, cadangannya `deshake`), dan Chromium untuk Playwright. Tidak ada Node.js yang dibutuhkan.

```bash
bun install
bunx playwright-core install chromium-headless-shell   # sekali saja
bun run render templates/contoh-dasar/index.html --out out/contoh.mp4 \
  --props-file templates/contoh-dasar/props.json
```

Hasil contoh: 1280x720, 30 fps, 180 frame (6 detik). Folder `out/` diabaikan git.

Pratinjau di browser (putar real-time, slider, tombol putar/jeda), buka berkas komposisi dengan query `?preview`:

```text
file:///jalur/ke/awvd/templates/contoh-dasar/index.html?preview
```

Server statis apa pun juga bisa dipakai. Satu frame saja: `?frame=60`. Props pratinjau: `?props={"judul":"Halo"}`.

## Perintah utama

- `bun run render <komposisi> --out ... [--format mp4|webm|png|gif] [--blur-gerak N [--sudut-rana S]] [--paralel N] [--tangkap png|jpeg] [--cache-segmen]`: render video atau still; `--format` (bawaan `mp4`, tidak berubah) menambah WebM VP9 beralfa dengan Opus, urutan PNG beralfa di folder, dan GIF berpalet dua-pass (webm dan png menangkap latar halaman transparan; kombinasi tidak sah keluar dengan kode 2 sebelum Chromium; [format keluaran](docs/cli.md#format-keluaran)); `--blur-gerak N` (opt-in, hanya mp4 dan komposisi yang menyatakan `defineVideo({ subFrame: true })`, mis. `templates/kanvas-kontinu`) menangkap tiap frame N kali pada waktu pecahan (rana `--sudut-rana`, bawaan 180 derajat, dipusatkan) lalu merata-ratakannya sehingga pan cepat tidak tersendat; waktu render sekitar N kali, tanpa flag semuanya tidak berubah ([motion blur sub-frame](docs/cli.md#motion-blur-sub-frame), [frame pecahan](docs/api-runtime.md#frame-pecahan-subframe));  selalu lewat segmen tetap yang dirender paralel oleh N pekerja (bawaan `min(4, inti/2)`), dan MP4 sama persis untuk N berapa pun; `--tangkap jpeg` hanya untuk pratinjau draf; `--cache-segmen` (opt-in, `--cache-dir`, `--cache-maks`) memakai ulang segmen yang sudah jadi pada render ulang yang identik atau lanjutan setelah gagal, MP4 tetap byte-identik; render mengambil kunci `<out>.lock` sehingga render kedua ke `--out` yang sama keluar dengan kode 4 tanpa saling menimpa ([kunci keluaran](docs/cli.md#kunci-berkas-keluaran), [docs/cli.md](docs/cli.md), [render paralel dan segmen](docs/cli.md#render-paralel-dan-segmen), [cache segmen](docs/cli.md#cache-segmen)). Uji: `bun run uji:render-paralel` (ikut `bun run uji`).
- `bun run periksa <video.mp4>`: pemeriksaan mutu, termasuk bingkai hitam, frame beku, senyap, potongan keras dan kadens shot (`--timeline` mencocokkan potongan dengan `timeline.json`) ([docs/pemeriksaan-mutu.md](docs/pemeriksaan-mutu.md)).
- `bun run lint-komposisi <komposisi.html|folder> [--json] [--ketat]`: lint statis komposisi tanpa browser; melaporkan pelanggaran determinisme (`Date.now`, `Math.random`, timer, `requestAnimationFrame`) dan jaringan (URL non-lokal), komposisi tanpa `defineVideo`, serta peringatan CSS animation/transition, autoplay, dan `fetch`, dengan kode temuan stabil dan pengecualian per baris `awvd-lint-izin <KODE> <alasan>`; kode keluar 0 tanpa galat, 2 ada galat, 1 galat pemakaian ([docs/lint-komposisi.md](docs/lint-komposisi.md)).
- `bun run cek <komposisi.html | file:///...?query> [--sampel N] [--frame a,b] [--props JSON | --props-file F] [--audiens P] [--json] [--ketat]`: cek komposisi di browser sebelum render penuh, per elemen dan per frame: teks keluar kanvas dan galat halaman (galat, exit 2), serta peringatan teks di luar area aman, ukuran teks di bawah `ukuranTeks` untuk audiens, kontras teks terukur dari piksel tangkapan, dan frame 0 kosong; pengecualian `data-cek-izin="KODE alasan"` ([docs/cek-komposisi.md](docs/cek-komposisi.md)). Mode sapuan `bun run cek <komposisi.html> --sapu [langkah]` menelusuri frame berurutan dan memperingatkan teks layar yang utuh terlihat lebih singkat dari waktu baca profil audiens, teks yang tak pernah utuh, dan jeda mati 3 detik ([bagian sapuan](docs/cek-komposisi.md#mode-sapuan---sapu)).
- `bun run sop <sop.json> --out DIR`: SOP menjadi dokumen dan bahan video ([docs/sop.md](docs/sop.md)).
- `bun run klip <sumber.json> --fps N` dan `bun run audio <rencana.json> --fps N --out ...`: video di dalam video dan timeline audio ([docs/video-tertanam-audio.md](docs/video-tertanam-audio.md)). Ekstraksi klip memakai cache berhash dengan ringkasan hit/miss; `--verifikasi` mengesahkan isi cache dan `--bersihkan` memangkas cache lama. Klip dapat distabilkan, di-chroma-key atau dihapus latarnya tanpa layar hijau (PNG beralfa; `hapusLatar` memakai segmentasi lokal opsional lewat `AWVD_ORT` dan `AWVD_MODEL_DIR`, bobot dan ORT tidak dibundel, mask dibekukan sehingga render tidak memanggil model, hanya Linux x64), diberi LUT `.cube` dan koreksi warna saat ekstraksi lewat `klip[].efek` ([docs/olah-klip.md](docs/olah-klip.md), [docs/segmentasi-latar.md](docs/segmentasi-latar.md)). Narasi dan klip bersuara dapat diberi peredam bising (`bersih`: `afftdn`, atau `arnndn` dengan model milik pengguna) dan pengubah nada/tempo (`suara`) di rencana audio ([docs/video-tertanam-audio.md](docs/video-tertanam-audio.md#olah-suara-per-trek)).
- `bun run konsep -- <subperintah>`: konsep video, pilihan jenis video dan alur produksi, termasuk preset transisi di brief dan profil gerak `kurangiGerak` dari `konsep.json` lewat props, serta alur `broll-ringkas` (tiga gerbang metafora, still, render berhash) dengan `periksa-spec` untuk `visual-spec.json`, dan artefak opsional `perlakuan` (`perlakuan.json`: struktur, bidikan, durasi, batas baca) serta `fakta` (`fakta.json`: klaim, sumber, status, pencocokan angka naskah) yang bukan gerbang ([docs/konsep-jenis-alur.md](docs/konsep-jenis-alur.md)).
- `bun run aset tambah|impor|periksa`: aset (gambar, logo, ikon, SVG, font, audio) dengan manifest `aset.json`, validasi lisensi, pembersih SVG, dan atribusi ([docs/aset.md](docs/aset.md)); komposisi memakai aset lewat helper runtime `logo`, `ikon`, `asetGambar`, `kreditAset`, dan `pasangFont` ([docs/api-runtime.md](docs/api-runtime.md)). Render memblokir semua permintaan jaringan non-lokal (kode keluar 3; [docs/cli.md](docs/cli.md#jaringan-dan-font)).
- Gaya kolase kertas: muat `scripts/gaya.js` setelah `runtime.js` (`window.Gaya`: halftone, tekstur kertas `feTurbulence` ber-seed, tepi kertas sobek, pita, guratan yang mendidih bersama `tahan` dan `benihDidih`; murni dan ber-seed, `kurangiGerak` mematikan didih); contoh di `templates/kolase-kertas/`, biaya render filter terukur ([docs/gaya-prosedural.md](docs/gaya-prosedural.md)). Uji: `bun run uji:gaya`.
- Gaya visual sebagai data tervalidasi: `bun run gaya-visual -- daftar|periksa <gaya.json>|terapkan <id|gaya.json|--semua> [--props F] [--out F]` (enam gaya bawaan di `data/gaya-visual.json`; validasi kontras teks >= 4,5:1, palet kategorikal lolos simulasi buta warna, font lokal, laju kamera; keluaran `terapkan` deterministik untuk `--props-file`) dan `Gaya.dariData`/`Gaya.variabelCss` di browser (muat `scripts/gaya-visual.js`); contoh galeri di `templates/gaya-galeri/` ([docs/gaya-visual.md](docs/gaya-visual.md)). Uji: `bun run uji:gaya-visual`.
- Adaptor Lottie opsional: muat `scripts/lottie.js` setelah `runtime.js` (`window.Lottie.muat({ wadah, berkas })` lalu `kontrol.gambar(frame, { fps })`): animasi Lottie lokal (JSON) digambar tepat per nomor frame lewat `lottie-web` (dependensi, renderer SVG, tanpa autoplay), dengan pemetaan fps sumber ke fps komposisi yang deterministik; contoh di `templates/lottie-contoh/` ([docs/lottie.md](docs/lottie.md)). Uji: `bun run uji:lottie`.
- Transisi dan animasi elemen: muat `scripts/transisi.js` setelah `runtime.js` (`window.Transisi`); galeri semua jenis di `templates/transisi-galeri/` ([docs/transisi-animasi.md](docs/transisi-animasi.md)).
- `bun run pelajari <video-lokal> --sumber-sah CARA` dan `bun run kutipan -- periksa|hash <sumber.json>`: statistik gaya dari video lokal yang sah dimiliki, dan kebijakan kutipan wajar untuk video reaction ([docs/pelajari-reaction.md](docs/pelajari-reaction.md)).
- `bun run ketukan <audio> [--fps N] [--out ketukan.json]`: deteksi ketukan dan tempo musik (onset fluks spektral, autokorelasi) menjadi daftar ketukan dalam detik dan frame untuk menyelaraskan potongan; helper komposisi `window.Ketukan` (`scripts/ketukan.js`); diuji pada metronom sintetis, musik nyata dan tempo berubah belum diuji ([docs/ketukan.md](docs/ketukan.md)). `bun run ketukan audit <timeline.json> <ketukan.json> [--ambang-ms 50] [--json] [--rapatkan --out F]` mengaudit awal butir timeline (track video, overlay, teks; awal transisi) terhadap ketukan terdekat (selisih ms bertanda, kode keluar 0, 1, 2) dan dapat menulis timeline yang dirapatkan tanpa menimpa sumber ([bagian Audit](docs/ketukan.md#audit-potongan-terhadap-ketukan)). Uji: `bun run uji:ketukan` (ikut `bun run uji`).
- `bun run analisis-audio <audio> [--fps N] [--out analisis-audio.json] [--pita 8] [--ambang-db -50] [--senyap-min-ms 300]`: level RMS, energi pita logaritmik, dan interval senyap per frame, semua bilangan bulat (permil, dB x 10) agar JSON byte-identik, untuk visual yang bereaksi pada suara; helper komposisi `window.AnalisisAudio` (`scripts/analisis-audio.js`: `level`, `desibel`, `senyap`, `halus`); hanya sinyal sintetis yang diuji ([docs/analisis-audio.md](docs/analisis-audio.md)). Uji: `bun run uji:analisis-audio` (ikut `bun run uji`).
- `bun run potong-senyap <analisis-audio.json | audio> [--potong-min-ms 500] [--sisa-ms 120] [--maks-potong-ms 5000] [--rencana rencana-potong.json] [--timeline timeline.json --butir ID --out timeline-baru.json]`: rencana potong jeda senyap deterministik (frame bilangan bulat; rentang dipertahankan dan dibuang, total durasi sebelum dan sesudah) dari interval senyap `analisis-audio`; dengan `--timeline` memecah satu butir klip video, menggeser butir berikutnya di track yang sama, memvalidasi hasil `--ketat` sebelum ditulis, tanpa menimpa sumber, dan menolak klip ber-`waktu` ([docs/potong-senyap.md](docs/potong-senyap.md)). Uji: `bun run uji:potong-senyap` (ikut `bun run uji`).
- `bun run potong-kata <kata.json> [--adegan ID | --offset-frame N] [--buang 12-15,40] [--analisis analisis-audio.json] [--bantalan-ms 80] [--rencana rencana-potong.json]` dan `bun run potong-kata --terapkan rencana-potong.json --timeline timeline.json --butir ID --out timeline-baru.json`: rencana potong per kata deterministik (frame bilangan bulat, format sama dengan `potong-senyap`) dari stempel kata `kata.json`: kata pengisi (daftar bawaan `data/pengisi-kata.json`) dan kata pilihan, dengan bantalan dari kata yang dipertahankan, opsional digabung dengan potongan senyap; rencana berstatus `belum-ditinjau` dan hanya diterapkan ke satu butir klip video setelah manusia mengubah statusnya menjadi `ditinjau`; `kata.json` bersumber `estimasi` ditolak; mutu stempel ASR pada suara manusia belum diukur ([docs/potong-kata.md](docs/potong-kata.md)). Uji: `bun run uji:potong-kata` (ikut `bun run uji`).
- `bun run sfx <sfx.json> --out efek.wav` dan `bun run sfx contoh --jenis J --out x.wav`: efek suara prosedural (klik, pop, whoosh, thump, ding, kertas, ketik) disintesis dari rumus ke WAV stereo 48 kHz 16 bit (sampai 3600 detik per berkas), puncak paling tinggi -1 dBFS, deterministik per byte, tanpa sampel pihak ketiga; `sfx.json` divalidasi fail-closed (kode keluar 2); mutu bunyi subjektif dan tidak diuji otomatis ([docs/sfx.md](docs/sfx.md)). Uji: `bun run uji:sfx` (ikut `bun run uji`).
- `bun run reframe periksa <reframe.json> [--durasi N]` dan `bun run reframe saran <video> [--keluar 1080x1920] [--fps N] [--out reframe.json]`: reframe 16:9 ke 9:16 dengan crop berkeyframe deterministik (helper `window.Reframe`, `scripts/reframe.js`); `periksa` memvalidasi skema, teks sumber yang terpotong, dan teks keluaran di area aman 9:16; `saran` heuristik opsional tanpa model yang wajib ditinjau manusia; diuji pada video sintetis, video nyata belum diuji ([docs/reframe.md](docs/reframe.md)). Uji: `bun run uji:reframe` (ikut `bun run uji`).
- Mode dan posisi caption di komposisi: helper runtime `rencanaCaption`, `keadaanCaption`, dan `captionHtml` menampilkan cue VTT/SRT dan `kata.json` dengan mode `pop-on`, `roll-up`, `paint-on`, `sorot-kata`, `satu-kata` dan posisi `bawah`, `atas`, `auto` (menghindari zona penting), `dekat-penutur`, di dalam area aman 16:9 dan 9:16 dengan kontras terjaga; demo di `templates/narasi-contoh/` ([docs/narasi-caption.md](docs/narasi-caption.md#mode-dan-posisi-caption), [docs/api-runtime.md](docs/api-runtime.md)).
- Trim, speed (konstan dan ramp), reverse, dan freeze klip di komposisi: helper runtime `petaWaktuKlip`, `frameSumber`, dan opsi `waktu`, `durasi`, `dari` pada `indeksFrameKlip` memetakan frame lokal ke frame sumber dengan aritmetika bilangan bulat (permil), tanpa interpolasi gerak ([docs/api-runtime.md](docs/api-runtime.md#pemetaan-waktu-klip)).
- Kamera kanvas kontinu ("satu pengambilan"): muat `scripts/kamera.js` setelah `runtime.js` (`window.Kamera`: `jalur`, `keLayar`, `keDunia`, `bingkaiKe`, `getar` ber-seed, `periksaLaju`; `kurangiGerak` = potong lalu tahan); contoh di `templates/kanvas-kontinu/` ([docs/kamera-kontinu.md](docs/kamera-kontinu.md)). Uji: `bun run uji:kamera` (ikut `bun run uji`).
- Rig tokoh generik (pose dan emosi dari data): muat `scripts/tokoh.js` setelah `runtime.js` (`window.Tokoh`: `keadaan`, `siapkan`, `susun`, `wajah`, `gambarWajah`, `cerminkan`, `kedip`, `napas`, helper DOM `pasang`/`terapkan`; 8 pose, 12 emosi, kerangka 10 sendi; `kurangiGerak` = tanpa idle, take, dan antisipasi); awvd tidak membawa maskot, proyek membawa tokohnya ([docs/tokoh.md](docs/tokoh.md)). Uji: `bun run uji:tokoh` (ikut `bun run uji`). Contoh yang bisa dirender: `templates/tokoh-contoh/` (satu tokoh geometris asli, 8 detik, `kurangiGerak`); uji `bun run uji:tokoh-contoh` (ikut `bun run uji`).
- Avatar pemandu bawaan Nusa: muat `scripts/avatar-nusa.js` setelah `tokoh.js` (`window.AvatarNusa`: `stateAt`, `mouthAt`, `draw`; `look` `hijab` bawaan atau `hair`, `palette`). `bun run lip-sync <folder-narasi>` membuat bukaan dan bentuk mulut per frame dari keluaran `bun run narasi`. Contoh: `templates/avatar-nusa/`; uji `bun run test:avatar-nusa`, `test:lip-sync`, `test:avatar-nusa-template` ([docs/tokoh.md](docs/tokoh.md#avatar-bawaan-nusa)).
- Video panduan langkah demi langkah: templat generik `templates/panduan-langkah/` (layar fiktif, `manifest.json` koordinat per label, naskah bab dan langkah). `bun templates/panduan-langkah/bangun.mjs --out DIR` membuat `props.json`, `caption.vtt`, dan `pemutar.html` (halaman pemutar statis dengan bab, transkrip, dan caption dari data tertanam), lalu `bun run render templates/panduan-langkah/index.html --props-file DIR/props.json --out ...`; label `fokus` yang tidak ada di manifest menghentikan pembangunan dengan daftar label yang tersedia. Teknik visual (zoom, peredupan, sorotan dan lencana langkah, kursor dan riak, panel langkah) dan distribusi MP4 dengan `Range` 206 ada di [docs/pedoman-produksi.md](docs/pedoman-produksi.md#8-video-panduan-langkah-demi-langkah). Uji: `bun run uji:panduan` (ikut `bun run uji`).
- `bun run props periksa <props.json> [--skema F] [--json] [--out F]` dan `render.mjs --skema-props F`: skema props bertipe `props.skema.json` (jenis `teks`, `angka`, `boolean`, `warna`, `pilihan`, `daftar`, `objek`, dengan `bawaan` dan `label`): `render.mjs` (juga `--still`) memvalidasi props **sebelum Chromium diluncurkan** (kode keluar 2 dengan jalur kunci, fail-closed, kunci tak dikenal ditolak) dan menerapkan nilai bawaan ke props yang disuntikkan dan ke kunci cache segmen; tanpa berkas skema tidak ada yang berubah. Skema contoh: `templates/contoh-dasar/` dan `templates/transisi-galeri/` ([docs/props-skema.md](docs/props-skema.md)). Uji: `bun run uji:props-skema` (ikut `bun run uji`).
- `bun run render-massal <komposisi> --daftar daftar.json --out-dir DIR [--skema-props F] [--lanjut] [--serentak N] [--crf N] [--skala X] [--paralel N] [--cache-segmen]`: render banyak variasi dari satu komposisi, satu MP4 per butir `{ id, props }` (larik JSON atau JSONL); semua butir divalidasi lebih dulu (bentuk, `id` unik dan aman untuk nama berkas, props terhadap skema) dan satu galat membatalkan seluruh batch (kode keluar 2, jalur `butir[i].kunci`, tanpa MP4); tiap MP4 dihasilkan oleh `render.mjs` sebagai subproses sehingga byte-identik dengan render langsung; `manifest.json` deterministik (urut id, sha256, kunci butir, tanpa waktu); `--lanjut` melewati butir yang MP4-nya cocok manifest; kode keluar 1 bila ada butir gagal render ([docs/render-massal.md](docs/render-massal.md)). Uji: `bun run uji:render-massal` (ikut `bun run uji`).
- `bun run lembar <komposisi> --out lembar.png (--frame a,b,c | --rentang a:b[:langkah] | --rata N | --sekitar F[:k[:langkah]]) [--kolom N] [--lebar-sel PX]`: lembar kontak, banyak frame dalam satu PNG dari satu sesi Chromium beserta manifest `lembar.json` (frame, detik, posisi sel); setiap sel identik piksel dengan `render.mjs --still` frame itu pada ukuran sama, hasil byte-identik antar-jalan, frame di luar rentang kode keluar 2 dan jaringan diblokir kode keluar 3 tanpa berkas ([docs/lembar-kontak.md](docs/lembar-kontak.md)). Uji: `bun run uji:lembar` (ikut `bun run uji`).
- `bun run uji`: uji unit runtime, uji periksa, uji SOP, uji klip, uji konsep, uji konsep-artefak (`bun run uji:konsep-artefak`: perlakuan, lembar fakta, dan pencocokan angka naskah), uji visual (helper warna dan ukuran teks, data audiens), uji transisi, uji aset (`bun run uji:aset`), uji pelajari (statistik gaya, kebijakan kutipan, templat reaction), uji audio (`bun run uji:audio`: SNR peredam bising, nada dan tempo, kenyaringan -16 LUFS, determinisme), uji narasi (`bun run uji:narasi`: skema naskah, estimasi berjangkar jeda, cue, templat narasi-contoh), uji caption (`bun run uji:caption`: lima mode, posisi dan zona, area aman 16:9 dan 9:16, kontras, DOM di Chromium), uji ketukan (`bun run uji:ketukan`: metronom sintetis, kontrol negatif, senyap dan derau, audit potongan timeline dan rapatkan), uji analisis audio (`bun run uji:analisis-audio`: pita dominan 1 kHz, level RMS bertingkat, senyap sisipan dalam 1 frame, JSON byte-identik, helper murni, fail-closed), uji potong-senyap (`bun run uji:potong-senyap`: tiga senyap sintetis, dua terpotong dengan sisa jeda dalam 1 frame, rencana byte-identik, timeline hasil lolos `--ketat`, sumber tak tertimpa, klip ber-waktu ditolak), uji potong-kata (`bun run uji:potong-kata`: `kata.json` sintetis, pengisi dan pilihan terbuang tanpa memotong kata dipertahankan, gabungan dengan senyap, rencana byte-identik, basis waktu, penerapan ditolak sebelum ditinjau, timeline hasil lolos `--ketat`), uji sfx (`bun run uji:sfx`: sha256 dua jalan, seed, panjang dan onset sampel, puncak -1 dBFS, centroid, fail-closed), uji timeline (`bun run uji:timeline`: skema, aturan R01-R17, manifest nyata, kode keluar, waktu klip), uji reframe (`bun run uji:reframe`: geometri crop, interpolasi, area aman, templat di Chromium, saran pada video sintetis), uji audio-timeline (`bun run uji:audio-timeline`: fail-closed, pemetaan narasi, musik, ducking, dan mode audio klip, kenyaringan, determinisme), uji audio-waktu (`bun run uji:audio-waktu`: atempo klip ber-speed sinkron dengan pemetaan frame dalam 1 frame, panjang sampel tepat, nada tetap, fail-closed, determinisme), uji render paralel (`bun run uji:render-paralel`: MP4 dan md5 tangkapan identik antar jumlah pekerja, efek awal-dingin, `--tangkap jpeg`, kegagalan pekerja fail-closed, audio dan subtitle di tahap akhir), uji templat timeline (`bun run uji:templat-timeline`: penjadwal murni, contoh lolos `--ketat`, framemd5 dua render identik termasuk transisi, `kurangiGerak`), uji penyunting (`bun run uji:penyunting`: pengerasan server, grid track dan scrubber lewat papan ketik, pohon aksesibilitas, tujuh frame piksel identik dengan `render.mjs --still`, kontras, 320 px), uji segmentasi (`bun run uji:segmentasi`: skema dan fail-closed registri, ORT palsu, pra/pasca-proses bilangan bulat, EMA, CLI; inferensi nyata dilewati tanpa `AWVD_ORT`), uji gaya (`bun run uji:gaya`: kemurnian dan seed, radius halftone monoton, lebar ujung pita, didih konstan per kelompok, `kurangiGerak` tanpa didih, keluaran lolos daftar izin SVG, dua still templat kolase-kertas identik), uji gaya visual (`bun run uji:gaya-visual`: setiap gaya bawaan lolos, kontras 3:1 dan kunci tak dikenal dan palet gagal buta warna ditolak, `terapkan` identik antar-jalan dan sinkron dengan props galeri, `Gaya.dariData` menolak data tidak sah, dua still templat identik), uji kamera (`bun run uji:kamera`: kebalikan `keLayar`/`keDunia`, `bingkaiKe`, jalur di titik kunci, `periksaLaju` selaras `Transisi.kamera`, `kurangiGerak`, getar ber-seed, still templat identik dengan piksel pusat berwarna sasaran), uji lint-komposisi (`bun run uji:lint-komposisi`: satu fixture per kode temuan, tanpa positif palsu dari komentar dan string, pengecualian, kode keluar, JSON identik, semua templat lolos), uji panduan (`bun run uji:panduan`: label kotak fail-closed, jadwal dan keadaan per frame, `bangun.mjs`, `props.json` sinkron, still render identik byte dengan sorotan di elemen berlabel, kontras, pemutar di Chromium), uji lembar (`bun run uji:lembar`: pemilih frame, dimensi lembar dan manifest, byte-identik antar-jalan, sel identik piksel dengan `render.mjs --still` termasuk di sekitar transisi, kode keluar 2 dan 3 tanpa berkas), uji cek (`bun run uji:cek`: dekode PNG, ukur kontras, aturan murni, fixture cacat sengaja di Chromium, `data-cek-izin`, JSON identik dua kali jalan, templat tanpa galat; di bawah 60 detik), uji independensi frame (`bun run uji:independensi-frame`: md5 tangkapan frame `contoh-dasar` dan `transisi-galeri` sama untuk urutan maju, mundur, dan acak ber-seed di satu sesi dan di sesi baru tanpa pemanasan, sama dengan `render.mjs --still`, serta flag `--disable-partial-raster` dan kunci cache), uji lottie (`bun run uji:lottie`: pemetaan fps sumber ke komposisi, posisi frame kunci di Chromium, dua render byte-identik, md5 sama untuk urutan tangkapan maju, mundur, dan acak, lint; di bawah 60 detik), uji props skema (`bun run uji:props-skema`: validator tiap jenis dan jalur kunci, skema contoh templat, CLI `props periksa`, `render.mjs` keluar 2 sebelum Chromium diluncurkan, still bawaan identik md5 dengan props eksplisit, MP4 tanpa skema byte-identik, kunci cache setelah bawaan), uji render massal (`bun run uji:render-massal`: tiga butir byte-identik dengan `render.mjs` langsung, butir tak sah kode 2 tanpa MP4, id ganda atau tak aman ditolak, `--lanjut`, manifest identik antar-jalan, butir gagal render kode 1), uji kunci keluaran (`bun run uji:kunci-keluaran`: kunci atomik, kunci basi diambil alih tanpa sinyal, dua render serentak ke `--out` yang sama satu sukses dan satu kode 4 dengan MP4 byte-identik, kunci dilepas setelah sukses, galat, SIGINT, dan SIGTERM; di bawah 60 detik), uji format keluaran (`bun run uji:format-keluaran`: properti webm, png, dan gif lewat `ffprobe`, alfa terdekode, byte identik per format dan per jumlah pekerja, kombinasi tidak sah kode 2 sebelum Chromium, kunci folder png, `--format mp4` sama dengan bawaan; di bawah 60 detik), uji tokoh-contoh (`bun run uji:tokoh-contoh`: dua still identik byte, tiap segmen berbeda, idle mati dengan `kurangiGerak`, `ASET.md` karya asli; sekitar 7 detik), uji tokoh (`bun run uji:tokoh`: semua pose dan emosi terhingga, batas lonjakan di luar jendela transisi, keluaran identik dan tak bergantung urutan frame, `kurangiGerak`, fail-closed, path wajah lolos daftar izin SVG; di bawah 1 detik), uji blur gerak (`bun run uji:blur-gerak`: protokol frame pecahan opt-in dan perilaku helper, panjang jejak = kecepatan x sudut rana untuk tiga pasangan, benda diam byte-identik dengan tanpa blur, dua render dan `--paralel` 1 vs 3 identik, kunci dan hit cache, penolakan kode 2 sebelum Chromium; di bawah 60 detik), lalu sepuluh uji renderer (properti video, determinisme, still, rentang, audio, subtitle, skala, galat, kenyaringan siaran, determinisme `--skala` 0.5 dan 0.75); sekitar tiga menit. `bun run uji -- --simpan DIR` juga menyalin PNG still hasil uji ke `DIR`; CI memakainya untuk artefak `frame-contoh`.
- `bun run narasi <naskah.json> --out DIR`: naskah narasi dan WAV beku menjadi cue caption VTT/SRT yang sinkron (estimasi berjangkar jeda, lint cps profil audiens), stempel kata, dan `rencana-audio.json` untuk `bun run audio`; mesin suara opsional `sherpa-onnx` (TTS lokal: Supertonic untuk Indonesia, Kokoro untuk Inggris; narator bawaan bahasa Indonesia adalah karakter Nusa, dipakai penutur tanpa `karakter`; tidak dibundel, WAV dibekukan di cache berhash, label suara sintetis wajib, konten medis diperingatkan atau ditolak) ([docs/narasi-caption.md](docs/narasi-caption.md#tts-lokal-sherpa-onnx)). ASR lokal opsional (whisper.cpp; tidak dibundel, jalan lokal sehingga boleh untuk naskah internal): `--selaras whisper` memakai stempel kata hasil ASR untuk sorot kata (skor penyelarasan rendah jatuh ke estimasi), dan `bun run narasi transkripsi <audio> --out DIR` membuat caption dari audio tanpa naskah yang ditandai "hasil ASR, wajib ditinjau manusia" ([docs/narasi-caption.md](docs/narasi-caption.md#asr-lokal-whispercpp)).
- `bun run timeline periksa [timeline.json]`: validator `timeline.json` (skema 1) fail-closed sebelum Chromium: skema, rujukan ke `aset.json` dan `sumber.json` nyata, tumpang tindih dan transisi, waktu klip, audio, atribusi, kebijakan kutipan, dan elemen terbawa per batas (`elemen` dan `bawa` di butir, [docs/timeline.md](docs/timeline.md#elemen-terbawa-per-batas)); kode keluar 2 untuk timeline tidak valid. Render: `bun templates/timeline/siapkan.mjs <timeline.json> --out DIR` (ekstraksi klip, validasi `--ketat`, aset) lalu `bun run render templates/timeline/index.html --props-file DIR/props.json --out ...`; audio lewat `bun run audio -- --timeline` ([docs/timeline.md](docs/timeline.md#templat-render); alur lengkap dari menulis sampai MP4 bersuara: [Alur ujung ke ujung](docs/timeline.md#alur-ujung-ke-ujung)). Uji: `bun run uji:templat-timeline` (ikut `bun run uji`).
- `bun run penyunting <timeline.json> [--port N] [--buka] [--draf] [--cache DIR] [--timpa]`: penyunting pratinjau lokal untuk `timeline.json`: scrubber, daftar track, panel masalah dari validator, frame yang identik piksel dengan `render.mjs --still`, dan penyuntingan dasar (pindah, potong butir sederhana, ubah durasi, urungkan, ulangi; semua dapat dilakukan tanpa seret, hanya dengan papan ketik). Ekspor menulis `<nama>.sunting.json` di folder sumber (`--timpa` menimpa sumber) **hanya bila validator lolos**, secara atomik; jalur keluaran hanya ditentukan CLI. Tombol **Unduh cadangan** (papan ketik, tanpa pintasan karakter global) mengunduh `<nama>.sunting.json` langsung dari peramban, identik byte demi byte dengan ekspor, untuk dipakai bila server gagal menulis; timeline yang ditolak validator tetap bisa diunduh dengan peringatan yang diumumkan. Server `Bun.serve` hanya mendengarkan `127.0.0.1` dengan token sesi, mencetak URL `http://127.0.0.1:<port>/?token=...` ([docs/penyunting.md](docs/penyunting.md#kondisi-nyata-55), alur: [docs/timeline.md](docs/timeline.md#menyunting-secara-visual)). Uji: `bun run uji:penyunting` (ikut `bun run uji`).
- `bun run segmentasi periksa [--model ID] [--jalur BERKAS]` dan `bun run segmentasi daftar [--json]`: pemeriksa lingkungan hapus latar lokal (modul `scripts/segmentasi-lib.js`, #88; dipakai efek klip `hapusLatar`, #89). `periksa` memastikan `onnxruntime-node` (dipasang pengguna di luar repo, ditunjuk `AWVD_ORT`; bukan dependensi) termuat dan, dengan `--model selfie|modnet`, bahwa bobot di `AWVD_MODEL_DIR` cocok dengan ukuran dan sha256 registri `data/model-segmentasi.json` (fail-closed) dan sesi dapat dibuat; kode keluar 0 siap, 1 lingkungan belum lengkap, 2 validasi gagal, tanpa keluaran standar bila gagal. Hanya Linux x64 yang diuji ([docs/segmentasi-latar.md](docs/segmentasi-latar.md#modul-segmentasi-libjs), [docs/batasan.md](docs/batasan.md#segmentasi-latar-lokal)). Uji: `bun run uji:segmentasi` dan `bun run uji:klip` (ikut `bun run uji`; uji `hapusLatar` berjalan penuh di CI dengan ORT palsu, inferensi nyata hanya bila `AWVD_ORT` dan `AWVD_MODEL_DIR` diset, selain itu dilewati).
- `bun run audio -- --timeline timeline.json --klip-props klip-props.json --out campuran.wav [--rencana-keluar rencana-audio.json] [--draf]`: rencana audio diturunkan dari track audio dan `audio.mode` butir video `timeline.json`; timeline diperiksa penuh lebih dulu (fail-closed) ([docs/video-tertanam-audio.md](docs/video-tertanam-audio.md#rencana-dari-timelinejson)). Butir audio peran `efek` (mis. WAV dari `bun run sfx`) diturunkan ke `rencana.efek` dan dicampur pada offset sampel tepat tanpa penyamaan ke kenyaringan ucapan dan di luar ducking ([docs/video-tertanam-audio.md](docs/video-tertanam-audio.md#efek-suara)). Uji: `bun run uji:audio-timeline` (ikut `bun run uji`). Klip ber-speed (`waktu.kecepatan` konstan atau ramp) diregangkan dengan `atempo` sinkron dengan frame, jangkauan 0,5 sampai 4x; reverse, freeze, dan kecepatan di luar jangkauan sudah ditolak R09 oleh `timeline periksa` ([docs/video-tertanam-audio.md](docs/video-tertanam-audio.md#audio-klip-ber-speed-atempo)). Uji: `bun run uji:audio-waktu` (ikut `bun run uji`).

## Dokumentasi

Dokumentasi rinci ada di folder [`docs/`](docs/README.md); tabel di bawah menyalin indeksnya. Versi adalah versi dokumen, bukan versi software.

| Dokumen | Isi | Versi |
| --- | --- | --- |
| [docs/README.md](docs/README.md) | Indeks dokumen, peta dokumen, aturan menambah dokumen | `v1.66.2` |
| [docs/arsitektur.md](docs/arsitektur.md) | Alur render, konsep komposisi, protokol `window.video`, pemblokiran jaringan, determinisme, peran upstream | `v1.10.0` |
| [docs/api-runtime.md](docs/api-runtime.md) | Referensi API `scripts/runtime.js` | `v1.9.0` |
| [docs/cli.md](docs/cli.md) | Flag `render.mjs`, kode keluar, jaringan dan font, encode, kenyaringan | `v1.20.0` |
| [docs/aset.md](docs/aset.md) | `bun run aset`: manifest `aset.json`, matriks lisensi, SVG, resolusi, sRGB, atribusi, helper runtime | `v1.1.0` |
| [docs/lint-komposisi.md](docs/lint-komposisi.md) | `bun run lint-komposisi`: lint statis komposisi, kode temuan, pengecualian | `v1.1.0` |
| [docs/pemeriksaan-mutu.md](docs/pemeriksaan-mutu.md) | `bun run periksa`: pemeriksaan, ambang, kilatan, hitam, beku, senyap, potongan, kadens | `v1.2.1` |
| [docs/cek-komposisi.md](docs/cek-komposisi.md) | `bun run cek`: cek komposisi di browser (teks luber, area aman, ukuran teks, kontras dari piksel), `data-cek-izin`, mode sapuan `--sapu` | `v1.3.0` |
| [docs/konsep-jenis-alur.md](docs/konsep-jenis-alur.md) | `bun run konsep`: 13 jenis video, 6 alur (termasuk B-roll ringkas berhash), tingkat bukti, profil audiens, perlakuan dan lembar fakta opsional | `v1.4.0` |
| [docs/sop.md](docs/sop.md) | SOP sebagai dokumen cetak dan bahan video | `v1.1.0` |
| [docs/video-tertanam-audio.md](docs/video-tertanam-audio.md) | Klip tertanam dan timeline audio | `v1.12.0` |
| [docs/olah-klip.md](docs/olah-klip.md) | Efek klip saat ekstraksi: stabilisasi, chroma key, hapus latar lokal, LUT `.cube`, warna, keseimbangan, kunci cache | `v1.3.0` |
| [docs/pelajari-reaction.md](docs/pelajari-reaction.md) | `bun run pelajari`, kebijakan kutipan wajar, gerbang hukum GH, templat reaction | `v1.0.0` |
| [docs/visual-audiens.md](docs/visual-audiens.md) | Profil audiens, ukuran teks, buta warna, ketajaman, efek dekoratif | `v1.1.0` |
| [docs/transisi-animasi.md](docs/transisi-animasi.md) | Modul `scripts/transisi.js`: 21 transisi, 13 animasi elemen, `kurangiGerak`, biaya kompresi | `v1.2.0` |
| [docs/kamera-kontinu.md](docs/kamera-kontinu.md) | Modul `scripts/kamera.js`: kamera dunia 2D kontinu, `kurangiGerak`, hubungan dengan `kenBurns`/`Transisi.kamera`/`kameraSasaran`, templat `kanvas-kontinu` | `v1.0.0` |
| [docs/tokoh.md](docs/tokoh.md) | Modul `scripts/tokoh.js` (`window.Tokoh`): rig tokoh generik (kerangka, 8 pose, 12 emosi, urutan kunci dengan antisipasi dan take, kedip dan napas ber-seed, helper wajah), `kurangiGerak`, membawa tokoh sendiri; avatar bawaan Nusa dan sinkron bibir | `v1.2.0` |
| [docs/aksesibilitas.md](docs/aksesibilitas.md) | Subtitle, kontras, kilatan, gerak, teks alternatif aset, peta fitur aksesibilitas | `v1.13.0` |
| [docs/batasan.md](docs/batasan.md) | Batasan yang diketahui | `v1.16.0` |
| [docs/lisensi-kepatuhan.md](docs/lisensi-kepatuhan.md) | Lisensi, pihak ketiga, model TTS dan OpenRAIL-M, tanggung jawab aset, matriks lisensi aset, matriks model segmentasi, video pihak ketiga | `v1.10.0` |
| [docs/pedoman-produksi.md](docs/pedoman-produksi.md) | Pedoman produksi berbasis riset dan checklist | `v1.3.1` |
| [docs/roadmap.md](docs/roadmap.md) | Roadmap fase F1–F10, paritas fitur, kandidat ditunda, label dan milestone | `v1.33.0` |
| [docs/log-keputusan.md](docs/log-keputusan.md) | Log keputusan awvd (KP-001 dst.) | `v1.74.0` |
| [docs/narasi-caption.md](docs/narasi-caption.md) | `bun run narasi`: `naskah.json`, estimasi berjangkar jeda, cue VTT/SRT dengan lint cps, rencana audio, mode dan posisi caption | `v1.5.1` |
| [docs/ketukan.md](docs/ketukan.md) | `bun run ketukan`: onset fluks spektral, tempo autokorelasi, ketukan berselaras grid, `ketukan.json`, helper `window.Ketukan`, audit potongan timeline terhadap ketukan, batas bukti | `v1.1.0` |
| [docs/analisis-audio.md](docs/analisis-audio.md) | `bun run analisis-audio`: level RMS, energi pita logaritmik, dan interval senyap per frame berbilangan bulat, `analisis-audio.json`, helper `window.AnalisisAudio`, contoh pemakaian, batas bukti | `v1.0.1` |
| [docs/potong-senyap.md](docs/potong-senyap.md) | `bun run potong-senyap`: rencana potong jeda senyap dari analisis audio dan penerapannya ke satu butir klip video di `timeline.json` | `v1.1.0` |
| [docs/potong-kata.md](docs/potong-kata.md) | `bun run potong-kata`: rencana potong per kata dari stempel kata (pengisi ucapan dan kata pilihan), gabungan dengan senyap, tinjauan manusia sebelum penerapan ke `timeline.json` | `v1.0.0` |
| [docs/sfx.md](docs/sfx.md) | `bun run sfx`: efek suara prosedural ke WAV, skema `sfx.json`, jenis efek, determinisme, batas bukti | `v1.1.0` |
| [docs/reframe.md](docs/reframe.md) | Reframe 16:9 ke 9:16: crop berkeyframe, `reframe.json`, `window.Reframe`, saran fokus opsional | `v1.0.0` |
| [docs/timeline.md](docs/timeline.md) | `timeline.json` (skema 1), validator `bun run timeline periksa`, templat render generik, rencana audio | `v1.7.1` |
| [docs/penyunting.md](docs/penyunting.md) | Penyunting pratinjau lokal F6: `bun run penyunting` (server `Bun.serve` berpengerasan, scrubber, grid track, frame identik piksel dengan render; penyuntingan dasar pindah, potong, ubah durasi, urungkan; ekspor `<nama>.sunting.json` hanya bila validator lolos; jalur tanpa seret; aksesibilitas yang diterapkan; penyimpangan dari rancangan) | `v2.2.0` |
| [docs/segmentasi-latar.md](docs/segmentasi-latar.md) | Hapus latar lokal F5: modul segmentasi dan registri (#88) dan efek klip `hapusLatar` (#89), model, lisensi, uji CPU sintetis, ORT opsional | `v1.2.0` |
| [docs/props-skema.md](docs/props-skema.md) | Skema props bertipe `props.skema.json`: jenis entri, bawaan, kunci wajib dan tak dikenal, validasi fail-closed sebelum Chromium, `--skema-props`, `bun run props periksa`, hubungan dengan kunci cache | `v1.0.0` |
| [docs/gaya-prosedural.md](docs/gaya-prosedural.md) | Modul `scripts/gaya.js` (`window.Gaya`): halftone, tekstur kertas, tepi kertas sobek, pita, guratan mendidih, templat `kolase-kertas`, biaya render filter | `v1.1.0` |
| [docs/gaya-visual.md](docs/gaya-visual.md) | Gaya visual sebagai data tervalidasi: skema, validasi kontras dan buta warna, enam gaya bawaan, CLI `gaya-visual`, `Gaya.dariData`, templat `gaya-galeri` | `v1.0.0` |
| [docs/lottie.md](docs/lottie.md) | Adaptor opsional `scripts/lottie.js` (`window.Lottie`): animasi Lottie lokal per nomor frame lewat lottie-web, pemetaan fps sumber ke komposisi, templat `lottie-contoh` | `v1.0.0` |
| [docs/render-massal.md](docs/render-massal.md) | `bun run render-massal`: satu MP4 per butir daftar props, validasi semua butir sebelum render, manifest deterministik, `--lanjut`, `--serentak`, kode keluar, batasan | `v1.0.0` |
| [docs/lembar-kontak.md](docs/lembar-kontak.md) | `bun run lembar`: lembar kontak banyak frame dalam satu PNG dari satu sesi browser, pemilih frame, manifest, sel identik piksel dengan `--still` | `v1.0.0` |
| [docs/riset-rujukan-eksternal.md](docs/riset-rujukan-eksternal.md) | Riset lima repo rujukan: lisensi dan batas pemakaian, ide yang diadopsi (F7 sampai F10), yang tidak diambil | `v1.3.1` |
| [docs/docker.md](docs/docker.md) | Citra render referensi: `Dockerfile` terpin (basis berdigest, Bun, ffmpeg/libx264, Chromium headless shell, font OFL), pemakaian, workflow pembuktian dua render md5, lisensi, batasan | `v1.0.1` |
| [docs/ai-quality-adoption.md](docs/ai-quality-adoption.md) | Usulan panduan kualitas keluaran AI berbasis bukti per jenis tugas dan adopsi konsep eksternal (hanya konsep, tanpa impor kode) | `v1.0.0` |
| [docs/standar-validasi-sanitasi-masukan.md](docs/standar-validasi-sanitasi-masukan.md) | Standar validasi dan sanitasi masukan tidak tepercaya: validasi sisi server dengan daftar putih, penyandian per konteks keluaran, kueri berparameter, uji negatif | `v1.0.0` |
| [AGENTS.md](AGENTS.md) | Aturan kerja AI agent, git, rilis, dokumentasi | `v1.17.0` |
| [CHANGELOG.md](CHANGELOG.md) | Riwayat perubahan software | - |

## Struktur repo

```text
scripts/render.mjs      CLI renderer (Chromium + ffmpeg): orkestrator segmen dan pekerja paralel; render-sesi.mjs (sesi browser, jaringan, font, tangkapan), render-segmen.mjs (pekerja satu segmen), kunci-keluaran.mjs (kunci berkas keluaran <out>.lock, kode keluar 4), render-cache.mjs (cache segmen: kunci, manifest berkas, simpan dan cari)
scripts/runtime.js      runtime komposisi (defineVideo, interpolasi, helper)
scripts/periksa.mjs     alat QC pasca-render
scripts/lint-komposisi.mjs  lint statis komposisi (CLI); lint-komposisi-lib.js: aturan murni dan tokenizer
scripts/cek.mjs         cek komposisi di browser (bun run cek): sesi render, sampel frame, temuan per elemen; cek-lib.js: aturan murni, dekode PNG, ukur kontras
scripts/sop.mjs         generator SOP (dokumen cetak + bahan video); sop-alir.js: perutean garis alir
scripts/klip.mjs        validasi manifest sumber dan ekstraksi frame klip (dengan efek: stabil, kunciWarna, hapusLatar, LUT .cube, warna, keseimbangan)
scripts/audio.mjs       perakit timeline audio
scripts/sfx.js          sintesis efek suara prosedural (jenis, filter, campur, penulis WAV); sfx.mjs: CLI sfx.json -> WAV
scripts/konsep.mjs      konsep video: jenis, alur, brief, persetujuan
scripts/konsep-artefak.mjs  perlakuan.json dan fakta.json opsional (validator, kerangka, pencocokan angka naskah); diuji scripts/uji-konsep-artefak.mjs
scripts/aset.mjs        aset: tambah, impor, periksa (manifest aset.json); aset-lib.js: logika bersama,
                        aset-svg.js: pemeriksa dan pembersih SVG berdaftar-izin, browser.js: cari Chromium
scripts/ketukan.mjs     deteksi ketukan dan tempo dari audio lokal -> ketukan.json dan audit timeline terhadap ketukan; ketukan.js: helper komposisi (window.Ketukan)
scripts/render-massal.mjs  render banyak variasi dari daftar props (bun run render-massal): validasi semua butir, subproses render.mjs per butir, manifest.json deterministik, --lanjut
scripts/props.mjs       periksa props terhadap skema props bertipe (bun run props periksa) dan pemuat skema untuk render.mjs; props-skema.js: validator murni (jenis, bawaan, kunci tak dikenal)
scripts/analisis-audio.mjs  analisis audio per frame (level RMS, energi pita log, senyap; nilai bilangan bulat) -> analisis-audio.json; analisis-audio.js: helper komposisi (window.AnalisisAudio)
scripts/potong-senyap.mjs   rencana potong jeda senyap dari analisis-audio.json -> rencana-potong.json; penerapan ke timeline.json (pecah butir, geser, validasi ketat)
scripts/potong-kata.mjs     rencana potong per kata dari kata.json (pengisi ucapan, kata pilihan; gabungan dengan senyap) -> rencana-potong.json; penerapan ke timeline.json hanya setelah tinjauan manusia; data/pengisi-kata.json: daftar pengisi bawaan
scripts/reframe.mjs     reframe 16:9 ke 9:16: periksa reframe.json, saran fokus heuristik; reframe.js: helper komposisi (window.Reframe)
scripts/pelajari.mjs    statistik gaya dari video lokal (ritme potongan, palet, kenyaringan)
scripts/kutipan.mjs     kebijakan kutipan wajar dan gerbang hukum GH (dipanggil klip.mjs dan audio.mjs)
scripts/narasi.mjs      naskah.json -> cue caption VTT/SRT, stempel kata, rencana audio; narasi-selaras.mjs:
                        estimasi timing berjangkar jeda, narasi-cue.mjs: pengelompokan cue, lint, VTT/SRT,
                        narasi-caption.mjs: skema mode, posisi, zona, dan jangkar penutur
                        narasi-tts.mjs: adaptor TTS lokal opsional (sherpa-onnx, cache berhash, label sintetis),
                        narasi-asr.mjs: ASR lokal opsional (whisper.cpp): penyelarasan kata dan transkripsi,
                        normalisasi-id.mjs: normalisasi teks Indonesia untuk TTS
scripts/timeline.mjs    validator timeline.json (skema 1, fail-closed): bun run timeline periksa; timeline.js: penjadwal render timeline (window.Timeline)
scripts/lembar.mjs     lembar kontak (bun run lembar): banyak frame dalam satu sesi Chromium disusun ffmpeg tile menjadi satu PNG + manifest JSON; memakai bukaSesi dari render-sesi.mjs
scripts/segmentasi-lib.js segmentasi orang lokal (bingkai RGB -> mask alfa 8 bit): registri model bersha256 fail-closed, ORT opsional dari AWVD_ORT (bukan dependensi), ubah ukuran bilangan bulat, ambang, EMA deterministik;
                        segmentasi.mjs: bun run segmentasi periksa|daftar
scripts/penyunting.mjs  penyunting pratinjau lokal (bun run penyunting): server Bun.serve 127.0.0.1 dengan rute POST periksa dan ekspor; halamannya di scripts/penyunting/ (index.html, penyunting.js, penyunting.css, model.js = model suntingan murni dan serialisasi timeline yang dipakai bersama server)
scripts/preset-jenis.js salinan preset untuk browser (DIHASILKAN dari data/jenis-video.json)
data/                   jenis-video.json (13 jenis), alur-produksi.json (6 alur), audiens.json (5 profil audiens),
                        suara.json (katalog mesin dan 15 karakter suara TTS), gaya-visual.json (enam gaya visual bawaan: palet, tipografi, gerak, kamera, tekstur, suara), model-segmentasi.json (registri model segmentasi dengan sha256), skema-timeline.json (JSON Schema timeline.json)
scripts/transisi.js     modul transisi dan animasi elemen (window.Transisi), dimuat setelah runtime.js
scripts/gaya.js         modul gaya prosedural (window.Gaya: halftone, kertas, potongKertas, pita, guratan, didih), dimuat setelah runtime.js
scripts/gaya-visual.js  gaya visual sebagai data tervalidasi (window.GayaVisual: periksa, validasi, variabelCss), dimuat setelah runtime.js; gaya-visual.mjs: CLI bun run gaya-visual (daftar, periksa, terapkan)
scripts/kamera.js       kamera kanvas kontinu (window.Kamera), dimuat setelah runtime.js
scripts/tokoh.js        rig tokoh generik (window.Tokoh: kerangka, pose, emosi, urutan kunci), dimuat setelah runtime.js
scripts/avatar-nusa.js  avatar pemandu bawaan (window.AvatarNusa), dimuat setelah tokoh.js
scripts/lip-sync.mjs    bukaan dan bentuk mulut per frame dari keluaran narasi
scripts/test-*.mjs      uji avatar Nusa, sinkron bibir, dan templatnya
scripts/lottie.js       adaptor Lottie opsional (window.Lottie; lottie-web, berkas lokal), dimuat setelah runtime.js
scripts/uji*.mjs        uji otomatis (runtime, periksa, sop, klip, audio, konsep, visual, transisi, aset, pelajari, narasi, caption, ketukan, analisis-audio, potong-senyap, potong-kata, timeline, reframe, audio-timeline, audio-waktu, render-paralel, templat-timeline, penyunting, segmentasi, panduan, gaya, kamera, tokoh, tokoh-contoh, lembar, sfx, cek, independensi-frame, props-skema, lottie, kunci-keluaran, render-massal, format-keluaran, blur-gerak, renderer)
templates/<nama>/       komposisi contoh generik + ASET.md (catatan aset pihak ketiga):
                        contoh-dasar (dengan props.skema.json: skema props contoh; juga di transisi-galeri), sop, klip-tertanam (dengan LUT contoh di lut/), konsep-contoh, transisi-galeri, kolase-kertas (gaya prosedural: potongan kertas, halftone, guratan mendidih), gaya-galeri (galeri gaya visual bawaan dari data/gaya-visual.json), lottie-contoh (animasi Lottie lokal buatan sendiri), tokoh-contoh (satu tokoh geometris asli di atas window.Tokoh), aset-contoh, reaction,
                        narasi-contoh (demo mode dan posisi caption: index.html, buat-props.mjs),
                        timeline-contoh (timeline.json dan timeline-efek.json, timeline-elemen.json contoh, aset.json dan sumber.json kecil, media buatan sendiri),
                        timeline (templat render generik timeline.json: index.html, siapkan.mjs),
                        reframe-contoh (reframe 16:9 ke 9:16: reframe.json, data fiktif),
                        kanvas-kontinu (satu pengambilan: kanvas besar empat panel fiktif, kamera Kamera.jalur antar-ketukan, props kurangiGerak dan getar; menyatakan subFrame: true untuk --blur-gerak),
                        tokoh-contoh (satu tokoh geometris asli "Bidak" di atas window.Tokoh: index.html, props.json kurangiGerak; karya asli repo),
                        avatar-nusa (pemandu bawaan Nusa: index.html, mouth.js beku, make-mouth.mjs),
                        panduan-langkah (video panduan langkah demi langkah: index.html, panduan.js, naskah.json, manifest.json, dua layar fiktif PNG, bangun.mjs, pemutar.template.html)
docs/                   dokumentasi rinci (indeks: docs/README.md)
.github/                workflow CI uji (uji.yml), workflow Docker (docker.yml: bangun citra referensi dan bukti dua render md5; bukan check wajib), dan template pull request
Dockerfile .dockerignore  citra render referensi terpin (docs/docker.md); dibangun dan diuji hanya oleh workflow Docker
.claude/agents/         subagent pelaksana (kritis, kompleks, sederhana) untuk orchestrator
AGENTS.md  CLAUDE.md    aturan kerja AI agent (CLAUDE.md hanya merujuk AGENTS.md)
CHANGELOG.md  LICENSE   riwayat software dan lisensi MIT
.cache/ out/            cache klip dan hasil render; diabaikan git
```

## Kontribusi

Setiap perubahan lewat branch dan pull request (`<jenis>/<ringkas>`), dan merge hanya setelah semua check (`uji`, GitGuardian) berstatus SUCCESS. Perubahan konsep atau fitur wajib membawa pembaruan dokumen di PR yang sama. Aturan lengkapnya ada di [AGENTS.md](AGENTS.md): §Git dan PR untuk alur git, dan §Dokumentasi untuk peta "perubahan apa memperbarui dokumen mana". Rencana kerja ada di [docs/roadmap.md](docs/roadmap.md); setiap pekerjaan dimulai dari issue (formulir tugas, bug, riset, atau epik) dan PR menutupnya dengan `Closes #n`.

Ada dua jenis versi yang berbeda. Versi dokumen (`Version` di blok Metadata README, AGENTS.md, dan dokumen di `docs/`) menandai revisi dokumen. Versi software ada di `package.json` dan `CHANGELOG.md`. README `v2.0.0` tidak berarti awvd `2.0.0`.

## Rilis

Rilis bertag pertama adalah [`v0.1.0`](https://github.com/ahliweb/awvd/releases/tag/v0.1.0) (2026-12-07). Versi software mengikuti [Semantic Versioning](https://semver.org/lang/id/); selama `0.y.z`, API publik (protokol `window.video`/`renderFrame`, flag CLI, skema data) belum dinyatakan stabil. Perubahan sesudah rilis dicatat di [CHANGELOG.md](CHANGELOG.md) bagian `[Unreleased]`. awvd tidak di-deploy ke server mana pun; ia dipakai lokal dan di CI. Prosedur rilis bila kelak diputuskan pemilik ada di AGENTS.md §Rilis dan Deployment.

## Lisensi

awvd berlisensi [MIT](LICENSE). Kode ditulis sendiri tanpa menyalin Remotion maupun repositori skill-nya; pihak ketiga dan tanggung jawab pengguna atas aset (font, musik, gambar, footage, klip, suara TTS) ada di [docs/lisensi-kepatuhan.md](docs/lisensi-kepatuhan.md).

**Peringatan hukum: video pihak ketiga.** awvd tidak menyediakan dan tidak akan menyediakan pengunduh atau perekam video platform (YouTube, TikTok, Facebook, Instagram, X, dan sejenisnya); fitur sumber hanya menerima berkas yang sah Anda miliki, dengan manifest dan atribusi. Kutipan untuk video reaction dan ulasan diperiksa terhadap kebijakan internal yang terukur dan gerbang tinjauan hukum, bukan jaminan kutipan sah. Dokumentasi ini bukan nasihat hukum; rincian di [docs/pelajari-reaction.md](docs/pelajari-reaction.md).

## Changelog

### 2026-12-28 - v2.81.2

- Indeks dokumentasi: `docker.md` v1.0.1 (Bun 1.5.0 di citra) dan `docs/README.md` v1.66.2.

### 2026-12-24 - v2.81.1

- Indeks dokumentasi: `narasi-caption.md` v1.5.1 (rujukan `bun run lip-sync` dan avatar Nusa, #215) dan `docs/README.md` v1.66.1.

### 2026-12-24 - v2.81.0

- §Perintah utama: avatar pemandu bawaan Nusa (`scripts/avatar-nusa.js`, `templates/avatar-nusa/`) dan `bun run lip-sync` (#215). §Struktur repo mencantumkannya. Indeks dokumentasi: `docs/tokoh.md` v1.2.0, `docs/roadmap.md` v1.33.0, dan `log-keputusan.md` v1.74.0.

### 2026-12-22 - v2.80.0

- Indeks dokumentasi: `AGENTS.md` v1.17.0 (Pedoman Eksekusi Wajib disamakan dengan template v1.19.0).

### 2026-12-18 - v2.79.0

- §Perintah utama: `bun run narasi` memuat narator TTS bawaan Nusa (penutur tanpa `karakter`). Indeks dokumentasi memperbarui `narasi-caption.md` v1.5.0 dan `docs/README.md` v1.65.0 (#209).

### 2026-12-16 - v2.78.0

- Indeks dokumentasi: dokumen baru `standar-validasi-sanitasi-masukan.md` v1.0.0, `AGENTS.md` v1.16.0, dan `docs/README.md` v1.64.0.

### 2026-12-16 - v2.77.0

- Indeks dokumentasi: dokumen baru `ai-quality-adoption.md` v1.0.0 (usulan panduan kualitas keluaran AI) dan `docs/README.md` v1.63.0.

### 2026-12-08 - v2.76.0

- Indeks dokumentasi: `AGENTS.md` v1.15.0 (Pedoman Eksekusi Wajib disamakan dengan template v1.11.0).

### 2026-12-07 - v2.75.0

- Indeks dokumentasi: `lint-komposisi.md` v1.1.0 (salinan modul awvd tervendor, #200), `log-keputusan.md` v1.72.0 (KP-150), dan `docs/README.md` v1.62.0.

### 2026-12-07 - v2.74.0

- Indeks dokumentasi: `cek-komposisi.md` v1.3.0, `transisi-animasi.md` v1.2.0 (penanda peralihan `cek --sapu`, #199), `log-keputusan.md` v1.71.0 (KP-149), dan `docs/README.md` v1.61.0.

### 2026-12-07 - v2.73.0

- Indeks dokumentasi: `pemeriksaan-mutu.md` v1.2.1 (toleransi pembulatan stempel subtitle, #198), `log-keputusan.md` v1.70.0 (KP-148), dan `docs/README.md` v1.60.0.

### 2026-12-07 - v2.72.0

- §Rilis: rilis bertag pertama `v0.1.0` (2026-12-07) dan kebijakan Semantic Versioning selama `0.y.z`. Indeks dokumentasi memperbarui versi `AGENTS.md` v1.14.0, `arsitektur.md` v1.10.0, `log-keputusan.md` v1.69.0 (KP-147), dan `docs/README.md` v1.59.0.

### 2026-12-07 - v2.71.1

- Indeks dokumentasi: `AGENTS.md` v1.13.1 (papan koordinasi issue #195).

### 2026-12-07 - v2.71.0

- Indeks dokumentasi memperbarui versi `arsitektur.md` v1.9.0, `cli.md` v1.20.0, `batasan.md` v1.16.0 (renderer menunggu `<img>` baru atau berganti src sebelum tangkapan, #189), `log-keputusan.md` v1.68.0 (KP-145), dan `docs/README.md` v1.58.0.

### 2026-12-07 - v2.70.0

- Indeks dokumentasi memperbarui versi `narasi-caption.md` v1.4.0 (opsi `caption.pinjamMaks`, #190), `log-keputusan.md` v1.67.0 (KP-146), dan `docs/README.md` v1.57.0.

### 2026-12-07 - v2.69.0

- Indeks dokumentasi memperbarui versi `cek-komposisi.md` v1.2.1 (identitas blok mode sapuan `cek --sapu`, #185), `log-keputusan.md` v1.66.0 (KP-143), dan `docs/README.md` v1.56.0.

### 2026-12-07 - v2.68.0

- Indeks dokumentasi memperbarui versi `sfx.md` v1.1.0 (keluaran sfx sampai 3600 detik, #186), `log-keputusan.md` v1.65.0, dan `docs/README.md` v1.55.0.

### 2026-12-07 - v2.67.0

- Penutupan F10: indeks dokumentasi memperbarui versi `roadmap.md` v1.32.0 (F10 selesai), `AGENTS.md` v1.13.0 (peta pemicu alat F10), `cli.md` v1.19.0, `timeline.md` v1.7.1, `riset-rujukan-eksternal.md` v1.3.1, dan `docs/README.md` v1.54.0.

### 2026-12-06 - v2.66.0

- §Perintah utama: templat `tokoh-contoh` (satu tokoh geometris asli di atas `window.Tokoh`, #171) dan `bun run uji:tokoh-contoh`. §Struktur repo mencantumkan templat dan uji baru. Indeks dokumentasi memperbarui versi `tokoh.md` v1.1.0, `log-keputusan.md` v1.64.0 (KP-139), dan `docs/README.md` v1.53.0.

### 2026-12-06 - v2.65.0

- §Perintah utama: gaya visual sebagai data tervalidasi (`bun run gaya-visual`, `Gaya.dariData`, `Gaya.variabelCss`, #172) dan `bun run uji:gaya-visual` di `bun run uji`. §Struktur repo: `scripts/gaya-visual.js`, `scripts/gaya-visual.mjs`, `data/gaya-visual.json`, dan templat `gaya-galeri`. Indeks dokumentasi mendaftarkan `docs/gaya-visual.md` v1.0.0 dan memperbarui versi `gaya-prosedural.md` v1.1.0, `log-keputusan.md` v1.63.0 (KP-140), dan `docs/README.md` v1.52.0.

### 2026-12-06 - v2.64.0

- Perintah `timeline periksa` memuat elemen terbawa per batas (#174); §Struktur repo memuat `timeline-elemen.json`; indeks dokumentasi memperbarui `timeline.md` v1.7.0, `log-keputusan.md` v1.62.0 (KP-142), dan `docs/README.md` v1.51.0.

### 2026-12-06 - v2.63.0

- §Perintah utama: `bun run potong-kata` (potong per kata dan pengisi ucapan dari stempel kata, #169) dan uji potong-kata di `bun run uji`. §Struktur repo: `scripts/potong-kata.mjs` dan `data/pengisi-kata.json`. Indeks dokumentasi mendaftarkan `docs/potong-kata.md` v1.0.0 dan memperbarui versi `potong-senyap.md` v1.1.0, `log-keputusan.md` v1.61.0 (KP-137), dan `docs/README.md` v1.50.0.

### 2026-12-06 - v2.62.1

- Indeks dokumentasi memperbarui versi `cli.md` v1.18.1 (kunci berkas keluaran tercipta atomik beserta isinya, #181) dan `docs/README.md` v1.49.1.

### 2026-12-06 - v2.62.0

- §Perintah utama: rig tokoh generik (`scripts/tokoh.js`, #170) dan `bun run uji:tokoh`. §Struktur repo mencantumkan `scripts/tokoh.js`. Indeks dokumentasi mendaftarkan `docs/tokoh.md` v1.0.0 dan memperbarui versi `aksesibilitas.md` v1.13.0, `log-keputusan.md` v1.60.0 (KP-138), dan `docs/README.md` v1.49.0.

### 2026-12-06 - v2.61.0

- §Perintah utama: `bun run konsep` memuat subperintah opsional `perlakuan` (`baru`, `periksa`) dan `fakta` (`periksa [--naskah]`) dan uji konsep-artefak (`bun run uji:konsep-artefak`, ikut `bun run uji`). §Struktur repo: `scripts/konsep-artefak.mjs`. Indeks dokumentasi memperbarui versi `konsep-jenis-alur.md` v1.4.0, `pedoman-produksi.md` v1.3.1, `log-keputusan.md` v1.59.0 (KP-141), dan `docs/README.md` v1.48.0.

### 2026-12-06 - v2.60.0

- Indeks dokumentasi memperbarui versi `roadmap.md` v1.31.0 (fase F10 Penyutradaraan terstruktur), `riset-rujukan-eksternal.md` v1.3.0, `log-keputusan.md` v1.58.0 (KP-136), `AGENTS.md` v1.12.1, dan `docs/README.md` v1.47.0.

### 2026-12-06 - v2.59.0

- Penutupan F9: indeks dokumentasi memperbarui versi `roadmap.md` v1.30.0, `cli.md` v1.18.0, `riset-rujukan-eksternal.md` v1.2.1, `analisis-audio.md` v1.0.1, `AGENTS.md` v1.12.0, dan `docs/README.md` v1.46.0. §Perintah utama: kalimat peran audio `efek` yang tertulis dua kali di baris `bun run audio` (sejak penggabungan #140) dihapus satu.

### 2026-12-06 - v2.58.0

- §Perintah utama: `bun run render --blur-gerak N [--sudut-rana S]` (motion blur sub-frame opt-in, #157) dan uji blur-gerak di `bun run uji`. §Struktur repo: `scripts/uji-blur-gerak.mjs` dan templat `kanvas-kontinu` menyatakan `subFrame: true`. Indeks dokumentasi memperbarui versi `arsitektur.md` v1.8.0, `api-runtime.md` v1.9.0, `cli.md` v1.17.0, `batasan.md` v1.15.0, `log-keputusan.md` v1.57.0, dan `docs/README.md` v1.45.0.

### 2026-12-06 - v2.57.0

- §Perintah utama: `bun run potong-senyap` (rencana potong jeda senyap dan penerapan ke timeline, #152) dan uji potong-senyap di `bun run uji`. §Struktur repo: `scripts/potong-senyap.mjs`. Indeks dokumentasi memuat `docs/potong-senyap.md` v1.0.0 dan memperbarui versi `timeline.md` v1.6.0, `log-keputusan.md` v1.56.0, dan `docs/README.md` v1.44.0.

### 2026-12-06 - v2.56.0

- §Perintah utama: `bun run render --format mp4|webm|png|gif` (WebM VP9 beralfa dengan Opus, urutan PNG beralfa, GIF; #156) dan uji format-keluaran di `bun run uji`. Indeks dokumentasi memperbarui versi `arsitektur.md` v1.7.0, `cli.md` v1.16.0, `batasan.md` v1.14.0, `log-keputusan.md` v1.55.0, dan `docs/README.md` v1.43.0.

### 2026-12-06 - v2.55.0

- §Perintah utama: adaptor Lottie opsional (`scripts/lottie.js`, `templates/lottie-contoh/`, #154) dan `bun run uji:lottie`. §Struktur repo mencantumkan `scripts/lottie.js` dan templat `lottie-contoh`. Indeks dokumentasi memuat `docs/lottie.md` v1.0.0 dan memperbarui versi `lisensi-kepatuhan.md` v1.10.0, `log-keputusan.md` v1.54.0, dan `docs/README.md` v1.42.0.

### 2026-12-06 - v2.54.0

- §Struktur repo: `Dockerfile`, `.dockerignore`, dan workflow Docker (#155). Indeks dokumentasi memuat `docs/docker.md` v1.0.0 dan memperbarui versi `batasan.md` v1.13.0, `log-keputusan.md` v1.53.0, dan `docs/README.md` v1.41.0.

### 2026-12-06 - v2.53.0

- §Perintah utama: `bun run render-massal` (satu MP4 per butir daftar props, #151) dan uji render-massal di `bun run uji`. §Struktur repo: `scripts/render-massal.mjs`. Indeks dokumentasi memuat `docs/render-massal.md` v1.0.0 dan memperbarui versi `cli.md` v1.15.0, `log-keputusan.md` v1.52.0, dan `docs/README.md` v1.40.0.

### 2026-12-06 - v2.52.0

- §Perintah utama: `bun run render` mengambil kunci berkas keluaran `<out>.lock`, dan render kedua ke `--out` yang sama keluar dengan kode 4 (#150); uji kunci-keluaran di `bun run uji`. Indeks dokumentasi memperbarui versi `arsitektur.md` v1.6.0, `cli.md` v1.14.0, `log-keputusan.md` v1.51.0, dan `docs/README.md` v1.39.0.

### 2026-12-06 - v2.51.0

- §Perintah utama: `bun run konsep` memuat alur `broll-ringkas` dan subperintah `periksa-spec` (#153); §Struktur repo: 6 alur. Indeks dokumentasi memperbarui versi `konsep-jenis-alur.md` v1.3.0, `log-keputusan.md` v1.50.0, dan `docs/README.md` v1.38.0.

### 2026-12-06 - v2.50.0

- Indeks dokumentasi memperbarui versi `roadmap.md` v1.29.0 (fase F9 Keluaran dan produksi lanjutan), `riset-rujukan-eksternal.md` v1.2.0, `log-keputusan.md` v1.49.0 (KP-127), `AGENTS.md` v1.11.1, dan `docs/README.md` v1.37.0.

### 2026-12-06 - v2.49.0

- Indeks dokumentasi memperbarui versi `roadmap.md` v1.28.0 (F7 dan F8 selesai), `riset-rujukan-eksternal.md` v1.1.0, `log-keputusan.md` v1.48.0 (KP-126), `AGENTS.md` v1.11.0 (peta pemicu alat F7/F8), dan `docs/README.md` v1.36.0.

### 2026-12-06 - v2.48.0

- §Perintah utama: `bun run cek` memuat komposisi dari URL aslinya lewat hook `sesi.evaluasi` (URL `file://` dengan query diterima; tanpa salinan sementara, #142). Indeks dokumentasi memperbarui versi `cek-komposisi.md` v1.2.0, `log-keputusan.md` v1.47.0, dan `docs/README.md` v1.35.0.

### 2026-12-06 - v2.47.0

- §Perintah utama: `bun run cek --sapu [langkah]` (keterbacaan teks layar dan jeda mati, #118). Indeks dokumentasi memperbarui versi `cek-komposisi.md` v1.1.0, `aksesibilitas.md` v1.12.0, `log-keputusan.md` v1.46.0, dan `docs/README.md` v1.34.0.

### 2026-12-06 - v2.46.0

- §Perintah utama: skema props bertipe (`bun run props periksa`, `render.mjs --skema-props`, `bun run uji:props-skema` di `bun run uji`; #127). §Struktur repo: `scripts/props.mjs`, `scripts/props-skema.js`, dan `props.skema.json` contoh. Indeks dokumentasi memuat `docs/props-skema.md` v1.0.0 dan memperbarui versi `arsitektur.md` v1.5.0, `api-runtime.md` v1.8.0, `cli.md` v1.13.0, `log-keputusan.md` v1.45.0, dan `docs/README.md` v1.33.0.

### 2026-12-06 - v2.45.0

- §Perintah utama: `bun run analisis-audio` (#126) dan cakupan uji analisis audio. §Struktur repo: `scripts/analisis-audio.mjs`, `scripts/analisis-audio.js`. Indeks dokumentasi memuat `docs/analisis-audio.md` v1.0.0 dan memperbarui versi `cli.md` v1.12.0, `log-keputusan.md` v1.44.0, dan `docs/README.md` v1.32.0.

### 2026-12-06 - v2.44.0

- §Perintah utama: `bun run audio` menerima peran audio `efek` di timeline dan `efek[]` di rencana (#124). §Struktur repo: `timeline-efek.json` di templat `timeline-contoh`. Indeks dokumentasi memperbarui versi `video-tertanam-audio.md` v1.12.0, `timeline.md` v1.5.0, `log-keputusan.md` v1.43.0, dan `docs/README.md` v1.31.0.

### 2026-12-06 - v2.43.0

- §Perintah utama: gaya kolase kertas (`scripts/gaya.js`, `templates/kolase-kertas/`, #121) dan `bun run uji:gaya`. §Struktur repo mencantumkan `scripts/gaya.js` dan templat `kolase-kertas`. Indeks dokumentasi memuat `docs/gaya-prosedural.md` v1.0.0 dan memperbarui versi `visual-audiens.md` v1.1.0, `batasan.md` v1.12.0, `log-keputusan.md` v1.42.0, dan `docs/README.md` v1.30.0.

### 2026-12-06 - v2.42.0

- §Perintah utama: kamera kanvas kontinu (`scripts/kamera.js`, `templates/kanvas-kontinu/`, #122) dan `bun run uji:kamera`. §Struktur repo mencantumkan `scripts/kamera.js` dan templat `kanvas-kontinu`. Indeks dokumentasi memuat `docs/kamera-kontinu.md` v1.0.0 dan memperbarui versi `aksesibilitas.md` v1.11.0, `log-keputusan.md` v1.41.0, dan `docs/README.md` v1.29.0.

### 2026-12-06 - v2.41.0

- §Perintah utama: `bun run periksa` memuat pemeriksaan potongan keras dan kadens shot serta flag `--timeline` (#116). Indeks dokumentasi memperbarui versi `pemeriksaan-mutu.md` v1.2.0, `log-keputusan.md` v1.40.0, dan `docs/README.md` v1.28.0.

### 2026-12-06 - v2.40.0

- §Perintah utama: `bun run lembar` (lembar kontak, #114) dan `bun run uji:lembar` (ikut `bun run uji`). §Struktur repo mencantumkan `scripts/lembar.mjs`. Indeks dokumentasi memuat `docs/lembar-kontak.md` v1.0.0 dan memperbarui versi `pedoman-produksi.md` v1.3.0, `log-keputusan.md` v1.39.0, dan `docs/README.md` v1.27.0.

### 2026-12-06 - v2.39.0

- §Perintah utama: `bun run lint-komposisi` (lint statis komposisi, #113) dan uji lint-komposisi di `bun run uji`. §Struktur repo: `scripts/lint-komposisi.mjs`, `scripts/lint-komposisi-lib.js`. Indeks dokumentasi memuat `docs/lint-komposisi.md` v1.0.0 dan memperbarui versi `arsitektur.md` v1.4.0, `log-keputusan.md` v1.38.0, dan `docs/README.md` v1.26.0.

### 2026-12-06 - v2.38.0

- §Perintah utama: `bun run cek` (cek komposisi di browser, #117) dan uji cek di `bun run uji`. §Struktur repo: `scripts/cek.mjs`, `scripts/cek-lib.js`. Indeks dokumentasi memuat `docs/cek-komposisi.md` v1.0.0 dan memperbarui versi `aksesibilitas.md` v1.10.0, `log-keputusan.md` v1.37.0, dan `docs/README.md` v1.25.0.

### 2026-12-06 - v2.37.0

- §Perintah utama: `bun run uji` memuat uji independensi frame (#119, `bun run uji:independensi-frame`). §Struktur repo mencantumkannya. Indeks dokumentasi memperbarui versi `arsitektur.md` v1.3.1, `cli.md` v1.11.0, `batasan.md` v1.11.1, `log-keputusan.md` v1.36.0, dan `docs/README.md` v1.24.0.

### 2026-12-06 - v2.36.0

- §Perintah utama: `bun run ketukan audit` (#125) dan cakupan uji ketukan; indeks dokumentasi memperbarui versi `ketukan.md` v1.1.0, `cli.md` v1.10.0, `log-keputusan.md` v1.35.0, dan `docs/README.md` v1.23.0.

### 2026-12-06 - v2.35.0

- §Perintah utama: `bun run sfx` (efek suara prosedural, #123) dan `bun run uji:sfx` di `bun run uji`. §Struktur repo: `scripts/sfx.js`, `scripts/sfx.mjs`, `scripts/uji-sfx.mjs`. Indeks dokumentasi mendaftarkan `sfx.md` v1.0.0 dan memperbarui versi `lisensi-kepatuhan.md` v1.8.0, `log-keputusan.md` v1.34.0, dan `docs/README.md` v1.22.0.

### 2026-12-06 - v2.34.0

- Indeks dokumentasi memperbarui versi `api-runtime.md` v1.7.0 (helper runtime `tahan`, `benihDidih`, `kurvaMonoton`, `sampul`, #120), `log-keputusan.md` v1.33.0, dan `docs/README.md` v1.21.0.

### 2026-12-06 - v2.33.0

- §Perintah utama: `bun run periksa` memuat pemeriksaan bingkai hitam, frame beku, dan senyap (#115). Indeks dokumentasi memperbarui versi `pemeriksaan-mutu.md` v1.1.0, `log-keputusan.md` v1.32.0, dan `docs/README.md` v1.20.0.

### 2026-12-06 - v2.32.0

- Indeks dokumentasi: dokumen baru `riset-rujukan-eksternal.md` v1.0.0 (riset lima repo rujukan, asal fase F7 dan F8), `roadmap.md` v1.27.0, `log-keputusan.md` v1.31.0, `docs/README.md` v1.19.0 (sebelumnya tercatat basi v1.17.13), `AGENTS.md` v1.10.1.

### 2026-12-06 - v2.31.0

- §Perintah utama: video panduan langkah demi langkah (`templates/panduan-langkah/`, `bangun.mjs`) dan `bun run uji:panduan`; §Struktur repo mencantumkan templat dan uji baru. Indeks dokumentasi memperbarui versi `pedoman-produksi.md` v1.2.0 dan `log-keputusan.md` v1.30.0.

### 2026-12-06 - v2.30.4

- Indeks dokumentasi memperbarui versi `docs/sop.md` menjadi v1.1.0 (#106: status draf).

### 2026-12-06 - v2.30.3

- Indeks dokumentasi memperbarui versi `docs/narasi-caption.md` menjadi v1.3.1 (#107: perpanjangan cue cps dibulatkan ke atas).

### 2026-11-27 - v2.30.2

- Indeks dokumentasi memperbarui versi `AGENTS.md` v1.10.0; §Struktur repo menyebut subagent `pelaksana-kritis`.

### 2026-11-08 - v2.30.1

- Indeks dokumentasi memperbarui versi `roadmap.md` v1.26.1 dan `docs/README.md` v1.17.13.

### 2026-11-08 - v2.30.0

- §Perintah utama: `bun run penyunting` memuat tombol Unduh cadangan (#98). §Struktur repo: `scripts/penyunting/model.js` memuat serialisasi bersama server. Indeks dokumentasi: `penyunting.md` v2.2.0, `aksesibilitas.md` v1.9.2, `roadmap.md` v1.26.0, `docs/README.md` v1.17.12.

### 2026-11-08 - v2.29.0

- Indeks dokumentasi: `penyunting.md` v2.1.0 (#94), `aksesibilitas.md` v1.9.1, `roadmap.md` v1.25.0, `docs/README.md` v1.17.11.

### 2026-11-08 - v2.28.0

- §Perintah utama: `klip[].efek` memuat `hapusLatar` (hapus latar lokal tanpa layar hijau, #89); `bun run segmentasi` dan uji klip (ORT palsu di CI) disesuaikan. §Struktur repo: `scripts/klip.mjs` memuat `hapusLatar`. Indeks dokumentasi: `olah-klip.md` v1.3.0, `video-tertanam-audio.md` v1.11.0, `segmentasi-latar.md` v1.2.0, `batasan.md` v1.11.0, `lisensi-kepatuhan.md` v1.7.1, `roadmap.md` v1.24.0, `log-keputusan.md` v1.29.0, `docs/README.md` v1.17.10.

### 2026-11-08 - v2.27.0

- §Perintah utama: `bun run penyunting` memuat penyuntingan dasar dan ekspor ber-validator (#55) beserta `--timpa`. §Struktur repo: `scripts/penyunting/model.js`. Indeks dokumentasi: `penyunting.md` v2.0.0, `aksesibilitas.md` v1.9.0, `timeline.md` v1.4.0, `roadmap.md` v1.23.0, `log-keputusan.md` v1.28.0, `docs/README.md` v1.17.9.

### 2026-11-08 - v2.26.0

- §Perintah utama: `bun run segmentasi` (periksa lingkungan hapus latar lokal) dan uji segmentasi di `bun run uji` (#88). §Struktur repo: `scripts/segmentasi-lib.js`, `scripts/segmentasi.mjs`, `scripts/uji-segmentasi.mjs`, `data/model-segmentasi.json`. Indeks dokumentasi: `segmentasi-latar.md` v1.1.0, `lisensi-kepatuhan.md` v1.7.0, `batasan.md` v1.10.0, `roadmap.md` v1.22.0, `log-keputusan.md` v1.27.0, `docs/README.md` v1.17.8.

### 2026-11-08 - v2.25.0

- §Perintah utama: `bun run penyunting` (penyunting pratinjau lokal baca-saja, #54) dan uji penyunting di `bun run uji`. §Struktur repo: `scripts/penyunting.mjs`, `scripts/penyunting/`, dan `scripts/uji-penyunting.mjs`. Indeks dokumentasi: `penyunting.md` v1.1.0, `aksesibilitas.md` v1.8.0, `roadmap.md` v1.21.0, `log-keputusan.md` v1.26.0, dan `docs/README.md` v1.17.7.

### 2026-11-08 - v2.24.0

- Indeks dokumentasi: `docs/README.md` v1.17.6, `arsitektur.md` v1.3.0, `cli.md` v1.9.0, `batasan.md` v1.9.0, `roadmap.md` v1.20.0, `log-keputusan.md` v1.25.0. §Perintah utama: `bun run render` dengan `--cache-segmen`, `--cache-dir`, `--cache-maks`; §Struktur repo: `scripts/render-cache.mjs` (#46).

### 2026-11-08 - v2.23.0

- Indeks dokumentasi: mendaftarkan `docs/segmentasi-latar.md` (v1.0.0, rancangan hapus latar lokal, #51); versi `docs/README.md` v1.17.5, `lisensi-kepatuhan.md` v1.6.0, `roadmap.md` v1.19.0, dan `log-keputusan.md` v1.24.0.

### 2026-11-08 - v2.22.0

- Indeks dokumentasi: `docs/README.md` v1.17.4, `video-tertanam-audio.md` v1.10.0, `olah-klip.md` v1.2.1, `roadmap.md` v1.18.1, `log-keputusan.md` v1.23.0. §Perintah utama: `bun run klip` memuat `--verifikasi` dan `--bersihkan` (#46, sebagian).

### 2026-11-08 - v2.21.2

- Indeks dokumentasi: `timeline.md` v1.3.1 dan `video-tertanam-audio.md` v1.9.1. §Perintah utama: `timeline periksa` menolak butir bersuara dengan kecepatan di luar 0,5..4x (R09, #84).

### 2026-11-08 - v2.21.1

- Indeks dokumentasi: `timeline.md` v1.3.0 dan `roadmap.md` v1.18.0. §Struktur repo: dua baris `scripts/uji*.mjs` yang kembar (satu basi) digabung menjadi satu baris yang memuat semua uji. §Perintah utama menautkan bagian Alur ujung ke ujung di `docs/timeline.md`.

### 2026-11-08 - v2.21.0

- §Perintah utama: `bun run audio` meregangkan audio klip ber-speed (konstan dan ramp) dengan `atempo` sinkron dengan pemetaan frame (F3/05, #42; jangkauan 0,5 sampai 4x, reverse dan freeze ditolak) dan `bun run uji` memuat uji audio-waktu (`bun run uji:audio-waktu`). §Struktur repo: daftar uji memuat audio-waktu. Indeks dokumentasi memperbarui versi `api-runtime.md` v1.6.1, `video-tertanam-audio.md` v1.9.0, `timeline.md` v1.2.0, `roadmap.md` v1.17.0, `log-keputusan.md` v1.22.0, dan `docs/README.md` v1.17.1.

### 2026-11-08 - v2.20.0

- Indeks dokumentasi memuat `docs/penyunting.md` (v1.0.0) dan memperbarui versi `docs/README.md` v1.17.0 (sebelumnya basi di v1.16.3), `roadmap.md`, dan `log-keputusan.md`.

### 2026-11-08 - v2.19.1

- Indeks dokumentasi memperbarui versi `cli.md` dan `batasan.md` menjadi v1.8.1 (durasi MP4 dikunci rentang frame, isu #79).

### 2026-11-08 - v2.19.0

- §Perintah utama: render `timeline.json` lewat templat generik `templates/timeline/` (`siapkan.mjs` lalu `bun run render`) dan uji templat-timeline di `bun run uji`. §Struktur repo: `scripts/timeline.js` dan templat `timeline`. Indeks dokumentasi memperbarui versi `docs/timeline.md` v1.1.0, `roadmap.md`, `log-keputusan.md`, dan `docs/README.md`.

### 2026-11-08 - v2.18.0

- §Perintah utama: `bun run render` dengan `--paralel N` dan `--tangkap png|jpeg` (render selalu lewat segmen, MP4 sama untuk N berapa pun) dan uji render-paralel di `bun run uji`. §Struktur repo: `render-sesi.mjs`, `render-segmen.mjs`. Indeks dokumentasi memperbarui versi `cli.md` v1.8.0, `arsitektur.md` v1.2.0, `batasan.md` v1.8.0, `roadmap.md`, `log-keputusan.md`, dan `docs/README.md`.

### 2026-11-08 - v2.17.1

- §Perintah utama: `bun run audio -- --timeline` (rencana audio dari `timeline.json`) dan uji audio-timeline di `bun run uji`. Indeks dokumentasi memperbarui versi `video-tertanam-audio.md` v1.8.0, `roadmap.md`, `log-keputusan.md`, dan `docs/README.md`.

### 2026-11-08 - v2.17.0

- §Perintah utama: `bun run reframe periksa|saran` dan uji reframe di `bun run uji`. §Struktur repo: `scripts/reframe.mjs`, `scripts/reframe.js`, templat `reframe-contoh`. Indeks dokumentasi memuat `docs/reframe.md` (v1.0.0) dan versi dokumen yang berubah. §Perintah utama dirapikan: baris ganda sisa merge (`bun run uji` tiga kali, `bun run klip` tiga kali, `bun run narasi` dan `bun run konsep` dua kali) digabung menjadi satu baris per perintah; baris `bun run uji` kini juga menyebut uji audio.

### 2026-11-08 - v2.16.3

- Indeks dokumentasi memperbarui versi `api-runtime.md` v1.6.0 (helper `keyframe`), `roadmap.md`, dan `docs/README.md`.

### 2026-11-07 - v2.16.2

- Indeks dokumentasi: `log-keputusan.md` v1.16.1, `docs/README.md` v1.15.2.

### 2026-11-07 - v2.16.1

- Indeks dokumentasi: versi `docs/timeline.md` menjadi v1.0.1.

### 2026-11-07 - v2.16.0

- §Perintah utama: `bun run timeline periksa` dan uji timeline di `bun run uji`. Indeks dokumentasi memuat `docs/timeline.md` dan versi dokumen yang berubah (`docs/README.md` v1.15.0, `batasan.md` v1.7.0, `cli.md` v1.6.0, `roadmap.md` v1.10.0, `log-keputusan.md` v1.16.0). §Struktur repo: `scripts/timeline.mjs`, `data/skema-timeline.json`, `scripts/uji-timeline.mjs`, dan templat `timeline-contoh`. Baris `bun run uji` menyebut uji ketukan; baris `bun run uji` ganda yang basi dihapus.

### 2026-11-07 - v2.15.0

- §Perintah utama: `bun run narasi` memuat `--selaras whisper` dan subperintah `transkripsi` (ASR whisper.cpp lokal opsional, tidak dibundel). §Struktur repo: `narasi-asr.mjs`. Indeks dokumentasi memperbarui versi `docs/README.md` v1.14.0, `narasi-caption.md` v1.3.0, `lisensi-kepatuhan.md` v1.5.0, `aksesibilitas.md` v1.7.0, `batasan.md` v1.6.1, `cli.md` v1.5.0, `roadmap.md` v1.9.0, dan `log-keputusan.md` v1.15.0.

### 2026-11-07 - v2.14.0

- §Perintah utama: `bun run ketukan` (deteksi ketukan musik) dan `bun run uji:ketukan` di `bun run uji`. §Struktur repo: `scripts/ketukan.mjs`, `scripts/ketukan.js`, `scripts/uji-ketukan.mjs`. Indeks dokumentasi memuat `docs/ketukan.md` dan versi dokumen yang berubah.

### 2026-11-07 - v2.13.0

- §Perintah utama menyebut pemetaan waktu klip (trim, speed, ramp, reverse, freeze). Indeks dokumentasi memperbarui versi `docs/README.md` v1.12.0, `api-runtime.md` v1.5.0, `video-tertanam-audio.md` v1.7.0, `roadmap.md` v1.7.0, dan `log-keputusan.md` v1.13.0.

### 2026-11-07 - v2.12.0

- §Perintah utama: `bun run narasi` memuat mesin suara opsional `sherpa-onnx` (TTS lokal, tidak dibundel). §Struktur repo: `narasi-tts.mjs`, `normalisasi-id.mjs`, dan `data/suara.json`. Indeks dokumentasi memperbarui versi `docs/README.md`, `cli.md`, `video-tertanam-audio.md`, `aksesibilitas.md`, `batasan.md`, `lisensi-kepatuhan.md`, `roadmap.md`, `log-keputusan.md`, dan `narasi-caption.md`.

### 2026-11-07 - v2.11.0

- §Perintah utama: mode dan posisi caption (helper runtime, templat demo) dan `bun run uji:caption` di `bun run uji`. Baris `bun run uji` yang ganda dan basi dihapus, dan jumlah uji renderer dikoreksi menjadi sepuluh. §Struktur repo: `scripts/narasi-caption.mjs`, `scripts/uji-caption.mjs`, templat `narasi-contoh` sebagai demo caption (baris templat yang ganda digabung). Versi dokumen yang berubah di indeks.

### 2026-11-07 - v2.10.0

- Efek klip: §Perintah utama menyebut stabilisasi dan chroma key (PNG beralfa) di `klip[].efek`; indeks dokumentasi memuat `docs/olah-klip.md` v1.2.0 (dan versi dokumen yang berubah); §Struktur repo menyebut efek baru di `klip.mjs`. `bun run uji` tidak berubah (uji klip diperluas, perlu ffmpeg; uji vidstab dilewati bila build tidak memilikinya).

### 2026-11-07 - v2.9.0

- §Perintah utama: `bun run audio` memuat olah suara per trek (peredam bising `afftdn`/`arnndn`, pengubah nada dan tempo) dan `bun run uji` memuat uji audio (`bun run uji:audio`). Struktur repo menambahkan uji audio; versi indeks dokumentasi diperbarui (`video-tertanam-audio` v1.4.0, `roadmap` v1.3.0, `log-keputusan` v1.8.0, `docs/README` v1.7.1).

### 2026-11-07 - v2.8.0

- §Dokumentasi: kolom Versi indeks diperbarui (`konsep-jenis-alur.md`, `transisi-animasi.md`, `aksesibilitas.md`, `log-keputusan.md`, `docs/README.md`). Ringkasan `bun run konsep` dan transisi menyebut preset transisi di brief dan `kurangiGerak` dari konsep.

### 2026-11-07 - v2.8.0

- §Dokumentasi: kolom Versi indeks diperbarui (`konsep-jenis-alur.md`, `transisi-animasi.md`, `aksesibilitas.md`, `log-keputusan.md`, `docs/README.md`). Ringkasan `bun run konsep` dan transisi menyebut preset transisi di brief dan `kurangiGerak` dari konsep.

### 2026-11-07 - v2.7.0

- §Perintah utama: `bun run narasi` dan uji narasi di `bun run uji`. Indeks dokumentasi memuat `docs/narasi-caption.md` dan versi dokumen yang berubah. §Struktur repo: `scripts/narasi*.mjs`, `scripts/uji-narasi.mjs`, dan `templates/narasi-contoh`.

### 2026-11-07 - v2.6.0

- Efek warna klip: indeks dokumentasi memuat `docs/olah-klip.md` (dan versi dokumen yang berubah), §Perintah utama menyebut `klip[].efek`, §Struktur repo menyebut efek di `klip.mjs` dan LUT contoh di `templates/klip-tertanam/lut/`. `bun run uji` tidak berubah (uji klip diperluas).

### 2026-11-07 - v2.5.2

- §Struktur repo: `bun run uji` memuat sepuluh uji renderer (menambah determinisme `--skala`); indeks dokumentasi memperbarui versi `arsitektur.md`, `cli.md`, `transisi-animasi.md`, dan `batasan.md`.

### 2026-11-07 - v2.5.1

- Perintah utama menyebut helper runtime aset; kolom Versi indeks dokumentasi diperbarui (`api-runtime` v1.3.0, `aset` v1.1.0, `aksesibilitas` v1.3.1, `roadmap` v1.0.1, `log-keputusan` v1.5.0, `docs/README` v1.5.1).

### 2026-11-07 - v2.5.0

- Mendaftarkan `docs/roadmap.md` di indeks dokumentasi; Kontribusi menyebut roadmap dan formulir issue.

### 2026-11-07 - v2.4.0

- Perintah utama, indeks dokumentasi (versi dokumen yang berubah dan baris `docs/pelajari-reaction.md`), dan struktur repo memuat `bun run pelajari`, kebijakan kutipan wajar (`scripts/kutipan.mjs`), templat `reaction`, dan uji pelajari. `bun run uji` kini juga menjalankan uji pelajari. Peringatan hukum tentang video pihak ketiga ada di [docs/lisensi-kepatuhan.md](docs/lisensi-kepatuhan.md#video-pihak-ketiga-dan-kutipan-wajar).

### 2026-11-07 - v2.3.0

- Fitur aset: perintah `bun run aset` di Perintah utama, `scripts/aset*.{mjs,js}` dan `templates/aset-contoh` di Struktur repo, serta indeks dokumentasi memuat `docs/aset.md` dan versi dokumen yang berubah. `bun run uji` kini juga menjalankan uji aset. Render memblokir permintaan jaringan non-lokal.

### 2026-11-07 - v2.2.0

- Menambahkan modul transisi dan animasi: `scripts/transisi.js`, `templates/transisi-galeri/`, dan `scripts/uji-transisi.mjs`. Indeks dokumentasi memuat `docs/transisi-animasi.md` (dan versi dokumen yang berubah), §Struktur repo mencantumkan modul, uji, dan templat baru, dan `bun run uji` kini juga menjalankan uji transisi.

### 2026-11-07 - v2.1.0

- Mendaftarkan `docs/visual-audiens.md` di indeks dokumentasi dan memperbarui kolom Versi dokumen yang berubah (`api-runtime`, `pemeriksaan-mutu`, `konsep-jenis-alur`, `aksesibilitas`, `batasan`, `pedoman-produksi`, `log-keputusan`, `docs/README`).
- §Perintah utama: `bun run uji` kini juga menjalankan uji visual. §Struktur repo: `data/audiens.json` dan uji visual.

### 2026-11-07 - v2.0.0

- Struktur dokumentasi berubah (major): isi rinci README dipindah ke folder `docs/` tanpa mengurangi informasi, dan README menjadi ringkasan dengan indeks dokumentasi. Pemetaan: §Alur render, §Konsep komposisi, §Aturan determinisme, §Peran repo: upstream (rinci), dan §Pemakaian di AhliWeb ke `docs/arsitektur.md`; §Referensi API runtime ke `docs/api-runtime.md`; §Flag CLI ke `docs/cli.md`; §Pemeriksaan mutu ke `docs/pemeriksaan-mutu.md`; §Konsep ke `docs/konsep-jenis-alur.md`; §SOP sebagai bahan video ke `docs/sop.md`; §Video di dalam video dan §Timeline audio ke `docs/video-tertanam-audio.md`; §Aksesibilitas ke `docs/aksesibilitas.md`; §Batasan yang diketahui ke `docs/batasan.md`; §Lisensi dan Kepatuhan ke `docs/lisensi-kepatuhan.md`.
- Dokumen baru: `docs/pedoman-produksi.md`, `docs/log-keputusan.md`, dan `docs/README.md` (indeks dan peta dokumen).
- §Struktur repo dirapikan (daftar ganda dihapus) dan §Perintah utama dipisah; rujukan "§..." di entri lama di bawah merujuk ke struktur README sebelum v2.0.0.

### 2026-11-07 - v1.10.0

- Menambahkan §Konsep: jenis video dan alur produksi: subperintah `bun run konsep` (`baru`, `daftar`, `periksa`, `brief`, `setuju`, `preset`, `sinkron-preset`), skema `konsep.json`, tabel 13 jenis dan 5 alur, diagram alur konsep sampai final, penjelasan tingkat bukti (banyak nilai adalah keputusan desain), konflik pedoman TikTok dan lint caption, preset di komposisi, dan batasan.
- §Referensi API runtime: menambahkan `presetJenis(nama)` (data dimuat lewat `scripts/preset-jenis.js`, dihasilkan dari `data/jenis-video.json`).
- §Pemeriksaan mutu: menambahkan flag `--konsep` (ambang durasi maks, cps, kenyaringan dari preset; pemeriksaan rasio; info burn-in).
- §Struktur repo: mencantumkan `scripts/konsep.mjs`, `scripts/preset-jenis.js`, `scripts/uji-konsep.mjs`, `data/`, dan `templates/konsep-contoh/`; `bun run uji` kini juga menjalankan uji konsep.

### 2026-11-07 - v1.9.0

- Menambahkan bagian Video di dalam video (aturan sumber dan lisensi, manifest `sumber.json`, `scripts/klip.mjs`, cache, warna, memakai klip di komposisi, templat `klip-tertanam`, batasan) dan Timeline audio (rencana audio, mode klip dan validasi pemegang suara, gain dan perakitan, narasi dan TTS).
- §Referensi API runtime: `gambarKosong`, `indeksFrameKlip`, `jalurFrameKlip`, `klipGambar`, `kreditKlip`, `angka`/`persen`/`rupiah`, dan `kenBurns`.
- §Aturan determinisme, §Batasan yang diketahui (butir `<video>` diganti rujukan ke fitur klip tertanam), §Struktur repo, dan §Tanggung jawab pengguna atas aset disesuaikan.

### 2026-11-07 - v1.8.0

- Menambahkan bagian SOP sebagai bahan video: alur Mermaid, perintah dan flag `scripts/sop.mjs`, skema `sop.json`, aturan validasi (termasuk pemindai data pribadi), isi dokumen cetak (lima simbol, segilima penghubung antar halaman, PDF bertag tanpa klaim PDF/UA), video dan caption (jadwal, segmen, narasi otomatis, cabang Ya/Tidak sebagai inferensi), dan daftar keputusan desain.
- §Struktur repo: `scripts/sop.mjs`, `scripts/sop-alir.js`, `scripts/uji-sop.mjs`, `templates/sop/`; `bun run uji` kini menjalankan `uji-sop.mjs` sebelum uji renderer.

### 2026-11-07 - v1.7.0

- Menambahkan §Pemeriksaan mutu (bun run periksa): flag, kode keluar, tabel pemeriksaan (encoding, kenyaringan, kilatan fotosensitif, subtitle, durasi) dengan ambang dan sumbernya, aproksimasi area uji kilatan, serta batasannya (penyaringan konservatif, bukan sertifikasi).
- §Struktur repo: mencantumkan `scripts/periksa.mjs`, `scripts/uji-periksa.mjs`, dan perintah `bun run periksa`; `bun run uji` kini juga menjalankan uji alat QC.

### 2026-11-07 - v1.6.0

- §Referensi API runtime: menambahkan `areaAman`, `ms` dan `durasi`, preset `easing` (standar, percepat, perlambat, ditekankanMasuk, ditekankanKeluar), `luminansRelatif`/`kontras`/`pilihTeksKontras`, `durasiBaca`, `pecahBaris`, `captionAktif`/`parseVtt`/`parseSrt`, dan `berjenjang`, masing-masing dengan sumbernya (EBU R 95, Material Design 3, NN/g, WCAG 2.2 SC 1.4.3, Netflix Timed Text Style Guide).
- §Struktur repo: mencantumkan `scripts/uji-runtime.mjs` dan `bun run uji:runtime`; `bun run uji` kini menjalankan uji unit runtime sebelum uji renderer.

### 2026-11-07 - v1.5.0

- §Flag CLI: menambahkan `--kenyaringan web|siaran|mati` dan laporan kenyaringan; `--audio` kini AAC-LC 48 kHz 384k; catatan encode BT.709, H.264 High, GOP tertutup beserta rujukan YouTube Help, EBU R 128, dan AES.
- §Alur render, §Batasan yang diketahui, dan §Struktur repo (sembilan uji) disesuaikan.

### 2026-11-07 - v1.4.1

- §Flag CLI: `--out` membuat folder tujuan bila belum ada.

### 2026-11-07 - v1.4.0

- Menambahkan bagian Peran repo: upstream: awvd hanya upstream, tabel batas isi awvd dan repo proyek, diagram hubungan dengan repo proyek, dan subbagian Memakai awvd di repo proyek (dependensi git terkunci SHA, struktur repo proyek, naik versi, lisensi).
- Risiko dan batasan di Klasifikasi repo dan bagian Pemakaian di AhliWeb disesuaikan.

### 2026-11-07 - v1.3.1

- Klasifikasi repo ditetapkan pemilik; menambahkan tingkat risiko.

### 2026-11-07 - v1.3.0

- Menambahkan bagian Klasifikasi repo (kelas dan domain masih usulan) dan Rilis.
- Struktur repo mencantumkan `.claude/agents/`.
- Mengganti "Hubungan dengan repo lain" menjadi "Pemakaian di AhliWeb" dan menghapus nama, path, serta tautan repo pedoman internal yang privat.

### 2026-11-07 - v1.2.0

- Menambahkan bagian Kontribusi dan dokumentasi (rujukan ke AGENTS.md §Dokumentasi, pemisahan versi dokumen dan software).
- Mendokumentasikan opsi `--simpan DIR` pada `bun run uji`.
- Struktur repo mencantumkan `templates/<nama>/ASET.md` dan template PR.

### 2026-11-07 - v1.1.0

- Menambahkan bagian Lisensi dan Kepatuhan menggantikan bagian Lisensi singkat.

### 2026-11-07 - v1.0.0

- README lengkap pertama: alur render, mulai cepat, konsep komposisi, API runtime, flag CLI, determinisme, aksesibilitas, batasan, struktur repo, dan hubungan dengan repo lain.
