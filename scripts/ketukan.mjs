#!/usr/bin/env bun
/**
 * awvd / ketukan.mjs — deteksi ketukan (beat) dan onset dari berkas audio lokal, untuk
 * menyelaraskan potongan, transisi, dan gerak komposisi ke musik.
 *
 *   bun scripts/ketukan.mjs <audio> [--fps 30] [--out ketukan.json]
 *   bun scripts/ketukan.mjs audit <timeline.json> <ketukan.json> [--ambang-ms N] [--json] [--rapatkan --out F]
 *
 * Subperintah `audit` (KP-122) tidak menganalisis audio: ia mengaudit batas timeline terhadap
 * ketukan.json yang sudah ada (lihat docs/ketukan.md#audit-potongan-terhadap-ketukan).
 *
 * Alur (semuanya di proses ini; satu-satunya alat luar adalah ffmpeg untuk dekode):
 *   1. ffmpeg mendekode audio menjadi PCM float32 mono 22050 Hz (stdout, tanpa berkas sementara).
 *   2. Onset: STFT (jendela Hann 1024, hop 128 = 5,8 ms) dengan FFT radix-2 buatan sendiri,
 *      24 pita berjarak logaritmik 40 Hz..10 kHz, kompresi log, lalu fluks spektral (jumlah
 *      kenaikan positif per pita terhadap 2 hop sebelumnya, dirata-rata per pita).
 *   3. Puncak fluks dipilih dengan ambang adaptif (rata-rata lokal + sebagian selisih ke
 *      maksimum lokal) dan lantai mutlak; waktu tiap puncak dipertajam lewat kenaikan energi
 *      log di bentuk gelombang (menghilangkan bias awal akibat jendela panjang).
 *   4. Tempo: autokorelasi fungsi onset pada lag 60..200 BPM dengan pembobot perseptual
 *      (log-Gaussian berpusat 120 BPM), lalu dipertajam dengan pemindaian periode halus yang
 *      memaksimalkan pemusatan fase onset (resultan lingkaran berbobot). Fase datang dari
 *      arah resultan itu.
 *   5. Ketukan = grid periode dan fase tersebut, diselaraskan ke onset terdekat (dalam
 *      toleransi) bila ada; selain itu tetap di posisi grid.
 *
 * Rujukan algoritma (hanya konsep; tidak ada kode yang disalin):
 *   - Bello dkk., "A Tutorial on Onset Detection in Music Signals", IEEE Trans. Speech and
 *     Audio Processing 13(5), 2005 (fluks spektral, ambang adaptif).
 *   - Ellis, "Beat Tracking by Dynamic Programming", J. New Music Research 36(1), 2007
 *     (autokorelasi fungsi onset dengan jendela perseptual tempo 120 BPM).
 *   - Cooley dan Tukey, 1965 (FFT radix-2).
 *
 * Deterministik: aritmetika murni tanpa Date.now, Math.random, atau urutan non-deterministik;
 * waktu dibulatkan ke 0,1 ms. Hasil pada berkas yang sama identik antarjalan (pada platform
 * dan versi ffmpeg yang sama).
 *
 * Kode keluar deteksi: 0 berhasil (juga bila tak ada ketukan: lihat `peringatan`), 2 argumen tidak
 * valid, 1 galat dekode ffmpeg. Kode keluar audit: 0 semua batas dalam ambang, 1 ada yang melebihi,
 * 2 masukan tidak sah. Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const VERSI_KETUKAN = 1;

/** Parameter algoritma; diekspor agar uji dan dokumen merujuk angka yang sama. */
export const PARAMETER = Object.freeze({
  sampleRate: 22050,
  ukuranFft: 1024,
  hop: 128,
  jumlahPita: 24,
  frekPita: [40, 10000],
  lambdaLog: 100, // kompresi log1p(lambda * magnitudo ternormalisasi)
  lagFluks: 2, // selisih terhadap 2 hop sebelumnya
  jendelaLokalDetik: 1.0, // rata-rata dan maksimum lokal untuk ambang adaptif (+-)
  deltaAmbang: 0.25, // bagian selisih (maksimum lokal - rata-rata lokal) di atas rata-rata
  lantaiFluks: 0.2, // kenaikan log rata-rata per pita minimum (nat) agar dihitung onset
  jarakMinOnsetDetik: 0.05,
  bpmMin: 60,
  bpmMax: 200,
  bpmPusatPrior: 120,
  lebarPriorOktaf: 1.0,
  toleransiSnapDetik: 0.05,
  toleransiSnapRelatif: 0.2, // juga dibatasi 20 % periode
  minOnset: 4,
});

