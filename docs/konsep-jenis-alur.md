# Konsep: jenis video dan alur produksi

## Metadata

- Version: `v1.4.0`
- Last updated: `2026-12-06`
- Changeset: `Artefak opsional perlakuan.json dan fakta.json: subperintah perlakuan (baru, periksa) dan fakta (periksa), pencocokan angka naskah, field konsep.json perlakuan dan fakta, bagian Perlakuan di brief (#173, KP-141). Sebelumnya: Alur B-roll ringkas (broll-ringkas): tiga gerbang metafora, still, dan render yang dikunci hash, skema visual-spec.json dan subperintah periksa-spec (#153, KP-131).`

Saat mendesain konsep video ada dua pilihan awal: **jenis video** (formal, edukasi, kreatif, promo, dan seterusnya) dan **alur produksi** (dari ringkas sampai formal berjenjang). Keduanya adalah data, bukan kode: [`data/jenis-video.json`](../data/jenis-video.json) memuat 13 jenis beserta presetnya, dan [`data/alur-produksi.json`](../data/alur-produksi.json) memuat 6 alur beserta tahap, gate, RACI, dan artefaknya. `scripts/konsep.mjs` (`bun run konsep`) memakai data itu untuk membuat `konsep.json`, memeriksanya, menulis brief, dan mencatat persetujuan; `bun run periksa --konsep` memakainya sebagai ambang QC. Penyesuaian menurut audiens (ukuran teks, cps, kontras, kepadatan elemen) ada di [`data/audiens.json`](../data/audiens.json) dan dijelaskan di [visual-audiens.md](visual-audiens.md).

```mermaid
flowchart LR
    K[konsep.json<br/>jenis + alur + preset] --> B[brief.md]
    B --> N[naskah dua kolom<br/>props]
    N --> S[storyboard<br/>--still per adegan]
    S --> A[animatic<br/>--skala 0.25 + audio sementara]
    A --> R[rough dan fine cut<br/>--skala 0.5 dan 1]
    R --> P[bun run periksa<br/>--konsep konsep.json]
    P --> G{gate persetujuan<br/>konsep setuju}
    G -->|disetujui| F[final.mp4 + caption.vtt<br/>atribusi.txt + ASET.md]
    G -->|revisi| R
```

Tahap dan gate yang berlaku bergantung pada alur yang dipilih (lihat tabel alur); `konsep.json` mencatat tahap saat ini dan persetujuan tiap gate.

## Subperintah

```text
bun run konsep -- baru --jenis J --alur A --out konsep.json [--judul T] [--audiens P[,P2]] [--timpa]
bun run konsep -- daftar [jenis|alur|audiens [kunci]]
bun run konsep -- periksa konsep.json [--video F]
bun run konsep -- brief konsep.json [--out brief.md]
bun run konsep -- setuju konsep.json --gate G --oleh "Peran" --tanggal YYYY-MM-DD [--berkas F] [--catatan T]
bun run konsep -- periksa-spec visual-spec.json
bun run konsep -- perlakuan baru konsep.json --out perlakuan.json [--timpa]
bun run konsep -- perlakuan periksa perlakuan.json --konsep konsep.json
bun run konsep -- fakta periksa fakta.json [--naskah naskah.json]
bun run konsep -- preset konsep.json
bun run konsep -- sinkron-preset [--periksa] [--keluar F]
```

