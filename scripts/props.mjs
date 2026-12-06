#!/usr/bin/env bun
/**
 * awvd / props.mjs — periksa props komposisi terhadap skema bertipe (KP-124).
 *
 *   bun scripts/props.mjs periksa <props.json> [--skema <berkas>] [--json] [--out hasil.json]
 *
 * Memvalidasi props dengan validator yang sama dengan render.mjs (scripts/props-skema.js), tanpa
 * browser. Skema bawaan: `props.skema.json` di folder yang sama dengan props.json. `--out` menulis
 * props dengan nilai bawaan diterapkan (hanya bila sah); `--json` mencetak hasil terstruktur.
 * Kode keluar: 0 sah, 2 tidak sah (props, skema, atau argumen). Tidak menulis apa pun selain `--out`.
 *
 * Modul ini juga mengekspor pemuat berkas skema yang dipakai render.mjs. Rincian: docs/props-skema.md.
 * Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NAMA_BERKAS_SKEMA, terapkanSkema } from "./props-skema.js";

export class GalatProps extends Error {}

/** Jalur untuk pesan: relatif terhadap folder kerja bila berada di bawahnya, selain itu apa adanya. */
export function jalurTampil(jalur) {
  const r = relative(process.cwd(), resolve(jalur));
  return r !== "" && !r.startsWith("..") && !r.startsWith("/") ? r : resolve(jalur);
}

/** Jalur berkas skema untuk komposisi lokal (props.skema.json di foldernya), atau null. */
export function skemaBeradaDi(komposisi) {
  if (/^https?:\/\//i.test(komposisi)) return null;
  let berkas;
  try {
    berkas = /^file:\/\//i.test(komposisi) ? fileURLToPath(komposisi) : resolve(komposisi);
  } catch {
    return null;
  }
  const kandidat = resolve(dirname(berkas), NAMA_BERKAS_SKEMA);
  return existsSync(kandidat) ? kandidat : null;
}

/** Baca dan parse berkas skema; melempar GalatProps bila tak ada, bukan berkas, atau bukan JSON. */
export function bacaBerkasSkema(jalur) {
  const p = resolve(jalur);
  if (!existsSync(p) || !statSync(p).isFile()) throw new GalatProps(`berkas skema tidak ditemukan: ${jalur}`);
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    throw new GalatProps(`berkas skema bukan JSON valid (${jalur}): ${e.message}`);
  }
}

/** Baris pesan galat yang ramah dibaca (paling banyak `maks` baris, sisanya diringkas). */
export function barisGalat(galat, maks = 25) {
  const baris = galat.slice(0, maks).map((x) => `  - ${x.pesan}`);
  if (galat.length > maks) baris.push(`  ... dan ${galat.length - maks} galat lain`);
  return baris;
}

/** Judul galat sesuai tahapnya (skema yang tak sah vs props yang tak sah). */
export function judulGalat(hasil, jalurSkema, awalan = "") {
  const n = hasil.galat.length;
  return hasil.tahap === "skema"
    ? `${awalan}skema props tidak sah (${jalurSkema}), ${n} galat:`
    : `${awalan}props tidak sah menurut skema ${jalurSkema}, ${n} galat:`;
}

/** Ringkasan satu baris nilai bawaan yang diterapkan. */
export function ringkasBawaan(diterapkan) {
  if (diterapkan.length === 0) return "tanpa nilai bawaan yang diterapkan";
  const tampil = diterapkan.slice(0, 8).join(", ");
  return `${diterapkan.length} nilai bawaan diterapkan: ${tampil}${diterapkan.length > 8 ? ", ..." : ""}`;
}

// ------------------------------------------------------------------------ CLI
const PETUNJUK = `Pemakaian:
  bun scripts/props.mjs periksa <props.json> [--skema <berkas>] [--json] [--out hasil.json]
Memeriksa props terhadap skema props bertipe (jenis: teks, angka, boolean, warna, pilihan, daftar, objek).
--skema BERKAS  skema (bawaan: props.skema.json di folder props.json)
--json          cetak hasil terstruktur (sah, galat, bawaan diterapkan, props) ke stdout
--out F         tulis props dengan nilai bawaan diterapkan (hanya bila sah)
Kode keluar: 0 sah, 2 tidak sah (props, skema, atau argumen).`;

function gagal(pesan) {
  console.error(`props.mjs: ${pesan}`);
  process.exit(2);
}

async function utama() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: { skema: { type: "string" }, json: { type: "boolean", default: false }, out: { type: "string" }, help: { type: "boolean", short: "h" } },
    });
  } catch (e) {
    gagal(`${e.message}\n${PETUNJUK}`);
  }
  const { values: o, positionals: p } = args;
  if (o.help) {
    console.log(PETUNJUK);
    return;
  }
  if (p[0] !== "periksa") gagal(`subperintah wajib: periksa.\n${PETUNJUK}`);
  if (p.length !== 2) gagal(`periksa menerima tepat satu berkas props.\n${PETUNJUK}`);
  const berkasProps = p[1];
  if (!existsSync(berkasProps) || !statSync(berkasProps).isFile()) gagal(`berkas props tidak ditemukan: ${berkasProps}`);
  let props;
  try {
    props = JSON.parse(readFileSync(berkasProps, "utf8"));
  } catch (e) {
    gagal(`props bukan JSON valid (${berkasProps}): ${e.message}`);
  }
  const jalurSkema = o.skema ?? join(dirname(berkasProps), NAMA_BERKAS_SKEMA);
  let skema;
  try {
    skema = bacaBerkasSkema(jalurSkema);
  } catch (e) {
    if (!o.skema && e instanceof GalatProps && /tidak ditemukan/.test(e.message)) gagal(`${e.message}\n  (beri --skema <berkas>, atau simpan ${NAMA_BERKAS_SKEMA} di folder props.json)`);
    gagal(e.message);
  }
  const hasil = terapkanSkema(skema, props);
  if (o.json) {
    console.log(JSON.stringify({ sah: hasil.sah, tahap: hasil.tahap, skema: jalurSkema, galat: hasil.galat, diterapkan: hasil.diterapkan, props: hasil.props }, null, 2));
  }
  if (!hasil.sah) {
    if (!o.json) console.error(`props.mjs: ${[judulGalat(hasil, jalurSkema), ...barisGalat(hasil.galat)].join("\n")}`);
    process.exit(2);
  }
  if (o.out) {
    try {
      mkdirSync(dirname(resolve(o.out)), { recursive: true });
      writeFileSync(o.out, `${JSON.stringify(hasil.props, null, 2)}\n`);
    } catch (e) {
      gagal(`tidak bisa menulis --out ${o.out}: ${e.message}`);
    }
  }
  if (!o.json) console.log(`${berkasProps} sah menurut ${jalurSkema} (${ringkasBawaan(hasil.diterapkan)})${o.out ? `; ditulis ke ${o.out}` : ""}`);
}

if (import.meta.main) await utama();
