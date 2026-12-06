# Pedoman produksi video berbasis riset

## Metadata

- Version: `v1.3.1`
- Last updated: `2026-12-06`
- Changeset: `Penunjuk di bagian 7 ke artefak opsional perlakuan dan lembar fakta (#173). Sebelumnya: Menambahkan subbagian Tinjau gerak dengan lembar kontak di bagian 4 (alur tinjau memakai bun run lembar: 8 frame merata untuk gambaran, sekitar transisi untuk detail).`

Pedoman ini merangkum literatur ilmiah dan standar industri untuk video penjelasan, panduan, dan promo pendek berbasis motion graphics. Setiap butir diberi tingkat bukti dan dipetakan ke fitur awvd yang **sudah ada** (helper runtime, flag renderer, `bun run periksa`, SOP, klip dan audio, konsep), sehingga bisa diterapkan langsung di komposisi. Fitur yang belum ada hanya disebut di bagian [Rencana](#rencana), tanpa janji tanggal.

Tingkat bukti: **[meta-analisis]**, **[riset empiris]**, **[standar]**, **[pedoman industri]**, **[praktik]** (tanpa bukti ilmiah kuat). Angka yang belum diverifikasi dari sumber primer ditandai *belum terverifikasi*. Riset dikumpulkan 2026-11-07. Skema tingkat bukti pada preset jenis video (`bukti`, `standar`, `pedoman-industri`, `keputusan-desain`) dijelaskan di [konsep-jenis-alur.md](konsep-jenis-alur.md#tingkat-bukti).

```mermaid
flowchart LR
    KS[konsep.json\njenis + alur + preset] --> R[Naskah\n1 pesan per segmen]
    R --> K[Komposisi\nareaAman, kontras,\neasing, durasi]
    K --> C[Caption\npecahBaris, durasiBaca,\ncaptionAktif]
    C --> RN[Render\nBT.709, kenyaringan]
    RN --> Q{bun run periksa\nkenyaringan, kilatan,\nsubtitle, encoding}
    Q -->|lolos| T[Tonton utuh\nlalu terbitkan]
    Q -->|gagal| K
```

## 1. Isi dan struktur

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| Video penjelasan: median keterlibatan paling banyak sekitar 6 menit, berapa pun panjang videonya. Pecah materi panjang menjadi seri. | [riset empiris] Guo, Kim & Rubin 2014; Brame 2016 | Rencanakan `durationInFrames` per video <= 6 menit (10.800 frame pada 30 fps). `bun run periksa --jenis penjelasan` memberi `PERINGATAN` bila lebih dari 6 menit; dengan `--konsep`, ambangnya durasi maks preset jenis (mis. 360 s untuk `edukasi`) |
| Segmenting: satu ide per segmen. Signaling: sorot elemen yang dibicarakan. Coherence: buang dekorasi dan suara tanpa makna. Spatial dan temporal contiguity: teks dekat objeknya dan muncul bersamaan dengan narasinya. | [meta-analisis] Noetel dkk. 2022; Mayer 2021; Moreno & Mayer 2000 | `urutan()` per segmen, `berjenjang()` untuk stagger satu ide per ketukan; template SOP menyorot langkah aktif dan meredupkan yang lain |
| Pre-training (kenalkan istilah sebelum dipakai) dan gaya bahasa percakapan ("kamu/kita"). | [meta-analisis] Mayer 2021 | Naskah di `props`; template SOP memuat adegan dasar hukum dan daftar pelaksana sebagai pra-latihan istilah. Efek gaya percakapan belum diuji untuk bahasa Indonesia |
| Redundancy dan modality tidak terdukung khusus untuk video. Jangan dijadikan aturan keras. | [tinjauan sistematis] Fyfield dkk. 2022 | - |
| Hook di awal, satu CTA di akhir. | [pedoman industri] Google ABCD; tidak ada bukti ilmiah untuk "3 detik pertama" | Buka dengan masalah atau hasil, bukan logo panjang; `konsep.json` memuat field `cta` dan brief menandai kolom yang belum diisi |
| Rule of thirds: bukti lemah dan bertentangan. | [praktik] | Opsional; konsistensi tata letak lebih penting |

## 2. Caption dan subtitle

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| Caption wajib untuk audio prarekam: ucapan, pembicara, dan bunyi bermakna. | [standar] WCAG 2.2 SC 1.2.2 (A) | `--subtitle` (trek lunak) dan burn-in lewat `captionAktif()` |
| Caption memperbaiki pemahaman, atensi, dan memori. | [tinjauan, meta-analisis] Gernsbacher 2015; Montero Perez dkk. 2013 | Sediakan sidecar `.vtt` dan versi burn-in untuk media sosial (`caption.burnIn` di `konsep.json`) |
| Maksimal 42 karakter per baris dan 2 baris. Untuk bahasa Indonesia: subtitle 17 cps (dewasa) dan 13 cps (anak); SDH (caption untuk tuli dan sulit dengar) 20 cps (dewasa) dan 17 cps (anak). Durasi cue 5/6 s sampai 7 s. | [pedoman industri] Netflix Indonesian Timed Text Style Guide; [riset empiris] Szarkowska & Gerber-Moron 2018, Kruger dkk. 2022 | `pecahBaris()`, `durasiBaca()` (bawaan 17 cps, subtitle dewasa); `bun run periksa --subtitle` dengan `--cps 13` untuk anak atau `--cps 20` untuk SDH dewasa; profil audiens `anak` menurunkan `caption.cps` konsep ke 13 ([visual-audiens.md](visual-audiens.md)) |
| Anjuran TikTok "5-10 kata per detik" untuk teks layar bertabrakan dengan batas cps caption. | [pedoman industri] TikTok for Business | Perlakukan teks hook sebagai judul pendek, bukan caption ucapan; preset `sosial` memakai 20 cps, batas SDH dewasa (keputusan menunggu konfirmasi pemilik, [log-keputusan.md](log-keputusan.md)) |

## 3. Visual

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| Graphics safe 90% (margin 5% per sisi), action safe 93% (margin 3,5%). | [standar] EBU R 95 v1.1 (2017) | `areaAman(width, height)` |
| Kontras teks >= 4,5:1, atau >= 3:1 untuk teks besar (>= 24 px, atau >= 18,5 px tebal), termasuk teks di atas gambar. | [standar] WCAG 2.2 SC 1.4.3 (AA) | `kontras()`, `pilihTeksKontras()`; preset jenis tidak boleh menurunkan kontras minimum di bawah 4,5:1; template SOP memeriksa semua pasangan warna saat dimuat |
| Maksimal 3 kilatan per detik (perubahan luminans >= 10% dengan sisi gelap < 0,80); kilatan merah jenuh dihitung terpisah. | [standar] WCAG 2.2 SC 2.3.1 (A) | Pemeriksa kilatan di `bun run periksa` (penyaringan konservatif, bukan sertifikasi PEAT atau Harding) |
| Ukuran teks minimum menurut sudut pandang: tinggi-x sekitar 0,2 derajat untuk pembaca normal, dikali pengali peran dan audiens; video 16:9 tersemat pada ponsel potret butuh teks sekitar 60% lebih besar. | [riset empiris] Legge & Bigelow 2011 (ukuran cetak kritis); [keputusan desain] geometri perangkat dan pengali audiens | `ukuranTeks()`; uji tetap di layar ponsel ([visual-audiens.md](visual-audiens.md#ukuran-teks)) |
| Warna tidak boleh menjadi satu-satunya pembeda; palet harus terbedakan di bawah protanopia, deuteranopia, dan tritanopia; objek grafis berkontras >= 3:1. | [standar] WCAG 2.2 SC 1.4.1 dan 1.4.11; [riset empiris] Machado dkk. 2009; [keputusan desain] ambang delta E00 10 | `periksaPalet()`, `simulasiButaWarna()`, `bedaWarna()`, `paletOkabeIto` ([visual-audiens.md](visual-audiens.md#warna-dan-buta-warna)) |
| Encode 4:2:0 melemahkan garis dan teks kecil berwarna jenuh; garis 1 px berwarna kehilangan sekitar 45% amplitudo kroma. | [riset empiris lokal] satu konten | Garis berwarna >= 2 px; teks kecil putih atau netral ([visual-audiens.md](visual-audiens.md#ketajaman-dan-encode)) |
| Efek dekoratif (glow, partikel, parallax, vignette, grain) tidak membantu pemahaman dan bisa merugikan; grain menaikkan bitrate tajam. | [meta-analisis] Rey 2012; Sundararajan & Adesope 2020; [riset empiris lokal] bitrate | Matikan untuk edukasi, panduan, data, dan formal ([visual-audiens.md](visual-audiens.md#efek-dekoratif)) |
| Audiens (anak, lansia, low vision) menuntut teks lebih besar, kontras lebih tinggi, tempo lebih lambat, dan elemen lebih sedikit. Arahnya didukung bukti; angkanya keputusan desain. | [pedoman industri] Netflix Indonesia, W3C WAI; [standar] WCAG 1.4.6; [keputusan desain] pengali | `data/audiens.json`, `bun run konsep -- baru --audiens` ([visual-audiens.md](visual-audiens.md#profil-audiens)) |

## 4. Gerak

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| Durasi animasi 100-500 ms; masuk sedikit lebih lama dari keluar; ease-out untuk masuk, ease-in untuk keluar; hindari gerak linear. | [pedoman industri] NN/g (Laubheimer 2020) | `durasi.masuk`, `durasi.keluar`, `ms()` |
| Token durasi 50-1000 ms dan kurva easing standar. | [pedoman industri] Material Design 3 | `durasi.*`, `easing.standar`, `easing.perlambat`, `easing.percepat`, `easing.ditekankanMasuk`, `easing.ditekankanKeluar` |
| Slow in/out, anticipation, follow-through, timing. | [praktik, kanonik] Thomas & Johnston 1981; Lasseter 1987 | `pegas()` untuk overshoot alami |
| Transisi bertahap (staging) membantu mengikuti perubahan; animasi menimbulkan beban transien. | [riset empiris] Heer & Robertson 2007 | Satu perubahan pada satu waktu (`berjenjang()`); teks harus diam selama dibaca |
| Angka UI diambil dari antarmuka interaktif; penerapannya di video adalah ekstrapolasi. Transisi besar 400-800 ms adalah pilihan gaya. | [praktik] | - |
| Pan dan zoom foto diam (Ken Burns): tidak ada bukti eksperimen bahwa efek ini memengaruhi pemahaman atau atensi. | [praktik] | `kenBurns()`; gaya estetika, parameter zoom 1,0 ke 1,1-1,3 dengan gerak lambat |

### Tinjau gerak dengan lembar kontak

Meninjau gerak lewat satu frame per panggilan (`render.mjs --still`) mahal dan tidak seragam. Pakai [`bun run lembar`](lembar-kontak.md) untuk melihat banyak frame sekaligus: mulai dengan `--rata 8` untuk gambaran seluruh video, lalu `--sekitar F:3` di sekitar transisi atau momen yang dicurigai, dan baca `lembar.json` untuk memetakan sel ke frame dan detik. Sel identik piksel dengan `--still`, jadi temuan di lembar berlaku untuk video. Lembar adalah alat tinjau (mata manusia atau agent yang membaca gambar), bukan pengganti `bun run periksa` untuk kilatan, kontras, dan area aman.

## 5. Audio

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| Siaran: -23 LUFS (+-1 LU), true peak <= -1 dBTP, diukur sesuai ITU-R BS.1770. | [standar] EBU R 128 (2023) | `--kenyaringan siaran`; `bun run periksa --kenyaringan siaran` |
| Streaming: -14 s.d. -20 LUFS; konten bicara sekitar -16 s.d. -18 LUFS. | [pedoman industri] AES TD1004 dan TD1008 (dibaca lewat ringkasan sekunder) | `--kenyaringan web` (-16 LUFS, TP -1,5 dBTP), bawaan bila ada `--audio` |
| Narasi di atas musik: kepuasan memuncak sekitar +8,5 dB selisih dialog terhadap latar. Tidak ada standar selisih ducking. | [riset empiris] Sugimoto 2026; Ricketts dkk. 2026 | `scripts/audio.mjs`: musik bawaan 12 dB di bawah ucapan (`levelDb`, rentang -20..-8), usulan rekayasa dan bukan standar |
| Ucapan simultan saling mengganggu; tidak ada standar siaran terverifikasi yang melarang audio tumpang tindih. | [riset empiris, bukti tidak langsung] Salame & Baddeley 1982; Brungart 2001 (hanya sampai metadata) | Pemegang suara eksklusif di `audio.mjs`: klip `bergantian` atau `campur` dengan audio klip turun 12 dB selama narasi ([video-tertanam-audio.md](video-tertanam-audio.md#timeline-audio)) |

## 6. Encoding

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| H.264 High, 4:2:0, GOP tertutup setengah fps, B-frame 2, faststart, BT.709, AAC-LC 48 kHz stereo 384 kbps. Bitrate SDR 30 fps: 5 Mbps (720p), 8 Mbps (1080p). | [pedoman industri] YouTube Help 1722171 | Bawaan renderer (BT.709 ditandai dan dikonversi eksplisit); diperiksa `bun run periksa` ([cli.md](cli.md#encode-video)) |
| CRF 18-20 cukup untuk motion graphics datar. | [praktik] | `--crf` (bawaan 18) |
| 30 fps cukup untuk teks dan grafis; 60 fps menggandakan biaya render tanpa bukti manfaat. | [praktik] | `fps: 30` |

## 7. Konsep dan persetujuan

| Temuan | Bukti | Penerapan di awvd |
| --- | --- | --- |
| Urutan tahap produksi (pra-produksi sampai evaluasi) adalah konvensi stabil; jumlah gate, ronde review, dan penyetuju adalah keputusan desain tanpa bukti empiris yang membandingkan alur. | [praktik] | 5 alur di `data/alur-produksi.json`; `bun run konsep` menegakkan gate, hash artefak, dan tanggal persetujuan |
| Sebagian besar atribut preset jenis video bukan hasil riset (pada 2026-11-07: 6 `bukti`, 16 `standar`, 80 `pedoman-industri`, 171 `keputusan-desain` dari 273 nilai). | [praktik] | Perlakukan preset sebagai titik awal; ubah lewat `override` dengan alasan ([konsep-jenis-alur.md](konsep-jenis-alur.md)) |
| Video yang membawa klaim atau angka (data, edukasi, kesehatan) perlu jejak sumber, dan struktur serta bidikan lebih murah diperbaiki di atas kertas daripada setelah render. | [praktik] | Opsional: `perlakuan.json` (struktur, bidikan, durasi dan batas baca) dan `fakta.json` (klaim, sumber, status; pencocokan angka naskah) lewat `bun run konsep -- perlakuan` dan `-- fakta` ([konsep-jenis-alur.md](konsep-jenis-alur.md#perlakuan-dan-lembar-fakta)); bukan gerbang |
| Angka dalam format Indonesia (titik ribuan, koma desimal, `Rp1.500.000` tanpa spasi). | [standar kebahasaan, sumber sekunder] EYD Edisi V (Badan Bahasa, 2022) | `angka()`, `persen()`, `rupiah()` |

## 8. Video panduan langkah demi langkah

Pola untuk video yang mengajari orang awam menyelesaikan tugas di sebuah aplikasi. Templatnya ada di [`templates/panduan-langkah/`](../templates/panduan-langkah/) (aplikasi, pengguna, dan instansi fiktif; semua gambar buatan sendiri, lihat [`ASET.md`](../templates/panduan-langkah/ASET.md)). Penyorotan elemen yang dibicarakan (signaling) dan satu ide per segmen didukung meta-analisis (bagian 1); angka tata letak dan gerak di bawah adalah keputusan desain.

```mermaid
flowchart LR
    L[Layar aplikasi<br/>PNG 1920x1080] --> M[manifest.json<br/>kotak x, y, w, h per label]
    N[naskah.json<br/>bab, adegan, kalimat] --> B[bangun.mjs<br/>validasi fail-closed]
    M --> B
    B -->|label tak ada: exit 2| X[Daftar label yang tersedia]
    B --> P[props.json]
    B --> V[caption.vtt]
    B --> PM[pemutar.html<br/>bab, transkrip, caption]
    P --> R[render.mjs<br/>index.html]
    V -->|--subtitle| R
    R --> MP4[video.mp4]
    MP4 --> D[Server web:<br/>berkas statis + Range]
    PM --> D
```

### Pola isi

| Pola | Penerapan di templat |
| --- | --- |
| Penonton awam: tanpa singkatan, tanpa asumsi. Istilah dijelaskan **saat pertama dipakai** (pra-latihan, bagian 1). | Contoh: "Surel adalah alamat pos elektronik." di kalimat pertama yang menyebut surel. |
| **Satu bab per tugas.** Bab diberi kartu judul (nomor, judul, ringkasan satu baris). | `bab[]` dan adegan `kartu`; judul bab sama dengan tugas yang dicari penonton. |
| **Satu tindakan per langkah.** Satu kalimat, satu elemen, satu tombol atau kolom. | Satu `kalimat` dengan satu `fokus`; `langkah` memuat satu kata kerja (maks. 56 karakter). |
| **Nomor lencana = nomor langkah tertulis.** Bila ada panduan cetak atau SOP, nomornya harus sama. | `langkah` diberi nomor otomatis mulai 1 di tiap bab, dan nomor yang sama muncul di lencana, panel, dan transkrip. Samakan urutan dengan panduan tertulis sebelum merekam. |
| **Tampilkan perilaku nyata saja.** Tangkapan layar dari aplikasi yang benar-benar berjalan dengan **data sintetis** (pengguna "(contoh)", surel `example.org`); jangan menggambar ulang atau menjanjikan layar yang belum ada. | `layar-*.png` dan `manifest.json`; gambar produksi diambil dari aplikasi nyata di repo proyek. |
| **Fokus dari manifest koordinat**, bukan angka tulis tangan di komposisi. | `fokus` adalah label kotak; koordinat diukur otomatis dari DOM atau skrip tangkapan layar. |
| Narasi **opsional**, dan bila sintetis diberi label. | Video tetap utuh tanpa suara (panel langkah dan caption). `narasi: "sintetis"` menampilkan keterangan "Suara narasi dihasilkan komputer" di penutup dan di halaman pemutar. |
| Pemutar dengan **bab dan transkrip**. | `pemutar.html`, di bawah. |

### Berkas templat

| Berkas | Fungsi |
| --- | --- |
| `naskah.json` | Sumber naskah: `bab[]` (`id`, `judul`, `ringkas`), `adegan[]`, profil audiens, konteks tonton, `gerak`, `narasi`, `kredit`. |
| `manifest.json` | Per layar: `id`, `berkas`, `lebar`, `tinggi`, `kotak[]` (`label`, `x`, `y`, `w`, `h` dalam piksel gambar). 2 sampai 6 kotak per layar. Label bersifat kunci (cocok persis, huruf besar-kecil dibedakan). |
| `layar-masuk.png`, `layar-beranda.png` | Dua layar fiktif 1920x1080. Dibuat ulang oleh `buat-layar.mjs` dari `sumber-layar.html`; kotak manifest diukur dari elemen `data-kotak`, jadi selalu cocok dengan gambar. |
| `bangun.mjs` | Menggabung naskah, manifest, dan profil audiens menjadi `props.json`; membuat `caption.vtt` dan `pemutar.html`. |
| `props.json` | Keluaran `bangun.mjs` (diuji sinkron). Dipakai langsung: `bun run render templates/panduan-langkah/index.html --props-file templates/panduan-langkah/props.json --out out/panduan.mp4`. |
| `panduan.js` | Logika murni (`PanduanLangkah`): `cariKotak`, `rencana`, `kameraSasaran`, `keadaanLayar`, `posisiLencana`. Bisa di-`require` di Bun untuk uji. |
| `index.html` | Komposisi 1920x1080, 30 fps; hanya menempelkan hasil `panduan.js` ke DOM per nomor frame. |
| `pemutar.template.html` | Templat halaman pemutar statis. |

### Adegan dan kalimat (`naskah.json`)

| Jenis adegan | Isi | Durasi |
| --- | --- | --- |
| `pembuka` | `judul`, `subjudul`, `kalimat[]` opsional. | Jumlah durasi kalimat, atau 4 detik bila tanpa kalimat. |
| `kartu` | `bab` (id). Kartu judul bab: nomor, judul, ringkasan, titik kemajuan. | 3 detik, atau jumlah durasi kalimat. |
| `layar` | `bab`, `layar` (id di manifest), `kalimat[]` (wajib). | Jumlah durasi kalimat. |
| `penutup` | `judul`, `subjudul`, `kalimat[]` opsional; `kredit` dan label narasi sintetis. | Seperti `pembuka`. |

Kalimat: `teks` (narasi dan caption, maks. 84 karakter = dua baris caption 42 karakter), `fokus` (label kotak; tanpa `fokus` kamera kembali ke tampilan penuh), `langkah` (teks panel bernomor, maks. 56 karakter), `bacaan` (ejaan untuk mesin TTS, mis. "nama at example titik org"; **tidak** ditampilkan), `klik` (bawaan `true` bila ada `fokus` dan `langkah`; `false` mematikan riak), `durasi` (detik; mengalahkan aturan di bawah, mis. panjang audio narasi). Kalimat tanpa `langkah` menampilkan `teks` di panel tanpa nomor bila `teks` <= 56 karakter.

**Gagal tertutup.** `fokus` dicari persis menurut label di layar adegan itu (`cariKotak` di `panduan.js`). Label atau layar yang tidak ada menghentikan `bangun.mjs` (kode keluar 2, tidak ada berkas ditulis) dan komposisi (galat saat render) dengan pesan yang memuat semua label yang tersedia: `panduan: label "Kolom password" tidak ada di layar "masuk". Label yang tersedia: "Kolom surel", "Kolom kata sandi", "Tombol Masuk"`. Tidak ada pencocokan longgar yang diam-diam menyorot elemen lain. Bab yang tak dikenal, `langkah` atau `teks` terlalu panjang, dan kotak di luar gambar juga ditolak.

### Teknik visual

Semua gerak adalah fungsi nomor frame (aturan determinisme); tidak ada animasi CSS.

| Elemen | Perilaku | Angka |
| --- | --- | --- |
| Kartu bab | Nomor, "BAB n DARI m", judul, ringkasan, titik kemajuan masuk berurutan. | Judul 129 px. |
| Kamera | Zoom dan geser ke kotak yang dibicarakan (easing masuk-keluar kubik), kotak ditaruh di sekitar 40% tinggi bingkai supaya panel di sepertiga bawah tidak menutupinya; gambar selalu menutup bingkai. Tanpa `fokus` kembali ke tampilan penuh. | Zoom maks. 1,6x; 40 frame. |
| Peredupan | Semua di luar kotak diredupkan 50% (dilewati bila kotak lebih dari 38% bingkai). Muncul saat kamera hampir tiba. | `box-shadow` pada elemen sorotan. |
| Sorotan | Cincin putih 4 px, kuning 7 px, tepi gelap 2 px (garis berwarna minimal 2 px agar bertahan di encode 4:2:0, [visual-audiens.md](visual-audiens.md#ketajaman-dan-encode)). | Bantalan 14 px. |
| Lencana langkah | Lingkaran bernomor di **luar** kotak: kiri, lalu atas, bawah, kanan; dipilih yang masuk area aman dan tidak menimpa kotak atau panel. Tidak pernah menutupi label di dalam elemen. | 104 px. |
| Kursor dan riak klik | Kursor bergerak ke elemen (easing), lalu cincin riak melebar dan memudar di titik klik. | Gerak 30 frame; riak 24 frame. |
| Panel langkah | Sepertiga bawah, nomor besar dan teks langkah; tidak menyentuh kotak yang disorot. | x 120, y 806, 1680x200. |
| Pudar lewat gelap | Tiap adegan masuk dari dan keluar ke warna gelap. Tetap berupa pudar pada `kurangiGerak`. | 10 frame per sisi. |
| `gerak: "kurangiGerak"` | Kamera, kursor, dan sorotan berpindah seketika; tanpa zoom, geser, riak, dan geser teks (pola `prefers-reduced-motion`, sama dengan profil `kurangiGerak` di [transisi-animasi.md](transisi-animasi.md)). | - |

Catatan batas: zoom 1x ke 1,6x dalam 40 frame sekitar 45%/detik, di atas ambang peringatan kamera `transisi.js` (15%/detik, `keputusan-desain`). Naikkan `GERAK` di `panduan.js` atau pakai `gerak: "kurangiGerak"` untuk penonton yang peka terhadap gerak.

### Ukuran teks dan waktu baca

- **Profil audiens**: `profil: ["umum", "lansia"]` diselesaikan `profilEfektif` menjadi nilai paling ketat ([visual-audiens.md](visual-audiens.md#profil-audiens)): pengali ukuran teks 1,5 (lansia), cps 14 (lansia), pengali tempo adegan 1,4 (lansia), kontras teks minimal 7 (lansia). Dipilih karena panduan aplikasi dibaca di perangkat dan tempo yang beragam; ganti profil di `naskah.json` bila audiens jelas lebih muda.
- **Ukuran teks** dari `ukuranTeks(1080, peran, 1,5, "ponselLanskap")`: judul 129 px, subjudul 88 px, isi 73 px (panel, ringkasan), keterangan 59 px (kepala bab, kredit). Untuk layar laptop 132, 90, 75, 60 px; untuk TV 72, 49, 41, 33 px, jadi ukuran ponsel lanskap juga memenuhi laptop dan TV.
- **Area aman**: teks dan panel di dalam `areaAman(1920, 1080).grafis` (90%).
- **Kontras** (diuji di `uji-panduan.mjs` terhadap `kontrasTeksMin` profil efektif, 7:1 untuk lansia): teks panel `#f8fafc` pada `#0b1220` 17,9:1; angka lencana putih pada `#9a3412` 7,3:1; teks ringkasan `#cbd5e1` pada latar gelap 9,7:1 sampai 12,6:1; aksen `#fbbf24` pada latar gelap 8,6:1 sampai 11,2:1. Informasi tidak hanya lewat warna: sorotan juga memakai cincin tebal, nomor, dan kursor.
- **Kanvas 1920x1080**: sama dengan ukuran tangkapan layar desktop sehingga koordinat manifest berlaku apa adanya (tanpa penskalaan yang mengaburkan teks aplikasi) dan 1080p cukup tajam untuk motion graphics datar. Gambar dengan ukuran lain tetap diterima (kamera memakai ukuran gambar di manifest), tetapi kanvas tetap 1920x1080.
- **Durasi kalimat** = `durasiBaca(teks, { cps, min: 2,5, maks: 9 })` + 0,8 detik jeda, dengan `cps` dari profil efektif; `kalimat.durasi` (detik) mengalahkannya, jadi dengan narasi bersuara isi dengan panjang audio. Adegan tanpa kalimat memakai durasi tetap dikali pengali tempo. Contoh: 41,7 detik (1252 frame) agar CI cepat.

### Pemutar

`pemutar.html` dibuat `bangun.mjs` dari `pemutar.template.html`: satu berkas statis, data (bab, transkrip, cue) tertanam sebagai JSON, tanpa dependensi atau jaringan luar. Isi: elemen `<video>` (`preload="metadata"`, `playsinline`), daftar bab berupa `<button>` (dapat difokus dan dioperasikan dengan keyboard, penanda `aria-current`), tombol bab sebelumnya dan berikutnya, tombol angka 1 sampai 9 untuk melompat ke bab, transkrip per bab (waktu tiap baris dapat diklik), dan tautan unduh (MP4, `caption.vtt`, transkrip teks). Caption dipasang dari data tertanam lewat `video.addTextTrack("captions", ...)` dan `VTTCue`, jadi tetap tampil walau server tidak menyajikan `.vtt` dengan tipe yang benar. Taruh `video.mp4` (dan `caption.vtt`) di folder yang sama, atau ubah nama lewat `--video`.

### Perintah

```bash
bun templates/panduan-langkah/bangun.mjs --out out/panduan          # props.json, caption.vtt, pemutar.html
bun run render templates/panduan-langkah/index.html --props-file out/panduan/props.json \
  --subtitle out/panduan/caption.vtt --out out/panduan/video.mp4
bun templates/panduan-langkah/bangun.mjs --sinkron                  # perbarui props.json contoh di templat
bun run uji:panduan                                                  # uji templat (ikut bun run uji)
```

Untuk proyek sendiri: salin templat ke repo proyek, ganti `layar-*.png`, `manifest.json`, dan `naskah.json` dengan layar dan naskah proyek (jangan memasukkan materi proyek ke awvd, AGENTS.md aturan 11), lalu ikuti [Checklist sebelum terbit](#checklist-sebelum-terbit).

### Distribusi: MP4 di belakang CDN disajikan sebagai berkas statis

Sajikan `video.mp4` sebagai **berkas statis oleh server web** (Nginx, Apache, atau penyimpanan objek), bukan sebagai respons yang dialirkan aplikasi. Respons aplikasi yang mengalir tanpa `Content-Length` membuat CDN dapat menjawab permintaan `Range` dengan `200` penuh dari cache, padahal Safari dan iOS menolak memutar video bila server tidak mendukung `Range` (`206 Partial Content`): video tidak tampil atau tidak bisa digeser. Server berkas statis menjawab `Range` dengan benar dan CDN dapat menyimpannya.

Periksa **melalui CDN**, bukan hanya ke server asal:

```bash
curl -s -o /dev/null -D - -r 0-1023 https://contoh.example/aset/video.mp4
```

Lolos bila baris status `HTTP/... 206`, ada `Content-Range: bytes 0-1023/<total>` dan `Content-Length: 1024`, serta `Accept-Ranges: bytes`. Status `200` atau `Content-Length` sebesar seluruh berkas berarti `Range` diabaikan; perbaiki sebelum video diterbitkan. Ulangi pemeriksaan setelah mengganti berkas atau aturan cache. `video.mp4` hasil `render.mjs` sudah memakai `faststart` (moov di depan), jadi pemutaran dapat mulai sebelum berkas selesai diunduh.

## Checklist sebelum terbit

- [ ] Satu pesan utama; satu ide per segmen; video penjelasan <= 6 menit.
- [ ] Istilah kunci dikenalkan sebelum dipakai; bahasa percakapan.
- [ ] Teks dan grafis penting berada di dalam `areaAman().grafis`.
- [ ] Kontras teks >= 4,5:1 (teks besar >= 3:1) terhadap latar efektif.
- [ ] Teks layar hanya kata kunci, dekat objeknya, muncul bersamaan dengan narasi; elemen yang dibicarakan disorot.
- [ ] Transisi 200-500 ms; ease-out untuk masuk; teks diam selama dibaca.
- [ ] Caption lengkap: <= 42 karakter per baris, <= 2 baris, <= 17 cps (subtitle dewasa; 13 untuk anak) atau <= 20 cps (SDH dewasa), durasi 5/6-7 s.
- [ ] Teks >= `ukuranTeks()` untuk audiens dan konteks tonton; palet lolos `periksaPalet()` dan informasi tidak hanya lewat warna; garis berwarna >= 2 px; efek dekoratif mati untuk edukasi, panduan, data, formal.
- [ ] Musik sekitar 8-12 dB di bawah narasi; tanpa suara dekoratif.
- [ ] `bun run periksa` lolos: kenyaringan sesuai target, tidak ada kilatan > 3 per detik, subtitle sesuai batas, encoding BT.709.
- [ ] Bila ada klip tertanam: atribusi tampil di layar dan di deskripsi (`atribusi.txt`), dan lisensi sumber divalidasi `klip.mjs`.
- [ ] Ditonton utuh di layar kecil dengan suara mati dan dengan suara nyala.

## Rencana

Belum ada di awvd, sedang dalam pengerjaan atau pertimbangan, **tanpa janji tanggal**. Butir di bawah tidak boleh diperlakukan sebagai fitur yang tersedia.

- Caption yang sinkron dengan narasi rekaman atau TTS (saat ini caption dihitung dari teks, atau dibuat manual sebagai `.vtt`/`.srt`).
- Pustaka transisi antaradegan.
- Manajemen aset (pencatatan sumber, lisensi, dan pemakaian aset lintas template; saat ini hanya `templates/<nama>/ASET.md` dan atribusi klip).
- Pemeriksaan otomatis palet, ukuran teks dari DOM, dan kepadatan elemen di `bun run periksa` (helper dasarnya sudah ada, lihat [visual-audiens.md](visual-audiens.md#pemeriksaan-yang-ada-dan-yang-belum)).
- Supersampling satu langkah di renderer (render pada skala lebih besar lalu diperkecil ke ukuran keluaran); saat ini hanya rekomendasi.

## Rujukan

- Brame, C. J. (2016). Effective educational videos: Principles and guidelines for maximizing student learning from video content. *CBE-Life Sciences Education*, 15(4), es6. DOI 10.1187/cbe.16-03-0125
- Brungart, D. S. (2001). Informational and energetic masking effects in the perception of two simultaneous talkers. *Journal of the Acoustical Society of America*, 109(3). Hanya dibaca sampai metadata.
- EBU (2017). R 95 v1.1: Safe areas for 16:9 television production.
- EBU (2023). R 128: Loudness normalisation and permitted maximum level of audio signals.
- Fyfield, M., Henderson, M., Phillips, M. (2022). Improving instructional video design: A systematic review. *Australasian Journal of Educational Technology*, 38(3), 150-178. DOI 10.14742/ajet.7296
- Gernsbacher, M. A. (2015). Video captions benefit everyone. *Policy Insights from the Behavioral and Brain Sciences*, 2(1), 195-202. DOI 10.1177/2372732215602130
- Google. YouTube Help: Recommended upload encoding settings. https://support.google.com/youtube/answer/1722171
- Guo, P. J., Kim, J., Rubin, R. (2014). How video production affects student engagement: An empirical study of MOOC videos. *Proc. L@S '14*. DOI 10.1145/2556325.2566239
- Heer, J., Robertson, G. (2007). Animated transitions in statistical data graphics. *IEEE TVCG*, 13(6), 1240-1247. DOI 10.1109/TVCG.2007.70539
- Kruger, J.-L., Wisniewska, N., Liao, S. (2022). Why subtitle speed matters. *Applied Psycholinguistics*, 43(1), 211-236. DOI 10.1017/S0142716421000503
- Lasseter, J. (1987). Principles of traditional animation applied to 3D computer animation. *ACM SIGGRAPH Computer Graphics*, 21(4), 35-44. DOI 10.1145/37402.37407
- Laubheimer, P. (2020). Executing UX animations: Duration and motion characteristics. Nielsen Norman Group.
- Mayer, R. E. (2021). Evidence-based principles for how to design effective instructional videos. *Journal of Applied Research in Memory and Cognition*, 10(2), 229-240. DOI 10.1016/j.jarmac.2021.03.007
- Montero Perez, M., Van Den Noortgate, W., Desmet, P. (2013). Captioned video for L2 listening and vocabulary learning: A meta-analysis. *System*, 41(3), 720-739. DOI 10.1016/j.system.2013.07.013
- Moreno, R., Mayer, R. E. (2000). A coherence effect in multimedia learning. *Journal of Educational Psychology*, 92(1), 117-125. DOI 10.1037/0022-0663.92.1.117
- Netflix Partner Help Center. Timed Text Style Guide (bahasa Inggris dan Indonesia); Subtitle Timing Guidelines.
- Noetel, M., Griffith, S., Delaney, O., Harris, N. R. dkk. (2022). Multimedia design for learning: An overview of reviews with meta-meta-analysis. *Review of Educational Research*, 92(3), 413-454. DOI 10.3102/00346543211052329
- Ricketts, T. A. dkk. (2026). How speaker configuration of recorded media affects subjective ratings for listeners with and without hearing loss. *Journal of Speech, Language, and Hearing Research*, 69(8), 3963-3976. DOI 10.1044/2026_JSLHR-25-00127
- Salame, P., Baddeley, A. (1982). Disruption of short-term memory by unattended speech. *Journal of Verbal Learning and Verbal Behavior*, 21(2). Hanya dibaca sampai metadata.
- Sugimoto, T. (2026). Reconciling dialogue intelligibility with overall listening satisfaction. *JAES*, 74(9), 636-646. DOI 10.17743/jaes.2026.0295
- Szarkowska, A., Gerber-Moron, O. (2018). Viewers can keep up with fast subtitles. *PLOS ONE*, 13(6), e0199331. DOI 10.1371/journal.pone.0199331
- Thomas, F., Johnston, O. (1981). *The Illusion of Life: Disney Animation*. Abbeville Press.
- W3C (2023). WCAG 2.2: SC 1.2.2, 1.4.3, 2.3.1.

## Kesenjangan

- Kecepatan gerak teks dalam px/detik dan durasi optimal video promo belum punya sumber primer. Ukuran teks memakai ukuran cetak kritis (Legge & Bigelow 2011), tetapi geometri perangkat dan pengali audiens adalah asumsi dan keputusan desain ([visual-audiens.md](visual-audiens.md#kesenjangan)).
- AES TD1004/TD1008 dibaca lewat ringkasan sekunder; BBC Subtitle Guidelines, SMPTE ST 2046-1, dan teks ITU-R BS.1770/BT.709 belum dibaca langsung.

## Changelog

### 2026-12-06 - v1.3.1

- Bagian 7: penunjuk ke artefak opsional perlakuan dan lembar fakta di `bun run konsep` (#173); keduanya bukan gerbang.

### 2026-12-06 - v1.3.0

- Menambahkan subbagian Tinjau gerak dengan lembar kontak di bagian 4 (`bun run lembar`, #114).

### 2026-12-06 - v1.2.0

- Menambahkan bagian 8 Video panduan langkah demi langkah: pola untuk penonton awam (satu bab per tugas, satu tindakan per langkah, nomor lencana sama dengan panduan tertulis, tampilkan perilaku nyata saja), fokus dari manifest koordinat yang gagal tertutup, teknik visual (kamera, peredupan, sorotan, lencana, kursor dan riak, panel langkah, pudar lewat gelap, `kurangiGerak`), ukuran teks dan waktu baca dari profil audiens, pemutar dengan bab dan transkrip, serta distribusi MP4 sebagai berkas statis dengan pemeriksaan `Range` melalui CDN.

### 2026-11-07 - v1.1.0

- Batas cps bahasa Indonesia diselaraskan di seluruh dokumen dan `data/jenis-video.json`: subtitle 17 (dewasa) dan 13 (anak), SDH 20 dan 17; catatan kesenjangan cps dihapus.
- Menambahkan butir visual (ukuran teks menurut sudut pandang, buta warna, garis 2 px, efek dekoratif, audiens) dan item checklist; bagian Rencana disesuaikan; rujukan ke [visual-audiens.md](visual-audiens.md).

### 2026-11-07 - v1.0.0

- Baseline pedoman produksi, disusun dari draf riset 2026-11-07 dan disesuaikan dengan kondisi nyata repo: penerapan dipetakan ke helper runtime, `--kenyaringan`, `bun run periksa`, SOP, klip dan audio, serta konsep yang sudah ada.
- Batas cps bahasa Indonesia dikoreksi: 17 cps subtitle dan 20 cps SDH (sebelumnya ditulis dewasa 20 dan anak 17).
- Menambahkan bagian Konsep dan persetujuan serta bagian Rencana (caption sinkron narasi, transisi, aset, profil audiens; belum ada, tanpa janji tanggal).
