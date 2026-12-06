#!/usr/bin/env bun
/**
 * potong-senyap.mjs — rencana potong jeda senyap dan penerapannya ke timeline.json.
 *
 * Masukan: analisis-audio.json (keluaran `bun run analisis-audio`, interval senyap per frame,
 * KP-123) atau berkas audio yang dianalisis langsung lewat modul analisis. Keluaran:
 * rencana-potong.json (rentang dipertahankan dan dibuang dalam frame bilangan bulat, total durasi
 * sebelum dan sesudah) dan, bila diminta, timeline baru: satu butir klip video dipecah menjadi
 * beberapa butir berurutan dengan `dari` dan `durasi` yang sesuai, butir berikutnya di track yang
 * sama digeser, hasilnya divalidasi `periksaTimeline` (ketat) SEBELUM ditulis, dan sumber tidak
 * pernah ditimpa. Seluruh aritmetika memakai bilangan bulat. Rincian: docs/potong-senyap.md.
 * Karya asli repo ini.
 *
 *   bun scripts/potong-senyap.mjs <analisis-audio.json | audio> [--fps N] [--rencana rencana-potong.json]
 *       [--potong-min-ms 500] [--sisa-ms 120] [--maks-potong-ms 5000]
 *       [--ambang-db -50] [--senyap-min-ms 300]                # hanya bila masukan berupa audio
 *       [--timeline timeline.json --butir ID --out timeline-baru.json]
 *
 * Kode keluar: 0 berhasil, 2 argumen atau masukan tidak valid atau penerapan ditolak (termasuk
 * hasil yang gagal validasi), 1 galat dekode atau tulis.
 */
import { parseArgs } from "node:util";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { analisisDariBerkas, PARAMETER_ANALISIS } from "./analisis-audio.mjs";
import { BATAS_BERKAS_BYTE, periksaTimeline } from "./timeline.mjs";

export const VERSI_RENCANA_POTONG = 1;

/** Parameter bawaan (keputusan desain KP-130); diekspor agar uji dan dokumen merujuk angka yang sama. */
export const PARAMETER_POTONG = Object.freeze({
  potongMinMs: 500, // senyap yang lebih pendek dibiarkan: itu jeda napas dan ritme
  sisaMs: 120, // jeda yang dipertahankan di tiap sisi potongan
  maksPotongMs: 5000, // paling banyak dibuang dari satu senyap
  batasAnalisisByte: 200_000_000,
});

const P = PARAMETER_POTONG;

/** Galat penerapan atau masukan: kode keluar 2 (bukan galat tak terduga). */
export class GalatPotong extends Error {
  constructor(pesan) {
    super(pesan);
    this.name = "GalatPotong";
  }
}

const adaObjek = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const bulat = (x) => Number.isSafeInteger(x);

// ------------------------------------------------------------ rencana potong (murni)

/** Parameter ms -> frame (bilangan bulat, fps bulat): batas bawah dibulatkan ke atas, sisa ke terdekat, batas atas ke bawah. */
export function parameterFrame(fps, { potongMinMs, sisaMs, maksPotongMs }) {
  if (!(bulat(fps) && fps >= 1 && fps <= PARAMETER_ANALISIS.fpsMaks)) throw new GalatPotong(`fps harus bilangan bulat 1..${PARAMETER_ANALISIS.fpsMaks}: ${fps}`);
  for (const [nama, v, min] of [["potongMinMs", potongMinMs, 0], ["sisaMs", sisaMs, 0], ["maksPotongMs", maksPotongMs, 1]]) {
    if (!(bulat(v) && v >= min)) throw new GalatPotong(`${nama} harus bilangan bulat ms >= ${min}: ${v}`);
  }
  return {
    potongMinFrame: Math.max(1, Math.floor((potongMinMs * fps + 999) / 1000)),
    sisaFrame: Math.floor((sisaMs * fps + 500) / 1000),
    maksPotongFrame: Math.max(1, Math.floor((maksPotongMs * fps) / 1000)),
  };
}

