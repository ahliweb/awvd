#!/usr/bin/env bun
/**
 * potong-kata.mjs — rencana potong per kata (pengisi ucapan dan kata pilihan) dari stempel kata
 * `kata.json`, opsional digabung dengan potongan senyap dari `potong-senyap`, dan penerapannya ke
 * satu butir klip video di timeline.json setelah rencana ditinjau manusia.
 *
 * Rencana berformat sama dengan rencana-potong.json milik potong-senyap (frame bilangan bulat,
 * `dipertahankan`, `dibuang`), ditambah `alasan` dan kata terkait per rentang buang dan blok
 * `tinjauan` berstatus `belum-ditinjau`. Penerapan memakai `terapkanKeTimeline` milik potong-senyap
 * (satu jalur penerapan untuk keduanya), hanya dari rencana berstatus `ditinjau`, divalidasi
 * `periksaTimeline` ketat SEBELUM ditulis, dan sumber tidak pernah ditimpa. Seluruh aritmetika
 * memakai bilangan bulat; tanpa jaringan, tanpa whisper. Rincian: docs/potong-kata.md.
 * Karya asli repo ini.
 *
 *   bun scripts/potong-kata.mjs <kata.json> [--adegan ID | --offset-frame N] [--buang 12-15,40]
 *       [--tanpa-pengisi] [--pengisi F] [--pengisi-tambah F] [--bantalan-ms 80]
 *       [--analisis analisis-audio.json [--potong-min-ms 500] [--sisa-ms 120] [--maks-potong-ms 5000]]
 *       [--timeline timeline.json --butir ID] [--rencana rencana-potong.json]
 *       [--izinkan-estimasi] [--daftar]
 *   bun scripts/potong-kata.mjs --terapkan rencana-potong.json --timeline timeline.json --butir ID --out timeline-baru.json
 *
 * Kode keluar: 0 berhasil, 2 argumen, masukan, penerapan, atau validasi hasil ditolak, 1 galat tulis.
 */
import { parseArgs } from "node:util";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normalKata } from "./narasi-asr.mjs";
import {
  GalatPotong, PARAMETER_POTONG, jalurNyata, jendelaButir, periksaAnalisis, periksaButirDapatDipotong,
  rencanaKeJson, rencanaPotong, terapkanKeTimeline, tulisAtomik,
} from "./potong-senyap.mjs";
import { BATAS_BERKAS_BYTE, periksaTimeline } from "./timeline.mjs";

export { GalatPotong, rencanaKeJson };
export const VERSI_RENCANA_KATA = 1;
export const JENIS_RENCANA = "potong-kata";

/** Parameter bawaan (keputusan desain KP-137); diekspor agar uji dan dokumen merujuk angka yang sama. */
export const PARAMETER_KATA = Object.freeze({
  bantalanMs: 80, // jarak aman antara sambungan dan kata yang dipertahankan di tiap sisi
  bantalanMaksMs: 5000,
  batasBerkasByte: 50_000_000,
  batasKata: 500_000,
});
const P = PARAMETER_KATA;

export const TINJAUAN_KATA = "rencana dari stempel kata, wajib ditinjau manusia sebelum diterapkan";
export const BLOK_TINJAUAN = Object.freeze({ status: "belum-ditinjau", pesan: TINJAUAN_KATA });
const ALASAN_SAH = new Set(["pengisi", "pilihan", "senyap", "manual"]);

const adaObjek = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const bulat = (x) => Number.isSafeInteger(x);
const ms = (frame, fps) => Math.round((frame * 1000) / fps);
const kunciUrut = (a) => [...a].sort((x, y) => x - y);

// ------------------------------------------------------------ daftar pengisi

const berkasPengisi = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data", "pengisi-kata.json");

/** Menormalkan dan memeriksa daftar kata (larik string); mengembalikan Set kata ternormalisasi. */
function himpunanKata(larik, asal) {
  if (!Array.isArray(larik)) throw new GalatPotong(`${asal}: daftar kata harus larik string`);
  if (larik.length > 10_000) throw new GalatPotong(`${asal}: terlalu banyak kata (maksimum 10000)`);
  const s = new Set();
  for (const [i, k] of larik.entries()) {
    if (typeof k !== "string") throw new GalatPotong(`${asal}[${i}] harus string`);
    const n = normalKata(k);
    if (!n) throw new GalatPotong(`${asal}[${i}] ${JSON.stringify(k)} kosong setelah normalisasi`);
    s.add(n);
  }
  return s;
}

/** Daftar pengisi bawaan (data/pengisi-kata.json, semua bahasa digabung). */
export function pengisiBawaan() {
  const d = JSON.parse(readFileSync(berkasPengisi, "utf8"));
  return himpunanKata(Object.values(d.kata).flat(), "data/pengisi-kata.json");
}

/** Daftar dari berkas pengguna: larik string atau `{ "kata": [...] }`. */
export function pengisiDariBerkas(jalur) {
  let d;
  try { d = JSON.parse(readFileSync(jalur, "utf8")); } catch (e) { throw new GalatPotong(`${jalur} bukan JSON valid: ${e.message}`); }
  return himpunanKata(adaObjek(d) ? d.kata : d, jalur);
}

