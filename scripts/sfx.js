/**
 * awvd / sfx.js — sintesis efek suara prosedural (tanpa sampel pihak ketiga).
 *
 * Modul murni (tanpa DOM, tanpa berkas, tanpa jaringan) yang dapat diimpor Bun dan dipakai
 * `scripts/sfx.mjs`. Semua bunyi dibangkitkan dari rumus: osilator sinus, derau putih
 * ber-seed (mulberry32), filter satu kutub dan biquad bandpass (rumus RBJ Audio EQ Cookbook),
 * dan envelope eksponensial. Tidak ada rekaman, sampel, atau model yang dimuat.
 *
 * Determinisme: seluruh keacakan lewat PRNG ber-seed bilangan bulat (tanpa Math.random dan
 * Date.now); kuantisasi ke int16 dengan Math.round tetap; header WAV tanpa metadata waktu.
 * Masukan dan seed yang sama menghasilkan byte WAV yang sama pada platform dan versi Bun yang
 * sama (Math.sin/exp bergantung pada mesin JavaScript; lihat docs/sfx.md §Batasan).
 *
 * Jenis: klik, pop, whoosh, thump, ding, kertas, ketik. Mutu bunyi bersifat subjektif dan
 * tidak diuji otomatis; yang diuji hanya sifat terukur (docs/sfx.md).
 *
 * Atribusi: mulberry32 oleh Tommy Ettinger (2017), didedikasikan ke domain publik (sama
 * dengan scripts/runtime.js). Karya asli repo ini.
 */

export const SR = 48000;
export const VERSI_SFX = 1;
/** Puncak campuran paling tinggi (dBFS). */
export const PUNCAK_DBFS = -1;
/** Level dasar tiap efek sebelum gainDb: puncak 0,5 (-6 dBFS). */
export const LEVEL_DASAR = 0.5;
export const BATAS = Object.freeze({
  nada: [0.25, 4],
  durasi: [0.01, 10],
  gainDb: [-60, 12],
  pan: [-1, 1],
  durasiTotal: 3600,
  jumlahEfek: 2000,
});

/** Durasi bawaan (detik) per jenis. */
export const JENIS = Object.freeze({
  klik: { durasi: 0.03, derau: true, uraian: "klik antarmuka singkat (derau tajam + nada tinggi)" },
  pop: { durasi: 0.15, derau: false, uraian: "gelembung/pop (sinus dengan nada turun cepat)" },
  whoosh: { durasi: 0.6, derau: true, uraian: "sapuan angin untuk transisi (derau bandpass menyapu naik-turun)" },
  thump: { durasi: 0.4, derau: true, uraian: "dentum rendah (sinus turun + klik derau)" },
  ding: { durasi: 1.0, derau: false, uraian: "lonceng (sinus parsial tak harmonis, peluruhan panjang)" },
  kertas: { durasi: 0.35, derau: true, uraian: "kertas berdesir (derau pita tinggi bermodulasi acak)" },
  ketik: { durasi: 0.5, derau: true, uraian: "rentetan ketikan papan tombol" },
});

export class SfxError extends Error {
  constructor(daftar) {
    super(daftar.join("\n"));
    this.name = "SfxError";
    this.daftar = daftar;
  }
}

/** PRNG mulberry32 ber-seed bilangan bulat; mengembalikan fungsi yang memberi [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DUA_PI = 2 * Math.PI;

/** Filter satu kutub low-pass, di tempat. */
function lowpass(x, fc) {
  const a = 1 - Math.exp((-DUA_PI * fc) / SR);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] = y;
  }
  return x;
}
/** Filter satu kutub high-pass (selisih terhadap low-pass), di tempat. */
function highpass(x, fc) {
  const a = 1 - Math.exp((-DUA_PI * fc) / SR);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y += a * (x[i] - y);
    x[i] -= y;
  }
  return x;
}
/**
 * Biquad bandpass (RBJ, gain puncak konstan) dengan frekuensi tengah per sampel.
 * `fc(i)` dipanggil tiap `blok` sampel agar murah; koefisien tetap dalam satu blok.
 */
