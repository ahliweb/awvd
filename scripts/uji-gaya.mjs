#!/usr/bin/env bun
/**
 * uji-gaya.mjs — uji modul gaya.js: fungsi murni dan ber-seed, halftone monoton, lebar ujung
 * pita, didih konstan per kelompok, kurangiGerak tanpa didih, keluaran lolos daftar-izin SVG
 * (aset-svg.js), validasi argumen, dan dua still templat kolase-kertas (md5 identik).
 * Tanpa jaringan dan tanpa dependensi tambahan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-gaya.mjs
 */
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bersihkanSvg, periksaSvg } from "./aset-svg.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const templat = join(akar, "templates", "kolase-kertas", "index.html");
const tmp = mkdtempSync(join(tmpdir(), "awvd-gaya-"));

// runtime.js dulu (didih memakai benihDidih), lalu gaya.js, dengan window/document tiruan
const tiruan = () => ({ setAttribute() {}, appendChild() {}, style: {} });
globalThis.window = { location: { search: "" } };
globalThis.document = { readyState: "complete", createElement: tiruan, head: tiruan(), documentElement: tiruan() };
await import(pathToFileURL(join(akar, "scripts", "runtime.js")).href);
await import(pathToFileURL(join(akar, "scripts", "gaya.js")).href);
const G = globalThis.window.Gaya;

function tegas(kondisi, pesan) { if (!kondisi) throw new Error(pesan); }
function melempar(fn, pola, nama) {
  try { fn(); } catch (e) { tegas(pola.test(e.message), `${nama}: pesan tak sesuai: ${e.message}`); return; }
  throw new Error(`${nama}: seharusnya melempar galat`);
}
const sha = (b) => createHash("md5").update(b).digest("hex");
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
async function still(nomor, props, nama) {
  const f = join(tmp, nama + ".png");
  const r = await jalankan(["bun", renderCli, templat, "--out", f, "--still", String(nomor), "--props", JSON.stringify(props)]);
  tegas(r.kode === 0, `render still ${nomor} gagal: ${r.err}`);
  return sha(readFileSync(f));
}
const jarak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

const pasPita = [{ x: 40, y: 200 }, { x: 160, y: 120 }, { x: 300, y: 220 }, { x: 420, y: 140 }];
const semuaKeluaran = (seed) => ({
  halftoneTitik: G.halftone({ lebar: 200, tinggi: 120, jarak: 10, nilai: (x) => x / 200, jitter: 0.2, seed }),
  halftoneGaris: G.halftone({ lebar: 200, tinggi: 120, jarak: 10, nilai: 0.5, bentuk: "garis", jitter: 0.2, seed }),
  bintik: G.kertas({ lebar: 100, tinggi: 80, seed, id: "k1" }),
  serat: G.kertas({ lebar: 100, tinggi: 80, seed, mode: "serat", id: "k2" }),
  potong: G.potongKertas({ lebar: 200, tinggi: 120, seed }).svg,
  pita: G.pita({ titik: pasPita, lebarAwal: 2, lebarMaks: 20, lebarAkhir: 5, getar: 2, seed }).svg,
  guratan: G.guratan({ dari: { x: 10, y: 10 }, ke: { x: 300, y: 40 }, seed }).svg,
});

daftar("(a) murni: panggilan berulang identik; seed sama sama, seed beda beda", () => {
  const a = semuaKeluaran(7), b = semuaKeluaran(7), c = semuaKeluaran(8);
  for (const k of Object.keys(a)) {
    tegas(a[k] === b[k], `${k}: tidak murni`);
    tegas(a[k].length > 40, `${k}: keluaran kosong`);
    // kertas bergantung seed hanya lewat atribut seed (derau dihitung browser)
    tegas(a[k] !== c[k], `${k}: seed berbeda harus menghasilkan keluaran berbeda`);
  }
  // acak-akses: titik ke-i tidak bergantung pada pemanggilan lain
  const p1 = G.titikHalftone({ lebar: 100, tinggi: 100, jitter: 0.3, seed: 3 });
  G.titikHalftone({ lebar: 100, tinggi: 100, jitter: 0.3, seed: 99 });
  tegas(JSON.stringify(p1) === JSON.stringify(G.titikHalftone({ lebar: 100, tinggi: 100, jitter: 0.3, seed: 3 })), "halftone bergantung urutan");
});

