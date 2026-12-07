# Pemeriksaan mutu (bun run periksa)

## Metadata

- Version: `v1.2.1`
- Last updated: `2026-12-06`
- Changeset: `Toleransi pembulatan stempel 1 ms pada durasi minimum dan maksimum cue subtitle (#198, KP-148). Sebelumnya: Pemeriksaan baru potongan keras dan kadens shot serta flag --timeline (F7/04, #116, KP-113): rumus deteksi, ambang, pencocokan batas timeline. Sebelumnya: pemeriksaan bingkai hitam, frame beku, dan senyap (KP-112).`

Alat QC pasca-render `scripts/periksa.mjs`. Dasar riset ambang ada di [pedoman-produksi.md](pedoman-produksi.md); flag `--konsep` memakai `konsep.json` dari [konsep-jenis-alur.md](konsep-jenis-alur.md).

## Pemakaian

```text
bun run periksa <video.mp4> [--subtitle F.vtt|.srt] [--kenyaringan web|siaran]
                [--jenis penjelasan|promo] [--cps 17] [--konsep konsep.json]
                [--timeline timeline.json] [--json]
```

Alat QC pasca-render: memeriksa berkas MP4 hasil render dengan `ffprobe`/`ffmpeg` sistem (tanpa dependensi baru) dan mencetak tabel `LOLOS`/`GAGAL`/`PERINGATAN` per pemeriksaan (`INFO` dan `LEWATI` untuk yang tidak dinilai). `--json` mencetak satu objek JSON (`lolos`, `ringkasan`, `pemeriksaan[]` dengan `id`, `status`, `wajib`, `ringkas`, `rincian`, `data`) untuk CI. Kode keluar `0` bila semua pemeriksaan **wajib** lolos, `1` bila ada yang gagal, `2` untuk argumen salah (flag tidak valid, berkas tidak ada, berkas tanpa trek video atau tidak terbaca ffprobe).

## Flag