function bandpass(x, fc, q) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let b0 = 0, b2 = 0, a1 = 0, a2 = 0;
  const batasAtas = 0.45 * SR;
  for (let i = 0; i < x.length; i++) {
    if (i % 16 === 0) {
      const f = Math.min(Math.max(fc(i), 20), batasAtas);
      const w = (DUA_PI * f) / SR;
      const alfa = Math.sin(w) / (2 * q);
      const a0 = 1 + alfa;
      b0 = alfa / a0;
      b2 = -alfa / a0;
      a1 = (-2 * Math.cos(w)) / a0;
      a2 = (1 - alfa) / a0;
    }
    const y = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i];
    y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}
function derauPutih(n, rng) {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = rng() * 2 - 1;
  return x;
}
/** Akhir efek dibuat menurun linear (paling banyak 2 ms) agar pemotongan tidak berbunyi klik. */
function normalisasi(x) {
  let puncak = 0;
  for (let i = 0; i < x.length; i++) puncak = Math.max(puncak, Math.abs(x[i]));
  const k = puncak > 0 ? 1 / puncak : 0;
  const ekor = Math.min(x.length, Math.round(0.002 * SR));
  for (let i = 0; i < x.length; i++) {
    let g = k;
    const sisa = x.length - 1 - i;
    if (sisa < ekor) g *= sisa / ekor;
    x[i] *= g;
  }
  return x;
}

const SINTESIS = {
  klik(n, nada, rng) {
    const tau = n / SR / 7;
    const x = highpass(derauPutih(n, rng), 1500 * nada);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      x[i] = (x[i] + 0.8 * Math.sin(DUA_PI * 2400 * nada * t)) * Math.exp(-t / tau);
    }
    return x;
  },
  pop(n, nada) {
    const x = new Float64Array(n);
    const tau = n / SR / 5;
    let fase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      fase += (DUA_PI * nada * (250 + 700 * Math.exp(-t / 0.015))) / SR;
      x[i] = Math.sin(fase) * Math.exp(-t / tau) * Math.min(1, t / 0.001);
    }
    return x;
  },
  whoosh(n, nada, rng) {
    const x = derauPutih(n, rng);
    bandpass(x, (i) => nada * 400 * (1 + 12 * Math.sin((Math.PI * i) / n)), 1.2);
    for (let i = 0; i < n; i++) {
      const s = Math.sin((Math.PI * i) / n);
      x[i] *= s * s;
    }
    return x;
  },
  thump(n, nada, rng) {
    const tau = n / SR / 6;
    const x = new Float64Array(n);
    let fase = 0;
    const klik = lowpass(derauPutih(n, rng), 300 * nada);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      fase += (DUA_PI * nada * (40 + 90 * Math.exp(-t / 0.03))) / SR;
      x[i] = (Math.sin(fase) * Math.exp(-t / tau) + 3 * klik[i] * Math.exp(-t / 0.01)) * Math.min(1, t / 0.002);
    }
    return x;
  },
  ding(n, nada) {
    const x = new Float64Array(n);
    const rasio = [1, 2.76, 5.4, 8.93];
    const amp = [1, 0.5, 0.25, 0.12];
    const tau = n / SR / 4;
    for (let k = 0; k < rasio.length; k++) {
      const f = 1320 * nada * rasio[k];
      if (f >= 0.45 * SR) continue;
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        x[i] += amp[k] * Math.sin(DUA_PI * f * t) * Math.exp(-t / (tau / (1 + 0.8 * k)));
      }
    }
    for (let i = 0; i < n; i++) x[i] *= Math.min(1, i / SR / 0.001);
    return x;
  },
  kertas(n, nada, rng) {
    const x = bandpass(derauPutih(n, rng), () => 5000 * nada, 0.7);
    const langkah = Math.round(SR / 400);
    const titik = [];
    for (let i = 0; i <= Math.ceil(n / langkah) + 1; i++) titik.push(rng() ** 3);
    const tau = n / SR / 2.5;
    for (let i = 0; i < n; i++) {
      const p = i / langkah;
      const j = Math.floor(p);
      const m = titik[j] + (titik[j + 1] - titik[j]) * (p - j);
      const t = i / SR;
      x[i] *= (0.15 + m) * Math.exp(-t / tau) * Math.min(1, t / 0.01);
    }
    return x;
  },
  ketik(n, nada, rng) {
    const x = new Float64Array(n);
    const detik = n / SR;
    const jumlah = Math.max(1, Math.round(detik * 10));
    const jendela = Math.max(0, detik - 0.05);
    for (let k = 0; k < jumlah; k++) {
      const awal = Math.round(((k + 0.6 * rng()) * jendela * SR) / jumlah);
      const panjang = Math.min(n - awal, Math.round(0.025 * SR));
      if (panjang <= 0) continue;
      const kuat = 0.7 + 0.3 * rng();
      const f = 2500 * nada * (0.8 + 0.4 * rng());
      const burst = bandpass(derauPutih(panjang, rng), () => f, 2);
      for (let i = 0; i < panjang; i++) {
        const t = i / SR;
        x[awal + i] += kuat * (burst[i] * 4 * Math.exp(-t / 0.004) + 0.5 * Math.sin(DUA_PI * 180 * t) * Math.exp(-t / 0.006));
      }
    }
    return x;
  },
};

