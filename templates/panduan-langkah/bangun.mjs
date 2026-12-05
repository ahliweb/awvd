#!/usr/bin/env bun
/**
 * bangun.mjs — membangun bahan video panduan langkah dari naskah.json dan manifest.json.
 *
 *   bun templates/panduan-langkah/bangun.mjs [--naskah F] [--manifest F] --out DIR [--video NAMA.mp4]
 *   bun templates/panduan-langkah/bangun.mjs --sinkron      # tulis ulang props.json di folder templat
 *
 * Keluaran di DIR: props.json (naskah + manifest + profil audiens efektif; untuk
 * `bun run render templates/panduan-langkah/index.html --props-file DIR/props.json`),
 * caption.vtt (untuk --subtitle atau track di pemutar), dan pemutar.html (halaman pemutar
 * statis, data tertanam). Fail-closed: label `fokus` yang tidak ada di manifest menghentikan
 * pembangunan dengan kode keluar 2 dan daftar label yang tersedia; tidak ada berkas ditulis.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const dir = dirname(fileURLToPath(import.meta.url));
const akar = join(dir, "..", "..");

// runtime.js dan panduan.js adalah skrip browser; dimuat dengan window sementara
function muat(jalur) {
  const sebelum = globalThis.window;
  globalThis.window = { location: { search: "" } };
  try {
    return createRequire(import.meta.url)(jalur);
  } finally {
    if (sebelum === undefined) delete globalThis.window;
    else globalThis.window = sebelum;
  }
}
const RT = muat(join(akar, "scripts", "runtime.js"));
const PL = muat(join(dir, "panduan.js"));

const bacaJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const hms = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
};

/** props gabungan: naskah + manifest + profil audiens efektif (nilai paling ketat). */
export function gabungProps(naskah, manifest, tabelAudiens) {
  const props = { ...naskah, fps: naskah.fps ?? 30, manifest };
  props.audiensEfektif = PL.profilEfektif(naskah.profil, tabelAudiens);
  PL.rencana(props, { durasiBaca: RT.durasiBaca }); // melempar galat bila naskah atau label tidak sah
  return props;
}

export function buatVtt(rencana) {
  const blok = ["WEBVTT", ""];
  const peringatan = [];
  rencana.cues.forEach((c, i) => {
    const baris = RT.pecahBaris(c.teks, { maks: 42, baris: 2 });
    if (baris.melebihi) peringatan.push(`cue ${i + 1} melebihi 2 baris x 42 karakter`);
    blok.push(String(i + 1), `${hms(c.mulai)} --> ${hms(c.akhir)}`, baris.join("\n"), "");
  });
  return { teks: blok.join("\n"), peringatan };
}

/** Data pemutar: bab (pengantar, bab naskah, penutup) dengan transkrip per bab, dan cue. */
export function dataPemutar(props, rencana, { video = "video.mp4", caption = "caption.vtt" } = {}) {
  const fps = rencana.fps;
  const bab = [];
  let kini = null;
  const mulai = (id, judul, ringkas, frame) => { kini = { id, judul, ringkas: ringkas || "", mulai: frame / fps, kalimat: [] }; bab.push(kini); };
  rencana.adegan.forEach((A) => {
    if (A.jenis === "pembuka") mulai("pengantar", "Pengantar", "", A.mulai);
    else if (A.jenis === "kartu") { const b = rencana.bab.find((x) => x.id === A.bab); mulai(b.id, b.judul, b.ringkas, A.mulai); }
    else if (A.jenis === "penutup") mulai("penutup", "Penutup", "", A.mulai);
    A.kalimat.forEach((k) => kini.kalimat.push({ mulai: (A.mulai + k.mulai) / fps, teks: k.teks, nomor: k.nomor || 0, langkah: k.langkah || "" }));
  });
  bab.forEach((b, i) => { b.akhir = i + 1 < bab.length ? bab[i + 1].mulai : rencana.total / fps; });
  return {
    judul: props.judul, bahasa: props.bahasa || "id", video, caption,
    narasi: props.narasi || "tanpa", durasi: rencana.total / fps, bab, cues: rencana.cues,
  };
}

export function buatPemutar(data, templat) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(new RegExp(String.fromCharCode(8232), "g"), "\\u2028").replace(new RegExp(String.fromCharCode(8233), "g"), "\\u2029");
  if (!templat.includes("/*DATA*/null")) throw new Error("pemutar.template.html tanpa penanda /*DATA*/null");
  return templat.replace("/*DATA*/null", json).replace("__JUDUL__", data.judul.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]));
}

if (import.meta.main) {
  const { values: o } = parseArgs({
    options: { naskah: { type: "string" }, manifest: { type: "string" }, out: { type: "string" }, video: { type: "string" }, sinkron: { type: "boolean" } },
    strict: true,
  });
  const gagal = (pesan) => { console.error(`bangun.mjs: ${pesan}`); process.exit(2); };
  if (!o.out && !o.sinkron) gagal("wajib --out DIR (atau --sinkron)");
  try {
    const naskah = bacaJson(resolve(o.naskah || join(dir, "naskah.json")));
    const manifest = bacaJson(resolve(o.manifest || join(dir, "manifest.json")));
    const props = gabungProps(naskah, manifest, bacaJson(join(akar, "data", "audiens.json")));
    const rencana = PL.rencana(props, { durasiBaca: RT.durasiBaca });
    const vtt = buatVtt(rencana);
    vtt.peringatan.forEach((p) => console.error(`peringatan: ${p}`));
    const data = dataPemutar(props, rencana, { video: o.video || "video.mp4" });
    const pemutar = buatPemutar(data, readFileSync(join(dir, "pemutar.template.html"), "utf8"));
    const propsTeks = `${JSON.stringify(props, null, 2)}\n`;
    if (o.sinkron) writeFileSync(join(dir, "props.json"), propsTeks);
    if (o.out) {
      mkdirSync(o.out, { recursive: true });
      writeFileSync(join(o.out, "props.json"), propsTeks);
      writeFileSync(join(o.out, "caption.vtt"), vtt.teks);
      writeFileSync(join(o.out, "pemutar.html"), pemutar);
    }
    console.error(`${rencana.total} frame (${(rencana.total / rencana.fps).toFixed(1)} s), ${rencana.bab.length} bab, ${rencana.cues.length} cue`);
  } catch (e) {
    gagal(e.message);
  }
}
