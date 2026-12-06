#!/usr/bin/env bun
/**
 * awvd / gaya-visual.mjs — gaya visual sebagai data tervalidasi (KP-140).
 *
 *   bun scripts/gaya-visual.mjs daftar [--berkas gaya.json] [--json]
 *   bun scripts/gaya-visual.mjs periksa <gaya.json> [--json]
 *   bun scripts/gaya-visual.mjs terapkan <id|gaya.json> [--props props.json] [--kurangi-gerak] [--out hasil.json]
 *   bun scripts/gaya-visual.mjs terapkan --semua [--props props.json] [--kurangi-gerak] [--out hasil.json]
 *
 * `daftar` mencantumkan gaya bawaan (data/gaya-visual.json) atau gaya di `--berkas`. `periksa`
 * memvalidasi satu berkas (objek gaya atau { versi: 1, gaya: [...] }) dengan validator
 * scripts/gaya-visual.js (fail-closed). `terapkan` menulis JSON props deterministik untuk
 * `render.mjs --props-file`: props dasar (`--props`) ditambah kunci `gaya` (token beku) atau, dengan
 * `--semua`, kunci `galeri` (semua gaya, untuk templates/gaya-galeri). `--kurangi-gerak` memakai
 * token tanpa gerak dan menambah `kurangiGerak: true`.
 * Kode keluar: 0 sah, 2 tidak sah (gaya, props, atau argumen/id), 1 galat berkas tak terbaca.
 * Hanya `--out` yang ditulis. Rincian: docs/gaya-visual.md. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const BAWAAN = join(akar, "data", "gaya-visual.json");
const req = createRequire(import.meta.url);
const GV = req("./gaya-visual.js");

const PETUNJUK = `Pemakaian:
  bun run gaya-visual -- daftar [--berkas gaya.json] [--json]
  bun run gaya-visual -- periksa <gaya.json> [--json]
  bun run gaya-visual -- terapkan <id|gaya.json> [--props props.json] [--kurangi-gerak] [--out hasil.json]
  bun run gaya-visual -- terapkan --semua [--props props.json] [--kurangi-gerak] [--out hasil.json]
Exit: 0 sah, 2 tidak sah (gaya, props, id, atau argumen), 1 berkas tak terbaca.`;

function selesai(kode, pesan) {
  if (pesan) (kode === 0 ? console.log : console.error)(pesan);
  process.exit(kode);
}
function bacaJson(jalur, apa) {
  let teks;
  try { teks = readFileSync(jalur, "utf8"); } catch (e) { selesai(1, `gaya-visual.mjs: ${apa} tidak terbaca: ${jalur} (${e.code ?? e.message})`); }
  try { return JSON.parse(teks); } catch (e) { selesai(2, `gaya-visual.mjs: ${apa} bukan JSON sah: ${jalur} (${e.message})`); }
}
function muatGaya(jalur, apa) {
  const data = bacaJson(jalur, apa);
  const h = GV.periksaBerkas(data);
  if (!h.sah) selesai(2, `gaya-visual.mjs: ${apa} tidak sah (${jalur}):\n${GV.pesanGalat(h.galat)}`);
  return h.gaya;
}

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: {
      berkas: { type: "string" }, json: { type: "boolean" }, props: { type: "string" }, out: { type: "string" },
      semua: { type: "boolean" }, "kurangi-gerak": { type: "boolean" }, help: { type: "boolean", short: "h" },
    },
  });
} catch (e) { selesai(2, `gaya-visual.mjs: ${e.message}\n${PETUNJUK}`); }
const { values: o, positionals: [perintah, sasaran, ...lebih] } = args;
if (o.help || !perintah) selesai(o.help ? 0 : 2, PETUNJUK);
if (lebih.length) selesai(2, `gaya-visual.mjs: argumen berlebih: ${lebih.join(" ")}\n${PETUNJUK}`);

if (perintah === "daftar") {
  if (sasaran) selesai(2, `gaya-visual.mjs: 'daftar' tidak menerima argumen posisi (pakai --berkas)\n${PETUNJUK}`);
  const gaya = muatGaya(o.berkas ? resolve(o.berkas) : BAWAAN, "berkas gaya");
  if (o.json) selesai(0, JSON.stringify(gaya.map((g) => ({ id: g.id, nama: g.nama, jenisVideo: g.jenisVideo ?? [], uraian: g.uraian ?? "" })), null, 2));
  const lebar = Math.max(...gaya.map((g) => g.id.length));
  selesai(0, gaya.map((g) => `${g.id.padEnd(lebar)}  ${g.nama} [${(g.jenisVideo ?? []).join(", ")}]`).join("\n"));
}

if (perintah === "periksa") {
  if (!sasaran) selesai(2, `gaya-visual.mjs: 'periksa' butuh <gaya.json>\n${PETUNJUK}`);
  const data = bacaJson(resolve(sasaran), "berkas gaya");
  const h = GV.periksaBerkas(data);
  if (o.json) { console.log(JSON.stringify({ sah: h.sah, galat: h.galat }, null, 2)); process.exit(h.sah ? 0 : 2); }
  if (!h.sah) selesai(2, `tidak sah (${h.galat.length} galat):\n${GV.pesanGalat(h.galat)}`);
  selesai(0, `sah: ${h.gaya.length} gaya (${h.gaya.map((g) => g.id).join(", ")})`);
}

if (perintah === "terapkan") {
  if (!o.semua && !sasaran) selesai(2, `gaya-visual.mjs: 'terapkan' butuh <id|gaya.json> atau --semua\n${PETUNJUK}`);
  if (o.semua && sasaran) selesai(2, `gaya-visual.mjs: '--semua' tidak dipakai bersama <id|gaya.json>\n${PETUNJUK}`);
  let dasar = {};
  if (o.props) {
    dasar = bacaJson(resolve(o.props), "berkas props");
    if (dasar === null || typeof dasar !== "object" || Array.isArray(dasar)) selesai(2, "gaya-visual.mjs: berkas props harus objek JSON");
    for (const k of ["gaya", "galeri"]) if (k in dasar) selesai(2, `gaya-visual.mjs: berkas props sudah memuat kunci '${k}' (akan tertimpa); hapus dahulu`);
  }
  const opsi = { kurangiGerak: o["kurangi-gerak"] === true };
  const token = (g) => GV.validasi(g, opsi);
  const hasil = { ...dasar };
  if (opsi.kurangiGerak) hasil.kurangiGerak = true;
  if (o.semua) hasil.galeri = muatGaya(BAWAAN, "berkas gaya bawaan").map(token);
  else {
    let sumber;
    if (existsSync(resolve(sasaran)) && /\.json$/i.test(sasaran)) {
      sumber = muatGaya(resolve(sasaran), "berkas gaya");
      if (sumber.length !== 1) selesai(2, `gaya-visual.mjs: ${sasaran} memuat ${sumber.length} gaya; terapkan butuh tepat satu`);
    } else {
      const semua = muatGaya(BAWAAN, "berkas gaya bawaan");
      sumber = semua.filter((g) => g.id === sasaran);
      if (!sumber.length) selesai(2, `gaya-visual.mjs: id gaya tak dikenal: ${sasaran} (tersedia: ${semua.map((g) => g.id).join(", ")})`);
    }
    hasil.gaya = token(sumber[0]);
  }
  const teks = JSON.stringify(hasil, null, 2) + "\n";
  if (o.out) { writeFileSync(resolve(o.out), teks); selesai(0, `ditulis: ${o.out}`); }
  process.stdout.write(teks);
  process.exit(0);
}

selesai(2, `gaya-visual.mjs: perintah tak dikenal: ${perintah}\n${PETUNJUK}`);
