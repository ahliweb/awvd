# Citra render referensi (Docker)

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru (F9/06, #155, KP-133): Dockerfile render referensi terpin (basis Ubuntu 24.04 dengan digest, Bun, ffmpeg/libx264, Chromium headless shell, font OFL), pemakaian, workflow pembuktian, lisensi, batasan.`

`Dockerfile` di akar repo membangun lingkungan render yang sama untuk siapa pun yang menjalankannya. Keluaran awvd byte-identik di satu mesin, tetapi versi Chromium, ffmpeg/libx264, dan font sistem berbeda antar-mesin dan semuanya masuk kunci cache segmen ([cli.md](cli.md#cache-segmen)). Citra ini menetapkan semuanya. Ini bukan mekanisme wajib: renderer tetap berjalan langsung di mesin biasa, dan tidak ada perubahan perilaku di luar kontainer.

```mermaid
flowchart LR
    D[Dockerfile + digest basis] --> B[docker build]
    B --> C[Citra awvd-referensi]
    C --> R1[docker run: render 1]
    C --> R2[docker run: render 2]
    R1 --> M{md5 MP4 sama?}
    R2 --> M
    M -->|Ya| OK[Workflow docker: sukses]
    M -->|Tidak| G[Workflow gagal]
```

## Isi citra dan versi terpin

| Komponen | Pin | Catatan |
| --- | --- | --- |
| Basis | `ubuntu:24.04@sha256:168a88cc...c391` (digest indeks multi-arsitektur, 2026-12-06) | Digest, bukan tag bergerak. |
| Bun | `1.4.5` (sama dengan `.github/workflows/uji.yml`), zip rilis resmi diverifikasi sha256 | Dipasang di `/usr/local/bin`. |
| ffmpeg | `7:6.1.1-3ubuntu5` (paket Ubuntu noble) | Pustaka ffmpeg mengikuti versi sumber yang sama. |
| libx264 | `libx264-164` `2:0.164.3108+git31e19f9-1` | Pembuat aliran H.264; versinya ikut kunci cache segmen. |
| Chromium | Chromium headless shell dari `bunx playwright-core install chromium-headless-shell`, versi mengikuti `playwright-core` `1.65.0` di `package.json` dan `bun.lock` | Pada pembuktian 2026-12-06: Chrome for Testing 158.0.8127.18. Disimpan di `/opt/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`), ditemukan `scripts/browser.js`. |
| Font | `fonts-noto-core` `20201225-2` dan `fonts-dejavu-core` `2.37-8` | Lihat Lisensi. Hanya dua paket font ini yang dipasang. |
| Lingkungan | `LANG=LC_ALL=C.UTF-8`, `TZ=UTC` | Ikut kunci cache segmen. |
| Pengguna | `ubuntu` (uid 1000), bukan root; folder kerja `/kerja` | Tanpa secret di citra. |

Pustaka sistem yang dibutuhkan Chromium (`libnss3`, `libgbm1`, `libasound2t64`, dan sejenisnya, daftar lengkap di `Dockerfile`) dipasang tanpa pin versi karena tidak menentukan piksel; pembaruan keamanannya diikuti. Pemasangannya manual, bukan `playwright install --with-deps`, supaya tidak menarik paket font berlisensi campuran.

## Pemakaian

Bangun sekali (di mesin Anda sendiri; repo ini tidak membangun atau menjalankannya di mesin kerja pemilik, lihat Batasan):

```bash
docker build -t awvd-referensi .
```

Render dengan folder kerja ter-mount. Keluaran ditulis lewat `/kerja`, yang di-mount dari folder proyek Anda. Pengguna di dalam citra uid 1000, jadi folder tujuan harus dapat ditulisi uid itu (mis. `chmod a+rwx hasil`, atau `--user "$(id -u):$(id -g)"`):

```bash
mkdir -p hasil && chmod a+rwx hasil
docker run --rm -v "$PWD:/kerja" awvd-referensi \
  /kerja/komposisi/index.html --out /kerja/hasil/video.mp4
```

`ENTRYPOINT` adalah `bun /app/scripts/render.mjs`, sehingga semua argumen setelah nama citra adalah flag [cli.md](cli.md) biasa. Contoh bawaan citra (berdata fiktif): `/app/templates/contoh-dasar/index.html`. Citra hanya memuat `scripts/`, `templates/`, dan `data/`; komposisi proyek Anda masuk lewat mount. Komposisi berkas aset lokal yang berada di bawah folder yang di-mount tetap terbaca (`file:`); jaringan tetap diblokir renderer.

Perintah lain (`periksa`, `cek`, `klip`, dan seterusnya) dapat dijalankan dengan `--entrypoint`, mis. `docker run --rm --entrypoint bun -v "$PWD:/kerja" awvd-referensi /app/scripts/periksa.mjs /kerja/hasil/video.mp4`.

## Pembuktian di CI

Workflow [`.github/workflows/docker.yml`](../.github/workflows/docker.yml) (`workflow_dispatch` dan PR yang mengubah `Dockerfile`, `.dockerignore`, workflow itu sendiri, `package.json`, atau `bun.lock`) di runner GitHub:

1. membangun citra;
2. mencetak ke log versi Bun, ffmpeg, libx264, Chromium, `playwright-core`, paket font, jumlah keluarga font, `TZ` dan `LANG`, serta pengguna;
3. menjalankan dua kontainer terpisah yang masing-masing merender `templates/contoh-dasar` frame 0 sampai 29;
4. membandingkan md5 kedua MP4 dan gagal bila berbeda;
5. mengunggah kedua MP4 sebagai artefak sementara (tiga hari; MP4 tidak pernah di-commit).

Workflow ini **bukan check wajib merge** dan tidak mengubah `uji.yml`, branch protection, atau setelan code scanning. Yang dibuktikan hanya determinisme dua render di citra yang sama pada satu jenis runner pada hari pembuktian.

## Memperbarui pin

Ubah satu hal pada satu waktu, lalu biarkan workflow memverifikasi: digest basis (ambil dari registri), `ARG` versi paket apt (cek versi yang tersedia di arsip), versi Bun (samakan dengan `uji.yml` dan ambil sha256 dari `SHASUMS256.txt` rilisnya), atau `playwright-core` (lewat `package.json` dan `bun.lock`). Versi paket apt lama dapat hilang dari arsip Ubuntu setelah digantikan pembaruan keamanan; build lalu gagal dengan pesan versi tak ditemukan, dan itu sinyal untuk memperbarui pin secara sadar. Perubahan pin mengubah byte MP4 yang dihasilkan dan kunci cache segmen.

## Lisensi

Detail lisensi pihak ketiga citra ini dicatat di sini; matriks umum ada di [lisensi-kepatuhan.md](lisensi-kepatuhan.md).

| Komponen | Lisensi |
| --- | --- |
| Citra basis Ubuntu 24.04 | Campuran lisensi paket distro (masing-masing berkas hak cipta di `/usr/share/doc/<paket>/copyright` di dalam citra); merek Ubuntu milik Canonical |
| Noto (`fonts-noto-core`) | SIL Open Font License 1.1 (OFL-1.1) |
| DejaVu (`fonts-dejavu-core`) | Bitstream Vera Fonts License dengan perubahan DejaVu di domain publik; permisif, mengizinkan penyebaran dan pemakaian di dokumen dan video |
| ffmpeg (paket Ubuntu) | Dibangun dengan `--enable-gpl --enable-libx264`, sehingga biner ffmpeg yang dipasang berlisensi **GPL**. awvd tidak menyertakan atau menautkan ffmpeg; ia hanya memanggilnya sebagai proses terpisah, sama seperti ffmpeg sistem. Orang yang **menyebarkan citra ini** ikut menyebarkan biner GPL dan wajib memenuhi kewajiban GPL (menyediakan kode sumber paketnya) |
| libx264 | GPL-2.0-atau-lebih-baru |
| Chromium headless shell (Chrome for Testing lewat Playwright) | BSD-3-Clause untuk Chromium dan komponen pihak ketiganya (berkas `LICENSE` ada di folder browser); biner Chrome for Testing diunduh dari CDN Playwright |
| Bun | MIT (dengan komponen pihak ketiga seperti JavaScriptCore berlisensi LGPL, lihat lisensi rilisnya) |
| `playwright-core` | Apache-2.0 |

Font pada daftar ini hanya dipakai untuk merender teks di video dan tidak ikut tertanam sebagai berkas font di MP4. Komposisi yang memuat font sendiri tetap tunduk pada lisensi font itu ([aset.md](aset.md)).

## Batasan

- **Kontainer tidak identik dengan luar kontainer.** MP4 dari citra ini tidak dijamin sama dengan MP4 dari mesin lain di luar kontainer (versi Chromium, ffmpeg, dan font bisa berbeda). Kesamaan hanya diharapkan antar-kontainer dari citra yang sama.
- **Bukti terbatas.** Determinisme dibuktikan pada `contoh-dasar` frame 0 sampai 29, dua render, satu jenis runner (x86-64, GPU tidak ada, render perangkat lunak). Komposisi lain, mesin dengan CPU yang berbeda, host ARM, dan GPU belum diuji; citra hanya untuk linux/amd64 (zip Bun dan Chromium x64).
- **Digest bergantung registri.** `FROM` memakai digest indeks tag `24.04` per 2026-12-06; paket apt lama dapat hilang dari arsip (lihat Memperbarui pin).
- **Pustaka sistem Chromium tidak dipin** (lihat atas); itu tidak diharapkan memengaruhi piksel tetapi belum dibuktikan terpisah.
- **Tidak ada publikasi.** Citra tidak dikirim ke registri mana pun; tiap pengguna membangunnya sendiri. Render awan dan penggantian CI utama di luar cakupan.
- **Dibangun dan dijalankan hanya di CI.** Repo ini tidak membangun atau menjalankan kontainer di mesin kerja pemilik (batas CI di mesin kerja); satu-satunya bukti yang ada berasal dari run workflow Docker.
- Pengguna uid 1000: mount yang tidak dapat ditulisi uid itu membuat render gagal menulis keluaran.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: citra render referensi (F9/06, #155, KP-133).