/** Memeriksa bentuk analisis-audio.json yang akan dipakai (fail-closed); mengembalikan analisis. */
export function periksaAnalisis(d) {
  if (!adaObjek(d)) throw new GalatPotong("analisis audio harus objek JSON");
  if (d.versi !== 1) throw new GalatPotong(`versi analisis ${JSON.stringify(d.versi)} tidak dikenal (hanya 1)`);
  if (!(bulat(d.fps) && d.fps >= 1 && d.fps <= PARAMETER_ANALISIS.fpsMaks)) throw new GalatPotong(`fps analisis harus bilangan bulat 1..${PARAMETER_ANALISIS.fpsMaks}: ${d.fps}`);
  if (!(bulat(d.jumlahFrame) && d.jumlahFrame >= 1)) throw new GalatPotong("jumlahFrame analisis harus bilangan bulat >= 1");
  if (!Array.isArray(d.senyap)) throw new GalatPotong("analisis tidak memuat larik senyap");
  let batas = 0;
  d.senyap.forEach((s, i) => {
    if (!(adaObjek(s) && bulat(s.awal) && bulat(s.akhir))) throw new GalatPotong(`senyap[${i}] harus {awal, akhir} bilangan bulat`);
    if (!(s.awal >= batas && s.akhir > s.awal && s.akhir <= d.jumlahFrame)) throw new GalatPotong(`senyap[${i}] [${s.awal}, ${s.akhir}) tidak berurutan atau di luar 0..${d.jumlahFrame}`);
    batas = s.akhir;
  });
  return d;
}

const ms = (frame, fps) => Math.round((frame * 1000) / fps);

/**
 * Rencana potong dari interval senyap.
 * Aturan: tiap senyap berpanjang >= potongMinFrame dipotong di bagian tengahnya: sisaFrame frame
 * di tiap sisi dipertahankan, sisanya dibuang paling banyak maksPotongFrame (sisanya, bila
 * lebih panjang, tetap di sisi akhir senyap). Senyap yang tak menyisakan apa-apa setelah sisa
 * dipertahankan dibiarkan. Hasil dipotong ke `rentang` (bawaan seluruh audio); frame di luar
 * hasil analisis tidak dianalisis sehingga selalu dipertahankan.
 * @param {object} analisis analisis-audio.json yang sah
 * @param {{potongMinMs?: number, sisaMs?: number, maksPotongMs?: number}} param
 * @param {{awal: number, akhir: number}} [rentang] jendela frame (setengah terbuka) yang direncanakan
 */
export function rencanaPotong(analisis, param = {}, rentang) {
  periksaAnalisis(analisis);
  const parameter = { potongMinMs: P.potongMinMs, sisaMs: P.sisaMs, maksPotongMs: P.maksPotongMs, ...param };
  const fps = analisis.fps;
  const f = parameterFrame(fps, parameter);
  const r0 = rentang?.awal ?? 0;
  const r1 = rentang?.akhir ?? analisis.jumlahFrame;
  if (!(bulat(r0) && bulat(r1) && r0 >= 0 && r1 > r0)) throw new GalatPotong(`rentang tidak sah: [${r0}, ${r1})`);
  if (r0 >= analisis.jumlahFrame) throw new GalatPotong(`rentang mulai di frame ${r0}, di luar analisis (${analisis.jumlahFrame} frame)`);

  const dibuang = [];
  for (const s of analisis.senyap) {
    if (s.akhir - s.awal < f.potongMinFrame) continue;
    const a = s.awal + f.sisaFrame;
    const b = s.akhir - f.sisaFrame;
    if (b <= a) continue;
    const awal = Math.max(a, r0);
    const akhir = Math.min(a + Math.min(b - a, f.maksPotongFrame), r1);
    if (akhir > awal) dibuang.push({ awal, akhir, durasi: akhir - awal });
  }

  const dipertahankan = [];
  let kursor = r0, keluar = 0;
  for (const d of [...dibuang, { awal: r1, akhir: r1 }]) {
    if (d.awal > kursor) {
      dipertahankan.push({ awal: kursor, akhir: d.awal, awalKeluar: keluar });
      keluar += d.awal - kursor;
    }
    kursor = d.akhir;
  }
  const durasiSebelum = r1 - r0;
  const durasiSesudah = keluar;
  return {
    versi: VERSI_RENCANA_POTONG,
    sumber: analisis.sumber ?? null,
    fps,
    jumlahFrame: analisis.jumlahFrame,
    parameter: { ...parameter, ...f },
    rentang: { awal: r0, akhir: r1 },
    dipertahankan,
    dibuang,
    durasiSebelum,
    durasiSesudah,
    durasiSebelumMs: ms(durasiSebelum, fps),
    durasiSesudahMs: ms(durasiSesudah, fps),
  };
}

