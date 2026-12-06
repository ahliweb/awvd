#!/usr/bin/env bun
/**
 * analisis-audio.mjs — analisis audio per frame untuk visual yang bereaksi pada suara.
 *
 * Mendekode audio lokal lewat ffmpeg (mono 22050 Hz, memakai ulang dekodeAudio dan fft dari
 * ketukan.mjs), lalu per frame video menghitung (1) level RMS, (2) energi pada pita logaritmik
 * (bawaan 8, FFT Hann 1024 berpusat di tengah frame), dan (3) interval senyap. SEMUA nilai di
 * keluaran berupa bilangan bulat (permil, dB x 10, frame, milidetik) supaya JSON stabil
 * antar-mesin dan byte-identik antar jalan. Rincian: docs/analisis-audio.md. Karya asli repo ini.
 *
 *   bun scripts/analisis-audio.mjs <audio> [--fps 30] [--out analisis-audio.json]
 *       [--pita 8] [--ambang-db -50] [--senyap-min-ms 300]
 *
 * Kode keluar: 0 berhasil, 2 argumen tidak valid, 1 galat dekode atau tulis.
 */
import { parseArgs } from "node:util";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { dekodeAudio, fft } from "./ketukan.mjs";

export const VERSI_ANALISIS_AUDIO = 1;

/** Parameter; diekspor agar uji dan dokumen merujuk angka yang sama. */
export const PARAMETER_ANALISIS = Object.freeze({
  sampleRate: 22050,
  ukuranFft: 1024,
  frekPita: [40, 10000],
  pitaBawaan: 8,
  pitaMaks: 32,
  lantaiDb10: -1000, // dB x 10 terendah yang dilaporkan (-100 dB)
  ambangSenyapDb10: -500, // bawaan -50 dB
  senyapMinMs: 300,
  fpsMaks: 240,
});

const P = PARAMETER_ANALISIS;

/** Daya rata-rata (kuadrat) -> dB x 10 bulat, dengan lantai. Acuan: RMS 1,0 = 0 dB. */
function keDb10(ms) {
  if (!(ms > 1e-10)) return P.lantaiDb10;
  return Math.max(P.lantaiDb10, Math.round(100 * Math.log10(ms)));
}

/** Tepi pita (Hz) geometris dari frekPita[0] ke frekPita[1], jumlahPita + 1 nilai. */
export function tepiPitaHz(jumlahPita) {
  const [f0, f1] = P.frekPita;
  const tepi = [];
  for (let b = 0; b <= jumlahPita; b++) tepi.push(f0 * Math.pow(f1 / f0, b / jumlahPita));
  return tepi;
}

function periksaOpsi(o) {
  const { fps, jumlahPita, ambangSenyapDb10, senyapMinMs } = o;
  if (!(typeof fps === "number" && fps > 0 && fps <= P.fpsMaks)) throw new Error(`fps harus 0 < N <= ${P.fpsMaks}`);
  if (!(Number.isInteger(jumlahPita) && jumlahPita >= 1 && jumlahPita <= P.pitaMaks)) throw new Error(`jumlah pita harus bilangan bulat 1..${P.pitaMaks}`);
  if (!(Number.isInteger(ambangSenyapDb10) && ambangSenyapDb10 <= 0 && ambangSenyapDb10 >= P.lantaiDb10)) throw new Error(`ambang senyap harus bilangan bulat dB x 10 di antara ${P.lantaiDb10} dan 0`);
  if (!(Number.isInteger(senyapMinMs) && senyapMinMs >= 0)) throw new Error("durasi senyap minimum harus bilangan bulat ms >= 0");
}

/**
 * Analisis sinyal mono (Float32Array pada P.sampleRate).
 * opsi: { fps, jumlahPita, ambangSenyapDb10, senyapMinMs, sumber }.
 */
