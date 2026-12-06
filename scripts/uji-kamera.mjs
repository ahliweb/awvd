#!/usr/bin/env bun
/**
 * uji-kamera.mjs — uji modul kamera kanvas kontinu (scripts/kamera.js) dan templat
 * templates/kanvas-kontinu: kebalikan keLayar/keDunia, bingkaiKe, jalur tepat di titik kunci,
 * periksaLaju (selaras Transisi.kamera), kurangiGerak (potong lalu tahan), getar ber-seed dan
 * terkuantisasi, validasi argumen, serta still templat (identik md5 dan piksel pusat bingkai
 * berwarna objek sasaran). Butuh Chromium dan ffmpeg untuk bagian still.
 *
 *   bun scripts/uji-kamera.mjs
 */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirT = join(akar, "templates", "kanvas-kontinu");
const renderMjs = join(akar, "scripts", "render.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-kamera-"));
const j = (...p) => join(tmp, ...p);

// skrip browser dimuat dengan satu window sementara bersama
globalThis.window = { location: { search: "" } };
const req = createRequire(import.meta.url);
const RT = req(join(akar, "scripts", "runtime.js"));
const K = req(join(akar, "scripts", "kamera.js"));
const TR = req(join(akar, "scripts", "transisi.js"));

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
function dekat(a, b, tol, nama) {
  tegas(Math.abs(a - b) <= tol, `${nama}: ${a} != ${b} (selisih ${Math.abs(a - b)})`);
}
function galat(fn, kata, nama) {
  try { fn(); } catch (e) {
    tegas(e.message.includes(kata), `${nama}: pesan "${e.message}" tanpa "${kata}"`);
    return;
  }
  throw new Error(`${nama}: tidak melempar galat`);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const md5 = (buf) => createHash("md5").update(buf).digest("hex");

const W = 1280, H = 720, FPS = 30;
const titik = [
  { pada: 0, x: 700, y: 500, zoom: 1.1 },
  { pada: 60, x: 700, y: 500, zoom: 1.1 },
  { pada: 180, x: 1700, y: 580, zoom: 1.2, rot: 5 },
  { pada: 240, x: 1700, y: 580, zoom: 1.2, rot: 5 },
];
const OPT = { lebar: W, tinggi: H, fps: FPS };

const uji = [];
const daftar = (nama, fn) => uji.push([nama, fn]);

daftar("(a) keDunia(keLayar(p)) kembali ke p dalam 1e-9 (zoom, rotasi, getar, banyak keadaan)", () => {
  const acak = RT.acak(7);
  for (let i = 0; i < 200; i++) {
    const k = {
      x: acak() * 4000 - 500, y: acak() * 2000 - 500, zoom: 0.2 + acak() * 3, rot: acak() * 720 - 360,
      lebar: W, tinggi: H, gx: Math.round((acak() - 0.5) * 8), gy: Math.round((acak() - 0.5) * 8),
    };
    const p = { x: acak() * 5000 - 800, y: acak() * 3000 - 800 };
    const q = K.keDunia(k, K.keLayar(k, p));
    dekat(q.x, p.x, 1e-9, "x"); dekat(q.y, p.y, 1e-9, "y");
    const s = { x: acak() * 1280, y: acak() * 720 };
    const u = K.keLayar(k, K.keDunia(k, s));
    dekat(u.x, s.x, 1e-9, "layar x"); dekat(u.y, s.y, 1e-9, "layar y");
  }
  const k = K.jalur(30, titik, OPT);
  const c = K.keLayar(k, { x: k.x, y: k.y });
  dekat(c.x, W / 2, 1e-9, "pusat kamera di tengah layar x"); dekat(c.y, H / 2, 1e-9, "pusat kamera y");
});

daftar("(b) bingkaiKe memusatkan kotak, memuatnya dengan margin, dan zoom = rasio terkecil", () => {
  for (const rot of [0, 30, -75]) {
    const kotak = { x: 250, y: 240, w: 900, h: 520 };
    const k = K.bingkaiKe(kotak, { lebar: W, tinggi: H, margin: 60, rot });
    const pusat = K.keLayar(k, { x: kotak.x + kotak.w / 2, y: kotak.y + kotak.h / 2 });
    dekat(pusat.x, W / 2, 1e-9, `rot ${rot}: pusat x`); dekat(pusat.y, H / 2, 1e-9, `rot ${rot}: pusat y`);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const l = K.keLayar(k, { x: kotak.x + px * kotak.w, y: kotak.y + py * kotak.h });
      minX = Math.min(minX, l.x); maxX = Math.max(maxX, l.x); minY = Math.min(minY, l.y); maxY = Math.max(maxY, l.y);
    }
    tegas(minX >= 60 - 1e-6 && maxX <= W - 60 + 1e-6 && minY >= 60 - 1e-6 && maxY <= H - 60 + 1e-6, `rot ${rot}: kotak keluar dari margin (${minX},${minY},${maxX},${maxY})`);
    // zoom = rasio terkecil: salah satu sumbu tepat menyentuh margin
    const sentuh = Math.abs(minX - 60) < 1e-6 || Math.abs(maxY - (H - 60)) < 1e-6 || Math.abs(minY - 60) < 1e-6 || Math.abs(maxX - (W - 60)) < 1e-6;
    tegas(sentuh, `rot ${rot}: zoom bukan rasio terkecil`);
  }
  const k0 = K.bingkaiKe({ x: 0, y: 0, w: 640, h: 360 }, { lebar: W, tinggi: H });
  dekat(k0.zoom, 2, 1e-12, "zoom 2x tanpa margin");
});