// ------------------------------------------------------------ masukan kata.json

/** Memeriksa bentuk kata.json yang dipakai (fail-closed); mengembalikan masukan. */
export function periksaKata(d) {
  if (!adaObjek(d)) throw new GalatPotong("kata.json harus objek JSON");
  if (d.versi !== 1) throw new GalatPotong(`versi kata.json ${JSON.stringify(d.versi)} tidak dikenal (hanya 1)`);
  if (!(bulat(d.fps) && d.fps >= 1 && d.fps <= 240)) throw new GalatPotong(`fps kata.json harus bilangan bulat 1..240: ${d.fps}`);
  if (!(bulat(d.durasiFrame) && d.durasiFrame >= 1)) throw new GalatPotong("durasiFrame kata.json harus bilangan bulat >= 1");
  if (!(Array.isArray(d.adegan) && d.adegan.length >= 1)) throw new GalatPotong("kata.json tidak memuat larik adegan");
  const idAdegan = new Set();
  d.adegan.forEach((a, i) => {
    if (!(adaObjek(a) && typeof a.id === "string" && bulat(a.mulaiFrame) && a.mulaiFrame >= 0 && bulat(a.durasiFrame) && a.durasiFrame >= 1)) {
      throw new GalatPotong(`adegan[${i}] harus {id, mulaiFrame >= 0, durasiFrame >= 1} bilangan bulat`);
    }
    if (idAdegan.has(a.id)) throw new GalatPotong(`id adegan ganda: ${a.id}`);
    idAdegan.add(a.id);
  });
  if (!Array.isArray(d.kata)) throw new GalatPotong("kata.json tidak memuat larik kata");
  if (d.kata.length > P.batasKata) throw new GalatPotong(`terlalu banyak kata (maksimum ${P.batasKata})`);
  let batas = 0;
  d.kata.forEach((k, i) => {
    if (!(adaObjek(k) && typeof k.teks === "string" && bulat(k.mulaiFrame) && bulat(k.akhirFrame))) throw new GalatPotong(`kata[${i}] harus punya teks, mulaiFrame, dan akhirFrame (bilangan bulat)`);
    if (!(k.mulaiFrame >= batas && k.akhirFrame > k.mulaiFrame)) throw new GalatPotong(`kata[${i}] [${k.mulaiFrame}, ${k.akhirFrame}) tidak berurutan, tumpang tindih, atau kosong`);
    if (typeof k.adegan !== "string" || !idAdegan.has(k.adegan)) throw new GalatPotong(`kata[${i}] merujuk adegan tak dikenal: ${JSON.stringify(k.adegan)}`);
    batas = k.akhirFrame;
  });
  return d;
}

/**
 * Menentukan basis frame: frame 0 rencana = awal audio yang dianalisis. Tanpa flag, hanya kata.json
 * satu adegan yang berawal di frame 0 yang diterima; selain itu basis wajib disebut eksplisit.
 * @returns {{ adegan: string|null, offsetFrame: number, total: number, kata: {i:number, teks:string, awal:number, akhir:number}[] }}
 */
export function tentukanBasis(d, { adegan = null, offsetFrame } = {}) {
  if (adegan !== null && offsetFrame !== undefined) throw new GalatPotong("--adegan dan --offset-frame tidak boleh bersamaan");
  let off, total, dipakai;
  if (adegan !== null) {
    const a = d.adegan.find((x) => x.id === adegan);
    if (!a) throw new GalatPotong(`adegan "${adegan}" tidak ada di kata.json (ada: ${d.adegan.map((x) => x.id).join(", ")})`);
    off = a.mulaiFrame; total = a.durasiFrame;
    dipakai = d.kata.map((k, i) => ({ k, i })).filter((x) => x.k.adegan === adegan);
  } else if (offsetFrame !== undefined) {
    if (!(bulat(offsetFrame) && offsetFrame >= 0 && offsetFrame < d.durasiFrame)) throw new GalatPotong(`--offset-frame harus bilangan bulat 0..${d.durasiFrame - 1}: ${offsetFrame}`);
    off = offsetFrame; total = d.durasiFrame - offsetFrame;
    dipakai = d.kata.map((k, i) => ({ k, i }));
  } else {
    if (!(d.adegan.length === 1 && d.adegan[0].mulaiFrame === 0)) {
      throw new GalatPotong(`kata.json memuat ${d.adegan.length} adegan${d.adegan.length === 1 ? ` yang berawal di frame ${d.adegan[0].mulaiFrame}` : ""}; basis frame ambigu. Pilih --adegan ID (frame 0 = awal adegan itu) atau --offset-frame N (frame 0 = frame N kata.json; --offset-frame 0 bila audionya campuran seluruh komposisi)`);
    }
    off = 0; total = d.adegan[0].durasiFrame;
    dipakai = d.kata.map((k, i) => ({ k, i }));
  }
  const kata = dipakai.map(({ k, i }) => {
    const awal = k.mulaiFrame - off, akhir = k.akhirFrame - off;
    if (awal < 0) throw new GalatPotong(`kata[${i}] ${JSON.stringify(k.teks)} mulai di frame ${k.mulaiFrame}, sebelum basis (${off})`);
    if (akhir > total) throw new GalatPotong(`kata[${i}] ${JSON.stringify(k.teks)} berakhir di frame ${akhir} (relatif basis), melewati panjang audio ${total}`);
    return { i, teks: k.teks, awal, akhir };
  });
  return { adegan, offsetFrame: off, total, kata };
}

