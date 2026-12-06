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
 *       sehingga cache dari konfigurasi lama tidak dipakai ulang;
 *   (f) `<img>` yang baru dibuat atau diganti `src`-nya di dalam `render()` ditunggu (load atau error, lalu
 *       decode) sebelum tangkapan (#189, KP-145). Dibuktikan deterministik: server HTTP loopback menahan
 *       gambar sampai uji melepasnya, jadi tangkapan yang tidak menunggu pasti memuat gambar kosong. Gambar
 *       gagal muat tidak menghentikan tangkapan, gambar macet melewati batas gagal dengan pesan jelas, dan
 *       `loading="lazy"` dilewati.
 * Tanpa jaringan luar (kasus (f) hanya memakai loopback 127.0.0.1), tanpa dependensi tambahan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-independensi-frame.mjs
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cariBrowser } from "./browser.js";
import { bukaSesi, buatJaring, hostAsal, urlKomposisi } from "./render-sesi.mjs";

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

daftar("(e) --disable-partial-raster ada di peluncuran sesi dan berkas sesi masuk kunci cache segmen", async () => {
  const sesiSrc = readFileSync(join(akar, "scripts", "render-sesi.mjs"), "utf8");
  const barisKode = sesiSrc.split("\n").map((l) => l.trim()).filter((l) => !l.startsWith("//"));
  tegas(barisKode.includes('"--disable-partial-raster",'), "render-sesi.mjs tidak meluncurkan Chromium dengan --disable-partial-raster");
  // kunci global cache memuat hash berkas pipa; render-sesi.mjs harus termasuk, supaya mengubah flag
  // peluncuran membatalkan semua cache segmen lama
  const cacheSrc = readFileSync(join(akar, "scripts", "render-cache.mjs"), "utf8");
  tegas(/\["render-segmen\.mjs",\s*"render-sesi\.mjs"\]\.map\(/.test(cacheSrc), "render-cache.mjs tidak lagi memasukkan render-sesi.mjs ke kunci global cache");
});

// ------------------------------------------------------------------ (f) gambar baru di render()
const RUNTIME = join(akar, "scripts", "runtime.js");
const HALAMAN_GAMBAR = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#fff}
#layar{position:relative;width:320px;height:180px;overflow:hidden;background:#fff}
.g{position:absolute;left:0;top:0;width:320px;height:180px}
</style></head><body><div id="layar"></div>
<script src="/runtime.js"></script>
<script>
  const p = window.videoProps || {};
  const host = document.getElementById("layar");
  let gambar = null;
  defineVideo({ width: 320, height: 180, fps: 30, durationInFrames: 12, render(frame) {
    if (p.lazy && !document.getElementById("lazy")) {
      const l = document.createElement("img");
      l.id = "lazy"; l.loading = "lazy"; l.style.cssText = "position:absolute;left:0;top:5000px;width:10px;height:10px";
      l.src = "/g/lazy.svg"; host.appendChild(l);
    }
    if (frame >= 3) {
      if (!gambar) { gambar = new Image(); gambar.className = "g"; host.appendChild(gambar); }
      const sumber = p.ganti && frame >= 6 ? p.ganti : p.sumber;
      if (gambar.getAttribute("src") !== sumber) gambar.setAttribute("src", "/g/" + sumber + ".svg");
    } else if (gambar) { gambar.remove(); gambar = null; }
  } });
</script></body></html>`;
const WARNA_GAMBAR = { a: "#dd1111", b: "#1144dd" };

/** Server loopback: /g/<nama>.svg ditahan (respons baru dikirim setelah gerbang dibuka) bila uji memintanya. */
async function denganServer(fn) {
  const gerbang = new Map(); // nama -> { siap, buka, tiba, tandaiTiba }
  const tahan = (nama) => {
    let buka, tandaiTiba;
    const g = { siap: new Promise((r) => { buka = r; }), tiba: new Promise((r) => { tandaiTiba = r; }), buka, tandaiTiba };
    gerbang.set(nama, g);
    return g;
  };
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(req) {
      const { pathname } = new URL(req.url);
      if (pathname === "/index.html") return new Response(HALAMAN_GAMBAR, { headers: { "content-type": "text/html; charset=utf-8" } });
      if (pathname === "/runtime.js") return new Response(Bun.file(RUNTIME), { headers: { "content-type": "text/javascript" } });
      const m = /^\/g\/([a-z0-9]+)\.svg$/.exec(pathname);
      if (!m) return new Response("tidak ada", { status: 404 });
      const g = gerbang.get(m[1]);
      if (g) { g.tandaiTiba(); await g.siap; }
      if (m[1] === "hilang") return new Response("tidak ada", { status: 404 });
      return new Response(
        `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="${WARNA_GAMBAR[m[1]] ?? "#11aa44"}"/></svg>`,
        { headers: { "content-type": "image/svg+xml" } },
      );
    },
  });
  try {
    return await fn({ url: `http://127.0.0.1:${server.port}/index.html`, tahan });
  } finally {
    for (const g of gerbang.values()) g.buka();
    server.stop(true);
  }
}