daftar("(b) halftone: radius titik monoton terhadap nilai (konstan dan fungsi posisi)", () => {
  // satu nilai konstan per kisi: radius titik (sama untuk semua titik) naik tak turun terhadap nilai
  let sebelum = -1;
  for (let v = 0.05; v <= 1.0001; v += 0.05) {
    const t = G.titikHalftone({ lebar: 120, tinggi: 120, jarak: 12, nilai: v });
    tegas(t.length > 0, `tanpa titik pada v=${v}`);
    const r = t[0].r;
    tegas(t.every((q) => q.r === r), "radius harus seragam untuk nilai konstan");
    tegas(r >= sebelum, `radius turun: v=${v} r=${r} < ${sebelum}`);
    sebelum = r;
  }
  tegas(sebelum > 0, "radius akhir 0");
  tegas(G.titikHalftone({ lebar: 120, tinggi: 120, nilai: 0 }).length === 0, "nilai 0 harus tanpa titik");
  // fungsi posisi: pasangan titik dengan v lebih besar tidak berradius lebih kecil
  const t = G.titikHalftone({ lebar: 300, tinggi: 200, jarak: 10, nilai: (x) => x / 300 });
  for (let i = 1; i < t.length; i++) {
    for (const j of [0, Math.floor(i / 2)]) {
      if (t[i].v > t[j].v) tegas(t[i].r >= t[j].r, "r tidak monoton terhadap v");
    }
  }
  // luas sebanding v: r^2 / maksR^2 ~ v
  const u = G.titikHalftone({ lebar: 100, tinggi: 100, jarak: 10, maksR: 6, nilai: 0.25 })[0];
  tegas(Math.abs(u.r - 3) < 0.01, `r untuk v=0,25 harus 3, dapat ${u.r}`);
});

daftar("(c) pita: lebar di kedua ujung sama dengan parameter (juga dengan getar)", () => {
  for (const getar of [0, 3]) {
    const p = G.pita({ titik: pasPita, lebarAwal: 4, lebarMaks: 22, lebarAkhir: 9, getar, seed: 5 });
    const n = p.tengah.length;
    tegas(Math.abs(jarak(p.kiri[0], p.kanan[0]) - 4) < 1e-9, `lebar awal ${jarak(p.kiri[0], p.kanan[0])}`);
    tegas(Math.abs(jarak(p.kiri[n - 1], p.kanan[n - 1]) - 9) < 1e-9, `lebar akhir ${jarak(p.kiri[n - 1], p.kanan[n - 1])}`);
    // lancip: lebar tengah lebih besar dari kedua ujung
    const tengah = jarak(p.kiri[Math.floor(n * 0.4)], p.kanan[Math.floor(n * 0.4)]);
    tegas(tengah > 9, `bagian tengah tidak lebih lebar: ${tengah}`);
  }
  const lancip = G.pita({ titik: pasPita, lebarMaks: 12 });
  const m = lancip.tengah.length;
  tegas(jarak(lancip.kiri[0], lancip.kanan[0]) === 0 && jarak(lancip.kiri[m - 1], lancip.kanan[m - 1]) === 0, "bawaan harus lancip (0) di ujung");
  // kurva melewati titik kontrol
  tegas(jarak(lancip.tengah[0], pasPita[0]) < 1e-9 && jarak(lancip.tengah[m - 1], pasPita[3]) < 1e-9, "kurva tidak melewati ujung");
});

daftar("(d) didih: seed konstan dalam satu kelompok, berbeda antar-kelompok, guratan mengikuti", () => {
  const o = { fps: 30, fpsDidih: 10 }; // 3 frame per kelompok
  const sd = (f, k = "garis") => G.didih(k, f, o);
  tegas(sd(0) === sd(1) && sd(1) === sd(2), "kelompok 0 harus konstan");
  tegas(sd(3) === sd(4) && sd(4) === sd(5), "kelompok 1 harus konstan");
  tegas(sd(2) !== sd(3), "kelompok berbeda harus berbeda seed");
  tegas(sd(0) !== sd(0, "lain"), "kunci berbeda harus berbeda seed");
  const gr = (f) => G.guratan({ dari: { x: 0, y: 0 }, ke: { x: 200, y: 30 }, seed: sd(f) }).svg;
  tegas(gr(0) === gr(2) && gr(0) !== gr(3), "guratan harus konstan dalam kelompok dan berubah antar-kelompok");
  melempar(() => G.didih("k", 0, { fps: 30, fpsDidih: 0 }), /fpsDidih/, "fpsDidih 0");
});

daftar("(e) kurangiGerak: tanpa didih (seed dan guratan diam di semua frame)", () => {
  const o = { fps: 30, fpsDidih: 10, kurangiGerak: true };
  const s0 = G.didih("garis", 0, o);
  for (const f of [1, 3, 17, 60, 119]) tegas(G.didih("garis", f, o) === s0, `didih aktif pada frame ${f}`);
  tegas(s0 === G.didih("garis", 0, { fps: 30, fpsDidih: 10 }), "seed diam harus seed kelompok pertama");
});