// ---------------------------------------------------------------- FFT radix-2
/** FFT in-place iteratif (Cooley-Tukey radix-2) untuk panjang pangkat dua. */
export function fft(re, im) {
  const n = re.length;
  if (n & (n - 1)) throw new Error("panjang FFT harus pangkat dua");
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const sudut = (-2 * Math.PI) / len;
    const wr = Math.cos(sudut), wi = Math.sin(sudut);
    const separuh = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < separuh; k++) {
        const a = i + k, b = a + separuh;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

// ----------------------------------------------------------------- dekode
/** Dekode audio ke Float32Array mono pada sampleRate lewat ffmpeg (stdout). */
export async function dekodeAudio(berkas, sampleRate = PARAMETER.sampleRate) {
  let proses;
  try {
    proses = Bun.spawn(
      ["ffmpeg", "-v", "error", "-nostdin", "-i", berkas, "-vn", "-map", "0:a:0", "-ac", "1", "-ar", String(sampleRate), "-f", "f32le", "-"],
      { stdout: "pipe", stderr: "pipe" },
    );
  } catch (e) {
    throw new Error(`ffmpeg tidak dapat dijalankan: ${e.message}`);
  }
  const [buf, err, kode] = await Promise.all([
    new Response(proses.stdout).arrayBuffer(),
    new Response(proses.stderr).text(),
    proses.exited,
  ]);
  if (kode !== 0) throw new Error(`ffmpeg gagal mendekode audio (kode ${kode}): ${err.trim().split("\n").slice(-2).join(" ")}`);
  const n = Math.floor(buf.byteLength / 4);
  return new Float32Array(buf, 0, n);
}

// ------------------------------------------------------------ fungsi onset
function tepiPita(p) {
  const { sampleRate: sr, ukuranFft: N, jumlahPita: B, frekPita: [f0, f1] } = p;
  const hz = sr / N;
  const tepi = [];
  for (let b = 0; b <= B; b++) {
    const f = f0 * (f1 / f0) ** (b / B);
    let i = Math.round(f / hz);
    if (b > 0 && i <= tepi[b - 1]) i = tepi[b - 1] + 1;
    tepi.push(Math.min(i, N / 2));
  }
  return tepi;
}

/**
 * Fungsi onset (fluks spektral berkompresi log) per hop.
 * Frame ke-t berpusat pada sampel t*hop. Mengembalikan Float64Array.
 */
export function fungsiOnset(x, p = PARAMETER) {
  const { ukuranFft: N, hop, jumlahPita: B, lambdaLog, lagFluks } = p;
  const jumlah = Math.floor(x.length / hop) + 1;
  const tepi = tepiPita(p);
  const jendela = new Float64Array(N);
  for (let i = 0; i < N; i++) jendela[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const norm = N / 4; // sinus skala penuh -> magnitudo 1
  const pita = new Float64Array(jumlah * B);
  const re = new Float64Array(N), im = new Float64Array(N);
  const ambil = (t, i) => {
    const s = t * hop - N / 2 + i;
    return s >= 0 && s < x.length ? x[s] * jendela[i] : 0;
  };
  // dua frame nyata dibungkus dalam satu FFT kompleks (a + i b), lalu dipisah.
  for (let t = 0; t < jumlah; t += 2) {
    const ada2 = t + 1 < jumlah;
    for (let i = 0; i < N; i++) {
      re[i] = ambil(t, i);
      im[i] = ada2 ? ambil(t + 1, i) : 0;
    }
    fft(re, im);
    for (let b = 0; b < B; b++) {
      let sa = 0, sb = 0;
      for (let k = tepi[b]; k < tepi[b + 1]; k++) {
        const k2 = (N - k) & (N - 1);
        const ar = 0.5 * (re[k] + re[k2]), ai = 0.5 * (im[k] - im[k2]);
        const br = 0.5 * (im[k] + im[k2]), bi = -0.5 * (re[k] - re[k2]);
        sa += Math.hypot(ar, ai);
        sb += Math.hypot(br, bi);
      }
      const lebar = Math.max(1, tepi[b + 1] - tepi[b]);
      pita[t * B + b] = Math.log1p((lambdaLog * sa) / lebar / norm);
      if (ada2) pita[(t + 1) * B + b] = Math.log1p((lambdaLog * sb) / lebar / norm);
    }
  }
  const o = new Float64Array(jumlah);
  for (let t = lagFluks; t < jumlah; t++) {
    let s = 0;
    for (let b = 0; b < B; b++) {
      const d = pita[t * B + b] - pita[(t - lagFluks) * B + b];
      if (d > 0) s += d;
    }
    o[t] = s / B;
  }
  return o;
}

/** Rata-rata dan maksimum bergerak (jendela +-w) dalam O(n). */
function statistikLokal(o, w) {
  const n = o.length;
  const awal = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) awal[i + 1] = awal[i] + o[i];
  const rata = new Float64Array(n), maks = new Float64Array(n);
  const dq = new Int32Array(n);
  let kepala = 0, ekor = 0, tambah = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
    rata[i] = (awal[b + 1] - awal[a]) / (b - a + 1);
    for (; tambah <= b; tambah++) {
      while (ekor > kepala && o[dq[ekor - 1]] <= o[tambah]) ekor--;
      dq[ekor++] = tambah;
    }
    while (dq[kepala] < a) kepala++;
    maks[i] = o[dq[kepala]];
  }
  return { rata, maks };
}