/**
 * Sintesis satu efek mono. Mengembalikan Float64Array puncak 1 (belum diberi gain).
 * @param {string} jenis salah satu kunci JENIS
 * @param {{nada?:number,durasi?:number,seed?:number}} [opsi]
 */
export function sintesis(jenis, opsi = {}) {
  if (!Object.hasOwn(JENIS, jenis)) throw new SfxError([`jenis tidak dikenal: ${jenis} (tersedia: ${Object.keys(JENIS).join(", ")})`]);
  const nada = opsi.nada ?? 1;
  const durasi = opsi.durasi ?? JENIS[jenis].durasi;
  const n = Math.max(1, Math.round(durasi * SR));
  return normalisasi(SINTESIS[jenis](n, nada, mulberry32(opsi.seed ?? 1)));
}

const KUNCI_EFEK = ["frame", "detik", "jenis", "gainDb", "pan", "seed", "nada", "durasi"];

function rentang(nilai, [lo, hi]) {
  return typeof nilai === "number" && Number.isFinite(nilai) && nilai >= lo && nilai <= hi;
}

/**
 * Validasi `sfx.json` fail-closed dan normalisasi. Melempar SfxError (semua pelanggaran
 * sekaligus) bila ada yang tidak sah: jenis tak dikenal, frame negatif, kunci tak dikenal,
 * efek di luar durasi, dan seterusnya.
 * @returns {{fps:number|null, total:number, efek:Array}} total dalam sampel; tiap efek
 *   punya `awal` (sampel), `n` (sampel), jenis, nada, durasi, gainDb, pan, seed.
 */