/** Serialisasi tetap rencana (urutan kunci tetap, 2 spasi, akhir baris). */
export function rencanaKeJson(r) {
  return `${JSON.stringify(r, null, 2)}\n`;
}

// ------------------------------------------------------------ penerapan ke timeline (murni)

const SALIN = (o) => JSON.parse(JSON.stringify(o));

/** Cari butir menurut id di semua track. */
function cariButir(t, id) {
  for (const track of t.track) {
    const b = track.butir.find((x) => x.id === id);
    if (b) return { track, butir: b };
  }
  return null;
}

/** Jendela baca klip butir (frame klip, setengah terbuka) setelah kelayakan dipastikan. */
export function jendelaButir(butir) {
  const dari = butir.dari ?? 0;
  return { awal: dari, akhir: dari + butir.durasi };
}

/** Kelayakan butir untuk dipecah; melempar GalatPotong dengan alasan jelas (fail-closed). */
export function periksaButirDapatDipotong(t, id) {
  const ketemu = cariButir(t, id);
  if (!ketemu) throw new GalatPotong(`butir "${id}" tidak ada di timeline`);
  const { track, butir } = ketemu;
  if (butir.jenis !== "video") throw new GalatPotong(`butir "${id}" berjenis "${butir.jenis}"; hanya butir klip video yang dapat dipotong`);
  if (Object.hasOwn(butir, "waktu")) {
    throw new GalatPotong(`butir "${id}" memakai waktu (kecepatan, balik, bekukan, atau habis): potongan pada klip ber-waktu ditolak karena peta waktu per butir tidak dapat dibagi tanpa mengubah hasil; hapus waktu atau potong manual`);
  }
  if (Object.hasOwn(butir, "properti")) throw new GalatPotong(`butir "${id}" memakai properti (keyframe berkait frame lokal butir): potongan ditolak`);
  if (butir.animasi?.penekanan?.length) throw new GalatPotong(`butir "${id}" memakai animasi.penekanan (jendela berkait frame lokal butir): potongan ditolak`);
  if (butir.transisi && track.jenis !== "video") throw new GalatPotong(`butir "${id}" bertransisi di track bukan video`);
  return ketemu;
}

/**
 * Menerapkan rencana ke satu butir klip video (salinan timeline; masukan tidak diubah).
 * Butir dipecah menjadi satu butir per rentang dipertahankan: butir pertama mempertahankan id,
 * transisi masuk, `bawa`, dan animasi masuk; butir terakhir animasi keluar; pecahan berikutnya
 * membawa semua `elemen` butir (`bawa` = `elemen`); id lain `<id>-2`, `<id>-3`, dan
 * seterusnya. Butir berikutnya di track yang sama digeser sebesar total yang dibuang; track
 * lain tidak diubah (dilaporkan di `catatan`). `proyek.durasi` menjadi
 * max(akhir butir terjauh, durasi lama - total dibuang).
 * @returns {{ timeline: object, catatan: string[], pecahan: string[], dibuang: number }}
 */
