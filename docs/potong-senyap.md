# Potong jeda senyap

## Metadata

- Version: `v1.1.0`
- Last updated: `2026-12-06`
- Changeset: `Penunjuk ke potong-kata.md (F10/01, #169): potong per kata dan pengisi ucapan dari stempel kata memakai format rencana dan jalur penerapan yang sama; kalimat cakupan dan batasan diperbarui. Sebelumnya: dokumen baru (F9/03, #152, KP-130).`

`bun run potong-senyap` mengubah interval senyap dari [analisis audio per frame](analisis-audio.md) menjadi **rencana potong** yang deterministik (rentang dipertahankan dan dibuang dalam frame bilangan bulat) dan, bila diminta, menerapkannya ke satu butir klip video di [`timeline.json`](timeline.md): butir dipecah menjadi beberapa butir berurutan, butir berikutnya di track yang sama digeser, hasilnya divalidasi dengan validator timeline (`--ketat`) **sebelum** ditulis, dan sumber tidak pernah ditimpa. Cakupannya hanya jeda senyap berbasis level; potong per kata atau pengisi ucapan dari stempel kata ada di [potong-kata.md](potong-kata.md) (`bun run potong-kata`: rencana berformat sama, dapat digabung dengan rencana senyap, diterapkan lewat `terapkanKeTimeline` di modul ini hanya setelah ditinjau manusia). Modul analisis dan validator **diimpor** (`analisis-audio.mjs`, `timeline.mjs`), tidak diubah; tanpa dependensi, model, atau jaringan baru.

## Alur

```mermaid
flowchart LR
    A[analisis-audio.json<br/>atau audio] --> R[rencana potong<br/>senyap lebih panjang dari ambang]
    P[parameter:<br/>ambang, sisa, batas] --> R
    R --> J[rencana-potong.json<br/>dipertahankan, dibuang]
    R --> T{--timeline<br/>--butir --out?}
    TL[timeline.json] --> T
    T -->|ya| S[pecah butir, geser butir berikutnya]
    S --> V{periksaTimeline<br/>ketat lolos?}
    V -->|tidak| X[exit 2, tidak menulis apa pun]
    V -->|ya| O[timeline baru<br/>ditulis atomik]
```

## Pemakaian

```text
bun run potong-senyap <analisis-audio.json | audio> [--fps N] [--rencana rencana-potong.json]
    [--potong-min-ms 500] [--sisa-ms 120] [--maks-potong-ms 5000]
    [--ambang-db -50] [--senyap-min-ms 300]
    [--timeline timeline.json --butir ID --out timeline-baru.json]
```

| Flag | Arti |
| --- | --- |
| `<masukan>` | `analisis-audio.json` (berakhiran `.json`, divalidasi bentuknya) atau berkas audio yang dianalisis langsung lewat `analisisDariBerkas` |
| `--fps N` | fps analisis untuk masukan audio (bawaan: fps timeline bila ada `--timeline`, selain itu 30; bilangan bulat). Untuk masukan `.json`, bila diberikan harus sama dengan fps analisis |
| `--rencana F` | berkas rencana (bawaan `rencana-potong.json`, selalu ditulis bila berhasil) |
| `--potong-min-ms M` | senyap yang lebih pendek dari ini tidak dipotong (bawaan 500) |
| `--sisa-ms M` | jeda yang dipertahankan di **tiap sisi** potongan (bawaan 120) |
| `--maks-potong-ms M` | paling banyak yang dibuang dari satu senyap (bawaan 5000) |
| `--ambang-db D`, `--senyap-min-ms M` | parameter analisis, hanya untuk masukan audio (sama dengan `analisis-audio`) |
| `--timeline F` | timeline sumber (tidak diubah); butuh `--butir` dan `--out` |
| `--butir ID` | id butir klip video yang dipotong |
| `--out F` | timeline hasil; wajib di folder yang sama dengan sumber |

Semua ms berupa bilangan bulat. Kode keluar: `0` berhasil; `2` argumen, masukan, penerapan, atau validasi hasil ditolak; `1` galat dekode audio atau galat tulis. Penolakan terjadi sebelum ada berkas yang ditulis.

## Parameter dan alasannya