/** Indeks puncak fungsi onset: maksimum lokal, di atas ambang adaptif dan lantai mutlak. */
export function puncakOnset(o, p = PARAMETER) {
  const fr = p.sampleRate / p.hop; // hop per detik
  const w = Math.round(p.jendelaLokalDetik * fr);
  const jarak = Math.max(1, Math.round(p.jarakMinOnsetDetik * fr));
  const { rata, maks } = statistikLokal(o, w);
  const kandidat = [];
  for (let i = 1; i < o.length - 1; i++) {
    const v = o[i];
    if (v < p.lantaiFluks) continue;
    if (v <= rata[i] + p.deltaAmbang * (maks[i] - rata[i])) continue;
    let puncak = true;
    for (let j = Math.max(0, i - jarak); j <= Math.min(o.length - 1, i + jarak) && puncak; j++) {
      if (j < i && o[j] >= v) puncak = false;
      if (j > i && o[j] > v) puncak = false;
    }
    if (puncak) kandidat.push(i);
  }
  return kandidat;
}

/**
 * Pertajam waktu onset di bentuk gelombang: pada jendela [t0 - 5 ms, t0 + 35 ms] cari
 * kenaikan energi log terbesar antarblok 64 sampel (hop 32). Fluks berjendela panjang
 * menyala lebih awal daripada serangan sebenarnya (dan seberapa awal bergantung pada
 * kerasnya bunyi); langkah ini menghilangkan bias itu. Mengembalikan detik.
 */
export function pertajamOnset(x, detikPerkiraan, sampleRate = PARAMETER.sampleRate) {
  const BLOK = 64, LANGKAH = 32;
  const dari = Math.max(0, Math.round((detikPerkiraan - 0.005) * sampleRate));
  const sampai = Math.min(x.length - BLOK, Math.round((detikPerkiraan + 0.035) * sampleRate));
  if (sampai - dari < BLOK + LANGKAH) return detikPerkiraan;
  const jumlah = Math.floor((sampai - dari) / LANGKAH);
  const loge = new Float64Array(jumlah);
  for (let m = 0; m < jumlah; m++) {
    let e = 0;
    for (let i = 0; i < BLOK; i++) { const v = x[dari + m * LANGKAH + i]; e += v * v; }
    loge[m] = Math.log(e / BLOK + 1e-10);
  }
  let terbaik = -Infinity, indeks = -1;
  for (let m = 1; m < jumlah; m++) {
    const naik = loge[m] - loge[m - 1];
    if (naik > terbaik) { terbaik = naik; indeks = m; }
  }
  if (indeks < 0) return detikPerkiraan;
  // serangan jatuh di 32 sampel terakhir blok pertama yang memuatnya
  return (dari + indeks * LANGKAH + BLOK - LANGKAH / 2) / sampleRate;
}

// -------------------------------------------------------------- tempo
/**
 * Autokorelasi fungsi onset (tanpa bias, setelah dikurangi rata-rata lokal) pada lag
 * bpmMax..bpmMin; mengembalikan {lag (hop, pecahan), bpm kasar, rasio (0..1)}.
 */
export function tempoAutokorelasi(o, p = PARAMETER) {
  const fr = p.sampleRate / p.hop;
  const { rata } = statistikLokal(o, Math.round(p.jendelaLokalDetik * fr));
  const n = o.length;
  const s = new Float64Array(n);
  for (let i = 0; i < n; i++) s[i] = Math.max(0, o[i] - rata[i]);
  let r0 = 0;
  for (let i = 0; i < n; i++) r0 += s[i] * s[i];
  if (r0 <= 0) return null;
  const lagMin = Math.floor((60 * fr) / p.bpmMax), lagMax = Math.ceil((60 * fr) / p.bpmMin);
  if (lagMax + 2 >= n) return null;
  const r = new Float64Array(lagMax + 2);
  for (let l = Math.max(1, lagMin - 1); l <= lagMax + 1; l++) {
    let a = 0;
    for (let i = 0; i + l < n; i++) a += s[i] * s[i + l];
    r[l] = a / (n - l) / (r0 / n); // tanpa bias, dinormalkan ke r[0]
  }
  const lag0 = (60 * fr) / p.bpmPusatPrior;
  const bobot = (l) => Math.exp(-0.5 * (Math.log2(l / lag0) / p.lebarPriorOktaf) ** 2);
  let terbaik = -Infinity, lagTerbaik = -1;
  for (let l = lagMin; l <= lagMax; l++) {
    const v = r[l] * bobot(l);
    if (v > terbaik) { terbaik = v; lagTerbaik = l; }
  }
  if (lagTerbaik < 0 || r[lagTerbaik] <= 0) return null;
  // interpolasi parabola agar lag pecahan
  const y0 = r[lagTerbaik - 1], y1 = r[lagTerbaik], y2 = r[lagTerbaik + 1];
  const pen = y0 - 2 * y1 + y2;
  const geser = pen < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / pen)) : 0;
  const lag = lagTerbaik + geser;
  return { lag, bpm: (60 * fr) / lag, rasio: Math.max(0, Math.min(1, r[lagTerbaik])) };
}

