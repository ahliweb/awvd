#!/usr/bin/env bun
/**
 * uji-potong-senyap.mjs — uji rencana potong jeda senyap dan penerapannya ke timeline
 * (scripts/potong-senyap.mjs). Audio dibangkitkan sintetis dalam JavaScript (WAV int16: sinus
 * 1 kHz bersenyap 0,3 s, 1 s, dan 2 s), dianalisis lewat analisis-audio.mjs, lalu dibungkus
 * menjadi klip mkv (ffmpeg lavfi + audio itu) untuk fixture timeline. Tanpa jaringan, tanpa
 * Chromium, tanpa aset pihak ketiga. Exit 0 bila lolos, 1 bila gagal.
 *
 *   bun scripts/uji-potong-senyap.mjs
 */
import { createHash } from "node:crypto";
import { cpSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { analisisDariBerkas, keJson } from "./analisis-audio.mjs";
import { GalatPotong, PARAMETER_POTONG, parameterFrame, periksaAnalisis, rencanaKeJson, rencanaPotong, terapkanKeTimeline } from "./potong-senyap.mjs";
import { periksaTimeline } from "./timeline.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(akar, "scripts", "potong-senyap.mjs");
const timelineCli = join(akar, "scripts", "timeline.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-potong-senyap-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
function samaIsi(a, b, nama) {
  tegas(JSON.stringify(a) === JSON.stringify(b), `${nama}: dapat ${JSON.stringify(a)}, harapan ${JSON.stringify(b)}`);
}
function dalam1(nilai, harapan, nama) {
  tegas(Math.abs(nilai - harapan) <= 1, `${nama}: ${nilai} (harapan ${harapan} +-1 frame)`);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const bun = (...a) => jalankan(["bun", ...a]);
const salin = (o) => JSON.parse(JSON.stringify(o));
const tulisJson = (f, o) => writeFileSync(f, `${JSON.stringify(o, null, 2)}\n`);
const bacaJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");

/** WAV mono int16; segmen: [{detik, amp}] (amp 0 = senyap). */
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
      const v = s.amp ? s.amp * Math.sin((2 * Math.PI * 1000 * k) / sr) : 0;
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
async function galatDengan(fn, pecahan, nama) {
  try { await fn(); } catch (e) {
    tegas(e instanceof GalatPotong && e.message.includes(pecahan), `${nama}: galat tak sesuai: ${e.message}`);
    return;
  }
  throw new Error(`${nama}: seharusnya ditolak`);
}

// Tata letak (detik): ucap 0,5 | senyap 0,3 | ucap 0,5 | senyap 1 | ucap 0,5 | senyap 2 | ucap 0,5 = 5,3 s = 159 frame @ 30 fps.
// Senyap (frame): [15,24) [39,69) [84,144). Potong min 15 frame, sisa 4 frame -> dibuang [43,65) dan [88,140).
const FPS = 30;
const wav = j("ucapan.wav");
tulisWav(wav, [
  { detik: 0.5, amp: 0.5 }, { detik: 0.3, amp: 0 }, { detik: 0.5, amp: 0.5 }, { detik: 1, amp: 0 },
  { detik: 0.5, amp: 0.5 }, { detik: 2, amp: 0 }, { detik: 0.5, amp: 0.5 },
]);

// Fixture folder timeline: klip mkv (video lavfi + audio sintetis tadi) beserta sumber.json.
const dirTl = j("tl");
mkdirSync(join(dirTl, "aset"), { recursive: true });
const mkv = join(dirTl, "aset", "ucapan.mkv");
const ff = await jalankan(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=0x203040:size=160x90:rate=${FPS}:duration=5.3`, "-i", wav,
  "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-c:a", "aac", "-b:a", "32k", "-shortest", mkv]);
tegas(ff.kode === 0, `ffmpeg gagal membuat klip uji: ${ff.err}`);
tulisJson(join(dirTl, "sumber.json"), {
  proyek: { tujuan: "nonkomersial" },
  sumber: [{
    id: "ucapan", berkas: "aset/ucapan.mkv", sha256: sha(mkv), judul: "Nada uji ucapan (uji potong senyap)", pencipta: "Proyek awvd",
    sumberUrl: "https://github.com/ahliweb/awvd", lisensi: "CC0-1.0", perubahan: "dibuat ffmpeg lavfi dan sinus sintetis; 5,3 detik",
  }],
  klip: [{ id: "k-ucapan", sumber: "ucapan", lebar: 160, tinggi: 90, dari: 0, panjang: 5.3 }],
});
const tlAsal = {
  skema: 1,
  proyek: { lebar: 160, tinggi: 90, fps: FPS, durasi: 189 },
  manifes: { sumber: "sumber.json" },
  track: [
    { id: "t-video", jenis: "video", butir: [
      { id: "ucapan", jenis: "video", klip: "k-ucapan", mulai: 0, durasi: 159, audio: { mode: "bergantian" } },
      { id: "penutup", jenis: "warna", warna: "#102030", mulai: 159, durasi: 30 },
    ] },
    { id: "t-teks", jenis: "teks", butir: [
      { id: "judul", jenis: "teks", peran: "judul", isi: "Halo", mulai: 0, durasi: 30, gaya: { ukuran: 24 }, tata: { x: 8, y: 8, lebar: 140, tinggi: 30 } },
    ] },
  ],
};
const fileTl = join(dirTl, "timeline.json");
tulisJson(fileTl, tlAsal);
const bytesAsal = readFileSync(fileTl);

try {
  const analisis = await analisisDariBerkas(wav, { fps: FPS });
  const fileAnalisis = j("analisis-audio.json");
  writeFileSync(fileAnalisis, keJson(analisis));

  await uji("(a) fixture: analisis memuat tiga senyap (0,3 s, 1 s, 2 s) dalam 1 frame", () => {
    tegas(analisis.jumlahFrame === 159, `jumlahFrame ${analisis.jumlahFrame}`);
    tegas(analisis.senyap.length === 3, `senyap ${JSON.stringify(analisis.senyap)}`);
    [[15, 24], [39, 69], [84, 144]].forEach(([a, b], i) => {
      dalam1(analisis.senyap[i].awal, a, `senyap ${i} awal`);
      dalam1(analisis.senyap[i].akhir, b, `senyap ${i} akhir`);
    });
  });

  await uji("(b) rencana: ambang 0,5 s memotong dua senyap, sisa jeda 120 ms (4 frame) di tiap sisi, batas dalam 1 frame", () => {
    const r = rencanaPotong(analisis, { potongMinMs: 500, sisaMs: 120, maksPotongMs: 5000 });
    tegas(r.dibuang.length === 2, `jumlah potongan ${r.dibuang.length}`);
    // tiap senyap dipertahankan 4 frame di kedua sisi
    for (const [d, s] of [[r.dibuang[0], analisis.senyap[1]], [r.dibuang[1], analisis.senyap[2]]]) {
      tegas(d.awal - s.awal === 4 && s.akhir - d.akhir === 4, `sisa jeda: awal ${d.awal - s.awal}, akhir ${s.akhir - d.akhir} frame`);
    }
    dalam1(r.dibuang[0].awal, 43, "potongan 1 awal"); dalam1(r.dibuang[0].akhir, 65, "potongan 1 akhir");
    dalam1(r.dibuang[1].awal, 88, "potongan 2 awal"); dalam1(r.dibuang[1].akhir, 140, "potongan 2 akhir");
    tegas(r.durasiSebelum === 159, `durasiSebelum ${r.durasiSebelum}`);
    const jumlahDibuang = r.dibuang.reduce((n, d) => n + d.durasi, 0);
    tegas(r.durasiSesudah === 159 - jumlahDibuang, `durasiSesudah ${r.durasiSesudah}`);
    tegas(r.dipertahankan.length === 3 && r.dipertahankan[0].awal === 0 && r.dipertahankan[2].akhir === 159, "rentang dipertahankan");
    // rentang dipertahankan dan dibuang saling melengkapi tanpa celah atau tumpang tindih
    const semua = [...r.dipertahankan, ...r.dibuang].sort((p, q) => p.awal - q.awal);
    for (let i = 1; i < semua.length; i++) tegas(semua[i].awal === semua[i - 1].akhir, "ada celah atau tumpang tindih");
    // posisi keluar berurutan tanpa celah
    let k = 0;
    for (const p of r.dipertahankan) { tegas(p.awalKeluar === k, `awalKeluar ${p.awalKeluar} != ${k}`); k += p.akhir - p.awal; }
    tegas(r.durasiSebelumMs === 5300 && r.durasiSesudahMs === Math.round((r.durasiSesudah * 1000) / FPS), "durasi ms");
    tegas(JSON.stringify(r).match(/\.\d/) === null, "ada bilangan pecahan di rencana");
  });

  await uji("(c) parameter: ambang di bawah 0,3 s ikut memotong; sisa besar membatalkan; batas maksimum membatasi", () => {
    const semua = rencanaPotong(analisis, { potongMinMs: 300, sisaMs: 120 });
    tegas(semua.dibuang.length === 3, `ambang 0,3 s: ${semua.dibuang.length} potongan`);
    // 0,3 s = 9 frame dengan sisa 2x4: tidak menyisakan apa pun untuk dibuang pada sisa 150 ms (5 frame x 2 = 10 > 9)
    const besar = rencanaPotong(analisis, { potongMinMs: 300, sisaMs: 150 });
    tegas(besar.dibuang.length === 2, `sisa 150 ms: ${besar.dibuang.length} potongan`);
    const tanpa = rencanaPotong(analisis, { potongMinMs: 5000 });
    tegas(tanpa.dibuang.length === 0 && tanpa.durasiSesudah === tanpa.durasiSebelum && tanpa.dipertahankan.length === 1, "ambang tinggi: tak ada potongan");
    const maks = rencanaPotong(analisis, { potongMinMs: 500, sisaMs: 120, maksPotongMs: 1000 });
    tegas(maks.dibuang.every((d) => d.durasi <= 30) && maks.dibuang[1].durasi === 30 && maks.dibuang[0].durasi === 22, `batas 1 s: ${JSON.stringify(maks.dibuang)}`);
    samaIsi(parameterFrame(30, { potongMinMs: 500, sisaMs: 120, maksPotongMs: 5000 }), { potongMinFrame: 15, sisaFrame: 4, maksPotongFrame: 150 }, "parameterFrame");
    samaIsi(parameterFrame(25, { potongMinMs: 500, sisaMs: 120, maksPotongMs: 1000 }), { potongMinFrame: 13, sisaFrame: 3, maksPotongFrame: 25 }, "parameterFrame 25 fps");
    tegas(PARAMETER_POTONG.potongMinMs === 500 && PARAMETER_POTONG.sisaMs === 120 && PARAMETER_POTONG.maksPotongMs === 5000, "parameter bawaan");
  });

  await uji("(d) rencana ke jendela: dipotong pada rentang, frame di luar analisis dipertahankan, rentang tak sah ditolak", async () => {
    const r = rencanaPotong(analisis, {}, { awal: 50, akhir: 120 });
    // potongan [43,65) terpotong ke [50,65); potongan [88,140) terpotong ke [88,120)
    samaIsi(r.dibuang.map((d) => [d.awal, d.akhir]), [[50, 65], [88, 120]], "dibuang dalam jendela");
    tegas(r.durasiSebelum === 70 && r.durasiSesudah === 70 - 15 - 32, `durasi ${r.durasiSebelum} -> ${r.durasiSesudah}`);
    samaIsi(r.dipertahankan.map((d) => [d.awal, d.akhir]), [[65, 88]], "dipertahankan dalam jendela");
    const lewat = rencanaPotong(analisis, {}, { awal: 100, akhir: 200 });
    tegas(lewat.dibuang.at(-1).akhir <= 159, "potongan tak boleh melewati analisis");
    tegas(lewat.dipertahankan.at(-1).akhir === 200, "frame di luar analisis dipertahankan");
    await galatDengan(() => rencanaPotong(analisis, {}, { awal: 159, akhir: 170 }), "di luar analisis", "mulai di luar");
    await galatDengan(() => rencanaPotong(analisis, {}, { awal: 10, akhir: 10 }), "rentang tidak sah", "rentang kosong");
  });

  await uji("(e) analisis tak sah ditolak (fail-closed): versi, fps, interval tak berurutan atau pecahan", async () => {
    const dasar = JSON.parse(readFileSync(fileAnalisis, "utf8"));
    for (const [ubah, kata] of [
      [(d) => { d.versi = 2; }, "versi analisis"],
      [(d) => { d.fps = 29.97; }, "fps analisis"],
      [(d) => { d.senyap = {}; }, "larik senyap"],
      [(d) => { d.senyap[0].awal = 1.5; }, "bilangan bulat"],
      [(d) => { d.senyap[1].awal = 5; }, "tidak berurutan"],
      [(d) => { d.senyap[2].akhir = 9999; }, "di luar 0.."],
      [(d) => { d.jumlahFrame = 0; }, "jumlahFrame"],
    ]) {
      const d = salin(dasar);
      ubah(d);
      await galatDengan(() => periksaAnalisis(d), kata, kata);
    }
    await galatDengan(() => rencanaPotong(dasar, { sisaMs: -1 }), "sisaMs", "sisaMs negatif");
    await galatDengan(() => rencanaPotong(dasar, { maksPotongMs: 0 }), "maksPotongMs", "maks 0");
  });

  const rencanaRef = rencanaPotong(analisis, {});
  await uji("(f) rencana byte-identik dua kali jalan: fungsi, CLI dari analisis json, CLI dari audio", async () => {
    const harapan = rencanaKeJson(rencanaRef);
    tegas(harapan === rencanaKeJson(rencanaPotong(salin(analisis), {})), "fungsi tak deterministik");
    const r1 = j("r1.json"), r2 = j("r2.json"), r3 = j("r3.json");
    const c1 = await bun(cli, fileAnalisis, "--rencana", r1);
    const c2 = await bun(cli, fileAnalisis, "--rencana", r2);
    const c3 = await bun(cli, wav, "--fps", String(FPS), "--rencana", r3);
    tegas(c1.kode === 0 && c2.kode === 0 && c3.kode === 0, `exit ${c1.kode}/${c2.kode}/${c3.kode}: ${c1.err}${c2.err}${c3.err}`);
    const a = readFileSync(r1, "utf8");
    tegas(a === readFileSync(r2, "utf8"), "dua jalan CLI berbeda");
    tegas(a === harapan, "CLI berbeda dari fungsi");
    tegas(readFileSync(r3, "utf8") === harapan, "CLI dari audio berbeda dari CLI dari analisis json");
    tegas(c1.out.includes("2 potongan") && c1.out.includes("159 -> 85 frame"), `ringkasan CLI: ${c1.out}`);
  });

  const out1 = join(dirTl, "timeline-potong.json");
  await uji("(g) penerapan ke timeline lewat CLI: pecah, geser, total durasi sesuai, lolos timeline periksa --ketat, sumber utuh, byte-identik", async () => {
    const r1 = j("rg.json");
    const c = await bun(cli, fileAnalisis, "--timeline", fileTl, "--butir", "ucapan", "--out", out1, "--rencana", r1);
    tegas(c.kode === 0, `exit ${c.kode}: ${c.out}${c.err}`);
    tegas(c.out.includes("dipecah menjadi 3 (ucapan, ucapan-2, ucapan-3)"), c.out);
    const t = bacaJson(out1);
    const v = t.track[0].butir;
    const r = rencanaRef;
    tegas(v.length === 4, `jumlah butir ${v.length}`);
    // pecahan: dari/durasi/mulai sesuai rencana, berurutan tanpa celah
    let mulai = 0;
    r.dipertahankan.forEach((k, n) => {
      tegas(v[n].id === (n === 0 ? "ucapan" : `ucapan-${n + 1}`) && v[n].klip === "k-ucapan", `pecahan ${n}: ${JSON.stringify(v[n])}`);
      tegas(v[n].mulai === mulai && v[n].durasi === k.akhir - k.awal && (v[n].dari ?? 0) === k.awal, `pecahan ${n}: ${JSON.stringify(v[n])}`);
      tegas(v[n].audio.mode === "bergantian", "audio tak disalin");
      mulai += v[n].durasi;
    });
    tegas(mulai === r.durasiSesudah, `total ${mulai} != ${r.durasiSesudah}`);
    // butir berikutnya digeser sebesar total dibuang; track lain utuh
    tegas(v[3].id === "penutup" && v[3].mulai === 159 - (159 - r.durasiSesudah) && v[3].durasi === 30, `penutup ${JSON.stringify(v[3])}`);
    tegas(t.proyek.durasi === 189 - (159 - r.durasiSesudah), `durasi proyek ${t.proyek.durasi}`);
    samaIsi(t.track[1], bacaJson(fileTl).track[1], "track teks tak berubah");
    // validator CLI timeline: lolos --ketat
    const p = await bun(timelineCli, "periksa", out1, "--ketat");
    tegas(p.kode === 0 && p.out.includes("LOLOS"), `timeline periksa --ketat exit ${p.kode}: ${p.out}${p.err}`);
    // sumber tidak berubah, tak ada sisa berkas sementara
    tegas(readFileSync(fileTl).equals(bytesAsal), "timeline sumber berubah");
    tegas(!readdirSync(dirTl).some((n) => n.includes(".tmp-")), "sisa berkas sementara");
    // dua kali jalan: hasil byte-identik
    const out2 = join(dirTl, "timeline-potong-2.json");
    const c2 = await bun(cli, fileAnalisis, "--timeline", fileTl, "--butir", "ucapan", "--out", out2, "--rencana", j("rg2.json"));
    tegas(c2.kode === 0 && readFileSync(out1).equals(readFileSync(out2)), "timeline hasil tidak byte-identik");
    tegas(readFileSync(j("rg.json")).equals(readFileSync(j("rg2.json"))), "rencana tak byte-identik");
    // dari audio langsung (fps diambil dari timeline) menghasilkan timeline yang sama
    const out3 = join(dirTl, "timeline-potong-3.json");
    const c3 = await bun(cli, wav, "--timeline", fileTl, "--butir", "ucapan", "--out", out3, "--rencana", j("rg3.json"));
    tegas(c3.kode === 0 && readFileSync(out1).equals(readFileSync(out3)), `dari audio: exit ${c3.kode} ${c3.err}`);
    rmSync(out2); rmSync(out3);
  });

  await uji("(h) terapkanKeTimeline murni: masukan tak berubah, butir lain di track lain dicatat, dari > 0, animasi dan transisi hanya di ujung yang tepat", async () => {
    const t = salin(tlAsal);
    const beku = JSON.stringify(t);
    const asli = t.track[0].butir[0];
    asli.dari = 0;
    asli.animasi = { masuk: { jenis: "pudar", durasi: 5 }, keluar: { jenis: "pudar", durasi: 5 } };
    t.track[1].butir.push({ id: "catatan", jenis: "teks", peran: "caption", isi: "Contoh", mulai: 100, durasi: 40, gaya: { ukuran: 20 }, tata: { x: 8, y: 50, lebar: 140, tinggi: 20 } });
    const sebelum = JSON.stringify(t);
    const rn = rencanaPotong(analisis, {}, { awal: 0, akhir: 159 });
    const x = terapkanKeTimeline(t, "ucapan", rn);
    tegas(JSON.stringify(t) === sebelum, "masukan diubah");
    const v = x.timeline.track[0].butir;
    tegas(v[0].animasi.masuk && !v[0].animasi.keluar, "pecahan pertama: hanya animasi masuk");
    tegas(!v[1].animasi, "pecahan tengah: tanpa animasi");
    tegas(!v[2].animasi.masuk && v[2].animasi.keluar, "pecahan terakhir: hanya animasi keluar");
    tegas(x.catatan.length === 1 && x.catatan[0].includes("t-teks/catatan") && x.catatan[0].includes("TIDAK digeser") && !x.catatan[0].includes("judul"), `catatan: ${JSON.stringify(x.catatan)}`);
    tegas(x.timeline.proyek.durasi === 189 - 74 || x.timeline.proyek.durasi === 140, `durasi ${x.timeline.proyek.durasi}`);
    tegas(x.timeline.proyek.durasi === 140, `durasi = max(akhir terjauh 140, 115): ${x.timeline.proyek.durasi}`);
    // dari bukan nol pada butir asal: dari pecahan = dari asal + offset
    const t2 = salin(tlAsal);
    t2.track[0].butir[0].dari = 20; t2.track[0].butir[0].durasi = 139;
    const rn2 = rencanaPotong(analisis, {}, { awal: 20, akhir: 159 });
    const y = terapkanKeTimeline(t2, "ucapan", rn2);
    const w = y.timeline.track[0].butir;
    tegas(w[0].dari === 20 && w[1].dari === 65 && w[2].dari === 140, `dari ${w.map((b) => b.dari)}`);
    tegas(w[1].mulai === 23 && w[0].durasi === 23, `mulai/durasi ${JSON.stringify(w.slice(0, 3))}`);
    // tanpa potongan: butir utuh
    const kosong = terapkanKeTimeline(salin(tlAsal), "ucapan", rencanaPotong(analisis, { potongMinMs: 9000 }, { awal: 0, akhir: 159 }));
    tegas(kosong.timeline.track[0].butir.length === 2 && kosong.dibuang === 0 && kosong.timeline.proyek.durasi === 189, "tanpa potongan harus utuh");
  });

  await uji("(h2) elemen terbawa (KP-142): pecahan berikutnya membawa elemen butir, bawa asli hanya di pecahan pertama, hasil lolos --ketat tanpa W11", async () => {
    const t = salin(tlAsal);
    t.track[0].butir[0].elemen = ["logo", "judul-utama"];
    t.track[0].butir[1].elemen = ["logo"];
    t.track[0].butir[1].bawa = ["logo"];
    const pra = await periksaTimeline(t, { dir: dirTl, ketat: true });
    tegas(pra.lolos, `fixture tak sah: ${JSON.stringify(pra.galat)}`);
    const x = terapkanKeTimeline(t, "ucapan", rencanaPotong(analisis, {}, { awal: 0, akhir: 159 }));
    const v = x.timeline.track[0].butir;
    tegas(v.length === 4 && !Object.hasOwn(v[0], "bawa"), `pecahan pertama tanpa bawa: ${JSON.stringify(v[0])}`);
    for (const n of [1, 2]) samaIsi(v[n].bawa, ["logo", "judul-utama"], `bawa pecahan ${n}`);
    samaIsi(v[3].bawa, ["logo"], "bawa butir berikutnya tetap");
    const hasil = await periksaTimeline(x.timeline, { dir: dirTl, ketat: true });
    tegas(hasil.lolos, `hasil gagal --ketat: ${JSON.stringify(hasil.galat)}`);
    // bawa asli pada butir yang dipecah hanya tinggal di pecahan pertama
    const t2 = salin(t);
    t2.track[0].butir.unshift({ id: "pembuka", jenis: "warna", warna: "#304050", mulai: 0, durasi: 30, elemen: ["logo"] });
    t2.track[0].butir[1].mulai = 30; t2.track[0].butir[1].bawa = ["logo"];
    t2.track[0].butir[2].mulai = 189; t2.proyek.durasi = 219;
    const y = terapkanKeTimeline(t2, "ucapan", rencanaPotong(analisis, {}, { awal: 0, akhir: 159 }));
    const w = y.timeline.track[0].butir;
    samaIsi(w[1].bawa, ["logo"], "bawa asli di pecahan pertama");
    samaIsi(w[2].bawa, ["logo", "judul-utama"], "pecahan kedua membawa semua elemen");
    const hasil2 = await periksaTimeline(y.timeline, { dir: dirTl, ketat: true });
    tegas(hasil2.lolos, `hasil 2 gagal --ketat: ${JSON.stringify(hasil2.galat)}`);
    // tanpa elemen: tidak ada kunci bawa baru (keluaran lama tidak berubah)
    const z = terapkanKeTimeline(salin(tlAsal), "ucapan", rencanaPotong(analisis, {}, { awal: 0, akhir: 159 }));
    tegas(z.timeline.track[0].butir.every((b) => !Object.hasOwn(b, "bawa")), "bawa muncul tanpa elemen");
  });

  await uji("(i) penerapan ditolak (fail-closed): waktu, properti, penekanan, jenis, id, fps, rentang, tumpang tindih, id bentrok", async () => {
    const rn = rencanaPotong(analisis, {}, { awal: 0, akhir: 159 });
    const dengan = (ubah) => { const t = salin(tlAsal); ubah(t); return t; };
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.track[0].butir[0].waktu = { kecepatan: 1.5 }; }), "ucapan", rn), "memakai waktu", "waktu");
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.track[0].butir[0].waktu = {}; }), "ucapan", rn), "memakai waktu", "waktu kosong");
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.track[0].butir[0].properti = { skala: 1.1 }; }), "ucapan", rn), "memakai properti", "properti");
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.track[0].butir[0].animasi = { penekanan: [{ jenis: "denyut", mulai: 0, durasi: 5 }] }; }), "ucapan", rn), "penekanan", "penekanan");
    await galatDengan(() => terapkanKeTimeline(tlAsal, "penutup", rn), "hanya butir klip video", "jenis warna");
    await galatDengan(() => terapkanKeTimeline(tlAsal, "tidak-ada", rn), "tidak ada di timeline", "id hilang");
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.proyek.fps = 25; }), "ucapan", rn), "berbeda dari fps timeline", "fps");
    await galatDengan(() => terapkanKeTimeline(tlAsal, "ucapan", rencanaPotong(analisis, {}, { awal: 0, akhir: 100 })), "tidak cocok dengan jendela baca", "rentang");
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.track[0].butir[1].mulai = 100; t.track[0].butir[1].durasi = 20; }), "ucapan", rn), "tumpang tindih", "tumpang tindih");
    await galatDengan(() => terapkanKeTimeline(dengan((t) => { t.track[1].butir[0].id = "ucapan-2"; }), "ucapan", rn), '"ucapan-2" untuk pecahan', "id bentrok");
  });

  await uji("(j) penerapan yang menghasilkan timeline tidak sah ditolak CLI (exit 2) dan tidak menulis apa pun", async () => {
    // transisi masuk 50 frame pada butir yang pecahan pertamanya hanya 43 frame -> R05
    const dir = j("gagal");
    mkdirSync(dir);
    const t = salin(tlAsal);
    t.track[0].butir.unshift({ id: "pembuka", jenis: "warna", warna: "#304050", mulai: 0, durasi: 60 });
    t.track[0].butir[1].mulai = 10;
    t.track[0].butir[1].transisi = { jenis: "pudar", durasi: 50 };
    t.track[0].butir[2].mulai = 169;
    t.proyek.durasi = 199;
    // salin aset
    cpSync(join(dirTl, "aset"), join(dir, "aset"), { recursive: true });
    cpSync(join(dirTl, "sumber.json"), join(dir, "sumber.json"));
    const f = join(dir, "timeline.json");
    tulisJson(f, t);
    const sebelum = readFileSync(f);
    const pra = await periksaTimeline(t, { dir, ketat: true });
    tegas(pra.lolos, `fixture tak sah: ${JSON.stringify(pra.galat)}`);
    const keluar = join(dir, "hasil.json"), rencana = join(dir, "rencana.json");
    const c = await bun(cli, fileAnalisis, "--timeline", f, "--butir", "ucapan", "--out", keluar, "--rencana", rencana);
    tegas(c.kode === 2, `exit ${c.kode}: ${c.out}${c.err}`);
    tegas(c.err.includes("gagal validasi") && c.err.includes("R05"), `pesan: ${c.err}`);
    tegas(!readdirSync(dir).some((n) => n === "hasil.json" || n === "rencana.json" || n.includes(".tmp-")), `berkas tertulis: ${readdirSync(dir)}`);
    tegas(readFileSync(f).equals(sebelum), "sumber berubah");
  });

  await uji("(k) sumber tidak pernah ditimpa: --out atau --rencana yang menunjuk sumber (langsung, tautan simbolik, tautan keras) dan folder lain ditolak", async () => {
    const dir = j("lindung");
    mkdirSync(dir);
    cpSync(join(dirTl, "aset"), join(dir, "aset"), { recursive: true });
    cpSync(join(dirTl, "sumber.json"), join(dir, "sumber.json"));
    const f = join(dir, "timeline.json");
    tulisJson(f, tlAsal);
    const an = join(dir, "analisis.json");
    writeFileSync(an, readFileSync(fileAnalisis));
    const sebelum = readFileSync(f), sebelumAn = readFileSync(an);
    symlinkSync(f, join(dir, "tautan.json"));
    linkSync(f, join(dir, "keras.json"));
    const dasar = [an, "--timeline", f, "--butir", "ucapan"];
    for (const [nama, args] of [
      ["--out sama", ["--out", f, "--rencana", join(dir, "r.json")]],
      ["--out relatif sama", ["--out", join(dir, ".", "timeline.json"), "--rencana", join(dir, "r.json")]],
      ["--out tautan simbolik", ["--out", join(dir, "tautan.json"), "--rencana", join(dir, "r.json")]],
      ["--rencana = timeline", ["--out", join(dir, "o.json"), "--rencana", f]],
      ["--rencana = analisis", ["--out", join(dir, "o.json"), "--rencana", an]],
      ["--out = analisis", ["--out", an, "--rencana", join(dir, "r.json")]],
      ["--out = --rencana", ["--out", join(dir, "o.json"), "--rencana", join(dir, "o.json")]],
    ]) {
      const c = await bun(cli, ...dasar, ...args);
      tegas(c.kode === 2, `${nama}: exit ${c.kode}: ${c.out}${c.err}`);
      tegas(readFileSync(f).equals(sebelum) && readFileSync(an).equals(sebelumAn), `${nama}: sumber berubah`);
    }
    // tautan keras: rename atomik hanya mengganti entri, sumber tetap utuh, dan hasilnya berkas baru
    const kr = await bun(cli, ...dasar, "--out", join(dir, "keras.json"), "--rencana", join(dir, "r.json"));
    tegas(readFileSync(f).equals(sebelum), `tautan keras: sumber berubah (exit ${kr.kode} ${kr.err})`);
    // folder lain: jalur manifes relatif tidak akan berlaku
    mkdirSync(join(dir, "lain"));
    const lain = await bun(cli, ...dasar, "--out", join(dir, "lain", "o.json"), "--rencana", join(dir, "r.json"));
    tegas(lain.kode === 2 && lain.err.includes("folder yang sama"), `folder lain: exit ${lain.kode} ${lain.err}`);
    tegas(statSync(f).isFile() && readFileSync(f).equals(sebelum), "sumber berubah");
  });

  await uji("(l) CLI fail-closed: argumen, berkas hilang, JSON rusak, analisis sah tetapi fps timeline beda, kombinasi flag", async () => {
    const dir = j("cli");
    mkdirSync(dir);
    writeFileSync(join(dir, "rusak.json"), "{ bukan json");
    writeFileSync(join(dir, "bukan.json"), JSON.stringify({ versi: 1, fps: 30 }));
    writeFileSync(join(dir, "audio-palsu.wav"), "bukan audio");
    const kasus = [
      ["tanpa masukan", [], 2],
      ["dua masukan", [fileAnalisis, fileAnalisis], 2],
      ["masukan hilang", [j("hilang.json")], 2],
      ["json rusak", [join(dir, "rusak.json")], 2],
      ["analisis tak sah", [join(dir, "bukan.json")], 2],
      ["flag asing", [fileAnalisis, "--tidak-ada"], 2],
      ["ambang bukan bilangan bulat", [fileAnalisis, "--potong-min-ms", "0.5"], 2],
      ["sisa negatif", [fileAnalisis, "--sisa-ms", "-1"], 2],
      ["maks nol", [fileAnalisis, "--maks-potong-ms", "0"], 2],
      ["--fps beda dari analisis", [fileAnalisis, "--fps", "25"], 2],
      ["--butir tanpa --timeline", [fileAnalisis, "--butir", "ucapan"], 2],
      ["--timeline tanpa --butir", [fileAnalisis, "--timeline", fileTl, "--out", join(dirTl, "x.json")], 2],
      ["timeline hilang", [fileAnalisis, "--timeline", j("hilang.json"), "--butir", "ucapan", "--out", join(dirTl, "x.json")], 2],
      ["butir hilang", [fileAnalisis, "--timeline", fileTl, "--butir", "tidak-ada", "--out", join(dirTl, "x.json")], 2],
      ["fps analisis beda dari timeline", [wav, "--fps", "25", "--timeline", fileTl, "--butir", "ucapan", "--out", join(dirTl, "x.json")], 2],
      ["audio rusak", [join(dir, "audio-palsu.wav"), "--rencana", join(dir, "r.json")], 1],
    ];
    for (const [nama, args, kode] of kasus) {
      const c = await bun(cli, ...args);
      tegas(c.kode === kode, `${nama}: exit ${c.kode} (harapan ${kode}): ${c.out}${c.err}`);
      tegas(c.err.includes("potong-senyap:") || c.err.includes("Pemakaian"), `${nama}: pesan galat tak ada: ${c.err}`);
    }
    tegas(!readdirSync(dirTl).includes("x.json") && !readdirSync(dir).includes("r.json"), "berkas tertulis meski galat");
    const h = await bun(cli, "--help");
    tegas(h.kode === 0 && h.out.includes("Pemakaian"), "--help");
  });

  await uji("(m) tanpa API nondeterministik dan tanpa jaringan di modul", () => {
    const sumber = readFileSync(cli, "utf8");
    for (const dilarang of ["Date.now", "Math.random", "new Date", "fetch(", "http://", "node:net", "node:http", "setTimeout"]) {
      tegas(!sumber.includes(dilarang), `potong-senyap.mjs memuat ${dilarang}`);
    }
  });
} catch (e) {
  console.error(`GAGAL  persiapan: ${e.stack}`);
  hasil.push(["persiapan", false]);
}

rmSync(tmp, { recursive: true, force: true });
const gagal = hasil.filter(([, ok]) => !ok);
console.log(`\n${hasil.length - gagal.length}/${hasil.length} uji lolos`);
process.exit(gagal.length ? 1 : 0);