| Parameter | Bawaan | Alasan |
| --- | --- | --- |
| senyap minimum dipotong | 500 ms | jeda napas dan antarkata sekitar 100 sampai 400 ms membentuk ritme; jeda antarkalimat dan jeda baca yang canggung mulai di atas setengah detik |
| sisa jeda tiap sisi | 120 ms | cukup untuk gema ucapan dan napas tanpa terdengar terpotong; pada 30 fps sama dengan 4 frame (dibulatkan ke terdekat) |
| batas maksimum potongan | 5000 ms | senyap yang sangat panjang sering disengaja (demonstrasi, adegan diam); satu potongan tidak menghapus lebih dari 5 detik sekaligus |

Konversi ke frame memakai bilangan bulat murni pada fps bulat: ambang dibulatkan **ke atas** (`ceil(ms x fps / 1000)`, paling kecil 1), sisa ke terdekat (setengah naik), batas ke **bawah** (paling kecil 1). Hasilnya dicatat di `parameter` rencana (`potongMinFrame`, `sisaFrame`, `maksPotongFrame`).

## Aturan rencana

Untuk tiap interval senyap `[awal, akhir)` dari analisis (akhir eksklusif, [KP-123](log-keputusan.md)) yang panjangnya `>= potongMinFrame`:

1. Dibuang `[awal + sisaFrame, akhir - sisaFrame)`; bila rentang itu kosong (senyap tidak lebih panjang dari 2 x sisa), senyap dibiarkan.
2. Panjang yang dibuang paling banyak `maksPotongFrame`; bila senyapnya lebih panjang, sisanya tetap berada di sisi akhir senyap.
3. Hasil dipotong ke `rentang` (bawaan seluruh audio; dengan `--timeline`, jendela baca butir). Frame di luar hasil analisis tidak pernah dianalisis, jadi selalu dipertahankan.

Urutan dan hasilnya sepenuhnya ditentukan masukan dan parameter; tidak ada acak, jam, atau pembacaan lingkungan. Batas potongan akurat dalam 1 frame karena senyap analisis berbatas frame.

### rencana-potong.json

| Kolom | Isi |
| --- | --- |
| `versi`, `sumber`, `fps`, `jumlahFrame` | metadata (`sumber` dari analisis) |
| `parameter` | ms yang dipakai dan padanan frame |
| `rentang` | `{ awal, akhir }` frame yang direncanakan |
| `dipertahankan` | `[{ awal, akhir, awalKeluar }]`: rentang yang dipertahankan dan posisi awalnya setelah potong (relatif ke awal rentang) |
| `dibuang` | `[{ awal, akhir, durasi }]` |
| `durasiSebelum`, `durasiSesudah` | total frame; `durasiSebelumMs`, `durasiSesudahMs` dalam ms |

Semua nilai bilangan bulat; urutan kunci tetap dan akhir baris tetap, jadi dua jalan dengan masukan sama menghasilkan berkas **byte-identik** (diuji lewat fungsi dan CLI, termasuk analisis ulang dari audio).

## Menerapkan ke timeline

`--timeline timeline.json --butir ID --out F` memakai jendela baca butir (`dari` sampai `dari + durasi`, dalam frame klip) sebagai rentang rencana. **Analisis harus berasal dari audio klip itu dan frame 0 analisis = frame 0 klip**; hubungan itu tidak dapat diverifikasi alat ini (ia tidak memeriksa isi audio klip), jadi pembuat timeline bertanggung jawab atasnya.

Hasil penerapan:

- Butir pertama mempertahankan `id`, `transisi`, dan `animasi.masuk`; butir terakhir mendapat `animasi.keluar`; pecahan lain `<id>-2`, `<id>-3`, dan seterusnya (bentrok id ditolak). Bidang lain (`audio`, `kreditLayar`, `tata`, `nama`) disalin ke semua pecahan.
- `mulai` pecahan berurutan tanpa celah dari `mulai` butir asal; `dari` pecahan = awal rentang dipertahankan; `durasi` = panjangnya.
- Butir **berikutnya di track yang sama** digeser maju sebesar total yang dibuang. Butir di track lain **tidak diubah**; yang berakhir sesudah potongan pertama dilaporkan sebagai `catatan` di keluaran supaya disinkronkan manual.
- `proyek.durasi` menjadi `max(akhir butir terjauh, durasi lama - total dibuang)`.
- Timeline hasil diperiksa `periksaTimeline(..., { ketat: true })` dengan folder sumber sebagai acuan manifes. Bila ada galat atau peringatan, perintah keluar 2, mencetak galat, dan **tidak menulis rencana maupun timeline**.

### Yang ditolak (fail-closed)

