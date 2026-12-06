#!/usr/bin/env bun
/**
 * video-terprogram / lembar.mjs — lembar kontak: banyak frame komposisi dalam satu PNG.
 *
 *   bun lembar.mjs <komposisi.html|URL> --out lembar.png
 *        (--frame a,b,c | --rentang a:b[:langkah] | --rata N | --sekitar F[:k[:langkah]])
 *        [--kolom N] [--lebar-sel PX] [--manifest lembar.json]
 *        [--props JSON | --props-file F] [--browser PATH] [--izinkan-jaringan]
 *
 * Semua frame ditangkap dalam SATU sesi Chromium (render-sesi.mjs), dengan pemanasan dan penskalaan yang
 * sama dengan `render.mjs --still`, sehingga setiap sel identik piksel dengan still frame itu pada ukuran
 * yang sama. Sel disusun ffmpeg (filter tile, tanpa drawtext, tanpa font sistem) menjadi satu PNG; parameter
 * encode dikunci dan metadata dibuang, jadi berkas sama byte demi byte antar-jalan. Manifest JSON
 * (indeks sel, frame, detik, posisi dan ukuran) ditulis di samping PNG.
 *
 * Kode keluar: 0 sukses; 1 galat; 2 argumen salah atau frame di luar rentang (tanpa berkas keluaran);
 * 3 ada permintaan jaringan yang diblokir. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, resolve } from "node:path";
import { cariBrowser } from "./browser.js";
import { JaringanDiblokir, bukaSesi, buatJaring, filterPerkecil, hostAsal, urlKomposisi } from "./render-sesi.mjs";

export const BATAS_SEL = 200;
export const LEBAR_SEL_BAWAAN = 320;
export const KOLOM_BAWAAN = 4;

const PETUNJUK = `Pemakaian:
  bun lembar.mjs <komposisi.html|URL> --out lembar.png (--frame a,b,c | --rentang a:b[:langkah] | --rata N | --sekitar F[:k[:langkah]]) [opsi]
Pilih tepat satu pemilih frame:
  --frame a,b,c           daftar frame (urutan dipertahankan)
  --rentang a:b[:langkah] a sampai b inklusif, langkah bawaan 1
  --rata N                N frame merata, termasuk frame pertama dan terakhir (N >= 2)
  --sekitar F[:k[:langkah]]  F dan k frame di kiri-kanannya berjarak langkah (k bawaan 2, langkah bawaan 1); yang di luar rentang dibuang
Opsi: --kolom N (bawaan min(jumlah sel, ${KOLOM_BAWAAN})), --lebar-sel PX (bawaan ${LEBAR_SEL_BAWAAN}, maksimal lebar komposisi),
      --manifest F (bawaan: --out dengan ekstensi .json), --props JSON | --props-file F,
      --browser PATH, --izinkan-jaringan
Maksimal ${BATAS_SEL} sel. Kode keluar: 2 argumen/frame tidak sah, 3 jaringan diblokir.`;

class GalatArgumen extends Error {}
const tak = (pesan) => { throw new GalatArgumen(pesan); };

function bulatNonNeg(teks, nama) {
  if (!/^\d+$/.test(String(teks).trim())) tak(`${nama} bukan bilangan bulat >= 0: "${teks}"`);
  return Number(teks);
}
function bulatPositif(teks, nama) {
  const n = bulatNonNeg(teks, nama);
  if (n < 1) tak(`${nama} harus >= 1: "${teks}"`);
  return n;
}

/**
 * Terjemahkan pemilih frame menjadi daftar frame, divalidasi terhadap durasi komposisi.
 * Fungsi murni (tanpa browser) supaya bisa diuji langsung.
 * @param {{frame?: string, rentang?: string, rata?: string, sekitar?: string}} p tepat satu terisi
 * @param {number} durasi durationInFrames
 * @returns {number[]}
 */
