# Adaptor Lottie

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-06`
- Changeset: `Dokumen baru (F9/05, #154, KP-132): adaptor opsional scripts/lottie.js (window.Lottie) yang menggambar animasi Lottie lokal per nomor frame lewat lottie-web, pemetaan fps sumber ke fps komposisi, templat lottie-contoh, dan bukti determinisme.`

Referensi adaptor `scripts/lottie.js`, yang menyediakan `window.Lottie`: menggambar animasi Lottie (JSON bodymovin dari After Effects) tepat pada nomor frame komposisi, memakai pustaka [`lottie-web`](https://github.com/airbnb/lottie-web) (MIT) dengan renderer SVG. Adaptor opsional: komposisi yang tidak memuat `scripts/lottie.js` tidak terpengaruh. Batas dan keputusannya ada di [KP-132](log-keputusan.md).

```mermaid
flowchart LR
    F[nomor frame komposisi n] --> P[Lottie.petaFrame<br/>n / fpsKomposisi x kecepatan x fpsSumber]
    P --> G[anim.goToAndStop<br/>frame sumber, true]
    G --> S[SVG di wadah<br/>satu frame, tanpa autoplay]
    J[animasi.json lokal] --> M[Lottie.muat]
    L[node_modules/lottie-web<br/>lottie_svg.min.js] --> M
    M --> G
```

## Memuat adaptor

```html
<script src="../../scripts/runtime.js"></script>
<script src="../../scripts/lottie.js"></script>
<script>
  let siap = null;
  defineVideo({
    width: 1280, height: 720, fps: 24, durationInFrames: 48,
    async render(frame, ctx) {
      if (!siap) siap = Lottie.muat({ wadah: "#lottie", berkas: "animasi.json" });
      const kontrol = await siap;
      kontrol.gambar(frame, { fps: ctx.fps });
    },
  });
</script>
```

`render` boleh `async`: `renderFrame` menunggu janji `render` selesai sebelum frame ditangkap, dan pemanggilan diserialisasi. Muat sekali (`siap` disimpan), lalu panggil `kontrol.gambar` di setiap frame. Contoh lengkap: [`templates/lottie-contoh/`](../templates/lottie-contoh/index.html).

## API

| Fungsi | Keterangan |
| --- | --- |
| `Lottie.muat({ wadah, data \| berkas, pustaka?, aspek? })` | Memuat pustaka dan animasi, lalu mengembalikan janji `kontrol`. `wadah`: elemen atau selector CSS. `data`: objek hasil `JSON.parse` (disalin, data milik pemanggil tidak diubah). `berkas`: URL relatif terhadap dokumen komposisi; hanya `file:` yang diterima. `pustaka`: URL `lottie_svg.min.js` (bawaan dicari otomatis). `aspek`: `preserveAspectRatio` SVG (bawaan `xMidYMid meet`). |
| `kontrol.gambar(frame, { fps, tunda?, kecepatan?, ulang? })` | Menggambar frame komposisi `frame` (sinkron) dan mengembalikan frame sumber yang dipakai. `fps` (fps komposisi; `ctx.fps`) wajib. |
| `kontrol.info` | `{ fps, ip, op, total, lebar, tinggi }` dari berkas animasi (`fr`, `ip`, `op`, `w`, `h`). |
| `kontrol.hancurkan()` | Membuang animasi dari DOM. |
| `Lottie.petaFrame(frame, { fpsKomposisi, fpsSumber, total, tunda?, kecepatan?, ulang? })` | Fungsi murni pemetaan, dipakai `gambar` dan diuji tanpa browser. |
| `Lottie.bacaInfo(data)` | Memvalidasi dan merangkum data Lottie; melempar galat bila bukan Lottie, `op <= ip`, atau `fr <= 0`. |

## Pemetaan fps sumber ke fps komposisi

Animasi Lottie punya fps sendiri (`fr`) yang boleh berbeda dari fps komposisi. Pemetaannya deterministik dan hanya bergantung pada nomor frame:

```
frameSumber = (frame - tunda) / fpsKomposisi x kecepatan x fpsSumber      (relatif titik masuk ip)
```

- **Waktu tetap sama.** Animasi sumber 30 fps selama 60 frame (2 detik) pada komposisi 24 fps berdurasi 48 frame (2 detik): frame komposisi 12 menggambar frame sumber 15. Frame komposisi 1 menggambar frame sumber 1,25.
- **Pecahan dipertahankan.** `lottie-web` menginterpolasi keyframe pada frame sumber pecahan, jadi gerak halus walau fps berbeda. Hasil dibulatkan ke 1e-6 supaya bebas derau titik-mengambang.
- **Akhir animasi.** `op` Lottie eksklusif (seperti After Effects), sehingga frame sumber terakhir yang tampil adalah `total - 1` (`total = op - ip`). Tanpa `ulang`, frame setelah akhir menahan frame terakhir dan frame sebelum `tunda` menahan frame pertama.
- **`ulang: true`** memutar animasi (modulo `total`) mulai dari `tunda`. `kecepatan` harus > 0.
- **`kurangiGerak`.** Adaptor tidak memutuskan sendiri; komposisi yang menghormati profil gerak dapat memanggil `kontrol.gambar(0)` (animasi diam pada frame pertama) atau memilih frame poster saat `ctx.props.kurangiGerak` aktif.

## Determinisme

Jalur render tidak memakai `requestAnimationFrame`, `Date`, timer, `Math.random`, maupun jaringan. `lottie-web` dimuat dengan `autoplay: false` dan `loop: false`; setiap frame hanya `anim.goToAndStop(frameSumber, true)`, sinkron, yang menggambar ulang SVG sepenuhnya dari nomor frame. Bukti ada di `bun run uji:lottie` (di bawah 60 detik, masuk `bun run uji`):

- pemetaan murni dan validasi argumen;
- frame kunci templat (posisi bola, lebar kotak yang berputar 45 derajat) sesuai nilai yang dihitung tangan, termasuk frame yang jatuh di antara dua frame sumber;
- dua still frame yang sama dan dua render MP4 penuh byte-identik (berarti `framemd5` identik);
- md5 PNG sama untuk urutan tangkapan maju, mundur, acak ber-seed, dan sesi baru tanpa pemanasan (pola [uji independensi frame](arsitektur.md));
- `bun run lint-komposisi templates/lottie-contoh` lolos tanpa temuan, dan `scripts/lottie.js` dipindai tanpa pengecualian folder awvd tidak melanggar aturan determinisme.

## Pemuatan berkas lokal dan lint

Renderer memblokir semua jaringan kecuali `file:`, `data:`, `about:`, dan `blob:`; `lottie-web` dan data animasi dimuat dari disk:

- **Data animasi:** `berkas` dibaca dengan `fetch` pada URL `file:` (Chromium diluncurkan dengan `--allow-file-access-from-files`), atau berikan `data` langsung. URL `http:`/`https:` ditolak oleh adaptor sebelum permintaan dibuat.
- **Pustaka:** adaptor menyisipkan `lottie_svg.min.js` (build SVG saja, tanpa canvas dan HTML) dari `scripts/../node_modules/lottie-web/build/player/` bila awvd dipasang berdiri sendiri, atau dari saudaranya `node_modules/lottie-web/...` bila awvd sendiri ada di `node_modules/awvd` repo proyek (bun menaikkan dependensi ke tingkat atas). Opsi `pustaka` menimpa pencarian itu. Bila tidak ada, `Lottie.muat` menolak dengan pesan yang menyebut jalur yang dicoba.
- **Lint.** `lint-komposisi` tidak memindai folder `scripts/` milik awvd, dan pustaka dimuat oleh adaptor (bukan lewat `<script src>` di komposisi), sehingga kode `lottie-web` (yang memuat loop `requestAnimationFrame` untuk pemutaran otomatis yang tidak dipakai di sini) tidak menjadi temuan. Komposisi yang menautkan `lottie.min.js` langsung akan terkena temuan DET dan tidak dianjurkan.
- **Cache segmen.** Permintaan `file:` pustaka dan animasi ikut dilacak `--cache-segmen`, sehingga mengubah berkas animasi membatalkan cache segmen.

## Memakai di repo proyek

Repo proyek memasang awvd lewat `bun add` dikunci ke SHA ([arsitektur.md](arsitektur.md#memakai-awvd-di-repo-proyek)), dan `lottie-web` ikut terpasang sebagai dependensi awvd. Komposisi di repo proyek memuat `../../node_modules/awvd/scripts/lottie.js` setelah `runtime.js`; letakkan `animasi.json` (berlisensi jelas, dicatat di `ASET.md`) di folder komposisi. Bila `lottie-web` tidak terpasang di tempat yang diduga, salin `lottie_svg.min.js` ke folder proyek dan beri opsi `pustaka`.

## Batas

- Hanya renderer SVG, dan hanya berkas lokal. Lottie dari URL jaringan, renderer canvas atau HTML, dan `dotLottie` (`.lottie`) tidak didukung.
- Ekspresi After Effects yang tidak didukung `lottie-web` tidak diatasi adaptor; animasi dengan ekspresi acak (`random`, `time`) tidak dijamin deterministik. Uji sendiri dengan `bun run cek` dan `bun run lembar` sebelum render penuh.
- Lapisan teks dan gambar eksternal (`assets[].p` berupa berkas) bergantung pada font dan berkas lokal yang dimuat `lottie-web`; pakai animasi bentuk murni untuk hasil yang pasti, dan catat font dan gambar di manifest aset.
- Ukuran SVG mengikuti wadah (`width`/`height` CSS pada `svg`); jaga rasio kanvas Lottie dengan `aspek` bila wadah berbeda rasio.

## Lisensi dan aset

`lottie-web` berlisensi MIT (Bodymovin), dicatat di [lisensi-kepatuhan.md](lisensi-kepatuhan.md#pihak-ketiga). Animasi Lottie pihak ketiga (mis. dari pustaka animasi publik) tunduk pada lisensinya masing-masing dan wajib dicatat seperti aset lain ([aset.md](aset.md)); animasi contoh di templat dibuat sendiri.

## Changelog

### 2026-12-06 - v1.0.0

- Dokumen baru: adaptor `scripts/lottie.js` (`window.Lottie`), pemetaan fps sumber ke fps komposisi, templat `templates/lottie-contoh/`, uji `bun run uji:lottie`, pemuatan berkas lokal dan lint (F9/05, #154, KP-132).