export function validasiSfx(data) {
  const g = [];
  if (data === null || typeof data !== "object" || Array.isArray(data)) throw new SfxError(["sfx.json harus objek"]);
  for (const k of Object.keys(data)) if (!["fps", "durasi", "efek"].includes(k)) g.push(`kunci tidak dikenal: ${k}`);
  let fps = null;
  if (data.fps !== undefined) {
    if (typeof data.fps !== "number" || !Number.isFinite(data.fps) || data.fps <= 0 || data.fps > 1000) g.push("fps harus bilangan 0 < fps <= 1000");
    else fps = data.fps;
  }
  if (data.durasi !== undefined && !rentang(data.durasi, [0.001, BATAS.durasiTotal])) g.push(`durasi harus bilangan detik 0.001..${BATAS.durasiTotal}`);
  if (!Array.isArray(data.efek) || data.efek.length === 0) g.push("efek harus larik tidak kosong");
  else if (data.efek.length > BATAS.jumlahEfek) g.push(`efek paling banyak ${BATAS.jumlahEfek}`);
  if (g.length) throw new SfxError(g);

  const total = data.durasi === undefined ? null : Math.round(data.durasi * SR);
  const efek = [];
  data.efek.forEach((e, i) => {
    const p = `efek[${i}]`;
    if (e === null || typeof e !== "object" || Array.isArray(e)) { g.push(`${p} harus objek`); return; }
    for (const k of Object.keys(e)) if (!KUNCI_EFEK.includes(k)) g.push(`${p}: kunci tidak dikenal: ${k}`);
    if (typeof e.jenis !== "string" || !Object.hasOwn(JENIS, e.jenis)) g.push(`${p}.jenis tidak dikenal: ${JSON.stringify(e.jenis)} (tersedia: ${Object.keys(JENIS).join(", ")})`);
    const adaFrame = e.frame !== undefined, adaDetik = e.detik !== undefined;
    let awal = null;
    if (adaFrame === adaDetik) g.push(`${p}: tepat satu dari frame atau detik wajib ada`);
    else if (adaFrame) {
      if (!Number.isInteger(e.frame) || e.frame < 0) g.push(`${p}.frame harus bilangan bulat >= 0`);
      else if (fps === null) g.push(`${p}.frame memerlukan fps di tingkat atas`);
      else awal = Math.round((e.frame / fps) * SR);
    } else if (typeof e.detik !== "number" || !Number.isFinite(e.detik) || e.detik < 0) g.push(`${p}.detik harus bilangan >= 0`);
    else awal = Math.round(e.detik * SR);
    for (const [k, r] of [["nada", BATAS.nada], ["durasi", BATAS.durasi], ["gainDb", BATAS.gainDb], ["pan", BATAS.pan]])
      if (e[k] !== undefined && !rentang(e[k], r)) g.push(`${p}.${k} harus bilangan ${r[0]}..${r[1]}`);
    if (e.seed !== undefined && (!Number.isInteger(e.seed) || e.seed < 0 || e.seed > 4294967295)) g.push(`${p}.seed harus bilangan bulat 0..4294967295`);
    if (g.length) return;
    const durasi = e.durasi ?? JENIS[e.jenis].durasi;
    efek.push({
      awal,
      n: Math.max(1, Math.round(durasi * SR)),
      jenis: e.jenis,
      nada: e.nada ?? 1,
      durasi,
      gainDb: e.gainDb ?? 0,
      pan: e.pan ?? 0,
      seed: e.seed ?? i + 1,
    });
  });
  if (g.length) throw new SfxError(g);
  let akhir = 0;
  for (const e of efek) akhir = Math.max(akhir, e.awal + e.n);
  const panjang = total ?? akhir;
  if (panjang > BATAS.durasiTotal * SR) throw new SfxError([`panjang keluaran melebihi ${BATAS.durasiTotal} detik`]);
  if (total !== null) efek.forEach((e, i) => { if (e.awal >= total) g.push(`efek[${i}] mulai di luar durasi`); });
  if (g.length) throw new SfxError(g);
  return { fps, total: panjang, efek };
}

/** Ukuran blok akumulasi jarang (sampel). Blok dialokasikan hanya saat ada efek yang menyentuhnya. */
export const UKURAN_BLOK = 65536;

/**
 * Akumulasi jarang: jumlahkan efek (urutan efek dan urutan penjumlahan per sampel sama
 * dengan akumulator padat), simpan hanya blok yang tersentuh, dan hitung puncak serta
 * pengali pembatas.
 */