export function pilihFrame(p, durasi) {
  const dipakai = ["frame", "rentang", "rata", "sekitar"].filter((k) => p[k] !== undefined);
  if (dipakai.length !== 1) tak("pakai tepat satu dari --frame, --rentang, --rata, --sekitar");
  const maks = durasi - 1;
  let hasil;
  if (p.frame !== undefined) {
    hasil = p.frame.split(",").map((s) => bulatNonNeg(s, "--frame"));
  } else if (p.rentang !== undefined) {
    const b = p.rentang.split(":");
    if (b.length < 2 || b.length > 3) tak(`--rentang harus a:b[:langkah]: "${p.rentang}"`);
    const a = bulatNonNeg(b[0], "--rentang a");
    const z = bulatNonNeg(b[1], "--rentang b");
    const l = b[2] === undefined ? 1 : bulatPositif(b[2], "--rentang langkah");
    if (z < a) tak(`--rentang: b (${z}) lebih kecil dari a (${a})`);
    if (Math.floor((z - a) / l) + 1 > BATAS_SEL) tak(`--rentang menghasilkan lebih dari ${BATAS_SEL} sel`);
    hasil = [];
    for (let f = a; f <= z; f += l) hasil.push(f);
  } else if (p.rata !== undefined) {
    const n = bulatPositif(p.rata, "--rata");
    if (n < 2) tak("--rata minimal 2 (frame pertama dan terakhir)");
    if (n > durasi) tak(`--rata ${n} melebihi jumlah frame komposisi (${durasi})`);
    if (n > BATAS_SEL) tak(`--rata melebihi batas ${BATAS_SEL} sel`);
    hasil = Array.from({ length: n }, (_, i) => Math.round((i * maks) / (n - 1)));
  } else {
    const b = p.sekitar.split(":");
    if (b.length > 3) tak(`--sekitar harus F[:k[:langkah]]: "${p.sekitar}"`);
    const f0 = bulatNonNeg(b[0], "--sekitar F");
    const k = b[1] === undefined ? 2 : bulatNonNeg(b[1], "--sekitar k");
    const l = b[2] === undefined ? 1 : bulatPositif(b[2], "--sekitar langkah");
    if (f0 > maks) tak(`--sekitar F=${f0} di luar 0..${maks}`);
    if (2 * k + 1 > BATAS_SEL) tak(`--sekitar menghasilkan lebih dari ${BATAS_SEL} sel`);
    hasil = [];
    for (let i = -k; i <= k; i++) {
      const f = f0 + i * l;
      if (f >= 0 && f <= maks) hasil.push(f);
    }
  }
  if (hasil.length === 0) tak("tidak ada frame terpilih");
  if (hasil.length > BATAS_SEL) tak(`lebih dari ${BATAS_SEL} sel`);
  const luar = hasil.filter((f) => f > maks);
  if (luar.length) tak(`frame di luar 0..${maks}: ${luar.join(", ")}`);
  return hasil;
}

/** Tata letak sel: baris-demi-baris dari kiri atas, tanpa jarak. */
export function tataLetak(jumlah, kolom, lebarSel, tinggiSel) {
  const baris = Math.ceil(jumlah / kolom);
  const sel = Array.from({ length: jumlah }, (_, i) => ({
    x: (i % kolom) * lebarSel, y: Math.floor(i / kolom) * tinggiSel, lebar: lebarSel, tinggi: tinggiSel,
  }));
  return { kolom, baris, lebar: kolom * lebarSel, tinggi: baris * tinggiSel, sel };
}

async function ffmpegPng(argumen, masukan) {
  const p = Bun.spawn(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...argumen], {
    stdin: masukan ? "pipe" : "ignore", stdout: "pipe", stderr: "pipe",
  });
  if (masukan) { p.stdin.write(masukan); await p.stdin.end(); }
  const [keluar, galat, kode] = await Promise.all([new Response(p.stdout).arrayBuffer(), new Response(p.stderr).text(), p.exited]);
  if (kode !== 0) throw new Error(`ffmpeg gagal (exit ${kode}):\n${galat.trim()}`);
  return Buffer.from(keluar);
}