/** `--buang 12-15,40` -> himpunan indeks kata[] (0-based, indeks kata.json asli). */
export function parseBuang(teks) {
  const s = new Set();
  for (const bagian of String(teks).split(",")) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(bagian.trim());
    if (!m) throw new GalatPotong(`--buang tidak sah pada ${JSON.stringify(bagian)}; bentuknya 12-15,40 (indeks 0-based)`);
    const a = Number(m[1]), b = m[2] === undefined ? a : Number(m[2]);
    if (b < a) throw new GalatPotong(`--buang rentang terbalik: ${bagian}`);
    if (b - a > P.batasKata) throw new GalatPotong(`--buang rentang terlalu lebar: ${bagian}`);
    for (let x = a; x <= b; x++) s.add(x);
  }
  return s;
}

// ------------------------------------------------------------ rencana (murni)

/** ms -> frame bilangan bulat, dibulatkan ke terdekat (setengah naik). */
export function bantalanFrame(fps, bantalanMs) {
  if (!(bulat(bantalanMs) && bantalanMs >= 0 && bantalanMs <= P.bantalanMaksMs)) throw new GalatPotong(`bantalan harus bilangan bulat ms 0..${P.bantalanMaksMs}: ${bantalanMs}`);
  return Math.floor((bantalanMs * fps + 500) / 1000);
}

/** Mengurangkan rentang kata dipertahankan dari satu interval; mengembalikan potongan yang tersisa. */
function kurangiKata(awal, akhir, dipertahankan) {
  const hasil = [];
  let kursor = awal;
  for (const k of dipertahankan) {
    if (k.akhir <= kursor) continue;
    if (k.awal >= akhir) break;
    if (k.awal > kursor) hasil.push({ awal: kursor, akhir: k.awal });
    kursor = Math.max(kursor, k.akhir);
  }
  if (kursor < akhir) hasil.push({ awal: kursor, akhir });
  return hasil;
}

/**
 * Rencana potong dari stempel kata (dan opsional senyap).
 * Aturan: kata dibuang bila ada di `buang` (alasan `pilihan`) atau, bila `pengisi` diberikan,
 * kata ternormalisasinya ada di himpunan itu (alasan `pengisi`). Kata terbuang yang berurutan
 * (tanpa kata dipertahankan di antaranya) membentuk satu rentang `[awal kata pertama, akhir kata
 * terakhir)`. Rentang dirapatkan ke dalam supaya tersisa paling sedikit `bantalanFrame` dari
 * stempel kata dipertahankan terdekat di tiap sisi; rentang yang tidak muat dilewati dengan
 * peringatan. Potongan senyap (`rencanaPotong` milik potong-senyap) ditambahkan, dikurangi frame
 * kata yang dipertahankan, lalu semua rentang yang bersentuhan atau tumpang tindih digabung.
 * @param {object} kataJson kata.json yang sah
 * @param {object} [opsi]
 * @param {string|null} [opsi.adegan] basis: awal adegan ini
 * @param {number} [opsi.offsetFrame] basis: frame kata.json ini
 * @param {Set<number>} [opsi.buang] indeks kata[] pilihan
 * @param {Set<string>|null} [opsi.pengisi] himpunan pengisi ternormalisasi (null = tanpa pengisi)
 * @param {number} [opsi.bantalanMs]
 * @param {object|null} [opsi.analisis] analisis-audio.json untuk potongan senyap
 * @param {object} [opsi.paramSenyap] potongMinMs, sisaMs, maksPotongMs
 * @param {{awal:number, akhir:number}} [opsi.rentang] jendela frame (setengah terbuka)
 * @param {boolean} [opsi.izinkanEstimasi]
 */
