#!/usr/bin/env bun
/**
 * awvd / cek.mjs — cek komposisi di browser (F7/05, #117).
 *
 * Pemakaian:
 *   bun run cek <komposisi.html> [--sampel N] [--frame a,b] [--props JSON | --props-file F]
 *               [--audiens P[,P2]] [--konteks K] [--json] [--ketat] [--browser PATH]
 *
 * Membuka komposisi di sesi render (bukaSesi dan buatJaring dari render-sesi.mjs: jaringan diblokir
 * sama dengan render), memanggil window.video.renderFrame pada frame sampel, dan melaporkan per elemen
 * dan per frame: teks keluar kanvas (galat), teks di luar area aman, ukuran teks di bawah ukuranTeks,
 * kontras teks terukur dari piksel tangkapan, frame 0 kosong, dan galat halaman (console.error).
 * Aturan murni ada di cek-lib.js; elemen yang bergerak dibanding frame sebelumnya dilewati.
 * Pengecualian per elemen: data-cek-izin="<KODE> <alasan>" pada elemen atau leluhurnya.
 *
 * Kode keluar: 0 tanpa galat; 2 ada galat (atau peringatan dengan --ketat); 1 galat pemakaian
 * atau kegagalan membuka komposisi. Hanya berkas lokal. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cariBrowser } from "./browser.js";
import { bukaSesi, buatJaring, klasifikasiGalat, urlKomposisi } from "./render-sesi.mjs";
import { aturanDariAudiens, dekodePng, evaluasiFrame, formatTabel, rapikanTemuan, suntikkanHtml } from "./cek-lib.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const PENANDA = "\u0001awvd-cek:";
const PETUNJUK = `Pemakaian: bun run cek <komposisi.html> [opsi]
Opsi: --sampel N (frame merata, bawaan 9), --frame a,b (frame tertentu), --props JSON | --props-file F,
      --audiens P[,P2] (bawaan umum), --konteks K (konteks tonton ukuranTeks), --json, --ketat,
      --browser PATH
Kode keluar: 0 tanpa galat; 2 ada galat (atau peringatan dengan --ketat); 1 galat pemakaian.`;

function gagal(pesan, kode = 1) {
  console.error(`cek.mjs: ${pesan}`);
  process.exit(kode);
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      sampel: { type: "string" },
      frame: { type: "string" },
      props: { type: "string" },
      "props-file": { type: "string" },
      audiens: { type: "string" },
      konteks: { type: "string" },
      json: { type: "boolean", default: false },
      ketat: { type: "boolean", default: false },
      browser: { type: "string" },
      bantuan: { type: "boolean", short: "h", default: false },
    },
  });
} catch (e) {
  gagal(`${e.message}\n${PETUNJUK}`);
}
const o = args.values;
if (o.bantuan) { console.log(PETUNJUK); process.exit(0); }
if (args.positionals.length !== 1) gagal(`tepat satu komposisi diperlukan.\n${PETUNJUK}`);
if (o.sampel !== undefined && o.frame !== undefined) gagal("pakai salah satu: --sampel atau --frame");
if (o.props && o["props-file"]) gagal("pakai salah satu: --props atau --props-file");
if (/^https?:\/\//i.test(args.positionals[0])) gagal("hanya berkas komposisi lokal yang didukung (bukan URL http/https)");

let props = {};
try {
  if (o.props) props = JSON.parse(o.props);
  else if (o["props-file"]) props = JSON.parse(readFileSync(o["props-file"], "utf8"));
} catch (e) {
  gagal(`props bukan JSON valid: ${e.message}`);
}
if (props === null || typeof props !== "object" || Array.isArray(props)) gagal("props harus objek JSON");

let jumlahSampel = 9;
if (o.sampel !== undefined) {
  if (!/^\d+$/.test(o.sampel) || Number(o.sampel) < 1) gagal(`--sampel tidak valid: "${o.sampel}" (bilangan bulat >= 1)`);
  jumlahSampel = Number(o.sampel);
}
let frameEksplisit = null;
if (o.frame !== undefined) {
  const bagian = o.frame.split(",").map((s) => s.trim());
  if (!bagian.length || !bagian.every((s) => /^\d+$/.test(s))) gagal(`--frame tidak valid: "${o.frame}" (daftar bilangan bulat dipisah koma)`);
  frameEksplisit = bagian.map(Number);
}

let dataAudiens;
try {
  dataAudiens = JSON.parse(readFileSync(join(akar, "data", "audiens.json"), "utf8"));
} catch (e) {
  gagal(`data/audiens.json tidak terbaca: ${e.message}`);
}
let aturan;
try {
  aturan = aturanDariAudiens(dataAudiens, (o.audiens ?? "umum").split(",").map((s) => s.trim()).filter(Boolean), o.konteks);
} catch (e) {
  gagal(e.message);
}

let berkas;
try {
  berkas = urlKomposisi(args.positionals[0]);
  if (!/^file:/i.test(berkas)) throw new Error("hanya berkas komposisi lokal yang didukung");
} catch (e) {
  gagal(e.message);
}
const berkasPath = fileURLToPath(berkas);

let exe;
try {
  exe = cariBrowser(o.browser);
} catch (e) {
  gagal(e.message);
}

// ---------------------------------------------------------------- sesi
// Salinan sementara komposisi dengan skrip pengumpul (membungkus renderFrame) dan <base> ke folder asli,
// sehingga jalur relatif tetap berlaku. Berkas asli tidak diubah. Pengumpul mengirim hasilnya lewat
// console.error berpenanda; jalur kirim itu dipakai karena sesi tidak mengekspor halaman (lihat KP-114).
const tmp = mkdtempSync(join(tmpdir(), "awvd-cek-"));
const urlSalinan = pathToFileURL(join(tmp, "komposisi.html")).href;
writeFileSync(join(tmp, "komposisi.html"), suntikkanHtml(readFileSync(berkasPath, "utf8"), pathToFileURL(dirname(berkasPath) + "/").href, PENANDA));

const hasilFrame = new Map(); // frame -> { kotak, gambar }
const temuanHalaman = [];
let frameBerjalan = null;
function catatLog(teks) {
  const i = teks.indexOf(PENANDA);
  if (i >= 0) {
    try {
      const h = JSON.parse(teks.slice(i + PENANDA.length));
      if (h.galat) temuanHalaman.push({ frame: h.frame, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: `pengumpul kotak teks gagal: ${h.galat}` });
      else hasilFrame.set(h.frame, h);
    } catch { /* abaikan pesan rusak */ }
    return;
  }
  temuanHalaman.push({ frame: frameBerjalan, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: teks.replace(/^\[halaman\]\s*/, "") });
}