| Subperintah | Fungsi |
| --- | --- |
| `baru` | Membuat `konsep.json` dari preset: field isian kosong (tujuan, audiens, pesan utama, CTA, ...), pilihan yang terisi dari preset (durasi target, rasio, caption, musik, kenyaringan), dan satu entri `persetujuan` per gate alur. Tanpa `--jenis`/`--alur` mencetak tabel pilihan dan exit `2`. Menolak menimpa berkas yang ada tanpa `--timpa`. Alur di luar rekomendasi jenis diterima dengan catatan. Dengan `--audiens` (satu atau beberapa profil dari `data/audiens.json`, dipisah koma) `audiens.profil` terisi dan `caption.cps` diturunkan ke nilai efektif yang paling ketat (mis. `anak` memberi 13). |
| `daftar` | Tabel 13 jenis (dengan alur yang cocok) dan 6 alur. `daftar jenis promo` atau `daftar alur formal` menampilkan rincian, termasuk tingkat bukti tiap nilai. `daftar audiens` menampilkan lima profil audiens dan `daftar audiens anak` rincian beserta buktinya. |
| `periksa` | Validasi skema: jenis dan alur dikenal, tahap sah, rasio sesuai preset, durasi target tidak melebihi durasi maks, `override` hanya untuk kunci preset yang ada (tipe dan enum dicek, kontras tidak boleh di bawah 4,5:1) dan butuh `overrideAlasan`, `tts-daring` dilarang untuk jenis `internal` atau `kepatuhan.sensitif`, tidak ada pola data pribadi (surel, NIK 16 digit, NIP 18 digit, nomor telepon; nilainya tidak ikut dicetak), serta konsistensi persetujuan. Bila `audiens.profil` ada, isinya harus profil yang dikenal; `caption.cps` di atas batas profil dan `kontrasMin` di bawah kebutuhan profil hanya `PERINGATAN`. Isian inti (judul, tujuan, audiens, pesan utama, CTA; untuk alur instruksional juga `tujuanBelajar`; untuk alur formal juga `kepatuhan.dasarHukum`) hanya peringatan pada tahap pertama dan menjadi galat setelah brief dilewati. `--video F` membandingkan hash SHA-256 video dengan hash gate berhash terakhir. Exit `0` atau `2`. |
| `brief` | Brief Markdown deterministik: ringkasan, tujuan, audiens (beserta profil audiens, penyesuaian efektif, dan konteks `ukuranTeks` bila ada), pesan, struktur adegan, preset terpilih beserta tingkat bukti dan rujukan (nilai yang ditimpa ditandai), aturan teknis, kepatuhan, rencana tahap dengan checklist gate dan RACI, tabel persetujuan, dan kriteria selesai. Kolom kosong ditandai `[isi]`; tidak ada cap waktu. |
| `setuju` | Mencatat persetujuan satu gate. `--tanggal` wajib (tidak memakai jam sistem agar hasilnya deterministik). Gate berhash (`G5` dan `G6` pada alur formal) wajib `--berkas`; yang dicatat adalah SHA-256 berkas itu. Tahap maju ke tahap sesudah gate. Persetujuan ditolak bila konsep belum cukup lengkap untuk tahap berikutnya. Alur `formal` menolak gate di luar urutan; alur lain hanya memberi catatan. Persetujuan yang sudah ada tidak bisa diubah: perubahan sesudah disahkan berarti versi baru dengan pengesahan ulang. |
| `periksa-spec` | Memvalidasi `visual-spec.json` (skema alur `broll-ringkas`, lihat [Alur B-roll ringkas](#alur-b-roll-ringkas)); gagal tertutup, tiap galat berawalan jalur kunci (mis. `gerak[2].elemen: ...`). Exit `0` sah, `2` galat. |
| `perlakuan`, `fakta` | Artefak opsional (bukan gerbang): `perlakuan baru` membuat kerangka, `perlakuan periksa --konsep` dan `fakta periksa [--naskah]` memvalidasi; exit `0` sah, `2` galat. Lihat [Perlakuan dan lembar fakta](#perlakuan-dan-lembar-fakta). |
| `preset` | Mencetak `{ jenis, preset }` berisi preset efektif (preset jenis ditambah `override`) sebagai JSON, untuk disuntikkan ke komposisi lewat `--props-file`. Bila `audiens.profil` terisi, ditambah blok `audiens` (`profil`, `efektif`, `konteksUkuranTeks`). Selalu memuat `profil` (profil gerak transisi, mis. `standar`) dan `transisi` (preset transisi per peran), lihat [Transisi dan gerak](#transisi-dan-gerak). |
| `sinkron-preset` | Menulis `scripts/preset-jenis.js` dari `data/jenis-video.json`; dengan `--periksa` hanya memeriksa dan exit `1` bila salinan basi. |

Contoh alur kerja (data fiktif; hasil lengkapnya ada di [`templates/konsep-contoh/`](../templates/konsep-contoh/)):

```bash
bun run konsep -- baru --jenis panduan --alur instruksional --judul "Mengelola tautan di portal" --out konsep.json
# isi tujuan, audiens, pesanUtama, cta, tujuanBelajar di konsep.json
bun run konsep -- periksa konsep.json
bun run konsep -- brief konsep.json --out brief.md
bun run konsep -- setuju konsep.json --gate GA --oleh PS --tanggal 2026-11-07
bun run periksa out/final.mp4 --konsep konsep.json --subtitle caption.vtt
```

## Isi konsep.json

| Field | Isi |
| --- | --- |
| `versi`, `id`, `judul` | Skema versi `1`; `id` huruf kecil dan tanda hubung; judul bebas. |
| `jenis`, `alur`, `tahap` | Pilihan jenis dan alur, serta id tahap saat ini (`T1`, `T2`, ...; maju otomatis lewat `setuju`). |
| `tujuan`, `tujuanBelajar[]`, `audiens`, `pesanUtama`, `cta`, `nada` | Isian brief. `audiens` berisi `deskripsi`, `bahasa`, `konteksTonton[]`, `tanpaSuara`, dan opsional `profil[]` (`umum`, `remaja`, `anak`, `lansia`, `lowVision`; lihat [visual-audiens.md](visual-audiens.md)). |
| `durasiTarget`, `rasio` | Pilihan proyek (detik; `16:9`, `9:16`, `1:1`, `4:5`, atau `21:9`), divalidasi terhadap preset. |
| `narasi`, `musik`, `kenyaringan`, `caption` | Pilihan proyek yang terisi dari preset. `narasi.mode`: `tanpa`, `tts-lokal`, `tts-daring`, `rekaman`. `caption`: `burnIn`, `cps`, `mode` (`pop-on` atau `sorot-kata`), `bahasa`. `kenyaringan`: `web` atau `siaran`. |
| `kurangiGerak` | Opsional, boolean (bawaan `false`; `baru` menuliskan `false`). `true` memaksa profil gerak `kurangiGerak` pada transisi (lihat [Transisi dan gerak](#transisi-dan-gerak)). |
| `kepatuhan` | `dasarHukum[]`, `izinPotret`, `klaim`, `dataNyata` (harus `false` pada contoh dan templat), `sensitif`. |
| `perlakuan`, `fakta` | Opsional, jalur berkas relatif terhadap folder `konsep.json` ke `perlakuan.json` dan `fakta.json`; `periksa` memvalidasi isinya dan `brief` meringkas perlakuan (lihat [Perlakuan dan lembar fakta](#perlakuan-dan-lembar-fakta)). Tanpa field ini perilaku konsep tidak berubah. |
| `persetujuan[]` | Satu entri per gate: `gate`, `nama`, `peranDiminta`, `status` (`menunggu` atau `disetujui`), `oleh`, `tanggal`, `hash`, `berkas`, `catatan`. |
| `override{}`, `overrideAlasan` | Penimpa nilai preset yang tidak tercakup field di atas (mis. `transisi`, `easing`, `tipografi`, `kontrasMin`, `durasiMaks`). Kunci harus ada di preset; alasan wajib. Preset tidak memaksa, tetapi batas aksesibilitas (kontras minimal 4,5:1) tidak boleh diturunkan. |

## Jenis video

Tabel ringkas kolom inti; seluruh atribut (fps, resolusi, easing, tipografi, palet, kontras minimum, selisih narasi-musik, gaya narasi, kenyaringan, adegan wajib dan umum, kepatuhan) dan rujukannya ada di `data/jenis-video.json` atau lewat `bun run konsep -- daftar jenis <kunci>`.

| Jenis (`kunci`) | Tujuan | Rasio | Target/maks (s) | Detik per adegan | cps | Burn-in | Musik | Alur bawaan (cocok) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Formal (`formal`) | Menyampaikan informasi resmi dengan otoritas. | 16:9 | 90/300 | 10 | 17 | tidak | tidak | `formal` |
| Edukasi (`edukasi`) | Mengubah pengetahuan atau kemampuan. | 16:9 | 240/360 | 12 | 17 | tidak | tidak | `instruksional` |
| Kreatif (`kreatif`) | Membangun emosi dan citra. | 16:9, 21:9 | 60/180 | 4 | 17 | tidak | sedang | `standar` |
| Promo (`promo`) | Mendorong tindakan (kunjungan, daftar, beli). | 16:9, 9:16, 1:1 | 30/60 | 3 | 17 | ya | sedang | `standar` (`ringkas`) |
| Penjelasan produk (`produk`) | Memahamkan cara kerja dan manfaat produk. | 16:9 | 75/120 | 7 | 17 | tidak | rendah | `standar` |
| Panduan atau tutorial (`panduan`) | Memandu penonton menyelesaikan langkah demi langkah. | 16:9 | 150/360 | 10 | 17 | tidak | tidak | `instruksional` |
| Dokumenter (`dokumenter`) | Menceritakan fakta dan konteks. | 16:9 | 300/600 | 7 | 17 | tidak | rendah | `dokumenter` |
| Sosial vertikal (`sosial`) | Menarik perhatian cepat di feed. | 9:16 | 20/60 | 2,5 | 20 | ya | sedang | `ringkas` (`standar`) |
| Laporan data (`data`) | Menyampaikan angka dan temuan. | 16:9 | 90/180 | 10 | 17 | tidak | tidak | `standar` (`formal`) |
| Testimoni atau profil (`testimoni`) | Membangun kepercayaan. | 16:9, 9:16 | 60/120 | 8 | 17 | tidak | rendah | `standar` |
| Layanan masyarakat (`psa`) | Mengubah perilaku atau kesadaran publik. | 16:9, 9:16 | 30/60 | 4 | 17 | ya | rendah | `standar` (`formal`) |
| Internal atau onboarding (`internal`) | Orientasi, kebijakan, dan prosedur. | 16:9 | 180/360 | 12 | 17 | tidak | tidak | `ringkas` (`instruksional`) |
| Acara atau rekap (`acara`) | Mengabadikan acara dan mengundang berikutnya. | 16:9, 9:16 | 75/180 | 3 | 17 | tidak | sedang | `standar` (`ringkas`) |

## Alur produksi

Urutan tahap (pra-produksi, produksi, pasca-produksi, distribusi, evaluasi) dan peta artefak adalah konvensi yang stabil di buku teks produksi dan praktik agensi. Jumlah gate, ronde review, dan penyetuju adalah keputusan desain: tidak ditemukan bukti empiris yang membandingkan alur produksi untuk motion graphics. Artefak dipetakan ke fitur awvd: `konsep.json` + `brief.md`, naskah di `props`, `--still N` per adegan sebagai storyboard, `--skala 0.25`/`0.5` dengan `--dari`/`--sampai` dan `--audio` sementara sebagai animatic dan rough cut, `bun run periksa`, `caption.vtt`, `atribusi.txt`, `templates/<nama>/ASET.md`, dan `sop.json` untuk panduan atau SOP (lihat [sop.md](sop.md)).

| Alur (`kunci`) | Gate (`R` = review, `*` = opsional) | Ronde review | Overhead | Cocok untuk | Tahap |
| --- | --- | --- | --- | --- | --- |
| Ringkas (`ringkas`) | G1, G2 | 1 | rendah | `promo`, `sosial`, `internal`, `acara` | 5 |
| Standar (`standar`) | G1, G2, G3, R1, R2, G4, G5* | 2 | sedang | `kreatif`, `promo`, `produk`, `sosial`, `data`, `testimoni`, `psa`, `acara` | 8 |
| Instruksional (`instruksional`) | GA, GD, GV1, GV2, GV3, GI, GE | 2 | sedang-tinggi | `edukasi`, `panduan`, `internal` | 7 |
| Formal (`formal`) | G1, G2, G3, R1, R2, G4, G5, G6 | 2 | tinggi | `formal`, `data`, `psa` | 10 |
| Dokumenter (`dokumenter`) | G1, G2, R1, R2, G3, G4 | 3 | tinggi | `dokumenter` | 10 |
| B-roll ringkas (`broll-ringkas`) | G1 (metafora), G2 (still), G3 (render), semuanya berhash | 1 | rendah | klip pendek apa pun (tidak ada jenis yang menjadikannya bawaan; pilih dengan `baru --alur broll-ringkas`) | 4 |

Peran RACI memakai kode `PS` (pemilik/sponsor isi), `PM` (produser), `PN` (penulis naskah), `DS` (desainer gerak/operator awvd), `AU` (audio), `AH` (ahli materi), `KP` (kepatuhan/humas), `PJ` (pejabat pengesah), dan `QC`; satu orang boleh memegang beberapa peran. Alur `formal` menolak gate di luar urutan dan mewajibkan hash pada `G5` dan `G6` (versi yang disahkan harus sama dengan video terbit, diperiksa lewat `periksa konsep.json --video`). Pengesahan berjenjang oleh beberapa pejabat belum didukung sebagai beberapa tanda tangan per gate: satu gate mencatat satu penyetuju.

### Alur B-roll ringkas

Alur `broll-ringkas` (#153, KP-131) untuk klip pendek yang tampilannya perlu disepakati secara murah sebelum render penuh. Tiga gerbang berurutan, dari murah ke mahal, masing-masing mengunci berkas yang disetujui dengan SHA-256:

```mermaid
flowchart LR
    S[visual-spec.json<br/>teks] --> G1{G1 Metafora<br/>PS}
    G1 --> P[still.png<br/>gambar diam] --> G2{G2 Still<br/>PS}
    G2 --> V[klip.mp4<br/>render] --> G3{G3 Render<br/>QC}
    G3 --> T[T4 pakai atau unggah]
    G3 -.->|hash spec atau PNG berubah| X[ditolak, kode 2]
```

| Gerbang | Artefak (`setuju --berkas`) | Yang diperiksa sebelum dicatat |
| --- | --- | --- |
| `G1` Metafora | `visual-spec.json` | Lolos skema `visual-spec` (sama dengan `periksa-spec`) |
| `G2` Still | PNG | Tanda berkas PNG; hash spec G1 belum berubah |
| `G3` Render | MP4 | Kotak `ftyp` MP4; hash spec G1 dan PNG G2 belum berubah |

Aturan: (1) `urutanKetat`: G3 sebelum G2 (atau G2 sebelum G1) ditolak dengan exit `2` dan berkas konsep tidak berubah. (2) `rantaiHash`: berkas tiap gerbang harus berada di folder yang sama dengan `konsep.json`; `setuju` pada gerbang berikutnya dan `periksa` memeriksa ulang hash semua gerbang yang sudah disetujui, sehingga mengubah (atau menghapus) spec atau PNG sesudah disetujui menghasilkan galat `hash ... berubah sesudah disetujui` dan gerbang render tidak bisa dicatat; perubahan berarti versi baru dengan persetujuan ulang. (3) Persetujuan tidak dapat diubah dan tanggal datang dari `--tanggal` (tanpa jam sistem), sama dengan alur lain. (4) `periksa konsep.json --video klip.mp4` memverifikasi MP4 terhadap hash G3.

Skema `visual-spec.json` (milik awvd, divalidasi oleh `periksa-spec` dan oleh `setuju --gate G1`; kunci tak dikenal ditolak):

| Kunci | Isi |
| --- | --- |
| `versi` | `1` |
| `id` | huruf kecil, angka, tanda hubung |
| `makna` | pesan yang ingin dikomunikasikan (teks, maks. 300 karakter) |
| `metafora` | `{ gagasan, alasan }`: gambaran visual dan alasan pemilihannya |
| `durasiDetik` | angka positif, maksimal 30 |
| `rasio` | `16:9`, `9:16`, `1:1`, atau `4:5` |
| `elemen` | 1 sampai 12 objek `{ id, jenis, deskripsi }`; `jenis` salah satu `bentuk`, `teks`, `ikon`, `gambar`; `id` unik |
| `gerak` | 1 sampai 24 langkah `{ elemen, aksi, awalDetik, akhirDetik }`; `elemen` merujuk `id` yang ada, `aksi` salah satu `masuk`, `keluar`, `geser`, `skala`, `pudar`, `tahan`, `0 <= awalDetik < akhirDetik <= durasiDetik` |

Contoh fiktif: [`templates/konsep-contoh/visual-spec.json`](../templates/konsep-contoh/visual-spec.json). Alur kerja (tanggal dan peran fiktif):

```bash
bun run konsep -- baru --jenis sosial --alur broll-ringkas --judul "Kunci dan pintu" --out konsep.json
bun run konsep -- periksa-spec visual-spec.json
bun run konsep -- setuju konsep.json --gate G1 --oleh PS --tanggal 2026-12-06 --berkas visual-spec.json
bun run render komposisi.html --still 60 --out still.png     # atau bun run lembar untuk banyak shot
bun run konsep -- setuju konsep.json --gate G2 --oleh PS --tanggal 2026-12-06 --berkas still.png
bun run render komposisi.html --out klip.mp4
bun run periksa klip.mp4 --konsep konsep.json
bun run konsep -- setuju konsep.json --gate G3 --oleh QC --tanggal 2026-12-06 --berkas klip.mp4
```

Pada tahap still, lembar kontak ([lembar-kontak.md](lembar-kontak.md)) dan modul gaya ([gaya-prosedural.md](gaya-prosedural.md)) boleh dipakai sebagai alat; keduanya tidak diwajibkan. Alur ini tidak membuat gambar atau video: semuanya dibuat dengan awvd atau berkas milik sendiri, tanpa model daring.

## Perlakuan dan lembar fakta

Dua artefak **opsional** di samping `konsep.json` (#173, KP-141). Keduanya bukan gerbang: alur dan gerbang yang ada tidak berubah, dan konsep yang tidak merujuknya berperilaku persis seperti sebelumnya (`periksa`, `brief`, dan `preset` menghasilkan keluaran yang sama byte demi byte). Semuanya berjalan lokal, tanpa jaringan dan tanpa jam sistem.

```mermaid
flowchart LR
    K[konsep.json<br/>perlakuan, fakta opsional] -->|periksa| P[perlakuan.json]
    K -->|periksa| F[fakta.json]
    P -->|durasi, cps| V1{valid?}
    F --> V2{valid?}
    N[naskah.json<br/>dibaca saja] -->|angka| M[cocokkan angka]
    F --> M
    V1 -->|ringkasan| B[brief.md]
```

### Perlakuan (`perlakuan.json`)

```bash
bun run konsep -- perlakuan baru konsep.json --out perlakuan.json [--timpa]
bun run konsep -- perlakuan periksa perlakuan.json --konsep konsep.json
```

`perlakuan baru` menulis kerangka deterministik: tiga bidikan berdurasi sama (jumlahnya `durasiTarget`), dua struktur kandidat, dan semua isian `[isi]`; kerangka sengaja gagal `periksa` sampai semua `[isi]` diganti. Contoh terisi (fiktif) ada di `templates/konsep-contoh/perlakuan.json`.

| Field | Isi |
| --- | --- |
| `versi`, `konsepId`, `logline` | `versi` `1`; `konsepId` (opsional) harus sama dengan `id` konsep; logline satu kalimat, wajib. |
| `fps` | Opsional, bilangan bulat 1..120; dasar konversi `durasiFrame` (bawaan: fps preset konsep). |
| `struktur` | `kandidat[]` (minimal dua, masing-masing `id`, `nama`, `ringkasan`), `terpilih` (id salah satu kandidat), dan `alasan` memilih. |
| `bidikan[]` | `id` unik; tepat satu dari `durasiDetik` (angka > 0) atau `durasiFrame` (bilangan bulat > 0); `framing` (`lebar`, `sedang`, `dekat`, `detail`, `atas`, `ekstrem-lebar`); `kamera` (`tetap`, `geser`, `zoom-masuk`, `zoom-keluar`, `ikut`); `teksLayar` opsional; `alasan` wajib; `jeda: true` opsional untuk ruang napas. |
| `isyarat[]` | Opsional: `{ detik, isyarat }` peta isyarat ke detik; detik tidak boleh melewati total durasi. |
| `suara` | Opsional: `narasi`, `musik`, `efek` (teks bebas). |
| `gaya` | Opsional: id gaya (huruf kecil, angka, tanda hubung) atau jalur berkas `gaya-visual.json`. **Hanya format yang dicek**; berkasnya tidak dibaca. |

`periksa` gagal (exit `2`, tiap galat berawalan jalur kunci) bila: total durasi bidikan menyimpang dari `durasiTarget` konsep lebih dari toleransi (yang lebih besar dari 0,5 s dan 2% target); ada bidikan tanpa `alasan`; `teksLayar` terlalu panjang untuk durasi bidikannya; kunci tidak dikenal, id ganda, enum tak sah, struktur tak lengkap, atau ada isian `[isi]`; atau ada pola data pribadi (pemeriksa yang sama dengan konsep). Perlakuan tanpa bidikan `jeda` hanya `PERINGATAN`. Batas baca teks layar memakai `durasiBaca` runtime pada cps yang paling ketat dari preset, profil audiens, dan `caption.cps` konsep; teks `[isi]` dilewati karena ditolak sendiri.

### Lembar fakta (`fakta.json`)

```bash
bun run konsep -- fakta periksa fakta.json [--naskah naskah.json]
```

`fakta.json` adalah array entri: `id` unik, `klaim`, `nilai` (opsional; angka, atau teks berisi tepat satu angka seperti `"45%"` atau `"Rp5.000"`), `satuan` (opsional), `sumber[]` (`judul`, `penerbit`, `url` opsional, `diaksesPada` `YYYY-MM-DD`, `kutipan` opsional), `status` (`terverifikasi`, `perlu-cek`, `ditolak`), dan `catatan` opsional. Gagal bila entri `terverifikasi` tidak punya sumber atau sumbernya tanpa `diaksesPada`, `diaksesPada` bukan tanggal sah, id ganda, `url` tidak berbentuk `http(s)://domain/...`, atau ada pola data pribadi. Entri `perlu-cek` tanpa sumber hanya peringatan. URL **tidak** diverifikasi daring dan tanggal akses datang dari data (bukan jam sistem). Contoh: `templates/konsep-contoh/fakta.json`.

Dengan `--naskah` (skema `naskah.json`, lihat [narasi-caption.md](narasi-caption.md); hanya dibaca), angka di tiap kalimat dicocokkan dengan `nilai` entri:

| Keadaan angka | Hasil |
| --- | --- |
| Tidak ada entri bernilai sama | `PERINGATAN` |
| Cocok dengan entri `terverifikasi` | aman |
| Cocok hanya dengan entri `perlu-cek` | galat |
| Cocok dengan entri `ditolak` | galat |

Normalisasi angka Indonesia: titik pemisah ribuan dan koma desimal (`1.234,5` menjadi 1234,5; `1.234.567` menjadi 1234567), `45%` atau `45 persen` bernilai 45 dengan satuan persen, `Rp5.000` atau `Rp 5.000` bernilai 5000 dengan satuan rupiah. Satuan dibandingkan hanya bila kedua sisi punya satuan (persen atau rupiah). Dari `bacaan` kalimat, angka yang ditulis dengan kata ikut dicocokkan bila mudah (`sembilan puluh persen`, `lima ribu rupiah`, `tiga koma lima persen`).

Batas pencocokan (hasilnya bantuan tinjau, bukan bukti kebenaran):

- Angka pada teks naskah, bukan di layar; mencocokkan angka di layar lewat browser (mis. `bun run cek`) belum ada.
- Angka dekoratif (tahun, nomor urut, "12 tautan contoh") memberi peringatan palsu; abaikan atau masukkan ke lembar fakta.
- Angka dalam kata hanya dari `bacaan`; kata bilangan tunggal tanpa penanda ("satu wadah", "dua langkah") dilewati, begitu pula tanggal, jam, rentang (`5-10`), dan angka yang menempel pada huruf (`G1`, `COVID-19`).
- Titik diikuti tiga digit dibaca pemisah ribuan (`1.500` menjadi 1500); titik lain dibaca desimal (`3.5`).
- Kecocokan hanya pada nilai angka; kemiripan makna klaim tidak dinilai.

### Merujuk dari konsep.json

Field opsional `perlakuan` dan `fakta` berisi jalur berkas relatif terhadap folder `konsep.json`. `periksa konsep.json` lalu ikut memvalidasi berkas itu (galat berawalan `perlakuan:` atau `fakta:`; berkas hilang atau bukan JSON gagal). `brief` menambahkan bagian `## Perlakuan` (logline, struktur terpilih, ringkasan bidikan, dan status validasinya) hanya bila `perlakuan` terisi.

## Tingkat bukti

Setiap atribut preset membawa `bukti.tingkat` dan `bukti.rujukan`:

| Tingkat | Arti |
| --- | --- |
| `bukti` | Berbasis riset empiris atau meta-analisis (mis. batas 6 menit Guo, Kim & Rubin 2014; prinsip koherensi Mayer; gaya percakapan Mayer dkk. 2004 dan Ginns dkk. 2013, yang belum diuji untuk bahasa Indonesia). |
| `standar` | Standar teknis atau teks peraturan (WCAG 2.2, EBU R 128, Perpres 63/2019 Pasal 41, UU 28/2014 Pasal 12). |
| `pedoman-industri` | Pedoman platform atau praktik industri (Netflix Timed Text Style Guide, TikTok for Business, YouTube Help, Wistia); bukan eksperimen, dan sebagian data milik vendor. |
| `keputusan-desain` | Usulan awvd tanpa sumber ilmiah. |

Dari 273 nilai (13 jenis kali 21 atribut) pada 2026-11-07: 171 `keputusan-desain`, 80 `pedoman-industri`, 16 `standar`, dan 6 `bukti`. Jadi sebagian besar preset adalah titik awal yang masuk akal, **bukan** hasil riset: durasi target, tempo adegan, skala tipografi, palet, tingkat musik, selisih narasi-musik, transisi, dan easing per jenis tidak punya bukti kuat (riset warna-emosi dan huruf-emosi hanya menunjukkan efek yang bergantung konteks). Ubahlah lewat `override` dengan alasan bila proyek memerlukan. Rujukan peraturan bukan nasihat hukum: hanya Perpres 63/2019 Pasal 41 dan UU 28/2014 Pasal 12 yang dibaca dari teks peraturan; Etika Pariwara Indonesia, UU 8/1999, dan ketentuan kehumasan hanya dari sumber sekunder, jadi tim kepatuhan wajib memeriksanya. Penyerahan siaran file-based (mis. DPP AS-11 di Inggris, MXF) bukan keluaran awvd; minta spesifikasi stasiun.

## Transisi dan gerak

Pilihan transisi per jenis video ada di modul `scripts/transisi.js` (`Transisi.presetJenisVideo(jenis, peran, audiens)`, lihat [transisi-animasi.md](transisi-animasi.md)), bukan di `data/jenis-video.json`; konsep membacanya langsung sehingga tidak ada salinan kedua yang bisa basi. Atribut `transisi` di data jenis (`pendek`, `sedang`, `panjang`, `sangatPanjang`) tetap token durasi kasar milik runtime dan terpisah dari preset ini. Kedua nilai itu keputusan desain, bukan hasil riset.

`brief` memuat bagian **Transisi dan gerak**: profil gerak beserta sumbernya, status efek berat, dan tabel empat peran (`antarAdegan`, `antarBagian`, `pembuka`, `penutup`) berisi preset, jenis efektif, dan durasi efektif dalam frame pada fps preset. Jenis efektif bisa berbeda dari preset karena profil atau efek berat mati (mis. `dorong` menjadi `pudar` pada `kurangiGerak`), dan itu dicatat di kolom Catatan.

Profil gerak dipilih dengan urutan: (1) `kurangiGerak: true` di `konsep.json` memberi profil `kurangiGerak`; (2) bila tidak, profil audiens paling ketat dari `audiens.profil` menurut tabel di bawah; (3) bila tidak ada profil audiens, bawaan preset jenis (`standar`). `kurangiGerak` menggantikan profil audiens: pengali durasi dan jarak `lansia`/`anak` tidak dipakai bersamanya (`periksa` memberi peringatan), tetapi ukuran teks, cps, dan kontras dari profil audiens tetap berlaku.

| Profil audiens | Profil gerak transisi |
| --- | --- |
| `umum`, `remaja`, `lowVision` | `standar` |
| `anak` | `anak` (durasi 1,25x, intensitas 0,85x) |
| `lansia` | `lansia` (durasi 1,5x, tanpa paralaks, banyak jenis dihindari) |

Pemetaan ini keputusan desain (KP-040). Urutan keketatan bila ada beberapa profil: `lansia` > `anak` > `standar`.

```mermaid
flowchart LR
    K[konsep.json<br/>jenis, audiens.profil,<br/>kurangiGerak] --> P[bun run konsep -- preset]
    P --> J["preset.json<br/>profil + transisi"]
    J -->|render.mjs --props-file| C[komposisi]
    C -->|props.profil| S[Transisi.susunAdegan<br/>profil + jenisVideo]
    T[scripts/transisi.js<br/>presetJenisVideo] --> P
    K --> B[brief.md<br/>Transisi dan gerak]
    T --> B
```

Profil dipilih lewat props, tanpa flag baru di `render.mjs` dan tanpa mengubah kode komposisi yang sudah membaca `props.profil` (galeri `templates/transisi-galeri/` melakukannya):

```bash
bun run konsep -- preset konsep.json > preset.json
bun run render templates/transisi-galeri/index.html --props-file preset.json --out hasil.mp4
```

Keluaran `preset` menambah dua kunci tingkat atas: `profil` (string profil gerak, kunci yang sudah dibaca galeri) dan `transisi` (`{ profil, kurangiGerak, efekBerat, jenisVideo, antarAdegan, antarBagian, pembuka, penutup }`; tiap peran berisi `jenis`, `durasiMs`, dan bila ada `arah` dan `easing`, siap menjadi `transisi` item `susunAdegan`). Kunci `preset.transisi` (token durasi) dan `transisi` tingkat atas (objek preset modul) berbeda. Komposisi yang ingin memakai preset konsep:

```js
const props = JSON.parse(new URLSearchParams(location.search).get("props") || "{}");
const susun = Transisi.susunAdegan(
  [{ durasi: 90 }, { durasi: 90, transisi: props.transisi.antarAdegan }],
  { fps: 30, profil: props.profil, jenisVideo: props.transisi.jenisVideo });
```

## Konflik pedoman: TikTok dan lint caption

Halaman bantuan TikTok for Business menganjurkan teks layar "5-10 kata per detik", sedangkan lint caption awvd (`bun run periksa --subtitle`, Netflix Timed Text Style Guide) membatasi 17-20 karakter per detik (sekitar 3 kata per detik): untuk bahasa Indonesia, Netflix menetapkan subtitle dewasa 17 cps dan anak 13 cps, serta SDH (caption untuk tuli dan sulit dengar) dewasa 20 cps dan anak 17 cps. awvd mempertahankan lint caption untuk **caption ucapan**, dan memperlakukan teks hook TikTok sebagai judul pendek di layar, bukan caption. Karena itu preset `sosial` memakai 20 cps (batas SDH dewasa Netflix Indonesia, lebih longgar dari subtitle dewasa 17), bukan angka TikTok. Keputusan ini perlu dikonfirmasi pemilik ([KP-016](log-keputusan.md)); angka optimum untuk caption burn-in vertikal belum punya bukti. Semua jenis lain memakai subtitle dewasa 17 cps, dan profil audiens `anak` menurunkannya ke 13.

## Preset di komposisi (browser)

Runtime berjalan di browser tanpa `fetch` berkas data, jadi preset disediakan sebagai salinan yang **dihasilkan** dari `data/jenis-video.json`: `scripts/preset-jenis.js` (isinya `window.PRESET_JENIS_DATA`). Muat sebelum memanggil `presetJenis`:

```html
<script src="../../scripts/runtime.js"></script>
<script src="../../scripts/preset-jenis.js"></script>
<script>
  const preset = presetJenis("promo"); // salinan; preset.nilai.durasiMaks, preset.nilai.easing, ...
</script>
```

Berkas itu tidak boleh diedit tangan. Setelah mengubah `data/jenis-video.json`, jalankan `bun run konsep -- sinkron-preset`; `bun run uji` gagal bila salinan basi. Untuk preset efektif dengan `override` konsep, suntikkan lewat props, yang sama deterministiknya: `bun run konsep -- preset konsep.json > preset.json` lalu `bun run render komposisi.html --props-file preset.json --out hasil.mp4` dan baca `ctx.props.preset`. Catatan: mode caption `sorot-kata` (preset `sosial`) baru berupa pilihan di data; belum ada helper runtime yang menyorot kata per kata, sedangkan `pop-on` didukung `captionAktif`.

## Batasan konsep

- Preset adalah bantuan keputusan, bukan standar. Hanya `periksa` yang menegakkan ambang, dan hanya sebagian (lihat [pemeriksaan-mutu.md](pemeriksaan-mutu.md)); `pemeriksaanTambahan` di data (logo, istilah pra-latih, nomor langkah, dan sejenisnya) adalah daftar periksa manual di brief.
- Tidak ada hubungan otomatis antara `konsep.json` dan komposisi selain preset (termasuk profil gerak dan preset transisi) yang disuntikkan lewat props; komposisi yang tidak membaca `props.profil` atau `props.transisi` mengabaikannya.
- Preset transisi per jenis dan pemetaan profil audiens ke profil gerak adalah keputusan desain tanpa riset; `periksa` tidak menilai pilihan transisi, dan tidak ada pemeriksa otomatis bahwa komposisi benar-benar memakai `props.profil`.
- `setuju` mencatat siapa, kapan, dan hash artefak; ia tidak memverifikasi identitas penyetuju (bukan tanda tangan digital). Kunci hash alur `broll-ringkas` mencocokkan berkas di disk dengan hash yang tercatat di `konsep.json`; tidak ada yang mencegah `konsep.json` disunting tangan (gunakan riwayat git untuk itu), dan kesesuaian still dengan spec adalah penilaian manusia di gerbang, bukan pemeriksaan otomatis.
- Alur `broll-ringkas` hanya memeriksa bentuk berkas (PNG, kotak `ftyp` MP4, skema spec); ia tidak menilai isi gambar atau video.
- Perlakuan dan lembar fakta opsional dan tidak menjadi gerbang; `periksa` hanya memeriksa bentuk, durasi, dan batas baca, bukan mutu gagasan atau kebenaran klaim, dan tidak memverifikasi URL. Aturan pencocokan angka dan batasnya ada di [Perlakuan dan lembar fakta](#lembar-fakta-faktajson).
- Data pribadi: `periksa` menyaring pola umum (surel, NIK, NIP, telepon), bukan jaminan; konsep dan brief di repo awvd wajib berdata fiktif.

## Changelog

### 2026-12-06 - v1.4.0

- Bagian baru Perlakuan dan lembar fakta (#173, KP-141): subperintah `perlakuan baru|periksa` dan `fakta periksa [--naskah]`, validator perlakuan (total durasi terhadap target, alasan tiap bidikan, batas baca teks layar), validator lembar fakta, pencocokan angka naskah berformat Indonesia, field opsional `perlakuan` dan `fakta` di `konsep.json`, dan bagian `## Perlakuan` di `brief`. Tanpa gerbang baru; konsep tanpa rujukan tidak berubah.

### 2026-12-06 - v1.3.0

- Alur baru `broll-ringkas` (#153, KP-131): tiga gerbang berurutan G1 metafora (`visual-spec.json`), G2 still (PNG), G3 render (MP4), semuanya berhash dengan kunci rantai (mengubah spec atau PNG sesudah disetujui ditolak), skema `visual-spec.json`, dan subperintah `periksa-spec`. Alur dan gerbang lama tidak berubah. Jumlah alur menjadi 6.

### 2026-11-07 - v1.2.0

- Bagian baru Transisi dan gerak: `brief` menampilkan preset transisi per peran dengan jenis dan durasi efektif, field opsional `kurangiGerak` di `konsep.json` (`baru` menuliskan `false`; `periksa` memeriksa tipenya dan memberi peringatan bila menimpa profil `lansia` atau `anak`), pemetaan `audiens.profil` ke profil gerak, dan keluaran `preset` memuat `profil` dan `transisi` untuk props komposisi. Tanpa flag baru di `render.mjs` (isu #28).

### 2026-11-07 - v1.1.0

- Profil audiens: `daftar audiens`, `baru --audiens`, `audiens.profil` di `konsep.json`, peringatan di `periksa`, penyesuaian di `brief`, dan blok `audiens` di `preset` (data di `data/audiens.json`).
- Batas cps dikoreksi menurut Netflix Indonesia (subtitle dewasa 17 dan anak 13; SDH dewasa 20 dan anak 17); preset `sosial` 20 cps dijelaskan sebagai batas SDH dewasa dan tetap menunggu konfirmasi pemilik. Rujukan "lihat README" di `data/jenis-video.json` diganti rujukan ke dokumen ini.

### 2026-11-07 - v1.0.0

- Dokumen baru, dipindah dari README v1.10.0 (§Konsep: jenis video dan alur produksi); isi dipertahankan, rujukan silang diperbarui.
- Rujukan ke fitur SOP tidak lagi bersyarat ("bila tersedia"); fitur itu sudah ada ([sop.md](sop.md)).