export function rencanaDariKata(kataJson, opsi = {}) {
  periksaKata(kataJson);
  const { buang = new Set(), pengisi = null, bantalanMs = P.bantalanMs, analisis = null, paramSenyap = {}, izinkanEstimasi = false } = opsi;
  const fps = kataJson.fps;
  const peringatan = [];

  const sumber = kataJson.sumber ?? null;
  if (sumber === "estimasi") {
    if (!izinkanEstimasi) throw new GalatPotong(`kata.json bersumber "estimasi": stempel kata hanya perkiraan (galat sekitar 78 sampai 110 ms pada TTS bersih, belum diukur pada suara manusia) dan tidak cocok untuk memotong audio. Beri stempel nyata (bun run narasi transkripsi, atau --selaras whisper), atau tambah --izinkan-estimasi bila Anda paham risikonya`);
    peringatan.push("sumber stempel kata \"estimasi\" (diizinkan eksplisit): batas potongan hanya perkiraan dan dapat memotong kata yang dipertahankan; tinjau setiap rentang");
  } else if (sumber !== "whisper") {
    peringatan.push(`sumber stempel kata ${JSON.stringify(sumber)} bukan "whisper": mutu stempel untuk memotong belum diukur; tinjau setiap rentang${sumber === "campuran" ? " (sebagian segmen mungkin berstempel estimasi)" : ""}`);
  }

  const basis = tentukanBasis(kataJson, { adegan: opsi.adegan ?? null, offsetFrame: opsi.offsetFrame });
  if (analisis) {
    periksaAnalisis(analisis);
    if (analisis.fps !== fps) throw new GalatPotong(`fps analisis (${analisis.fps}) berbeda dari fps kata.json (${fps}); analisis ulang dengan --fps ${fps}`);
  }
  const total = analisis ? analisis.jumlahFrame : basis.total;
  const terakhir = basis.kata.at(-1);
  if (terakhir && terakhir.akhir > total) throw new GalatPotong(`kata[${terakhir.i}] berakhir di frame ${terakhir.akhir}, melewati panjang audio analisis (${total} frame); basis atau audio tidak cocok`);
  const r0 = opsi.rentang?.awal ?? 0;
  const r1 = opsi.rentang?.akhir ?? total;
  if (!(bulat(r0) && bulat(r1) && r0 >= 0 && r1 > r0)) throw new GalatPotong(`rentang tidak sah: [${r0}, ${r1})`);
  if (r0 >= total) throw new GalatPotong(`rentang mulai di frame ${r0}, di luar audio (${total} frame)`);

  const adaDi = new Set(basis.kata.map((k) => k.i));
  for (const i of buang) {
    if (!(i < kataJson.kata.length)) throw new GalatPotong(`--buang menunjuk kata[${i}], padahal kata.json hanya punya ${kataJson.kata.length} kata`);
    if (!adaDi.has(i)) throw new GalatPotong(`--buang menunjuk kata[${i}] yang berada di luar basis yang dipilih (adegan atau offset)`);
  }
  const bantal = bantalanFrame(fps, bantalanMs);

  // alasan per kata: pilihan eksplisit mengalahkan pengisi
  const alasanKata = new Map();
  for (const k of basis.kata) {
    if (buang.has(k.i)) alasanKata.set(k.i, "pilihan");
    else if (pengisi && pengisi.has(normalKata(k.teks))) alasanKata.set(k.i, "pengisi");
  }
  const dipertahankanKata = basis.kata.filter((k) => !alasanKata.has(k.i));

  // rentang dari kata: jalankan berurutan, kelompokkan kata terbuang yang berurutan
  const calon = [];
  const urut = basis.kata;
  for (let a = 0; a < urut.length;) {
    if (!alasanKata.has(urut[a].i)) { a++; continue; }
    let b = a;
    while (b + 1 < urut.length && alasanKata.has(urut[b + 1].i)) b++;
    const run = urut.slice(a, b + 1);
    const sebelum = urut[a - 1], sesudah = urut[b + 1];
    const awal = sebelum ? Math.max(run[0].awal, sebelum.akhir + bantal) : run[0].awal;
    const akhir = sesudah ? Math.min(run.at(-1).akhir, sesudah.awal - bantal) : run.at(-1).akhir;
    if (akhir > awal) {
      calon.push({ awal, akhir, alasan: new Set(run.map((k) => alasanKata.get(k.i))), kata: new Map(run.map((k) => [k.i, k.teks])) });
    } else {
      peringatan.push(`kata ${run.map((k) => `[${k.i}] ${JSON.stringify(k.teks)}`).join(", ")} tidak dibuang: setelah bantalan ${bantalanMs} ms (${bantal} frame) dari kata yang dipertahankan, tidak ada rentang tersisa`);
    }
    a = b + 1;
  }

  // senyap: dari rencanaPotong, dikurangi frame kata yang dipertahankan
  let parameterSenyap = null;
  if (analisis) {
    const rs = rencanaPotong(analisis, paramSenyap, { awal: r0, akhir: r1 });
    parameterSenyap = rs.parameter;
    let terpangkas = 0;
    for (const s of rs.dibuang) {
      const bagian = kurangiKata(s.awal, s.akhir, dipertahankanKata);
      if (bagian.length !== 1 || bagian[0].awal !== s.awal || bagian[0].akhir !== s.akhir) terpangkas++;
      for (const x of bagian) calon.push({ awal: x.awal, akhir: x.akhir, alasan: new Set(["senyap"]), kata: new Map() });
    }
    if (terpangkas) peringatan.push(`${terpangkas} potongan senyap beririsan dengan stempel kata yang dipertahankan dan dipangkas; stempel kata dan analisis level tidak sepakat, tinjau area itu`);
  }

  // jepit ke rentang, gabungkan yang bersentuhan atau tumpang tindih
  const jepit = calon
    .map((c) => ({ ...c, awal: Math.max(c.awal, r0), akhir: Math.min(c.akhir, r1) }))
    .filter((c) => c.akhir > c.awal)
    .sort((x, y) => x.awal - y.awal || x.akhir - y.akhir);
  const dibuang = [];
  let cur = null;
  for (const c of jepit) {
    if (cur && c.awal <= cur.akhir) {
      cur.akhir = Math.max(cur.akhir, c.akhir);
      for (const a of c.alasan) cur.alasan.add(a);
      for (const [i, t] of c.kata) cur.kata.set(i, t);
    } else {
      if (cur) dibuang.push(cur);
      cur = { awal: c.awal, akhir: c.akhir, alasan: new Set(c.alasan), kata: new Map(c.kata) };
    }
  }
  if (cur) dibuang.push(cur);
  const dibuangOut = dibuang.map((d) => ({
    awal: d.awal, akhir: d.akhir, durasi: d.akhir - d.awal,
    alasan: [...d.alasan].sort(),
    kata: kunciUrut(d.kata.keys()).map((i) => ({ indeks: i, teks: d.kata.get(i) })),
  }));

  const dipertahankan = [];
  let kursor = r0, keluar = 0;
  for (const d of [...dibuangOut, { awal: r1, akhir: r1 }]) {
    if (d.awal > kursor) {
      dipertahankan.push({ awal: kursor, akhir: d.awal, awalKeluar: keluar });
      keluar += d.awal - kursor;
    }
    kursor = d.akhir;
  }
  const durasiSebelum = r1 - r0;
  const hitung = (a) => dibuangOut.filter((d) => d.alasan.includes(a)).length;
  return {
    versi: VERSI_RENCANA_KATA,
    jenis: JENIS_RENCANA,
    sumberKata: sumber,
    tinjauan: { ...BLOK_TINJAUAN },
    fps,
    jumlahFrame: total,
    basis: { adegan: basis.adegan, offsetFrame: basis.offsetFrame },
    parameter: { bantalanMs, bantalanFrame: bantal, pengisi: pengisi ? pengisi.size : 0, senyap: parameterSenyap },
    rentang: { awal: r0, akhir: r1 },
    dipertahankan,
    dibuang: dibuangOut,
    durasiSebelum,
    durasiSesudah: keluar,
    durasiSebelumMs: ms(durasiSebelum, fps),
    durasiSesudahMs: ms(keluar, fps),
    ringkasan: {
      kataDibuang: new Set(dibuangOut.flatMap((d) => d.kata.map((k) => k.indeks))).size,
      rentangPengisi: hitung("pengisi"),
      rentangPilihan: hitung("pilihan"),
      rentangSenyap: hitung("senyap"),
    },
    peringatan,
  };
}

