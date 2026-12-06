#!/usr/bin/env bun
/**
 * uji-sfx.mjs — uji sintesis efek suara prosedural (scripts/sfx.js dan scripts/sfx.mjs).
 * Tanpa ffmpeg, jaringan, atau aset: semua bunyi dibangkitkan dari rumus.
 *
 * Yang diuji: determinisme byte (sha256 dua jalan, seed sama) dan sensitivitas seed untuk
 * jenis berbasis derau; header dan panjang WAV; onset tepat di round(frame / fps * 48000)
 * (dibandingkan dengan render yang sama di awal, hening sebelum onset); puncak campuran
 * <= -1 dBFS; fail-closed (jenis tak dikenal, frame negatif, kunci asing) dengan kode keluar
 * 2; kewajaran spektrum (centroid whoosh dan kertas lebih tinggi dari thump). Mutu bunyi
 * (enak atau tidak didengar) bersifat subjektif dan TIDAK diuji (docs/sfx.md).
 * Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-sfx.mjs
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UKURAN_BLOK, campur, JENIS, mulberry32, renderSfx, SfxError, SR, sintesis, validasiSfx } from "./sfx.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(akar, "scripts", "sfx.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-sfx-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
const sha = (b) => createHash("sha256").update(b).digest("hex");
function jalankan(...arg) {
  const p = Bun.spawnSync([process.execPath, cli, ...arg], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  return { kode: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}
/** Baca WAV 16-bit stereo hasil CLI menjadi { kiri, kanan }. */
function bacaWav(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = (b.length - 44) / 4;
  const kiri = new Int16Array(n), kanan = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    kiri[i] = v.getInt16(44 + i * 4, true);
    kanan[i] = v.getInt16(46 + i * 4, true);
  }
  return { kiri, kanan, v };
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, k = 0; i < n; i++) {
    let bit = n >> 1;
    for (; k & bit; bit >>= 1) k ^= bit;
    k ^= bit;
    if (i < k) { [re[i], re[k]] = [re[k], re[i]]; [im[i], im[k]] = [im[k], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const w = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(w * k), s = Math.sin(w * k);
        const a = i + k, b = a + len / 2;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}
/** Centroid spektrum (Hz) dari sinyal mono: jendela Hann, FFT 2^15 (nol di ujung). */
function centroid(x) {
  const N = 1 << 15;
  const re = new Float64Array(N), im = new Float64Array(N);
  const m = Math.min(x.length, N);
  for (let i = 0; i < m; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (m - 1)));
  fft(re, im);
  let a = 0, b = 0;
  for (let k = 1; k < N / 2; k++) {
    const mag = Math.hypot(re[k], im[k]);
    a += ((k * SR) / N) * mag;
    b += mag;
  }
  return a / b;
}

const hasil = [];
async function uji(nama, fn) {
  try {
    await fn();
    hasil.push([nama, true]);
    console.log(`ok   ${nama}`);
  } catch (e) {
    hasil.push([nama, false]);
    console.log(`GAGAL ${nama}\n     ${e.message}`);
  }
}

const SEMUA = Object.keys(JENIS);
const rencanaCampur = {
  fps: 30,
  durasi: 3,
  efek: [
    { frame: 0, jenis: "klik", gainDb: -3, pan: -0.5, seed: 3 },
    { frame: 12, jenis: "pop", nada: 1.2 },
    { detik: 0.5, jenis: "whoosh", pan: 0.7, seed: 9 },
    { frame: 30, jenis: "thump", gainDb: 2 },
    { frame: 36, jenis: "ding", nada: 0.8, durasi: 1.2 },
    { frame: 45, jenis: "kertas" },
    { frame: 60, jenis: "ketik", durasi: 0.8, seed: 77 },
  ],
};

try {
  await uji("PRNG mulberry32: seed sama urutan sama, seed beda urutan beda", () => {
    const a = mulberry32(5), b = mulberry32(5), c = mulberry32(6);
    const A = [a(), a(), a()], B = [b(), b(), b()], C = [c(), c(), c()];
    tegas(A.every((x, i) => x === B[i] && x >= 0 && x < 1), "urutan seed sama harus identik dalam [0,1)");
    tegas(A.some((x, i) => x !== C[i]), "seed berbeda harus menghasilkan urutan berbeda");
  });

  await uji("tujuh jenis tersedia dan menghasilkan sinyal hingga, tidak senyap, puncak 1", () => {
    tegas(SEMUA.join() === "klik,pop,whoosh,thump,ding,kertas,ketik", `jenis: ${SEMUA}`);
    for (const k of SEMUA) {
      const x = sintesis(k, { seed: 1 });
      tegas(x.length === Math.round(JENIS[k].durasi * SR), `${k}: panjang`);
      let p = 0;
      for (const v of x) { tegas(Number.isFinite(v), `${k}: nilai tak hingga`); p = Math.max(p, Math.abs(v)); }
      tegas(Math.abs(p - 1) < 1e-9, `${k}: puncak ${p}`);
    }
  });

  await uji("determinisme: sha256 WAV sama pada dua jalan (modul dan CLI)", () => {
    const a = renderSfx(rencanaCampur).wav, b = renderSfx(structuredClone(rencanaCampur)).wav;
    tegas(sha(a) === sha(b), "dua render modul berbeda");
    writeFileSync(j("campur.json"), JSON.stringify(rencanaCampur));
    for (const nama of ["a.wav", "b.wav"]) {
      const r = jalankan(j("campur.json"), "--out", j(nama));
      tegas(r.kode === 0, `CLI gagal: ${r.err}`);
    }
    const ha = sha(readFileSync(j("a.wav"))), hb = sha(readFileSync(j("b.wav")));
    tegas(ha === hb, "dua jalan CLI berbeda");
    tegas(ha === sha(a), "CLI dan modul harus byte-identik");
  });

  await uji("byte-identik mundur: sha256 WAV rencana sah sama dengan keluaran akumulator padat lama", () => {
    tegas(sha(renderSfx(rencanaCampur).wav) === "028ed06fd793b766bea7cdcccf298e92659107bfa2c3ae6f72f0fc0a1c34eb12", "rencana campuran berubah");
    // Efek melintasi batas blok akumulasi jarang (65536 sampel) dan saling menumpuk.
    const lintas = { efek: [{ detik: 1.2, jenis: "whoosh", seed: 4, gainDb: 6 }, { detik: 1.3, jenis: "thump", pan: -0.8 }, { detik: 2.5, jenis: "ding", durasi: 3, nada: 0.9 }, { detik: 2.9, jenis: "kertas", pan: 0.4, seed: 7 }] };
    tegas(Math.round(1.2 * SR) < UKURAN_BLOK * 1 && Math.round(1.2 * SR) + Math.round(0.6 * SR) > UKURAN_BLOK, "fixture harus melintasi batas blok");
    tegas(sha(renderSfx(lintas).wav) === "2ba26484cfcbf4c4c857313eace773f0801496e565d5393167160e37ad218eb1", "rencana lintas blok berubah");
  });

  await uji("keluaran lebih dari 120 detik: WAV benar, onset tepat, hening di antara, sha256 sama pada modul dan CLI", () => {
    const rencana = { durasi: 130, efek: [{ detik: 0, jenis: "klik" }, { detik: 125.25, jenis: "ding", durasi: 0.5 }] };
    const a = renderSfx(rencana).wav, b = renderSfx(structuredClone(rencana)).wav;
    tegas(sha(a) === sha(b), "dua render modul berbeda");
    const g = bacaWav(a);
    tegas(g.kiri.length === 130 * SR, `panjang ${g.kiri.length}`);
    tegas(g.v.getUint32(40, true) === 130 * SR * 4 && g.v.getUint32(4, true) === 36 + 130 * SR * 4, "header WAV");
    const onset = Math.round(125.25 * SR);
    let sebelum = 0, sesudah = 0, tengah = 0;
    for (let i = 0; i < g.kiri.length; i++) {
      const m = Math.abs(g.kiri[i]) + Math.abs(g.kanan[i]);
      if (i < onset && i >= Math.round(0.03 * SR)) tengah += m;
      if (i < onset) sebelum += m; else sesudah += m;
    }
    tegas(tengah === 0, "harus hening antara dua efek");
    tegas(sebelum > 0 && sesudah > 0, "kedua efek harus terdengar");
    let pertama = -1;
    for (let i = onset; i < g.kiri.length; i++) if (g.kiri[i] !== 0) { pertama = i; break; }
    tegas(pertama >= onset && pertama < onset + 200, `onset efek kedua di ${pertama}`);
    writeFileSync(j("panjang.json"), JSON.stringify(rencana));
    const r = jalankan(j("panjang.json"), "--out", j("panjang.wav"));
    tegas(r.kode === 0, `CLI gagal: ${r.err}`);
    tegas(sha(readFileSync(j("panjang.wav"))) === sha(a), "CLI dan modul harus byte-identik");
  });

  await uji("batas 3600 detik: durasi atau akhir efek lebih panjang ditolak sebelum alokasi dan sebelum berkas dibuat", () => {
    const buruk = [{ durasi: 3601, efek: [{ detik: 0, jenis: "klik" }] }, { efek: [{ detik: 3600, jenis: "klik" }] }, { efek: [{ detik: 1e9, jenis: "klik" }] }];
    for (const d of buruk) {
      let galat = null;
      try { renderSfx(d); } catch (e) { galat = e; }
      tegas(galat instanceof SfxError, `harus ditolak: ${JSON.stringify(d)}`);
    }
    for (const [i, d] of buruk.entries()) {
      writeFileSync(j(`lewat-${i}.json`), JSON.stringify(d));
      const r = jalankan(j(`lewat-${i}.json`), "--out", j(`lewat-${i}.wav`));
      tegas(r.kode === 2, `lewat-${i}: kode ${r.kode}`);
      tegas(!Bun.file(j(`lewat-${i}.wav`)).size, `lewat-${i}: berkas tidak boleh dibuat`);
    }
    tegas(validasiSfx({ durasi: 3600, efek: [{ detik: 3599, jenis: "klik" }] }).total === 3600 * SR, "3600 detik tepat sah");
  });

  await uji("seed berbeda -> berkas berbeda untuk jenis derau; jenis tonal tidak bergantung seed", () => {
    for (const k of SEMUA) {
      const a = sha(renderSfx({ efek: [{ detik: 0, jenis: k, seed: 1 }] }).wav);
      const b = sha(renderSfx({ efek: [{ detik: 0, jenis: k, seed: 2 }] }).wav);
      if (JENIS[k].derau) tegas(a !== b, `${k}: seed berbeda harus menghasilkan berkas berbeda`);
      else tegas(a === b, `${k}: jenis tonal harus sama untuk seed berbeda`);
    }
  });

  await uji("header WAV kanonik 44 byte, PCM stereo 48 kHz 16 bit, tanpa metadata waktu", () => {
    const { wav } = renderSfx(rencanaCampur);
    const { v } = bacaWav(wav);
    const t = (o) => String.fromCharCode(...wav.slice(o, o + 4));
    tegas(t(0) === "RIFF" && t(8) === "WAVE" && t(12) === "fmt " && t(36) === "data", "tag chunk");
    tegas(v.getUint16(20, true) === 1 && v.getUint16(22, true) === 2, "PCM stereo");
    tegas(v.getUint32(24, true) === 48000 && v.getUint32(28, true) === 192000 && v.getUint16(32, true) === 4 && v.getUint16(34, true) === 16, "laju/blok/bit");
    tegas(v.getUint32(40, true) === wav.length - 44 && v.getUint32(4, true) === wav.length - 8, "ukuran chunk");
  });

  await uji("panjang sampel tepat: durasi eksplisit dan turunan dari efek terakhir", () => {
    const a = bacaWav(renderSfx(rencanaCampur).wav);
    tegas(a.kiri.length === 3 * SR, `durasi eksplisit: ${a.kiri.length}`);
    const b = bacaWav(renderSfx({ fps: 30, efek: [{ frame: 15, jenis: "ding", durasi: 0.7 }, { frame: 3, jenis: "klik" }] }).wav);
    tegas(b.kiri.length === Math.round(0.5 * SR) + Math.round(0.7 * SR), `turunan: ${b.kiri.length}`);
  });

  await uji("onset tiap efek tepat di round(frame / fps * 48000) (1 sampel) dan hening sebelumnya", () => {
    for (const [fps, frame, jenis] of [[30, 7, "klik"], [24, 5, "pop"], [29.97, 100, "thump"], [60, 1, "kertas"], [25, 13, "ding"]]) {
      const ref = bacaWav(renderSfx({ efek: [{ detik: 0, jenis, seed: 4 }] }).wav);
      const g = bacaWav(renderSfx({ fps, efek: [{ frame, jenis, seed: 4 }] }).wav);
      const awal = Math.round((frame / fps) * SR);
      tegas(g.kiri.length === awal + ref.kiri.length, `${jenis}: panjang ${g.kiri.length}`);
      for (let i = 0; i < awal; i++) tegas(g.kiri[i] === 0 && g.kanan[i] === 0, `${jenis}: tidak hening sebelum onset (sampel ${i})`);
      let sama = true;
      for (let i = 0; i < ref.kiri.length && sama; i++) sama = g.kiri[awal + i] === ref.kiri[i] && g.kanan[awal + i] === ref.kanan[i];
      tegas(sama, `${jenis}: isi tidak sama dengan render di awal (onset ${awal})`);
    }
    // detik: onset = round(detik * 48000)
    const g = bacaWav(renderSfx({ efek: [{ detik: 0.123456, jenis: "klik" }] }).wav);
    tegas(g.kiri.length === Math.round(0.123456 * SR) + Math.round(0.03 * SR), "onset detik");
  });

  await uji("puncak campuran paling tinggi -1 dBFS (campuran keras bertumpuk) dan tidak diperkecil bila sudah pelan", () => {
    const keras = { fps: 30, efek: [] };
    for (let i = 0; i < 12; i++) keras.efek.push({ frame: i, jenis: SEMUA[i % 7], gainDb: 12, seed: i });
    const r = campur(validasiSfx(keras));
    let p = 0;
    for (let i = 0; i < r.kiri.length; i++) p = Math.max(p, Math.abs(r.kiri[i]), Math.abs(r.kanan[i]));
    const db = 20 * Math.log10(p / 32768);
    tegas(db <= -1 + 1e-9, `puncak ${db.toFixed(3)} dBFS`);
    tegas(db > -1.2, `campuran keras harus mendekati -1 dBFS, dapat ${db.toFixed(3)}`);
    const pelan = campur(validasiSfx({ efek: [{ detik: 0, jenis: "ding", gainDb: -40 }] }));
    let q = 0;
    for (const v of pelan.kiri) q = Math.max(q, Math.abs(v));
    tegas(q > 0 && 20 * Math.log10(q / 32768) < -30, "efek pelan tidak boleh dinaikkan");
    const kanan = validasiSfx({ efek: [{ detik: 0, jenis: "pop", pan: 1 }] });
    const k = campur(kanan);
    tegas(k.kiri.every((x) => Math.abs(x) <= 1) && k.kanan.some((x) => Math.abs(x) > 1000), "pan penuh kanan");
  });

  await uji("kewajaran spektrum: centroid whoosh dan kertas lebih tinggi dari thump", () => {
    const c = Object.fromEntries(["whoosh", "kertas", "thump", "ding"].map((k) => [k, centroid(sintesis(k, { seed: 1 }))]));
    tegas(c.whoosh > c.thump * 3, `whoosh ${c.whoosh.toFixed(0)} Hz vs thump ${c.thump.toFixed(0)} Hz`);
    tegas(c.kertas > c.thump * 3, `kertas ${c.kertas.toFixed(0)} Hz vs thump ${c.thump.toFixed(0)} Hz`);
    tegas(c.thump < 400, `thump harus rendah, dapat ${c.thump.toFixed(0)} Hz`);
    tegas(c.ding > c.thump, "ding lebih tinggi dari thump");
    const rendah = centroid(sintesis("ding", { nada: 0.5 })), tinggi = centroid(sintesis("ding", { nada: 2 }));
    tegas(tinggi > rendah * 2, "parameter nada menaikkan spektrum");
  });

  await uji("fail-closed: skema tidak valid melempar SfxError dan CLI keluar 2", () => {
    const buruk = [
      [{ efek: [{ detik: 0, jenis: "meong" }] }, "jenis tidak dikenal"],
      [{ fps: 30, efek: [{ frame: -1, jenis: "klik" }] }, "frame"],
      [{ fps: 30, efek: [{ frame: 1.5, jenis: "klik" }] }, "frame"],
      [{ efek: [{ frame: 1, jenis: "klik" }] }, "fps"],
      [{ fps: 30, efek: [{ frame: 1, detik: 1, jenis: "klik" }] }, "tepat satu"],
      [{ fps: 30, efek: [{ jenis: "klik" }] }, "tepat satu"],
      [{ efek: [{ detik: 0, jenis: "klik", gainDb: 40 }] }, "gainDb"],
      [{ efek: [{ detik: 0, jenis: "klik", pan: 2 }] }, "pan"],
      [{ efek: [{ detik: 0, jenis: "klik", nada: 0 }] }, "nada"],
      [{ efek: [{ detik: 0, jenis: "klik", seed: 1.5 }] }, "seed"],
      [{ efek: [{ detik: 0, jenis: "klik", warna: "biru" }] }, "kunci tidak dikenal"],
      [{ efek: [], x: 1 }, "kunci tidak dikenal"],
      [{ efek: [] }, "efek"],
      [{ durasi: 1, efek: [{ detik: 2, jenis: "klik" }] }, "di luar durasi"],
      [{ efek: [{ detik: 3601, jenis: "klik" }] }, "melebihi"],
      [{ durasi: 3601, efek: [{ detik: 0, jenis: "klik" }] }, "durasi harus"],
      [[], "objek"],
    ];
    for (const [d, kata] of buruk) {
      let galat = null;
      try { validasiSfx(d); } catch (e) { galat = e; }
      tegas(galat instanceof SfxError && galat.message.includes(kata), `harus ditolak dengan "${kata}": ${JSON.stringify(d)} -> ${galat?.message}`);
    }
    writeFileSync(j("jenis-buruk.json"), JSON.stringify(buruk[0][0]));
    writeFileSync(j("frame-negatif.json"), JSON.stringify(buruk[1][0]));
    writeFileSync(j("rusak.json"), "{bukan json");
    for (const nama of ["jenis-buruk.json", "frame-negatif.json", "rusak.json"]) {
      const r = jalankan(j(nama), "--out", j("tak-boleh.wav"));
      tegas(r.kode === 2, `${nama}: kode ${r.kode}`);
    }
    tegas(jalankan("contoh", "--jenis", "meong", "--out", j("tak-boleh.wav")).kode === 2, "contoh jenis tak dikenal");
    tegas(jalankan("contoh", "--out", j("tak-boleh.wav")).kode === 2, "contoh tanpa --jenis");
    tegas(jalankan("tidak-ada.json", "--out", j("tak-boleh.wav")).kode === 2, "berkas tak ada");
    tegas(jalankan(j("campur.json")).kode === 2, "tanpa --out");
    tegas(jalankan(j("campur.json"), "--out", j("tak-boleh.wav"), "--pelan").kode === 2, "flag asing");
    tegas(!Bun.file(j("tak-boleh.wav")).size, "berkas keluaran tidak boleh dibuat saat masukan tidak valid");
  });

  await uji("CLI contoh: satu jenis ke WAV, parameter nada/durasi/gain-db/seed berlaku", () => {
    const r = jalankan("contoh", "--jenis", "ketik", "--durasi", "0.3", "--nada", "1.5", "--gain-db=-6", "--seed", "11", "--out", j("sub", "ketik.wav"));
    tegas(r.kode === 0, `kode ${r.kode}: ${r.err}`);
    const g = bacaWav(readFileSync(j("sub", "ketik.wav")));
    tegas(g.kiri.length === Math.round(0.3 * SR), `panjang ${g.kiri.length}`);
    const ref = renderSfx({ efek: [{ detik: 0, jenis: "ketik", durasi: 0.3, nada: 1.5, gainDb: -6, seed: 11 }] }).wav;
    tegas(sha(readFileSync(j("sub", "ketik.wav"))) === sha(ref), "CLI contoh harus sama dengan modul");
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const gagal = hasil.filter(([, ok]) => !ok).length;
console.log(`\nuji-sfx: ${hasil.length - gagal}/${hasil.length} lolos`);
process.exit(gagal ? 1 : 0);