// Perkecil satu PNG dengan filter dan parameter yang sama dengan `render.mjs --still --skala < 1`.
const perkecilPng = (buf, w, h) => ffmpegPng(["-f", "image2pipe", "-c:v", "png", "-i", "-",
  "-vf", filterPerkecil(w, h), "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], buf);

function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        out: { type: "string" }, manifest: { type: "string" },
        frame: { type: "string" }, rentang: { type: "string" }, rata: { type: "string" }, sekitar: { type: "string" },
        kolom: { type: "string" }, "lebar-sel": { type: "string" },
        props: { type: "string" }, "props-file": { type: "string" },
        browser: { type: "string" }, "izinkan-jaringan": { type: "boolean", default: false },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    return keluarGalat(`${e.message}\n${PETUNJUK}`, 2);
  }
  const { values: o, positionals } = args;
  if (o.help) { console.log(PETUNJUK); return process.exit(0); }
  let url, props = {}, kolomOpt, lebarOpt;
  try {
    if (positionals.length !== 1) tak("harus tepat satu komposisi");
    if (!o.out) tak("--out wajib");
    if (o.props && o["props-file"]) tak("pakai salah satu: --props atau --props-file");
    try {
      if (o.props) props = JSON.parse(o.props);
      else if (o["props-file"]) props = JSON.parse(readFileSync(o["props-file"], "utf8"));
    } catch (e) { tak(`props bukan JSON valid: ${e.message}`); }
    if (props === null || typeof props !== "object" || Array.isArray(props)) tak("props harus objek JSON");
    if (o.kolom !== undefined) kolomOpt = bulatPositif(o.kolom, "--kolom");
    if (o["lebar-sel"] !== undefined) lebarOpt = bulatPositif(o["lebar-sel"], "--lebar-sel");
    try { url = urlKomposisi(positionals[0]); } catch (e) { tak(e.message); }
    // pemilih diperiksa bentuknya dulu (durasi besar semu); pemeriksaan rentang menyusul setelah sesi terbuka
    pilihFrame({ frame: o.frame, rentang: o.rentang, rata: o.rata, sekitar: o.sekitar }, Number.MAX_SAFE_INTEGER);
  } catch (e) {
    if (e instanceof GalatArgumen) return keluarGalat(`${e.message}\n${PETUNJUK}`, 2);
    throw e;
  }
  return jalankan(o, positionals[0], url, props, kolomOpt, lebarOpt);
}

function keluarGalat(pesan, kode) {
  console.error(`lembar.mjs: ${pesan}`);
  process.exit(kode);
}

async function jalankan(o, arg, url, props, kolomOpt, lebarOpt) {
  process.exit(await jalankanInti(o, arg, url, props, kolomOpt, lebarOpt));
}