/**
 * Pertajam periode dan fase: pindai periode di sekitar perkiraan (+-3 %, langkah 0,002 %)
 * dan ambil yang memaksimalkan resultan lingkaran berbobot |sum k_j exp(2 pi i t_j / P)|
 * (pemusatan fase onset). Fase = arah resultan. Mengembalikan {periode, fase (0..periode), pusat (0..1)}.
 */
export function pertajamTempo(waktu, kuat, periodePerkiraan) {
  let jumlahKuat = 0;
  for (const k of kuat) jumlahKuat += k;
  if (jumlahKuat <= 0) return null;
  let terbaik = -1, periode = periodePerkiraan, fase = 0;
  const langkah = 0.00002;
  for (let u = -1500; u <= 1500; u++) {
    const P = periodePerkiraan * (1 + u * langkah);
    let cr = 0, ci = 0;
    for (let j = 0; j < waktu.length; j++) {
      const th = (2 * Math.PI * waktu[j]) / P;
      cr += kuat[j] * Math.cos(th);
      ci += kuat[j] * Math.sin(th);
    }
    const resultan = Math.hypot(cr, ci);
    if (resultan > terbaik) {
      terbaik = resultan;
      periode = P;
      let a = Math.atan2(ci, cr);
      if (a < 0) a += 2 * Math.PI;
      fase = (a / (2 * Math.PI)) * P;
    }
  }
  return { periode, fase, pusat: terbaik / jumlahKuat };
}

/** Grid ketukan [awal, akhir] dari periode dan fase, diselaraskan ke onset terdekat. */
export function susunKetukan(onset, periode, fase, p = PARAMETER) {
  if (onset.length === 0) return [];
  const tol = Math.min(p.toleransiSnapDetik, p.toleransiSnapRelatif * periode);
  const awal = onset[0].detik - tol, akhir = onset[onset.length - 1].detik + tol;
  const k0 = Math.ceil((awal - fase) / periode), k1 = Math.floor((akhir - fase) / periode);
  const hasil = [];
  let j = 0;
  for (let k = k0; k <= k1; k++) {
    const g = fase + k * periode;
    if (g < 0) continue;
    while (j + 1 < onset.length && Math.abs(onset[j + 1].detik - g) <= Math.abs(onset[j].detik - g)) j++;
    const cocok = onset.length > 0 && Math.abs(onset[j].detik - g) <= tol;
    hasil.push({ detik: cocok ? onset[j].detik : g, dariOnset: cocok });
  }
  return hasil;
}

// -------------------------------------------------------------- analisis
const bulat = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Analisis PCM mono float -> objek ketukan.json. Murni dan deterministik.
 * @param {Float32Array} x sampel mono pada p.sampleRate
 * @param {{fps?: number}} opsi
 */
export function analisisKetukan(x, opsi = {}) {
  const p = PARAMETER;
  const fps = opsi.fps ?? 30;
  const durasi = x.length / p.sampleRate;
  const frameDari = (d) => Math.round(d * fps);
  const peringatan = [];
  const hasil = {
    versi: VERSI_KETUKAN,
    fps,
    durasi: bulat(durasi, 3),
    tempo: null,
    ketukan: [],
    onset: [],
    keyakinan: 0,
    peringatan,
  };

  const o = fungsiOnset(x, p);
  const idx = puncakOnset(o, p);
  let maksPuncak = 0;
  for (const i of idx) maksPuncak = Math.max(maksPuncak, o[i]);
  const fr = p.sampleRate / p.hop;
  const onset = idx.map((i) => ({
    detik: pertajamOnset(x, i / fr, p.sampleRate),
    kekuatan: o[i] / maksPuncak,
  }));
  onset.sort((a, b) => a.detik - b.detik);
  hasil.onset = onset.map((q) => ({ detik: bulat(q.detik, 4), frame: frameDari(q.detik), kekuatan: bulat(q.kekuatan, 3) }));

  if (onset.length < p.minOnset) {
    peringatan.push(`hanya ${onset.length} onset terdeteksi (minimum ${p.minOnset}); tempo dan ketukan tidak diperkirakan. Audio senyap, terlalu pendek, atau tanpa serangan yang jelas.`);
    return hasil;
  }
  const ac = tempoAutokorelasi(o, p);
  if (!ac) {
    peringatan.push("autokorelasi tidak menemukan periodisitas dalam rentang 60..200 BPM; ketukan tidak diperkirakan.");
    return hasil;
  }
  const halus = pertajamTempo(onset.map((q) => q.detik), onset.map((q) => q.kekuatan), 60 / ac.bpm);
  if (!halus) return hasil;
  const ketukan = susunKetukan(onset, halus.periode, halus.fase, p);
  const cocok = ketukan.filter((k) => k.dariOnset).length;
  const cakupan = ketukan.length ? cocok / ketukan.length : 0;
  hasil.tempo = { bpm: bulat(60 / halus.periode, 2), periode: bulat(halus.periode, 5), fase: bulat(halus.fase, 4) };
  hasil.ketukan = ketukan.map((k) => ({ detik: bulat(k.detik, 4), frame: frameDari(k.detik), dariOnset: k.dariOnset }));
  hasil.keyakinan = bulat(0.5 * ac.rasio + 0.5 * cakupan, 3);
  if (hasil.keyakinan < 0.4) peringatan.push(`keyakinan rendah (${hasil.keyakinan}): periodisitas lemah atau tempo berubah; periksa hasil sebelum memakainya.`);
  return hasil;
}