const jaring = buatJaring({ izinkan: false, asalKomposisi: null });
let sesi = null;
const temuan = [];
let cfg = null;
let sampel = [];
let galatFatal = null;
try {
  try {
    sesi = await bukaSesi({ url: urlSalinan, props, exe, jaring, skalaRaster: 1, tangkap: "png", log: catatLog });
  } catch (e) {
    throw new Error(klasifikasiGalat(jaring, e).pesan.replace(/^render\.mjs: /, ""));
  }
  cfg = sesi.cfg;
  const D = cfg.durationInFrames;
  if (frameEksplisit) {
    const luar = frameEksplisit.filter((f) => f >= D);
    if (luar.length) throw new Error(`--frame di luar 0..${D - 1}: ${luar.join(", ")}`);
    sampel = [...new Set(frameEksplisit)].sort((a, b) => a - b);
  } else {
    const n = Math.min(jumlahSampel, D);
    sampel = [...new Set(Array.from({ length: n }, (_, i) => (n === 1 ? 0 : Math.round((i * (D - 1)) / (n - 1)))))];
  }

  // pemanasan hanya menstabilkan rasterisasi; galat render di frame sampel dilaporkan oleh putaran sampel
  await sesi.hangatkan(sampel[0]).catch(() => {});
  for (const f of sampel) {
    frameBerjalan = f;
    // frame pembanding (sebelumnya; untuk frame 0, berikutnya) menentukan elemen yang bergerak
    const pembanding = f > 0 ? f - 1 : D > 1 ? 1 : null;
    let png = null;
    try {
      if (pembanding !== null) { await sesi.ambil(pembanding); await sesi.sinkron(); }
      png = dekodePng(await sesi.ambil(f));
      await sesi.sinkron();
    } catch (e) {
      temuan.push({ frame: f, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: `renderFrame(${f}) gagal: ${e.message.split("\n")[0]}` });
      continue;
    }
    const ini = hasilFrame.get(f);
    if (!ini) continue; // pengumpul gagal; sudah tercatat sebagai galat-halaman
    temuan.push(...evaluasiFrame({
      frame: f, lebar: cfg.width, tinggi: cfg.height, kotak: ini.kotak, gambar: ini.gambar,
      kotakPembanding: pembanding === null ? null : hasilFrame.get(pembanding)?.kotak ?? null,
      png, aturan,
    }));
  }
  frameBerjalan = null;
} catch (e) {
  galatFatal = e.message;
} finally {
  if (sesi) await sesi.tutup();
  rmSync(tmp, { recursive: true, force: true });
}
if (galatFatal) gagal(galatFatal);

const semua = rapikanTemuan([...temuanHalaman, ...temuan]);
const galat = semua.filter((t) => t.tingkat === "galat").length;
const peringatan = semua.length - galat;
const ringkasan = { galat, peringatan };

if (o.json) {
  console.log(JSON.stringify({
    versi: 1,
    komposisi: args.positionals[0],
    kanvas: { lebar: cfg.width, tinggi: cfg.height, fps: cfg.fps, durasiFrame: cfg.durationInFrames },
    audiens: aturan.profil,
    konteks: aturan.konteks ?? (cfg.height > cfg.width ? "ponselVertikalPenuh" : "ponselLanskap"),
    sampel,
    temuan: semua,
    ringkasan,
  }, null, 2));
} else {
  console.log(`${args.positionals[0]}: ${cfg.width}x${cfg.height}, ${sampel.length} frame sampel (${sampel.join(", ")}), audiens ${aturan.profil.join("+")}`);
  console.log(formatTabel(semua));
  console.log(`${galat} galat, ${peringatan} peringatan`);
}
process.exit(galat > 0 || (o.ketat && peringatan > 0) ? 2 : 0);
