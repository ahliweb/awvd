#!/usr/bin/env bun
/**
 * awvd / render-massal.mjs — render banyak variasi video dari satu komposisi (KP-129).
 *
 *   bun scripts/render-massal.mjs <komposisi.html|URL> --daftar daftar.json --out-dir DIR
 *        [--skema-props F] [--lanjut] [--serentak N] [--crf N] [--skala X] [--paralel N]
 *        [--cache-segmen [--cache-dir D] [--cache-maks MB]]
 *
 * Daftar: larik JSON `[{ "id": "...", "props": {...} }, ...]` atau JSONL (satu objek per baris, bila
 * berkas berakhiran .jsonl). `id` unik (tanpa membedakan huruf besar-kecil) dan aman sebagai nama berkas.
 * SEMUA butir divalidasi (bentuk, id, dan props terhadap skema bila ada) SEBELUM render pertama;
 * satu galat menggagalkan seluruh batch (kode keluar 2, jalur `butir[i].kunci`) tanpa membuat berkas.
 *
 * Tiap butir dirender oleh `render.mjs` sebagai SUBPROSES (tidak diimpor) ke `DIR/<id>.mp4` lewat berkas
 * sementara lalu diganti nama, sehingga MP4 byte-identik dengan `render.mjs` langsung pada props yang sama.
 * `DIR/manifest.json` deterministik: urut id, tanpa waktu, sha256 per MP4, kunci per butir (props setelah
 * bawaan skema, opsi encode, isi komposisi). `--lanjut` melewati butir yang MP4-nya ada dan cocok manifest.
 * Kode keluar: 0 semua selesai, 1 ada butir gagal render (yang lain tetap jadi), 2 masukan tidak sah.
 * Tanpa jaringan dan tanpa dependensi tambahan. Rincian: docs/render-massal.md. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { terapkanSkema } from "./props-skema.js";
import { bacaBerkasSkema, GalatProps, skemaBeradaDi } from "./props.mjs";

export class GalatDaftar extends Error {}

const akar = dirname(fileURLToPath(import.meta.url));
const renderCli = join(akar, "render.mjs");
const NAMA_MANIFEST = "manifest.json";
const POLA_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const PETUNJUK = `Pemakaian:
  bun scripts/render-massal.mjs <komposisi.html|URL> --daftar daftar.json --out-dir DIR [opsi]
Merender satu MP4 per butir daftar props ({ "id", "props" } dalam larik JSON, atau JSONL bila berkas .jsonl)
ke DIR/<id>.mp4 dan menulis DIR/manifest.json (id, berkas, sha256, kunci, status; urut id, tanpa waktu).
Semua butir divalidasi sebelum render pertama; satu galat = tidak ada yang dirender (kode keluar 2).
Opsi: --skema-props F (bawaan: props.skema.json di folder komposisi), --lanjut (lewati butir yang MP4-nya
      ada dan cocok manifest), --serentak N (render serentak, bawaan 1),
      diteruskan ke render.mjs: --crf N, --skala X, --paralel N, --cache-segmen [--cache-dir D] [--cache-maks MB]
Kode keluar: 0 semua selesai, 1 ada butir gagal render, 2 masukan tidak sah.`;

/** JSON kanonik: kunci objek diurutkan, supaya kunci butir tak bergantung pada urutan kunci props. */
export function kanonik(nilai) {
  if (Array.isArray(nilai)) return `[${nilai.map(kanonik).join(",")}]`;
  if (nilai !== null && typeof nilai === "object") {
    return `{${Object.keys(nilai).sort().map((k) => `${JSON.stringify(k)}:${kanonik(nilai[k])}`).join(",")}}`;
  }
  return JSON.stringify(nilai);
}
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

/** Urai teks daftar: larik JSON, atau JSONL bila `jsonl`. Melempar GalatDaftar. */
export function uraiDaftar(teks, jsonl) {
  if (!jsonl) {
    let nilai;
    try {
      nilai = JSON.parse(teks);
    } catch (e) {
      throw new GalatDaftar(`daftar bukan JSON valid: ${e.message}`);
    }
    if (!Array.isArray(nilai)) throw new GalatDaftar("daftar harus larik JSON (atau berkas .jsonl)");
    return nilai;
  }
  const hasil = [];
  teks.split(/\r?\n/).forEach((baris, i) => {
    if (baris.trim() === "") return;
    try {
      hasil.push(JSON.parse(baris));
    } catch (e) {
      throw new GalatDaftar(`baris ${i + 1} bukan JSON valid: ${e.message}`);
    }
  });
  return hasil;
}