| Kondisi | Alasan |
| --- | --- |
| butir bukan `video`, id tidak ada | hanya klip yang punya audio dan `dari` |
| butir memuat `waktu` (kecepatan, balik, bekukan, habis), termasuk objek kosong | peta waktu klip tidak dapat dibagi per pecahan tanpa mengubah frame yang dibaca; jendela baca bukan lagi `dari` sampai `dari + durasi` pada klip ber-speed, jadi frame senyap analisis tidak lagi cocok dengan frame timeline. Hapus `waktu` atau potong manual |
| butir memuat `properti` atau `animasi.penekanan` | keyframe dan jendela berkait frame lokal butir |
| butir lain di track yang sama tumpang tindih dengan butir ini (selain transisi masuk milik butir ini) | transisi butir berikutnya akan berubah arti |
| fps analisis berbeda dari fps timeline | frame tidak sepadan; analisis ulang dengan `--fps` timeline |
| `--out` atau `--rencana` menunjuk masukan analisis atau timeline sumber (jalur nyata, termasuk tautan simbolik) | sumber tidak pernah ditimpa; tulis memakai berkas sementara lalu `rename` atomik |
| `--out` di folder lain | `manifes.*` relatif terhadap folder timeline |
| timeline hasil gagal validator `--ketat` | misalnya transisi masuk yang lebih panjang dari pecahan pertama (R05) |

## Contoh

```bash
bun run analisis-audio narasi.wav --fps 30 --out analisis-audio.json
bun run potong-senyap analisis-audio.json --timeline timeline.json --butir ucapan --out timeline-potong.json
bun run timeline periksa timeline-potong.json --ketat
```

## Uji

`bun run uji:potong-senyap` (ikut `bun run uji`, sekitar 2 detik) membangkitkan WAV sintetis (sinus 1 kHz dengan senyap 0,3 s, 1 s, dan 2 s), membuat klip mkv dari audio itu lewat ffmpeg, dan memeriksa: tiga senyap terdeteksi dalam 1 frame; ambang 0,5 s memotong dua senyap dengan sisa 4 frame di tiap sisi dan batas dalam 1 frame, total sebelum dan sesudah sesuai; ambang, sisa, dan batas maksimum; jendela rentang; analisis tak sah ditolak; rencana byte-identik dua kali jalan (fungsi dan CLI dari analisis maupun dari audio); timeline hasil lolos `bun run timeline periksa --ketat`, total durasi dan pergeseran sesuai, sumber tak berubah, dan hasil byte-identik; penolakan klip ber-`waktu`, `properti`, jenis salah, fps beda, tumpang tindih, id bentrok; timeline hasil tak sah ditolak tanpa menulis apa pun; sumber tak tertimpa lewat `--out` langsung, tautan simbolik, atau folder lain; CLI fail-closed. Tanpa jaringan.

## Batasan

- Bukti hanya sinyal sintetis; ucapan nyata dengan derau latar belum diuji. Senyap diukur dari level ([analisis-audio.md](analisis-audio.md#batasan)): derau latar di atas ambang bukan senyap dan tidak dipotong.
- Satu butir per jalan. Menerapkan ke beberapa butir berarti menjalankan ulang dengan timeline hasil sebelumnya dan analisis klip lain.
- Potongan di bagian dalam butir bersifat potong keras (tanpa crossfade video atau audio); frame sisa jeda mengurangi kesan lompat tetapi tidak menghilangkannya, dan sambungan audio klip bersuara tidak diratakan.
- Butir di track lain tidak digeser (hanya dilaporkan); audio narasi atau musik terpisah tidak ikut dipotong.
- Potong per kata, pengisi ucapan, dan pencocokan ke transkrip di luar cakupan modul ini; lihat [potong-kata.md](potong-kata.md).
- Alat tidak memverifikasi bahwa analisis berasal dari klip yang dirujuk butir.

## Changelog

### 2026-12-06 - v1.1.0

- Penunjuk ke [potong-kata.md](potong-kata.md) (F10/01, #169, KP-137) di paragraf pembuka dan Batasan. `jalurNyata` dan `tulisAtomik` di `scripts/potong-senyap.mjs` kini diekspor agar dipakai `potong-kata`; perilaku dan keluaran `potong-senyap` tidak berubah.

### 2026-12-06 - v1.0.0

- Dokumen baru untuk `bun run potong-senyap` (F9/03, #152, KP-130): rencana potong dari interval senyap, parameter bawaan dan alasannya, skema `rencana-potong.json`, penerapan ke satu butir klip video di timeline (pecah, geser, validasi ketat, sumber tidak ditimpa), daftar penolakan fail-closed, uji, dan batasan.