export async function ketukanDariBerkas(berkas, opsi = {}) {
  const x = await dekodeAudio(berkas);
  return analisisKetukan(x, opsi);
}


// ------------------------------------------------------- audit timeline (KP-122)
/** Ambang bawaan audit dalam milidetik (KP-122). */
export const AMBANG_MS_BAWAAN = 50;
const JENIS_TRACK_DIAUDIT = new Set(["video", "overlay", "teks"]);

/**
 * Validasi isi ketukan.json untuk audit; mengembalikan daftar detik ketukan (naik) atau melempar
 * Error. Ketukan kosong dianggap masukan tidak sah.
 */
export function detikKetukan(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.ketukan)) throw new Error("ketukan.json harus objek dengan larik `ketukan`");
  if (data.ketukan.length === 0) throw new Error("ketukan.json tidak memuat ketukan (larik `ketukan` kosong); tidak ada yang bisa diaudit");
  const d = data.ketukan.map((k, i) => {
    const v = k?.detik;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`ketukan.json: ketukan[${i}].detik bukan angka >= 0`);
    return v;
  });
  return d.slice().sort((a, b) => a - b);
}

/**
 * Batas yang diaudit: awal tiap butir di track video, overlay, dan teks (track `aktif:false`
 * dilewati). Butir bertransisi dicatat sebagai batas jenis `transisi` (awal jendela transisi =
 * awal butir), yang lain `butir`. Awal di frame 0 bukan potongan, jadi dihitung terpisah.
 * @returns {{batas: object[], awalTimeline: number}}
 */
export function ekstrakBatas(t) {
  const batas = [];
  let awalTimeline = 0;
  t.track.forEach((tr, ti) => {
    if (!JENIS_TRACK_DIAUDIT.has(tr.jenis) || tr.aktif === false) return;
    tr.butir.forEach((b, bi) => {
      if (b.mulai === 0) { awalTimeline++; return; }
      batas.push({ track: tr.id, butir: b.id, jenis: b.transisi ? "transisi" : "butir", frame: b.mulai, ti, bi });
    });
  });
  batas.sort((a, b) => a.frame - b.frame || a.ti - b.ti || a.bi - b.bi);
  return { batas, awalTimeline };
}

const bulat1 = (x) => Math.round(x * 10) / 10;

/** Ketukan terdekat (seri: yang lebih awal) terhadap detik; mengembalikan {indeks, detik}. */
function terdekat(detik, d) {
  let lo = 0, hi = d.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (d[mid] < detik) lo = mid + 1; else hi = mid; }
  let i = lo;
  if (i > 0 && Math.abs(d[i - 1] - detik) <= Math.abs(d[i] - detik)) i--;
  return { indeks: i, detik: d[i] };
}

/**
 * Audit batas timeline terhadap ketukan. Satuan: batas dalam frame bulat pada `proyek.fps`,
 * ketukan dalam detik; selisih ms = (frame / fps - detik) * 1000 (positif: batas jatuh SETELAH
 * ketukan). Satu frame = kuantisasi (1000/fps ms): batas terbaik yang bisa dicapai berjarak
 * paling jauh setengah frame dari ketukan, jadi ambang efektif = max(ambang, setengah frame).
 */
export function auditBatas(t, ketukanDetik, { ambangMs = AMBANG_MS_BAWAAN } = {}) {
  const fps = t.proyek.fps;
  const kuantisasiMs = 1000 / fps;
  const ambangEfektifMs = Math.max(ambangMs, kuantisasiMs / 2);
  const { batas, awalTimeline } = ekstrakBatas(t);
  const baris = batas.map((b) => {
    const detik = b.frame / fps;
    const k = terdekat(detik, ketukanDetik);
    const selisihMs = bulat1((detik - k.detik) * 1000);
    return {
      track: b.track, butir: b.butir, jenis: b.jenis, frame: b.frame, detik: Math.round(detik * 1e4) / 1e4,
      ketukan: { indeks: k.indeks, detik: k.detik, frame: Math.round(k.detik * fps) },
      selisihMs, dalamAmbang: Math.abs(detik - k.detik) * 1000 <= ambangEfektifMs + 1e-6,
      _ti: b.ti, _bi: b.bi,
    };
  });
  const maksMs = baris.reduce((m, r) => Math.max(m, Math.abs(r.selisihMs)), 0);
  return { fps, ambangMs, ambangEfektifMs: bulat1(ambangEfektifMs), kuantisasiMs: bulat1(kuantisasiMs), batas: baris, awalTimeline, melebihi: baris.filter((r) => !r.dalamAmbang).length, maksMs };
}