export function terapkanKeTimeline(t, id, rencana) {
  const { track, butir } = periksaButirDapatDipotong(t, id);
  const fps = t.proyek.fps;
  if (rencana.fps !== fps) throw new GalatPotong(`fps analisis (${rencana.fps}) berbeda dari fps timeline (${fps}); analisis ulang dengan --fps ${fps}`);
  const jendela = jendelaButir(butir);
  if (rencana.rentang.awal !== jendela.awal || rencana.rentang.akhir !== jendela.akhir) {
    throw new GalatPotong(`rencana untuk rentang [${rencana.rentang.awal}, ${rencana.rentang.akhir}) tidak cocok dengan jendela baca butir "${id}" [${jendela.awal}, ${jendela.akhir})`);
  }
  if (rencana.dipertahankan.length === 0) throw new GalatPotong("rencana tidak menyisakan frame yang dipertahankan");

  const akhirLama = butir.mulai + butir.durasi;
  const dibuang = rencana.durasiSebelum - rencana.durasiSesudah;
  const muatan = new Set(t.track.flatMap((x) => x.butir.map((b) => b.id)));
  const baru = SALIN(t);
  const trackBaru = baru.track.find((x) => x.id === track.id);
  const asli = trackBaru.butir.find((x) => x.id === id);

  // Butir lain di track yang sama: sebelum (tetap), sesudah (digeser), atau menyentuh butir ini (ditolak
  // kecuali tumpang tindih transisi masuk milik butir ini sendiri dengan butir sebelumnya).
  for (const o of trackBaru.butir) {
    if (o === asli) continue;
    const oAkhir = o.mulai + o.durasi;
    if (oAkhir <= asli.mulai) continue;
    if (o.mulai >= akhirLama) { o.mulai -= dibuang; continue; }
    const transisiMasukSendiri = o.mulai < asli.mulai && asli.transisi && oAkhir <= asli.mulai + asli.transisi.durasi;
    if (!transisiMasukSendiri) throw new GalatPotong(`butir "${o.id}" di track "${track.id}" tumpang tindih dengan butir "${id}" (selain transisi masuknya): potongan ditolak`);
  }

  const banyak = rencana.dipertahankan.length;
  const pecahan = [];
  const hasil = rencana.dipertahankan.map((k, n) => {
    const id2 = n === 0 ? id : `${id}-${n + 1}`;
    if (n > 0 && muatan.has(id2)) throw new GalatPotong(`id "${id2}" untuk pecahan butir sudah dipakai di timeline`);
    pecahan.push(id2);
    const p = {};
    for (const [kunci, nilai] of Object.entries(asli)) {
      if (kunci === "id") p.id = id2;
      else if (kunci === "mulai") p.mulai = asli.mulai + k.awalKeluar;
      else if (kunci === "durasi") p.durasi = k.akhir - k.awal;
      else if (kunci === "dari") p.dari = k.awal;
      else if (kunci === "transisi") { if (n === 0) p.transisi = nilai; }
      else if (kunci === "bawa") { if (n === 0) p.bawa = nilai; }
      else if (kunci === "animasi") {
        const a = {};
        if (n === 0 && nilai.masuk) a.masuk = nilai.masuk;
        if (n === banyak - 1 && nilai.keluar) a.keluar = nilai.keluar;
        if (Object.keys(a).length) p.animasi = a;
      } else p[kunci] = nilai;
      if (kunci === "klip" && !Object.hasOwn(asli, "dari") && k.awal > 0) p.dari = k.awal;
    }
    // Elemen terbawa (KP-142): batas antar-pecahan adalah potongan di dalam butir yang sama, jadi semua
    // `elemen` butir terbawa melewatinya. Pecahan pertama mempertahankan `bawa` asli (batas masuk butir).
    if (n > 0 && Array.isArray(asli.elemen) && asli.elemen.length) p.bawa = [...asli.elemen];
    return p;
  });
  trackBaru.butir.splice(trackBaru.butir.indexOf(asli), 1, ...hasil);

  const akhirTerjauh = Math.max(...baru.track.flatMap((x) => x.butir.map((b) => b.mulai + b.durasi)));
  baru.proyek.durasi = Math.max(akhirTerjauh, t.proyek.durasi - dibuang);

  // Butir di track lain tidak digeser; yang berakhir sesudah potongan pertama (posisi timeline) bisa tak sinkron lagi.
  const catatan = [];
  if (rencana.dibuang.length) {
    const titik = butir.mulai + rencana.dibuang[0].awal - jendela.awal;
    const lain = [];
    for (const x of t.track) {
      if (x.id === track.id) continue;
      for (const b of x.butir) if (b.mulai + b.durasi > titik) lain.push(`${x.id}/${b.id}`);
    }
    if (lain.length) {
      catatan.push(`${lain.length} butir di track lain yang berakhir sesudah potongan pertama (frame ${titik}) TIDAK digeser (${lain.slice(0, 8).join(", ")}${lain.length > 8 ? ", ..." : ""}); sinkronkan manual bila perlu`);
    }
  }
  return { timeline: baru, catatan, pecahan, dibuang };
}

