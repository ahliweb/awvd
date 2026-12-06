# Render massal

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru: render massal dari daftar props (bun run render-massal): format daftar, validasi semua butir sebelum render pertama, manifest deterministik, --lanjut, --serentak, opsi yang diteruskan ke render.mjs, batasan (F9/02, #151, KP-129).`

Satu komposisi dengan skema props bertipe ([props-skema.md](props-skema.md)) dapat menghasilkan banyak variasi video. `bun run render-massal` merender satu MP4 per butir daftar props, memvalidasi **semua** butir lebih dulu, dan menulis manifest hasil. Skrip ini hanya mengorkestrasi: tiap MP4 dihasilkan oleh [`render.mjs`](cli.md) yang dipanggil sebagai subproses, sehingga seluruh aturan renderer (determinisme, jaringan diblokir, skema props) tetap berlaku dan keluarannya byte-identik dengan `render.mjs` langsung pada props yang sama. Keputusannya KP-129 di [log-keputusan.md](log-keputusan.md).

## Pemakaian

```bash
bun run render-massal <komposisi.html|URL> --daftar daftar.json --out-dir DIR \
  [--skema-props F] [--lanjut] [--serentak N] \
  [--crf N] [--skala X] [--paralel N] [--cache-segmen [--cache-dir D] [--cache-maks MB]]
```

| Opsi | Arti |
| --- | --- |
| `--daftar F` | Daftar butir (wajib). Larik JSON, atau JSONL bila berkas berakhiran `.jsonl` (satu objek per baris, baris kosong diabaikan). |
| `--out-dir DIR` | Folder keluaran (wajib); dibuat bila belum ada, tetapi hanya setelah semua butir lolos validasi. |
| `--skema-props F` | Skema props; bawaan `props.skema.json` di folder komposisi lokal bila ada (sama dengan `render.mjs`). |
| `--lanjut` | Lewati butir yang MP4-nya ada dan cocok manifest (lihat [Lanjut](#lanjut-setelah-gagal)). |
| `--serentak N` | Jumlah render serentak, 1 sampai 16, bawaan 1. Tiap render tetap memakai pekerja `--paralel` sendiri. |
| `--crf N`, `--skala X`, `--paralel N`, `--cache-segmen`, `--cache-dir D`, `--cache-maks MB` | Diteruskan apa adanya ke `render.mjs` ([cli.md](cli.md#flag)); hanya `--crf` dan `--skala` yang memengaruhi byte keluaran. |

Opsi `render.mjs` lain (`--audio`, `--subtitle`, `--dari`, `--still`, dan seterusnya) sengaja tidak diteruskan: satu daftar berarti satu perlakuan yang sama untuk semua butir, dan audio atau subtitle per butir belum didukung.

## Format daftar

```json
[
  { "id": "promo-a", "props": { "judul": "Satu", "lebar": 20 } },
  { "id": "promo-b", "props": { "judul": "Dua" } }
]
```

- Tiap butir tepat berkunci `id` dan `props`; kunci lain ditolak.
- `id` unik (huruf besar dan kecil dianggap sama, karena sebagian sistem berkas tidak membedakannya) dan aman sebagai nama berkas: `^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$`, tidak berakhir titik, dan bukan `manifest`. `../x`, `a/b`, teks kosong, dan sebagainya ditolak.
- `props` adalah objek JSON. Bila ada skema, props divalidasi dan diberi nilai bawaan seperti `render.mjs` (jenis, batas, kunci tak dikenal ditolak).

## Validasi sebelum render

```mermaid
flowchart TD
    D[Baca daftar] --> V[Periksa semua butir:<br/>bentuk, id, props terhadap skema]
    V -->|ada galat| X[Kode keluar 2, daftar galat<br/>butir i kunci, tanpa folder dan MP4]
    V -->|semua sah| M[Buat out-dir, hitung kunci butir]
    M --> L{--lanjut dan<br/>cocok manifest?}
    L -->|ya| S[Lewati butir]
    L -->|tidak| R[render.mjs sebagai subproses<br/>ke berkas sementara, lalu ganti nama]
    R --> W[Perbarui manifest.json]
    S --> W
```

Satu galat di butir mana pun menggagalkan seluruh batch dengan kode keluar `2`; tidak ada subproses render yang dijalankan, tidak ada MP4, dan tidak ada manifest. Jalur galat berbentuk `butir[i].kunci` (indeks mulai 0), mis. `butir[1].lebar: ...` atau `butir[2].id: "a" ganda ...`.

## Keluaran dan manifest

`DIR/<id>.mp4` per butir dan `DIR/manifest.json`:

```json
{
  "versi": 1,
  "butir": [
    { "id": "promo-a", "berkas": "promo-a.mp4", "sha256": "…", "kunci": "…", "status": "selesai" }
  ]
}
```

- Urut menurut `id` (bukan urutan masukan), tanpa waktu, tanpa jalur mutlak; dua jalan dengan masukan setara menghasilkan manifest identik byte.
- `status`: `selesai`, `gagal` (`sha256` `null`), atau `tertunda` (hanya selama batch berjalan).
- `kunci` = sha256 dari JSON kanonik `{ props setelah bawaan skema, --crf, --skala, sha256 isi komposisi }` (untuk komposisi URL: sha256 teks URL). Ia berubah bila props efektif, parameter encode, atau isi komposisi berubah; urutan kunci props tidak memengaruhinya.
- Manifest ditulis atomik setelah tiap butir selesai, sehingga batch yang terhenti tetap meninggalkan keadaan yang bisa dilanjutkan.
- Render berjalan ke `DIR/.<id>.tmp.mp4` lalu diganti nama; butir gagal tidak meninggalkan berkas sementara maupun MP4 setengah jadi (MP4 lama butir itu dihapus karena tak lagi cocok).

## Lanjut setelah gagal

Dengan `--lanjut`, butir dilewati hanya bila **semuanya** terpenuhi: entri manifest berstatus `selesai`, `kunci` sama dengan kunci butir sekarang, `DIR/<id>.mp4` ada, dan sha256 berkasnya sama dengan manifest. MP4 yang hilang, rusak, atau props yang berubah dirender ulang; butir `gagal` dicoba lagi. Manifest rusak atau tak ada berarti tidak ada yang dilewati. Tanpa `--lanjut`, semua butir dirender ulang.

## Kode keluar

| Kode | Arti |
| --- | --- |
| `0` | Semua butir selesai (termasuk yang dilewati). |
| `1` | Satu butir atau lebih gagal render; butir lain tetap jadi dan tercatat di manifest. Stderr memuat delapan baris terakhir keluaran subproses yang gagal. |
| `2` | Masukan tidak sah (argumen, daftar, skema, props, id); tidak ada yang dirender. |

## Render serentak

Bawaan satu render pada satu waktu. `--serentak N` menjalankan hingga N subproses `render.mjs`; tiap subproses memakai pekerja Chromium `--paralel` sendiri, jadi beban total sekitar `N x paralel` (di mesin kerja pemilik, batasi sesuai standar CI lokal). Skrip hanya menyimpan dan menunggu subproses miliknya sendiri; bila terhenti oleh galat tak terduga ia menghentikan subproses itu saja. Keluaran tidak bergantung pada N: berkas dan manifest sama untuk N berapa pun.

## Batasan

- Hanya satu komposisi per batch; satu perlakuan encode untuk semua butir.
- Audio, subtitle, dan rentang frame per butir belum didukung.
- Tidak ada antrean jarak jauh atau render cloud; semuanya lokal.
- `--cache-segmen` ikut dipakai tiap subproses tetapi tidak memengaruhi byte keluaran.
- Komposisi URL: isinya di luar kendali, sehingga `kunci` hanya mencerminkan URL-nya.

## Uji

`scripts/uji-render-massal.mjs` (`bun run uji:render-massal`, ikut `bun run uji`, sekitar 25 detik, komposisi 160x90 dengan 20 frame): tiga butir menghasilkan tiga MP4 byte-identik dengan `render.mjs` langsung dan manifest berurut id dengan sha256 cocok; butir tak sah menurut skema keluar `2` dengan jalur `butir[i].kunci` tanpa folder, MP4, atau manifest; id ganda atau tak aman, kunci tak dikenal, daftar kosong, dan argumen salah ditolak; `--lanjut` tidak merender ulang butir yang cocok (mtime tetap) dan memulihkan yang hilang, rusak, atau berubah props; manifest identik antar-jalan, untuk urutan masukan terbalik, dan untuk JSONL dengan `--serentak 2`; butir gagal render menghasilkan kode `1` dengan butir lain tetap jadi.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: render massal dari daftar props (F9/02, #151, KP-129): format daftar, validasi semua butir sebelum render pertama, manifest deterministik, `--lanjut`, `--serentak`, opsi yang diteruskan, kode keluar, dan batasan.
