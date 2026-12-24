# Rig tokoh generik

## Metadata

- Version: `v1.2.0`
- Last updated: `2026-12-24`
- Changeset: `Avatar pemandu bawaan Nusa (scripts/avatar-nusa.js), sinkron bibir (bun run lip-sync), dan templat avatar-nusa (#215, KP-152); pernyataan tanpa maskot dan Batas diperbarui. Sebelumnya: Bagian Templat contoh: templates/tokoh-contoh (tokoh "Bidak" karya asli, F10/03, #171, KP-139) dan uji ringannya; Batas tidak lagi menyebut templat sebagai tugas terpisah. Sebelumnya: Dokumen baru modul scripts/tokoh.js (F10/02, #170, KP-138).`

Referensi modul `scripts/tokoh.js`, yang menyediakan `window.Tokoh`: rig tokoh generik yang menghitung keadaan tokoh (pose tubuh, emosi wajah, antisipasi, *take*, kedip, napas) per nomor frame dari data. Modul dimuat setelah `runtime.js` ([api-runtime.md](api-runtime.md)) dan memakai `easing`, `benihDidih`, `acak`, dan `tahan` dari sana. Aturan determinisme: [arsitektur.md](arsitektur.md#aturan-determinisme).

**Rignya generik.** Modul hanya menyediakan kerangka, data pose dan emosi, serta rumus geraknya, tanpa gambar tokoh. Untuk video yang memakai pemandu, awvd membawa satu avatar bawaan, Nusa ([Avatar bawaan Nusa](#avatar-bawaan-nusa), KP-152). Proyek tetap boleh membawa tokoh sendiri: bagian SVG (badan, lengan, kepala, wajah) digambar proyek lalu dipetakan ke sendi ([Membawa tokoh sendiri](#membawa-tokoh-sendiri)). Rancangan asli repo ini; tidak ada karakter, nama, atau tabel proyek lain yang dipakai. Keputusan di KP-138 dan KP-152.

## Model

```mermaid
flowchart LR
    K[KERANGKA<br/>10 sendi + akar] --> S[susun<br/>transform SVG]
    P[POSE<br/>sudut per sendi] --> U
    E[EMOSI<br/>alis, mata, mulut, badan] --> U
    U[urutan kunci<br/>pada, pose, emosi, transisi] --> D[keadaan frame]
    F[frame] --> D
    KD[kedip + napas<br/>ber-seed] --> D
    KG[kurangiGerak] -.->|tanpa idle, take, antisipasi| D
    D --> S
    D --> W[wajah / gambarWajah<br/>path d]
    S --> G[grup SVG tokoh proyek]
    W --> G
```

- **Kerangka.** `akar` ditambah 10 sendi: `badan`, `kepala`, `lenganAtasKiri`, `lenganBawahKiri`, `lenganAtasKanan`, `lenganBawahKanan`, `kakiKiri`, `betisKiri`, `kakiKanan`, `betisKanan` (`SENDI`, `KERANGKA`). Tiap sendi punya `induk` dan `pivot`.
- **Koordinat.** Origin di pinggul, sumbu y ke bawah, tinggi tokoh sekitar 260 satuan. Pivot dalam koordinat SVG **pose diam**, sehingga grup bersarang `<g transform="rotate(a px py)">` bekerja langsung bila bagian digambar pada pose diam.
- **Kiri dan kanan** adalah sisi layar (x lebih kecil = kiri). **Sudut** dalam derajat apa adanya seperti `rotate` SVG: positif searah jarum jam. Lengan yang menggantung ke bawah berayun keluar bila sudutnya positif untuk lengan kiri dan negatif untuk lengan kanan.
- **Pose** = `{ akar: { x, y }, sudut: { sendi: derajat } }`; sendi yang tak ditulis bernilai 0.
- **Emosi** = `{ alis: { tinggi, sudut, selisih }, mata: { bukaan, pandangX, pandangY }, mulut: { lengkung, bukaan, lebar }, badan: { dy, squash, rot }, antisipasi?, take?, kuatTake? }`; bagian yang tak ditulis memakai nilai netral. Satuan: `tinggi` dan `selisih` alis dalam kelipatan `jangkauanAlis` (bawaan 8 satuan), `sudut` alis dalam derajat (positif = ujung dalam naik: sedih atau cemas; negatif = ujung dalam turun: marah), `bukaan` mata dan mulut 0 sampai 1, `pandangX` dan `pandangY` -1 sampai 1, `lengkung` mulut -1 (cemberut) sampai 1 (senyum), `lebar` mulut kelipatan `lebarMulut`, `dy` satuan, `squash` pecahan skala y (skala x = 1 / skala y, volume tetap), `rot` derajat.

## API

| Fungsi | Isi |
| --- | --- |
| `SENDI`, `KERANGKA`, `POSE`, `EMOSI` | Data bawaan, dibekukan. `POSE` (8): `berdiri`, `melambai`, `menunjuk`, `berpikir`, `bersorak`, `angkatBahu`, `duduk`, `berjalan` (satu fase kontak, bukan siklus). `EMOSI` (12): `netral`, `senang`, `sedih`, `kaget`, `marah`, `bingung`, `takut`, `malu`, `bangga`, `mengantuk`, `geli`, `penasaran`. |
| `keadaan(frame, urutan, opsi)` | Keadaan tokoh di frame itu: `{ frame, akar: { x, y }, sudut: { sendi }, wajah: { alis, mata, mulut }, tubuh: { dy, squash, rot }, kedip, napas, kurangiGerak }`. `urutan` = larik kunci mentah atau hasil `siapkan`. Opsi di bawah tabel. |
| `siapkan(urutan, { pustaka })` | Memvalidasi urutan sekali dan mengembalikan bentuk yang dipakai ulang di `keadaan` (hemat validasi per frame). |
| `kedip(frame, { kunci, fps, selang = 3.6, durasi = 5 })` | Penutupan kelopak 0 sampai 1. Waktu dibagi slot `selang` detik; tiap slot punya satu kedipan berprofil segitiga selama `durasi` frame pada offset acak dari `benihDidih(kunci, nomor slot)`. Hanya bergantung pada `(kunci, frame)`. |
| `napas(frame, { fps, periode = 3.2 })` | Sinus -1 sampai 1 berperiode `periode` detik. |
| `susun(keadaan, { pivot, alas })` | `{ akar, sendi: { nama: "rotate(a px py)" } }`: string `transform` untuk grup akar (translate, rotasi dan squash terhadap `alas`, bawaan telapak kaki `{ x: 0, y: 110 }`) dan tiap sendi. `pivot` mengganti pivot sendi tertentu. |
| `wajah(w, { geom, kedip })` | Path `d` murni: `{ alisKiri, alisKanan, mataKiri, mataKanan, mulut, pupilKiri, pupilKanan }`; pupil berupa `{ x, y, r }` (r 0 bila mata menutup). `kedip` 0 sampai 1 menutup mata. Origin = pusat kepala. |
| `gambarWajah(w, { warna, isiMata, isiMulut, tebal, geom, kedip })` | String `<g>` SVG siap sisip (hanya `g`, `path`, `circle`; warna `#rgb` atau `#rrggbb`). Untuk tokoh sederhana yang tak ingin menggambar wajah sendiri. |
| `cerminkan(pose, { pustaka })` | Pose dicerminkan kiri-kanan (nama sendi Kiri dan Kanan bertukar, sudut dan `akar.x` berganti tanda). Dua kali cermin = semula. |
| `pasang(peta, { dokumen, pivot, geom })`, `terapkan(pegangan, keadaan)` | Helper DOM opsional: `pasang` mencari elemen berdasarkan id, `terapkan` menulis atribut `transform` (akar dan sendi), `d` (path wajah), serta `cx`, `cy`, `r` (pupil). Selain keduanya, semua fungsi murni. |

Opsi `keadaan`:

| Opsi | Bawaan | Arti |
| --- | --- | --- |
| `fps` | wajib | Frame per detik komposisi (untuk kedip dan napas). |
| `kunci` | `"tokoh"` | Kunci seed kedip; beri kunci berbeda tiap tokoh supaya tidak berkedip serempak. |
| `kurangiGerak` atau `profil: "kurangiGerak"` | mati | Lihat [Aksesibilitas](#aksesibilitas). |
| `tahan`, `tahanMulai` | tanpa | Gerak "pada dua": frame efektif ditahan per `tahan` frame (`tahan` runtime). |
| `idle`, `napasPeriode`, `napasDy`, `napasSquash` | `true`, 3.2 detik, 1.2, 0.008 | Napas idle menambah `tubuh.dy` dan `tubuh.squash`. |
| `kedip`, `kedipSelang`, `kedipDurasi` | `true`, 3.6 detik, 5 frame | Kedip ber-seed; hasilnya di `keadaan.kedip` dan diteruskan ke `wajah(..., { kedip })`. |
| `pustaka` | tanpa | `{ pose: { nama: data }, emosi: { nama: data } }` milik proyek; nama sama menimpa bawaan. |

### Urutan kunci

```js
const urutan = [
  { pada: 0, pose: "berdiri", emosi: "netral" },
  { pada: 30, pose: "melambai", emosi: "senang", transisi: { durasi: 12 } },
  { pada: 90, emosi: "kaget", transisi: { durasi: 10, antisipasi: 2, take: 4 } },
  { pada: 140, pose: { sudut: { kepala: 12 } }, emosi: { mulut: { lengkung: -0.4 } } },   // data sebaris
];
const k = Tokoh.keadaan(frame, urutan, { fps: 30, kunci: "pemandu" });
```

- `pada` naik tegas. Tiap kunci menulis `pose`, `emosi`, atau keduanya; keduanya berjalan sebagai dua jalur terpisah. Sebelum kunci pertama sebuah jalur, nilainya nilai kunci pertama itu (tahan); jalur yang tak pernah ditulis memakai `berdiri` dan `netral`.
- `pose` dan `emosi` boleh nama pustaka atau objek sebaris (bagian yang tak ditulis = 0 untuk pose, netral untuk emosi).
- `transisi` (frame): `durasi` (bawaan 10; 0 = langsung), `easing` (nama easing runtime, `[x1, y1, x2, y2]`, atau fungsi; bawaan `masukKeluarCubic`), `antisipasi`, `take`, `kuatAntisipasi` (bawaan 0.12), `kuatTake` (bawaan 0.15). Bila tak ditulis, `antisipasi`, `take`, dan `kuatTake` diambil dari data emosi tujuan (mis. `kaget` punya antisipasi 2 frame dan take 4 frame), dipangkas supaya muat di `durasi`.
- Jendela transisi `[pada, pada + durasi]` terdiri dari **antisipasi** (menarik sedikit berlawanan arah tujuan), fase utama (menuju tujuan dengan easing, sedikit melewatinya bila ada take), dan **take** (menetap dari overshoot). Di luar jendela nilai persis di tujuan dan tidak berubah. `antisipasi + take` harus lebih kecil dari `durasi`.
- Bila kunci berikutnya tiba sebelum jendela selesai, transisi baru mulai dari nilai saat itu (kontinu, tanpa lonjakan).
- Nilai dihitung tanpa status dari urutan, jadi `keadaan(f, ...)` sama untuk `f` yang sama berapa pun urutan pemanggilannya (penting untuk render paralel dan `--blur-gerak`).

## Avatar bawaan Nusa

`scripts/avatar-nusa.js` menyediakan `window.AvatarNusa`: pemandu bawaan untuk video yang memakai avatar (KP-152). Nusa adalah gambar SVG datar karya asli repo ini, bukan orang nyata, tanpa lambang resmi, digambar dari paha ke atas. Modul dimuat setelah `runtime.js` dan `tokoh.js`, dan semua fungsinya murni.

```mermaid
flowchart LR
    N[naskah.json + WAV] --> R[bun run narasi<br/>kata.json, rencana-audio.json]
    R --> L[bun run lip-sync<br/>mouth.json]
    U[urutan kunci<br/>pose, emosi] --> K[AvatarNusa.keadaan]
    L --> K
    K --> G[AvatarNusa.gambar<br/>string SVG]
    O[tampilan, palet] --> G
```

### Cara pakai

```html
<svg width="1280" height="720" viewBox="0 0 1280 720"><g id="nusa" transform="translate(1000 590) scale(0.86)"></g></svg>
<script src="../../scripts/runtime.js"></script>
<script src="../../scripts/tokoh.js"></script>
<script src="../../scripts/avatar-nusa.js"></script>
<script>
  // di render(frame), MOUTH = isi mouth.json yang dikirim lewat props:
  var state = AvatarNusa.keadaan(frame, [
    { pada: 0, pose: "idle", emosi: "friendly" },
    { pada: 30, pose: "wave", emosi: "excited", transisi: { durasi: 14 } },
  ], { fps: 30, mouth: MOUTH, kurangiGerak: props.kurangiGerak === true });
  document.getElementById("nusa").innerHTML = AvatarNusa.gambar(state, { tampilan: props.tampilan });
</script>
```

Titik asal ada di pinggul, sumbu y ke bawah; gambar membentang kira-kira y -605 sampai 320 pada skala 1. Posisi dan ukuran diatur grup luar.

| Fungsi atau data | Isi |
| --- | --- |
| `keadaan(frame, urutan, opsi)` | `Tokoh.keadaan` dengan pose dan emosi Nusa, ditambah `tangan` (`[kiri, kanan]`) dan `mulut` (`{ w, h, smile }`). `opsi` sama dengan `Tokoh.keadaan` ditambah `mouth`; `kunci` bawaan `"nusa"`. |
| `mulutPada(mouth, frame)` | Bentuk mulut di frame itu dari `{ open: 0..100[], shape }`. Tanpa data atau di luar rentang: diam. |
| `gambar(state, { tampilan, palet })` | String SVG (`<defs>` pola seragam dan grup tokoh). |
| `POSES` | `idle`, `explain`, `invite`, `point` (tangan kiri layar ke arah kiri), `wave`, `greet`, `open`. Pose bawaan rig dan `opsi.pustaka` tetap bisa dipakai. |
| `MOODS` | `friendly`, `looking` (mata ke kiri), `excited`. Hanya alis dan mata; mulut mengikuti suara, bukan emosi. |
| `HANDS`, `PIVOT`, `PALETTE` | Tangan tiap pose (`relaxed`, `open`, `point`), titik sendi gambar, dan warna bawaan. |

- `tampilan`: `"hijab"` (bawaan) atau `"rambut"`.
- `palet`: ganti sebagian warna, mis. `{ vest: "#1d4ed8" }`. Kunci: `skin`, `skinShade`, `cheek`, `hair`, `hairLight`, `ink`, `vest`, `vestDark`, `vestLight`, `cream`, `batik`, `batikDark`, `hijab`, `hijabDark`, `hijabInner`, `lanyard`, `card`, `cardLine`, `lip`, `mouth`, `tongue`, `tooth`. Nilai `#rgb` atau `#rrggbb`.
- Tampilan, kunci palet, tangan, atau opsi yang tak dikenal melempar galat berawalan `avatar-nusa.js:`; pose atau emosi tak dikenal ditolak `tokoh.js`.
- Tangan berganti 6 frame setelah kunci pose; dengan `kurangiGerak`, tepat di frame kunci.
- `kurangiGerak`: tanpa napas, kedip, antisipasi, take, dan transisi ([Aksesibilitas](#aksesibilitas)). Mulut tetap mengikuti suara karena itu informasi.

### Sinkron bibir

```bash
bun run narasi naskah.json --out out/narasi
bun run lip-sync out/narasi            # menulis out/narasi/mouth.json
bun run lip-sync out/narasi --audio out/mix.wav --out out/mouth.json
```

`lip-sync` membaca `kata.json` dan WAV segmen di `rencana-audio.json` (atau satu WAV atau mix yang mulai di frame 0 lewat `--audio`), lalu menulis `{ version, fps, open, shape }`, satu nilai per frame. Bukaan mengikuti kenyaringan suara per kalimat; bentuk mengikuti huruf kata (`a i u e o`, `m` untuk m/b/p yang menutup bibir, `f` untuk f/v). `--language en` mengubah cara angka dibaca (bawaan `id`). Ini pendekatan ejaan Indonesia, bukan penyelarasan fonem. Dengan `--audio`, musik di dalam mix ikut menggerakkan mulut, jadi pakai mix narasi saja. Kunci tak dikenal di masukan ditolak; kode keluar 2 untuk argumen atau masukan salah.

### Templat dan penggantian

`templates/avatar-nusa/` (300 frame, 30 fps, 1280x720, data fiktif) memperagakan lima pose, dengan props `kurangiGerak`, `tampilan`, dan opsional `mouth`. Data mulut bawaannya beku di `mouth.js` (dibuat `make-mouth.mjs` dari kurva sintetis), jadi templat jalan tanpa mesin suara dan tidak bersuara ([ASET.md](../templates/avatar-nusa/ASET.md)).

Mengganti Nusa: ubah warna lewat `palet`, atau bawa gambar sendiri menurut [Membawa tokoh sendiri](#membawa-tokoh-sendiri) (rig tidak bergantung pada Nusa). `mouth.json` bisa dipakai tokoh lain: `open` per frame dapat menggerakkan mulutnya sendiri.

## Membawa tokoh sendiri

Langkah untuk proyek (dan untuk templat contoh):

1. **Gambar tokoh pada pose diam** dalam koordinat kerangka (origin di pinggul, y ke bawah). Bagian apa pun boleh dipakai: yang dipetakan hanya sendi yang digerakkan.
2. **Sarangkan grup SVG menurut `KERANGKA`**: `badan` berisi `kepala` dan lengan atas; `lenganAtasX` berisi `lenganBawahX`; `kakiX` berisi `betisX`. `akar` membungkus semuanya, dengan kaki sebagai anak `akar` (bukan `badan`). Beri tiap grup id. Contoh minimal:

   ```html
   <g id="tokoh"><!-- grup akar -->
     <g id="kakiKiri"><path d="…"/><g id="betisKiri"><path d="…"/></g></g>
     <g id="kakiKanan">…</g>
     <g id="badan">
       <path d="…"/><!-- torso -->
       <g id="kepala"><circle cx="0" cy="-160" r="40"/><g transform="translate(0 -160)"><g id="wajah"></g></g></g>
       <g id="lenganAtasKiri"><path d="…"/><g id="lenganBawahKiri"><path d="…"/></g></g>
       <g id="lenganAtasKanan">…</g>
     </g>
   </g>
   ```

3. **Pivot.** Bila titik sendi gambar Anda berbeda dari `KERANGKA` (bahu lebih lebar, kepala lebih tinggi), beri pivot sendiri: `Tokoh.susun(k, { pivot: { kepala: { x: 0, y: -130 } } })` atau di `pasang(peta, { pivot })`. Pivot dalam koordinat gambar pose diam, bukan relatif ke induk.
4. **Wajah.** Pakai `gambarWajah(k.wajah, { kedip: k.kedip, geom })` untuk wajah generik (origin = pusat kepala; `geom` mengatur posisi dan ukuran mata, alis, mulut), atau gambar wajah sendiri dari `wajah(...)` (path `d` dan pupil) atau dari parameter mentah `k.wajah` (mis. mengganti gambar mulut per bukaan).
5. **Terapkan tiap frame**, di `render(frame)`:

   ```js
   const h = Tokoh.pasang({ akar: "tokoh", sendi: { badan: "badan", kepala: "kepala", /* … */ },
     wajah: { alisKiri: "aL", alisKanan: "aR", mataKiri: "mL", mataKanan: "mR", mulut: "mu", pupilKiri: "pL", pupilKanan: "pR" } });
   // di render(frame):
   Tokoh.terapkan(h, Tokoh.keadaan(frame, urutan, { fps: 30, kunci: "pemandu", kurangiGerak: props.kurangiGerak === true }));
   ```

   Tanpa DOM (mis. menghasilkan SVG sebagai string): `susun(k)` memberi string `transform` tiap grup.
6. **Pustaka sendiri.** Pose atau emosi khas tokoh Anda masuk lewat `opsi.pustaka` (nama huruf, angka, `_`, `-`).
7. **Elemen SVG.** Keluaran `gambarWajah` dan `wajah` hanya memakai `g`, `path`, dan `circle` dengan atribut dalam daftar izin `scripts/aset-svg.js`. Bagian tokoh yang Anda gambar sendiri tetap perlu lolos `bun run aset` bila dimasukkan sebagai aset SVG.

## Templat contoh

`templates/tokoh-contoh/` (240 frame, 30 fps, 1280x720) memakai satu tokoh geometris asli, "Bidak": kapsul oranye sebagai badan, kepala bulat, lengan dan kaki berupa garis berujung bulat, dan wajah dari `Tokoh.wajah`. Gambarnya karya asli repo ini ([ASET.md](../templates/tokoh-contoh/ASET.md)), bukan maskot atau tiruan karakter mana pun. Bidak hanya contoh rig; pemandu bawaan untuk video adalah Nusa (KP-152), dan repo proyek boleh membawa tokoh produksinya sendiri.

```mermaid
flowchart LR
    S[SVG Bidak pada pose diam<br/>grup bersarang menurut KERANGKA] --> P[Tokoh.pasang<br/>id grup dan wajah]
    U[urutan 5 kunci<br/>4 pose, 5 emosi] --> K[Tokoh.keadaan per frame]
    K --> T[Tokoh.terapkan]
    P --> T
    T --> F[frame video]
```

- Urutan: berdiri dan netral (frame 0), melambai dan senang (48), berpikir dan bingung (98), kaget pada pose yang sama (148), bersorak dan bangga dengan antisipasi 3 dan take 4 frame (196). Kedip dan napas idle selalu menyala kecuali `kurangiGerak`. Label di bawah tokoh menyebut pose dan emosi yang sedang berlaku.
- Props `kurangiGerak: true` meneruskan opsi yang sama ke `Tokoh.keadaan`: tanpa napas, kedip, antisipasi, dan overshoot; pose dan emosi berganti langsung di frame yang sama.
- Pemetaan: id grup (`tokoh`, `badan`, `kepala`, `lenganAtasKiri`, ..., `betisKanan`) dipetakan satu lawan satu ke sendi `KERANGKA` memakai pivot bawaan (gambar mengikuti titik sendi bawaan, jadi tidak perlu `pivot` sendiri). Wajah: `<g>` di `translate(0 -160)` dalam `kepala` berisi tujuh elemen (`path` alis, mata, mulut dan `circle` pupil) yang ditulis `terapkan`.
- Menggantinya dengan tokoh sendiri: salin templat, ganti isi grup SVG (tetap bersarang menurut [Membawa tokoh sendiri](#membawa-tokoh-sendiri)), sesuaikan `pivot` dan `geom` di `pasang` bila titik sendi berbeda, dan ganti `URUTAN`. Tidak ada perubahan pada `scripts/tokoh.js`.
- Verifikasi: `bun run lint-komposisi templates/tokoh-contoh` dan `bun run cek templates/tokoh-contoh/index.html --sapu` tanpa temuan; uji `bun run uji:tokoh-contoh`.

## Aksesibilitas

`kurangiGerak` (opsi `kurangiGerak: true` atau `profil: "kurangiGerak"`; di templat, props `kurangiGerak`):

- tanpa **napas idle** dan **kedip** (`napas` dan `kedip` bernilai 0);
- tanpa **antisipasi** dan **take/overshoot**;
- semua transisi pose dan emosi menjadi **langsung** (potong ke tujuan tepat di frame `pada`), sehingga konten tetap berganti pada ketukan yang sama.

Pakai `tahan` ("pada dua") secara terpisah dari `kurangiGerak`; ia hanya mengurangi laju gambar, bukan amplitudo. Tokoh yang berlari atau melompat besar, atau berganti pose cepat berulang, tetap perlu dinilai dengan aturan kilatan dan gerak di [aksesibilitas.md](aksesibilitas.md). Ini praktik terbaik, bukan klaim kepatuhan WCAG 2.3.3.

## Validasi dan galat

Semua masukan yang tidak sah melempar galat berawalan `tokoh.js:` (fail-closed): frame atau `fps` bukan angka positif terhingga, `urutan` kosong atau `pada` tidak naik tegas, kunci tanpa `pose` dan `emosi`, nama pose atau emosi tidak dikenal (pesan menyebut nama yang tersedia), kunci objek yang tidak dikenal (sendi, parameter, kunci urutan), nilai bukan angka terhingga atau sudut di luar -360 sampai 360, `durasi`, `antisipasi`, `take` bukan bilangan bulat >= 0 atau `antisipasi + take >= durasi`, `kuatAntisipasi` dan `kuatTake` di luar 0 sampai 1, easing tak dikenal, nama pustaka tidak sah, warna bukan `#rgb`/`#rrggbb`, dan id elemen tidak ada atau tidak sah di `pasang`.

## Uji

`bun run uji:tokoh` (`scripts/uji-tokoh.mjs`, kurang dari 1 detik, ikut `bun run uji`), memakai data kerangka minimal di dalam uji:

- semua pose dan emosi terhingga di setiap frame (idle dan kedip menyala) dan tepat di data pustaka pada akhir jendela transisi;
- **batas lonjakan tertulis**: di luar jendela transisi langkah antar-frame persis 0; di dalam jendela, langkah satu komponen paling banyak 0,8 kali selisih target-ke-target komponen itu (terukur 0,5);
- keluaran identik pada dua kali jalan dan tak bergantung urutan pemanggilan (urutan acak ber-seed), kedip ber-seed per kunci, `tahan`;
- kedip tepat sekali per slot dan berprofil 0..1..0; napas berperiode;
- `kurangiGerak` meniadakan idle, kedip, antisipasi, dan overshoot, dan transisi langsung;
- antisipasi dan take hanya di dalam jendela, kontinu saat kunci memotong transisi;
- validasi masukan fail-closed (daftar di atas);
- pustaka proyek, pivot sendiri, `cerminkan`;
- path wajah, `susun`, dan `gambarWajah` lolos `periksaSvg` dan `bersihkanSvg` tanpa ada yang dibuang;
- helper DOM dengan dokumen tiruan.

`bun run test:avatar-nusa` (`scripts/test-avatar-nusa.mjs`) menguji modul Nusa: mulut, tampilan dan palet, `kurangiGerak`, tak bergantung urutan frame, dan SVG lolos daftar izin. `bun run test:lip-sync` (`scripts/test-lip-sync.mjs`, butuh ffmpeg) menguji bentuk dan bukaan mulut serta CLI. `bun run test:avatar-nusa-template` (`scripts/test-avatar-nusa-template.mjs`, butuh Chromium) menguji templat: `mouth.js` cocok dengan pembuatnya, still identik byte, dan segmen berbeda. Ketiganya ikut `bun run uji`.

`bun run uji:tokoh-contoh` (`scripts/uji-tokoh-contoh.mjs`, sekitar 7 detik, butuh Chromium, ikut `bun run uji`) menguji templat contoh: dua still frame yang sama identik byte, tiap segmen urutan menghasilkan gambar berbeda, idle hidup tanpa dan mati dengan `kurangiGerak`, durasi 240 frame, dan `ASET.md` menyatakan karya asli bertanggal.

## Batas

- Satu avatar bawaan ([Nusa](#avatar-bawaan-nusa)) dan satu tokoh contoh rig ([Templat contoh](#templat-contoh)); tidak ada galeri tokoh.
- Avatar Nusa tampak depan, dari paha ke atas, tanpa kaki; bibirnya pendekatan dari huruf dan kenyaringan, dan belum diuji terhadap penilaian pemirsa.
- Sinkron bibir hanya tersedia untuk mulut Nusa dan data `mouth.json` ([Sinkron bibir](#sinkron-bibir)); rig `Tokoh` sendiri tidak membaca audio, dan `mulut.bukaan` emosi tidak diisi darinya.
- Tidak ada gerak berjalan berlintasan (siklus langkah dan perpindahan di dunia); `berjalan` hanya satu fase kontak yang dapat dipakai sebagai kunci.
- Rig 2D tampak depan dengan sendi berengsel; tidak ada kinematika terbalik, rambut atau kain bersimulasi, atau pembengkokan bagian.
- Overshoot membuat lengan dapat menembus badan sesaat; sesuaikan `kuatTake` atau `take` bila terlihat.
- Biaya render sama dengan komposisi SVG biasa; satu tokoh menambah belasan atribut `transform` per frame.

## Changelog

### 2026-12-24 - v1.2.0

- Bagian baru Avatar bawaan Nusa (API, sinkron bibir, templat, penggantian); pembuka, Templat contoh, Batas, dan Uji diperbarui (#215, KP-152).

### 2026-12-06 - v1.1.0

- Bagian Templat contoh (`templates/tokoh-contoh`, tokoh Bidak, F10/03, #171); bagian Uji memuat `uji:tokoh-contoh`; Batas diperbarui.

### 2026-12-06 - v1.0.0

- Dokumen baru: model kerangka, pose dan emosi, API `window.Tokoh`, urutan kunci dengan antisipasi dan take, membawa tokoh sendiri, `kurangiGerak`, validasi, uji, dan batas.
