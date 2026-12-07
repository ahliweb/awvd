#!/usr/bin/env bun
/**
 * awvd / cek.mjs — cek komposisi di browser (F7/05, #117).
 *
 * Pemakaian:
 *   bun run cek <komposisi.html> [--sampel N] [--frame a,b] [--props JSON | --props-file F]
 *               [--audiens P[,P2]] [--konteks K] [--json] [--ketat] [--browser PATH]
 *   bun run cek <komposisi.html> --sapu [langkah] [--props ...] [--audiens ...] [--json] [--ketat]
 *
 * Membuka komposisi di sesi render (bukaSesi dan buatJaring dari render-sesi.mjs: jaringan diblokir
 * sama dengan render), memanggil window.video.renderFrame pada frame sampel, dan melaporkan per elemen
 * dan per frame: teks keluar kanvas (galat), teks di luar area aman, ukuran teks di bawah ukuranTeks,
 * kontras teks terukur dari piksel tangkapan, frame 0 kosong, dan galat halaman (console.error).
 * Aturan murni ada di cek-lib.js; elemen yang bergerak dibanding frame sebelumnya dilewati.
 * Pengecualian per elemen: data-cek-izin="<KODE> <alasan>" pada elemen atau leluhurnya.
 *
 * Mode sapuan (--sapu [langkah], F7/06 #118): menelusuri frame berurutan dengan langkah tetap (frame;
 * bawaan fps/5, dinaikkan agar paling banyak 600 sampel), melacak blok teks antar frame, dan melaporkan
 * teks-singkat (utuh terlihat kurang dari durasiBaca profil audiens + jeda masuk), teks-tak-utuh, dan
 * jeda-mati (tangkapan tidak berubah >= 3 detik). Elemen caption (data-caption atau data-cek-caption)
 * dilewati. Mode sampel di atas tidak berubah.
 *
 * Kode keluar: 0 tanpa galat; 2 ada galat (atau peringatan dengan --ketat); 1 galat pemakaian
 * atau kegagalan membuka komposisi. Hanya berkas lokal: jalur berkas, atau URL file:// bila komposisi
 * perlu query (mis. file:///abs/komposisi.html?ukuran=12). Komposisi dimuat apa adanya dari tempatnya
 * (<base> dan location.search milik komposisi tetap berlaku); pengumpul kotak teks dijalankan lewat
 * hook sesi.evaluasi (render-sesi.mjs, KP-125), tanpa salinan sementara dan tanpa kanal console.error.
 * Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cariBrowser } from "./browser.js";
import { bukaSesi, buatJaring, klasifikasiGalat, urlKomposisi } from "./render-sesi.mjs";
import { analisisSapuan, aturanDariAudiens, dekodePng, evaluasiFrame, formatTabel, gridPng, kumpulkanKotakTeks, rapikanTemuan } from "./cek-lib.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const PETUNJUK = `Pemakaian: bun run cek <komposisi.html | file:///.../komposisi.html?query> [opsi]
Opsi: --sampel N (frame merata, bawaan 9), --frame a,b (frame tertentu),
      --sapu [langkah] (mode sapuan keterbacaan dan jeda mati; langkah dalam frame, bawaan fps/5),
      --props JSON | --props-file F,
      --audiens P[,P2] (bawaan umum), --konteks K (konteks tonton ukuranTeks), --json, --ketat,
      --browser PATH
Kode keluar: 0 tanpa galat; 2 ada galat (atau peringatan dengan --ketat); 1 galat pemakaian.`;

function gagal(pesan, kode = 1) {
  console.error(`cek.mjs: ${pesan}`);
  process.exit(kode);
}

// --sapu menerima nilai opsional: "--sapu 15" menjadi "--sapu=15", "--sapu" saja menjadi "--sapu="
const argv = [];
{
  const mentah = process.argv.slice(2);
  for (let i = 0; i < mentah.length; i++) {
    if (mentah[i] === "--sapu") {
      if (i + 1 < mentah.length && /^\d+$/.test(mentah[i + 1])) argv.push(`--sapu=${mentah[++i]}`);
      else argv.push("--sapu=");
    } else argv.push(mentah[i]);
  }
}

let args;
try {
  args = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      sapu: { type: "string" },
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
if (o.sapu !== undefined && (o.sampel !== undefined || o.frame !== undefined)) gagal("--sapu tidak dapat digabung dengan --sampel atau --frame");
if (o.sapu !== undefined && o.sapu !== "" && (!/^\d+$/.test(o.sapu) || Number(o.sapu) < 1)) gagal(`--sapu tidak valid: "${o.sapu}" (langkah bilangan bulat >= 1 dalam frame)`);
if (o.props && o["props-file"]) gagal("pakai salah satu: --props atau --props-file");
if (/^https?:\/\//i.test(args.positionals[0])) gagal("hanya berkas komposisi lokal yang didukung (bukan URL http/https)");
if (/^file:/i.test(args.positionals[0])) {
  // urlKomposisi meneruskan URL file:// tanpa memeriksa isinya; berkas di jalur URL (tanpa query dan hash) harus ada
  let jalur;
  try { jalur = fileURLToPath(args.positionals[0]); } catch (e) { gagal(`URL file:// tidak valid: ${e.message}`); }
  if (!existsSync(jalur)) gagal(`komposisi tidak ditemukan: ${args.positionals[0]}`);
}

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

let exe;
try {
  exe = cariBrowser(o.browser);
} catch (e) {
  gagal(e.message);
}

// ---------------------------------------------------------------- sesi
// Komposisi dibuka dari URL aslinya; pengumpul kotak teks (kumpulkanKotakTeks, cek-lib.js) dijalankan
// lewat sesi.evaluasi setelah setiap sesi.ambil, saat halaman tepat berada pada frame itu.
const hasilFrame = new Map(); // frame -> { kotak, gambar, izinDok }
const temuanHalaman = [];
let frameBerjalan = null;
function catatLog(teks) {
  temuanHalaman.push({ frame: frameBerjalan, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: teks.replace(/^\[halaman\]\s*/, "") });
}
/** Kumpulkan kotak teks frame yang baru ditangkap; null (dan temuan galat-halaman) bila pengumpul gagal. */
async function kumpulkan(f) {
  try {
    const h = await sesi.evaluasi(kumpulkanKotakTeks, { lebar: cfg.width, tinggi: cfg.height });
    hasilFrame.set(f, h);
    return h;
  } catch (e) {
    temuanHalaman.push({ frame: f, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: `pengumpul kotak teks gagal: ${e.message.split("\n")[0]}` });
    return null;
  }
}

