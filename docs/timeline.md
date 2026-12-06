# Timeline deklaratif: `timeline.json` dan validatornya

## Metadata

- Version: `v1.7.1`
- Last updated: `2026-12-06`
- Changeset: `Penunjuk ke bun run potong-kata di bagian Memotong jeda senyap (#169). Sebelumnya: Bagian Elemen terbawa per batas (F10/06, #174, KP-142): bidang opsional `elemen` dan `bawa` pada butir visual, aturan R18, peringatan W10 dan W11, contoh `timeline-elemen.json`.`

`timeline.json` adalah rencana video yang bisa ditinjau sebagai data: daftar track berisi butir (klip video, gambar, warna, teks, kredit, audio) dengan posisi absolut dalam frame. Dokumen ini menjelaskan format dan validatornya, `bun run timeline periksa`, yang menolak timeline yang salah **sebelum Chromium diluncurkan**, dengan pola yang sama seperti `aset.json` dan `sumber.json`.

> **Status.** Yang ada: skema, validator, dan contoh (issue #31), helper pemetaan waktu klip di `runtime.js` (#33) yang dipakai validator, keyframe properti generik di `runtime.js` (#35), rencana audio (#34), dan templat render generik `templates/timeline/` dengan penjadwal `scripts/timeline.js` (#32). Rencana audio turunan dibuat lewat `bun run audio -- --timeline` (#34, bagian Rencana audio). Alur lengkap dari menulis sampai MP4 bersuara ada di bagian [Alur ujung ke ujung](#alur-ujung-ke-ujung); fase F2 selesai dengan dokumen ini (#36).

## Alur

```mermaid
flowchart TD
    TL[timeline.json] --> S{lapis 1: skema<br/>data/skema-timeline.json}
    S -->|galat: exit 2| X[berhenti sebelum Chromium]
    S --> M[lapis 2: muat manifest nyata<br/>aset.json lewat validasiAset<br/>sumber.json lewat validasiManifest + ffprobe]
    AS[aset.json] --> M
    SU[sumber.json] --> M
    KP[klip-props.json<br/>opsional] -.jumlah frame pasti.-> M
    M --> A{aturan R01-R18<br/>tumpang tindih, transisi,<br/>waktu klip, audio, atribusi, kutipan}
    A -->|galat: exit 2| X
    A -->|lolos: exit 0| OK[siap dirender<br/>templates/timeline/index.html]
```

## Ringkasan format

Waktu adalah **frame bilangan bulat** pada `proyek.fps` bulat; rentang butir setengah terbuka `[mulai, mulai + durasi)`. Urutan `track[]` adalah urutan lapisan visual (indeks 0 paling bawah); track audio tidak berlapis. Butir merujuk media **hanya lewat id** di `aset.json` dan `sumber.json`; timeline tidak memuat jalur berkas, URL, hash, atau lisensi.

```json
{
  "$schema": "../../data/skema-timeline.json",
  "skema": 1,
  "proyek": { "lebar": 1280, "tinggi": 720, "fps": 30, "durasi": 450, "jenisVideo": "promo" },
  "manifes": { "aset": "aset.json", "sumber": "sumber.json" },
  "track": [
    { "id": "t-latar", "jenis": "video", "butir": [
      { "id": "adegan-1", "jenis": "video", "klip": "k1", "mulai": 0, "durasi": 90, "audio": { "mode": "bergantian" } },
      { "id": "adegan-2", "jenis": "video", "klip": "k2", "mulai": 75, "durasi": 80,
        "waktu": { "kecepatan": 1.5 }, "audio": { "mode": "bisu" }, "kreditLayar": true,
        "transisi": { "jenis": "pudarMelalui", "durasi": 15 } }
    ] }
  ]
}
```

Potongan di atas dari [`templates/timeline-contoh/timeline.json`](../templates/timeline-contoh/timeline.json) (contoh lengkap: tujuh track, dua transisi, speed, reverse, freeze, logo, teks, narasi, dan musik berducking). `adegan-2` mulai di frame 75 sedangkan `adegan-1` berakhir di frame 90, jadi tumpang tindihnya 15 frame, sama dengan `transisi.durasi`.

| Bidang | Isi |
| --- | --- |
| `skema` | Wajib `1`. Versi lain ditolak (validator menolak versi yang tak dikenalnya, tidak menebak). |
| `proyek` | `lebar`, `tinggi`, `fps` (bulat 1..120), `durasi` (total frame, maks 1.000.000); opsional `judul`, `jenisVideo` (13 jenis preset), `profil` (`standar` atau `kurangiGerak`), `latar`. |
| `manifes` | `aset`, `sumber`, `konsep`: jalur relatif ke folder `timeline.json`, tanpa `..`, jalur mutlak, atau skema URL. |
| `audio` | `fadeMs` (100..300), `ucapanLufs`, `ketatCampur`. |
| `penanda` | Daftar `{ id, pada, label }` (maks 500). |
| `track[]` | `{ id, jenis, butir[] }`; `jenis` = `video`, `overlay`, `teks`, `audio`; opsional `nama`, `aktif` (false = dilewati tetapi tetap divalidasi), `gainDb` (khusus audio). Maks 64 track dan 2000 butir per track. |

Butir (`jenis`) dan track yang menerimanya:

| Butir | Track | Isi utama |
| --- | --- | --- |
| `video` | `video`, `overlay` | `klip` (id di `sumber.json`), `dari`, `waktu`, `audio`, `kreditLayar`, `transisi` (hanya track `video`) |
| `gambar` | `video`, `overlay` | `aset` (gambar, logo, ikon, atau svg), `kenBurns`, `kreditLayar`, `transisi` (hanya track `video`) |
| `warna` | `video`, `overlay` | `warna`, `transisi` (hanya track `video`) |
| `teks` | `teks` | `isi`, `peran` (`judul`, `subjudul`, `isi`, `caption`, `keterangan`, `anotasi`, `kredit`), `gaya` |
| `kredit` | `teks` | `gaya`; teks atribusi diturunkan dari manifest (dirender templat) |
| `audio` | `audio` | `aset` (peran `musik`, `narasi`, atau `efek` diambil dari `aset.json`; peran lain ditolak), `dari`, `gainDb`, `ducking` |

Bidang visual bersama: `tata` (`x`, `y`, `lebar`, `tinggi`, `fit` dalam piksel komposisi), `properti` (keyframe `x`, `y`, `skala`, `rotasi`, `opasitas`; angka tetap atau array `{ pada, nilai, easing? }` minimal dua titik), dan `animasi` (`masuk`, `keluar`, `penekanan`). Bidang apa pun di luar daftar ditolak.

Skema lengkap adalah [`data/skema-timeline.json`](../data/skema-timeline.json) (JSON Schema 2020-12). Pakai sebagai `$schema` agar penyunting memberi saran dan galat; validator membacanya **langsung**, jadi skema dan validator tidak bisa menyimpang.

## Validasi: `bun run timeline periksa`

```bash
bun run timeline periksa templates/timeline-contoh/timeline.json
bun run timeline periksa timeline.json --klip-props .cache/awvd/klip/klip-props.json --ketat
```

| Flag | Fungsi |
| --- | --- |
| `[timeline.json]` | Berkas yang diperiksa (bawaan `timeline.json`). |
| `--klip-props F` | `klip-props.json` hasil `bun run klip`: jumlah frame klip yang **pasti**. Tanpa ini jumlahnya diperkirakan dari `panjang` x fps (atau durasi sumber), dan perkiraan itu diberi peringatan bila `panjang` tidak ada. Render dan CI sebaiknya selalu memberinya. |
| `--ketat` | Peringatan dijadikan galat. |
| `--json` | Keluaran `{ lolos, galat[], peringatan[], ringkasan, turunan }` (galat dan peringatan berupa `{ kode, lok, pesan }`). |
| `--draf` | Gerbang hukum GH yang belum disetujui menjadi peringatan (hasil bukan untuk publikasi), sama dengan `bun run klip --draf`. |

Kode keluar: `0` lolos; **`2`** timeline atau argumen tidak valid (galat skema, galat aturan, manifest cacat, berkas tidak ditemukan, JSON rusak); `1` galat tak terduga. Semua pelanggaran dikumpulkan sekaligus; lokasinya adalah [JSON pointer](https://www.rfc-editor.org/rfc/rfc6901) ke bidang bermasalah:

```text
.cache/awvd/salah/timeline.json: 7 track, 11 butir, 1 transisi, 450 frame @ 30 fps (15.00 s)
  galat [R02] /track/2/butir/0/aset: aset "logo-hantu" tidak tercatat di aset.json (aset[].id)
  galat [R05] /track/0/butir/2/transisi/durasi: transisi.durasi (10) harus sama dengan tumpang tindih dengan "adegan-2" (15 frame; mulai 140, akhir butir sebelumnya 155)
GAGAL: 2 galat
```

Keluaran di atas didapat dari salinan contoh yang sengaja dirusak (perintahnya ada di bagian [Contoh](#contoh)).

Galat skema berkode `SKEMA` dan menghentikan pemeriksaan (aturan lintas-bidang mengandaikan bentuk yang sah). Galat dari manifest yang dirujuk berkode `R02` dengan lokasi nama berkas manifest (misalnya `aset.json`). Validator tidak menulis berkas apa pun; keluaran turunan: rencana audio lewat `audio.mjs` (bagian Rencana audio); `--gabung` belum ada.

### Rujukan manifest nyata

`manifes.aset` dan `manifes.sumber` dimuat sungguhan, bukan ringkasan: `aset.json` lewat `validasiAset` (lisensi, hash, atribusi, resolusi, merek logo, ffprobe audio) dan `sumber.json` lewat `validasiManifest` (lisensi, hash, atribusi) ditambah ffprobe untuk durasi dan ada tidaknya audio tiap sumber yang dirujuk klip. Manifest cacat berarti timeline ditolak (R02). Butir yang merujuk id yang tidak tercatat, berjenis salah (misalnya butir gambar ke aset audio), atau (untuk audio) aset tanpa `audio.peran` ditolak. Butir yang merujuk media tanpa `manifes` yang bersangkutan juga ditolak, karena tidak ada yang bisa diverifikasi.

### Aturan lintas-bidang

Galat (kode keluar 2):

| Kode | Aturan |
| --- | --- |
| R01 | `id` track unik; `id` butir dan penanda unik di seluruh timeline |
| R02 | rujukan `klip`, `aset`, dan `gaya.font` tercatat di manifest dan berjenis yang sesuai; placeholder `[isi]` ditolak; manifest cacat atau `jenisVideo` yang berbeda dari `aset.json` ditolak |
| R03 | `mulai + durasi <= proyek.durasi`; penanda di dalam durasi |
| R04 | dua butir di satu track tidak boleh tumpang tindih kecuali oleh transisi sah; maksimal dua butir di satu titik waktu |
| R05 | `transisi.durasi` sama dengan tumpang tindih dengan butir sebelumnya, tidak melebihi durasi kedua butir, tidak di bawah minimum jenis (`durasiTransisi`), tidak ada di butir pertama, opsi transisi dapat dibangun `transisi.js`, dua jendela transisi satu track tidak bertumpuk |
| R06 | satu transisi aktif per frame di seluruh timeline (id filter SVG `transisi.js` bersifat global) |
| R07 | keyframe: `pada` naik tegas dan kurang dari `durasi`; `easing` dilarang di titik terakhir |
| R08 | `waktu`: kecepatan maksimal 3 desimal; `bekukan` dan `balik` tidak digabung; frame klip yang dibaca (`dari` + offset terbesar) kurang dari jumlah frame klip kecuali `habis` bukan `tolak` |
| R09 | audio klip: bukan `bisu` hanya bila waktu tanpa reverse dan freeze (speed konstan dan ramp boleh; audio diregangkan `atempo`) dan kecepatan dalam jangkauan audio 0,5..4x (konstan maupun tiap potongan ramp; diperiksa `rencanaWaktuAudio` dari `audio.mjs`, pemeriksa yang sama dengan rakit audio) dan klip beraudio; musik sumber kutipan wajib `bisu` (kecuali `musikDibahas`) |
| R10 | audio: narasi tidak dipotong (`dari` 0, `durasi` = `ceil(durasi berkas x fps)`); satu butir musik, mulai di frame 0, tidak membaca melebihi berkas; `ducking` hanya musik; peran `efek` (efek suara, mis. dari `bun run sfx`): tidak dipotong (`dari` 0, `durasi` = `ceil(durasi berkas x fps)`), tanpa `ducking`, boleh bertumpuk dengan apa pun |
| R11 | pemegang suara: dua narasi, narasi dan klip `bergantian`, dan dua klip bersuara tidak boleh tumpang tindih (audio butir keluar berakhir di awal transisi); narasi dan klip `campur` = peringatan W05, galat bila `audio.ketatCampur` |
| R12 | atribusi: sumber CC BY atau aset dengan `atribusiTampil` `akhir` mewajibkan butir `kredit`; `atribusiTampil` `layar` mewajibkan `kreditLayar: true` |
| R13 | logo: lebar tampil efektif (kotak, `fit`, `properti.skala`) tidak di bawah `ukuranMinPx`; `rotasi` dan distorsi dilarang bila `larangan` pedoman merek memuatnya |
| R14 | `Transisi.periksaKilatan` tanpa galat (WCAG 2.3.1; pertahanan berlapis, praktis tak terjangkau karena R06 dan durasi minimum jenis berkilat) |
| R15 | `animasi.masuk.durasi + keluar.durasi <= durasi`; jendela `penekanan` di dalam butir |
| R16 | `kenBurns` tidak bersama `properti.x`/`y`/`skala` |
| R17 | kebijakan kutipan dari durasi tampil (lihat bagian berikutnya), gerbang hukum GH, dan konflik dengan nilai manual di `sumber.json` |
| R18 | elemen terbawa per batas ([bagian di bawah](#elemen-terbawa-per-batas)): `bawa` hanya memuat id yang ada di `elemen` butir sebelumnya dan butir itu sendiri, tidak di butir pertama track, tidak merujuk id yang tak ada di `elemen` butir mana pun, tanpa id ganda; dalam mode `--draf` pelanggaran sisi batas menjadi W10 |

Peringatan (tidak memengaruhi kode keluar kecuali `--ketat`):

| Kode | Arti |
| --- | --- |
| W01 | ukuran teks di bawah minimum `ukuranTeks` untuk perannya (konteks `ponselLanskap`) |
| W02 | kotak teks di luar area aman grafis (EBU R 95) |
| W03 | lebih dari empat butir video tampil bersamaan (ambang belum terukur; beban render naik) |
| W04 | frame akhir tanpa butir visual |
| W05 | narasi di atas klip bermode `campur` |
| W06 | tiga kilatan dalam satu detik (tanpa margin) |
| W07 | jenis transisi diganti oleh `jenisVideo` atau profil (`kurangiGerak`) |
| W08 | jumlah frame klip tidak diketahui (batas pembacaan tidak diperiksa); musik kutipan yang dibahas diperiksa saat rakit audio |
| W09 | peringatan dari manifest dan kebijakan kutipan, diteruskan apa adanya |
| W10 | pelanggaran konsistensi `bawa` (sisi sebelum atau sesudah batas, butir pertama) dalam mode `--draf`, diawali `DRAF:` |
| W11 | elemen yang sama ada di `elemen` kedua sisi batas tetapi tidak tercantum di `bawa` |

Kontras teks terhadap latar belum diperiksa (latar dinamis).

### Pemetaan waktu klip (permil)

Butir `video` punya `dari` (frame klip tempat mulai membaca, bawaan 0) dan `durasi` (frame timeline); frame keluar tidak disimpan, ia diturunkan. Semua aritmetika kecepatan memakai bilangan bulat permil agar tak ada galat floating-point di batas lantai (`Math.floor(100 * 0.29)` bernilai 28, benarnya 29):

- Konstan: `offset(f) = lantai(f x S / 1000)`, `S = permil(kecepatan)`.
- Ramp (`kecepatan` berupa keyframe): `posisi(0) = 0`, `posisi(f+1) = posisi(f) + v(f)`, `offset(f) = lantai(posisi(f) / 1000)`; kecepatan harus > 0 di tiap frame (easing yang overshoot hingga ≤ 0 ditolak).
- Reverse (`balik`): deret maju dibalik, jadi himpunan frame sama dan hanya urutannya berbalik.
- Freeze (`bekukan`): `offset(f) = 0` selama seluruh durasi; tidak digabung dengan `balik`.

Frame klip yang dibaca adalah `dari + offset(f)` dan harus kurang dari jumlah frame klip, kecuali `waktu.habis` adalah `tahan` atau `ulang`. Tabel ramp dihitung per butir dari frame 0 tanpa keadaan antar-frame, sehingga render rentang (`--dari`) atau paralel kelak memberi indeks yang sama. Validator tidak punya rumus sendiri: `petaWaktu` dan batas R08 di `scripts/timeline.mjs` memanggil `petaWaktuKlip` dan `frameSumber` dari `scripts/runtime.js` ([api-runtime.md](api-runtime.md#pemetaan-waktu-klip), KP-052), sehingga bidang `waktu` di skema dan objek `waktu` runtime bermakna sama dan templat render (`scripts/timeline.js`, `opsiKlip`) meneruskan `waktu` dari `timeline.json` ke runtime apa adanya. Perbedaannya hanya penyaringan: skema membatasi `kecepatan` ke 0,1 sampai 10 (runtime menerima sampai 1000), memakai easing bernama dan bezier (runtime juga menerima fungsi), dan R07 menolak keyframe `pada >= durasi` butir (runtime membiarkannya). `scripts/uji-timeline.mjs` (m) menjaga kesetaraan hasilnya.

### Kebijakan kutipan dihitung dari timeline

Timeline adalah sumber tunggal jadwal, jadi untuk sumber yang dalam cakupan kutipan (lisensi `KUTIPAN-WAJAR` atau memuat blok `kutipan`) validator **menurunkan** durasi video (`proyek.durasi / fps`), jendela komentar (butir narasi, serta teks berperan `caption` dan `anotasi`), serta posisi dan panjang tiap kutipan (durasi tampil butir, bukan jendela ekstraksi klip), lalu menjalankan `periksaKutipan` dari `kutipan.mjs` atas hasilnya: batas per klip, per sumber, proporsi terhadap video, komentar aktif, kutipan beruntun, dan isi blok. Gerbang hukum GH dinilai pada `sumber.json` apa adanya (hash mengikat manifest dan memo).

Bidang manual di `sumber.json` (`proyek.durasiVideoDetik`, `proyek.komentar`, `klip[].mulaiVideo`) tidak diperlukan; bila ada dan **bertentangan** dengan timeline, hasilnya galat R17, sehingga dua sumber kebenaran tidak bisa diam-diam berbeda. Catatan: `bun run klip` yang dijalankan sendiri masih menuntut bidang manual itu untuk sumber dalam cakupan kutipan; ia belum menurunkannya dari timeline.

### Elemen terbawa per batas

Video yang satu bagiannya tumbuh dari bagian sebelumnya (logo, judul, atau tokoh yang bertahan melewati potongan) dapat menyatakannya di data, dan validator memeriksa konsistensinya. Ini **validator saja**: tanpa piksel dan tanpa browser (keputusan pemilik, KP-136); templat render mengabaikan kedua bidang, jadi keluaran render tidak berubah.

Dua bidang opsional di butir visual (`video`, `gambar`, `teks`, `warna`, `kredit`; butir `audio` tidak menerimanya):

| Bidang | Arti |
| --- | --- |
| `elemen` | larik id elemen persisten yang tampil di butir ini. Id berpola `^[a-z0-9][a-z0-9-]{0,63}$`, 1 sampai 32 id, unik dalam satu butir. Nama bebas; id hanya dicocokkan antarbutir |
| `bawa` | larik id elemen yang **terbawa dari butir sebelumnya di track yang sama** melewati batas masuk butir ini, baik potong maupun transisi |

`bawa` diletakkan di butir yang **masuk**, sama seperti `transisi`: ia menyatakan satu batas, yaitu batas antara butir ini dan butir sebelumnya di track yang sama (urutan menurut `mulai`). Alasan memilih butir dan bukan `transisi`: potong keras tidak punya objek `transisi`, padahal justru potong yang paling sering membawa elemen. Alasan bukan daftar batas terpisah: tidak ada id batas yang harus dijaga sinkron saat butir dipindah, dipotong, atau disisipkan (penyunting dan `potong-senyap` menyalin bidang butir apa adanya). Pilihan dan alternatifnya dicatat di [KP-142](log-keputusan.md).

Aturan (kode di [tabel aturan](#aturan-lintas-bidang)):

- **R18, sisi batas:** tiap id di `bawa` harus ada di `elemen` butir sebelumnya **dan** di `elemen` butir itu sendiri; pesan menyebut sisi mana yang kurang dan lokasinya berupa jalur kunci (`/track/0/butir/1/bawa/0`). `bawa` di butir pertama track juga galat. Dengan `--draf`, pelanggaran ini menjadi peringatan W10.
- **R18, id tak dikenal:** id di `bawa` yang tidak ada di `elemen` butir mana pun di seluruh timeline selalu galat (salah ketik tidak dilonggarkan oleh `--draf`).
- **R18, ganda:** id ganda dalam satu `elemen` atau satu `bawa` galat.
- **W11 (peringatan, tidak gagal kecuali `--ketat`):** timeline yang memakai `elemen` dan punya batas dengan elemen yang sama di kedua sisi tetapi tidak tercantum di `bawa`; pesan menyebut id-nya. Tujuannya mengingatkan kontinuitas yang mungkin terlupa; abaikan bila memang tidak terbawa.

Timeline tanpa `elemen` dan `bawa` menghasilkan laporan validator yang sama persis seperti sebelumnya (diuji pada ketiga contoh lama). Contoh yang lolos `--ketat` ada di `templates/timeline-contoh/timeline-elemen.json`:

```json
{ "id": "adegan-a", "jenis": "warna", "mulai": 0,   "durasi": 120, "warna": "#0b1220", "elemen": ["logo", "judul"] },
{ "id": "adegan-b", "jenis": "warna", "mulai": 120, "durasi": 120, "warna": "#1e293b", "elemen": ["logo", "subjudul"], "bawa": ["logo"] }
```

```bash
bun run timeline periksa templates/timeline-contoh/timeline-elemen.json --ketat
```

Hubungan dengan alat lain: penyunting pratinjau menyalin butir utuh sehingga `elemen` dan `bawa` bertahan pada pindah, ubah durasi, potong, dan ekspor (butir hasil potong menyalin kedua bidang; batas antarpotongan tetap sah karena kedua sisi memiliki `elemen` yang sama). `potong-senyap` (dan `potong-kata`, yang memakai penerapan yang sama) memperlakukan batas antar-pecahan sebagai potongan di dalam butir yang sama: pecahan pertama mempertahankan `bawa` asli butir (batas masuknya), dan pecahan berikutnya mendapat `bawa` sama dengan `elemen` butir, sehingga hasil penerapan tetap lolos `--ketat` tanpa W11. Pemeriksaan posisi atau ukuran elemen di browser bukan bagian dari fitur ini (itu ranah `bun run cek`).

## Templat render

`templates/timeline/index.html` merender `timeline.json` apa pun (skema 1) menjadi MP4: track `video`, `overlay`, dan `teks` berlapis menurut urutan track (indeks 0 paling bawah), dengan transisi antar butir. Kode dibagi tiga supaya jadwal tidak diduplikasi:

| Bagian | Tugas |
| --- | --- |
| `scripts/timeline.js` (`window.Timeline`) | Murni dan tanpa DOM: `rencana` (indeks butir dan transisi masuk), `keadaan(rencana, frame)` (butir tampil, peran `diam`/`keluar`/`masuk`, gaya lapisan luar), `sifat` (kotak `tata`, keyframe `properti`, animasi masuk, keluar, penekanan, Ken Burns), `opsiKlip`, `teksKredit`, `teksKreditLayar`. Dapat dimuat lewat `require()` untuk uji tanpa browser. |
| `runtime.js` dan `transisi.js` | Sumber tunggal aritmetika: `klipGambar` dengan `waktu`/`dari`/`durasi` (trim, speed, ramp, reverse, freeze), `kenBurns`, `keyframe`, `ukuranTeks`, `kreditKlip`, `kreditAset`; `Transisi.transisi`, `animasi`, `animasiTeks`, `terapkan` dan profil `kurangiGerak`. Tidak ada rumus waktu klip di `timeline.js`. |
| `templates/timeline/index.html` | Menempelkan hasil ke DOM per nomor frame; tidak ada CSS animation atau transition, `Date.now()`, atau `Math.random()`. |

```mermaid
flowchart LR
    TL[timeline.json] --> SI[siapkan.mjs:<br/>klip, periksa --ketat, aset]
    SI --> PR[props.json:<br/>timeline, klip, aset, akarAset]
    PR --> IX[index.html]
    F[nomor frame] --> K[Timeline.keadaan + sifat]
    K --> TR[Transisi.transisi, animasi]
    K --> RT[runtime: klipGambar waktu,<br/>kenBurns, kredit]
    IX --> K
    TR --> D[DOM frame itu]
    RT --> D
```

Pemakaian:

```bash
bun templates/timeline/siapkan.mjs templates/timeline-contoh/timeline.json --out .cache/awvd/timeline
bun scripts/render.mjs templates/timeline/index.html --props-file .cache/awvd/timeline/props.json --out out/timeline.mp4
# rentang atau satu frame (acak-akses, hasil sama dengan render penuh):
bun scripts/render.mjs templates/timeline/index.html --props-file .cache/awvd/timeline/props.json --dari 70 --sampai 95 --out out/transisi.mp4
```

`siapkan.mjs` hanya menjalankan CLI yang ada, berurutan dan berhenti di galat pertama (kode keluar 2): `bun run klip` pada fps timeline, `bun run timeline periksa --klip-props --ketat` (jumlah frame klip pasti; timeline yang ditolak validator tidak pernah sampai ke Chromium), lalu `bun run aset periksa`, dan menulis `props.json` = `{ timeline, klip, aset, akarAset }` (`akarAset` = URL `file://` folder `aset.json`). `--draf` diteruskan ke `klip` dan validator. Tanpa `props.timeline` templat berhenti dengan pesan galat berisi perintah ini; ukuran, fps, dan durasi video diambil dari `proyek` timeline.

Perilaku yang perlu diketahui:

- **Lapisan.** Tiap track visual punya pembungkus (`z-index` = indeks track + 1). Di dalamnya tiap butir punya lapisan luar (diatur transisi: `keluar` di bawah `masuk`, filter SVG, `clip-path`) dan lapisan dalam (kotak `tata`, `properti`, animasi). Overlay dan wadah transisi dipasang pada track yang bertransisi saja; track lain dibersihkan tiap frame.
- **Transisi.** Jendela transisi = tumpang tindih butir (aturan R05), dihitung `Transisi.transisi(frame, { ...transisi, mulai, durasi, profil, jenisVideo })` sama dengan validator, sehingga penggantian jenis oleh `jenisVideo` dan profil (W07) terjadi juga saat render. Butir bertata (kotak lebih kecil dari bingkai) diberi `tembus: true`. `wadah.background` solid dari transisi tertentu menutup track di bawahnya; transisi dipakai di track video terbawah.
- **Klip.** `waktu` dari timeline diteruskan apa adanya (`opsiKlip` menghasilkan `{ waktu, dari, durasi }` untuk `klipGambar`), digambar ke `<canvas>` seperti `klip-tertanam`. `fit` bawaan `cover`.
- **Properti keyframe.** `x`, `y` (translasi px), `skala`, `rotasi` (derajat), `opasitas`; `pada` = frame lokal butir, nilai ditahan sebelum dan sesudah titik ujung. Nilainya dihitung `keyframe` runtime.js (#35, easing per segmen); transform disusun `translate`, `rotate`, `scale`, lalu transform animasi, opasitas dikalikan.
- **Animasi.** `masuk`, `keluar`, dan `penekanan` lewat `Transisi.animasi`; `keluar` dihitung sebagai kebalikan fungsi tampak yang sama pada `durasi - keluar.durasi` (durasi bawaan jenis bila tak ditulis). `masuk.mode` (`huruf`/`kata`) pada butir teks memindahkan animasi masuk ke tiap huruf atau kata lewat `animasiTeks`.
- **Teks dan kredit.** Tanpa `tata`, teks dan kredit memakai area aman grafis (EBU R 95). Ukuran bawaan dari `ukuranTeks` menurut `peran`. `gaya.font` memuat aset font lewat `pasangFont`. Butir `kredit` berisi satu baris TASL lengkap per sumber klip yang dipakai (urutan kemunculan) dan atribusi aset `layar`/`akhir` dari `aset.json`. `kreditLayar: true` menampilkan atribusi ringkas di area aksi selama butir tampil.
- **Profil `kurangiGerak`.** Ditangani `transisi.js` untuk transisi dan animasi (jenis gerak besar menjadi `pudar`). Tambahan di templat: Ken Burns ditahan di `dari` (pola "kamera mati"). `properti` yang ditulis penulis tidak diubah.
- **Determinisme.** `keadaan` dan `sifat` murni dari timeline dan frame (tanpa keadaan antar-frame), diuji tidak bergantung urutan pemanggilan; render rentang diuji dua kali dengan `framemd5` identik (`bun run uji:templat-timeline`).
- **Belum dirender.** Track `audio`, `penanda`, `manifes.konsep`, dan `proyek.judul`. Suara dirakit terpisah oleh `audio.mjs` (bagian Rencana audio) lalu dimasukkan ke video lewat `render.mjs --audio`.

### Rencana audio

Rencana audio diturunkan dari timeline oleh `audio.mjs`, bukan oleh subcommand `timeline`:

```bash
bun run audio -- --timeline timeline.json --klip-props klip-props.json --out campuran.wav [--rencana-keluar rencana-audio.json]
```

Track audio (peran `narasi`, `musik`, dan `efek`, `gainDb` track dan butir, `ducking`) dan `audio.mode` butir video dipetakan ke rencana. Timeline diperiksa penuh lebih dulu seperti `timeline periksa`; satu galat saja berarti tidak ada audio yang dirakit (exit 2). Butir video bersuara dengan speed konstan atau ramp diteruskan ke rencana dan diregangkan dengan `atempo` sinkron dengan `petaWaktuKlip` ([Audio klip ber-speed](video-tertanam-audio.md#audio-klip-ber-speed-atempo)); reverse dan freeze ditolak (R09), dan kecepatan di luar 0,5..4x atau ramp yang tak dapat disinkronkan sudah ditolak R09 sejak `timeline periksa` (A04 tinggal lapis kedua saat rakit). Rincian pemetaan, aturan transisi, kode galat A01-A04, efek suara (offset sampel tepat, tanpa penyamaan ke kenyaringan ucapan, di luar ducking), dan batas (musik sepanjang video, tanpa olah suara) ada di [video-tertanam-audio.md](video-tertanam-audio.md#rencana-dari-timelinejson).

## Alur ujung ke ujung

Dari berkas yang ditulis sampai MP4 bersuara, semuanya lewat CLI yang sudah ada; tiap langkah berhenti dengan kode keluar 2 bila masukannya ditolak, sebelum langkah mahal berikutnya.

```mermaid
flowchart TD
    W[1. tulis timeline.json<br/>+ aset.json, sumber.json] --> P[2. bun run timeline periksa]
    P -->|galat: exit 2| W
    P --> SI[3. siapkan.mjs<br/>klip, periksa --ketat, aset]
    SI --> PR[props.json]
    PR --> R[4. render.mjs<br/>templates/timeline/index.html]
    SI -->|klip/klip-props.json| AU[5. audio.mjs --timeline<br/>campuran.wav]
    W --> AU
    R --> V[video senyap.mp4]
    AU --> M[6. render.mjs --audio<br/>MP4 bersuara]
    PR --> M
```

Perintah berikut dijalankan apa adanya dari akar repo terhadap `templates/timeline-contoh` (keluaran ke `.cache/awvd/`, yang tidak ikut di-commit; ganti jalur sesuai proyek Anda):

```bash
# 1-2. tulis, lalu periksa (cepat, tanpa Chromium)
bun run timeline periksa templates/timeline-contoh/timeline.json

# 3. siapkan: ekstrak klip, periksa --ketat dengan jumlah frame pasti, periksa aset, tulis props.json
bun templates/timeline/siapkan.mjs templates/timeline-contoh/timeline.json --out .cache/awvd/timeline

# 4. (opsional) render video senyap; --dari/--sampai untuk rentang
bun scripts/render.mjs templates/timeline/index.html --props-file .cache/awvd/timeline/props.json --out .cache/awvd/timeline/video.mp4

# 5. rakit suara dari track audio dan audio.mode klip (memakai klip-props hasil langkah 3)
bun run audio -- --timeline templates/timeline-contoh/timeline.json --klip-props .cache/awvd/timeline/klip/klip-props.json --out .cache/awvd/timeline/campuran.wav

# 6. pasang suara: render ulang dengan --audio (--kenyaringan mati karena campuran sudah disamakan levelnya)
bun scripts/render.mjs templates/timeline/index.html --props-file .cache/awvd/timeline/props.json --audio .cache/awvd/timeline/campuran.wav --kenyaringan mati --out .cache/awvd/timeline/video-suara.mp4
```

Hasil pada mesin pengembangan: langkah 1 dan 2 `LOLOS` (7 track, 11 butir, 2 transisi, 450 frame @ 30 fps); langkah 4 menghasilkan 450 frame 1280x720 (15,00 s); langkah 5 menghasilkan `campuran.wav` 15,00 s (720000 sampel, 48 kHz stereo); langkah 6 menghasilkan MP4 h264 dan aac sama-sama 15,00 s. Langkah 4 opsional: ia hanya berguna untuk pratinjau senyap, karena `klip-props.json` untuk langkah 5 berasal dari langkah 3, bukan dari render; bila hanya MP4 akhir yang diinginkan, lewati langkah 4 dan jalankan langkah 6 setelah 5.

Ketentuan yang perlu diingat:

- Timeline tidak memuat jalur media; ia merujuk id di `aset.json` dan `sumber.json` yang dicatat lisensinya ([aset.md](aset.md), [video-tertanam-audio.md](video-tertanam-audio.md)).
- Untuk proyek sendiri, mulai dari `timeline-sederhana.json` (warna, logo, dua teks) dan tambahkan track sedikit demi sedikit sambil menjalankan langkah 2 setiap kali; `$schema` ke `data/skema-timeline.json` memberi saran di penyunting.
- Timeline tanpa klip bersuara dan tanpa track audio tidak butuh langkah 5 dan 6.

## Menyunting secara visual

`bun run penyunting <timeline.json>` membuka penyunting pratinjau lokal ([penyunting.md](penyunting.md)): melihat track dan butir, menggeser scrubber ke frame mana pun dan melihat frame itu persis seperti hasil render, lalu melakukan penyuntingan dasar dan mengekspor. Penyunting adalah pelengkap menulis JSON, bukan penggantinya: ia hanya mengubah `mulai`, `durasi` (dan `dari`, `transisi.durasi` yang menyertainya) serta membagi butir; menambah butir atau track, mengganti media, dan semua bidang lain tetap disunting di JSON.

```mermaid
flowchart TD
    JS[timeline.json] --> PN[bun run penyunting]
    PN --> OP[pindah, ubah durasi, potong<br/>urungkan, ulangi]
    OP --> V{validator timeline.mjs<br/>skema + R01-R18<br/>di tiap perubahan}
    V -->|galat berlokasi| M[panel Masalah<br/>Ekspor nonaktif]
    M --> OP
    V -->|lolos| EX[Ekspor]
    EX --> KE[nama.sunting.json<br/>atau --timpa menimpa sumber]
    KE --> PR[bun run timeline periksa]
    PR --> SI[siapkan, render]
    JS -.sunting tangan.-> PR
```

- **Satu validator.** Penyunting memanggil `periksaTimeline` yang sama dengan `timeline periksa` di proses server; ia tidak punya validator sendiri. Ekspor hanya berhasil bila `lolos` (dengan "Ekspor ketat", peringatan juga dianggap galat), jadi hasilnya lolos `bun run timeline periksa` untuk berkas dan manifest yang sama. Jaminan itu hanya berlaku untuk konteks yang sama: penyunting hanya mengizinkan perubahan pada `butir` di dalam track, sehingga `manifes` dan `proyek` tetap seperti berkas sumber.
- **Sunting longgar, ekspor ketat.** Keadaan antara boleh melanggar aturan (misalnya dua butir tumpang tindih tanpa transisi); galatnya tampil berlokasi (JSON pointer) di panel Masalah dan Ekspor nonaktif sampai diperbaiki atau diurungkan.
- **Transisi ikut disinkronkan** (R05): memindahkan atau mengubah durasi butir menyetel ulang `transisi.durasi` butir yang tumpang tindihnya berubah, dan menghapus `transisi` bila tumpang tindihnya menjadi 0 (diumumkan, dapat diurungkan).
- **Potong terbatas pada butir sederhana**: tidak untuk `audio` dan butir ber-`waktu`, `properti`, `animasi`, atau `kenBurns` (membagi keyframe dan peta waktu belum didukung); butir kedua berid `<id>-b` tanpa `transisi`.
- **Keluaran tidak menimpa sumber** kecuali `--timpa`; penulisan atomik; format sama dengan contoh (indentasi 2, baris baru di akhir). Frame di pratinjau sama piksel demi piksel dengan `render.mjs --still N` dari berkas hasil ekspor (diuji).

## Memotong jeda senyap

`bun run potong-senyap analisis-audio.json --timeline timeline.json --butir ID --out timeline-baru.json` memecah satu butir klip video menurut interval senyap hasil [analisis audio](analisis-audio.md) dan menulis timeline baru yang sudah lolos validator `--ketat` (sumber tidak ditimpa; klip ber-`waktu` ditolak). Rincian dan batasnya ada di [potong-senyap.md](potong-senyap.md).

Kata pengisi ucapan dan kata pilihan dipotong dengan `bun run potong-kata` dari stempel kata `kata.json`, memakai penerapan ke timeline yang sama setelah rencana ditinjau manusia ([potong-kata.md](potong-kata.md)).

## Contoh

[`templates/timeline-contoh/`](../templates/timeline-contoh/), contoh yang juga dirender templat di atas, berisi `timeline.json` (multitrack), `timeline-sederhana.json` (warna, logo, dua teks), `timeline-efek.json` (timeline sederhana ditambah satu efek suara prosedural dari `bun run sfx`), `aset.json`, `sumber.json`, dan media kecil buatan sendiri (catatan di [ASET.md](../templates/timeline-contoh/ASET.md)). `timeline-elemen.json` (dua adegan dengan logo terbawa, lihat [Elemen terbawa per batas](#elemen-terbawa-per-batas)) menyusul. Semua contoh lolos tanpa peringatan:

```bash
bun run timeline periksa templates/timeline-contoh/timeline.json
bun run timeline periksa templates/timeline-contoh/timeline-sederhana.json
bun run timeline periksa templates/timeline-contoh/timeline-efek.json --ketat
bun run audio -- --timeline templates/timeline-contoh/timeline-efek.json --out .cache/awvd/timeline-contoh/efek.wav
# jumlah frame klip yang pasti (ekstraksi dengan ffmpeg, tanpa Chromium):
bun run klip templates/timeline-contoh/sumber.json --fps 30 --out .cache/awvd/timeline-contoh
bun run timeline periksa templates/timeline-contoh/timeline.json --klip-props .cache/awvd/timeline-contoh/klip-props.json
```

Untuk melihat validator menolak timeline (kode keluar 2, keluaran seperti di bagian Validasi), rusak sebuah salinan: id aset logo diganti dan durasi transisi `adegan-3` (butir ketiga track pertama) tidak lagi sama dengan tumpang tindihnya:

```bash
cp -r templates/timeline-contoh .cache/awvd/salah
bun -e 'const f=".cache/awvd/salah/timeline.json",t=JSON.parse(await Bun.file(f).text());t.track[2].butir[0].aset="logo-hantu";t.track[0].butir[2].transisi.durasi=10;await Bun.write(f,JSON.stringify(t,null,2))'
bun run timeline periksa .cache/awvd/salah/timeline.json
```

## Keputusan

Diambil pemilik pada 2026-11-07 setelah riset #30; alasan dan rujukan PR di [log-keputusan.md](log-keputusan.md).

1. **Waktu = frame bilangan bulat pada fps bulat.** Tanpa pembulatan, sama dengan `renderFrame(n)`; fps pecahan (29,97) ditunda ke skema 2.
2. **Transisi = tumpang tindih dua butir di track video**, panjangnya sama dengan `transisi.durasi`; hanya satu transisi aktif per frame.
3. **`timeline.json` = sumber tunggal jadwal.** Rencana audio, mulai klip, durasi, dan kebijakan kutipan diturunkan darinya; audio klip bawaannya bisu (`audio.mode` tidak ditulis = `bisu`).
4. **OpenTimelineIO bukan format asli.** Konverter opsional masuk backlog setelah F6.

Dua pilihan implementasi yang menyertainya: validator ditulis tangan tanpa dependensi dengan skema JSON sebagai kontrak yang dibaca langsung (Ajv akan menambah dependensi runtime dan memberi pesan tak berlokasi), dan bidang tak dikenal ditolak (fail-closed, berbeda dengan OpenTimelineIO yang mengabaikannya) karena bidang yang diabaikan dapat meloloskan atribusi atau lisensi yang tak diperiksa.

## Batasan

- Templat tidak merender audio (rencana dan campuran audio ada di `audio.mjs`, bagian Rencana audio). Helper waktu klip (#33) dipakai validator dan templat; keyframe properti (#35, `keyframe` di `runtime.js`) dipakai templat.
- Templat: hanya `video`, `overlay`, `teks`; satu transisi aktif per frame; `wadah.background` solid dari beberapa transisi menutup track di bawahnya; tanpa pembungkus per track untuk efek antar-track; kecepatan render belum diukur (contoh 450 frame sekitar 18 detik pada mesin pengembangan, bukan patokan).
- fps pecahan, `efek` tingkat butir (efek visual; efek suara sudah ada sebagai peran audio `efek`), rantai transisi, komposisi bersarang, ducking dan fade per butir, pan per efek, serta transisi bersamaan adalah kandidat skema 2.
- `profil` `lansia` dan `anak` ditolak karena menskalakan durasi transisi.
- Musik: satu butir, mulai di frame 0 (`audio.mjs` belum mendukung offset musik). Efek suara: tidak dapat dipotong, dan efek buatan otomatis dari transisi belum ada.
- Angka batas (64 track, 2000 butir per track, 256 keyframe, 500 penanda, 1.000.000 frame, berkas 5 MB, ambang W03) adalah keputusan desain, belum diukur.
- Jumlah frame klip tanpa `--klip-props` adalah perkiraan; ffprobe dibutuhkan untuk manifest berisi video, audio, atau gambar raster.
- Validator memeriksa kelengkapan catatan dan kepatuhan aturan teknis; ia tidak menjamin pemakaian yang sah secara hukum, dan kebijakan kutipan bukan nasihat hukum.
- Penyunting pratinjau ([penyunting.md](penyunting.md)) hanya mengubah posisi dan durasi butir (pindah, ubah durasi, potong); riwayat urungkan tidak bertahan lintas muat ulang halaman dan perubahan yang belum diekspor hilang saat server dihentikan.

## Changelog

### 2026-12-06 - v1.7.1

- Bagian Memotong jeda senyap menunjuk `bun run potong-kata` (potong per kata dan pengisi ucapan dari stempel kata, #169).

### 2026-12-06 - v1.7.0

- Bagian baru Elemen terbawa per batas (F10/06, #174, KP-142): bidang opsional `elemen` dan `bawa` pada butir visual, aturan R18, peringatan W10 dan W11, contoh `timeline-elemen.json`. Pecahan hasil `potong-senyap` membawa `elemen` butirnya (`bawa` = `elemen` pada pecahan kedua dan seterusnya). Timeline tanpa bidang baru tidak berubah.

### 2026-12-06 - v1.6.0

- Menambahkan bagian Memotong jeda senyap: penunjuk ke `bun run potong-senyap` (#152, KP-130).

### 2026-12-06 - v1.5.0

- Peran audio `efek` didukung (#124): R10 tidak lagi menolaknya (hanya wajib tidak dipotong dan tanpa `ducking`), rencana audio turunan memuat `efek[]`, dan contoh `templates/timeline-contoh/timeline-efek.json` memakai efek prosedural dari `bun run sfx`.

### 2026-11-08 - v1.4.0

- Menambahkan bagian Menyunting secara visual (alur penyunting pratinjau, #55): operasi dasar, ekspor yang hanya bila validator lolos, jaminan dan batasnya; batasan penyunting.

### 2026-11-08 - v1.3.1

- Aturan R09 menolak butir bersuara dengan kecepatan di luar 0,5..4x atau ramp yang tak dapat disinkronkan (#84); sebelumnya baru ditolak saat rakit audio (A04). Pemeriksaan memanggil `rencanaWaktuAudio` (satu sumber jangkauan).

### 2026-11-08 - v1.3.0

- Dokumen penutup F2 (#36): bagian Alur ujung ke ujung (diagram dan enam langkah dari menulis sampai MP4 bersuara, dijalankan terhadap `templates/timeline-contoh`), contoh timeline salah yang dapat diulang dengan keluaran nyata, status tidak lagi menyebut dokumen ini sebagai "menyusul", dan catatan `bun run klip` untuk sumber kutipan dikoreksi.

### 2026-11-08 - v1.2.0

- Aturan R09 dilonggarkan: klip bersuara boleh ber-speed konstan atau ramp (audio.mjs meregangkan dengan `atempo` sinkron dengan frame, F3/05, #42); reverse dan freeze tetap R09. Bagian Rencana audio menautkan [Audio klip ber-speed](video-tertanam-audio.md#audio-klip-ber-speed-atempo) dan menyebut A04 untuk kecepatan di luar 0,5..4x.

### 2026-11-08 - v1.1.0

- Templat render generik `templates/timeline/` (issue #32): `scripts/timeline.js` (penjadwal murni), `siapkan.mjs` (perakit props), bagian Templat render, diagram, dan `bun run uji:templat-timeline`; bagian Rencana audio (#34, `bun run audio -- --timeline`); status, alur, dan Batasan diperbarui (keyframe properti #35 dan rencana audio #34 sudah ada; dokumen penutup F2 #36 menyusul).

### 2026-11-07 - v1.0.1

- Pemetaan waktu klip validator memakai `petaWaktuKlip` dan `frameSumber` dari `runtime.js` (issue #33) sebagai sumber tunggal, dengan uji kesetaraan di `scripts/uji-timeline.mjs`; status, bagian Pemetaan waktu klip, dan Batasan tidak lagi menyebut helper runtime sebagai "menyusul".

### 2026-11-07 - v1.0.0

- Dokumen baru: format `timeline.json` skema 1, `bun run timeline periksa`, aturan R01-R17 dan W01-W09, pemetaan waktu klip permil, kebijakan kutipan turunan, contoh `templates/timeline-contoh`, dan keputusan pemilik. Render, rencana audio, dan helper runtime ditandai menyusul.
