# Efek suara prosedural

## Metadata

- Version: `v1.1.0`
- Last updated: `2026-12-07`
- Changeset: `Keluaran sampai 3600 detik dalam satu WAV (akumulasi jarang per blok 65.536 sampel, kuantisasi langsung ke buffer WAV, byte-identik dengan keluaran lama; #186, KP-144) beserta perkiraan memori. Sebelumnya: dokumen baru (F8/04, #123).`

`bun run sfx` menyintesis efek suara (klik, pop, whoosh, dentum, lonceng, kertas, ketikan) langsung dari rumus ke berkas WAV, **tanpa sampel, rekaman, model, ffmpeg, maupun jaringan**. Video penjelas membutuhkan efek hampir di setiap potongan; dengan modul ini efeknya tidak membawa lisensi pihak ketiga (lihat [lisensi-kepatuhan.md](lisensi-kepatuhan.md) §Efek suara prosedural) dan hasilnya sama persis pada setiap jalan. Keputusan di baliknya: KP-120 di [log-keputusan.md](log-keputusan.md). Integrasi ke rencana audio dan timeline bukan bagian dokumen ini (F8/05).

```mermaid
flowchart LR
    J[sfx.json<br/>frame atau detik + jenis] --> V[validasiSfx<br/>fail-closed, kode 2]
    V --> S[sintesis per efek<br/>PRNG ber-seed]
    S --> C[campur<br/>pan daya-sama, batas -1 dBFS]
    C --> Q[kuantisasi int16<br/>Math.round]
    Q --> W[WAV 48 kHz stereo 16 bit<br/>header 44 byte]
```

## Pemakaian

```bash
# Satu jenis, untuk didengar
bun run sfx contoh --jenis whoosh --out whoosh.wav
bun run sfx contoh --jenis ding --nada 1.5 --durasi 0.8 --gain-db=-6 --seed 7 --out ding.wav

# Beberapa efek di timeline
bun run sfx sfx.json --out efek.wav
```

Nilai negatif ditulis dengan tanda sama (`--gain-db=-6`, `--pan=-0.5`); tanpa itu `parseArgs` menolaknya (kode keluar 2).

`sfx.json`:

```json
{
  "fps": 30,
  "durasi": 3,
  "efek": [
    { "frame": 0, "jenis": "klik", "gainDb": -3, "pan": -0.5, "seed": 3 },
    { "detik": 0.5, "jenis": "whoosh", "pan": 0.7 },
    { "frame": 36, "jenis": "ding", "nada": 0.8, "durasi": 1.2 }
  ]
}
```

| Kunci | Arti | Aturan |
| --- | --- | --- |
| `fps` | Laju frame untuk `frame` | Bilangan `0 < fps <= 1000`; wajib bila ada `frame`. |
| `durasi` | Panjang keluaran (detik) | Opsional, `0,001..3600`. Tanpa `durasi`, panjang = akhir efek terakhir. Efek yang melewati akhir dipotong; efek yang mulai di luarnya ditolak. |
| `efek[].frame` atau `detik` | Waktu mulai | **Tepat satu** dari keduanya. `frame` bilangan bulat `>= 0`. Awal (sampel) = `round(frame / fps * 48000)` atau `round(detik * 48000)`. |
| `efek[].jenis` | Jenis efek | Salah satu dari tabel di bawah; selain itu ditolak. |
| `efek[].nada` | Pengali frekuensi | `0,25..4`, bawaan `1`. |
| `efek[].durasi` | Panjang efek (detik) | `0,01..10`, bawaan per jenis. |
| `efek[].gainDb` | Penguatan | `-60..12`, bawaan `0` (puncak dasar -6 dBFS sebelum campuran). |
| `efek[].pan` | Posisi stereo | `-1..1` (kiri..kanan), bawaan `0`; daya sama (cos/sin). |
| `efek[].seed` | Seed PRNG | Bilangan bulat `0..4294967295`; bawaan `indeks efek + 1` agar dua efek sejenis tidak identik. |

Kunci yang tidak dikenal ditolak. Semua pelanggaran dilaporkan sekaligus dan CLI keluar dengan kode **2** sebelum menulis berkas (kode 1 untuk galat tulis berkas).

## Jenis efek