daftar("(f) kertas: seed bilangan bulat tetap pada feTurbulence", () => {
  for (const mode of ["bintik", "serat"]) {
    const s = G.kertas({ lebar: 50, tinggi: 50, seed: 12, mode });
    tegas(/<feTurbulence[^>]* seed="12"/.test(s), `${mode}: seed tidak tertulis`);
    tegas(/feTurbulence/.test(s) && !/seed="[^"]*\./.test(s), `${mode}: seed bukan bilangan bulat`);
  }
  melempar(() => G.kertas({ lebar: 50, tinggi: 50, seed: 3.5 }), /seed.*bulat/, "seed pecahan");
  melempar(() => G.kertas({ lebar: 50, tinggi: 50, mode: "x" }), /mode/, "mode salah");
});

daftar("(g) keluaran hanya memakai elemen dan atribut dalam daftar izin SVG", () => {
  const k = semuaKeluaran(4);
  const potong = G.potongKertas({ lebar: 100, tinggi: 60, seed: 2, keyline: null, bayangan: false }).svg;
  for (const [nama, isi] of [...Object.entries(k), ["potongTanpaKeyline", potong]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">${isi}</svg>`;
    const p = periksaSvg(svg);
    tegas(p.galat.length === 0, `${nama}: ${p.galat.join("; ")}`);
    const b = bersihkanSvg(svg);
    tegas(b.svg !== null && b.dibuang.length === 0, `${nama}: dibuang ${JSON.stringify(b.dibuang)}`);
  }
});

daftar("(h) validasi argumen dan keamanan string", () => {
  melempar(() => G.halftone({ lebar: 0, tinggi: 10 }), /lebar/, "lebar 0");
  melempar(() => G.halftone({ lebar: 10, tinggi: 10, warna: '"><script>' }), /warna/, "warna jahat");
  melempar(() => G.kertas({ lebar: 10, tinggi: 10, id: 'a" onload="x' }), /id/, "id jahat");
  melempar(() => G.potongKertas({ lebar: 10, tinggi: 10, warna: "merah" }), /warna/, "warna nama");
  melempar(() => G.pita({ titik: [{ x: 0, y: 0 }] }), /titik/, "satu titik");
  melempar(() => G.pita({ titik: [{ x: 1, y: 1 }, { x: 1, y: 1 }] }), /berimpit/, "titik berimpit");
  melempar(() => G.guratan({}), /dari/, "tanpa titik");
  melempar(() => G.halftone({ lebar: 10, tinggi: 10, bentuk: "bintang" }), /bentuk/, "bentuk");
  melempar(() => G.halftone({ lebar: 10, tinggi: 10, nilai: "x" }), /nilai/, "nilai bukan angka");
  const t = G.potongKertas({ lebar: 100, tinggi: 50, seed: 1, gerigi: 3 }).titik;
  tegas(t.every((q) => q.x >= -3.01 && q.x <= 103.01 && q.y >= -3.01 && q.y <= 53.01), "gerigi melampaui amplitudo");
  const rata = G.potongKertas({ lebar: 100, tinggi: 50, seed: 1, gerigi: 0 }).titik;
  tegas(rata.every((q) => [0, 100].includes(q.x) || [0, 50].includes(q.y)), "gerigi 0 harus lurus di tepi");
});

daftar("(i) sumber modul tidak memakai Date.now, Math.random, timer, atau animasi CSS", async () => {
  const t = readFileSync(join(akar, "scripts", "gaya.js"), "utf8");
  const kode = t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  tegas(!/Date\.now|Math\.random|setTimeout|setInterval|requestAnimationFrame|performance\.now|animation|transition/.test(kode), "sumber non-deterministik");
  tegas(!/<animate|<set\b/.test(kode), "SMIL dilarang");
});

daftar("(j) templat kolase-kertas: dua still identik (md5), kurangiGerak diam di semua frame", async () => {
  const a = await still(60, {}, "a"), b = await still(60, {}, "b");
  tegas(a === b, "dua still frame 60 harus identik");
  const x = await still(10, {}, "x"), y = await still(90, {}, "y");
  tegas(x !== y, "tanpa kurangiGerak, frame 10 dan 90 harus berbeda");
  const kg1 = await still(10, { kurangiGerak: true }, "kg1"), kg2 = await still(90, { kurangiGerak: true }, "kg2");
  tegas(kg1 === kg2, "kurangiGerak: frame 10 dan 90 harus identik (tanpa gerak dan tanpa didih)");
});

// ----------------------------------------------------------------- jalankan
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