// ------------------------------------------------------------ CLI
function gagal(pesan, kode = 1) {
  console.error(`potong-senyap: ${pesan}`);
  process.exit(kode);
}

/** Jalur nyata berkas (mengikuti tautan simbolik) atau, bila belum ada, folder nyata + nama berkas. */
export function jalurNyata(p) {
  const r = resolve(p);
  try { return realpathSync(r); } catch {
    try { return join(realpathSync(dirname(r)), basename(r)); } catch { return r; }
  }
}

export function tulisAtomik(berkas, isi) {
  mkdirSync(dirname(berkas), { recursive: true });
  const sementara = `${berkas}.tmp-${process.pid}`;
  try {
    writeFileSync(sementara, isi);
    renameSync(sementara, berkas);
  } catch (e) {
    rmSync(sementara, { force: true });
    throw e;
  }
}

const PETUNJUK = `Pemakaian:
  bun scripts/potong-senyap.mjs <analisis-audio.json | audio> [--fps N] [--rencana rencana-potong.json]
      [--potong-min-ms ${P.potongMinMs}] [--sisa-ms ${P.sisaMs}] [--maks-potong-ms ${P.maksPotongMs}]
      [--ambang-db -50] [--senyap-min-ms ${PARAMETER_ANALISIS.senyapMinMs}]
      [--timeline timeline.json --butir ID --out timeline-baru.json]
Membuat rencana potong deterministik dari interval senyap (frame bilangan bulat) dan, dengan
--timeline, menerapkannya ke satu butir klip video: dipecah menjadi butir berurutan, butir
berikutnya di track yang sama digeser, hasil divalidasi ketat sebelum ditulis; sumber tidak pernah
ditimpa.
--fps N            fps analisis bila masukan audio (bawaan: fps timeline bila ada --timeline, selain itu 30)
--rencana F        berkas rencana (bawaan rencana-potong.json)
--potong-min-ms M  senyap minimum yang dipotong (bawaan ${P.potongMinMs})
--sisa-ms M        jeda yang dipertahankan di tiap sisi potongan (bawaan ${P.sisaMs})
--maks-potong-ms M batas paling banyak yang dibuang dari satu senyap (bawaan ${P.maksPotongMs})
--ambang-db D, --senyap-min-ms M  parameter analisis, hanya untuk masukan audio
--timeline F       timeline.json sumber (tidak diubah); butuh --butir dan --out
--butir ID         id butir klip video yang dipotong
--out F            timeline hasil; harus di folder yang sama dengan sumber (jalur manifes relatif)
Kode keluar: 0 berhasil; 2 argumen, masukan, penerapan, atau validasi hasil ditolak; 1 galat dekode atau tulis.`;

