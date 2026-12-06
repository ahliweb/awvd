#!/usr/bin/env bun
/**
 * uji-analisis-audio.mjs — uji analisis audio per frame (scripts/analisis-audio.mjs) dan helper
 * komposisi (scripts/analisis-audio.js). Sinyal uji dibangkitkan dalam JavaScript (WAV int16
 * 44100 Hz: sinus 1 kHz berlevel bertingkat dengan senyap sisipan 1,5 detik) lalu didekode dan
 * di-resample ffmpeg seperti masukan nyata. Tanpa berkas audio, model, jaringan, atau aset
 * pihak ketiga.
 *
 * Yang diuji: pita dominan memuat 1 kHz; level RMS bertingkat (permil dan dB x 10) sesuai
 * teori; senyap sisipan 1,5 detik dengan batas dalam 1 frame (30 dan 60 fps); JSON byte-identik
 * dua kali jalan (fungsi dan CLI); sinus 100 Hz dan 5 kHz jatuh di pita yang benar; semua nilai
 * bilangan bulat; helper murni (tanpa API nondeterministik); fail-closed CLI.
 * Musik nyata tidak diuji (docs/analisis-audio.md#batasan). Exit 0 bila lolos, 1 bila gagal.
 *
 *   bun scripts/uji-analisis-audio.mjs
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { analisisDariBerkas, PARAMETER_ANALISIS, tepiPitaHz } from "./analisis-audio.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(akar, "scripts", "analisis-audio.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-analisis-audio-"));
const j = (...p) => join(tmp, ...p);

globalThis.window = { location: { search: "" } };
await import(pathToFileURL(join(akar, "scripts", "analisis-audio.js")).href);
const A = globalThis.window.AnalisisAudio;

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
function dekat(nilai, harapan, toleransi, nama) {
  tegas(Math.abs(nilai - harapan) <= toleransi, `${nama}: ${nilai} (harapan ${harapan} +-${toleransi})`);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}

/** WAV mono int16; segmen: [{detik, amp, frek}] (amp 0 = senyap). */
function tulisWav(berkas, segmen, sr = 44100) {
  const n = segmen.reduce((a, s) => a + Math.round(s.detik * sr), 0);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  let i = 0;
  for (const s of segmen) {
    const m = Math.round(s.detik * sr);
    for (let k = 0; k < m; k++, i++) {
      const v = s.amp ? s.amp * Math.sin((2 * Math.PI * (s.frek ?? 1000) * k) / sr) : 0;
      buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
    }
  }
  writeFileSync(berkas, buf);
}

const hasil = [];
async function uji(nama, fn) {
  try {
    await fn();
    hasil.push([nama, true]);
    console.log(`lolos  ${nama}`);
  } catch (e) {
    hasil.push([nama, false]);
    console.error(`GAGAL  ${nama}: ${e.message}`);
  }
}

// Tata letak sinyal utama (detik): 0-1 amp 0,5; 1-2 amp 0,25; 2-3,5 senyap; 3,5-4,5 amp 0,1; 4,5-5 amp 0,5.
const segmenUtama = [
  { detik: 1, amp: 0.5 }, { detik: 1, amp: 0.25 }, { detik: 1.5, amp: 0 }, { detik: 1, amp: 0.1 }, { detik: 0.5, amp: 0.5 },
];
const wav = j("bertingkat.wav");
tulisWav(wav, segmenUtama);