// ------------------------------------------------------------ pemeriksaan rencana yang sudah ditulis

/**
 * Memeriksa rencana yang dibaca dari berkas (fail-closed): bentuk, konsistensi aritmetika (rentang
 * dipertahankan dan dibuang menutup `rentang` persis tanpa celah atau tumpang tindih), dan alasan.
 * Dipakai sebelum penerapan karena manusia boleh menyunting berkas saat meninjau.
 */
export function periksaRencanaKata(r) {
  if (!adaObjek(r)) throw new GalatPotong("rencana harus objek JSON");
  if (r.versi !== VERSI_RENCANA_KATA || r.jenis !== JENIS_RENCANA) throw new GalatPotong(`bukan rencana potong-kata versi ${VERSI_RENCANA_KATA} (jenis ${JSON.stringify(r.jenis)}, versi ${JSON.stringify(r.versi)}); rencana potong-senyap diterapkan dengan potong-senyap`);
  if (!(bulat(r.fps) && r.fps >= 1)) throw new GalatPotong("fps rencana harus bilangan bulat >= 1");
  if (!(adaObjek(r.rentang) && bulat(r.rentang.awal) && bulat(r.rentang.akhir) && r.rentang.awal >= 0 && r.rentang.akhir > r.rentang.awal)) throw new GalatPotong("rentang rencana tidak sah");
  if (!(Array.isArray(r.dipertahankan) && Array.isArray(r.dibuang))) throw new GalatPotong("rencana harus memuat larik dipertahankan dan dibuang");
  const bagian = [];
  r.dibuang.forEach((d, i) => {
    if (!(adaObjek(d) && bulat(d.awal) && bulat(d.akhir) && d.akhir > d.awal && d.durasi === d.akhir - d.awal)) throw new GalatPotong(`dibuang[${i}] harus {awal, akhir, durasi = akhir - awal} bilangan bulat`);
    if (!(Array.isArray(d.alasan) && d.alasan.length >= 1 && d.alasan.every((a) => ALASAN_SAH.has(a)))) throw new GalatPotong(`dibuang[${i}].alasan harus larik tak kosong dari ${[...ALASAN_SAH].join(", ")}`);
    bagian.push({ awal: d.awal, akhir: d.akhir, jenis: "dibuang" });
  });
  r.dipertahankan.forEach((k, i) => {
    if (!(adaObjek(k) && bulat(k.awal) && bulat(k.akhir) && k.akhir > k.awal && bulat(k.awalKeluar))) throw new GalatPotong(`dipertahankan[${i}] harus {awal, akhir, awalKeluar} bilangan bulat dengan akhir > awal`);
    bagian.push({ awal: k.awal, akhir: k.akhir, jenis: "dipertahankan", k });
  });
  bagian.sort((a, b) => a.awal - b.awal);
  let kursor = r.rentang.awal, keluar = 0, sebelumnya = null;
  for (const b of bagian) {
    if (b.awal !== kursor) throw new GalatPotong(`rencana tidak menutup rentang: celah atau tumpang tindih di frame ${kursor} (bagian mulai di ${b.awal})`);
    if (b.jenis === "dibuang" && sebelumnya === "dibuang") throw new GalatPotong(`dua rentang dibuang bersentuhan di frame ${b.awal}; gabungkan menjadi satu`);
    if (b.jenis === "dipertahankan") {
      if (b.k.awalKeluar !== keluar) throw new GalatPotong(`dipertahankan [${b.awal}, ${b.akhir}) awalKeluar ${b.k.awalKeluar}, harapan ${keluar}`);
      keluar += b.akhir - b.awal;
    }
    kursor = b.akhir;
    sebelumnya = b.jenis;
  }
  if (kursor !== r.rentang.akhir) throw new GalatPotong(`rencana berakhir di frame ${kursor}, rentang berakhir di ${r.rentang.akhir}`);
  if (r.durasiSebelum !== r.rentang.akhir - r.rentang.awal) throw new GalatPotong("durasiSebelum tidak sama dengan panjang rentang");
  if (r.durasiSesudah !== keluar) throw new GalatPotong(`durasiSesudah ${r.durasiSesudah} tidak sama dengan jumlah dipertahankan ${keluar}`);
  return r;
}

