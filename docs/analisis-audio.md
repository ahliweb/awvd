# Analisis audio per frame

## Metadata

- Version: `v1.0.1`
- Last updated: `2026-12-06`
- Changeset: `Batasan: penunjuk ke bun run potong-senyap (F9/03) untuk memotong jeda senyap. Sebelumnya: Dokumen baru (F8/07, #126, KP-123): bun run analisis-audio, level RMS dan energi pita logaritmik per frame, interval senyap, skema analisis-audio.json berbilangan bulat, helper window.AnalisisAudio, contoh pemakaian, batas bukti.`

`bun run analisis-audio` membaca satu berkas audio lokal dan menghasilkan, untuk setiap frame video, level RMS, energi pada pita frekuensi logaritmik, dan daftar interval senyap. Dengan data itu komposisi dapat membuat visual yang bereaksi pada suara (batang level, denyut mengikuti amplitudo, penanda senyap) secara deterministik. Berbeda dengan [ketukan.md](ketukan.md) yang hanya mencari onset dan tempo, di sini keluarannya envelope kontinu per frame. Dekode lewat `ffmpeg`, FFT memakai ulang `fft` dan `dekodeAudio` dari `scripts/ketukan.mjs`; tanpa dependensi baru, model, jaringan, atau aset pihak ketiga. Konsepnya ditulis ulang asli ([riset-rujukan-eksternal.md](riset-rujukan-eksternal.md)).

## Alur

```mermaid
flowchart LR
    A[audio lokal] --> D[ffmpeg: PCM float32<br/>mono 22050 Hz]
    D --> R[per frame: RMS<br/>sampel frame itu]
    D --> S[per frame: FFT Hann 1024<br/>berpusat di tengah frame]
    S --> B[daya per pita log<br/>40-10000 Hz, 8 pita]
    R --> Q[kuantisasi bilangan bulat<br/>permil dan dB x 10]
    B --> Q
    Q --> Z[interval senyap<br/>ambang dB + durasi minimum]
    Q --> J[analisis-audio.json]
    Z --> J
    J --> H[window.AnalisisAudio<br/>level, senyap, halus]
```

## Pemakaian

```text
bun run analisis-audio <audio> [--fps 30] [--out analisis-audio.json]
    [--pita 8] [--ambang-db -50] [--senyap-min-ms 300]
```

| Flag | Arti |
| --- | --- |
| `--fps N` | frame per detik komposisi (bawaan 30; `0 < N <= 240`); menentukan arti indeks frame di keluaran |
| `--out F` | berkas JSON keluaran (bawaan `analisis-audio.json`); folder tujuan dibuat bila belum ada |
| `--pita N` | jumlah pita logaritmik (bawaan 8; 1 sampai 32) |
| `--ambang-db D` | ambang senyap dalam dB (bawaan -50; di antara -100 dan 0) |
| `--senyap-min-ms M` | durasi senyap minimum dalam ms (bawaan 300) |

Kode keluar: `0` berhasil, `2` argumen tidak valid atau berkas tidak ada, `1` galat dekode (mis. berkas bukan audio) atau galat tulis. Masukan tidak valid ditolak sebelum ada berkas yang ditulis.

## Keluaran: analisis-audio.json

**Semua nilai berupa bilangan bulat** (frame, milidetik, permil, dB x 10) supaya JSON stabil antar-mesin dan byte-identik antar jalan. Tidak ada bilangan pecahan di keluaran.

| Kolom | Isi |
| --- | --- |
| `versi`, `sumber`, `fps`, `sampleRate`, `ukuranFft` | metadata (`sumber` = nama berkas tanpa folder; `sampleRate` 22050; `ukuranFft` 1024) |
| `jumlahFrame` | `ceil(sampel x fps / sampleRate)`; frame terakhir yang tidak penuh dihitung dengan sisa sampel dianggap nol |
| `durasiMs` | durasi audio dalam ms |
| `lantaiDb10` | -1000: nilai dB x 10 terendah yang dilaporkan (-100 dB) |
| `ambangSenyapDb10`, `senyapMinMs` | parameter yang dipakai |
| `jumlahPita`, `tepiHz` | jumlah pita dan `jumlahPita + 1` tepi pita dalam Hz (dibulatkan; pita `b` meliputi `[tepiHz[b], tepiHz[b+1])`) |
| `rms` | per frame: RMS linear dalam **permil** skala penuh (0..1000; sinus amplitudo 0,5 = 354) |
| `db` | per frame: daya rata-rata RMS dalam **dB x 10** terhadap RMS 1,0 (0 dB); sinus amplitudo 0,5 = -90 |
| `pita` | per frame, larik `jumlahPita` nilai: energi pita dalam dB x 10 dengan acuan sama |
| `senyap` | `[{ awal, akhir, awalMs, akhirMs }]`; `awal` frame pertama senyap, `akhir` **eksklusif** |