/** Geser awal satu butir sebanyak d frame (akhir butir tetap) pada salinan t; lihat docs. */
function geserAwal(t, ti, bi, d) {
  const tr = t.track[ti], b = tr.butir[bi];
  const mulaiLama = b.mulai;
  b.mulai += d;
  b.durasi -= d;
  if (b.jenis === "video") b.dari = (b.dari ?? 0) + d;
  if (b.transisi) b.transisi.durasi -= d;
  else {
    // potongan bersambung: akhir butir sebelumnya (yang berakhir tepat di awal lama) ikut bergerak
    const a = tr.butir.find((x) => x !== b && x.mulai + x.durasi === mulaiLama);
    if (a) a.durasi += d;
  }
}

/**
 * Rapatkan: untuk tiap batas yang berjarak > 0 frame dari frame ketukan terdekat tetapi dalam
 * ambang efektif, geser awal butir ke frame ketukan (akhir butir tetap, durasi total timeline
 * tidak berubah). Hasil WAJIB lolos `periksa(timelineBaru)` (fail-closed): bila gabungan semua
 * geseran ditolak, tiap geseran dicoba sendiri-sendiri dan yang ditolak dilewati dengan alasan.
 * Butir video ber-`waktu` (speed, reverse, freeze) tidak digeser karena `dari` tidak setara.
 * @param {(t: object) => Promise<{lolos: boolean, galat: object[]}>} periksa
 * @returns {{timeline: object|null, digeser: object[], dilewati: object[], galat: object[]}}
 */
export async function rapatkanTimeline(t, audit, periksa) {
  const fps = t.proyek.fps;
  const dilewati = [];
  const kandidat = [];
  for (const r of audit.batas) {
    const target = r.ketukan.frame;
    const d = target - r.frame;
    const selisihAbs = Math.abs(r.selisihMs);
    if (d === 0) continue;
    if (selisihAbs > audit.ambangEfektifMs + 1e-6) { dilewati.push({ butir: r.butir, alasan: "ketukan terdekat di luar ambang" }); continue; }
    const b = t.track[r._ti].butir[r._bi];
    if (b.jenis === "video" && b.waktu) { dilewati.push({ butir: r.butir, alasan: "butir video ber-`waktu` tidak digeser" }); continue; }
    kandidat.push({ ref: r, d, ti: r._ti, bi: r._bi, id: r.butir });
  }
  const terapkan = (daftar) => {
    const salinan = structuredClone(t);
    for (const k of daftar) geserAwal(salinan, k.ti, k.bi, k.d);
    return salinan;
  };
  const ringkas = (k) => ({ track: k.ref.track, butir: k.id, dariFrame: k.ref.frame, keFrame: k.ref.frame + k.d, geserFrame: k.d });
  let hasil = terapkan(kandidat);
  let v = await periksa(hasil);
  let diterima = kandidat;
  if (!v.lolos && kandidat.length > 1) {
    diterima = [];
    for (const k of kandidat) {
      const coba = terapkan([...diterima, k]);
      const r = await periksa(coba);
      if (r.lolos) diterima.push(k);
      else dilewati.push({ butir: k.id, alasan: `ditolak validator timeline: ${r.galat[0]?.pesan ?? "tidak sah"}` });
    }
    hasil = terapkan(diterima);
    v = await periksa(hasil);
  } else if (!v.lolos) {
    for (const k of kandidat) dilewati.push({ butir: k.id, alasan: `ditolak validator timeline: ${v.galat[0]?.pesan ?? "tidak sah"}` });
    diterima = [];
    hasil = terapkan([]);
    v = await periksa(hasil);
  }
  if (!v.lolos) return { timeline: null, digeser: [], dilewati, galat: v.galat };
  return { timeline: hasil, digeser: diterima.map(ringkas), dilewati, galat: [] };
}

// -------------------------------------------------------------------- CLI
function gagal(pesan, kode = 1) {
  console.error(`ketukan: ${pesan}`);
  process.exit(kode);
}

const PETUNJUK = `Pemakaian:
  bun scripts/ketukan.mjs <audio> [--fps 30] [--out ketukan.json]
Mendeteksi onset dan ketukan dari berkas audio lokal (ffmpeg wajib ada untuk dekode).
--fps N     frame per detik komposisi (bawaan 30; 0 < N <= 240); menentukan nilai "frame" di keluaran
--out F     berkas JSON keluaran (bawaan ketukan.json); folder tujuan dibuat bila belum ada
Keluaran JSON: versi, fps, durasi, tempo {bpm, periode, fase}, ketukan [{detik, frame, dariOnset}],
onset [{detik, frame, kekuatan}], keyakinan (0..1), peringatan [].
Kode keluar 0 berhasil (termasuk tanpa ketukan; lihat peringatan), 2 argumen tidak valid, 1 galat dekode.

Audit potongan timeline terhadap ketukan (tanpa audio):
  bun scripts/ketukan.mjs audit <timeline.json> <ketukan.json> [--ambang-ms ${AMBANG_MS_BAWAAN}] [--json] [--rapatkan --out F]
Melaporkan selisih awal tiap butir (track video, overlay, teks; awal transisi) terhadap ketukan terdekat.
--ambang-ms N  ambang selisih (ms, bawaan ${AMBANG_MS_BAWAAN}); batas efektifnya tidak di bawah setengah frame
--json         keluaran JSON
--rapatkan     tulis timeline dengan batas digeser ke ketukan terdekat dalam ambang (wajib --out;
               sumber tidak ditimpa; hasil divalidasi sebelum ditulis)
Kode keluar audit: 0 semua batas dalam ambang, 1 ada yang melebihi, 2 masukan tidak sah.`;