const jaring = buatJaring({ izinkan: false, asalKomposisi: null });
let sesi = null;
const temuan = [];
let cfg = null;
let sampel = [];
let galatFatal = null;
const MAKS_SAPUAN = 600;
const sapuanData = [];
let langkah = null;
try {
  try {
    sesi = await bukaSesi({ url: berkas, props, exe, jaring, skalaRaster: 1, tangkap: "png", log: catatLog });
  } catch (e) {
    throw new Error(klasifikasiGalat(jaring, e).pesan.replace(/^render\.mjs: /, ""));
  }
  cfg = sesi.cfg;
  const D = cfg.durationInFrames;
  if (o.sapu !== undefined) {
    langkah = o.sapu === "" ? Math.max(1, Math.round(cfg.fps / 5), Math.ceil((D - 1) / MAKS_SAPUAN)) : Number(o.sapu);
    const frames = [];
    for (let f = 0; f < D; f += langkah) frames.push(f);
    if (frames[frames.length - 1] !== D - 1) frames.push(D - 1);
    await sesi.hangatkan(0).catch(() => {});
    for (const f of frames) {
      frameBerjalan = f;
      let png = null;
      try {
        png = dekodePng(await sesi.ambil(f));
      } catch (e) {
        temuan.push({ frame: f, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: `renderFrame(${f}) gagal: ${e.message.split("\n")[0]}` });
        continue;
      }
      const ini = await kumpulkan(f);
      hasilFrame.delete(f);
      if (!ini) continue; // pengumpul gagal; sudah tercatat sebagai galat-halaman
      sapuanData.push({ frame: f, kotak: ini.kotak, grid: gridPng(png), izinDok: ini.izinDok });
    }
    frameBerjalan = null;
  } else if (frameEksplisit) {
    const luar = frameEksplisit.filter((f) => f >= D);
    if (luar.length) throw new Error(`--frame di luar 0..${D - 1}: ${luar.join(", ")}`);
    sampel = [...new Set(frameEksplisit)].sort((a, b) => a - b);
  } else {
    const n = Math.min(jumlahSampel, D);
    sampel = [...new Set(Array.from({ length: n }, (_, i) => (n === 1 ? 0 : Math.round((i * (D - 1)) / (n - 1)))))];
  }

  // pemanasan hanya menstabilkan rasterisasi; galat render di frame sampel dilaporkan oleh putaran sampel
  if (sampel.length) await sesi.hangatkan(sampel[0]).catch(() => {});
  for (const f of sampel) {
    frameBerjalan = f;
    // frame pembanding (sebelumnya; untuk frame 0, berikutnya) menentukan elemen yang bergerak
    const pembanding = f > 0 ? f - 1 : D > 1 ? 1 : null;
    let png = null;
    try {
      if (pembanding !== null) { await sesi.ambil(pembanding); await kumpulkan(pembanding); }
      png = dekodePng(await sesi.ambil(f));
    } catch (e) {
      temuan.push({ frame: f, kode: "galat-halaman", tingkat: "galat", selektor: null, kotak: null, pesan: `renderFrame(${f}) gagal: ${e.message.split("\n")[0]}` });
      continue;
    }
    const ini = await kumpulkan(f);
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
}
if (galatFatal) gagal(galatFatal);

let blok = null;
let dilewati = [];
if (o.sapu !== undefined) {
  const hasil = analisisSapuan({ fps: cfg.fps, lebar: cfg.width, tinggi: cfg.height, sampel: sapuanData, aturan });
  temuan.push(...hasil.temuan);
  blok = hasil.blok;
  dilewati = hasil.dilewati;
}
const semua = rapikanTemuan([...temuanHalaman, ...temuan]);
const galat = semua.filter((t) => t.tingkat === "galat").length;
const peringatan = semua.length - galat;
const ringkasan = { galat, peringatan };

if (o.json) {
  const kepala = {
    versi: 1,
    komposisi: args.positionals[0],
    kanvas: { lebar: cfg.width, tinggi: cfg.height, fps: cfg.fps, durasiFrame: cfg.durationInFrames },
    audiens: aturan.profil,
    konteks: aturan.konteks ?? (cfg.height > cfg.width ? "ponselVertikalPenuh" : "ponselLanskap"),
  };
  const badan = blok
    ? { mode: "sapu", sapuan: { langkah, jumlahSampel: sapuanData.length, cps: aturan.cps }, blok, dilewati }
    : { sampel };
  console.log(JSON.stringify({ ...kepala, ...badan, temuan: semua, ringkasan }, null, 2));
} else {
  console.log(blok
    ? `${args.positionals[0]}: ${cfg.width}x${cfg.height}, sapuan ${sapuanData.length} frame (langkah ${langkah} frame, ${blok.length} blok teks), audiens ${aturan.profil.join("+")}`
    : `${args.positionals[0]}: ${cfg.width}x${cfg.height}, ${sampel.length} frame sampel (${sampel.join(", ")}), audiens ${aturan.profil.join("+")}`);
  console.log(formatTabel(semua));
  if (dilewati.length) console.log(`${dilewati.length} teks hanya terlihat di lapisan peralihan (data-cek-peralihan), tidak dinilai: ${dilewati.map((d) => `"${d.teks}"`).join(", ")}`);
  console.log(`${galat} galat, ${peringatan} peringatan`);
}
process.exit(galat > 0 || (o.ketat && peringatan > 0) ? 2 : 0);
