/**
 * awvd / props-skema.js — skema props bertipe: validator murni (KP-124).
 *
 * Props komposisi (`--props`, `--props-file`) adalah JSON bebas; salah ketik kunci atau jenis
 * menghasilkan video yang salah tanpa pesan. Skema pendamping `props.skema.json` menyatakan kunci,
 * jenis, batas, dan nilai bawaan; `render.mjs` memvalidasinya SEBELUM Chromium diluncurkan
 * (fail-closed) dan menyuntikkan props yang sudah diberi nilai bawaan. Rincian: docs/props-skema.md.
 *
 * Modul ini hanya menghitung (tanpa berkas, jaringan, browser, Date.now, atau Math.random) dan
 * tidak mengubah masukannya. API:
 *   periksaSkema(skema)         -> { sah, galat[] }   skema itu sendiri (struktur, batas, bawaan)
 *   terapkanSkema(skema, props) -> { sah, tahap, galat[], props, diterapkan[] }
 *                                  `props` hasil = nilai bawaan diterapkan, urutan kunci mengikuti
 *                                  skema (lalu kunci tambahan bila `tambahan: true`); null bila tak sah.
 *   VERSI_SKEMA_PROPS, NAMA_BERKAS_SKEMA
 * Galat: { jalur, kode, pesan }; `jalur` memakai `a.b[2].c` ("" = akar). `tahap` = "skema" bila
 * skemanya sendiri tak sah, "props" bila props yang ditolak.
 *
 * Bentuk skema (skema 1):
 *   { "skema": 1, "properti": { kunci: entri, ... }, "tambahan": false }
 *   entri = { "jenis": ..., "label"?, "bawaan"?, "wajib"? , ...kunci jenis }
 *     teks    : min, maks (panjang dalam titik kode)
 *     angka   : min, maks, bulat
 *     boolean : -
 *     warna   : "#rgb" atau "#rrggbb"
 *     pilihan : nilai: ["a", "b", ...] (teks unik)
 *     daftar  : butir: entri, min, maks (jumlah butir)
 *     objek   : properti: { ... }, tambahan (bawaan false)
 * Kunci tanpa `bawaan` wajib ada kecuali `wajib: false` (lalu dihilangkan bila tak diberikan).
 * Kunci tak dikenal di skema maupun props ditolak (anti salah ketik); `null` bukan nilai sah.
 * Karya asli repo ini.
 */

export const VERSI_SKEMA_PROPS = 1;
export const NAMA_BERKAS_SKEMA = "props.skema.json";
/** Kedalaman bersarang maksimum skema (pelindung terhadap skema berlingkar yang dibuat lewat kode). */
export const KEDALAMAN_MAKS = 16;

const JENIS = ["teks", "angka", "boolean", "warna", "pilihan", "daftar", "objek"];
const KUNCI_UMUM = ["jenis", "label", "bawaan", "wajib"];
const KUNCI_JENIS = {
  teks: ["min", "maks"],
  angka: ["min", "maks", "bulat"],
  boolean: [],
  warna: [],
  pilihan: ["nilai"],
  daftar: ["butir", "min", "maks"],
  objek: ["properti", "tambahan"],
};
const POLA_WARNA = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const NAMA_BACA = { teks: "teks", angka: "angka", boolean: "boolean", warna: "warna", pilihan: "pilihan", daftar: "daftar", objek: "objek" };

const adalahObjek = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const punya = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const bilanganBulatTakNegatif = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0;
const panjangTeks = (s) => { let n = 0; for (const _ of s) n++; return n; };

function namaJenis(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "daftar";
  if (typeof v === "string") return "teks";
  if (typeof v === "number") return "angka";
  if (typeof v === "boolean") return "boolean";
  return typeof v === "object" ? "objek" : typeof v;
}
function cuplik(v) {
  let t;
  try { t = JSON.stringify(v); } catch { t = String(v); }
  if (t === undefined) t = String(v);
  return t.length > 40 ? `${t.slice(0, 37)}...` : t;
}
/** Jalur kunci: `a.b`; kunci yang bukan pengenal biasa ditulis `["kunci aneh"]`. */
function sambungKunci(jalur, kunci) {
  if (/^[A-Za-z_$][\w$-]*$/.test(kunci)) return jalur === "" ? kunci : `${jalur}.${kunci}`;
  return `${jalur}[${JSON.stringify(kunci)}]`;
}
const sambungIndeks = (jalur, i) => `${jalur}[${i}]`;
const tampilJalur = (jalur) => (jalur === "" ? "(akar)" : jalur);