try {
  const d30 = await analisisDariBerkas(wav, { fps: 30 });

  await uji("(a) bentuk keluaran: jumlah frame, 8 pita, tepi 40..10000 Hz, semua bilangan bulat", () => {
    tegas(d30.jumlahFrame === 150, `jumlahFrame ${d30.jumlahFrame}`);
    tegas(d30.jumlahPita === 8 && d30.pita.length === 150 && d30.pita.every((r) => r.length === 8), "bentuk pita");
    tegas(d30.tepiHz.length === 9 && d30.tepiHz[0] === 40 && d30.tepiHz[8] === 10000, `tepiHz ${d30.tepiHz}`);
    const semua = [...d30.rms, ...d30.db, ...d30.pita.flat(), ...d30.senyap.flatMap((s) => [s.awal, s.akhir, s.awalMs, s.akhirMs])];
    tegas(semua.every((v) => Number.isInteger(v)), "ada nilai bukan bilangan bulat");
    tegas(d30.sumber === "bertingkat.wav" && d30.durasiMs === 5000, "sumber atau durasi");
  });

  await uji("(b) 1 kHz: pita dominan memuat 1 kHz di semua frame berbunyi (bukan senyap)", () => {
    const tepi = tepiPitaHz(8);
    const harapan = tepi.findIndex((h, i) => i < 8 && h <= 1000 && 1000 < tepi[i + 1]);
    tegas(harapan === 4, `pita yang memuat 1 kHz = ${harapan}`);
    for (const f of [5, 20, 35, 50, 107, 120, 135, 145]) {
      const r = d30.pita[f];
      const maks = r.indexOf(Math.max(...r));
      tegas(maks === harapan, `frame ${f}: dominan pita ${maks}, harapan ${harapan}`);
      const kedua = Math.max(...r.filter((_, i) => i !== maks));
      tegas(r[maks] - kedua >= 200, `frame ${f}: selisih ke pita kedua hanya ${r[maks] - kedua} dB x 10`);
    }
  });

  await uji("(c) level RMS bertingkat sesuai teori (sinus amp A: RMS = A/sqrt2)", () => {
    for (const [f, amp] of [[10, 0.5], [20, 0.5], [40, 0.25], [50, 0.25], [110, 0.1], [125, 0.1], [140, 0.5]]) {
      const rms = amp / Math.SQRT2;
      dekat(d30.rms[f], Math.round(1000 * rms), 4, `rms permil frame ${f}`);
      dekat(d30.db[f], Math.round(200 * Math.log10(rms)), 3, `db x 10 frame ${f}`);
      // energi pita 1 kHz kira-kira sama dengan energi total (seluruh tenaga di satu pita)
      dekat(d30.pita[f][4], d30.db[f], 15, `pita 4 vs total frame ${f}`);
    }
    tegas(d30.rms[10] > d30.rms[40] && d30.rms[40] > d30.rms[110], "level tidak menurun berurutan");
  });

  await uji("(d) senyap sisipan 1,5 detik terdeteksi dengan batas dalam 1 frame (30 fps)", () => {
    tegas(d30.senyap.length === 1, `jumlah interval senyap ${d30.senyap.length}`);
    const s = d30.senyap[0];
    dekat(s.awal, 60, 1, "awal senyap");
    dekat(s.akhir, 105, 1, "akhir senyap");
    dekat(s.awalMs, 2000, 40, "awalMs");
    dekat(s.akhirMs, 3500, 40, "akhirMs");
  });

  await uji("(e) senyap sisipan juga benar pada 60 fps dan pita 12", async () => {
    const d = await analisisDariBerkas(wav, { fps: 60, jumlahPita: 12 });
    tegas(d.jumlahFrame === 300 && d.pita[0].length === 12, "bentuk");
    tegas(d.senyap.length === 1, `jumlah interval ${d.senyap.length}`);
    dekat(d.senyap[0].awal, 120, 1, "awal senyap 60 fps");
    dekat(d.senyap[0].akhir, 210, 1, "akhir senyap 60 fps");
  });

  await uji("(f) ambang dan durasi minimum: senyap pendek diabaikan, ambang menangkap level rendah", async () => {
    const a = await analisisDariBerkas(wav, { fps: 30, senyapMinMs: 2000 });
    tegas(a.senyap.length === 0, "senyap 1,5 detik seharusnya diabaikan oleh minimum 2000 ms");
    // ambang -20 dB: sinus amp 0,1 (RMS -23 dB) ikut dianggap senyap dan menyambung dengan senyap sisipan;
    // sinus amp 0,25 (RMS -15 dB) tetap berbunyi
    const b = await analisisDariBerkas(wav, { fps: 30, ambangSenyapDb10: -200 });
    tegas(b.senyap.length === 1, `jumlah interval ${b.senyap.length}: ${JSON.stringify(b.senyap)}`);
    dekat(b.senyap[0].awal, 60, 1, "awal");
    dekat(b.senyap[0].akhir, 135, 1, "akhir");
  });

  await uji("(g) determinisme: dua analisis fungsi identik; CLI dua kali byte-identik dan sama dengan fungsi", async () => {
    const lagi = await analisisDariBerkas(wav, { fps: 30 });
    tegas(JSON.stringify(lagi) === JSON.stringify(d30), "dua analisis berbeda");
    const o1 = j("a1.json"), o2 = j("a2.json");
    for (const o of [o1, o2]) {
      const r = await jalankan(["bun", cli, wav, "--fps", "30", "--out", o]);
      tegas(r.kode === 0, `CLI kode ${r.kode}: ${r.err}`);
    }
    const b1 = readFileSync(o1), b2 = readFileSync(o2);
    tegas(Buffer.compare(b1, b2) === 0, "JSON CLI tidak byte-identik");
    tegas(JSON.stringify(JSON.parse(b1.toString())) === JSON.stringify(d30), "CLI beda dengan fungsi");
    // pembangkitan sinyal ulang juga identik
    const wav2 = j("bertingkat2.wav");
    tulisWav(wav2, segmenUtama);
    const o3 = j("a3.json");
    await jalankan(["bun", cli, wav2, "--fps", "30", "--out", o3]);
    const k3 = JSON.parse(readFileSync(o3, "utf8")); const k1 = JSON.parse(b1.toString());
    k3.sumber = k1.sumber;
    tegas(JSON.stringify(k3) === JSON.stringify(k1), "pembangkitan ulang berbeda");
  });

  await uji("(h) nada rendah dan tinggi jatuh di pita yang benar (100 Hz, 5 kHz)", async () => {
    const tepi = tepiPitaHz(8);
    const indeks = (hz) => tepi.findIndex((h, i) => i < 8 && h <= hz && hz < tepi[i + 1]);
    for (const frek of [100, 5000]) {
      const b = j(`nada-${frek}.wav`);
      tulisWav(b, [{ detik: 1, amp: 0.5, frek }]);
      const d = await analisisDariBerkas(b, { fps: 30 });
      const r = d.pita[15];
      tegas(r.indexOf(Math.max(...r)) === indeks(frek), `${frek} Hz: dominan pita ${r.indexOf(Math.max(...r))}, harapan ${indeks(frek)}`);
    }
  });

  await uji("(i) helper level/desibel/senyap/halus", () => {
    tegas(A.level(d30, 10) > A.level(d30, 40) && A.level(d30, 40) > A.level(d30, 110), "level tidak bertingkat");
    tegas(A.level(d30, 80) === 0, `level di senyap ${A.level(d30, 80)}`);
    tegas(A.level(d30, 10, 4) > A.level(d30, 10, 0), "pita 4 harus lebih kuat dari pita 0 pada 1 kHz");
    tegas(A.desibel(d30, 10) === d30.db[10] && A.desibel(d30, 10, 4) === d30.pita[10][4], "desibel mentah");
    tegas(A.level(d30, -1) === 0 && A.level(d30, 9999) === 0 && A.desibel(d30, 9999) === d30.lantaiDb10, "di luar rentang");
    const s = A.senyap(d30, 80);
    tegas(s && s.indeks === 0 && s.awal === d30.senyap[0].awal && s.akhir === d30.senyap[0].akhir, "senyap(80)");
    tegas(A.senyap(d30, 10) === null && A.senyap(d30, 9999) === null, "senyap di luar interval");
    tegas(A.senyap(d30, d30.senyap[0].akhir) === null && A.senyap(d30, d30.senyap[0].akhir - 1) !== null, "akhir eksklusif");
    // halus: pada plato sama dengan nilai asli; menyeberang batas = rata-rata; jendela 1 = level
    tegas(A.halus(d30, 20, { jendela: 5 }) === A.level(d30, 20), "halus di plato");
    tegas(A.halus(d30, 40, { jendela: 1 }) === A.level(d30, 40), "jendela 1");
    const lompat = A.halus(d30, 30, { jendela: 5 }); // batas 0,5 -> 0,25 di frame 30
    tegas(lompat <= A.level(d30, 29) && lompat >= A.level(d30, 31), `halus di lompatan turun: ${lompat}`);
    tegas(A.halus(d30, 0, { jendela: 5 }) > 0 && A.halus(d30, 149, { jendela: 7, pita: 4 }) > 0, "tepi dijepit");
    tegas(A.halus(d30, 9999) === 0, "halus di luar rentang");
  });

  await uji("(j) helper murni: galat argumen, tanpa API nondeterministik, data tidak diubah", () => {
    const sumber = readFileSync(join(akar, "scripts", "analisis-audio.js"), "utf8");
    for (const larang of ["Math.random", "Date.now", "new Date", "setTimeout", "setInterval", "requestAnimationFrame", "document.", "performance.now"]) {
      tegas(!sumber.includes(larang), `analisis-audio.js memuat ${larang}`);
    }
    const beku = JSON.stringify(d30);
    A.level(d30, 3); A.halus(d30, 3, { jendela: 9 }); A.senyap(d30, 3);
    tegas(JSON.stringify(d30) === beku, "data berubah");
    for (const f of [() => A.level({}, 0), () => A.level(d30, 0, 8), () => A.level(d30, 0, -1), () => A.halus(d30, 0, { jendela: 0 }), () => A.halus(d30, 0, { pita: 99 }), () => A.senyap(null, 0)]) {
      let galat = false;
      try { f(); } catch { galat = true; }
      tegas(galat, "seharusnya galat");
    }
  });

  await uji("(k) CLI fail-closed: berkas hilang, argumen tidak sah, audio rusak (kode keluar)", async () => {
    const o = j("x.json");
    tegas((await jalankan(["bun", cli, j("tidak-ada.wav"), "--out", o])).kode === 2, "berkas hilang harus kode 2");
    tegas((await jalankan(["bun", cli])).kode === 2, "tanpa argumen harus kode 2");
    for (const arg of [["--fps", "0"], ["--fps", "999"], ["--fps", "abc"], ["--pita", "0"], ["--pita", "99"], ["--pita", "2.5"], ["--ambang-db", "5"], ["--ambang-db", "-200"], ["--senyap-min-ms", "-1"]]) {
      const r = await jalankan(["bun", cli, wav, "--out", o, ...arg]);
      tegas(r.kode === 2, `${arg.join(" ")} harus kode 2 (dapat ${r.kode})`);
    }
    const rusak = j("rusak.wav");
    writeFileSync(rusak, "bukan audio sama sekali");
    const r = await jalankan(["bun", cli, rusak, "--out", o]);
    tegas(r.kode === 1, `audio rusak harus kode 1 (dapat ${r.kode})`);
    tegas(PARAMETER_ANALISIS.sampleRate === 22050, "parameter");
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const gagal = hasil.filter(([, ok]) => !ok);
console.log(`\n${hasil.length - gagal.length}/${hasil.length} uji analisis audio lolos`);
process.exit(gagal.length ? 1 : 0);