### Satuan dan kuantisasi

- **RMS** dihitung dari sampel `[round(f x sr / fps), round((f+1) x sr / fps))` milik frame `f` (akumulasi float64 berurutan), lalu `rms = min(1000, round(1000 x sqrt(daya)))` dan `db = max(-1000, round(100 x log10(daya)))`. Daya di bawah `1e-10` dilaporkan `-1000`.
- **Pita** memakai FFT Hann 1024 (periodik) yang berpusat di tengah frame (sampel di luar sinyal dianggap nol). Daya pita = `2 x jumlah |X_k|^2` pada bin positif pita itu dibagi `N x jumlah w^2`, sehingga jumlah daya semua pita kira-kira sama dengan daya total sinyal di 40 sampai 10000 Hz. Tepi pita geometris `40 x (10000/40)^(b/jumlahPita)`; bin `k` berfrekuensi `k x 22050 / 1024` masuk pita `b` bila berada di `[tepi[b], tepi[b+1])`. Pada 8 pita, 1 kHz jatuh di pita 4 (sekitar 627 sampai 1248 Hz).
- Kuantisasi 0,1 dB (dB x 10) dan 0,1 persen (permil) jauh di bawah ambang dengar dan cukup halus untuk gerak visual. Karena jendela FFT (46 ms) lebih lebar dari satu frame pada 30 fps, energi pita sedikit tersebar ke frame tetangga; `rms` dan `db` memakai tepat sampel frame itu sendiri.
- **Senyap**: frame berurutan dengan `db <= ambangSenyapDb10` sepanjang minimal `ceil(senyapMinMs x fps / 1000)` frame. Frame yang hanya sebagian berisi bunyi tidak dihitung senyap, jadi batas interval akurat dalam 1 frame. Senyap yang menyambung dengan nada yang lebih pelan dari ambang menjadi satu interval.
- **Stabilitas antar-mesin**: pembulatan ke bilangan bulat menyerap selisih ulp aritmetika float; dua jalan pada mesin yang sama byte-identik (diuji), dan pada mesin berbeda hanya bergantung pada kebulatan `Math.log10`, `Math.sin`, dan `Math.cos` yang sangat jarang beda di batas pembulatan.

## Memakai di komposisi

