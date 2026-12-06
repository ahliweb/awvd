# Potong per kata

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru (F10/01, #169, KP-137): bun run potong-kata, rencana potong dari stempel kata (pengisi ucapan dan kata pilihan) berformat sama dengan potong-senyap, gabungan dengan senyap, basis waktu eksplisit, bantalan 80 ms, tinjau manusia sebelum penerapan, penolakan stempel estimasi, batas bukti.`

`bun run potong-kata` membuat **rencana potong** deterministik dari stempel kata `kata.json` ([narasi-caption.md](narasi-caption.md#keluaran)): kata pengisi ucapan ("eh", "em", "anu", ...) dan kata atau frasa pilihan (mis. ulangan kalimat) dibuang, kata lain tetap utuh. Format rencana sama dengan `rencana-potong.json` milik [`potong-senyap`](potong-senyap.md) (frame bilangan bulat, `dipertahankan`, `dibuang`), ditambah `alasan` dan kata terkait per rentang buang serta blok `tinjauan`. Rencana bisa digabung dengan potongan senyap dari [analisis audio](analisis-audio.md) dan, **hanya setelah ditinjau manusia**, diterapkan ke satu butir klip video di [`timeline.json`](timeline.md) lewat jalur penerapan yang sama dengan `potong-senyap`. Tanpa dependensi, model, whisper, atau jaringan baru; whisper hanya dibutuhkan bila Anda sendiri membuat `kata.json` dari audio ([ASR lokal](narasi-caption.md#asr-lokal-whispercpp)).

Mutu stempel kata ASR pada suara manusia **belum diukur** ([Batas bukti](#batas-bukti)); karena itu rencana selalu berstatus `belum-ditinjau` dan penerapan menolak rencana yang belum ditinjau.

## Alur

```mermaid
flowchart LR
    K[kata.json<br/>stempel kata] --> B[basis frame<br/>adegan atau offset]
    B --> P[pilih kata:<br/>pengisi + --buang]
    P --> M[bantalan: rapatkan rentang<br/>dari kata dipertahankan]
    A[analisis-audio.json<br/>opsional] --> S[potongan senyap]
    M --> G[gabung, kurangi<br/>kata dipertahankan]
    S --> G
    G --> R[rencana-potong.json<br/>belum-ditinjau]
    R --> T[manusia meninjau<br/>status: ditinjau]
    T --> V{--terapkan:<br/>ditinjau dan konsisten?}
    V -->|tidak| X[exit 2, tidak menulis apa pun]
    V -->|ya| Z[terapkanKeTimeline +<br/>periksaTimeline ketat]
    Z --> O[timeline baru ditulis atomik]
```

## Pemakaian

```text
# 1. Membuat rencana (tidak mengubah timeline)
bun run potong-kata <kata.json> [--adegan ID | --offset-frame N] [--buang 12-15,40]
    [--tanpa-pengisi] [--pengisi F] [--pengisi-tambah F] [--bantalan-ms 80]
    [--analisis analisis-audio.json [--potong-min-ms 500] [--sisa-ms 120] [--maks-potong-ms 5000]]
    [--timeline timeline.json --butir ID] [--rencana rencana-potong.json] [--izinkan-estimasi]
bun run potong-kata <kata.json> --daftar     # cetak indeks, frame, dan teks kata (untuk memilih --buang)

# 2. Tinjau rencana (manusia), lalu ubah tinjauan.status menjadi "ditinjau"

# 3. Menerapkan rencana yang sudah ditinjau ke satu butir klip video
bun run potong-kata --terapkan rencana-potong.json --timeline timeline.json --butir ID --out timeline-baru.json
```

| Flag | Arti |
| --- | --- |
| `<kata.json>` | stempel kata (skema di [narasi-caption.md](narasi-caption.md)); dibaca `versi`, `fps`, `sumber`, `durasiFrame`, `adegan[]`, dan `kata[].teks`, `mulaiFrame`, `akhirFrame`, `adegan` |
| `--adegan ID` | frame 0 rencana = awal adegan itu; hanya kata adegan itu yang dipertimbangkan |
| `--offset-frame N` | frame 0 rencana = frame N di `kata.json` (`0` = basis absolut komposisi) |
| `--buang SPEC` | kata pilihan: indeks `kata[]` (**0-based**, indeks asli di `kata.json`) atau rentang, mis. `12-15,40`; alasan `pilihan` |
| `--tanpa-pengisi` | jangan buang pengisi otomatis (hanya `--buang`) |
| `--pengisi F` | **ganti** daftar pengisi dengan berkas JSON (larik string atau `{ "kata": [...] }`) |
| `--pengisi-tambah F` | **tambah** ke daftar pengisi (format sama) |
| `--bantalan-ms M` | jarak aman antara sambungan dan kata yang dipertahankan, di tiap sisi (bawaan 80) |
| `--analisis F` | gabungkan potongan senyap dari `analisis-audio.json` (parameter dan aturan sama dengan [potong-senyap](potong-senyap.md#parameter-dan-alasannya)) |
| `--timeline F --butir ID` | (saat membuat rencana) pakai jendela baca butir sebagai rentang rencana; fps timeline harus sama dengan fps `kata.json` |
| `--rencana F` | berkas rencana (bawaan `rencana-potong.json`) |
| `--izinkan-estimasi` | terima `kata.json` bersumber `estimasi` (bawaan ditolak, lihat [Sumber stempel](#sumber-stempel)) |
| `--terapkan F` | rencana yang sudah ditinjau; butuh `--timeline`, `--butir`, `--out`; tidak boleh bersama flag pembuat rencana |
| `--out F` | timeline hasil; wajib di folder yang sama dengan sumber |

Semua ms bilangan bulat. Kode keluar: `0` berhasil; `2` argumen, masukan, penerapan, atau validasi hasil ditolak (tidak ada berkas ditulis); `1` galat tulis.

## Basis waktu

Frame rencana adalah frame **di audio yang dianalisis: frame 0 = awal berkas audio**. Itu basis yang sama dengan `potong-senyap` untuk sumber audio yang sama, jadi rencana kata dan rencana senyap dapat digabung (`--analisis`) dan keduanya diterapkan ke butir klip yang sama (frame 0 = frame 0 klip; hubungan itu tidak dapat diverifikasi alat ini, sama seperti di [potong-senyap](potong-senyap.md#menerapkan-ke-timeline)).

`kata.json` dari `bun run narasi transkripsi <audio>` berisi satu adegan `transkripsi` yang berawal di frame 0: tidak perlu flag apa pun. `kata.json` dari `bun run narasi` (naskah) memuat waktu **absolut pada garis waktu komposisi** dengan beberapa adegan; basisnya tidak bisa ditebak (audio-nya bisa campuran seluruh komposisi atau WAV satu adegan), jadi **wajib disebut eksplisit**:

| Situasi | Flag | Frame 0 rencana |
| --- | --- | --- |
| audio satu adegan | `--adegan ID` | `adegan[ID].mulaiFrame` di `kata.json`; panjang rencana = `adegan[ID].durasiFrame` |
| audio campuran seluruh komposisi | `--offset-frame 0` | frame 0 `kata.json`; panjang = `durasiFrame` |
| audio mulai di frame lain | `--offset-frame N` | frame N `kata.json`; kata yang berframe di bawah N ditolak |
| `kata.json` satu adegan berawal di frame 0 | (tanpa flag) | frame 0 `kata.json` |

`kata.json` beradegan ganda, atau satu adegan yang tidak berawal di frame 0, tanpa flag ditolak (kode 2) dengan pesan yang menyebut pilihan di atas. `--adegan` dan `--offset-frame` tidak boleh bersamaan. Basis yang dipakai dicatat di rencana (`basis: { adegan, offsetFrame }`). Kata yang berakhir melewati panjang audio (atau panjang analisis bila `--analisis`) ditolak: tanda basis atau audio yang tidak cocok. Fps rencana = fps `kata.json`; `--analisis` dengan fps lain ditolak (analisis ulang dengan `--fps`).

## Aturan rencana

1. **Kata terbuang.** Kata dengan indeks di `--buang` (alasan `pilihan`) atau, kecuali `--tanpa-pengisi`, kata yang bentuk ternormalisasinya ([`normalKata`](../scripts/narasi-asr.mjs): huruf kecil, tanpa tanda baca dan diakritik, jadi `Eh,` cocok dengan `eh`) ada di daftar pengisi (alasan `pengisi`). Pilihan eksplisit mengalahkan pengisi.
2. **Rentang.** Kata terbuang yang berurutan (tanpa kata dipertahankan di antaranya) membentuk satu rentang `[awal kata pertama, akhir kata terakhir)`, termasuk jeda di antaranya.
3. **Bantalan.** Rentang dirapatkan ke dalam supaya tersisa paling sedikit `bantalan` dari stempel kata yang dipertahankan terdekat di **tiap sisi**: awal = `max(awal rentang, akhir kata sebelumnya + bantalan)`, akhir = `min(akhir rentang, awal kata sesudahnya - bantalan)`. Rentang yang tidak muat (kosong setelah dirapatkan) **tidak dibuang** dan dilaporkan di `peringatan`. Akibatnya tidak ada rentang yang menyentuh kata yang dipertahankan.
4. **Senyap (opsional, `--analisis`).** Potongan senyap dihitung persis seperti `potong-senyap` (`rencanaPotong`), lalu dikurangi frame kata yang dipertahankan (stempel kata menang atas analisis level; irisan dilaporkan di `peringatan`).
5. **Gabungan.** Semua rentang diurutkan, dijepit ke `rentang`, dan rentang yang bersentuhan atau tumpang tindih digabung; `alasan` dan `kata` gabungan disatukan. Tidak ada tumpang tindih di keluaran. `dipertahankan` adalah pelengkapnya.

Daftar pengisi bawaan ada di [`data/pengisi-kata.json`](../data/pengisi-kata.json): Indonesia (`eh`, `ehm`, `em`, `emm`, `hm`, `hmm`, `anu`, `ee`, `eee`) dan Inggris (`uh`, `uhm`, `um`, `umm`, `er`, `erm`, `mm`, `mmm`, `hm`, `hmm`), digabung. Berupa data (bukan kode) supaya dapat dibaca dan diganti; sengaja pendek, tanpa kata yang juga kata biasa (`ya`, `jadi`, `like`). `anu` bisa kata benda sungguhan, jadi periksa hasilnya saat meninjau; ganti atau tambah dengan `--pengisi` atau `--pengisi-tambah`.

### Bantalan bawaan 80 ms

Bantalan mengimbangi galat stempel kata ASR pada TTS bersih ([batas bukti ASR](narasi-caption.md#batas-bukti-asr): galat waktu akhir rata-rata 62 ms, p90 131 ms; awal sekitar 50 sampai 60 ms setelah koreksi): 80 ms sedikit di atas rata-rata galat sehingga potongan yang berbatasan dengan kata yang dipertahankan jarang memakan ujung kata itu, tetapi di bawah p90 sehingga pengisi pendek (sekitar 150 sampai 300 ms) tetap terbuang sebagian besar. Bantalan hanya berlaku terhadap kata yang **dipertahankan**; sisi bebas (jeda) tidak dikurangi. Pada 30 fps 80 ms = 2 frame (dibulatkan ke terdekat, setengah naik). Angka ini belum diuji pada suara manusia: naikkan bila hasil tinjauan menunjukkan ujung kata terpotong, turunkan (0 = tanpa bantalan) bila pengisi masih tersisa.

### Sumber stempel

| `kata.json.sumber` | Perlakuan |
| --- | --- |
| `whisper` | diterima |
| `penanda-tts`, `campuran` | diterima dengan `peringatan` (mutu stempel untuk memotong belum diukur; `campuran` memuat sebagian segmen berstempel estimasi) |
| `estimasi` | **ditolak (kode 2)**: estimasi berjangkar jeda berkesalahan sekitar 78 sampai 110 ms pada TTS bersih dan tidak berhubungan dengan ucapan nyata, jadi memotong dengannya memotong tempat yang salah. `--izinkan-estimasi` menerimanya dengan `peringatan` (mis. untuk audio TTS beku yang stempelnya diperiksa sendiri) |

## rencana-potong.json (potong-kata)

Kolom `fps`, `jumlahFrame`, `rentang`, `dipertahankan`, `dibuang`, `durasiSebelum`, `durasiSesudah` (dan `...Ms`) sama dengan [rencana potong-senyap](potong-senyap.md#rencana-potongjson), sehingga rencana diterima `terapkanKeTimeline` apa adanya. Tambahan:

| Kolom | Isi |
| --- | --- |
| `jenis`, `versi` | `"potong-kata"` dan `1`; penerapan menolak jenis lain |
| `sumberKata` | `sumber` dari `kata.json` |
| `tinjauan` | `{ status, pesan }`; `belum-ditinjau` saat dibuat |
| `basis` | `{ adegan, offsetFrame }` ([Basis waktu](#basis-waktu)) |
| `parameter` | `bantalanMs`, `bantalanFrame`, `pengisi` (jumlah kata di daftar), `senyap` (parameter frame senyap, atau `null`) |
| `dibuang[].alasan` | larik terurut dari `pengisi`, `pilihan`, `senyap`, `manual` |
| `dibuang[].kata` | `[{ indeks, teks }]` kata `kata.json` yang menjadi dasar rentang (kosong untuk senyap murni) |
| `ringkasan` | `kataDibuang`, `rentangPengisi`, `rentangPilihan`, `rentangSenyap` |
| `peringatan` | larik teks (stempel tak andal, rentang dilewati, senyap dipangkas) |

Nilai bilangan bulat; urutan kunci tetap dan akhir baris tetap, sehingga dua jalan dengan masukan sama menghasilkan berkas **byte-identik** (tanpa cap waktu dan tanpa jalur berkas di dalamnya).

## Tinjau, lalu terapkan

Rencana ditulis dengan `tinjauan.status = "belum-ditinjau"`. Alurnya:

1. Buka rencana, dengarkan audio di sekitar tiap rentang `dibuang`, dan cocokkan dengan `alasan` dan `kata`. Rentang boleh disunting (hapus, ubah batas, tambah rentang dengan `alasan: ["manual"]`); sebelum diterapkan rencana diperiksa ulang: rentang `dipertahankan` dan `dibuang` harus menutup `rentang` persis tanpa celah atau tumpang tindih, `awalKeluar`, `durasi`, dan total harus konsisten, dan alasan harus dikenal. Rencana tersunting yang tidak konsisten ditolak (kode 2).
2. Setelah puas, ubah `tinjauan.status` menjadi `"ditinjau"` di berkas rencana. Itu satu-satunya cara menandai tinjauan: tidak ada flag yang menandainya otomatis (flag semacam itu menjadi stempel karet), dan perubahan status adalah tindakan manusia yang tampak di riwayat berkas.
3. `--terapkan` menolak rencana yang statusnya bukan `ditinjau` (atau tanpa blok `tinjauan`) **sebelum** membaca timeline dan sebelum menulis apa pun.

Penerapan memakai `terapkanKeTimeline` milik `potong-senyap` tanpa salinan: aturan pemecahan butir (id `<id>`, `<id>-2`, ...; transisi masuk dan animasi masuk di pecahan pertama, animasi keluar di terakhir; butir berikutnya di track yang sama digeser; track lain tidak diubah dan dilaporkan sebagai `catatan`), penolakan fail-closed (butir bukan video, ber-`waktu`, `properti`, atau `animasi.penekanan`, tumpang tindih di track, fps berbeda, rentang rencana tidak cocok dengan jendela baca butir), serta pelindung sumber (`--out` bukan timeline sumber atau rencana, termasuk lewat tautan simbolik; wajib di folder yang sama dengan timeline; tulis sementara lalu `rename`) berlaku sama; rinciannya di [potong-senyap.md](potong-senyap.md#menerapkan-ke-timeline). Timeline hasil harus lolos `periksaTimeline(..., { ketat: true })` sebelum ditulis; bila tidak, perintah keluar 2 dan tidak menulis berkas.

## Contoh

```bash
# transkripsi audio klip (butuh whisper.cpp lokal), analisis level, lalu rencana gabungan
bun run narasi transkripsi ucapan.wav --out out/transkripsi
bun run analisis-audio ucapan.wav --fps 30 --out analisis-audio.json
bun run potong-kata out/transkripsi/kata.json --daftar
bun run potong-kata out/transkripsi/kata.json --buang 12-15 --analisis analisis-audio.json --timeline timeline.json --butir ucapan
# tinjau rencana-potong.json, ubah "belum-ditinjau" menjadi "ditinjau", lalu
bun run potong-kata --terapkan rencana-potong.json --timeline timeline.json --butir ucapan --out timeline-potong.json
bun run timeline periksa timeline-potong.json --ketat
```

## Uji

`bun run uji:potong-kata` (ikut `bun run uji`, sekitar 2 detik) memakai `kata.json` dan analisis sintetis buatan uji (tanpa whisper, tanpa jaringan; ffmpeg hanya membuat klip mkv video untuk fixture timeline) dan memeriksa: pengisi dan rentang pilihan terbuang dengan batas yang tepat, kata dipertahankan tidak pernah terpotong, tidak ada tumpang tindih, total durasi sama dengan jumlah rentang dipertahankan, bantalan dan rentang yang dilewati, gabungan dengan senyap (gabung, alasan, pemangkasan oleh kata dipertahankan, jendela), rencana byte-identik dua kali jalan (fungsi dan CLI), basis waktu (adegan ganda ditolak tanpa flag, `--adegan`, `--offset-frame`), penolakan sumber `estimasi`, daftar pengisi (ganti dan tambah), `--buang`, rencana tersunting tak konsisten ditolak, penerapan ditolak untuk rencana yang belum ditinjau (tanpa berkas), timeline hasil lolos `--ketat` dengan durasi dan pergeseran sesuai dan sumber tak berubah, serta CLI fail-closed.

## Batas bukti

- **Mutu stempel kata ASR pada suara manusia belum diukur.** Angka galat di [narasi-caption.md](narasi-caption.md#batas-bukti-asr) berasal dari audio TTS bersih dan koreksi yang disetel pada data yang sama; pada ucapan manusia, derau, atau logat kuat galatnya bisa jauh lebih besar. Uji di sini membuktikan aritmetika, bukan ketepatan memotong ucapan nyata.
- Whisper cenderung **menghapus atau menulis ulang** pengisi ("eh", "em") sehingga banyak pengisi tidak muncul di `kata.json` dan tidak terdeteksi; sebaliknya kata asli bisa salah dengar menjadi pengisi. Sebab itu rencana wajib ditinjau.
- Potong keras tanpa crossfade atau fade audio di sambungan; bantalan mengurangi kesan lompat tetapi tidak menghilangkannya. Butir di track lain tidak digeser; audio narasi atau musik terpisah tidak ikut dipotong.
- Satu butir per jalan. Alat tidak memverifikasi bahwa `kata.json` dan analisis berasal dari audio klip yang dirujuk butir.
- Tinjauan hanya penanda di berkas; alat tidak dapat membuktikan bahwa seseorang benar-benar mendengarkan.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru untuk `bun run potong-kata` (F10/01, #169, KP-137): rencana potong dari stempel kata (pengisi dan kata pilihan) berformat sama dengan `potong-senyap`, daftar pengisi bawaan sebagai data, bantalan 80 ms, gabungan dengan senyap, basis waktu eksplisit (`--adegan`, `--offset-frame`), tinjauan manusia sebelum penerapan, penolakan stempel `estimasi`, uji, dan batas bukti.