async function utamaDeteksi() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        fps: { type: "string", default: "30" },
        out: { type: "string", default: "ketukan.json" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    gagal(`${e.message}\n${PETUNJUK}`, 2);
  }
  const { values: o, positionals } = args;
  if (o.help) { console.log(PETUNJUK); return; }
  if (positionals.length !== 1) gagal(`harus tepat satu berkas audio.\n${PETUNJUK}`, 2);
  const fps = Number(o.fps);
  if (!Number.isFinite(fps) || fps <= 0 || fps > 240) gagal("--fps harus angka > 0 dan <= 240.", 2);
  const masukan = positionals[0];
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(masukan)) gagal(`"${masukan}" adalah URL; hanya berkas lokal yang diterima.`, 2);
  const berkas = resolve(masukan);
  if (!existsSync(berkas) || !statSync(berkas).isFile()) gagal(`berkas tidak ditemukan: ${masukan}`, 2);
  let hasil;
  try {
    hasil = await ketukanDariBerkas(berkas, { fps });
  } catch (e) {
    gagal(e.message, 1);
  }
  const keluar = resolve(o.out);
  mkdirSync(dirname(keluar), { recursive: true });
  writeFileSync(keluar, `${JSON.stringify(hasil, null, 2)}\n`);
  for (const w of hasil.peringatan) console.error(`peringatan: ${w}`);
  if (hasil.tempo) {
    console.log(`Tempo ${hasil.tempo.bpm} BPM, ${hasil.ketukan.length} ketukan, ${hasil.onset.length} onset, keyakinan ${hasil.keyakinan} -> ${o.out}`);
  } else {
    console.log(`Tidak ada tempo terdeteksi (${hasil.onset.length} onset) -> ${o.out}`);
  }
}

const GALAT_AUDIT = "ketukan audit";
class GalatMasukan extends Error {}