export function analisisAudio(x, opsi = {}) {
  const o = {
    fps: 30,
    jumlahPita: P.pitaBawaan,
    ambangSenyapDb10: P.ambangSenyapDb10,
    senyapMinMs: P.senyapMinMs,
    ...opsi,
  };
  periksaOpsi(o);
  const sr = P.sampleRate, N = P.ukuranFft, B = o.jumlahPita;
  const jumlahFrame = Math.ceil((x.length * o.fps) / sr);

  // Pemetaan bin FFT -> pita (bin k berfrekuensi k*sr/N; [tepi[b], tepi[b+1]) ).
  const tepi = tepiPitaHz(B);
  const pitaBin = new Int16Array(N / 2 + 1).fill(-1);
  for (let k = 1; k <= N / 2; k++) {
    const f = (k * sr) / N;
    for (let b = 0; b < B; b++) if (f >= tepi[b] && f < tepi[b + 1]) { pitaBin[k] = b; break; }
  }
  const w = new Float64Array(N);
  let sumW2 = 0;
  for (let n = 0; n < N; n++) { w[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N); sumW2 += w[n] * w[n]; }
  const skala = 2 / (N * sumW2); // daya rata-rata sinyal = skala * jumlah |X_k|^2 (bin positif)

  const rms = new Array(jumlahFrame);
  const db = new Array(jumlahFrame);
  const pita = new Array(jumlahFrame);
  const re = new Float64Array(N), im = new Float64Array(N);
  const ms = new Float64Array(B);
  for (let f = 0; f < jumlahFrame; f++) {
    const a = Math.round((f * sr) / o.fps);
    const z = Math.round(((f + 1) * sr) / o.fps);
    const len = Math.max(1, z - a);
    let jml = 0;
    for (let i = a; i < z && i < x.length; i++) jml += x[i] * x[i];
    const daya = jml / len; // sampel di luar sinyal dianggap nol
    rms[f] = Math.min(1000, Math.round(1000 * Math.sqrt(daya)));
    db[f] = keDb10(daya);

    const pusat = Math.floor(((f + 0.5) * sr) / o.fps);
    const mulai = pusat - N / 2;
    for (let n = 0; n < N; n++) {
      const i = mulai + n;
      re[n] = i >= 0 && i < x.length ? x[i] * w[n] : 0;
      im[n] = 0;
    }
    fft(re, im);
    ms.fill(0);
    for (let k = 1; k <= N / 2; k++) {
      const b = pitaBin[k];
      if (b >= 0) ms[b] += re[k] * re[k] + im[k] * im[k];
    }
    const baris = new Array(B);
    for (let b = 0; b < B; b++) baris[b] = keDb10(ms[b] * skala);
    pita[f] = baris;
  }

  // Interval senyap: rangkaian frame dengan db <= ambang sepanjang >= senyapMinMs.
  const minFrame = Math.max(1, Math.ceil((o.senyapMinMs * o.fps) / 1000));
  const senyap = [];
  let awal = -1;
  const tutup = (akhir) => {
    if (awal >= 0 && akhir - awal >= minFrame) {
      senyap.push({
        awal,
        akhir,
        awalMs: Math.round((awal * 1000) / o.fps),
        akhirMs: Math.round((akhir * 1000) / o.fps),
      });
    }
    awal = -1;
  };
  for (let f = 0; f < jumlahFrame; f++) {
    if (db[f] <= o.ambangSenyapDb10) { if (awal < 0) awal = f; } else tutup(f);
  }
  tutup(jumlahFrame);

  return {
    versi: VERSI_ANALISIS_AUDIO,
    sumber: o.sumber ?? null,
    fps: o.fps,
    sampleRate: sr,
    ukuranFft: N,
    jumlahFrame,
    durasiMs: Math.round((x.length * 1000) / sr),
    lantaiDb10: P.lantaiDb10,
    ambangSenyapDb10: o.ambangSenyapDb10,
    senyapMinMs: o.senyapMinMs,
    jumlahPita: B,
    tepiHz: tepi.map((h) => Math.round(h)),
    rms,
    db,
    pita,
    senyap,
  };
}

/** Dekode berkas audio lewat ffmpeg lalu analisis. */
export async function analisisDariBerkas(berkas, opsi = {}) {
  const x = await dekodeAudio(berkas, P.sampleRate);
  return analisisAudio(x, { sumber: basename(berkas), ...opsi });
}