| Jenis | Durasi bawaan | Cara sintesis | Bergantung seed |
| --- | --- | --- | --- |
| `klik` | 0,03 dtk | derau putih high-pass 1,5 kHz + sinus 2,4 kHz, peluruhan eksponensial cepat | ya |
| `pop` | 0,15 dtk | sinus dengan frekuensi turun cepat (950 ke 250 Hz) | tidak |
| `whoosh` | 0,6 dtk | derau putih lewat bandpass (Q 1,2) yang pusatnya menyapu naik lalu turun, amplitudo sin kuadrat | ya |
| `thump` | 0,4 dtk | sinus 130 turun ke 40 Hz + klik derau low-pass 300 Hz | ya |
| `ding` | 1,0 dtk | empat parsial sinus tak harmonis (rasio 1; 2,76; 5,4; 8,93 dari 1320 Hz), parsial tinggi meluruh lebih cepat | tidak |
| `kertas` | 0,35 dtk | derau bandpass 5 kHz bermodulasi amplitudo acak (kontrol 400 Hz, diinterpolasi) | ya |
| `ketik` | 0,5 dtk | sekitar 10 ketikan per detik berjarak acak: burst derau bandpass + sinus 180 Hz | ya |

Tiap efek dinormalkan ke puncak 1, diberi gain, lalu dicampur. Akhir efek menurun linear paling banyak 2 ms agar pemotongan tidak berbunyi klik.

## Keluaran

WAV PCM 16-bit stereo 48 kHz, header kanonik 44 byte (RIFF, `fmt `, `data`) tanpa chunk tambahan atau metadata waktu. Puncak campuran dibatasi paling tinggi **-1 dBFS** dengan satu pengali untuk seluruh campuran (tanpa kompresi); campuran yang sudah lebih pelan tidak dinaikkan. Format ini berbeda dari WAV float 32-bit hasil `scripts/audio.mjs`; ffmpeg membaca keduanya.

## Determinisme

- Seluruh keacakan lewat mulberry32 ber-seed bilangan bulat (atribusi di kepala `scripts/sfx.js`); tidak ada `Math.random`, `Date.now`, atau timer.
- Kuantisasi `Math.round` tetap; header tanpa waktu. `bun run uji:sfx` membandingkan sha256 dua jalan (modul dan CLI) dan seed berbeda.
- Batas: `Math.sin`, `Math.exp`, dan `Math.cos` bergantung pada mesin JavaScript, sehingga byte identik dijamin pada versi Bun dan platform yang sama (seperti `ketukan.mjs`), bukan lintas platform.

## Batasan

- **Mutu bunyi bersifat subjektif dan tidak diuji otomatis.** Uji hanya memeriksa sifat terukur: determinisme, panjang, onset, puncak, kewajaran spektrum (pusat massa spektrum `whoosh` dan `kertas` lebih tinggi dari `thump`), dan penolakan masukan buruk. Dengarkan hasilnya (`bun run sfx contoh --jenis J --out x.wav`) sebelum memakainya di video; sebagian jenis (mis. `ketik` dan `kertas`) hanya perkiraan sederhana atas bunyi aslinya.
- Tidak ada musik prosedural, sampler, reverb, atau pengacak nada otomatis.
- Efek di `sfx.json` dicampur sendiri; belum terhubung ke rencana audio atau `timeline.json` (F8/05).
- Batas ukuran: paling banyak 2000 efek dan keluaran 3600 detik (1 jam) dalam satu WAV; panjang yang melebihinya ditolak (kode keluar 2) sebelum memori dialokasikan dan sebelum berkas dibuat. Sebelum v1.1.0 batasnya 120 detik.
- **Perkiraan memori.** Akumulator dicampur per blok 65.536 sampel (`Float64Array` kiri dan kanan, 1 MiB per blok) yang dialokasikan hanya bila ada efek yang menyentuhnya, jadi memori sebanding dengan durasi bunyi, bukan durasi keluaran. Buffer WAV dialokasikan penuh: 4 byte per sampel-frame, sekitar 0,19 MB per detik (14 menit sekitar 161 MB, 3600 detik sekitar 691 MB), ditambah blok aktif. Kuantisasi langsung ke buffer WAV tanpa salinan int16 perantara. Rencana yang sah sebelumnya menghasilkan byte yang sama persis (urutan efek, urutan penjumlahan per sampel, dan pembulatan tidak berubah; diuji dengan sha256 tertanam).

## Atribusi

Untuk daftar atribusi dan `aset.json`: efek dari modul ini **dibuat prosedural oleh awvd, tanpa sampel pihak ketiga**; tidak ada hak pihak ketiga yang perlu diatribusikan (lisensi MIT repo ini berlaku). PRNG mulberry32 oleh Tommy Ettinger (domain publik) dan rumus biquad RBJ Audio EQ Cookbook hanya algoritma; tidak ada kode yang disalin.

## Changelog

### 2026-12-07 - v1.1.0

- Batas keluaran 120 menjadi 3600 detik; akumulasi jarang per blok dan kuantisasi langsung ke buffer WAV; perkiraan memori dicatat; keluaran rencana lama byte-identik (#186, KP-144).

### 2026-12-06 - v1.0.0

- Dokumen baru: `bun run sfx`, jenis efek, skema `sfx.json`, format WAV, determinisme, batasan (F8/04, #123).
