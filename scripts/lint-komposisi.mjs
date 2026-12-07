#!/usr/bin/env bun
/**
 * lint-komposisi.mjs — lint statis komposisi (tanpa browser) untuk aturan determinisme dan jaringan.
 *
 *   bun scripts/lint-komposisi.mjs <komposisi.html|folder> [...] [--json] [--ketat]
 *
 * Folder diperiksa rekursif untuk berkas bernama `index.html` (node_modules, .git, out, .cache
 * dilewati). Aturan dan kode temuan ada di scripts/lint-komposisi-lib.js dan
 * docs/lint-komposisi.md. Exit 0 tanpa galat, 2 ada galat (atau ada peringatan dengan --ketat),
 * 1 galat pemakaian atau berkas tak terbaca. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { KODE, lintKomposisi } from "./lint-komposisi-lib.js";

const PETUNJUK = `Pemakaian:
  bun scripts/lint-komposisi.mjs <komposisi.html|folder> [...] [opsi]
Opsi: --json (keluaran JSON), --ketat (peringatan ikut menggagalkan), -h/--help
Salinan modul awvd (runtime.js dan lain-lain) di samping komposisi yang byte-identik dengan
  scripts/ yang terpasang dilewati dengan catatan; salinan yang berubah tetap diperiksa.
Folder: semua index.html di dalamnya (rekursif). Pengecualian per baris:
  komentar "awvd-lint-izin <KODE> <alasan>" (alasan wajib).
Exit: 0 tanpa galat, 2 ada galat (atau peringatan dengan --ketat), 1 pemakaian salah atau berkas tak terbaca.`;

const LEWATI_FOLDER = new Set(["node_modules", ".git", "out", ".cache"]);

function keluarSalah(pesan) {
  console.error(`lint-komposisi.mjs: ${pesan}\n${PETUNJUK}`);
  process.exit(1);
}

function kumpulkanIndex(folder, hasil) {
  for (const e of readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = join(folder, e.name);
    if (e.isDirectory()) {
      if (!LEWATI_FOLDER.has(e.name)) kumpulkanIndex(p, hasil);
    } else if (e.isFile() && e.name === "index.html") hasil.push(p);
  }
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: "boolean", default: false },
      ketat: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" },
    },
  });
} catch (e) {
  keluarSalah(e.message);
}
if (args.values.help) {
  console.log(PETUNJUK);
  process.exit(0);
}
if (args.positionals.length === 0) keluarSalah("argumen komposisi.html atau folder wajib");

const daftar = [];
for (const arg of args.positionals) {
  const p = resolve(arg);
  if (!existsSync(p)) keluarSalah(`tidak ada: ${arg}`);
  if (statSync(p).isDirectory()) {
    const sebelum = daftar.length;
    kumpulkanIndex(p, daftar);
    if (daftar.length === sebelum) keluarSalah(`tidak ada index.html di folder: ${arg}`);
  } else daftar.push(p);
}

const awal = process.cwd();
const rel = (p) => relative(awal, p).split(sep).join("/") || p;
const dipindai = new Set();
const temuan = [];
const dilihat = new Set();
const dilewati = new Map(); // jalur relatif -> modul awvd identik (salinan tervendor)
for (const berkas of [...new Set(daftar)]) {
  let hasil;
  try {
    hasil = lintKomposisi(berkas);
  } catch (e) {
    keluarSalah(e.message);
  }
  for (const d of hasil.dipindai) dipindai.add(rel(d));
  for (const d of hasil.dilewati) dilewati.set(rel(d.berkas), d.modul);
  for (const t of hasil.temuan) {
    const kunci = `${t.berkas}|${t.baris}|${t.kode}|${t.pesan}`;
    if (dilihat.has(kunci)) continue; // berkas tertaut yang dipakai beberapa komposisi
    dilihat.add(kunci);
    temuan.push({ berkas: rel(t.berkas), baris: t.baris, kode: t.kode, tingkat: t.tingkat, pesan: t.pesan });
  }
}
temuan.sort((a, b) => (a.berkas < b.berkas ? -1 : a.berkas > b.berkas ? 1 : a.baris - b.baris || (a.kode < b.kode ? -1 : a.kode > b.kode ? 1 : 0)));

const galat = temuan.filter((t) => t.tingkat === "galat").length;
const peringatan = temuan.length - galat;
const gagal = galat > 0 || (args.values.ketat && peringatan > 0);

if (args.values.json) {
  console.log(
    JSON.stringify(
      { versi: 1, ketat: args.values.ketat, berkas: [...dipindai].sort(), dilewati: [...dilewati].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([berkas, modul]) => ({ berkas, modul })), temuan, ringkasan: { galat, peringatan }, lolos: !gagal },
      null,
      2,
    ),
  );
} else {
  if (temuan.length) {
    const lebar = (f) => Math.max(...temuan.map((t) => String(f(t)).length));
    const wb = lebar((t) => t.berkas);
    const wl = lebar((t) => t.baris);
    for (const t of temuan) {
      console.log(`${t.berkas.padEnd(wb)}  ${String(t.baris).padStart(wl)}  ${t.kode.padEnd(9)} ${t.tingkat.padEnd(10)} ${t.pesan}`);
    }
  }
  for (const [berkas, modul] of [...dilewati].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    console.log(`${berkas}  dilewati: salinan modul awvd tervendor (identik dengan scripts/${modul})`);
  }
  console.log(
    `${dipindai.size} berkas dipindai: ${galat} galat, ${peringatan} peringatan${gagal ? "" : " (lolos)"}` +
      (temuan.length === 0 ? "" : `. Kode: ${[...new Set(temuan.map((t) => t.kode))].map((k) => `${k}=${KODE[k][1]}`).join("; ")}`),
  );
}
process.exit(gagal ? 2 : 0);
