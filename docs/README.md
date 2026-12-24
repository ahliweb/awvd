# Dokumentasi awvd

## Metadata

- Version: `v1.66.1`
- Last updated: `2026-12-24`
- Changeset: `Kolom Versi narasi-caption.md v1.5.1 (rujukan sinkron bibir, #215). Sebelumnya: Kolom Versi tokoh.md v1.2.0, roadmap.md v1.33.0, dan log-keputusan.md v1.74.0 (avatar bawaan Nusa, #215). Sebelumnya: Kolom Versi narasi-caption.md menjadi v1.5.0 (karakter suara bawaan Nusa, #209). Sebelumnya: Mendaftarkan standar-validasi-sanitasi-masukan.md v1.0.0 di tabel indeks; baris README.md (indeks ini) v1.64.0. Sebelumnya: Mendaftarkan ai-quality-adoption.md v1.0.0 (panduan kualitas keluaran AI, usulan) dan menambahkannya ke peta dokumen; baris README.md (indeks ini) v1.63.0. Sebelumnya: Kolom Versi lint-komposisi.md v1.1.0 (salinan modul tervendor, #200), log-keputusan.md v1.72.0 (KP-150), dan baris README.md (indeks ini) v1.62.0. Sebelumnya: Kolom Versi cek-komposisi.md v1.3.0 dan transisi-animasi.md v1.2.0 (penanda peralihan cek --sapu, #199), log-keputusan.md v1.71.0 (KP-149), dan baris README.md (indeks ini) v1.61.0.`

Pintu masuk ke seluruh dokumentasi rinci awvd. Ringkasan proyek, mulai cepat, dan perintah utama ada di [README akar](../README.md); aturan kerja kontributor dan AI agent ada di [AGENTS.md](../AGENTS.md); riwayat perubahan software ada di [CHANGELOG.md](../CHANGELOG.md).

## Indeks dokumen

Kolom Versi adalah versi dokumen (bukan versi software); nilainya harus sama dengan `Version` di blok Metadata dokumen itu.