| Flag | Bawaan | Keterangan |
| --- | --- | --- |
| `--subtitle F` | - | `.vtt` atau `.srt`; mengaktifkan pemeriksaan subtitle. |
| `--kenyaringan M` | `web` | Target kenyaringan: `web` atau `siaran`. |
| `--jenis J` | - | `penjelasan` atau `promo`; menentukan penilaian durasi. |
| `--cps N` | `17` | Batas karakter per detik subtitle. Netflix Indonesia: subtitle dewasa 17 (bawaan) dan anak 13; SDH dewasa 20 dan anak 17. Dengan `--konsep`, nilai dari `caption.cps` konsep (profil audiens `anak` memberi 13, lihat [visual-audiens.md](visual-audiens.md)). |
| `--konsep F` | - | `konsep.json` (lihat [konsep-jenis-alur.md](konsep-jenis-alur.md)): kenyaringan dan cps diambil dari konsep (flag eksplisit `--kenyaringan`/`--cps` menang), durasi dinilai terhadap durasi maks preset jenis (dengan `override`), rasio video dibandingkan dengan rasio konsep (`GAGAL` bila beda, wajib), dan harapan burn-in dicatat sebagai `INFO` (tidak bisa dideteksi otomatis). `--jenis` diabaikan bila `--konsep` dipakai. Konsep tidak valid: exit `2`. Tanpa flag ini perilaku tidak berubah. |
| `--timeline F` | - | `timeline.json` (skema 1, divalidasi sebagai bentuk; tidak dijalankan penuh, periksa dengan `bun run timeline periksa`): batas butir dan transisi yang dideklarasikan dipakai untuk menilai potongan yang terdeteksi (lihat [Potongan keras dan kadens](#potongan-keras-dan-kadens)). Berkas tidak ada atau skema tidak valid: exit `2`. Tanpa flag ini potongan hanya dicatat sebagai `INFO`. |
| `--json` | mati | Cetak hasil sebagai JSON, bukan tabel. |

## Pemeriksaan

| Pemeriksaan | Wajib | Ambang | Sumber |
| --- | --- | --- | --- |
| Encoding | ya | Video: H.264 profil High, `yuv420p`, `color_primaries`/`color_transfer`/`color_space` = `bt709`, `color_range` = `tv`. Kontainer: `moov` sebelum `mdat` (faststart; dibaca dari urutan kotak tingkat atas MP4). Audio (bila ada): AAC, 48000 Hz. | YouTube Help "Recommended upload encoding settings" |
| Kenyaringan | ya bila ada audio (tanpa audio: `LEWATI`) | `web`: I = -16 LUFS +-1 LU, true peak <= -1,0 dBTP. `siaran`: I = -23 LUFS +-1 LU, true peak <= -1,0 dBTP. Diukur dengan `ebur128=peak=true`. | EBU R 128; AES TD1004/TD1008 |
| Kilatan umum dan kilatan merah | ya | Gagal bila ada lebih dari 3 flash (lebih dari 6 transisi berlawanan) dalam jendela geser 1 detik pada area uji (lihat di bawah). | WCAG 2.2 SC 2.3.1 Three Flashes or Below Threshold |
| Bingkai hitam (`hitam`) | ya | `GAGAL` bila total bagian hitam >= 90% durasi video (render kosong). `PERINGATAN` bila ada rentang hitam >= 2 detik yang tidak menyentuh awal atau akhir. Rentang hitam lain (mis. fade hitam di tepi) hanya dicatat. Diukur dengan `blackdetect` (`pic_th` 0,98, `pix_th` 0,10). | Keputusan desain awvd (KP-112) |
| Frame beku (`beku`) | tidak (hanya peringatan) | `PERINGATAN` bila ada rentang beku >= 5 detik (`freezedetect`, selisih antarframe <= -60 dB); rincian memuat rentangnya. Rentang beku di tepi juga ditandai (tidak ada aturan tepi). | Keputusan desain awvd (KP-112) |
| Senyap (`senyap`) | tidak (hanya peringatan) | `PERINGATAN` bila ada rentang senyap >= 3 detik (`silencedetect`, ambang -50 dB) yang tidak menyentuh awal atau akhir; `LEWATI` bila video tanpa audio. | Keputusan desain awvd (KP-112) |
| Potongan keras (`potongan`) | tidak | `INFO`: daftar potongan (frame, detik, skor). Dengan `--timeline`: `PERINGATAN` "potongan tak terduga" bila ada potongan yang tidak jatuh dalam 1 frame dari batas butir atau dalam rentang transisi yang dideklarasikan. Crossfade tidak dihitung. | Keputusan desain awvd (KP-113) |
| Kadens shot (`kadens`) | tidak | `PERINGATAN` bila paling sedikit 4 shot dan koefisien variasi panjang shot < 0,15 (ritme seragam); `LEWATI` bila kurang dari 4 shot; selain itu `LOLOS`. | Keputusan desain awvd (KP-113) |
| Subtitle | ya bila `--subtitle` | Gagal bila baris > 42 karakter, > 2 baris per cue, cps > `--cps`, durasi cue < 5/6 detik atau > 7 detik (dengan toleransi pembulatan stempel 1 ms, lihat §Toleransi pembulatan stempel subtitle), atau cue tumpang tindih. `PERINGATAN` bila `pecahBaris` menghasilkan pemecahan baris yang berbeda dari yang ada. Nomor cue = urutan cue yang terurai (mulai 1; cue yang tidak sah dibuang parser). | Netflix Timed Text Style Guide |
| Durasi | tidak (hanya peringatan) | `--jenis penjelasan`: `PERINGATAN` bila > 6 menit. `promo`: hanya `INFO` (tidak ada ambang berbasis bukti). Tanpa `--jenis`: `INFO`. Dengan `--konsep`: `PERINGATAN` bila melebihi durasi maks preset jenis (mis. 360 s untuk `edukasi`, 60 s untuk `promo`); target konsep dicantumkan. | Guo, Kim & Rubin (2014), keterlibatan penonton video pembelajaran; tingkat bukti ambang preset lain tertera di `data/jenis-video.json` |
| Rasio (hanya `--konsep`) | ya | Lebar:tinggi video sama dengan `rasio` konsep (toleransi 1%). | konsep.json |
| Burn-in (hanya `--konsep`) | tidak (`INFO`) | Mencatat apakah konsep mengharapkan caption burn-in atau sidecar. | konsep.json |

## Kilatan fotosensitif

Video didekode `ffmpeg` pada fps aslinya, diskalakan (`scale=48:48:flags=area`, rata-rata area) ke kisi sampel 48x48, dialirkan sebagai `rgb24` mentah (tidak ada frame yang disimpan; memori konstan). Tiap sampel dilinearisasi sRGB dan dirata-ratakan per blok, lalu luminans relatif WCAG dihitung dari rata-rata RGB linear blok. Satu **flash** adalah pasangan transisi berlawanan (naik lalu turun, atau sebaliknya) dengan selisih luminans relatif >= 0,10 dan sisi lebih gelap < 0,80. Transisi dihitung per blok dengan penyaring zig-zag per frame dan jendela geser 1 detik (jumlah frame = fps); gagal bila ada blok dengan lebih dari 6 transisi dalam jendela mana pun. **Flash merah** dihitung terpisah: transisi dengan selisih `(R-G-B)*320` >= 20 yang salah satu sisinya merah jenuh (`R/(R+G+B)` >= 0,8, nilai RGB linear).

Aproksimasi area uji: WCAG menguji flash yang luasnya lebih dari sekitar 0,006 steradian (persegi 341x256 piksel pada layar 1024x768, sekitar 11% luas layar). Alat ini memakai blok seluas 1/9 layar (sekitar 11%) dan menggesernya per setengah blok (jendela 5x5 yang tumpang tindih; kisi 3x3 sejajar adalah himpunan bagiannya) agar hasil tidak bergantung pada posisi flash terhadap kisi.

> **Penting.** Ini penyaringan konservatif untuk menangkap kilatan yang jelas, **bukan sertifikasi** PEAT/Harding atau bukti kepatuhan WCAG. Batasannya: (1) blok dirata-ratakan, sehingga elemen kecil berkontras penuh yang berkedip (sekitar 1% layar atau lebih) sudah bisa memicu `GAGAL` meski WCAG tidak menganggapnya pelanggaran (positif palsu); (2) rata-rata area dilakukan pada nilai sRGB sebelum linearisasi, jadi luminans campuran sedikit meleset; (3) tidak memodelkan sudut pandang 10 derajat atau ukuran layar nyata; (4) dihitung dari video yang sudah dikompresi, bukan master. Untuk siaran atau kebutuhan regulasi, pakai alat uji tersertifikasi.

## Hitam, beku, dan senyap

Satu proses `ffmpeg` menjalankan `blackdetect` dan `freezedetect` pada trek video pertama dan `silencedetect` pada trek audio pertama sekaligus (tanpa menulis berkas; hanya satu dekode tambahan, berjalan paralel dengan pemeriksaan lain). Hasil mentahnya adalah daftar rentang `{ mulai, akhir, durasi, awal, ujung }` (detik, tiga desimal) yang dinilai oleh tiga pemeriksaan di atas. Rentang muncul di baris rincian tabel (`4.00-7.00 s (3.00 s)`) dan di `data.rentang` pada `--json` (semua rentang terdeteksi), dengan `data.tengah` untuk yang memicu `PERINGATAN`.

**Aturan tepi.** Sebuah rentang dianggap menyentuh awal bila `mulai` <= 0,1 detik, dan menyentuh akhir bila `akhir` >= durasi trek - 0,1 detik (durasi trek video untuk hitam, trek audio untuk senyap; toleransi 0,1 detik menutup pembulatan frame dan padding AAC). Rentang yang menyentuh awal atau akhir **tidak** memicu `PERINGATAN` hitam atau senyap berapa pun panjangnya (fade hitam, pembuka, dan penutup lazim), tetapi tetap tercatat di `data.rentang` dengan `awal` atau `ujung` bernilai `true` dan ditandai di rincian. Rentang yang menyentuh kedua ujung sekaligus (seluruh video) ditangani aturan `GAGAL` 90%, bukan aturan tepi. Aturan tepi tidak berlaku untuk `GAGAL` hitam: total hitam dihitung dari semua rentang, termasuk yang di tepi. Beku tidak mengenal aturan tepi.

**Ambang** adalah keputusan desain awvd, bukan klaim bukti ilmiah, dan tidak bergantung pada jenis video (KP-112). Sistem tidak membedakan hitam disengaja (mis. transisi gelap panjang) dari render kosong kecuali lewat aturan di atas. Video yang memang berisi gambar diam panjang (slide) dapat memicu `PERINGATAN` beku; itu peringatan, tidak menggagalkan. Keterbatasan: `blackdetect` menilai frame, jadi video gelap tetapi tidak hitam murni tidak ditandai; frame tanpa perubahan dalam batas -60 dB dianggap beku termasuk kompresi yang meredam gerak sangat halus; audio yang bukan nol tetapi di bawah -50 dB dianggap senyap.

## Potongan keras dan kadens

Tidak ada dekode tambahan: dekode kisi 48x48 `rgb24` milik pemeriksaan kilatan juga menghitung **selisih per frame**, yaitu rata-rata `|RGB frame i - RGB frame i-1|` pada seluruh sampel dan kanal dibagi 255 (0 sama persis, 1 hitam ke putih). Deret selisih itu dinilai oleh dua pemeriksaan (KP-113).

**Rumus potongan.** Frame `i` adalah potongan keras bila ketiganya terpenuhi:

1. selisih >= 0,10 (ambang mutlak);
2. selisih >= 5 kali median selisih lokal (12 frame di tiap sisi tanpa frame `i`; median dibatasi dari bawah 0,005 agar adegan statis tidak membagi nol);
3. selisih >= 3 kali selisih kedua frame tetangganya (puncak tunggal).

Syarat 3 membedakan potongan dari transisi bertahap: crossfade 15 frame antara dua sumber yang sangat berbeda hanya menghasilkan selisih sekitar 0,03 per frame (di bawah syarat 1), dan transisi pendek yang lebih keras (mis. 5 frame) menghasilkan selisih yang merata sehingga gagal syarat 3. Gerak hebat yang konstan (kilatan cepat) gagal syarat 2 karena median lokalnya sama tinggi. Skor adalah nilai selisih; frame adalah indeks frame pertama shot baru (frame 0 tidak pernah potongan).

**Kadens.** Batas shot = awal, potongan, dan akhir video. `PERINGATAN` bila ada paling sedikit 4 shot dan koefisien variasi panjang shot (simpangan baku populasi dibagi rata-rata, dalam frame) < 0,15; `data.panjangFrame` dan `data.cv` memuat angkanya. Shot pertama dan terakhir ikut dihitung apa adanya (video yang dipotong dari tengah shot bisa meleset).

**Pencocokan timeline (`--timeline`).** Batas yang dideklarasikan adalah awal dan akhir (`mulai`, `mulai + durasi`) tiap butir pada track non-audio yang aktif, ditambah rentang transisi masuk `[mulai, mulai + transisi.durasi]` (potongan di dalam rentang itu sah, mis. transisi bergaya sapu). Satuan timeline adalah frame pada `proyek.fps`; bila fps video berbeda, batas dikonversi lewat detik. Potongan sah bila dalam 1 frame dari satu batas atau rentang. Potongan lain memberi `PERINGATAN` "potongan tak terduga" (kesalahan komposit atau urutan adegan); `data.timeline.takTerduga` memuat daftarnya. Batas yang dideklarasikan tetapi tidak menghasilkan potongan terdeteksi tidak diperingatkan (crossfade dan butir yang mirip secara visual lazim).

Angka di atas adalah keputusan desain awvd, bukan klaim bukti, dan ditulis sendiri. Ide "kontinuitas diukur, bukan diharapkan" berasal dari satu proyek rujukan (hanya gagasan umum, tanpa kode atau ambang; lihat [riset-rujukan-eksternal.md](riset-rujukan-eksternal.md)). Keterbatasan: potongan antar-shot yang berwarna dan berpola mirip (selisih < 0,10) tidak terdeteksi; kisi 48x48 meratakan detail halus; tidak menilai isi shot, motion blur, atau lompatan posisi objek.

## Toleransi pembulatan stempel subtitle

Stempel `.vtt` dan `.srt` berpresisi milidetik, sehingga durasi cue (`akhir - mulai`) yang secara tepat berada di batas bisa terbaca meleset sampai 1 ms: dua stempel masing-masing dibulatkan paling jauh setengah milidetik. Contoh nyata: cue 25 frame pada 30 fps adalah 5/6 s (0,8333 s) dan tertulis `0,833 s`, yang sebelumnya ditolak sebagai `durasi-terlalu-pendek` padahal penyusun cue `narasi` justru menyusunnya tepat di batas minimum.

`periksa` kini membandingkan durasi dalam milidetik bulat dengan toleransi **1 ms** pada kedua batas: cue lolos bila durasinya >= 832,33 ms (jadi 833 ms lolos, 832 ms gagal) dan <= 7001 ms. Toleransi sengaja **bukan satu frame** walau `periksa` tahu fps videonya: satu frame pada 30 fps (33 ms) akan meloloskan cue 24 frame (0,800 s), yang memang di bawah batas dan tetap harus gagal. Penyusun cue `narasi` tidak berubah: ia bekerja dalam detik pecahan tanpa pembulatan stempel, jadi cue yang ia susun tepat 25 frame kini lolos di `periksa` setelah ditulis ke VTT. Batas cps tidak diberi toleransi.

## Batasan

Batasan lain: `periksa` belum memeriksa palet buta warna, ukuran teks, kepadatan elemen, atau efek dekoratif (helper `periksaPalet` dan `ukuranTeks` ada di runtime, lihat [visual-audiens.md](visual-audiens.md#pemeriksaan-yang-ada-dan-yang-belum)); encoding hanya memeriksa trek video pertama; subtitle dinilai dari berkas `.vtt`/`.srt`, bukan trek `mov_text` di dalam MP4; waktu kilatan mengasumsikan fps konstan. Contoh waktu: video 6 detik 1280x720 selesai dalam sekitar 0,3 detik sebelum pemeriksaan hitam, beku, dan senyap; pass filter tambahan itu menambah satu dekode video penuh (tanpa penulisan berkas) yang berjalan paralel dengan pemeriksaan lain.

## Changelog

### 2026-12-07 - v1.2.1

- Koreksi (#198, KP-148): durasi minimum (5/6 detik) dan maksimum (7 detik) cue subtitle dinilai dengan toleransi pembulatan stempel 1 ms; cue 25 frame pada 30 fps yang ditulis ke VTT (0,833 s) tidak lagi ditolak.

### 2026-12-06 - v1.2.0

- Pemeriksaan baru `potongan` dan `kadens` serta flag `--timeline` (F7/04, #116): rumus deteksi, ambang, kadens seragam, pencocokan batas timeline; keputusan KP-113.

### 2026-12-06 - v1.1.0

- Pemeriksaan baru `hitam` (wajib), `beku`, dan `senyap` (F7/03, #115): ambang, aturan menyentuh awal atau akhir, rentang waktu di tabel dan `--json`, serta batasannya; keputusan KP-112.

### 2026-11-07 - v1.0.1

- Koreksi batas cps: subtitle dewasa 17 dan anak 13, SDH dewasa 20 dan anak 17 (Netflix Indonesia), menggantikan rumusan "dewasa 20"; penjelasan `--cps` dengan `--konsep` dan profil audiens.
- Batasan: pemeriksaan palet dan ukuran teks belum ada di `periksa`.

### 2026-11-07 - v1.0.0

- Dokumen baru, dipindah dari README v1.10.0 (§Pemeriksaan mutu); isi dipertahankan, rujukan silang diperbarui.