/** Penerapan hanya dari rencana yang sudah ditinjau manusia (`tinjauan.status` = "ditinjau"). */
export function periksaTinjauan(r) {
  const s = r?.tinjauan?.status;
  if (s !== "ditinjau") {
    throw new GalatPotong(`rencana belum ditinjau (tinjauan.status = ${JSON.stringify(s ?? null)}): periksa setiap rentang dibuang terhadap audio, lalu ubah tinjauan.status di berkas rencana menjadi "ditinjau"`);
  }
  return r;
}

/** Menerapkan rencana yang sudah ditinjau ke satu butir (memakai terapkanKeTimeline milik potong-senyap). */
export function terapkanRencanaKata(t, id, rencana) {
  periksaRencanaKata(rencana);
  periksaTinjauan(rencana);
  return terapkanKeTimeline(t, id, rencana);
}

// ------------------------------------------------------------ CLI
function gagal(pesan, kode = 1) {
  console.error(`potong-kata: ${pesan}`);
  process.exit(kode);
}

const PETUNJUK = `Pemakaian:
  Membuat rencana (tidak mengubah timeline):
    bun scripts/potong-kata.mjs <kata.json> [--adegan ID | --offset-frame N] [--buang 12-15,40]
        [--tanpa-pengisi] [--pengisi F] [--pengisi-tambah F] [--bantalan-ms ${P.bantalanMs}]
        [--analisis analisis-audio.json [--potong-min-ms ${PARAMETER_POTONG.potongMinMs}] [--sisa-ms ${PARAMETER_POTONG.sisaMs}] [--maks-potong-ms ${PARAMETER_POTONG.maksPotongMs}]]
        [--timeline timeline.json --butir ID] [--rencana rencana-potong.json] [--izinkan-estimasi]
    bun scripts/potong-kata.mjs <kata.json> --daftar           # cetak indeks, frame, dan teks kata
  Menerapkan rencana yang SUDAH DITINJAU ke satu butir klip video:
    bun scripts/potong-kata.mjs --terapkan rencana-potong.json --timeline timeline.json --butir ID --out timeline-baru.json
Membuat rencana potong deterministik (frame bilangan bulat) dari stempel kata: kata pengisi
(daftar bawaan data/pengisi-kata.json) dan kata pilihan (--buang, indeks kata[] 0-based), opsional
digabung dengan potongan senyap. Rencana berstatus tinjauan "belum-ditinjau"; penerapan hanya
dari rencana yang statusnya diubah manusia menjadi "ditinjau".
--adegan ID        frame 0 = awal adegan itu (hanya kata adegan itu); untuk audio satu adegan
--offset-frame N   frame 0 = frame N di kata.json (0 = audio campuran seluruh komposisi)
                   (wajib salah satu bila kata.json bukan satu adegan yang berawal di frame 0)
--buang SPEC       kata pilihan: indeks atau rentang indeks kata[] (mis. 12-15,40)
--tanpa-pengisi    jangan buang pengisi otomatis (hanya --buang)
--pengisi F        ganti daftar pengisi dengan berkas JSON (larik string atau {"kata": [...]})
--pengisi-tambah F tambahkan ke daftar pengisi
--bantalan-ms M    jarak aman sambungan ke kata yang dipertahankan, tiap sisi (bawaan ${P.bantalanMs})
--analisis F       gabungkan potongan senyap dari analisis-audio.json (parameter sama dengan potong-senyap)
--timeline F --butir ID   (membuat rencana) pakai jendela baca butir sebagai rentang
--rencana F        berkas rencana (bawaan rencana-potong.json)
--izinkan-estimasi terima kata.json bersumber estimasi (bawaan ditolak)
--terapkan F       rencana yang sudah ditinjau; butuh --timeline, --butir, dan --out
--out F            timeline hasil; harus di folder yang sama dengan sumber
Kode keluar: 0 berhasil; 2 argumen, masukan, penerapan, atau validasi hasil ditolak; 1 galat tulis.`;