async function utamaAudit(argv) {
  let args;
  try {
    args = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        "ambang-ms": { type: "string", default: String(AMBANG_MS_BAWAAN) },
        json: { type: "boolean", default: false },
        rapatkan: { type: "boolean", default: false },
        out: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    gagal(`${GALAT_AUDIT}: ${e.message}\n${PETUNJUK}`, 2);
  }
  const { values: o, positionals: p } = args;
  if (o.help) { console.log(PETUNJUK); return 0; }
  try {
    if (p.length !== 2) throw new GalatMasukan(`audit menerima tepat dua berkas: <timeline.json> <ketukan.json>.\n${PETUNJUK}`);
    const ambang = Number(o["ambang-ms"]);
    if (!Number.isFinite(ambang) || ambang < 0 || ambang > 5000) throw new GalatMasukan("--ambang-ms harus angka 0..5000.");
    if (o.rapatkan && !o.out) throw new GalatMasukan("--rapatkan memerlukan --out <berkas> (sumber tidak pernah ditimpa).");
    if (o.out && !o.rapatkan) throw new GalatMasukan("--out hanya bermakna bersama --rapatkan.");
    const berkasTl = resolve(p[0]), berkasKt = resolve(p[1]);
    for (const [b, nama] of [[berkasTl, p[0]], [berkasKt, p[1]]]) {
      if (!existsSync(b) || !statSync(b).isFile()) throw new GalatMasukan(`berkas tidak ditemukan: ${nama}`);
    }
    const { validasiSkema, periksaTimeline, BATAS_BERKAS_BYTE } = await import("./timeline.mjs");
    if (statSync(berkasTl).size > BATAS_BERKAS_BYTE) throw new GalatMasukan(`${p[0]} melebihi batas ${BATAS_BERKAS_BYTE / 1e6} MB`);
    let t, kt;
    try { t = JSON.parse(readFileSync(berkasTl, "utf8")); } catch (e) { throw new GalatMasukan(`${p[0]} bukan JSON valid: ${e.message}`); }
    try { kt = JSON.parse(readFileSync(berkasKt, "utf8")); } catch (e) { throw new GalatMasukan(`${p[1]} bukan JSON valid: ${e.message}`); }
    const gs = validasiSkema(t);
    if (gs.length) throw new GalatMasukan(`${p[0]} tidak lolos skema timeline: ${gs[0].lok || "(akar)"}: ${gs[0].pesan}${gs.length > 1 ? ` (+${gs.length - 1} galat lagi; jalankan bun run timeline periksa)` : ""}`);
    let detik;
    try { detik = detikKetukan(kt); } catch (e) { throw new GalatMasukan(e.message); }

    const audit = auditBatas(t, detik, { ambangMs: ambang });
    let rapat = null, auditSesudah = null;
    if (o.rapatkan) {
      const keluar = resolve(o.out);
      let sama = keluar === berkasTl || keluar === berkasKt;
      try { sama ||= realpathSync(keluar) === realpathSync(berkasTl) || realpathSync(keluar) === realpathSync(berkasKt); } catch { /* keluaran belum ada */ }
      if (sama) throw new GalatMasukan("--out tidak boleh sama dengan berkas sumber (timeline.json atau ketukan.json); sumber tidak ditimpa.");
      const dir = dirname(berkasTl);
      const periksa = (tl) => periksaTimeline(tl, { dir });
      const asal = await periksa(t);
      if (!asal.lolos) throw new GalatMasukan(`${p[0]} tidak lolos validator timeline (${asal.galat[0].kode} ${asal.galat[0].lok}: ${asal.galat[0].pesan}); perbaiki dulu dengan bun run timeline periksa sebelum merapatkan.`);
      rapat = await rapatkanTimeline(t, audit, periksa);
      if (!rapat.timeline) throw new GalatMasukan(`hasil rapatkan tidak lolos validator timeline (${rapat.galat[0]?.pesan ?? "tidak sah"}); tidak ada berkas ditulis.`);
      auditSesudah = auditBatas(rapat.timeline, detik, { ambangMs: ambang });
      mkdirSync(dirname(keluar), { recursive: true });
      writeFileSync(keluar, `${JSON.stringify(rapat.timeline, null, 2)}\n`);
      rapat.keluar = o.out;
      rapat.catatan = dirname(keluar) === dir ? null : "berkas keluaran di folder lain: jalur `manifes.*` bersifat relatif ke folder timeline.json, salin atau sesuaikan manifest di sana.";
    }
    const akhir = auditSesudah ?? audit;
    const bersih = (a) => ({ ...a, batas: a.batas.map(({ _ti, _bi, ...r }) => r) });
    if (o.json) {
      const keluaranJson = { timeline: p[0], ketukan: p[1], ...bersih(audit), lolos: audit.melebihi === 0 };
      if (rapat) keluaranJson.rapatkan = { keluar: rapat.keluar, digeser: rapat.digeser, dilewati: rapat.dilewati, catatan: rapat.catatan, sesudah: bersih(auditSesudah), lolos: auditSesudah.melebihi === 0 };
      console.log(JSON.stringify(keluaranJson, null, 2));
    } else {
      cetakAudit(p[0], audit);
      if (rapat) {
        console.log(`\nRapatkan -> ${rapat.keluar}: ${rapat.digeser.length} batas digeser, ${rapat.dilewati.length} dilewati`);
        for (const d of rapat.digeser) console.log(`  geser ${d.butir} (${d.track}): frame ${d.dariFrame} -> ${d.keFrame} (${d.geserFrame > 0 ? "+" : ""}${d.geserFrame})`);
        for (const d of rapat.dilewati) console.log(`  lewati ${d.butir}: ${d.alasan}`);
        if (rapat.catatan) console.log(`  catatan: ${rapat.catatan}`);
        console.log("Audit ulang hasil:");
        cetakAudit(rapat.keluar, auditSesudah);
      }
    }
    return akhir.melebihi === 0 ? 0 : 1;
  } catch (e) {
    if (e instanceof GalatMasukan) { console.error(`${GALAT_AUDIT}: ${e.message}`); return 2; }
    throw e;
  }
}

function cetakAudit(nama, a) {
  console.log(`${nama}: ${a.batas.length} batas, ambang ${a.ambangMs} ms (efektif ${a.ambangEfektifMs} ms; 1 frame = ${a.kuantisasiMs} ms @ ${a.fps} fps)`);
  if (a.batas.length) {
    console.log("  frame  detik    jenis      butir (track)                       ketukan   selisih ms  status");
    for (const r of a.batas) {
      const sel = (r.selisihMs > 0 ? "+" : "") + r.selisihMs.toFixed(1);
      console.log(`  ${String(r.frame).padStart(5)}  ${r.detik.toFixed(3).padStart(7)}  ${r.jenis.padEnd(9)}  ${`${r.butir} (${r.track})`.padEnd(34)}  ${r.ketukan.detik.toFixed(3).padStart(7)}  ${sel.padStart(10)}  ${r.dalamAmbang ? "ok" : "MELEBIHI"}`);
    }
  }
  if (a.awalTimeline) console.log(`  (${a.awalTimeline} butir di frame 0 tidak diaudit: bukan potongan)`);
  console.log(a.melebihi === 0 ? `LOLOS: selisih maksimum ${a.maksMs} ms` : `GAGAL: ${a.melebihi} dari ${a.batas.length} batas melebihi ambang (selisih maksimum ${a.maksMs} ms)`);
}

async function utama() {
  const argv = process.argv.slice(2);
  if (argv[0] === "audit") {
    process.exit(await utamaAudit(argv.slice(1)));
  }
  await utamaDeteksi();
}

if (import.meta.main) await utama();
