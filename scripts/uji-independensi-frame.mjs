#!/usr/bin/env bun
/**
 * uji-independensi-frame.mjs — piksel sebuah frame tidak boleh bergantung pada riwayat tangkapan.
 *
 * Himpunan frame dari `contoh-dasar` dan `transisi-galeri` (termasuk 245-246 dan frame lain yang pernah
 * berbeda sebelum raster parsial dimatikan, KP-116) ditangkap lewat `bukaSesi` (jalur kode yang sama
 * dengan render.mjs) dalam urutan berbeda; md5 PNG setiap frame harus sama dengan referensi:
 *   (a) maju dengan pemanasan renderer (referensi), lalu di sesi yang sama mundur, acak ber-seed, dan
 *       maju dengan pemanasan sebelum tiap frame (seperti awal setiap segmen atau --still);
 *   (b) sesi baru tanpa pemanasan, maju (dua tangkapan pertama sebuah proses adalah yang paling rawan);
 *   (c) sesi baru tanpa pemanasan, acak ber-seed (tiap frame tangkapan pertama atau lompatan jauh);
 *   (d) `render.mjs --still` (CLI sesungguhnya) sama dengan referensi pada frame 90 dan 245;
 *   (e) flag `--disable-partial-raster` ada di peluncuran sesi dan berkas sesi masuk kunci cache segmen,
 *       sehingga cache dari konfigurasi lama tidak dipakai ulang.
 * Tanpa jaringan, tanpa dependensi tambahan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-independensi-frame.mjs
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import { cariBrowser } from "./browser.js";
import { bukaSesi, buatJaring, urlKomposisi } from "./render-sesi.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-independensi-"));

// frame uji per komposisi: batas awal, frame yang berbeda pada pengukuran KP-116, dan frame jauh
const KOMPOSISI = [
  { nama: "contoh-dasar", frame: [0, 1, 2, 30, 60, 90, 91, 120, 150, 179] },
  { nama: "transisi-galeri", frame: [0, 1, 17, 34, 38, 39, 51, 102, 245, 246, 600, 1188] },
];

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
const md5 = (b) => new Bun.CryptoHasher("md5").update(b).digest("hex");

/** Pengacak ber-seed (mulberry32), supaya urutan acak sama di setiap run. */
function acak(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  };
}
function kocok(daftarFrame, seed) {
  const r = acak(seed);
  const a = [...daftarFrame];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

async function dalamSesi(nama, fn) {
  const dir = join(akar, "templates", nama);
  const props = JSON.parse(readFileSync(join(dir, "props.json"), "utf8"));
  const sesi = await bukaSesi({ url: urlKomposisi(join(dir, "index.html")), props, exe: cariBrowser(), jaring: buatJaring({}), skalaRaster: 1 });
  try {
    return await fn(sesi);
  } finally {
    await sesi.tutup();
  }
}

async function dalamSesiUrl(berkas, fn) {
  const sesi = await bukaSesi({ url: urlKomposisi(berkas), props: {}, exe: cariBrowser(), jaring: buatJaring({}), skalaRaster: 1 });
  try {
    return await fn(sesi);
  } finally {
    await sesi.tutup();
  }
}

async function tangkapUrut(sesi, urutan, { hangat = false } = {}) {
  const hasil = new Map();
  for (const n of urutan) {
    if (hangat) await sesi.hangatkan(n);
    hasil.set(n, md5(await sesi.ambil(n)));
  }
  return hasil;
}

function samakan(label, ref, hasil) {
  const beda = [...ref].filter(([n, h]) => hasil.get(n) !== h).map(([n]) => n);
  tegas(beda.length === 0, `${label}: md5 berbeda dari referensi pada frame ${beda.join(", ")}`);
}

const uji = [];
const daftar = (nama, fn) => uji.push([nama, fn]);
const referensi = new Map(); // nama komposisi -> Map frame -> md5

for (const { nama, frame } of KOMPOSISI) {
  daftar(`(a) ${nama}: satu sesi, maju (hangat), mundur, acak, dan hangat sebelum tiap frame`, async () => {
    await dalamSesi(nama, async (sesi) => {
      await sesi.hangatkan(frame[0]);
      const ref = await tangkapUrut(sesi, frame);
      referensi.set(nama, ref);
      samakan("mundur", ref, await tangkapUrut(sesi, [...frame].reverse()));
      samakan("acak seed 1", ref, await tangkapUrut(sesi, kocok(frame, 1)));
      samakan("acak seed 2", ref, await tangkapUrut(sesi, kocok(frame, 2)));
      samakan("hangat sebelum tiap frame (acak)", ref, await tangkapUrut(sesi, kocok(frame, 3), { hangat: true }));
    });
  });

  daftar(`(b) ${nama}: sesi baru tanpa pemanasan, maju`, async () => {
    const ref = referensi.get(nama);
    tegas(ref, "referensi (a) tidak tersedia");
    await dalamSesi(nama, async (sesi) => samakan("sesi baru maju", ref, await tangkapUrut(sesi, frame)));
  });

  daftar(`(c) ${nama}: sesi baru tanpa pemanasan, acak ber-seed`, async () => {
    const ref = referensi.get(nama);
    tegas(ref, "referensi (a) tidak tersedia");
    await dalamSesi(nama, async (sesi) => samakan("sesi baru acak", ref, await tangkapUrut(sesi, kocok(frame, 4))));
  });
}

daftar("(d) render.mjs --still = referensi (contoh-dasar 90, transisi-galeri 245)", async () => {
  for (const [nama, n] of [["contoh-dasar", 90], ["transisi-galeri", 245]]) {
    const ref = referensi.get(nama);
    tegas(ref, "referensi (a) tidak tersedia");
    const dir = join(akar, "templates", nama);
    const out = join(tmp, `${nama}-${n}.png`);
    const p = Bun.spawn(["bun", renderCli, join(dir, "index.html"), "--still", String(n), "--props-file", join(dir, "props.json"), "--out", out],
      { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const [err, kode] = await Promise.all([new Response(p.stderr).text(), p.exited]);
    tegas(kode === 0, `--still ${nama} ${n}: exit ${kode}: ${err}`);
    tegas(md5(await Bun.file(out).bytes()) === ref.get(n), `--still ${nama} ${n}: md5 berbeda dari referensi sesi`);
  }
});

/** PNG RGB 8 bit polos bergradasi (kompres kecil, dekode tetap mahal) untuk gambar besar yang lambat dimuat. */
function pngBesar(w, h) {
  const baris = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) {
      baris[o + 1 + x * 3] = (x * 255 / w) | 0;
      baris[o + 2 + x * 3] = (y * 255 / h) | 0;
      baris[o + 3 + x * 3] = ((x + y) & 255);
    }
  }
  const potong = (jenis, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(jenis, 4, "latin1");
    data.copy(b, 8);
    b.writeUInt32BE(Bun.hash.crc32(b.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return b;
  };
  const kepala = Buffer.alloc(13);
  kepala.writeUInt32BE(w, 0); kepala.writeUInt32BE(h, 4); kepala[8] = 8; kepala[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), potong("IHDR", kepala), potong("IDAT", deflateSync(baris, { level: 1 })), potong("IEND", Buffer.alloc(0))]);
}

daftar("(f) gambar yang baru dibuat di dalam render() ditunggu sampai dimuat dan didekode sebelum tangkapan (frame --still di tengah peralihan tidak berbeda antar start dingin)", async () => {
  const dir = join(tmp, "gambar-lambat");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "besar.png"), pngBesar(5000, 4000));
  writeFileSync(join(dir, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><title>gambar lambat</title></head>
<body style="margin:0;background:#fff;width:640px;height:360px;overflow:hidden"><script src="${pathToFileURL(join(akar, "scripts", "runtime.js")).href}"></script>
<script>
var im = null, lazy = null;
defineVideo({ width: 640, height: 360, fps: 30, durationInFrames: 10, render: function (frame) {
  // gambar baru dibuat saat pertama dipakai (seperti adegan yang baru masuk lewat peralihan)
  if (frame >= 1 && !im) {
    im = document.createElement("img");
    im.src = "besar.png";
    im.style.cssText = "position:absolute;left:0;top:0;width:640px;height:360px";
    document.body.appendChild(im);
    lazy = document.createElement("img");
    lazy.loading = "lazy";
    lazy.src = "besar.png?lazy";
    lazy.style.cssText = "position:absolute;left:0;top:9000px;width:10px;height:10px";
    document.body.appendChild(lazy);
  }
} });
</script></body></html>`);
  await dalamSesiUrl(join(dir, "index.html"), async (sesi) => {
    const kosong = md5(await sesi.ambil(0));
    // render frame 1 tanpa tangkapan: gambar baru dibuat dan belum selesai dimuat (jendela balapan)
    const langsung = await sesi.evaluasi(async () => {
      await window.video.renderFrame(1);
      return document.images[0].complete;
    });
    tegas(langsung === false, "prasyarat uji: gambar besar seharusnya belum selesai dimuat tepat setelah render");
    const mulai = Date.now();
    await sesi.evaluasi(() => window.__awvdTungguGambar());
    const siap = await sesi.evaluasi(() => document.images[0].complete && document.images[0].naturalWidth === 5000);
    tegas(siap === true, "gambar belum dimuat dan didekode setelah tunggu gambar");
    tegas(Date.now() - mulai < 10000, "gambar loading=lazy di luar viewport tidak boleh ditunggu sampai batas waktu");
    const pertama = md5(await sesi.ambil(1));
    tegas(pertama !== kosong, "frame 1 tidak memuat gambar sama sekali");
    tegas(pertama === md5(await sesi.ambil(1)), "dua tangkapan frame 1 berbeda");
    // sesi baru tanpa render lebih dulu: ambil(1) langsung (jalur render.mjs --still) sama dengan referensi
    await dalamSesiUrl(join(dir, "index.html"), async (baru) => {
      tegas(md5(await baru.ambil(1)) === pertama, "ambil(1) di sesi baru berbeda dari referensi");
    });
  });
});

daftar("(e) --disable-partial-raster ada di peluncuran sesi dan berkas sesi masuk kunci cache segmen", async () => {
  const sesiSrc = readFileSync(join(akar, "scripts", "render-sesi.mjs"), "utf8");
  const barisKode = sesiSrc.split("\n").map((l) => l.trim()).filter((l) => !l.startsWith("//"));
  tegas(barisKode.includes('"--disable-partial-raster",'), "render-sesi.mjs tidak meluncurkan Chromium dengan --disable-partial-raster");
  // kunci global cache memuat hash berkas pipa; render-sesi.mjs harus termasuk, supaya mengubah flag
  // peluncuran membatalkan semua cache segmen lama
  const cacheSrc = readFileSync(join(akar, "scripts", "render-cache.mjs"), "utf8");
  tegas(/\["render-segmen\.mjs",\s*"render-sesi\.mjs"\]\.map\(/.test(cacheSrc), "render-cache.mjs tidak lagi memasukkan render-sesi.mjs ke kunci global cache");
});

const t0 = Date.now();
let gagal = 0;
try {
  for (const [nama, fn] of uji) {
    const t = Date.now();
    try {
      await fn();
      console.log(`LOLOS  ${nama} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    } catch (e) {
      gagal++;
      console.log(`GAGAL  ${nama}: ${e.message}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${uji.length - gagal}/${uji.length} lolos, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(gagal ? 1 : 0);