| Dokumen | Isi | Versi |
| --- | --- | --- |
| [arsitektur.md](arsitektur.md) | Alur render, konsep komposisi, protokol `window.video`/`renderFrame`, pemblokiran jaringan, aturan determinisme, peran upstream, memakai awvd di repo proyek | `v1.10.0` |
| [api-runtime.md](api-runtime.md) | Referensi seluruh API `scripts/runtime.js`, pemetaan waktu klip, frame pecahan (`subFrame`), mode URL, sumber riset helper | `v1.9.0` |
| [cli.md](cli.md) | Flag `render.mjs`, kode keluar, jaringan dan font, encode BT.709, kenyaringan, daftar perintah lain | `v1.20.0` |
| [aset.md](aset.md) | `bun run aset`: manifest `aset.json`, matriks lisensi, SVG berdaftar-izin, resolusi, sRGB, atribusi, helper runtime (logo, ikon, kredit, font) | `v1.1.0` |
| [lint-komposisi.md](lint-komposisi.md) | `bun run lint-komposisi`: lint statis komposisi tanpa browser (determinisme dan jaringan), kode temuan, pengecualian `awvd-lint-izin` | `v1.1.0` |
| [pemeriksaan-mutu.md](pemeriksaan-mutu.md) | `bun run periksa` (termasuk `--konsep`): pemeriksaan, ambang, kilatan fotosensitif, hitam, beku, senyap, potongan, kadens | `v1.2.1` |
| [cek-komposisi.md](cek-komposisi.md) | `bun run cek`: cek komposisi di browser per elemen dan frame (teks luber, area aman, ukuran teks, kontras dari piksel), `data-cek-izin`, mode sapuan keterbacaan dan jeda mati (`--sapu`), kode keluar, JSON | `v1.3.0` |
| [konsep-jenis-alur.md](konsep-jenis-alur.md) | `bun run konsep`, `konsep.json`, 13 jenis video, 6 alur produksi (termasuk B-roll ringkas dengan tiga gerbang berhash), tingkat bukti, profil audiens, perlakuan dan lembar fakta opsional | `v1.4.0` |
| [sop.md](sop.md) | SOP sebagai dokumen cetak (PermenPAN-RB 35/2012) dan bahan video | `v1.1.0` |
| [video-tertanam-audio.md](video-tertanam-audio.md) | Video di dalam video (lisensi sumber, `klip.mjs`) dan timeline audio (`audio.mjs`), termasuk trek efek suara | `v1.12.0` |
| [olah-klip.md](olah-klip.md) | Efek klip saat ekstraksi: `klip[].efek` (stabilisasi, chroma key, hapus latar lokal `hapusLatar`, LUT `.cube`, warna, keseimbangan), rantai ffmpeg, kunci cache, LUT identitas, titik perluasan | `v1.3.0` |
| [pelajari-reaction.md](pelajari-reaction.md) | `bun run pelajari` (statistik gaya), kebijakan kutipan wajar, gerbang hukum GH, templat reaction, dasar hukum ringkas (bukan nasihat hukum) | `v1.0.0` |
| [visual-audiens.md](visual-audiens.md) | Profil audiens, ukuran teks, buta warna dan jarak warna, ketajaman (garis 2 px, 4:2:0, supersampling), efek dekoratif | `v1.1.0` |
| [transisi-animasi.md](transisi-animasi.md) | Modul `scripts/transisi.js`: 21 transisi, 13 animasi elemen, kustomisasi, profil dan `kurangiGerak`, biaya kompresi | `v1.2.0` |
| [kamera-kontinu.md](kamera-kontinu.md) | Modul `scripts/kamera.js` (`window.Kamera`): kamera dunia 2D kontinu (jalur, keLayar, keDunia, bingkaiKe, getar ber-seed, periksaLaju), `kurangiGerak`, hubungan dengan `kenBurns`, `Transisi.kamera`, dan `kameraSasaran`, templat `kanvas-kontinu` | `v1.0.0` |
| [tokoh.md](tokoh.md) | Modul `scripts/tokoh.js` (`window.Tokoh`): rig tokoh generik (kerangka, 8 pose, 12 emosi, urutan kunci dengan antisipasi dan take, kedip dan napas ber-seed, helper wajah), `kurangiGerak`, membawa tokoh sendiri; avatar bawaan Nusa dan sinkron bibir (`bun run lip-sync`) | `v1.2.0` |
| [aksesibilitas.md](aksesibilitas.md) | Subtitle, kontras, kilatan, kontrol pratinjau, gerak, teks alternatif aset, peta fitur aksesibilitas | `v1.13.0` |
| [batasan.md](batasan.md) | Batasan yang diketahui dan penunjuk ke batasan per fitur | `v1.16.0` |
| [lisensi-kepatuhan.md](lisensi-kepatuhan.md) | Lisensi MIT, asal kode, pihak ketiga, model TTS dan OpenRAIL-M, tanggung jawab atas aset, matriks lisensi aset, matriks model segmentasi, video pihak ketiga dan kutipan wajar | `v1.10.0` |
| [pedoman-produksi.md](pedoman-produksi.md) | Pedoman produksi berbasis riset, dipetakan ke fitur awvd, video panduan langkah demi langkah (templat, pemutar, distribusi CDN), checklist, rencana | `v1.3.1` |
| [roadmap.md](roadmap.md) | Roadmap: visi, fase F1–F10 dan kriteria keluarnya, paritas fitur, kandidat ditunda, label dan milestone GitHub | `v1.33.0` |
| [log-keputusan.md](log-keputusan.md) | Log keputusan awvd (KP-001 dst.) beserta alasan dan rujukan PR | `v1.74.0` |
| [narasi-caption.md](narasi-caption.md) | `bun run narasi`: skema `naskah.json`, estimasi timing berjangkar jeda, cue VTT/SRT dengan lint cps profil audiens, rencana audio, mode dan posisi caption, mesin suara pluggable, TTS dan ASR lokal opsional | `v1.5.1` |
| [ketukan.md](ketukan.md) | `bun run ketukan`: onset fluks spektral, tempo autokorelasi, ketukan berselaras grid, skema `ketukan.json`, helper `window.Ketukan`, audit potongan timeline terhadap ketukan, batas bukti | `v1.1.0` |
| [analisis-audio.md](analisis-audio.md) | `bun run analisis-audio`: level RMS, energi pita logaritmik, dan interval senyap per frame berbilangan bulat, `analisis-audio.json`, helper `window.AnalisisAudio`, contoh pemakaian, batas bukti | `v1.0.1` |
| [potong-senyap.md](potong-senyap.md) | `bun run potong-senyap`: rencana potong jeda senyap berbilangan bulat dari analisis audio, parameter bawaan, penerapan ke satu butir klip video di `timeline.json` (pecah, geser, validasi ketat, sumber tak ditimpa), batas bukti | `v1.1.0` |
| [potong-kata.md](potong-kata.md) | `bun run potong-kata`: rencana potong per kata dari stempel kata (pengisi ucapan dan kata pilihan) berformat sama dengan potong-senyap, basis waktu eksplisit, bantalan, gabungan dengan senyap, tinjauan manusia sebelum penerapan ke timeline, batas bukti | `v1.0.0` |
| [sfx.md](sfx.md) | `bun run sfx`: sintesis efek suara prosedural (klik, pop, whoosh, thump, ding, kertas, ketik) ke WAV 48 kHz tanpa sampel pihak ketiga, skema `sfx.json` fail-closed, determinisme byte, batas bukti | `v1.1.0` |
| [reframe.md](reframe.md) | Reframe 16:9 ke 9:16: crop berkeyframe deterministik, skema `reframe.json`, `window.Reframe`, saran fokus opsional tanpa model, templat `reframe-contoh` | `v1.0.0` |
| [timeline.md](timeline.md) | `timeline.json` (skema 1): track, butir, transisi tumpang tindih, pemetaan waktu klip; validator `bun run timeline periksa`, aturan R01-R18 dan W01-W11 (termasuk elemen terbawa per batas), kebijakan kutipan turunan; templat render generik `templates/timeline/` dan rencana audio turunan (peran audio `efek`) | `v1.7.1` |
| [penyunting.md](penyunting.md) | Penyunting pratinjau lokal F6: `bun run penyunting` (server `Bun.serve` berpengerasan, scrubber, grid track, frame identik piksel dengan render; penyuntingan dasar pindah, potong, ubah durasi, urungkan; ekspor `<nama>.sunting.json` hanya bila validator lolos; jalur tanpa seret; aksesibilitas yang diterapkan; penyimpangan dari rancangan) | `v2.2.0` |
| [segmentasi-latar.md](segmentasi-latar.md) | Hapus latar lokal F5: modul segmentasi dan registri model bersha256 (#88), efek klip `hapusLatar` (#89; kondisi nyata, penyimpangan dari rancangan, uji dengan ORT palsu), inventaris model dan lisensi, uji CPU sintetis dan batas bukti, ORT opsional, EMA, keamanan sha256, data pribadi | `v1.2.0` |
| [props-skema.md](props-skema.md) | Skema props bertipe `props.skema.json`: jenis entri, bawaan, kunci wajib dan tak dikenal, validasi fail-closed di `render.mjs` sebelum Chromium, `--skema-props`, `bun run props periksa`, hubungan dengan kunci cache, skema contoh | `v1.0.0` |
| [render-massal.md](render-massal.md) | `bun run render-massal`: satu MP4 per butir daftar props, validasi semua butir sebelum render, manifest deterministik berkunci, `--lanjut`, `--serentak`, kode keluar, batasan | `v1.0.0` |
| [lembar-kontak.md](lembar-kontak.md) | `bun run lembar`: lembar kontak banyak frame dalam satu PNG dari satu sesi browser, pemilih frame, manifest, sel identik piksel dengan `--still`, kode keluar | `v1.0.0` |
| [riset-rujukan-eksternal.md](riset-rujukan-eksternal.md) | Riset lima repo rujukan (HyperFrames, OneTake, Collage B-roll, Claude Animation Base, Lemo-Opuscar): lisensi dan batas pemakaian, ide yang diadopsi sebagai F7 dan F8, yang sengaja tidak diambil | `v1.3.1` |
| [gaya-prosedural.md](gaya-prosedural.md) | Modul `scripts/gaya.js` (`window.Gaya`): halftone, tekstur kertas, tepi kertas sobek, pita, guratan mendidih, templat `kolase-kertas`, biaya render filter | `v1.1.0` |
| [gaya-visual.md](gaya-visual.md) | Gaya visual sebagai data tervalidasi (`scripts/gaya-visual.js`, `data/gaya-visual.json`): skema palet, tipografi, gerak, kamera, tekstur, suara; validasi kontras dan buta warna; CLI `bun run gaya-visual`; `Gaya.dariData` dan `Gaya.variabelCss`; templat `gaya-galeri` | `v1.0.0` |
| [lottie.md](lottie.md) | Adaptor opsional `scripts/lottie.js` (`window.Lottie`): animasi Lottie lokal digambar per nomor frame lewat lottie-web, pemetaan fps sumber ke komposisi, templat `lottie-contoh` | `v1.0.0` |
| [docker.md](docker.md) | Citra render referensi: `Dockerfile` terpin (basis berdigest, Bun, ffmpeg/libx264, Chromium headless shell, font OFL), pemakaian `docker build`/`docker run`, workflow pembuktian dua render md5, lisensi, batasan | `v1.0.0` |
| [ai-quality-adoption.md](ai-quality-adoption.md) | Usulan panduan kualitas keluaran AI berbasis bukti per jenis tugas dan adopsi konsep eksternal (hanya konsep, tanpa impor kode); melengkapi riset-rujukan-eksternal.md | `v1.0.0` |
| [standar-validasi-sanitasi-masukan.md](standar-validasi-sanitasi-masukan.md) | Standar validasi dan sanitasi masukan tidak tepercaya: validasi sisi server dengan daftar putih, normalisasi Unicode, penyandian per konteks keluaran, kueri berparameter, uji negatif, checklist review | `v1.0.0` |
| [README.md](README.md) | Indeks ini | `v1.66.1` |

## Peta dokumen

Panah menunjukkan arah rujukan utama: dokumen fitur merujuk ke dokumen dasar, dan pedoman serta log keputusan menjelaskan alasannya.

```mermaid
flowchart TD
    R[README akar<br/>ringkasan + indeks] --> I[docs/README.md<br/>indeks]
    I --> A[arsitektur]
    A --> API[api-runtime]
    API --> TRA[transisi-animasi]
    API --> KAM[kamera-kontinu]
    API --> TOK[tokoh]
    A --> CLI[cli]
    CLI --> QC[pemeriksaan-mutu]
    A --> LNT[lint-komposisi]
    CLI --> CEK[cek-komposisi]
    CEK --> AKS
    CLI --> KLP[video-tertanam-audio]
    KLP --> PLJ[pelajari-reaction]
    KLP --> OLH[olah-klip]
    KLP --> NAR[narasi-caption]
    NAR --> AKS
    KLP --> KET[ketukan]
    CLI --> SFX[sfx]
    SFX --> LIS
    KET --> AKS
    NAR --> LIS
    PLJ --> LIS
    CLI --> PSK[props-skema<br/>F8]
    PSK --> API
    PSK --> RMS[render-massal<br/>F9]
    CLI --> RMS
    CLI --> SOP[sop]
    CLI --> ASET[aset]
    ASET --> LIS
    CLI --> KON[konsep-jenis-alur]
    KON --> QC
    CLI --> TML[timeline]
    TML --> KLP
    TML --> ASET
    CLI --> LKT[lembar-kontak<br/>tinjau banyak frame F7]
    KLP --> SEG[segmentasi-latar<br/>modul dan efek klip F5]
    SEG --> LIS
    TML --> PNY[penyunting<br/>F6]
    PNY --> AKS
    KON --> VIS[visual-audiens]
    API --> VIS
    I --> PP[pedoman-produksi<br/>dasar riset]
    I --> RM[roadmap]
    RM --> RIS[riset-rujukan-eksternal<br/>asal F7 sampai F10]
    RIS --> LIS
    RIS --> AIQ[ai-quality-adoption<br/>usulan mutu keluaran AI]
    API --> GAY[gaya-prosedural<br/>F8]
    GAY --> GV[gaya-visual<br/>F10]
    API --> LOT[lottie<br/>F9]
    LOT --> LIS
    GAY --> VIS
    I --> LK[log-keputusan<br/>alasan]
    I --> AKS[aksesibilitas]
    TRA --> AKS
    KAM --> AKS
    I --> BAT[batasan]
    I --> LIS[lisensi-kepatuhan]
    KLP --> LIS
    PP -.->|dipetakan ke| API
    PP -.->|dipetakan ke| QC
    TRA -.->|kilatan diperiksa oleh| QC
    AG[AGENTS.md<br/>peta pemicu] -.->|menunjuk dokumen yang<br/>harus diperbarui| I
```

## Menambah atau mengubah dokumen

- Setiap dokumen Markdown di `docs/` wajib memiliki blok `## Metadata` tepat setelah judul (`Version` `vX.Y.Z`, `Last updated` `YYYY-MM-DD`, `Changeset` berisi ringkasan revisi terakhir saja) dan `## Changelog` di bagian bawah dengan entri `### YYYY-MM-DD - vX.Y.Z` terbaru di atas.
- Dokumen baru wajib didaftarkan di tabel Indeks dokumen di atas dan di indeks dokumentasi [README akar](../README.md#dokumentasi).
- Setiap perubahan dokumen menaikkan `Version` dokumen itu dan nilainya di kolom Versi di atas. Patch untuk koreksi, minor untuk bagian baru yang kompatibel, major untuk perubahan struktur atau kebijakan.
- Dokumen harus sama dengan kondisi nyata repo; jangan menulis rencana sebagai fitur. Rencana boleh ditulis di bagian tersendiri tanpa janji tanggal (contoh: [pedoman-produksi.md](pedoman-produksi.md#rencana)).
- Gunakan Mermaid hanya bila diagram menambah informasi (arsitektur, alur, atau keputusan), dengan label singkat.
- Document Changeset (blok Metadata dokumen) tidak sama dengan Release Changeset (tidak dipakai di repo ini) maupun `CHANGELOG.md` software. Aturan lengkap dan peta "perubahan apa memperbarui dokumen mana" ada di [AGENTS.md](../AGENTS.md) §Dokumentasi.
- Dokumen berbahasa Indonesia dan tidak menyebut nama, path, atau tautan repo internal AhliWeb yang privat.

## Changelog

### 2026-12-24 - v1.66.1

- Kolom Versi `narasi-caption.md` v1.5.1 (rujukan `bun run lip-sync` dan avatar Nusa, #215) dan baris `README.md` (indeks ini) v1.66.1.

### 2026-12-24 - v1.66.0

- Kolom Versi `tokoh.md` v1.2.0 (avatar bawaan Nusa dan sinkron bibir, #215), `roadmap.md` v1.33.0, `log-keputusan.md` v1.74.0 (KP-152), dan baris `README.md` (indeks ini) v1.66.0.

### 2026-12-18 - v1.65.0

- Kolom Versi `narasi-caption.md` menjadi v1.5.0 (karakter suara bawaan Nusa, #209).

### 2026-12-16 - v1.64.0

- Mendaftarkan dokumen baru `standar-validasi-sanitasi-masukan.md` v1.0.0 di tabel indeks.

### 2026-12-16 - v1.63.0

- Mendaftarkan dokumen baru `ai-quality-adoption.md` v1.0.0 (usulan panduan kualitas keluaran AI) di tabel indeks dan peta dokumen.

### 2026-12-07 - v1.62.0

- Kolom Versi `lint-komposisi.md` v1.1.0 (salinan modul awvd tervendor, #200), `log-keputusan.md` v1.72.0 (KP-150), dan baris `README.md` (indeks ini) v1.62.0.

### 2026-12-07 - v1.61.0

- Kolom Versi `cek-komposisi.md` v1.3.0 dan `transisi-animasi.md` v1.2.0 (penanda peralihan `cek --sapu`, #199), `log-keputusan.md` v1.71.0 (KP-149), dan baris `README.md` (indeks ini) v1.61.0.

### 2026-12-07 - v1.60.0

- Kolom Versi `pemeriksaan-mutu.md` v1.2.1 (toleransi pembulatan stempel subtitle, #198) dan `log-keputusan.md` v1.70.0 (KP-148), dan baris `README.md` (indeks ini) v1.60.0.

### 2026-12-07 - v1.59.0

- Kolom Versi `arsitektur.md` v1.10.0 (mengunci tag rilis `v0.1.0`), `log-keputusan.md` v1.69.0 (KP-147), dan baris `README.md` (indeks ini) v1.59.0.

### 2026-12-07 - v1.58.0

- Kolom Versi `arsitektur.md` v1.9.0, `cli.md` v1.20.0, `batasan.md` v1.16.0 (tunggu `<img>` baru sebelum tangkapan, #189), `log-keputusan.md` v1.68.0 (KP-145), dan baris `README.md` (indeks ini) v1.58.0.

### 2026-12-07 - v1.57.0

- Kolom Versi `narasi-caption.md` v1.4.0 (#190) dan `log-keputusan.md` v1.67.0 (KP-146); baris `README.md` (indeks ini) v1.57.0.

### 2026-12-07 - v1.56.0

- Kolom Versi `cek-komposisi.md` v1.2.1 (identitas blok mode sapuan, #185), `log-keputusan.md` v1.66.0 (KP-143), dan baris `README.md` (indeks ini) v1.56.0.

### 2026-12-07 - v1.55.0

- Kolom Versi `sfx.md` v1.1.0 (#186) dan `log-keputusan.md` v1.65.0 (KP-144); baris `README.md` (indeks ini) v1.55.0.

### 2026-12-07 - v1.54.0

- Kolom Versi `roadmap.md` v1.32.0 (F10 selesai), `cli.md` v1.19.0 (baris `potong-kata` dan `gaya-visual`), `timeline.md` v1.7.1, `riset-rujukan-eksternal.md` v1.3.1, dan baris `README.md` (indeks ini) v1.54.0.

### 2026-12-06 - v1.53.0

- Kolom Versi `tokoh.md` v1.1.0 (templat contoh `tokoh-contoh`, #171), `log-keputusan.md` v1.64.0 (KP-139), dan baris `README.md` (indeks ini) v1.53.0.

### 2026-12-06 - v1.52.0

- Dokumen baru `gaya-visual.md` v1.0.0 (F10/04, #172) di indeks dan peta dokumen; kolom Versi `gaya-prosedural.md` v1.1.0, `log-keputusan.md` v1.63.0 (KP-140), dan baris `README.md` (indeks ini) v1.52.0.

### 2026-12-06 - v1.51.0

- Kolom Versi `timeline.md` v1.7.0 (elemen terbawa per batas, #174), `log-keputusan.md` v1.62.0 (KP-142), dan baris `README.md` (indeks ini) v1.51.0.

### 2026-12-06 - v1.50.0

- Mendaftarkan `potong-kata.md` (v1.0.0, potong per kata, #169); kolom Versi `potong-senyap.md` v1.1.0, `log-keputusan.md` v1.61.0 (KP-137), dan baris `README.md` (indeks ini) v1.50.0.

### 2026-12-06 - v1.49.1

- Kolom Versi `cli.md` v1.18.1 (kunci berkas keluaran tercipta atomik beserta isinya, #181) dan baris `README.md` (indeks ini) v1.49.1.

### 2026-12-06 - v1.49.0

- Mendaftarkan `tokoh.md` (v1.0.0, F10/02, #170) di indeks dan peta dokumen; kolom Versi `aksesibilitas.md` v1.13.0, `log-keputusan.md` v1.60.0 (KP-138), dan baris `README.md` (indeks ini) v1.49.0.

### 2026-12-06 - v1.48.0

- Kolom Versi `konsep-jenis-alur.md` v1.4.0 (perlakuan dan lembar fakta, #173), `pedoman-produksi.md` v1.3.1, `log-keputusan.md` v1.59.0 (KP-141), dan baris `README.md` (indeks ini) v1.48.0.

### 2026-12-06 - v1.47.0

- Kolom Versi `roadmap.md` v1.31.0 (fase F10 Penyutradaraan terstruktur), `log-keputusan.md` v1.58.0 (KP-136), `riset-rujukan-eksternal.md` v1.3.0, dan baris `README.md` (indeks ini) v1.47.0; deskripsi roadmap dan peta dokumen menyebut F10.

### 2026-12-06 - v1.46.0

- Kolom Versi `roadmap.md` v1.30.0 (F9 selesai), `cli.md` v1.18.0 (baris `potong-senyap`), `riset-rujukan-eksternal.md` v1.2.1, `analisis-audio.md` v1.0.1, dan baris `README.md` (indeks ini) v1.46.0.

### 2026-12-06 - v1.45.0

- Kolom Versi `arsitektur.md` v1.8.0, `api-runtime.md` v1.9.0 (frame pecahan `subFrame`, #157), `cli.md` v1.17.0 (motion blur sub-frame), `batasan.md` v1.15.0, `log-keputusan.md` v1.57.0 (KP-135), dan baris `README.md` (indeks ini) v1.45.0.

### 2026-12-06 - v1.44.0

- Mendaftarkan `potong-senyap.md` (v1.0.0, potong jeda senyap, #152); kolom Versi `timeline.md` v1.6.0, `log-keputusan.md` v1.56.0 (KP-130), dan baris `README.md` (indeks ini) v1.44.0.

### 2026-12-06 - v1.43.0

- Kolom Versi `arsitektur.md` v1.7.0, `cli.md` v1.16.0 (format keluaran webm, png, gif, #156), `batasan.md` v1.14.0, `log-keputusan.md` v1.55.0 (KP-134), dan baris `README.md` (indeks ini) v1.43.0.

### 2026-12-06 - v1.42.0

- Mendaftarkan `lottie.md` (v1.0.0, adaptor Lottie opsional, #154) di indeks dan peta dokumen; kolom Versi `lisensi-kepatuhan.md` v1.10.0 (lottie-web dan penunjuk lisensi citra Docker), `log-keputusan.md` v1.54.0 (KP-132), dan baris `README.md` (indeks ini) v1.42.0.

### 2026-12-06 - v1.41.0

- Mendaftarkan `docker.md` v1.0.0 (citra render referensi, #155); kolom Versi `batasan.md` v1.13.0, `log-keputusan.md` v1.53.0 (KP-133), dan baris `README.md` (indeks ini) v1.41.0.

### 2026-12-06 - v1.40.0

- Mendaftarkan dokumen baru `render-massal.md` v1.0.0 (render massal dari daftar props, #151, KP-129) di indeks dan peta dokumen; kolom Versi `cli.md` v1.15.0, `log-keputusan.md` v1.52.0, dan baris `README.md` (indeks ini) v1.40.0.

### 2026-12-06 - v1.39.0

- Kolom Versi `arsitektur.md` v1.6.0, `cli.md` v1.14.0 (kunci berkas keluaran, kode keluar 4, #150), `log-keputusan.md` v1.51.0 (KP-128), dan baris `README.md` (indeks ini) v1.39.0.

### 2026-12-06 - v1.38.0

- Kolom Versi `konsep-jenis-alur.md` v1.3.0 (alur `broll-ringkas`, #153), `log-keputusan.md` v1.50.0 (KP-131), dan baris `README.md` (indeks ini) v1.38.0.

### 2026-12-06 - v1.37.0

- Kolom Versi `roadmap.md` v1.29.0 (fase F9), `riset-rujukan-eksternal.md` v1.2.0, `log-keputusan.md` v1.49.0 (KP-127), dan baris `README.md` (indeks ini) v1.37.0.

### 2026-12-06 - v1.36.0

- Kolom Versi `roadmap.md` v1.28.0 (F7 dan F8 selesai), `riset-rujukan-eksternal.md` v1.1.0 (bagian Tindak lanjut), `log-keputusan.md` v1.48.0 (KP-126), dan baris `README.md` (indeks ini) v1.36.0.

### 2026-12-06 - v1.35.0

- Kolom Versi `cek-komposisi.md` v1.2.0 (hook `sesi.evaluasi`, #142), `log-keputusan.md` v1.47.0 (KP-125), dan baris `README.md` (indeks ini) v1.35.0.

### 2026-12-06 - v1.34.0

- Kolom Versi `cek-komposisi.md` v1.1.0 (mode sapuan `--sapu`, #118), `aksesibilitas.md` v1.12.0, `log-keputusan.md` v1.46.0 (KP-115), dan baris `README.md` (indeks ini) v1.34.0.

### 2026-12-06 - v1.33.0

- Mendaftarkan dokumen baru `props-skema.md` v1.0.0 (skema props bertipe, #127, KP-124) di indeks dan peta dokumen; kolom Versi `arsitektur.md` v1.5.0, `api-runtime.md` v1.8.0, `cli.md` v1.13.0, `log-keputusan.md` v1.45.0, dan baris `README.md` (indeks ini) v1.33.0.

### 2026-12-06 - v1.32.0

- Mendaftarkan `analisis-audio.md` (v1.0.0, analisis audio per frame, #126); kolom Versi `cli.md` v1.12.0, `log-keputusan.md` v1.44.0 (KP-123), dan baris `README.md` (indeks ini) v1.32.0.

### 2026-12-06 - v1.31.0

- Kolom Versi `video-tertanam-audio.md` v1.12.0 dan `timeline.md` v1.5.0 (trek efek suara di rencana audio dan timeline, #124), `log-keputusan.md` v1.43.0 (KP-121), dan baris `README.md` (indeks ini) v1.31.0.

### 2026-12-06 - v1.30.0

- Mendaftarkan `gaya-prosedural.md` (v1.0.0, F8/02, #121) di indeks dan peta dokumen; kolom Versi `visual-audiens.md` v1.1.0, `batasan.md` v1.12.0, `log-keputusan.md` v1.42.0 (KP-118), dan baris `README.md` (indeks ini) v1.30.0.

### 2026-12-06 - v1.29.0

- Mendaftarkan `kamera-kontinu.md` (v1.0.0, #122) di indeks dan peta dokumen; kolom Versi `aksesibilitas.md` v1.11.0, `log-keputusan.md` v1.41.0 (KP-119), dan baris `README.md` (indeks ini) v1.29.0.

### 2026-12-06 - v1.28.0

- Kolom Versi `pemeriksaan-mutu.md` v1.2.0 (potongan dan kadens, #116), `log-keputusan.md` v1.40.0 (KP-113), dan baris `README.md` (indeks ini) v1.28.0.

### 2026-12-06 - v1.27.0

- Mendaftarkan `lembar-kontak.md` (v1.0.0, #114) di tabel indeks dan peta dokumen; kolom Versi `pedoman-produksi.md` v1.3.0, `log-keputusan.md` v1.39.0 (KP-111), dan baris `README.md` (indeks ini) v1.27.0.

### 2026-12-06 - v1.26.0

- Mendaftarkan `lint-komposisi.md` (v1.0.0, #113) di tabel indeks dan peta dokumen; kolom Versi `arsitektur.md` v1.4.0, `log-keputusan.md` v1.38.0 (KP-110), dan baris `README.md` (indeks ini) v1.26.0.

### 2026-12-06 - v1.25.0

- Mendaftarkan dokumen baru `cek-komposisi.md` v1.0.0 (#117) di indeks dan peta dokumen; kolom Versi `aksesibilitas.md` v1.10.0, `log-keputusan.md` v1.37.0 (KP-114), dan baris `README.md` (indeks ini) v1.25.0.

### 2026-12-06 - v1.24.0

- Kolom Versi `arsitektur.md` v1.3.1, `cli.md` v1.11.0, `batasan.md` v1.11.1 (uji independensi frame dan raster penuh, #119), `log-keputusan.md` v1.36.0 (KP-116), dan baris `README.md` (indeks ini) v1.24.0.

### 2026-12-06 - v1.23.0

- Kolom Versi `ketukan.md` v1.1.0 (audit potongan timeline terhadap ketukan, #125), `cli.md` v1.10.0, `log-keputusan.md` v1.35.0 (KP-122), dan baris `README.md` (indeks ini) v1.23.0.

### 2026-12-06 - v1.22.0

- Mendaftarkan `sfx.md` (v1.0.0, efek suara prosedural, #123); kolom Versi `lisensi-kepatuhan.md` v1.8.0, `log-keputusan.md` v1.34.0 (KP-120), dan baris `README.md` (indeks ini) v1.22.0.

### 2026-12-06 - v1.21.0

- Kolom Versi `api-runtime.md` v1.7.0 (helper `tahan`, `benihDidih`, `kurvaMonoton`, `sampul`), `log-keputusan.md` v1.33.0 (KP-117), dan baris `README.md` (indeks ini) v1.21.0.

### 2026-12-06 - v1.20.0

- Kolom Versi `pemeriksaan-mutu.md` v1.1.0 (hitam, beku, senyap, #115), `log-keputusan.md` v1.32.0, dan baris `README.md` (indeks ini) v1.20.0.

### 2026-12-06 - v1.19.0

- Mendaftarkan dokumen baru `riset-rujukan-eksternal.md` v1.0.0 dan menambahkannya ke peta dokumen; kolom Versi `roadmap.md` v1.27.0 dan `log-keputusan.md` v1.31.0; baris `README.md` (indeks ini) dikoreksi dari v1.17.13 menjadi versi terkini.

### 2026-12-06 - v1.18.0

- Kolom Versi `pedoman-produksi.md` menjadi v1.2.0 (bagian 8 Video panduan langkah demi langkah) dan `log-keputusan.md` menjadi v1.30.0 (KP-104 sampai KP-107).

### 2026-12-06 - v1.17.15

- Kolom Versi `sop.md` menjadi v1.1.0 (#106: status draf).

### 2026-12-06 - v1.17.14

- Kolom Versi `narasi-caption.md` menjadi v1.3.1 (#107: perpanjangan cue cps dibulatkan ke atas).

### 2026-11-08 - v1.17.13

- Kolom Versi `roadmap.md` menjadi v1.26.1 (status F1 dikoreksi menjadi selesai).

### 2026-11-08 - v1.17.12

- Kolom Versi `penyunting.md` v2.2.0 (#98), `aksesibilitas.md` v1.9.2, `roadmap.md` v1.26.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.11

- Kolom Versi `penyunting.md` v2.1.0 (#94), `aksesibilitas.md` v1.9.1, `roadmap.md` v1.25.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.10

- Kolom Versi dan deskripsi `olah-klip.md` v1.3.0 (efek `hapusLatar`, #89), `video-tertanam-audio.md` v1.11.0, `segmentasi-latar.md` v1.2.0, `batasan.md` v1.11.0, `lisensi-kepatuhan.md` v1.7.1, `roadmap.md` v1.24.0, `log-keputusan.md` v1.29.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.9

- Kolom Versi dan deskripsi `penyunting.md` v2.0.0 (#55: penyuntingan dan ekspor), `aksesibilitas.md` v1.9.0, `timeline.md` v1.4.0, `roadmap.md` v1.23.0, `log-keputusan.md` v1.28.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.8

- Kolom Versi dan deskripsi `segmentasi-latar.md` v1.1.0 (modul segmentasi diimplementasikan, #88), `lisensi-kepatuhan.md` v1.7.0, `batasan.md` v1.10.0, `roadmap.md` v1.22.0, `log-keputusan.md` v1.27.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.7

- Kolom Versi dan deskripsi `penyunting.md` v1.1.0 (#54 diimplementasikan), `aksesibilitas.md` v1.8.0, `roadmap.md` v1.21.0, `log-keputusan.md` v1.26.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.6

- Kolom Versi `cli.md` v1.9.0 dan `arsitektur.md` v1.3.0 (cache segmen, flag `--cache-segmen`), `batasan.md` v1.9.0, `roadmap.md` v1.20.0 (F4 selesai), `log-keputusan.md` v1.25.0 (KP-083 sampai KP-085), dan baris indeks ini diperbarui (#46).

### 2026-11-08 - v1.17.5

- Mendaftarkan `segmentasi-latar.md` (v1.0.0) di tabel indeks dan peta dokumen; kolom Versi `lisensi-kepatuhan.md` v1.6.0, `roadmap.md` v1.19.0, `log-keputusan.md` v1.24.0, dan baris indeks ini diperbarui.

### 2026-11-08 - v1.17.4

- Kolom Versi `video-tertanam-audio.md` v1.10.0, `olah-klip.md` v1.2.1, `roadmap.md` v1.18.1, dan `log-keputusan.md` v1.23.0 (cache klip, #46 sebagian).

### 2026-11-08 - v1.17.3

- Kolom Versi `timeline.md` v1.3.1 dan `video-tertanam-audio.md` v1.9.1 (R09 memeriksa jangkauan tempo audio, #84).

### 2026-11-08 - v1.17.2

- Kolom Versi `timeline.md` v1.3.0 (dokumen penutup F2) dan `roadmap.md` v1.18.0 (F2 selesai) diperbarui.

### 2026-11-08 - v1.17.1

- Kolom Versi `api-runtime.md` v1.6.1, `video-tertanam-audio.md` v1.9.0 (audio klip ber-speed), `timeline.md` v1.2.0, `roadmap.md` v1.17.0, dan `log-keputusan.md` v1.22.0 diperbarui.

### 2026-11-08 - v1.17.0

- Mendaftarkan `penyunting.md` (v1.0.0) di tabel indeks dan peta dokumen; kolom Versi `roadmap.md`, `log-keputusan.md`, dan baris indeks ini diperbarui (baris indeks ini sebelumnya basi di v1.15.2).

### 2026-11-08 - v1.16.4

- Kolom Versi `cli.md` dan `batasan.md` menjadi v1.8.1 (tahap akhir audio/subtitle memakai `-t`, subtitle pendek tidak memotong video; isu #79).

### 2026-11-08 - v1.16.3

- Kolom Versi dan deskripsi `timeline.md` v1.1.0 (templat render generik, rencana audio), `roadmap.md`, dan `log-keputusan.md` diperbarui.

### 2026-11-08 - v1.16.2

- Kolom Versi `cli.md` v1.8.0, `arsitektur.md` v1.2.0, `batasan.md` v1.8.0 (render paralel per segmen), `roadmap.md`, dan `log-keputusan.md` diperbarui.

### 2026-11-08 - v1.16.1

- Kolom Versi `video-tertanam-audio.md` v1.8.0 (rencana audio dari `timeline.json`), `roadmap.md`, dan `log-keputusan.md` diperbarui.

### 2026-11-08 - v1.16.0

- Mendaftarkan `reframe.md` (v1.0.0) di indeks; versi `cli.md`, `roadmap.md`, dan `log-keputusan.md` diperbarui.

### 2026-11-08 - v1.15.3

- Kolom Versi `api-runtime.md` v1.6.0 (helper `keyframe`) dan `roadmap.md` diperbarui.

### 2026-11-07 - v1.15.2

- Kolom Versi `log-keputusan.md` v1.16.1.

### 2026-11-07 - v1.15.1

- Versi `timeline.md` di indeks menjadi v1.0.1.

### 2026-11-07 - v1.15.0

- Mendaftarkan `timeline.md` (v1.0.0) di indeks dan peta dokumen; versi `cli.md` (v1.6.0), `batasan.md` (v1.7.0), `roadmap.md` (v1.10.0), dan `log-keputusan.md` (v1.16.0) diperbarui.

### 2026-11-07 - v1.14.0

- Versi dokumen yang berubah diperbarui (`narasi-caption.md` v1.3.0, `lisensi-kepatuhan.md` v1.5.0, `aksesibilitas.md` v1.7.0, `batasan.md` v1.6.1, `cli.md` v1.5.0, `roadmap.md` v1.9.0, `log-keputusan.md` v1.15.0); deskripsi `narasi-caption.md` memuat ASR lokal opsional.

### 2026-11-07 - v1.13.0

- Mendaftarkan `ketukan.md` (v1.0.0); indeks kini memuat 21 dokumen. Versi dokumen yang berubah: `cli.md` v1.4.0, `batasan.md` v1.6.0, `roadmap.md` v1.7.0, `log-keputusan.md` v1.13.0.

### 2026-11-07 - v1.12.0

- Kolom Versi `api-runtime.md` v1.5.0, `video-tertanam-audio.md` v1.7.0, `roadmap.md` v1.7.0, dan `log-keputusan.md` v1.13.0 diperbarui; deskripsi `api-runtime.md` memuat pemetaan waktu klip.

### 2026-11-07 - v1.11.0

- Versi dokumen yang berubah diperbarui (`narasi-caption.md` v1.1.0, `lisensi-kepatuhan.md` v1.4.0, `aksesibilitas.md` v1.5.0, `video-tertanam-audio.md` v1.4.0, `batasan.md` v1.5.1, `cli.md` v1.3.1, `roadmap.md` v1.3.0, `log-keputusan.md` v1.8.0); peta dokumen menambah rujukan narasi ke lisensi (model TTS).

### 2026-11-07 - v1.10.0

- Kolom Versi `api-runtime.md`, `aksesibilitas.md`, `roadmap.md`, `log-keputusan.md`, dan `narasi-caption.md` diperbarui; deskripsi `narasi-caption.md` memuat mode dan posisi caption.

### 2026-11-07 - v1.9.0

- `olah-klip.md` v1.2.0 (stabilisasi dan chroma key); versi dokumen yang berubah: `video-tertanam-audio.md` v1.4.0, `roadmap.md` v1.3.0, `log-keputusan.md` v1.8.0.

### 2026-11-07 - v1.8.1

- Versi `video-tertanam-audio.md` v1.4.0 (olah suara per trek), `roadmap.md` v1.3.0, dan `log-keputusan.md` v1.8.0 di tabel indeks.

### 2026-11-07 - v1.8.0

- Memperbarui kolom Versi: `konsep-jenis-alur.md` v1.2.0, `transisi-animasi.md` v1.1.0, `aksesibilitas.md` v1.4.1, `log-keputusan.md` v1.8.0.

### 2026-11-07 - v1.8.0

- Memperbarui kolom Versi: `konsep-jenis-alur.md` v1.2.0, `transisi-animasi.md` v1.1.0, `aksesibilitas.md` v1.4.1, `log-keputusan.md` v1.8.0.

### 2026-11-07 - v1.7.0

- Mendaftarkan `narasi-caption.md` (v1.0.0); indeks kini memuat 19 dokumen. Versi dokumen yang berubah: `video-tertanam-audio.md` v1.2.0, `cli.md` v1.3.0, `aksesibilitas.md` v1.4.0, `batasan.md` v1.5.0, `roadmap.md` v1.1.0, `log-keputusan.md` v1.5.0.

### 2026-11-07 - v1.6.0

- Mendaftarkan `olah-klip.md` (v1.0.0); indeks kini memuat 19 dokumen. Versi `video-tertanam-audio.md` v1.2.0, `log-keputusan.md` v1.5.0, `lisensi-kepatuhan.md` v1.3.1, dan `roadmap.md` v1.1.0 diperbarui.

### 2026-11-07 - v1.5.2

- Memperbarui versi dokumen yang berubah di tabel indeks (`arsitektur.md` v1.1.1, `cli.md` v1.2.1, `transisi-animasi.md` v1.0.1, `batasan.md` v1.4.1).

### 2026-11-07 - v1.5.1

- Kolom Versi dan deskripsi baris `aset.md` diperbarui untuk helper runtime aset (`api-runtime.md` v1.3.0, `aset.md` v1.1.0, `aksesibilitas.md` v1.3.1, `roadmap.md` v1.0.1, `log-keputusan.md` v1.5.0).

### 2026-11-07 - v1.5.0

- Mendaftarkan `roadmap.md` (v1.0.0); indeks kini memuat 18 dokumen.

### 2026-11-07 - v1.4.0

- Menambahkan [pelajari-reaction.md](pelajari-reaction.md) (v1.0.0) ke tabel indeks dan peta dokumen (17 dokumen) dan memperbarui versi dokumen yang berubah (`video-tertanam-audio.md` v1.1.0, `cli.md` v1.2.0, `lisensi-kepatuhan.md` v1.3.0, `batasan.md` v1.4.0, `log-keputusan.md` v1.4.0).

### 2026-11-07 - v1.3.0

- Mendaftarkan `aset.md` (v1.0.0) ke tabel indeks dan peta dokumen (16 dokumen) dan memperbarui versi dokumen yang berubah (`arsitektur.md` v1.1.0, `cli.md` v1.1.0, `lisensi-kepatuhan.md` v1.2.0, `batasan.md` v1.3.0, `aksesibilitas.md` v1.3.0, `log-keputusan.md` v1.3.0).

### 2026-11-07 - v1.2.0

- Menambahkan `transisi-animasi.md` (v1.0.0) ke tabel indeks, peta dokumen, dan memperbarui versi dokumen yang berubah (`lisensi-kepatuhan.md` v1.1.0, `api-runtime.md` v1.2.0, `batasan.md` v1.2.0, `aksesibilitas.md` v1.2.0, `log-keputusan.md` v1.2.0); indeks kini memuat 15 dokumen.

### 2026-11-07 - v1.1.0

- Mendaftarkan `visual-audiens.md` (14 dokumen) dan memperbarui kolom Versi dokumen yang berubah.

### 2026-11-07 - v1.0.0

- Indeks dokumentasi pertama: 13 dokumen docs/ beserta peta dokumen dan aturan menambah dokumen.