async function utama() {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      allowNegative: false,
      options: {
        fps: { type: "string" },
        rencana: { type: "string", default: "rencana-potong.json" },
        "potong-min-ms": { type: "string", default: String(P.potongMinMs) },
        "sisa-ms": { type: "string", default: String(P.sisaMs) },
        "maks-potong-ms": { type: "string", default: String(P.maksPotongMs) },
        "ambang-db": { type: "string", default: "-50" },
        "senyap-min-ms": { type: "string", default: String(PARAMETER_ANALISIS.senyapMinMs) },
        timeline: { type: "string" },
        butir: { type: "string" },
        out: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    gagal(`${e.message}\n${PETUNJUK}`, 2);
  }
  const { values: o, positionals } = parsed;
  if (o.help) { console.log(PETUNJUK); return; }
  if (positionals.length !== 1) gagal(`harus ada tepat satu masukan (analisis-audio.json atau audio)\n${PETUNJUK}`, 2);
  const bil = (s, nama) => { if (!/^\d+$/.test(s)) gagal(`${nama} harus bilangan bulat tak negatif: ${s}`, 2); return Number(s); };
  const param = {
    potongMinMs: bil(o["potong-min-ms"], "--potong-min-ms"),
    sisaMs: bil(o["sisa-ms"], "--sisa-ms"),
    maksPotongMs: bil(o["maks-potong-ms"], "--maks-potong-ms"),
  };
  if (!o.timeline && (o.butir || o.out)) gagal("--butir dan --out hanya bermakna bersama --timeline", 2);
  if (o.timeline && !(o.butir && o.out)) gagal("--timeline membutuhkan --butir dan --out", 2);
  const masukan = resolve(positionals[0]);
  if (!existsSync(masukan) || !statSync(masukan).isFile()) gagal(`masukan tidak ditemukan: ${positionals[0]}`, 2);

  // timeline sumber
  let t = null, dirTimeline = null, jalurTimeline = null;
  if (o.timeline) {
    const b = resolve(o.timeline);
    if (!existsSync(b) || !statSync(b).isFile()) gagal(`timeline tidak ditemukan: ${o.timeline}`, 2);
    if (statSync(b).size > BATAS_BERKAS_BYTE) gagal(`${o.timeline} melebihi batas ${BATAS_BERKAS_BYTE / 1e6} MB`, 2);
    try { t = JSON.parse(readFileSync(b, "utf8")); } catch (e) { gagal(`${o.timeline} bukan JSON valid: ${e.message}`, 2); }
    if (!(adaObjek(t) && adaObjek(t.proyek) && Array.isArray(t.track) && t.track.every((x) => adaObjek(x) && Array.isArray(x.butir)))) gagal(`${o.timeline} bukan timeline skema 1`, 2);
    dirTimeline = dirname(b);
    jalurTimeline = jalurNyata(b);
  }

  // analisis
  let analisis;
  try {
    if (/\.json$/i.test(masukan)) {
      if (statSync(masukan).size > P.batasAnalisisByte) throw new GalatPotong(`${positionals[0]} melebihi batas ${P.batasAnalisisByte / 1e6} MB`);
      try { analisis = JSON.parse(readFileSync(masukan, "utf8")); } catch (e) { throw new GalatPotong(`${positionals[0]} bukan JSON valid: ${e.message}`); }
      periksaAnalisis(analisis);
      if (o.fps !== undefined && Number(o.fps) !== analisis.fps) throw new GalatPotong(`--fps ${o.fps} berbeda dari fps analisis (${analisis.fps})`);
    } else {
      const fps = o.fps !== undefined ? bil(o.fps, "--fps") : (t?.proyek.fps ?? 30);
      const ambang = o["ambang-db"];
      if (!/^-?\d+(\.\d+)?$/.test(ambang)) throw new GalatPotong(`--ambang-db harus berupa angka: ${ambang}`);
      const opsi = { fps, ambangSenyapDb10: Math.round(Number(ambang) * 10), senyapMinMs: bil(o["senyap-min-ms"], "--senyap-min-ms") };
      if (!(opsi.ambangSenyapDb10 <= 0 && opsi.ambangSenyapDb10 >= PARAMETER_ANALISIS.lantaiDb10)) throw new GalatPotong("--ambang-db harus di antara -100 dan 0");
      if (!(bulat(fps) && fps >= 1 && fps <= PARAMETER_ANALISIS.fpsMaks)) throw new GalatPotong(`fps harus bilangan bulat 1..${PARAMETER_ANALISIS.fpsMaks}`);
      try { analisis = await analisisDariBerkas(masukan, opsi); } catch (e) { gagal(e.message, 1); }
    }
  } catch (e) {
    if (e instanceof GalatPotong) gagal(e.message, 2);
    throw e;
  }

  // rencana (+ penerapan)
  let rencana, hasil = null;
  try {
    if (t) {
      const ketemu = periksaButirDapatDipotong(t, o.butir);
      rencana = rencanaPotong(analisis, param, jendelaButir(ketemu.butir));
      hasil = terapkanKeTimeline(t, o.butir, rencana);
    } else {
      rencana = rencanaPotong(analisis, param);
    }
  } catch (e) {
    if (e instanceof GalatPotong) gagal(e.message, 2);
    throw e;
  }

  const jalurRencana = jalurNyata(o.rencana);
  let jalurOut = null;
  if (hasil) {
    jalurOut = jalurNyata(o.out);
    if (dirname(jalurOut) !== dirname(jalurTimeline)) gagal("--out harus berada di folder yang sama dengan timeline sumber (jalur manifes relatif terhadap folder itu)", 2);
  }
  const terlindung = new Map([[jalurNyata(masukan), "masukan analisis"]]);
  if (jalurTimeline) terlindung.set(jalurTimeline, "timeline sumber");
  for (const [nama, jalur] of [["--rencana", jalurRencana], ["--out", jalurOut]]) {
    if (jalur && terlindung.has(jalur)) gagal(`${nama} menunjuk ke ${terlindung.get(jalur)} (${jalur}); sumber tidak boleh ditimpa`, 2);
  }
  if (jalurOut && jalurOut === jalurRencana) gagal("--out dan --rencana tidak boleh berkas yang sama", 2);

  if (hasil) {
    const v = await periksaTimeline(hasil.timeline, { dir: dirTimeline, ketat: true });
    if (!v.lolos) {
      console.error(`potong-senyap: timeline hasil gagal validasi (--ketat); tidak ada berkas ditulis`);
      for (const g of v.galat.slice(0, 20)) console.error(`  galat [${g.kode}] ${g.lok === "" ? "(akar)" : g.lok}: ${g.pesan}`);
      process.exit(2);
    }
  }

  try {
    tulisAtomik(jalurRencana, rencanaKeJson(rencana));
    if (hasil) tulisAtomik(jalurOut, `${JSON.stringify(hasil.timeline, null, 2)}\n`);
  } catch (e) {
    gagal(`gagal menulis: ${e.message}`, 1);
  }
  console.log(`potong-senyap: ${rencana.dibuang.length} potongan, ${rencana.durasiSebelum} -> ${rencana.durasiSesudah} frame @ ${rencana.fps} fps -> ${o.rencana}`);
  if (hasil) {
    console.log(`potong-senyap: butir "${o.butir}" dipecah menjadi ${hasil.pecahan.length} (${hasil.pecahan.join(", ")}); timeline divalidasi --ketat -> ${o.out}`);
    for (const c of hasil.catatan) console.log(`  catatan: ${c}`);
  }
}

if (import.meta.main) await utama();