daftar("(c) jalur tepat di titik kunci (easing dan mulus), ujung ditahan, di antara titik berbeda", () => {
  for (const mulus of [false, true]) {
    for (const t of titik) {
      const k = K.jalur(t.pada, titik, { ...OPT, mulus });
      dekat(k.x, t.x, 1e-9, `mulus ${mulus} x@${t.pada}`); dekat(k.y, t.y, 1e-9, `y@${t.pada}`);
      dekat(k.zoom, t.zoom, 1e-9, `zoom@${t.pada}`); dekat(k.rot, t.rot || 0, 1e-9, `rot@${t.pada}`);
    }
    const awal = K.jalur(-50, titik, { ...OPT, mulus }), akhir = K.jalur(999, titik, { ...OPT, mulus });
    dekat(awal.x, 700, 1e-9, "sebelum titik pertama ditahan"); dekat(akhir.x, 1700, 1e-9, "setelah titik terakhir ditahan");
    const tengah = K.jalur(120, titik, { ...OPT, mulus });
    tegas(tengah.x > 700 + 1 && tengah.x < 1700 - 1, `mulus ${mulus}: frame 120 harus di antara (x=${tengah.x})`);
    dekat(tengah.zoom, Math.sqrt(1.1 * 1.2) , 0.02, `zoom di tengah (log-interpolasi, mulus ${mulus})`);
  }
  // murni: urutan panggilan tak berpengaruh
  const a = K.jalur(100, titik, OPT), b = K.jalur(100, titik, OPT);
  tegas(JSON.stringify(a) === JSON.stringify(b), "jalur tidak murni");
  const k = K.jalur(0, titik, OPT);
  tegas(k.transformOrigin === "0 0" && k.transform.startsWith("translate(640px,360px) rotate(0deg) scale(1.1) translate(-700px,-500px)"), `transform: ${k.transform}`);
  const satu = K.jalur(10, [{ pada: 0, x: 5, y: 6 }], OPT);
  tegas(satu.x === 5 && satu.y === 6 && satu.zoom === 1, "satu titik = keadaan tetap");
});