/**
 * Periksa bentuk, id, dan props setiap butir. Mengembalikan { galat: string[], butir } dengan
 * butir = [{ id, props (setelah bawaan skema), asli (props masukan) }] sesuai urutan masukan.
 */
export function periksaDaftar(daftar, skema, jalurSkema = "") {
  const galat = [];
  const butir = [];
  if (daftar.length === 0) galat.push("daftar kosong: minimal satu butir");
  const pernah = new Map();
  daftar.forEach((b, i) => {
    const awal = `butir[${i}]`;
    if (b === null || typeof b !== "object" || Array.isArray(b)) {
      galat.push(`${awal}: harus objek { id, props }`);
      return;
    }
    for (const k of Object.keys(b)) if (k !== "id" && k !== "props") galat.push(`${awal}.${k}: kunci tak dikenal (hanya id dan props)`);
    let idSah = false;
    if (typeof b.id !== "string") galat.push(`${awal}.id: harus teks`);
    else if (!POLA_ID.test(b.id) || b.id.endsWith(".") || /^(manifest)$/i.test(b.id)) {
      galat.push(`${awal}.id: ${JSON.stringify(b.id)} tidak aman untuk nama berkas (huruf, angka, titik, garis bawah, strip; awal huruf atau angka; maks 64; bukan "manifest")`);
    } else {
      const kunci = b.id.toLowerCase();
      if (pernah.has(kunci)) galat.push(`${awal}.id: ${JSON.stringify(b.id)} ganda (sama dengan butir[${pernah.get(kunci)}], huruf besar-kecil dianggap sama)`);
      else {
        pernah.set(kunci, i);
        idSah = true;
      }
    }
    if (b.props === null || typeof b.props !== "object" || Array.isArray(b.props)) {
      galat.push(`${awal}.props: harus objek`);
      return;
    }
    let propsAkhir = b.props;
    if (skema) {
      const h = terapkanSkema(skema, b.props);
      if (!h.sah) {
        if (h.tahap === "skema") {
          galat.push(`skema props tidak sah (${jalurSkema}): ${h.galat.length} galat`);
          return;
        }
        for (const g of h.galat) {
          const pre = g.jalur === "" ? "(akar): " : `${g.jalur}: `;
          const isi = g.pesan.startsWith(pre) ? g.pesan.slice(pre.length) : g.pesan;
          galat.push(`${awal}.${g.jalur === "" ? "props" : g.jalur}: ${isi}`);
        }
        return;
      }
      propsAkhir = h.props;
    }
    if (idSah) butir.push({ id: b.id, props: propsAkhir, asli: b.props });
  });
  return { galat, butir };
}

/** Kunci butir: berubah bila props (setelah bawaan), opsi yang memengaruhi byte, atau isi komposisi berubah. */
export function kunciButir({ props, crf, skala, komposisiHash }) {
  return sha256(kanonik({ v: 1, props, crf, skala, komposisi: komposisiHash }));
}

/** Manifest deterministik: urut id, tanpa waktu. */
export function susunManifest(entri) {
  const urut = [...entri].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return `${JSON.stringify({ versi: 1, butir: urut.map((e) => ({ id: e.id, berkas: `${e.id}.mp4`, sha256: e.sha256 ?? null, kunci: e.kunci, status: e.status })) }, null, 2)}\n`;
}

function tulisAtomik(jalur, isi) {
  const sementara = `${jalur}.tmp`;
  writeFileSync(sementara, isi);
  renameSync(sementara, jalur);
}

function gagal(pesan, kode = 2) {
  console.error(`render-massal.mjs: ${pesan}`);
  process.exit(kode);
}