function akumulasi({ total, efek }) {
  const blokL = new Map(), blokR = new Map();
  for (const e of efek) {
    const x = sintesis(e.jenis, { nada: e.nada, durasi: e.durasi, seed: e.seed });
    const gain = LEVEL_DASAR * 10 ** (e.gainDb / 20);
    const teta = ((e.pan + 1) * Math.PI) / 4;
    const gl = gain * Math.cos(teta), gr = gain * Math.sin(teta);
    const sampai = Math.min(x.length, total - e.awal);
    for (let i = 0; i < sampai; ) {
      const pos = e.awal + i;
      const b = Math.floor(pos / UKURAN_BLOK), o = pos - b * UKURAN_BLOK;
      let L = blokL.get(b), R = blokR.get(b);
      if (!L) { L = new Float64Array(UKURAN_BLOK); R = new Float64Array(UKURAN_BLOK); blokL.set(b, L); blokR.set(b, R); }
      const jml = Math.min(UKURAN_BLOK - o, sampai - i);
      for (let m = 0; m < jml; m++) {
        L[o + m] += x[i + m] * gl;
        R[o + m] += x[i + m] * gr;
      }
      i += jml;
    }
  }
  let puncak = 0;
  for (const [b, L] of blokL) {
    const R = blokR.get(b);
    for (let i = 0; i < UKURAN_BLOK; i++) puncak = Math.max(puncak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const langit = 10 ** (PUNCAK_DBFS / 20);
  const k = puncak > langit ? langit / puncak : 1;
  return { blokL, blokR, k, puncakDb: puncak > 0 ? 20 * Math.log10(puncak * k) : -Infinity };
}

const kuantisasi = (v, k) => Math.max(-32768, Math.min(32767, Math.round(v * k * 32767)));

/**
 * Campur efek ke stereo (pan daya-sama) lalu batasi puncak ke PUNCAK_DBFS dengan satu
 * pengali untuk seluruh campuran (tanpa kompresi). Hasil int16 per kanal.
 * @returns {{kiri:Int16Array, kanan:Int16Array, puncakDb:number}}
 */
export function campur(rencana) {
  const { total } = rencana;
  const { blokL, blokR, k, puncakDb } = akumulasi(rencana);
  const kiri = new Int16Array(total), kanan = new Int16Array(total);
  for (const [b, L] of blokL) {
    const R = blokR.get(b), dasar = b * UKURAN_BLOK, n = Math.min(UKURAN_BLOK, total - dasar);
    for (let i = 0; i < n; i++) { kiri[dasar + i] = kuantisasi(L[i], k); kanan[dasar + i] = kuantisasi(R[i], k); }
  }
  return { kiri, kanan, puncakDb };
}

/** Header WAV PCM 16-bit stereo 48 kHz: kanonik 44 byte, tanpa chunk tambahan atau metadata. */
function kepalaWav(n) {
  const data = n * 4;
  const buf = new Uint8Array(44 + data);
  const v = new DataView(buf.buffer);
  const teks = (o, s) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  teks(0, "RIFF"); v.setUint32(4, 36 + data, true); teks(8, "WAVE");
  teks(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  teks(36, "data"); v.setUint32(40, data, true);
  return { buf, v };
}

/** WAV PCM 16-bit stereo 48 kHz dari dua kanal int16. */
export function tulisWav(kiri, kanan) {
  const n = kiri.length;
  const { buf, v } = kepalaWav(n);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, kiri[i], true);
    v.setInt16(46 + i * 4, kanan[i], true);
  }
  return buf;
}

/** Dari `sfx.json` (objek) langsung ke byte WAV; kuantisasi langsung ke buffer WAV tanpa Int16Array perantara. */
export function renderSfx(data) {
  const rencana = validasiSfx(data);
  const { blokL, blokR, k } = akumulasi(rencana);
  const { buf, v } = kepalaWav(rencana.total);
  for (const [b, L] of blokL) {
    const R = blokR.get(b), dasar = b * UKURAN_BLOK, n = Math.min(UKURAN_BLOK, rencana.total - dasar);
    for (let i = 0; i < n; i++) {
      v.setInt16(44 + (dasar + i) * 4, kuantisasi(L[i], k), true);
      v.setInt16(46 + (dasar + i) * 4, kuantisasi(R[i], k), true);
    }
  }
  return { wav: buf, rencana };
}
