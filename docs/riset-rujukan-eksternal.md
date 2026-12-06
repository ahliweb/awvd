# Riset rujukan eksternal

## Metadata

- Version: `v1.3.1`
- Last updated: `2026-12-07`
- Changeset: `Tindak lanjut: fase F10 selesai (PR #176 sampai #180 dan #183). Sebelumnya: Tindak lanjut: empat kandidat ditunda terakhir dipindah ke fase F10 (KP-136, #168).`

Dokumen ini mencatat riset lima repo publik yang dipakai sebagai rujukan untuk memperdalam awvd pada 2026-12-06: apa isinya, lisensinya, batas pemakaiannya di awvd, ide yang diadopsi, dan yang sengaja tidak diambil. Tujuannya dua: menjelaskan asal fase [F7 dan F8 di roadmap](roadmap.md#fase), dan menjadi bukti bahwa tidak ada kode atau teks berlisensi membatasi yang disalin. Keputusan terkait: [KP-108 dan KP-109](log-keputusan.md).

## Cara riset

- Repo di-clone dangkal ke folder sementara di luar repo awvd dan diperlakukan sebagai **data tak tepercaya**: tidak ada skrip, pemasangan paket, build, atau hook dari repo itu yang dijalankan, dan instruksi di dalamnya (mis. berkas skill dan petunjuk agent) tidak diikuti.
- Lisensi dibaca dari berkas `LICENSE` (dan `REUSE.toml` bila ada) sebelum isi lain dibaca. Lisensi menentukan cara riset: repo berlisensi membatasi hanya dibaca README-nya.
- Semua fitur yang diadopsi **ditulis ulang asli** di awvd: rancangan, nama, kode temuan, dan ambang adalah keputusan awvd sendiri. Tidak ada kode atau teks dari kelima repo yang disalin, sehingga tidak ada berkas NOTICE atau atribusi kode yang diperlukan. Bila kelak ada adaptasi kode dari repo berlisensi permisif, atribusinya wajib dicatat di [lisensi-kepatuhan.md](lisensi-kepatuhan.md).

## Repo dan batas lisensi

| Repo | Isi singkat | Lisensi | Batas pemakaian di awvd |
| --- | --- | --- | --- |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | Renderer HTML ke MP4 (TypeScript/Node, GSAP, Chrome headless), linter komposisi, audit DOM, lembar kontak, variabel bertipe, render massal, analisis audio | Apache-2.0 | Kode boleh dibaca. Yang diambil hanya konsep; kode tidak diadaptasi. GSAP tidak dipakai. |
| [OneTake](https://github.com/feitangyuan/onetake) | Skill film gerak "satu pengambilan": tiap ketukan tumbuh dari yang sebelumnya, satu kamera kontinu, kontinuitas diukur otomatis | PolyForm Noncommercial 1.0.0 | **Membatasi** (awvd dipakai komersial). Hanya README yang dibaca, pada tingkat ide umum. Kode, nama, dan ambang tidak dibaca maupun diambil. |
| [Collage B-roll](https://github.com/pyang5166/gbro-collage-broll) | Skill B-roll kolase kertas halftone dengan tiga gerbang persetujuan; gambar dan gerak dibuat model daring | MIT | Boleh dibaca dan diadaptasi. Repo tidak memuat kode render halftone; yang diambil hanya ide tampilan dan alur gerbang. Model video daring tidak dipakai. |
| [Claude Animation Base](https://github.com/JohnHeibel/ClaudeAnimationBase) | Starter kit animasi kartun gaya lukis: gerak "pada dua", guratan "mendidih" ber-seed, kamera, pustaka emosi tokoh | MIT | Boleh dibaca dan diadaptasi. **Karakter Clawd milik Anthropic** (desain dan nama) dikecualikan. Dependensinya p5.js berlisensi **LGPL-2.1** (copyleft), jadi tidak dipakai; p5.brush (MIT) bergantung p5, juga tidak dipakai. |
| [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) | Toolbox 99 gaya film dibuat dengan kode, pipa render, foley prosedural, pemeriksa waktu baca dan isyarat musik | Kode MIT; dokumen dan prompt gaya CC BY-NC 4.0; film dan still CC BY 4.0 dengan materi pihak ketiga | Kode boleh dibaca. Dokumen dan prompt gaya (`STYLE.md` dan sejenisnya) **tidak boleh disalin atau diadaptasi** ke repo publik ini karena NonCommercial; katalog gaya tidak diimpor. Clawd dan merek pihak ketiga dikecualikan. |

## Posisi awvd terhadap rujukan

awvd sudah lebih maju di beberapa hal yang tidak boleh hilang saat mengadopsi ide apa pun: render byte-identik untuk jumlah pekerja berapa pun dan cache segmen, validator `timeline.json` yang fail-closed, pemeriksa kilatan fotosensitif, profil audiens dan `kurangiGerak`, area aman 16:9 dan 9:16, serta proses lisensi aset. Kesenjangan utamanya ada di **alat tinjau dan pemeriksaan otomatis sebelum render penuh**, dan di **gaya, gerak, dan suara prosedural** yang deterministik.

## Ide yang diadopsi

Setiap ide menjadi satu issue di milestone F7 atau F8 ([roadmap](roadmap.md#fase)).

| Issue | Fitur awvd | Inspirasi | Catatan |
| --- | --- | --- | --- |
| F7/01 [#113](https://github.com/ahliweb/awvd/issues/113) | Lint statis komposisi `bun run lint-komposisi` | HyperFrames | Menegakkan aturan determinisme sebelum Chromium berjalan |
| F7/02 [#114](https://github.com/ahliweb/awvd/issues/114) | Lembar kontak `bun run lembar` | HyperFrames, Lemo-Opuscar, Claude Animation Base | Diusulkan terpisah oleh ketiga riset |
| F7/03 [#115](https://github.com/ahliweb/awvd/issues/115) | `periksa`: bingkai hitam, frame beku, senyap | Lemo-Opuscar, OneTake (ide) | Menangkap render yang gagal diam-diam |
| F7/04 [#116](https://github.com/ahliweb/awvd/issues/116) | `periksa`: potongan keras dan kadens seragam | OneTake (ide) | Rancangan dan ambang asli |
| F7/05 [#117](https://github.com/ahliweb/awvd/issues/117), F7/06 [#118](https://github.com/ahliweb/awvd/issues/118) | `bun run cek`: audit DOM per frame dan keterbacaan teks layar | HyperFrames, Lemo-Opuscar | Tanpa kontrak manual; ambang dari data audiens awvd |
| F7/07 [#119](https://github.com/ahliweb/awvd/issues/119) | Uji independensi frame dan eksperimen flag Chromium | HyperFrames | Hipotesis yang diukur dulu, bukan fakta |
| F8/01 [#120](https://github.com/ahliweb/awvd/issues/120) | Runtime `tahan`, `benihDidih`, `kurvaMonoton`, `sampul` | Claude Animation Base, Lemo-Opuscar | Helper murni |
| F8/02 [#121](https://github.com/ahliweb/awvd/issues/121) | Modul gaya prosedural (halftone, kertas, guratan) dan templat kolase kertas | Collage B-roll, Claude Animation Base | Tanpa p5 dan tanpa model daring |
| F8/03 [#122](https://github.com/ahliweb/awvd/issues/122) | Kamera kanvas kontinu dan templat | OneTake (ide), Claude Animation Base | Kamera dunia 2D murni dari frame |
| F8/04 [#123](https://github.com/ahliweb/awvd/issues/123), F8/05 [#124](https://github.com/ahliweb/awvd/issues/124) | Efek suara prosedural dan trek efek di rencana audio | Lemo-Opuscar | JS murni, tanpa sampel pihak ketiga |
| F8/06 [#125](https://github.com/ahliweb/awvd/issues/125) | Audit potongan timeline terhadap ketukan | Lemo-Opuscar | Memakai `ketukan.json` yang sudah ada |
| F8/07 [#126](https://github.com/ahliweb/awvd/issues/126) | Analisis audio per frame | HyperFrames | Nilai bilangan bulat agar stabil antar-mesin |
| F8/08 [#127](https://github.com/ahliweb/awvd/issues/127) | Skema props bertipe | HyperFrames | Divalidasi sebelum Chromium |

## Sengaja tidak diambil

| Hal | Asal | Alasan |
| --- | --- | --- |
| Generasi gambar dan video lewat model daring | Collage B-roll, Lemo-Opuscar | Tidak deterministik, butuh layanan dan kunci API; layanan daring hanya untuk konten publik (AGENTS.md aturan 5) |
| GSAP, three.js, shader WebGL, pasca-proses GPU | HyperFrames, Lemo-Opuscar | GSAP bukan lisensi permisif standar; WebGL bergantung GPU dan tidak deterministik lintas perangkat |
| p5.js dan p5.brush, cat air WebGL | Claude Animation Base | p5.js LGPL-2.1 butuh keputusan pemilik; gaya lukis dibuat lewat SVG ber-seed (F8/02) |
| Karakter Clawd, merek dan antarmuka pihak ketiga, katalog blok yang meniru merek | Claude Animation Base, Lemo-Opuscar, HyperFrames | Bukan karya awvd; AGENTS.md aturan 11 |
| Katalog dan prompt gaya | Lemo-Opuscar | CC BY-NC 4.0; awvd publik dan dipakai komersial |
| Kode, nama, dan ambang OneTake | OneTake | PolyForm Noncommercial; hanya ide umum yang dipakai |
| MCP hosted, aplikasi studio, render cloud, telemetri skill | HyperFrames | Layanan dan akun pihak ketiga; di luar visi roadmap |
| Skill meniru atau mengonversi video dan karya pihak lain | HyperFrames | AGENTS.md aturan 6 dan 11 |
| TTS daring, sampler instrumen dari pustaka unduhan | Lemo-Opuscar | TTS lokal sudah ada; unduhan dan matriks lisensi sampel di luar peran upstream |

Kandidat yang bernilai tetapi ditunda (motion blur sub-frame, adaptor Lottie, format keluaran tambahan, render massal, dan lain-lain) dicatat di [roadmap §Kandidat ditunda](roadmap.md#kandidat-ditunda).

## Tindak lanjut

Kelima belas issue F7/01 sampai F8/08 ter-merge pada 2026-12-06. Selama pengerjaan muncul dua tindak lanjut di luar scope issue asal (keduanya juga selesai hari itu), dan satu kandidat riset ternyata belum tercatat:

| Hal | Status |
| --- | --- |
| [#142](https://github.com/ahliweb/awvd/issues/142) F7/08: hook evaluasi halaman di sesi render, pengganti salinan sementara di `bun run cek` | Selesai (PR #147) |
| [#143](https://github.com/ahliweb/awvd/issues/143): uji timeline mencari track contoh menurut `id`, bukan indeks tetap | Selesai (PR #146); di luar roadmap, ditemukan saat F8/05 |
| Alur persetujuan bertahap untuk B-roll ringkas (usulan dari Collage B-roll) | Terlewat saat sintesis; dicatat di [roadmap §Kandidat ditunda](roadmap.md#kandidat-ditunda) atas keputusan pemilik (KP-126) |
| Delapan kandidat ditunda (termasuk alur B-roll di atas) | Dipindah ke fase F9 Keluaran dan produksi lanjutan atas keputusan pemilik 2026-12-06 (KP-127, epik [#149](https://github.com/ahliweb/awvd/issues/149)) dan selesai hari itu (#150 sampai #157); empat kandidat tetap ditunda di roadmap |
| Empat kandidat ditunda terakhir (pose dan emosi tokoh, gaya visual sebagai data beserta perlakuan dan lembar fakta, potong per kata, metadata elemen terbawa) | Dipindah ke fase F10 Penyutradaraan terstruktur atas keputusan cakupan pemilik 2026-12-06 (KP-136, epik [#168](https://github.com/ahliweb/awvd/issues/168), issue #169 sampai #174) dan selesai pada 2026-12-07 (PR #176 sampai #180 dan #183); bagian di luar cakupan tetap ditunda di [roadmap §Kandidat ditunda](roadmap.md#kandidat-ditunda) |

Pemeriksaan cakupan: 30 kandidat dari tiga laporan riset; 29 menjadi issue atau kandidat ditunda saat sintesis, dan satu sisanya (alur B-roll di atas) ditambahkan kemudian. Dua usulan hanya diambil sebagian: potong (crop) pada alat tinjau tidak ikut di `bun run lembar`, dan pemotongan jeda senyap digabung ke kandidat "potong berbasis transkrip".

## Changelog

### 2026-12-07 - v1.3.1

- Tindak lanjut: fase F10 selesai pada 2026-12-07 (PR #176 sampai #180 dan #183).

### 2026-12-06 - v1.3.0

- Tindak lanjut: empat kandidat ditunda terakhir dipindah ke fase F10 Penyutradaraan terstruktur (KP-136, epik #168, issue #169 sampai #174); bagian di luar cakupan tetap ditunda di roadmap.

### 2026-12-06 - v1.2.1

- Tindak lanjut: fase F9 selesai pada 2026-12-06 (#150 sampai #157).

### 2026-12-06 - v1.2.0

- Tindak lanjut: delapan kandidat ditunda dipindah ke fase F9 Keluaran dan produksi lanjutan atas keputusan pemilik (KP-127, #149).

### 2026-12-06 - v1.1.0

- Bagian baru Tindak lanjut: status kelima belas issue, #142, #143, dan kandidat alur persetujuan bertahap B-roll ringkas yang terlewat saat sintesis (ditunda atas keputusan pemilik, KP-126).

### 2026-12-06 - v1.0.0

- Baseline: lima repo rujukan, batas lisensi, ide yang diadopsi (F7/01 sampai F8/08), dan yang sengaja tidak diambil.