async function utama() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        daftar: { type: "string" },
        "out-dir": { type: "string" },
        "skema-props": { type: "string" },
        lanjut: { type: "boolean", default: false },
        serentak: { type: "string", default: "1" },
        crf: { type: "string", default: "18" },
        skala: { type: "string", default: "1" },
        paralel: { type: "string" },
        "cache-segmen": { type: "boolean", default: false },
        "cache-dir": { type: "string" },
        "cache-maks": { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    gagal(`${e.message}\n${PETUNJUK}`);
  }
  const { values: o, positionals: p } = args;
  if (o.help) {
    console.log(PETUNJUK);
    return;
  }
  if (p.length !== 1) gagal(`harus tepat satu komposisi.\n${PETUNJUK}`);
  if (!o.daftar) gagal(`--daftar wajib.\n${PETUNJUK}`);
  if (!o["out-dir"]) gagal(`--out-dir wajib.\n${PETUNJUK}`);
  const angka = (nama, nilai, min, bulat) => {
    const n = Number(nilai);
    if (nilai === undefined || nilai === "" || !Number.isFinite(n) || n < min || (bulat && !Number.isInteger(n))) gagal(`--${nama} tidak valid: "${nilai}"`);
    return n;
  };
  const serentak = angka("serentak", o.serentak, 1, true);
  if (serentak > 16) gagal("--serentak maksimal 16");
  const crf = angka("crf", o.crf, 0, true);
  if (crf > 51) gagal("--crf harus 0..51");
  const skala = angka("skala", o.skala, 0.1, false);
  if (o.paralel !== undefined) angka("paralel", o.paralel, 1, true);
  if (o["cache-maks"] !== undefined) angka("cache-maks", o["cache-maks"], 0.001, false);
  if (!o["cache-segmen"] && (o["cache-dir"] !== undefined || o["cache-maks"] !== undefined)) console.error("peringatan: --cache-dir dan --cache-maks diabaikan tanpa --cache-segmen");

  const komposisi = p[0];
  const lokal = !/^https?:\/\//i.test(komposisi) && !/^file:\/\//i.test(komposisi);
  if (lokal && (!existsSync(komposisi) || !statSync(komposisi).isFile())) gagal(`komposisi tidak ditemukan: ${komposisi}`);
  if (!existsSync(o.daftar) || !statSync(o.daftar).isFile()) gagal(`berkas daftar tidak ditemukan: ${o.daftar}`);

  let daftar;
  try {
    daftar = uraiDaftar(readFileSync(o.daftar, "utf8"), /\.jsonl$/i.test(o.daftar));
  } catch (e) {
    if (e instanceof GalatDaftar) gagal(e.message);
    throw e;
  }
  let skema = null;
  const jalurSkema = o["skema-props"] ?? skemaBeradaDi(komposisi);
  if (jalurSkema) {
    try {
      skema = bacaBerkasSkema(jalurSkema);
    } catch (e) {
      if (e instanceof GalatProps) gagal(e.message);
      throw e;
    }
  }
  const { galat, butir } = periksaDaftar(daftar, skema, jalurSkema ?? "");
  if (galat.length > 0) {
    const baris = galat.slice(0, 40).map((g) => `  - ${g}`);
    if (galat.length > 40) baris.push(`  ... dan ${galat.length - 40} galat lain`);
    gagal(`daftar tidak sah (${o.daftar}), ${galat.length} galat; tidak ada yang dirender:\n${baris.join("\n")}`);
  }

  // komposisi lokal: isi berkas masuk kunci; URL: teks URL (isinya di luar kendali kita)
  const komposisiHash = lokal ? sha256(readFileSync(komposisi)) : sha256(komposisi);
  const dir = resolve(o["out-dir"]);
  try {
    mkdirSync(dir, { recursive: true });
  } catch (e) {
    gagal(`tidak bisa membuat --out-dir ${o["out-dir"]}: ${e.message}`);
  }
  const jalurManifest = join(dir, NAMA_MANIFEST);
  let lama = new Map();
  if (o.lanjut && existsSync(jalurManifest)) {
    try {
      const m = JSON.parse(readFileSync(jalurManifest, "utf8"));
      if (m && Array.isArray(m.butir)) for (const e of m.butir) lama.set(e.id, e);
    } catch {
      lama = new Map(); // manifest rusak: tidak ada yang dilewati
    }
  }

  const status = new Map(); // id -> { id, kunci, status, sha256 }
  for (const b of butir) {
    b.kunci = kunciButir({ props: b.props, crf, skala, komposisiHash });
    status.set(b.id, { id: b.id, kunci: b.kunci, status: "tertunda", sha256: null });
  }
  const simpan = () => tulisAtomik(jalurManifest, susunManifest([...status.values()]));

  const tmp = mkdtempSync(join(tmpdir(), "awvd-massal-"));
  const antre = [];
  let dilewati = 0;
  for (const b of butir) {
    const berkas = join(dir, `${b.id}.mp4`);
    const e = lama.get(b.id);
    if (o.lanjut && e && e.status === "selesai" && e.kunci === b.kunci && e.sha256 && existsSync(berkas) && sha256(readFileSync(berkas)) === e.sha256) {
      status.set(b.id, { id: b.id, kunci: b.kunci, status: "selesai", sha256: e.sha256 });
      dilewati++;
      console.error(`[lewati] ${b.id}: MP4 ada dan cocok manifest`);
    } else antre.push(b);
  }
  simpan();

  const anak = new Set(); // hanya subproses milik run ini
  let nomor = 0;
  async function kerjakan(b) {
    const berkasProps = join(tmp, `${b.id}.props.json`);
    writeFileSync(berkasProps, JSON.stringify(b.asli));
    const sementara = join(dir, `.${b.id}.tmp.mp4`);
    const cmd = [process.execPath, renderCli, komposisi, "--out", sementara, "--props-file", berkasProps, "--crf", String(crf), "--skala", String(skala)];
    if (o["skema-props"]) cmd.push("--skema-props", o["skema-props"]);
    if (o.paralel !== undefined) cmd.push("--paralel", o.paralel);
    if (o["cache-segmen"]) {
      cmd.push("--cache-segmen");
      if (o["cache-dir"] !== undefined) cmd.push("--cache-dir", o["cache-dir"]);
      if (o["cache-maks"] !== undefined) cmd.push("--cache-maks", o["cache-maks"]);
    }
    const sub = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    anak.add(sub);
    const [out, err, kode] = await Promise.all([new Response(sub.stdout).text(), new Response(sub.stderr).text(), sub.exited]);
    anak.delete(sub);
    const i = ++nomor;
    if (kode === 0 && existsSync(sementara)) {
      renameSync(sementara, join(dir, `${b.id}.mp4`));
      const h = sha256(readFileSync(join(dir, `${b.id}.mp4`)));
      status.set(b.id, { id: b.id, kunci: b.kunci, status: "selesai", sha256: h });
      console.error(`[${i}/${antre.length}] ${b.id}: selesai`);
    } else {
      rmSync(sementara, { force: true });
      rmSync(join(dir, `${b.id}.mp4`), { force: true }); // MP4 lama tak lagi cocok dengan props ini
      status.set(b.id, { id: b.id, kunci: b.kunci, status: "gagal", sha256: null });
      const ekor = `${err}${out}`.trim().split("\n").slice(-8).join("\n    ");
      console.error(`[${i}/${antre.length}] ${b.id}: GAGAL (kode keluar ${kode})\n    ${ekor}`);
    }
    simpan();
  }

  try {
    let berikut = 0;
    const pekerja = Array.from({ length: Math.min(serentak, antre.length) }, async () => {
      while (berikut < antre.length) await kerjakan(antre[berikut++]);
    });
    await Promise.all(pekerja);
  } finally {
    for (const s of anak) s.kill(); // hanya PID milik run ini (bila terhenti oleh galat tak terduga)
    rmSync(tmp, { recursive: true, force: true });
  }
  simpan();
  const semua = [...status.values()];
  const nGagal = semua.filter((e) => e.status === "gagal").length;
  console.log(`render-massal: ${semua.length - nGagal}/${semua.length} selesai (${dilewati} dilewati), ${nGagal} gagal; manifest ${jalurManifest}`);
  process.exit(nGagal > 0 ? 1 : 0);
}

if (import.meta.main) await utama();
