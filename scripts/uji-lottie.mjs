#!/usr/bin/env bun
/**
 * uji-lottie.mjs — uji adaptor Lottie (scripts/lottie.js, window.Lottie) dan templat lottie-contoh.
 *
 *   (a) pemetaan frame murni (fps sumber ke fps komposisi, tunda, kecepatan, ulang, penahan akhir)
 *       dan validasi argumen, tanpa browser;
 *   (b) frame kunci di Chromium: posisi bola dan lebar kotak berputar sesuai nilai AE yang dihitung
 *       tangan, termasuk frame yang jatuh di antara dua frame sumber (30 fps sumber, 24 fps komposisi);
 *   (c) dua still `render.mjs --still` frame sama: md5 identik, sama dengan tangkapan sesi; dua render MP4
 *       penuh byte-identik (berarti framemd5 identik);
 *   (d) independensi urutan tangkapan (pola uji-independensi-frame): maju, mundur, acak ber-seed
 *       di satu sesi, dan acak di sesi baru tanpa pemanasan, md5 PNG sama dengan referensi;
 *   (e) lint statis: templat lolos tanpa galat, dan adaptor sendiri (dipindai tanpa pengecualian
 *       folder awvd) tidak memakai waktu nyata, acak tak ber-seed, timer, atau rAF.
 * Tanpa jaringan. Exit 0 bila semua lolos, 1 bila ada yang gagal. Target di bawah 60 detik.
 *
 *   bun scripts/uji-lottie.mjs
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cariBrowser } from "./browser.js";
import { lintKomposisi } from "./lint-komposisi-lib.js";
import { bukaSesi, buatJaring, urlKomposisi } from "./render-sesi.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const dirTemplat = join(akar, "templates", "lottie-contoh");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-lottie-"));

globalThis.window = {};
const { petaFrame, bacaInfo } = (await import(pathToFileURL(join(akar, "scripts", "lottie.js")).href)).default;

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
function dekat(a, b, eps, pesan) {
  tegas(Math.abs(a - b) <= eps, `${pesan}: ${a} bukan ${b} (+-${eps})`);
}
function melempar(fn, pola, nama) {
  try { fn(); } catch (e) { tegas(pola.test(e.message), `${nama}: pesan tak sesuai: ${e.message}`); return; }
  throw new Error(`${nama}: seharusnya melempar galat`);
}
const md5 = (b) => new Bun.CryptoHasher("md5").update(b).digest("hex");

function acak(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  };
}
function kocok(daftar, seed) {
  const r = acak(seed);
  const a = [...daftar];
  for (let i = a.length - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

async function dalamSesi(fn) {
  const props = JSON.parse(readFileSync(join(dirTemplat, "props.json"), "utf8"));
  const sesi = await bukaSesi({ url: urlKomposisi(join(dirTemplat, "index.html")), props, exe: cariBrowser(), jaring: buatJaring({}), skalaRaster: 1 });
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

async function still(n, out) {
  const p = Bun.spawn(["bun", renderCli, join(dirTemplat, "index.html"), "--still", String(n), "--props-file", join(dirTemplat, "props.json"), "--out", out],
    { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [err, kode] = await Promise.all([new Response(p.stderr).text(), p.exited]);
  tegas(kode === 0, `--still ${n}: exit ${kode}: ${err}`);
  return md5(await Bun.file(out).bytes());
}

const FRAME = [0, 1, 5, 6, 12, 17, 24, 30, 36, 47];
const uji = [];
const daftar = (nama, fn) => uji.push([nama, fn]);

daftar("(a) pemetaan frame murni dan validasi", () => {
  const dasar = { fpsKomposisi: 24, fpsSumber: 30, total: 60 };
  dekat(petaFrame(0, dasar), 0, 1e-9, "frame 0");
  dekat(petaFrame(12, dasar), 15, 1e-9, "24 fps -> 30 fps, frame 12");
  dekat(petaFrame(1, dasar), 1.25, 1e-9, "frame 1 jatuh di antara dua frame sumber");
  dekat(petaFrame(47, dasar), 58.75, 1e-9, "frame 47");
  dekat(petaFrame(100, dasar), 59, 1e-9, "melewati akhir menahan frame terakhir (total - 1)");
  dekat(petaFrame(5, { ...dasar, tunda: 10 }), 0, 1e-9, "sebelum tunda menahan frame pertama");
  dekat(petaFrame(22, { ...dasar, tunda: 10 }), 15, 1e-9, "tunda menggeser awal");
  dekat(petaFrame(12, { ...dasar, kecepatan: 2 }), 30, 1e-9, "kecepatan 2x");
  dekat(petaFrame(60, { ...dasar, ulang: true }), 15, 1e-9, "ulang: 75 mod 60");
  dekat(petaFrame(48, { ...dasar, ulang: true }), 0, 1e-9, "ulang: tepat satu putaran kembali ke 0");
  dekat(petaFrame(10, { fpsKomposisi: 30, fpsSumber: 30, total: 60 }), 10, 1e-9, "fps sama: frame sama");
  tegas(petaFrame(7, dasar) === petaFrame(7, dasar), "pemetaan harus murni (hasil sama untuk argumen sama)");
  melempar(() => petaFrame(1, { ...dasar, fpsKomposisi: 0 }), /fpsKomposisi/, "fps komposisi 0");
  melempar(() => petaFrame(1, { ...dasar, fpsSumber: undefined }), /fpsSumber/, "fps sumber hilang");
  melempar(() => petaFrame(NaN, dasar), /frame/, "frame NaN");
  melempar(() => petaFrame(1, { ...dasar, kecepatan: 0 }), /kecepatan/, "kecepatan 0");
  melempar(() => petaFrame(1, { ...dasar, total: 0 }), /total/, "total 0");
  const data = JSON.parse(readFileSync(join(dirTemplat, "animasi.json"), "utf8"));
  const info = bacaInfo(data);
  tegas(info.fps === 30 && info.ip === 0 && info.op === 60 && info.total === 60 && info.lebar === 400 && info.tinggi === 400, "bacaInfo animasi contoh");
  melempar(() => bacaInfo({}), /layers/, "bukan Lottie");
  melempar(() => bacaInfo({ ...data, op: 0 }), /op/, "op <= ip");
  melempar(() => bacaInfo({ ...data, fr: 0 }), /fr/, "fps sumber 0");
});

daftar("(b) frame kunci di Chromium: posisi bola dan lebar kotak sesuai nilai yang dihitung", async () => {
  // wadah 480 px untuk kanvas Lottie 400 px: skala 1,2. Bola bergerak linear 80 -> 320 -> 80 (frame sumber 0, 30, 60).
  const pusatBola = (sesi) => sesi.evaluasi(() => {
    const w = document.getElementById("lottie").getBoundingClientRect();
    const hasil = [];
    for (const p of document.querySelectorAll("#lottie svg path")) {
      const r = p.getBoundingClientRect();
      hasil.push({ fill: p.getAttribute("fill"), x: r.left + r.width / 2 - w.left, y: r.top + r.height / 2 - w.top, w: r.width, h: r.height });
    }
    return hasil;
  });
  const BOLA = [[0, 80], [6, 140], [12, 200], [24, 320], [36, 200], [47, 90]]; // [frame komposisi, x Lottie]
  await dalamSesi(async (sesi) => {
    for (const [n, x] of BOLA) {
      await sesi.hangatkan(n);
      await sesi.ambil(n);
      const bentuk = await pusatBola(sesi);
      const bola = bentuk.find((b) => /232,\s*89,\s*1[23]/.test(b.fill));
      tegas(bola, `frame ${n}: bola oranye tidak ada di SVG (${JSON.stringify(bentuk.map((b) => b.fill))})`);
      dekat(bola.x, x * 1.2, 0.6, `frame ${n}: x bola`);
      dekat(bola.y, 240, 0.6, `frame ${n}: y bola`);
      dekat(bola.w, 72, 0.6, `frame ${n}: lebar bola`);
    }
    // kotak: rotasi 360 deg selama 60 frame sumber; frame 6 -> sumber 7,5 -> 45 deg -> lebar kotak 80*1,2*sqrt(2)
    await sesi.ambil(6);
    const kotak = (await pusatBola(sesi)).find((b) => /56,\s*18[89],\s*247/.test(b.fill));
    tegas(kotak, "kotak biru tidak ada di SVG");
    dekat(kotak.w, 80 * 1.2 * Math.SQRT2, 1.5, "lebar kotak pada 45 derajat");
    await sesi.ambil(0);
    const nol = (await pusatBola(sesi)).find((b) => /56,\s*18[89],\s*247/.test(b.fill));
    dekat(nol.w, 96, 1, "lebar kotak pada 0 derajat");
  });
});

async function renderMp4(out) {
  const p = Bun.spawn(["bun", renderCli, join(dirTemplat, "index.html"), "--props-file", join(dirTemplat, "props.json"), "--out", out],
    { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [err, kode] = await Promise.all([new Response(p.stderr).text(), p.exited]);
  tegas(kode === 0, `render MP4: exit ${kode}: ${err}`);
  return md5(await Bun.file(out).bytes());
}

daftar("(c) dua still identik, sama dengan tangkapan sesi, dan dua render MP4 byte-identik", async () => {
  tegas(await renderMp4(join(tmp, "m1.mp4")) === await renderMp4(join(tmp, "m2.mp4")), "dua render MP4 berbeda byte");
  const a = await still(17, join(tmp, "a.png"));
  const b = await still(17, join(tmp, "b.png"));
  tegas(a === b, `dua still frame 17 berbeda: ${a} vs ${b}`);
  await dalamSesi(async (sesi) => {
    await sesi.hangatkan(17);
    tegas(md5(await sesi.ambil(17)) === a, "tangkapan sesi frame 17 berbeda dari --still");
  });
});

const referensi = new Map();
daftar("(d1) satu sesi: maju (hangat), mundur, acak ber-seed, hangat sebelum tiap frame", async () => {
  await dalamSesi(async (sesi) => {
    await sesi.hangatkan(FRAME[0]);
    const ref = await tangkapUrut(sesi, FRAME);
    referensi.set("ref", ref);
    tegas(new Set(ref.values()).size >= 8, "frame kunci seharusnya menghasilkan gambar yang berbeda-beda (animasi bergerak)");
    samakan("mundur", ref, await tangkapUrut(sesi, [...FRAME].reverse()));
    samakan("acak seed 1", ref, await tangkapUrut(sesi, kocok(FRAME, 1)));
    samakan("acak seed 2", ref, await tangkapUrut(sesi, kocok(FRAME, 2)));
    samakan("hangat sebelum tiap frame", ref, await tangkapUrut(sesi, kocok(FRAME, 3), { hangat: true }));
  });
});

daftar("(d2) sesi baru tanpa pemanasan: maju, lalu acak ber-seed", async () => {
  const ref = referensi.get("ref");
  tegas(ref, "referensi (d1) tidak tersedia");
  await dalamSesi(async (sesi) => samakan("sesi baru maju", ref, await tangkapUrut(sesi, FRAME)));
  await dalamSesi(async (sesi) => samakan("sesi baru acak", ref, await tangkapUrut(sesi, kocok(FRAME, 4))));
});

daftar("(e) lint: templat lolos tanpa galat; adaptor tanpa waktu nyata, acak tak ber-seed, timer, rAF", () => {
  const r = lintKomposisi(join(dirTemplat, "index.html"));
  tegas(r.temuan.length === 0, `templat memiliki temuan lint: ${JSON.stringify(r.temuan)}`);
  // dipindai TANPA pengecualian folder awvd, supaya adaptor ikut diperiksa aturan komposisi
  const html = join(tmp, "adaptor.html");
  writeFileSync(html, `<!doctype html><html><body><script src="${relative(tmp, join(akar, "scripts", "lottie.js"))}"></script><script>defineVideo({});</script></body></html>`);
  const s = lintKomposisi(html, { lewati: () => false });
  tegas(s.dipindai.some((p) => p.endsWith("lottie.js")), "lottie.js tidak ikut dipindai");
  const galat = s.temuan.filter((t) => t.tingkat === "galat");
  tegas(galat.length === 0, `adaptor melanggar aturan determinisme: ${JSON.stringify(galat)}`);
  const kode = s.temuan.map((t) => t.kode);
  tegas(kode.every((k) => k === "NET002"), `temuan tak terduga pada adaptor: ${kode.join(", ")}`); // fetch berkas lokal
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
