#!/usr/bin/env bun
/**
 * uji-lembar.mjs — uji lembar kontak (scripts/lembar.mjs):
 *   (a) pilihFrame/tataLetak murni: --frame, --rentang, --rata (pertama dan terakhir termasuk),
 *       --sekitar (pembuangan di luar rentang), galat argumen;
 *   (b) lembar 8 frame templat contoh-dasar berdimensi tepat (kolom x baris x sel) dan manifest benar;
 *   (c) md5 PNG lembar dan manifest sama pada dua kali jalan;
 *   (d) piksel tiap sel (dipotong ke rawvideo rgb24) identik dengan `render.mjs --still` frame itu pada
 *       ukuran sama (skala = lebar sel / lebar komposisi);
 *   (d2) hal yang sama di sekitar transisi templat transisi-galeri;
 *   (e) frame di luar rentang dan argumen tak sah: kode keluar 2 tanpa berkas keluaran;
 *   (f) permintaan jaringan diblokir: kode keluar 3 tanpa berkas keluaran.
 * Tanpa jaringan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-lembar.mjs
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pilihFrame, tataLetak } from "./lembar.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const lembarCli = join(akar, "scripts", "lembar.mjs");
const renderCli = join(akar, "scripts", "render.mjs");
const contoh = join(akar, "templates", "contoh-dasar", "index.html");
const runtimeJs = join(akar, "scripts", "runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-lembar-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).arrayBuffer(), new Response(p.stderr).text(), p.exited]);
  return { out: Buffer.from(out), err, kode };
}
const md5 = (buf) => new Bun.CryptoHasher("md5").update(buf).digest("hex");
const md5Berkas = (f) => md5(readFileSync(f));
function lempar(fn) {
  try { fn(); } catch (e) { return e; }
  return null;
}
async function rgb(png, filter) {
  const r = await jalankan(["ffmpeg", "-v", "error", "-i", png, ...(filter ? ["-vf", filter] : []), "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
  tegas(r.kode === 0, `ffmpeg rgb gagal: ${r.err}`);
  return md5(r.out);
}

const hasil = [];
async function kasus(nama, fn) {
  const t = Date.now();
  try {
    await fn();
    hasil.push(true);
    console.log(`  ok   ${nama} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) {
    hasil.push(false);
    console.log(`  GAGAL ${nama}: ${e.message}`);
  }
}

try {
  await kasus("(a) pilihFrame dan tataLetak", () => {
    tegas(pilihFrame({ frame: "5,0,9" }, 10).join() === "5,0,9", "--frame");
    tegas(pilihFrame({ rentang: "2:10:4" }, 20).join() === "2,6,10", "--rentang langkah");
    tegas(pilihFrame({ rentang: "3:5" }, 20).join() === "3,4,5", "--rentang bawaan");
    const r = pilihFrame({ rata: "4" }, 31);
    tegas(r.join() === "0,10,20,30", `--rata: ${r}`);
    tegas(pilihFrame({ rata: "2" }, 5).join() === "0,4", "--rata 2");
    tegas(pilihFrame({ sekitar: "10" }, 100).join() === "8,9,10,11,12", "--sekitar bawaan");
    tegas(pilihFrame({ sekitar: "1:2:5" }, 100).join() === "1,6,11", "--sekitar dipotong di bawah 0");
    for (const [p, d] of [[{ frame: "10" }, 10], [{ frame: "-1" }, 10], [{ frame: "a" }, 10], [{ rentang: "5:2" }, 10],
      [{ rentang: "0:20" }, 10], [{ rata: "1" }, 10], [{ rata: "11" }, 10], [{ sekitar: "10" }, 10], [{}, 10],
      [{ frame: "1", rata: "2" }, 10], [{ rentang: "0:1:0" }, 10]]) {
      tegas(lempar(() => pilihFrame(p, d)) !== null, `harus ditolak: ${JSON.stringify(p)}`);
    }
    const t = tataLetak(7, 3, 20, 10);
    tegas(t.baris === 3 && t.lebar === 60 && t.tinggi === 30, "dimensi tata letak");
    tegas(t.sel[6].x === 0 && t.sel[6].y === 20 && t.sel[4].x === 20 && t.sel[4].y === 10, "posisi sel");
  });

  const frames = [0, 1, 30, 59, 90, 91, 150, 179];
  const lebarSel = 320;
  const tinggiSel = 180;
  const kolom = 3;
  const jalanLembar = (nama) => jalankan(["bun", lembarCli, contoh, "--frame", frames.join(","), "--kolom", String(kolom), "--lebar-sel", String(lebarSel), "--out", j(nama)]);

  await kasus("(b) dimensi lembar dan manifest", async () => {
    const r = await jalanLembar("a.png");
    tegas(r.kode === 0, `lembar gagal (${r.kode}): ${r.err}`);
    const baris = Math.ceil(frames.length / kolom);
    const dim = await jalankan(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", j("a.png")]);
    tegas(dim.out.toString().trim() === `${kolom * lebarSel},${baris * tinggiSel}`, `dimensi PNG: ${dim.out.toString().trim()}`);
    const m = JSON.parse(readFileSync(j("a.json"), "utf8"));
    tegas(m.kolom === kolom && m.baris === baris && m.lebarSel === lebarSel && m.tinggiSel === tinggiSel, "manifest ukuran");
    tegas(m.lebar === kolom * lebarSel && m.tinggi === baris * tinggiSel && m.fps === 30 && m.durasiFrame === 180, "manifest lembar");
    tegas(m.sel.length === frames.length, "jumlah sel");
    m.sel.forEach((s, i) => {
      tegas(s.indeks === i && s.frame === frames[i], `frame sel ${i}`);
      tegas(Math.abs(s.detik - frames[i] / 30) < 1e-6, `detik sel ${i}: ${s.detik}`);
      tegas(s.x === (i % kolom) * lebarSel && s.y === Math.floor(i / kolom) * tinggiSel && s.lebar === lebarSel && s.tinggi === tinggiSel, `posisi sel ${i}`);
    });
  });

  await kasus("(c) byte-identik antar-jalan", async () => {
    const r = await jalanLembar("b.png");
    tegas(r.kode === 0, `lembar gagal (${r.kode}): ${r.err}`);
    tegas(md5Berkas(j("a.png")) === md5Berkas(j("b.png")), "md5 PNG lembar berbeda");
    tegas(md5Berkas(j("a.json")) === md5Berkas(j("b.json")), "manifest berbeda");
  });

  await kasus("(d) sel identik piksel dengan render --still", async () => {
    const m = JSON.parse(readFileSync(j("a.json"), "utf8"));
    const skala = String(lebarSel / 1280);
    for (const s of m.sel) {
      const still = j(`still-${s.frame}.png`);
      const r = await jalankan(["bun", renderCli, contoh, "--still", String(s.frame), "--skala", skala, "--out", still]);
      tegas(r.kode === 0, `--still ${s.frame} gagal: ${r.err}`);
      const dariLembar = await rgb(j("a.png"), `crop=${s.lebar}:${s.tinggi}:${s.x}:${s.y}`);
      tegas(dariLembar === await rgb(still), `sel ${s.indeks} (frame ${s.frame}) berbeda dari --still`);
    }
  });

  await kasus("(d2) sel identik --still di sekitar transisi (transisi-galeri, tempat efek awal-dingin teramati)", async () => {
    const galeri = join(akar, "templates", "transisi-galeri", "index.html");
    const r = await jalankan(["bun", lembarCli, galeri, "--sekitar", "245:2", "--lebar-sel", "320", "--kolom", "5", "--out", j("g.png")]);
    tegas(r.kode === 0, `lembar gagal (${r.kode}): ${r.err}`);
    const m = JSON.parse(readFileSync(j("g.json"), "utf8"));
    tegas(m.sel.map((s) => s.frame).join() === "243,244,245,246,247", "frame sekitar");
    const skala = String(320 / m.lebarKomposisi);
    for (const s of m.sel) {
      const still = j(`g-still-${s.frame}.png`);
      const st = await jalankan(["bun", renderCli, galeri, "--still", String(s.frame), "--skala", skala, "--out", still]);
      tegas(st.kode === 0, `--still ${s.frame} gagal: ${st.err}`);
      tegas(await rgb(j("g.png"), `crop=${s.lebar}:${s.tinggi}:${s.x}:${s.y}`) === await rgb(still), `sel ${s.indeks} (frame ${s.frame}) berbeda dari --still`);
    }
  });

  await kasus("(e) argumen dan rentang tak sah: kode 2 tanpa berkas", async () => {
    for (const a of [["--frame", "0,180"], ["--rata", "181"], ["--sekitar", "180"], ["--rentang", "0:500"], ["--frame", "x"], [], ["--frame", "0", "--rata", "2"], ["--frame", "0", "--lebar-sel", "2000"], ["--frame", "0", "--kolom", "0"]]) {
      const r = await jalankan(["bun", lembarCli, contoh, ...a, "--out", j("tak-sah.png")]);
      tegas(r.kode === 2, `${a.join(" ")}: kode ${r.kode}, diharapkan 2 (${r.err.trim().split("\n")[0]})`);
    }
    tegas(!existsSync(j("tak-sah.png")) && !existsSync(j("tak-sah.json")), "berkas keluaran tidak boleh ada");
    tegas(!readdirSync(tmp).some((n) => n.includes(".tmp-")), "tidak ada berkas sementara tersisa");
  });

  await kasus("(f) jaringan diblokir: kode 3 tanpa berkas", async () => {
    const k = j("jaringan.html");
    writeFileSync(k, `<!doctype html><meta charset="utf-8"><body><script src="${runtimeJs}"></script><script>` +
      `defineVideo({ width: 160, height: 90, fps: 10, durationInFrames: 5, render(f) { if (f === 0) fetch("http://127.0.0.1:9/x").catch(() => {}); } });</script>`);
    const r = await jalankan(["bun", lembarCli, k, "--frame", "0,1", "--out", j("jaringan.png")]);
    tegas(r.kode === 3, `kode ${r.kode}, diharapkan 3: ${r.err}`);
    tegas(!existsSync(j("jaringan.png")) && !existsSync(j("jaringan.json")), "berkas keluaran tidak boleh ada");
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const lolos = hasil.filter(Boolean).length;
console.log(`\nuji-lembar: ${lolos}/${hasil.length} lolos`);
process.exit(lolos === hasil.length ? 0 : 1);