async function jalankanInti(o, arg, url, props, kolomOpt, lebarOpt) {
  let exe;
  try { exe = cariBrowser(o.browser); } catch (e) { console.error(`lembar.mjs: ${e.message}`); return e.kode ?? 1; }
  if (o["izinkan-jaringan"]) console.error("peringatan: --izinkan-jaringan aktif; permintaan jaringan tidak diblokir, hasil bisa tidak deterministik");
  const jaring = buatJaring({ izinkan: o["izinkan-jaringan"], asalKomposisi: hostAsal(arg) });
  const keluar = resolve(o.out);
  const berkasManifest = resolve(o.manifest ?? join(dirname(keluar), basename(keluar, extname(keluar)) + ".json"));
  let sesi = null;
  let tmp = null;
  let kode = 0;
  const t0 = Date.now();
  try {
    sesi = await bukaSesi({ url, props, exe, jaring, skalaRaster: 1, tangkap: "png" });
    const { cfg } = sesi;
    let frames;
    try {
      frames = pilihFrame({ frame: o.frame, rentang: o.rentang, rata: o.rata, sekitar: o.sekitar }, cfg.durationInFrames);
      if (lebarOpt !== undefined && lebarOpt > cfg.width) tak(`--lebar-sel ${lebarOpt} melebihi lebar komposisi (${cfg.width})`);
    } catch (e) {
      if (e instanceof GalatArgumen) { console.error(`lembar.mjs: ${e.message}`); return 2; }
      throw e;
    }
    const lebarSel = lebarOpt ?? Math.min(LEBAR_SEL_BAWAAN, cfg.width);
    // Sama dengan --skala di render.mjs: tangkap pada skala 1, perkecil dengan ffmpeg bila < 1.
    const skala = lebarSel / cfg.width;
    const w = Math.round(cfg.width * skala);
    const h = Math.round(cfg.height * skala);
    const kolom = Math.min(kolomOpt ?? KOLOM_BAWAAN, frames.length);
    const tata = tataLetak(frames.length, kolom, w, h);

    tmp = mkdtempSync(join(tmpdir(), "awvd-lembar-"));
    // Pemanasan sekali di frame terpilih pertama (sama dengan --still); tangkapan berurutan sesudahnya
    // identik dengan still tiap frame (dibuktikan scripts/uji-lembar.mjs).
    await sesi.hangatkan(frames[0]);
    for (let i = 0; i < frames.length; i++) {
      let buf = await sesi.ambil(frames[i]);
      if (skala < 1) buf = await perkecilPng(buf, w, h);
      writeFileSync(join(tmp, `sel-${String(i).padStart(4, "0")}.png`), buf);
    }
    const tmpLembar = join(tmp, "lembar.png");
    // Parameter dikunci agar byte-identik antar-jalan: tanpa metadata, bitexact, kompresi tetap.
    await ffmpegPng(["-framerate", "1", "-i", join(tmp, "sel-%04d.png"),
      "-vf", `tile=${tata.kolom}x${tata.baris}:padding=0:margin=0:color=black`, "-frames:v", "1",
      "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact",
      "-c:v", "png", "-compression_level", "9", "-f", "image2", tmpLembar]);
    const manifest = {
      versi: 1,
      komposisi: basename(arg),
      lebarKomposisi: cfg.width, tinggiKomposisi: cfg.height, fps: cfg.fps, durasiFrame: cfg.durationInFrames,
      kolom: tata.kolom, baris: tata.baris, lebarSel: w, tinggiSel: h, lebar: tata.lebar, tinggi: tata.tinggi,
      sel: frames.map((f, i) => ({ indeks: i, frame: f, detik: Number((f / cfg.fps).toFixed(6)), ...tata.sel[i] })),
    };
    mkdirSync(dirname(keluar), { recursive: true });
    mkdirSync(dirname(berkasManifest), { recursive: true });
    // tulis lewat berkas bernama sementara di folder tujuan lalu rename: tidak ada berkas parsial
    const sementaraPng = `${keluar}.tmp-${process.pid}`;
    const sementaraJson = `${berkasManifest}.tmp-${process.pid}`;
    try {
      writeFileSync(sementaraPng, readFileSync(tmpLembar));
      writeFileSync(sementaraJson, `${JSON.stringify(manifest, null, 2)}\n`);
      renameSync(sementaraPng, keluar);
      renameSync(sementaraJson, berkasManifest);
    } finally {
      rmSync(sementaraPng, { force: true });
      rmSync(sementaraJson, { force: true });
    }
    console.error(`lembar ${frames.length} frame (${tata.kolom}x${tata.baris} sel ${w}x${h}) -> ${o.out} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    if (jaring.ada()) {
      let pesan = `lembar.mjs: ${jaring.pesan()}`;
      if (!(e instanceof JaringanDiblokir)) pesan += `\ngalat yang menyertai: ${e.message}`;
      console.error(pesan);
      kode = 3;
    } else {
      console.error(`lembar.mjs: ${e.message}`);
      kode = 1;
    }
  } finally {
    if (sesi) await sesi.tutup();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
  return kode;
}

if (import.meta.main) main();
