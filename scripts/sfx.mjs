#!/usr/bin/env bun
/**
 * awvd / sfx.mjs — CLI sintesis efek suara prosedural ke WAV (stereo 48 kHz, 16 bit).
 *
 *   bun scripts/sfx.mjs <sfx.json> --out efek.wav
 *   bun scripts/sfx.mjs contoh --jenis J --out x.wav [--nada N] [--durasi D] [--gain-db=G] [--pan=P] [--seed S]
 *
 * `sfx.json`: { fps, durasi?, efek: [{ frame | detik, jenis, gainDb?, pan?, seed?, nada?, durasi? }] }.
 * Jenis: klik, pop, whoosh, thump, ding, kertas, ketik. Campuran dibatasi puncak -1 dBFS.
 * Tanpa ffmpeg, tanpa jaringan, tanpa sampel pihak ketiga; byte WAV deterministik.
 *
 * Kode keluar: 0 berhasil, 2 masukan atau argumen tidak valid (skema fail-closed), 1 galat
 * baca/tulis berkas. Dokumen: docs/sfx.md. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { JENIS, SfxError, renderSfx, SR } from "./sfx.js";

const PETUNJUK = `Pemakaian:
  bun run sfx <sfx.json> --out efek.wav
  bun run sfx contoh --jenis J --out x.wav [--nada N] [--durasi D] [--gain-db=G] [--pan=P] [--seed S]

Jenis efek:
${Object.entries(JENIS).map(([k, v]) => `  ${k.padEnd(8)}${v.uraian} (durasi bawaan ${v.durasi} dtk)`).join("\n")}

Nilai negatif ditulis dengan tanda sama: --gain-db=-6 (juga --pan=-0.5).
sfx.json: { "fps": 30, "durasi": 3, "efek": [{ "frame": 12, "jenis": "klik", "gainDb": -3, "pan": 0.2, "seed": 5, "nada": 1 }] }
  frame ATAU detik wajib (frame memerlukan fps); WAV stereo 48 kHz 16 bit, puncak paling tinggi -1 dBFS.
Kode keluar: 0 berhasil, 2 masukan tidak valid, 1 galat berkas.`;

function gagal(pesan, kode = 2) {
  console.error(`sfx: ${pesan}`);
  process.exit(kode);
}

let nilai, posisi;
try {
  ({ values: nilai, positionals: posisi } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    strict: true,
    options: {
      out: { type: "string" },
      jenis: { type: "string" },
      nada: { type: "string" },
      durasi: { type: "string" },
      "gain-db": { type: "string" },
      pan: { type: "string" },
      seed: { type: "string" },
      bantuan: { type: "boolean", short: "h" },
    },
  }));
} catch (e) {
  gagal(`${e.message}\n${PETUNJUK}`);
}
if (nilai.bantuan) { console.log(PETUNJUK); process.exit(0); }
if (posisi.length !== 1) gagal(`satu argumen posisi wajib (sfx.json atau "contoh")\n${PETUNJUK}`);
if (!nilai.out) gagal("--out wajib");

const angka = (teks, nama) => {
  if (teks === undefined) return undefined;
  const x = Number(teks);
  if (teks.trim() === "" || !Number.isFinite(x)) gagal(`--${nama} harus bilangan: ${teks}`);
  return x;
};

let data;
if (posisi[0] === "contoh") {
  if (!nilai.jenis) gagal("--jenis wajib untuk 'contoh'");
  const e = { detik: 0, jenis: nilai.jenis };
  for (const [flag, kunci] of [["nada", "nada"], ["durasi", "durasi"], ["gain-db", "gainDb"], ["pan", "pan"], ["seed", "seed"]]) {
    const x = angka(nilai[flag], flag);
    if (x !== undefined) e[kunci] = x;
  }
  data = { efek: [e] };
} else {
  if (nilai.jenis || nilai.nada || nilai.durasi || nilai["gain-db"] || nilai.pan || nilai.seed) gagal("--jenis, --nada, --durasi, --gain-db, --pan, --seed hanya untuk 'contoh'");
  let teks;
  try {
    teks = readFileSync(resolve(posisi[0]), "utf8");
  } catch (e) {
    gagal(`tidak dapat membaca ${posisi[0]}: ${e.code ?? e.message}`);
  }
  try {
    data = JSON.parse(teks);
  } catch (e) {
    gagal(`${posisi[0]} bukan JSON valid: ${e.message}`);
  }
}

let hasil;
try {
  hasil = renderSfx(data);
} catch (e) {
  if (e instanceof SfxError) gagal(`sfx.json tidak valid:\n  ${e.daftar.join("\n  ")}`);
  throw e;
}
try {
  const tujuan = resolve(nilai.out);
  mkdirSync(dirname(tujuan), { recursive: true });
  writeFileSync(tujuan, hasil.wav);
} catch (e) {
  gagal(`tidak dapat menulis ${nilai.out}: ${e.code ?? e.message}`, 1);
}
const n = hasil.wav.length / 4 - 11;
console.log(`sfx: ${hasil.rencana.efek.length} efek, ${(n / SR).toFixed(3)} dtk (${n} sampel), ${nilai.out}`);