async function sesiGambar(url, props, opsi = {}) {
  return bukaSesi({ url, props, exe: cariBrowser(), jaring: buatJaring({ asalKomposisi: hostAsal(url) }), skalaRaster: 1, log: () => {}, ...opsi });
}
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
/** Apakah promise sudah selesai (berhasil atau gagal) setelah jeda ms? */
async function selesaiSetelah(promise, ms) {
  let selesai = false;
  promise.then(() => { selesai = true; }, () => { selesai = true; });
  await tidur(ms);
  return selesai;
}

daftar("(f1) <img> baru di render() ditunggu sebelum tangkapan (gambar ditahan, lalu dilepas)", async () => {
  await denganServer(async ({ url, tahan }) => {
    const g = tahan("a");
    const sesi = await sesiGambar(url, { sumber: "a" });
    try {
      const kosong = md5(await sesi.ambil(0));
      const tangkapan = sesi.ambil(3);
      await g.tiba;
      tegas(!(await selesaiSetelah(tangkapan, 400)), "ambil(3) selesai padahal gambar baru belum dimuat (tidak menunggu)");
      g.buka();
      const hasil = md5(await tangkapan);
      tegas(hasil !== kosong, "tangkapan frame 3 tidak memuat gambar (sama dengan frame kosong)");
      tegas(md5(await sesi.ambil(3)) === hasil, "tangkapan frame 3 berubah saat diambil ulang setelah gambar siap");
    } finally {
      await sesi.tutup();
    }
  });
});

daftar("(f2) <img> yang diganti src-nya di render() ditunggu juga", async () => {
  await denganServer(async ({ url, tahan }) => {
    const sesi = await sesiGambar(url, { sumber: "a", ganti: "b" });
    try {
      const awal = md5(await sesi.ambil(3));
      const g = tahan("b");
      const tangkapan = sesi.ambil(6);
      await g.tiba;
      tegas(!(await selesaiSetelah(tangkapan, 400)), "ambil(6) selesai padahal src baru belum dimuat (tidak menunggu)");
      g.buka();
      const hasil = md5(await tangkapan);
      tegas(hasil !== awal, "tangkapan frame 6 masih memuat gambar src lama");
      tegas(md5(await sesi.ambil(6)) === hasil, "tangkapan frame 6 berubah saat diambil ulang setelah gambar siap");
    } finally {
      await sesi.tutup();
    }
  });
});

daftar("(f3) gambar baru yang gagal dimuat (404) tidak menahan atau menggagalkan tangkapan", async () => {
  await denganServer(async ({ url }) => {
    const sesi = await sesiGambar(url, { sumber: "hilang" });
    try {
      const t = Date.now();
      await sesi.ambil(3);
      tegas(Date.now() - t < 5000, "tangkapan dengan gambar gagal muat terlalu lama");
    } finally {
      await sesi.tutup();
    }
  });
});

daftar("(f4) gambar baru yang macet melewati batas gagal dengan pesan jelas", async () => {
  await denganServer(async ({ url, tahan }) => {
    const g = tahan("macet");
    const sesi = await sesiGambar(url, { sumber: "macet" }, { batasGambarMs: 800 });
    try {
      const t = Date.now();
      let galat = null;
      try { await sesi.ambil(3); } catch (e) { galat = e; }
      tegas(galat, "ambil(3) tidak gagal padahal gambar macet");
      tegas(/gambar belum selesai dimuat dalam 0,8 detik.*macet\.svg/s.test(galat.message), `pesan galat tidak sesuai: ${galat.message}`);
      tegas(Date.now() - t < 8000, "galat gambar macet terlalu lambat");
    } finally {
      g.buka();
      await sesi.tutup();
    }
  });
});

daftar('(f5) <img loading="lazy"> yang belum dimuat dilewati (tidak ditunggu)', async () => {
  await denganServer(async ({ url, tahan }) => {
    tahan("lazy");
    const sesi = await sesiGambar(url, { sumber: "a", lazy: true }, { batasGambarMs: 800 });
    try {
      await sesi.ambil(3);
      const [pemuatan, selesai] = await sesi.evaluasi(() => {
        const l = document.getElementById("lazy");
        return [l.loading, l.complete];
      });
      tegas(pemuatan === "lazy" && selesai === false, `prasyarat uji: gambar lazy mestinya belum dimuat (loading=${pemuatan}, complete=${selesai})`);
    } finally {
      await sesi.tutup();
    }
  });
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