daftar("(d) periksaLaju menandai pan, zoom, rotasi yang terlalu cepat; selaras ambang Transisi.kamera", () => {
  const lambat = [{ pada: 0, x: 0, y: 0 }, { pada: 120, x: 800, y: 0 }]; // 800/1280 = 0,625 lebar dalam 4 s = 0,156/s
  tegas(K.periksaLaju(lambat, OPT).ok, "pan lambat harus lolos");
  const cepat = [{ pada: 0, x: 0, y: 0 }, { pada: 30, x: 800, y: 0 }]; // 0,625 lebar dalam 1 s
  const rc = K.periksaLaju(cepat, OPT);
  tegas(!rc.ok && rc.peringatan.length === 1 && /pan/.test(rc.peringatan[0]) && /frame 0-30/.test(rc.peringatan[0]), `pan cepat: ${JSON.stringify(rc.peringatan)}`);
  tegas(rc.segmen[0].puncakPan > rc.segmen[0].lajuPan, "puncak (easing) harus > rata-rata");
  const z = K.periksaLaju([{ pada: 0, x: 0, y: 0, zoom: 1 }, { pada: 30, x: 0, y: 0, zoom: 1.3 }], OPT);
  tegas(!z.ok && /zoom/.test(z.peringatan[0]), "zoom cepat harus ditandai");
  const rr = K.periksaLaju([{ pada: 0, x: 0, y: 0 }, { pada: 30, x: 0, y: 0, rot: 40 }], OPT);
  tegas(!rr.ok && /rotasi/.test(rr.peringatan[0]), "rotasi cepat harus ditandai");
  // keselarasan dengan Transisi.kamera: pan murni (zoom 1) di sekitar ambang 25 % lebar/detik
  for (const [dur, dx] of [[60, 300], [60, 330], [30, 150], [30, 200], [90, 500], [90, 600]]) {
    const t = TR.kamera(dur, { dari: { skala: 1, x: 0, y: 0 }, ke: { skala: 1, x: dx, y: 0 }, durasi: dur, fps: FPS, lebar: W, tinggi: H });
    const p = K.periksaLaju([{ pada: 0, x: 0, y: 0 }, { pada: dur, x: dx, y: 0 }], OPT);
    tegas((t.peringatan.length > 0) === !p.ok, `pan dur ${dur} dx ${dx}: Transisi.kamera ${t.peringatan.length} peringatan, periksaLaju ok=${p.ok}`);
  }
  for (const [dur, s1] of [[60, 1.2], [60, 1.4], [30, 1.1], [30, 1.2]]) {
    const t = TR.kamera(dur, { dari: { skala: 1 }, ke: { skala: s1 }, durasi: dur, fps: FPS });
    const p = K.periksaLaju([{ pada: 0, x: 0, y: 0, zoom: 1 }, { pada: dur, x: 0, y: 0, zoom: s1 }], OPT);
    tegas((t.peringatan.length > 0) === !p.ok, `zoom dur ${dur} s1 ${s1}: Transisi ${t.peringatan.length}, periksaLaju ok=${p.ok}`);
  }
  dekat(K.ambang.zoomPerDetik, 0.15, 0, "ambang zoom"); dekat(K.ambang.panLebarPerDetik, 0.25, 0, "ambang pan");
});

daftar("(e) kurangiGerak: potong tepat saat tiba lalu tahan, tanpa frame pan di antara", () => {
  let berubah = 0, prev = null;
  for (let f = 0; f <= 260; f++) {
    const k = K.jalur(f, titik, { ...OPT, kurangiGerak: true });
    tegas(k.kurangiGerak === true, "penanda kurangiGerak");
    const cocok = titik.some((t) => Math.abs(k.x - t.x) < 1e-9 && Math.abs(k.y - t.y) < 1e-9 && Math.abs(k.zoom - t.zoom) < 1e-9 && Math.abs(k.rot - (t.rot || 0)) < 1e-9);
    tegas(cocok, `frame ${f}: keadaan ${k.x},${k.y},${k.zoom} bukan titik kunci (ada frame pan)`);
    if (prev && (prev.x !== k.x || prev.zoom !== k.zoom)) { berubah++; tegas(f === 180, `potongan di frame ${f}, harus tepat di frame tiba 180`); }
    prev = k;
  }
  tegas(berubah === 1, `jumlah potongan ${berubah}, harus 1`);
  const jarang = K.jalur(179, titik, { ...OPT, profil: "kurangiGerak" });
  dekat(jarang.x, 700, 1e-9, "frame 179 masih di titik pertama (profil kurangiGerak)");
  const getarMati = K.jalur(100, titik, { ...OPT, kurangiGerak: true, getar: { besar: 8, kunci: "z" } });
  tegas(getarMati.gx === 0 && getarMati.gy === 0, "getar mati pada kurangiGerak");
});