function bacaJsonBerkas(jalur, nama, batas) {
  const b = resolve(jalur);
  if (!existsSync(b) || !statSync(b).isFile()) throw new GalatPotong(`${nama} tidak ditemukan: ${jalur}`);
  if (statSync(b).size > batas) throw new GalatPotong(`${nama} melebihi batas ${batas / 1e6} MB`);
  try { return JSON.parse(readFileSync(b, "utf8")); } catch (e) { throw new GalatPotong(`${nama} bukan JSON valid: ${e.message}`); }
}

function bacaTimeline(jalur) {
  const t = bacaJsonBerkas(jalur, "timeline", BATAS_BERKAS_BYTE);
  if (!(adaObjek(t) && adaObjek(t.proyek) && Array.isArray(t.track) && t.track.every((x) => adaObjek(x) && Array.isArray(x.butir)))) throw new GalatPotong(`${jalur} bukan timeline skema 1`);
  return t;
}

async function utama() {
  let parsed;
  try {
    parsed = parseArgs({
      args: process.argv.slice(2),
      allowPositionals: true,
      allowNegative: false,
      options: {
        adegan: { type: "string" },
        "offset-frame": { type: "string" },
        buang: { type: "string" },
        "tanpa-pengisi": { type: "boolean", default: false },
        pengisi: { type: "string" },
        "pengisi-tambah": { type: "string" },
        "bantalan-ms": { type: "string", default: String(P.bantalanMs) },
        analisis: { type: "string" },
        "potong-min-ms": { type: "string", default: String(PARAMETER_POTONG.potongMinMs) },
        "sisa-ms": { type: "string", default: String(PARAMETER_POTONG.sisaMs) },
        "maks-potong-ms": { type: "string", default: String(PARAMETER_POTONG.maksPotongMs) },
        timeline: { type: "string" },
        butir: { type: "string" },
        out: { type: "string" },
        rencana: { type: "string", default: "rencana-potong.json" },
        terapkan: { type: "string" },
        "izinkan-estimasi": { type: "boolean", default: false },
        daftar: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (e) {
    gagal(`${e.message}\n${PETUNJUK}`, 2);
  }
  const { values: o, positionals } = parsed;
  if (o.help) { console.log(PETUNJUK); return; }
  const bil = (s, nama) => { if (!/^\d+$/.test(s)) gagal(`${nama} harus bilangan bulat tak negatif: ${s}`, 2); return Number(s); };

  try {
    if (o.terapkan !== undefined) return await mulaiTerapkan(o, positionals);
    return await mulaiRencana(o, positionals, bil);
  } catch (e) {
    if (e instanceof GalatPotong) gagal(e.message, 2);
    throw e;
  }
}

async function mulaiTerapkan(o, positionals) {
  if (positionals.length) gagal(`--terapkan tidak menerima masukan posisional (rencana diberikan lewat --terapkan)\n${PETUNJUK}`, 2);
  if (!(o.timeline && o.butir && o.out)) gagal("--terapkan membutuhkan --timeline, --butir, dan --out", 2);
  for (const f of ["adegan", "offset-frame", "buang", "pengisi", "pengisi-tambah", "analisis", "daftar", "tanpa-pengisi", "izinkan-estimasi"]) {
    if (o[f] !== undefined && o[f] !== false) gagal(`--${f} hanya bermakna saat membuat rencana, bukan bersama --terapkan`, 2);
  }
  const rencana = bacaJsonBerkas(o.terapkan, "rencana", 50_000_000);
  periksaRencanaKata(rencana);
  periksaTinjauan(rencana);
  const t = bacaTimeline(o.timeline);
  const jalurTimeline = jalurNyata(o.timeline);
  const jalurRencana = jalurNyata(o.terapkan);
  const jalurOut = jalurNyata(o.out);
  if (dirname(jalurOut) !== dirname(jalurTimeline)) gagal("--out harus berada di folder yang sama dengan timeline sumber (jalur manifes relatif terhadap folder itu)", 2);
  if (jalurOut === jalurTimeline) gagal(`--out menunjuk ke timeline sumber (${jalurOut}); sumber tidak boleh ditimpa`, 2);
  if (jalurOut === jalurRencana) gagal(`--out menunjuk ke rencana (${jalurOut}); sumber tidak boleh ditimpa`, 2);
  const hasil = terapkanKeTimeline(t, o.butir, rencana);
  const v = await periksaTimeline(hasil.timeline, { dir: dirname(jalurTimeline), ketat: true });
  if (!v.lolos) {
    console.error("potong-kata: timeline hasil gagal validasi (--ketat); tidak ada berkas ditulis");
    for (const g of v.galat.slice(0, 20)) console.error(`  galat [${g.kode}] ${g.lok === "" ? "(akar)" : g.lok}: ${g.pesan}`);
    process.exit(2);
  }
  try { tulisAtomik(jalurOut, `${JSON.stringify(hasil.timeline, null, 2)}\n`); } catch (e) { gagal(`gagal menulis: ${e.message}`, 1); }
  console.log(`potong-kata: butir "${o.butir}" dipecah menjadi ${hasil.pecahan.length} (${hasil.pecahan.join(", ")}); ${rencana.durasiSebelum} -> ${rencana.durasiSesudah} frame; timeline divalidasi --ketat -> ${o.out}`);
  for (const c of hasil.catatan) console.log(`  catatan: ${c}`);
}

async function mulaiRencana(o, positionals, bil) {
  if (positionals.length !== 1) gagal(`harus ada tepat satu masukan (kata.json) atau --terapkan\n${PETUNJUK}`, 2);
  if (o.out) gagal("--out hanya untuk --terapkan; membuat rencana tidak menulis timeline", 2);
  if (o.butir && !o.timeline) gagal("--butir hanya bermakna bersama --timeline", 2);
  if (o.timeline && !o.butir) gagal("--timeline membutuhkan --butir (jendela baca butir menjadi rentang rencana)", 2);
  const kata = bacaJsonBerkas(positionals[0], "kata.json", P.batasBerkasByte);
  periksaKata(kata);

  if (o.daftar) {
    const tampil = (k, i) => `${String(i).padStart(5)}  ${String(k.mulaiFrame).padStart(7)}-${String(k.akhirFrame).padEnd(7)}  ${k.adegan}  ${k.teks}`;
    console.log("indeks    frame            adegan  teks");
    kata.kata.forEach((k, i) => console.log(tampil(k, i)));
    return;
  }

  let pengisi = null;
  if (!o["tanpa-pengisi"]) {
    pengisi = o.pengisi ? pengisiDariBerkas(o.pengisi) : pengisiBawaan();
    if (o["pengisi-tambah"]) for (const k of pengisiDariBerkas(o["pengisi-tambah"])) pengisi.add(k);
  } else if (o.pengisi || o["pengisi-tambah"]) gagal("--tanpa-pengisi tidak boleh bersama --pengisi atau --pengisi-tambah", 2);

  const analisis = o.analisis ? bacaJsonBerkas(o.analisis, "analisis", PARAMETER_POTONG.batasAnalisisByte) : null;
  if (!analisis && (o["potong-min-ms"] !== String(PARAMETER_POTONG.potongMinMs) || o["sisa-ms"] !== String(PARAMETER_POTONG.sisaMs) || o["maks-potong-ms"] !== String(PARAMETER_POTONG.maksPotongMs))) {
    gagal("--potong-min-ms, --sisa-ms, dan --maks-potong-ms hanya bermakna bersama --analisis", 2);
  }
  let t = null, rentang;
  if (o.timeline) {
    t = bacaTimeline(o.timeline);
    if (t.proyek.fps !== kata.fps) gagal(`fps kata.json (${kata.fps}) berbeda dari fps timeline (${t.proyek.fps})`, 2);
    rentang = jendelaButir(periksaButirDapatDipotong(t, o.butir).butir);
  }
  const rencana = rencanaDariKata(kata, {
    adegan: o.adegan ?? null,
    offsetFrame: o["offset-frame"] === undefined ? undefined : bil(o["offset-frame"], "--offset-frame"),
    buang: o.buang === undefined ? new Set() : parseBuang(o.buang),
    pengisi,
    bantalanMs: bil(o["bantalan-ms"], "--bantalan-ms"),
    analisis,
    paramSenyap: { potongMinMs: bil(o["potong-min-ms"], "--potong-min-ms"), sisaMs: bil(o["sisa-ms"], "--sisa-ms"), maksPotongMs: bil(o["maks-potong-ms"], "--maks-potong-ms") },
    rentang,
    izinkanEstimasi: o["izinkan-estimasi"],
  });

  const jalurRencana = jalurNyata(o.rencana);
  const terlindung = new Map([[jalurNyata(positionals[0]), "kata.json"]]);
  if (o.analisis) terlindung.set(jalurNyata(o.analisis), "analisis audio");
  if (o.timeline) terlindung.set(jalurNyata(o.timeline), "timeline sumber");
  if (terlindung.has(jalurRencana)) gagal(`--rencana menunjuk ke ${terlindung.get(jalurRencana)} (${jalurRencana}); sumber tidak boleh ditimpa`, 2);
  try { tulisAtomik(jalurRencana, rencanaKeJson(rencana)); } catch (e) { gagal(`gagal menulis: ${e.message}`, 1); }
  const r = rencana.ringkasan;
  console.log(`potong-kata: ${rencana.dibuang.length} potongan (pengisi ${r.rentangPengisi}, pilihan ${r.rentangPilihan}, senyap ${r.rentangSenyap}), ${rencana.durasiSebelum} -> ${rencana.durasiSesudah} frame @ ${rencana.fps} fps -> ${o.rencana}`);
  for (const p of rencana.peringatan) console.log(`  peringatan: ${p}`);
  console.log(`potong-kata: status tinjauan "belum-ditinjau". Periksa tiap rentang dibuang terhadap audio, ubah tinjauan.status menjadi "ditinjau", lalu terapkan dengan --terapkan ${o.rencana} --timeline F --butir ID --out F2`);
}

if (import.meta.main) await utama();