`scripts/analisis-audio.js` (tanpa dependensi, tidak bergantung pada `runtime.js`, tanpa DOM) menyediakan `window.AnalisisAudio`. Semua fungsi murni dari nomor frame dan data; tanpa jam, bilangan acak, timer, atau animasi CSS, sehingga aturan determinisme ([arsitektur.md](arsitektur.md#aturan-determinisme)) terjaga. `data` adalah isi `analisis-audio.json` (lewat props); nomor `frame` harus bilangan bulat dan fps komposisi sebaiknya sama dengan `--fps` saat analisis. Frame di luar rentang dianggap senyap (`level` 0).

| Fungsi | Hasil |
| --- | --- |
| `level(data, frame, pita?)` | bilangan bulat 0..1000: dB data dipetakan linear dari -60 dB (0) ke 0 dB (1000). Tanpa `pita` = level RMS; dengan `pita` (indeks `0..jumlahPita-1`) = energi pita itu. Pita di luar rentang memicu galat. |
| `desibel(data, frame, pita?)` | dB x 10 mentah (`lantaiDb10` di luar rentang), untuk komposisi yang memetakan sendiri. |
| `senyap(data, frame)` | `{ indeks, awal, akhir }` interval senyap yang memuat `frame` (`akhir` eksklusif) atau `null`. |
| `halus(data, frame, { jendela = 5, pita })` | rata-rata `level` pada jendela `jendela` frame berpusat di `frame` (jendela genap dibulatkan ke bawah sisi-sisinya, dijepit di tepi data), dibulatkan. Meredam kedip antarframe. |

Data tanpa larik `db`, `pita`, atau `senyap` ditolak dengan galat yang jelas. Helper bukan bagian `runtime.js`; muat hanya bila komposisi perlu bereaksi pada suara.

### Contoh: batang level per pita, denyut, dan penanda senyap

Tidak ada templat baru; kerangka berikut dapat dipasang di komposisi mana pun yang menerima props. Hasil `bun run analisis-audio musik.wav --fps 30 --out analisis.json` diberikan lewat `--props-file`.

```html
<script src="../../scripts/analisis-audio.js"></script>
<script>
  defineVideo({ /* ... */ render(ctx) {
    const a = window.AnalisisAudio;
    const data = ctx.props;                                  // isi analisis.json
    // 8 batang, tinggi mengikuti energi pita yang dihaluskan 5 frame
    const batang = Array.from({ length: data.jumlahPita }, (_, i) => a.halus(data, ctx.frame, { jendela: 5, pita: i }) / 1000);
    // denyut skala logo mengikuti level keseluruhan (nilai, bukan gerak CSS)
    const skala = 1 + 0.06 * a.halus(data, ctx.frame, { jendela: 3 }) / 1000;
    // penanda: tampilkan "jeda" selama frame berada di interval senyap
    const jeda = a.senyap(data, ctx.frame) !== null;
    // ... gambar batang[i] sebagai tinggi, skala sebagai transform, jeda sebagai label
  } });
</script>
```

Aturan `kurangiGerak` dan batas kilatan fotosensitif tetap berlaku: jangan memetakan level langsung ke kecerahan layar penuh ([transisi-animasi.md](transisi-animasi.md), [pemeriksaan-mutu.md](pemeriksaan-mutu.md#kilatan-fotosensitif)). Untuk senyap yang dipakai memeriksa video yang sudah jadi, lihat juga pemeriksaan senyap di [pemeriksaan-mutu.md](pemeriksaan-mutu.md).

## Uji

`bun run uji:analisis-audio` (ikut `bun run uji`, sekitar satu detik) membangkitkan WAV 44,1 kHz dalam JavaScript (sinus 1 kHz bertingkat amplitudo 0,5, 0,25, 0,1, 0,5 dengan senyap sisipan 1,5 detik) yang didekode dan di-resample ffmpeg seperti masukan nyata. Yang diuji: bentuk keluaran dan semua nilai bilangan bulat; pita dominan memuat 1 kHz; level RMS dan dB sesuai teori (`A / sqrt2`); batas senyap dalam 1 frame pada 30 dan 60 fps; durasi minimum dan ambang; JSON byte-identik dua kali jalan (fungsi dan CLI, termasuk pembangkitan sinyal ulang); sinus 100 Hz dan 5 kHz di pita yang benar; helper (level, desibel, senyap dengan akhir eksklusif, halus, di luar rentang, galat argumen, tanpa API nondeterministik); CLI fail-closed (berkas hilang, argumen tidak sah, audio rusak).

## Batasan

- Bukti hanya sinyal sintetis. **Musik atau ucapan nyata tidak diuji**; energi pita pada sinyal majemuk tidak dibandingkan dengan alat lain.
- Pita 40 sampai 10000 Hz saja; energi di luar rentang itu tidak masuk pita (tetap masuk `rms` dan `db`).
- Resolusi frekuensi 21,5 Hz per bin: pita terendah (40 sampai 80 Hz pada 8 pita) hanya berisi beberapa bin dan kasar. Resolusi waktu pita sekitar 46 ms.
- Level bukan kenyaringan terukur (tanpa pembobotan K); untuk -16 LUFS lihat [video-tertanam-audio.md](video-tertanam-audio.md).
- Senyap diukur dari level, bukan dari makna: derau latar di atas ambang bukan senyap. Memotong jeda senyap tersedia sebagai alat terpisah [`bun run potong-senyap`](potong-senyap.md) (F9/03); potong berbasis transkrip dan pemisahan sumber di luar cakupan.
- Hanya audio saluran pertama (`-map 0:a:0`) yang dicampur ke mono.

## Changelog

### 2026-12-06 - v1.0.1

- Batasan: memotong jeda senyap kini tersedia lewat [`bun run potong-senyap`](potong-senyap.md) (F9/03); potong berbasis transkrip dan pemisahan sumber tetap di luar cakupan.

### 2026-12-06 - v1.0.0

- Dokumen baru untuk `bun run analisis-audio` (F8/07, #126, KP-123): alur, skema `analisis-audio.json` berbilangan bulat beserta satuan dan kuantisasi, helper `window.AnalisisAudio`, contoh pemakaian, uji, dan batasan.