function jarak(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** Kunci skema yang paling mirip (jarak sunting <= 2 dan lebih kecil dari panjang kunci), atau null. */
function terdekat(kunci, daftar) {
  let terbaik = null, d0 = Infinity;
  for (const k of daftar) {
    const d = jarak(kunci, k);
    if (d < d0) { d0 = d; terbaik = k; }
  }
  return terbaik !== null && d0 <= 2 && d0 < kunci.length ? terbaik : null;
}

function tulis(objek, kunci, nilai) {
  // defineProperty: kunci "__proto__" dari JSON menjadi properti biasa, bukan mengubah prototipe
  Object.defineProperty(objek, kunci, { value: nilai, enumerable: true, writable: true, configurable: true });
}

// ------------------------------------------------------------------ memeriksa skema
function periksaEntri(e, jalur, g, kedalaman, { butirDaftar = false } = {}) {
  const tambah = (kode, pesan) => g.push({ jalur, kode, pesan: `${tampilJalur(jalur)}: ${pesan}` });
  if (kedalaman > KEDALAMAN_MAKS) { tambah("skema", `skema terlalu dalam (maks ${KEDALAMAN_MAKS} tingkat)`); return; }
  if (!adalahObjek(e)) { tambah("skema", `entri skema harus objek, diterima ${namaJenis(e)}`); return; }
  if (typeof e.jenis !== "string" || !JENIS.includes(e.jenis)) {
    tambah("skema", `jenis ${cuplik(e.jenis)} tidak dikenal (pilih: ${JENIS.join(", ")})`);
    return;
  }
  const awal = g.length;
  const diizinkan = [...KUNCI_UMUM, ...KUNCI_JENIS[e.jenis]];
  for (const k of Object.keys(e)) {
    if (!diizinkan.includes(k)) {
      const saran = terdekat(k, diizinkan);
      tambah("skema", `kunci skema "${k}" tidak dikenal untuk jenis ${e.jenis}${saran ? ` (maksudnya "${saran}"?)` : ""}`);
    }
  }
  if (e.label !== undefined && (typeof e.label !== "string" || e.label === "")) tambah("skema", "label harus teks tidak kosong");
  if (e.wajib !== undefined && typeof e.wajib !== "boolean") tambah("skema", "wajib harus boolean");
  if (butirDaftar && (punya(e, "bawaan") || e.wajib !== undefined)) tambah("skema", "bawaan dan wajib tidak berlaku pada butir daftar");
  if (punya(e, "bawaan") && e.wajib === true) tambah("skema", "wajib: true bertentangan dengan bawaan (kunci ber-bawaan selalu opsional)");

  const batas = (nama, v, benar) => { if (v !== undefined && !benar(v)) tambah("skema", `${nama} tidak sah: ${cuplik(v)}`); };
  const urut = () => { if (typeof e.min === "number" && typeof e.maks === "number" && e.min > e.maks) tambah("skema", `min (${e.min}) lebih besar dari maks (${e.maks})`); };
  switch (e.jenis) {
    case "teks":
    case "daftar":
      batas("min", e.min, bilanganBulatTakNegatif);
      batas("maks", e.maks, bilanganBulatTakNegatif);
      urut();
      break;
    case "angka":
      batas("min", e.min, (v) => typeof v === "number" && Number.isFinite(v));
      batas("maks", e.maks, (v) => typeof v === "number" && Number.isFinite(v));
      batas("bulat", e.bulat, (v) => typeof v === "boolean");
      urut();
      break;
    case "pilihan":
      if (!Array.isArray(e.nilai) || e.nilai.length === 0 || e.nilai.some((v) => typeof v !== "string" || v === "")) {
        tambah("skema", "nilai harus larik teks tidak kosong (minimal satu)");
      } else if (new Set(e.nilai).size !== e.nilai.length) {
        tambah("skema", "nilai pilihan tidak boleh ganda");
      }
      break;
    default:
  }
  if (e.jenis === "daftar") {
    if (e.butir === undefined) tambah("skema", "daftar wajib punya butir (skema butir)");
    else periksaEntri(e.butir, `${jalur}[]`, g, kedalaman + 1, { butirDaftar: true });
  }
  if (e.jenis === "objek") {
    batas("tambahan", e.tambahan, (v) => typeof v === "boolean");
    periksaProperti(e.properti, jalur, g, kedalaman);
  }
  // bawaan diperiksa terhadap entrinya sendiri hanya bila entri selebihnya sah
  if (punya(e, "bawaan") && g.length === awal) {
    const ctx = { galat: [], diterapkan: [] };
    selesaikan(e, e.bawaan, jalur, ctx, 0);
    for (const x of ctx.galat) g.push({ jalur: x.jalur, kode: "bawaan", pesan: `bawaan tidak sah: ${x.pesan}` });
  }
}

function periksaProperti(properti, jalur, g, kedalaman) {
  if (!adalahObjek(properti)) {
    g.push({ jalur, kode: "skema", pesan: `${tampilJalur(jalur)}: properti harus objek (kunci -> entri)` });
    return;
  }
  for (const [k, sub] of Object.entries(properti)) {
    if (k === "" || k === "__proto__") {
      g.push({ jalur, kode: "skema", pesan: `${tampilJalur(jalur)}: nama properti ${JSON.stringify(k)} tidak diizinkan` });
      continue;
    }
    periksaEntri(sub, sambungKunci(jalur, k), g, kedalaman + 1);
  }
}

/** Periksa skema itu sendiri. Semua galat dikumpulkan (tidak berhenti di yang pertama). */
export function periksaSkema(skema) {
  const g = [];
  if (!adalahObjek(skema)) {
    g.push({ jalur: "", kode: "skema", pesan: `(akar): skema harus objek, diterima ${namaJenis(skema)}` });
    return { sah: false, galat: g };
  }
  if (skema.skema !== VERSI_SKEMA_PROPS) {
    g.push({ jalur: "skema", kode: "skema", pesan: `skema: versi ${cuplik(skema.skema)} tidak didukung (yang didukung: ${VERSI_SKEMA_PROPS})` });
  }
  const diizinkan = ["skema", "label", "properti", "tambahan"];
  for (const k of Object.keys(skema)) {
    if (!diizinkan.includes(k)) {
      const saran = terdekat(k, diizinkan);
      g.push({ jalur: k, kode: "skema", pesan: `${k}: kunci akar skema tidak dikenal${saran ? ` (maksudnya "${saran}"?)` : ""}` });
    }
  }
  if (skema.label !== undefined && (typeof skema.label !== "string" || skema.label === "")) g.push({ jalur: "label", kode: "skema", pesan: "label: harus teks tidak kosong" });
  if (skema.tambahan !== undefined && typeof skema.tambahan !== "boolean") g.push({ jalur: "tambahan", kode: "skema", pesan: "tambahan: harus boolean" });
  periksaProperti(skema.properti, "", g, 0);
  return { sah: g.length === 0, galat: g };
}

// ------------------------------------------------------------------ menerapkan skema
/** Memeriksa `v` terhadap entri `e`; mengembalikan nilai terselesaikan (nilai bawaan diterapkan). */
function selesaikan(e, v, jalur, ctx, kedalaman) {
  const gagal = (kode, pesan) => { ctx.galat.push({ jalur, kode, pesan: `${tampilJalur(jalur)}: ${pesan}` }); return undefined; };
  if (kedalaman > KEDALAMAN_MAKS * 2) return gagal("dalam", "terlalu dalam");
  const salahJenis = () => gagal("jenis", `harus ${NAMA_BACA[e.jenis]}, diterima ${namaJenis(v)}${typeof v === "string" || typeof v === "number" ? ` ${cuplik(v)}` : ""}`);
  switch (e.jenis) {
    case "teks": {
      if (typeof v !== "string") return salahJenis();
      const n = panjangTeks(v);
      if (e.min !== undefined && n < e.min) return gagal("min", `teks terlalu pendek (${n} < min ${e.min})`);
      if (e.maks !== undefined && n > e.maks) return gagal("maks", `teks terlalu panjang (${n} > maks ${e.maks})`);
      return v;
    }
    case "angka": {
      if (typeof v !== "number" || !Number.isFinite(v)) return salahJenis();
      if (e.bulat && !Number.isInteger(v)) return gagal("bulat", `harus bilangan bulat, diterima ${v}`);
      if (e.min !== undefined && v < e.min) return gagal("min", `${v} di bawah min ${e.min}`);
      if (e.maks !== undefined && v > e.maks) return gagal("maks", `${v} di atas maks ${e.maks}`);
      return v;
    }
    case "boolean":
      return typeof v === "boolean" ? v : salahJenis();
    case "warna":
      if (typeof v !== "string") return salahJenis();
      return POLA_WARNA.test(v) ? v : gagal("warna", `harus warna #rgb atau #rrggbb, diterima ${cuplik(v)}`);
    case "pilihan":
      if (typeof v !== "string") return salahJenis();
      return e.nilai.includes(v) ? v : gagal("pilihan", `harus salah satu dari ${e.nilai.map((x) => JSON.stringify(x)).join(", ")}, diterima ${cuplik(v)}`);
    case "daftar": {
      if (!Array.isArray(v)) return salahJenis();
      if (e.min !== undefined && v.length < e.min) return gagal("jumlah", `${v.length} butir, kurang dari min ${e.min}`);
      if (e.maks !== undefined && v.length > e.maks) return gagal("jumlah", `${v.length} butir, lebih dari maks ${e.maks}`);
      return v.map((b, i) => selesaikan(e.butir, b, sambungIndeks(jalur, i), ctx, kedalaman + 1));
    }
    case "objek": {
      if (!adalahObjek(v)) return salahJenis();
      const keluar = {};
      const properti = e.properti;
      for (const [k, sub] of Object.entries(properti)) {
        const j = sambungKunci(jalur, k);
        if (punya(v, k) && v[k] !== undefined) {
          tulis(keluar, k, selesaikan(sub, v[k], j, ctx, kedalaman + 1));
        } else if (punya(sub, "bawaan")) {
          ctx.diterapkan.push(j);
          tulis(keluar, k, selesaikan(sub, sub.bawaan, j, ctx, kedalaman + 1));
        } else if (sub.wajib !== false) {
          ctx.galat.push({ jalur: j, kode: "wajib", pesan: `${j}: wajib ada (tidak punya bawaan)` });
        }
      }
      for (const k of Object.keys(v)) {
        if (punya(properti, k)) continue;
        if (e.tambahan === true) {
          tulis(keluar, k, structuredClone(v[k]));
        } else {
          const saran = terdekat(k, Object.keys(properti));
          const j = sambungKunci(jalur, k);
          ctx.galat.push({ jalur: j, kode: "tak-dikenal", pesan: `${j}: kunci tak dikenal${saran ? ` (maksudnya "${saran}"?)` : ""}` });
        }
      }
      return keluar;
    }
    default:
      return gagal("skema", `jenis skema ${cuplik(e.jenis)} tidak dikenal`);
  }
}

/**
 * Validasi `props` terhadap `skema` dan terapkan nilai bawaan. Tidak mengubah masukan.
 * `diterapkan` = jalur kunci yang diisi dari bawaan. Skema yang tak sah ditolak lebih dulu
 * (`tahap: "skema"`), supaya skema salah ketik tidak diam-diam menerima props apa pun.
 */
export function terapkanSkema(skema, props) {
  const s = periksaSkema(skema);
  if (!s.sah) return { sah: false, tahap: "skema", galat: s.galat, props: null, diterapkan: [] };
  const ctx = { galat: [], diterapkan: [] };
  let hasil = null;
  if (!adalahObjek(props)) {
    ctx.galat.push({ jalur: "", kode: "jenis", pesan: `(akar): props harus objek, diterima ${namaJenis(props)}` });
  } else {
    hasil = selesaikan({ jenis: "objek", properti: skema.properti, tambahan: skema.tambahan === true }, props, "", ctx, 0);
  }
  const sah = ctx.galat.length === 0;
  return { sah, tahap: "props", galat: ctx.galat, props: sah ? hasil : null, diterapkan: ctx.diterapkan };
}