daftar("(f) getar: ber-seed, terkuantisasi, tetap dalam kelompok didih, murni, nol bila dimatikan", () => {
  const o = { kunci: "uji", besar: 6, fps: FPS };
  const nilai = [];
  for (let f = 0; f < 120; f++) {
    const g = K.getar(f, o);
    tegas(Math.abs(g.x) <= 6 && Math.abs(g.y) <= 6, `frame ${f}: di luar besar`);
    tegas(Math.abs(g.x / 0.5 - Math.round(g.x / 0.5)) < 1e-12 && Math.abs(g.y / 0.5 - Math.round(g.y / 0.5)) < 1e-12, `frame ${f}: tidak terkuantisasi`);
    nilai.push(g);
  }
  // 12 Hz pada 30 fps: kelompok = floor(f * 12 / 30); nilai sama dalam kelompok, tidak semua kelompok sama
  for (let f = 1; f < 120; f++) {
    if (Math.floor((f * 12) / 30) === Math.floor(((f - 1) * 12) / 30)) tegas(nilai[f].x === nilai[f - 1].x && nilai[f].y === nilai[f - 1].y, `frame ${f}: berganti di dalam kelompok`);
  }
  tegas(new Set(nilai.map((g) => g.x + "," + g.y)).size > 10, "getar harus bervariasi antar-kelompok");
  tegas(JSON.stringify(K.getar(77, o)) === JSON.stringify(K.getar(77, o)), "getar tidak murni");
  tegas(JSON.stringify(K.getar(77, o)) !== JSON.stringify(K.getar(77, { ...o, kunci: "lain" })) || JSON.stringify(K.getar(40, o)) !== JSON.stringify(K.getar(40, { ...o, kunci: "lain" })), "kunci berbeda harus memberi deret berbeda");
  tegas(K.getar(10, { ...o, besar: 0 }).x === 0 && K.getar(10, { ...o, kurangiGerak: true }).y === 0, "getar nol");
  const kj = K.jalur(100, titik, { ...OPT, getar: { besar: 6, kunci: "uji" } });
  const g = K.getar(100, o);
  tegas(kj.gx === g.x && kj.gy === g.y, "jalur memakai getar yang sama");
  const p = { x: 900, y: 520 }, q = K.keDunia(kj, K.keLayar(kj, p));
  dekat(q.x, p.x, 1e-9, "kebalikan dengan getar");
  tegas(!/Math\.random|Date\.now|setTimeout|requestAnimationFrame/.test(readFileSync(join(akar, "scripts", "kamera.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")), "kamera.js memakai sumber waktu atau acak terlarang");
});

daftar("(g) validasi argumen: galat jelas untuk masukan rusak", () => {
  galat(() => K.jalur(NaN, titik, OPT), "frame harus angka", "frame NaN");
  galat(() => K.jalur(0, titik, { fps: FPS }), "'lebar'", "tanpa lebar");
  galat(() => K.jalur(0, [], OPT), "butuh >= 1 titik", "tanpa titik");
  galat(() => K.jalur(0, [{ pada: 5, x: 0, y: 0 }, { pada: 5, x: 1, y: 1 }], OPT), "naik tegas", "pada tidak naik");
  galat(() => K.jalur(0, [{ pada: 0, x: 0, y: 0, zoom: 0 }], OPT), "zoom harus angka positif", "zoom nol");
  galat(() => K.jalur(0, [{ pada: 0, x: "a", y: 0 }], OPT), ".x dan .y", "x bukan angka");
  galat(() => K.jalur(0, titik, { ...OPT, getar: { besar: 2 }, fps: undefined }), "'fps'", "getar tanpa fps");
  galat(() => K.bingkaiKe({ x: 0, y: 0, w: 0, h: 10 }, OPT), "w dan h positif", "kotak kosong");
  galat(() => K.bingkaiKe({ x: 0, y: 0, w: 10, h: 10 }, { ...OPT, margin: 400 }), "margin terlalu besar", "margin besar");
  galat(() => K.keLayar({}, { x: 0, y: 0 }), "keadaan kamera tidak sah", "keadaan rusak");
  galat(() => K.keDunia(K.jalur(0, titik, OPT), { x: 1 }), "titik harus", "titik rusak");
  galat(() => K.getar(0, { kunci: "a", fps: 30 }), "'besar'", "getar tanpa besar");
  galat(() => K.periksaLaju(titik, { lebar: W, tinggi: H }), "'fps'", "periksaLaju tanpa fps");
});

// ---- still templat (Chromium dan ffmpeg)
const props = j("props.json");
async function still(frame, keluar, berkasProps) {
  const r = await jalankan(["bun", renderMjs, join(dirT, "index.html"), "--props-file", berkasProps, "--still", String(frame), "--out", keluar]);
  tegas(r.kode === 0, `render still ${frame} exit ${r.kode}: ${r.err}`);
  return readFileSync(keluar);
}
async function piksel(png, x, y) {
  const r = Bun.spawn(["ffmpeg", "-v", "error", "-i", png, "-vf", `crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { stdout: "pipe", stderr: "pipe" });
  const buf = Buffer.from(await new Response(r.stdout).arrayBuffer());
  await r.exited;
  tegas(buf.length === 3, `piksel (${x},${y}) tidak terbaca`);
  return [buf[0], buf[1], buf[2]];
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const SASARAN = ["#f97316", "#22c55e", "#38bdf8", "#e879f9"];
const dekatWarna = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 2);

daftar("(h) templat: props.json bawaan sah dan punya kunci yang dibaca (kurangiGerak, getar)", () => {
  const p = JSON.parse(readFileSync(join(dirT, "props.json"), "utf8"));
  tegas(p.kurangiGerak === false && p.getar === 0, "props bawaan");
  tegas(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)|\/home\//.test(readFileSync(join(dirT, "index.html"), "utf8")), "templat memuat URL atau jalur lokal");
  writeFileSync(props, JSON.stringify(p));
});

daftar("(i) templat: dua still identik md5; piksel pusat bingkai pada frame ketukan = warna objek sasaran", async () => {
  const a = await still(180, j("a.png"), props), b = await still(180, j("b.png"), props);
  tegas(md5(a) === md5(b), "dua render frame 180 tidak identik");
  const ketukan = [[0, 0], [30, 0], [180, 1], [360, 2], [540, 3], [600, 3]];
  for (const [f, i] of ketukan) {
    const png = f === 180 ? j("a.png") : (await still(f, j(`k${f}.png`), props), j(`k${f}.png`));
    const px = await piksel(png, W / 2, H / 2);
    tegas(dekatWarna(px, hex(SASARAN[i])), `frame ${f}: piksel pusat ${px} != sasaran ${i} ${SASARAN[i]}`);
  }
  const tengah = await still(120, j("t.png"), props);
  tegas(md5(tengah) !== md5(a), "frame di tengah perjalanan harus berbeda dari frame ketukan");
});

daftar("(j) templat dengan kurangiGerak: frame 179 masih panel pertama, frame 180 panel kedua (potong)", async () => {
  writeFileSync(j("kg.json"), JSON.stringify({ kurangiGerak: true, getar: 4 }));
  await still(179, j("kg179.png"), j("kg.json")); await still(180, j("kg180.png"), j("kg.json"));
  tegas(dekatWarna(await piksel(j("kg179.png"), W / 2, H / 2), hex(SASARAN[0])), "frame 179 harus orange");
  tegas(dekatWarna(await piksel(j("kg180.png"), W / 2, H / 2), hex(SASARAN[1])), "frame 180 harus hijau");
});

let gagal = 0;
const mulai = Date.now();
try {
  for (const [nama, fn] of uji) {
    try {
      await fn();
      console.log(`ok   ${nama}`);
    } catch (e) {
      gagal++;
      console.log(`GAGAL ${nama}\n      ${String(e.message).split("\n").join("\n      ")}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(gagal ? `\n${gagal} uji gagal` : `\nsemua ${uji.length} uji lolos`, `(${((Date.now() - mulai) / 1000).toFixed(1)} detik)`);
process.exit(gagal ? 1 : 0);