/** Serialisasi tetap (satu baris per larik frame) agar byte-identik dan mudah dibaca. */
export function keJson(d) {
  const baris = (a) => "[" + a.join(",") + "]";
  const sisa = { ...d, rms: "@@rms", db: "@@db", pita: "@@pita" };
  let s = JSON.stringify(sisa, null, 2);
  s = s.replace('"@@rms"', baris(d.rms)).replace('"@@db"', baris(d.db));
  s = s.replace('"@@pita"', "[\n" + d.pita.map((r) => "    " + baris(r)).join(",\n") + "\n  ]");
  return s + "\n";
}

// -------------------------------------------------------------------- CLI
function gagal(pesan, kode = 1) {
  console.error(`analisis-audio: ${pesan}`);
  process.exit(kode);
}

const PETUNJUK = `Pemakaian:
  bun scripts/analisis-audio.mjs <audio> [--fps 30] [--out analisis-audio.json]
      [--pita 8] [--ambang-db -50] [--senyap-min-ms 300]
Menghitung per frame level RMS, energi pita logaritmik (40-10000 Hz), dan interval senyap dari
berkas audio lokal (ffmpeg wajib ada untuk dekode). Semua nilai keluaran bilangan bulat.
--fps N            frame per detik komposisi (bawaan 30; 0 < N <= ${P.fpsMaks})
--out F            berkas JSON keluaran (bawaan analisis-audio.json); folder dibuat bila belum ada
--pita N           jumlah pita logaritmik (bawaan ${P.pitaBawaan}; 1..${P.pitaMaks})
--ambang-db D      ambang senyap dalam dB (bawaan -50; di antara -100 dan 0)
--senyap-min-ms M  durasi senyap minimum dalam ms (bawaan ${P.senyapMinMs})
Keluaran JSON: versi, fps, jumlahFrame, rms (permil), db (dB x 10), pita [frame][pita] (dB x 10),
senyap [{awal, akhir, awalMs, akhirMs}] (akhir eksklusif). Kode keluar 0 berhasil, 2 argumen tidak
valid, 1 galat dekode atau tulis.`;

async function utama() {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      allowNegative: false,
      options: {
        fps: { type: "string", default: "30" },
        out: { type: "string", default: "analisis-audio.json" },
        pita: { type: "string", default: String(P.pitaBawaan) },
        "ambang-db": { type: "string", default: "-50" },
        "senyap-min-ms": { type: "string", default: String(P.senyapMinMs) },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    gagal(`${e.message}\n${PETUNJUK}`, 2);
  }
  const { values, positionals } = parsed;
  if (values.help) { console.log(PETUNJUK); return; }
  if (positionals.length !== 1) gagal(`harus ada tepat satu berkas audio\n${PETUNJUK}`, 2);
  const angka = (s, nama) => {
    if (!/^-?\d+(\.\d+)?$/.test(s)) gagal(`${nama} harus berupa angka: ${s}`, 2);
    return Number(s);
  };
  const fps = angka(values.fps, "--fps");
  const jumlahPita = angka(values.pita, "--pita");
  const ambangDb = angka(values["ambang-db"], "--ambang-db");
  const senyapMinMs = angka(values["senyap-min-ms"], "--senyap-min-ms");
  const opsi = { fps, jumlahPita, ambangSenyapDb10: Math.round(ambangDb * 10), senyapMinMs };
  try { periksaOpsi(opsi); } catch (e) { gagal(e.message, 2); }
  const berkas = resolve(positionals[0]);
  if (!existsSync(berkas) || !statSync(berkas).isFile()) gagal(`berkas audio tidak ditemukan: ${positionals[0]}`, 2);

  let data;
  try {
    data = await analisisDariBerkas(berkas, opsi);
  } catch (e) {
    gagal(e.message, 1);
  }
  const out = resolve(values.out);
  try {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, keJson(data));
  } catch (e) {
    gagal(`gagal menulis ${values.out}: ${e.message}`, 1);
  }
  console.log(`analisis-audio: ${data.jumlahFrame} frame @ ${data.fps} fps, ${data.jumlahPita} pita, ${data.senyap.length} interval senyap -> ${values.out}`);
}

if (import.meta.main) await utama();
