#!/usr/bin/env bun
/**
 * uji-tokoh-contoh.mjs — uji ringan templat templates/tokoh-contoh (tokoh geometris asli di atas
 * window.Tokoh, scripts/tokoh.js): props.json terbaca, panjang 240 frame, dua still frame yang sama
 * identik byte, frame berbeda memberi gambar berbeda, idle hidup tanpa kurangiGerak dan mati dengan
 * kurangiGerak (dua frame sebelum kunci pertama identik), dan ASET.md menyatakan karya asli bertanggal.
 * Butuh Chromium. Di bawah 60 detik. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-tokoh-contoh.mjs
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirT = join(akar, "templates", "tokoh-contoh");
const renderMjs = join(akar, "scripts", "render.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-tokoh-contoh-"));
const j = (...p) => join(tmp, ...p);
const md5 = (buf) => createHash("md5").update(buf).digest("hex");
const tegas = (k, pesan) => { if (!k) throw new Error(pesan); };

async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
async function still(frame, keluar, berkasProps) {
  const r = await jalankan(["bun", renderMjs, join(dirT, "index.html"), "--props-file", berkasProps, "--still", String(frame), "--out", keluar]);
  tegas(r.kode === 0, `render still ${frame} exit ${r.kode}: ${r.err}`);
  return readFileSync(keluar);
}

const uji = [];
const daftar = (nama, fn) => uji.push([nama, fn]);
const props = join(dirT, "props.json");
writeFileSync(j("kurangi.json"), JSON.stringify({ kurangiGerak: true }));

daftar("(a) berkas templat: props.json sah, ASET.md menyatakan karya asli bertanggal 2026-12-06", async () => {
  tegas(JSON.parse(readFileSync(props, "utf8")).kurangiGerak === false, "props.json bawaan harus kurangiGerak false");
  const aset = readFileSync(join(dirT, "ASET.md"), "utf8");
  tegas(/karya asli/i.test(aset) && aset.includes("2026-12-06"), "ASET.md harus menyatakan karya asli dan tanggalnya");
});
daftar("(b) durasi 240 frame: still 239 ada, still 240 ditolak", async () => {
  await still(239, j("akhir.png"), props);
  const r = await jalankan(["bun", renderMjs, join(dirT, "index.html"), "--props-file", props, "--still", "240", "--out", j("luar.png")]);
  tegas(r.kode !== 0, "frame 240 harus ditolak (durasi 240 frame)");
});
daftar("(c) dua still frame yang sama identik byte", async () => {
  for (const f of [70, 150, 230]) {
    const a = await still(f, j(`a${f}.png`), props), b = await still(f, j(`b${f}.png`), props);
    tegas(md5(a) === md5(b), `dua render frame ${f} tidak identik`);
  }
});
daftar("(d) pose dan emosi berganti: frame di tiap segmen berbeda satu sama lain", async () => {
  const md = new Set();
  for (const f of [30, 70, 120, 170, 230]) md.add(md5(await still(f, j(`s${f}.png`), props)));
  tegas(md.size === 5, `lima segmen harus lima gambar berbeda, dapat ${md.size}`);
});
daftar("(e) idle hidup tanpa kurangiGerak, mati dengan kurangiGerak (frame 5 dan 30 sebelum kunci pertama)", async () => {
  const n1 = md5(await still(5, j("n5.png"), props)), n2 = md5(await still(30, j("n30.png"), props));
  tegas(n1 !== n2, "napas idle harus membedakan frame 5 dan 30");
  const k1 = md5(await still(5, j("k5.png"), j("kurangi.json"))), k2 = md5(await still(30, j("k30.png"), j("kurangi.json")));
  tegas(k1 === k2, "kurangiGerak harus menghilangkan napas dan kedip: frame 5 dan 30 harus sama");
});

let gagal = 0;
try {
  for (const [nama, fn] of uji) {
    try { await fn(); console.log(`ok   ${nama}`); }
    catch (e) { gagal++; console.log(`GAGAL ${nama}\n     ${e.message}`); }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(gagal === 0 ? `\nsemua ${uji.length} uji tokoh-contoh lolos` : `\n${gagal} dari ${uji.length} uji gagal`);
process.exit(gagal === 0 ? 0 : 1);
