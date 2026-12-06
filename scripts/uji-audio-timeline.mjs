#!/usr/bin/env bun
/**
 * uji-audio-timeline.mjs — uji rencana audio turunan timeline.json (audio.mjs --timeline,
 * rencanaDariTimeline): pemetaan track ke rencana, aturan klip dan ducking, fail-closed bila
 * timeline tidak valid, kesetaraan pemetaan waktu dengan runtime.js, dan kenyaringan hasil rakitan.
 *
 * Fixture: aset.json, sumber.json, dan media kecil dari templates/timeline-contoh (buatan sendiri,
 * CC0/CC BY milik proyek: klip 1000 Hz dan 700 Hz, narasi 330 Hz, musik akor 220/277/330 Hz).
 * Timeline uji ditulis di sini sendiri (bukan dari templat) agar tidak bergantung pada perubahan
 * templat. Tanpa Chromium, tanpa jaringan. Exit 0 bila semua lolos, 1 bila gagal.
 *
 *   bun scripts/uji-audio-timeline.mjs
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { rencanaDariTimeline, validasiRencana } from "./audio.mjs";
import { akhirAudioButir, butirBerikutnya } from "./timeline.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const audioMjs = join(akar, "scripts", "audio.mjs");
const klipMjs = join(akar, "scripts", "klip.mjs");
const templat = join(akar, "templates", "timeline-contoh");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-audio-tl-"));
const j = (...p) => join(tmp, ...p);
const RT = createRequire(import.meta.url)("./runtime.js");
const FPS = 30;

// ----------------------------------------------------------------- utilitas
function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
const dekat = (nyata, harapan, tol, nama) => tegas(Math.abs(nyata - harapan) <= tol, `${nama}: dapat ${nyata.toFixed(2)}, harapan ${harapan} +-${tol}`);
const salin = (o) => JSON.parse(JSON.stringify(o));
const tulisJson = (f, o) => writeFileSync(f, `${JSON.stringify(o, null, 2)}\n`);
const bacaJson = (f) => JSON.parse(readFileSync(f, "utf8"));
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const bun = (...a) => jalankan(["bun", ...a]);

/** WAV float32 stereo keluaran audio.mjs -> { kiri, sr } */
function bacaWav(berkas) {
  const b = readFileSync(berkas);
  let o = 12;
  while (o < b.length) {
    const id = b.toString("ascii", o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === "data") {
      const d = b.subarray(o + 8, o + 8 + n);
      const s = new Float32Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.length));
      return { kiri: Float32Array.from({ length: s.length / 2 }, (_, i) => s[i * 2]), sr: 48000 };
    }
    o += 8 + n;
  }
  throw new Error(`tidak ada chunk data di ${berkas}`);
}
const potong = (w, dari, sampai) => w.kiri.subarray(Math.round(dari * w.sr), Math.round(sampai * w.sr));
/** Daya (dB, relatif 1.0) komponen sinus pada hz di jendela [dari, sampai) detik. */
function dayaDb(w, hz, dari, sampai) {
  const x = potong(w, dari, sampai), N = x.length;
  let a = 0, c = 0;
  for (let i = 0; i < N; i++) {
    const t = (2 * Math.PI * hz * i) / w.sr;
    a += x[i] * Math.cos(t);
    c += x[i] * Math.sin(t);
  }
  return 10 * Math.log10(((2 / N) ** 2 * (a * a + c * c)) / 2 + 1e-20);
}
/** Kenyaringan terintegrasi (LUFS, EBU R 128) jendela [dari, sampai) detik dari WAV. */
async function lufs(berkas, dari, sampai) {
  const r = await jalankan(["ffmpeg", "-hide_banner", "-nostats", "-i", berkas, "-af", `atrim=start=${dari}:end=${sampai},ebur128=framelog=quiet`, "-f", "null", "-"]);
  tegas(r.kode === 0, `ffmpeg ebur128 gagal: ${r.err}`);
  const m = [...r.err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
  tegas(m, `ebur128 tidak melaporkan I: ${r.err}`);
  return Number(m[1]);
}

// ----------------------------------------------------------------- fixture
const dir = j("proyek");
cpSync(templat, dir, { recursive: true });
for (const f of ["timeline.json", "timeline-sederhana.json"]) rmSync(join(dir, f), { force: true }); // timeline uji ditulis di bawah
const k = await bun(klipMjs, join(dir, "sumber.json"), "--fps", String(FPS), "--out", join(dir, "klip"));
tegas(k.kode === 0, `klip.mjs gagal: ${k.err}${k.out}`);
const klipPropsBerkas = join(dir, "klip", "klip-props.json");
const klipProps = { dok: bacaJson(klipPropsBerkas), dir: dirname(klipPropsBerkas) };

const KREDIT = { id: "kredit-1", jenis: "kredit", mulai: 270, durasi: 30 };
/** Timeline dasar 10 detik: k1 bergantian [0,90), k2 campur [90,190), narasi [150,240), musik penuh. */
function dasar() {
  return {
    skema: 1,
    proyek: { lebar: 1280, tinggi: 720, fps: FPS, durasi: 300, jenisVideo: "promo" },
    manifes: { aset: "aset.json", sumber: "sumber.json" },
    audio: { fadeMs: 200, ucapanLufs: -16 },
    track: [
      { id: "t-v", jenis: "video", butir: [
        { id: "adegan-1", jenis: "video", klip: "k1", mulai: 0, durasi: 90, audio: { mode: "bergantian" } },
        { id: "adegan-2", jenis: "video", klip: "k2", mulai: 90, durasi: 100, audio: { mode: "campur", turunDb: 12 } },
        { id: "latar", jenis: "warna", warna: "#0b1220", mulai: 190, durasi: 110 },
      ] },
      { id: "t-kredit", jenis: "teks", butir: [KREDIT] },
      { id: "a-narasi", jenis: "audio", butir: [{ id: "narasi-1", jenis: "audio", aset: "narasi-1", mulai: 150, durasi: 90 }] },
      { id: "a-musik", jenis: "audio", butir: [{ id: "musik-1", jenis: "audio", aset: "musik-1", mulai: 0, durasi: 300, ducking: { levelDb: -12, bebasDb: -6 } }] },
    ],
  };
}
const dirTl = dir;
const turunkan = (t, opsi = {}) => rencanaDariTimeline(t, dirTl, { klipProps, ...opsi });
const kodeAda = (r, kode, lok) => r.galat.some((x) => x.kode === kode && (lok === undefined || x.lok === lok));
const ringkas = (r) => r.galat.map((x) => `[${x.kode}] ${x.lok}: ${x.pesan}`).join("\n");

const hasil = [];
function daftar(nama, fn) {
  hasil.push({ nama, fn });
}

// ======================================================= (a) pemetaan track ke rencana
daftar("(a) pemetaan: narasi, musik (ducking), klip bergantian/campur, id dan berkas, gain track + butir", async () => {
  const t = dasar();
  t.track[2].gainDb = -3;
  t.track[2].butir[0].gainDb = 1;
  t.track[3].gainDb = -2;
  const r = await turunkan(t);
  tegas(r.galat.length === 0 && r.rencana, `timeline sah harus lolos:\n${ringkas(r)}`);
  const p = r.rencana;
  tegas(p.fps === FPS && p.durasiFrame === 300 && p.fadeMs === 200 && p.ucapanLufs === -16, `kepala rencana: ${JSON.stringify(p)}`);
  tegas(p.narasi.length === 1 && p.narasi[0].id === "narasi-1" && p.narasi[0].mulai === 150 && p.narasi[0].gainDb === -2, `narasi: ${JSON.stringify(p.narasi)}`);
  tegas(p.narasi[0].berkas === join(dir, "aset", "narasi-1.m4a"), `berkas narasi: ${p.narasi[0].berkas}`);
  tegas(p.musik.levelDb === -12 && p.musik.bebasDb === -6 && p.musik.gainDb === -2 && p.musik.berkas === join(dir, "aset", "musik-1.m4a"), `musik: ${JSON.stringify(p.musik)}`);
  const a1 = p.klip.find((x) => x.id === "adegan-1"), a2 = p.klip.find((x) => x.id === "adegan-2");
  tegas(a1.mode === "bergantian" && a1.mulai === 0 && a1.akhir === 90 && a1.dariDetik === 0, `adegan-1: ${JSON.stringify(a1)}`);
  tegas(a2.mode === "campur" && a2.mulai === 90 && a2.akhir === 190 && a2.turunDb === 12, `adegan-2: ${JSON.stringify(a2)}`);
  const kp = klipProps.dok.klip.find((x) => x.id === "k1");
  tegas(a1.berkas === join(klipProps.dir, kp.audio), `berkas audio klip dari klip-props: ${a1.berkas}`);
  tegas(!p.klip.some((x) => x.id === "latar"), "butir warna bukan klip bersuara");
  // rencana turunan lolos validasiRencana (pertahanan kedua)
  const v = await validasiRencana(p, dir, { fps: FPS });
  tegas(v.galat.length === 0, `validasiRencana: ${v.galat.join("; ")}`);
  // narasi tanpa gain tidak menulis gainDb
  const t2 = dasar();
  const r2 = await turunkan(t2);
  tegas(!("gainDb" in r2.rencana.narasi[0]) && !("gainDb" in r2.rencana.musik), "gain 0 tidak ditulis");
});

daftar("(a2) dariDetik dari pemetaan waktu runtime (dari + offset), butir bisu dan track aktif:false", async () => {
  const t = dasar();
  t.track[0].butir[0].dari = 15;
  t.track[0].butir[0].durasi = 60;
  t.track[0].butir[1].audio = { mode: "bisu" };
  const r = await turunkan(t);
  tegas(r.rencana, ringkas(r));
  const a1 = r.rencana.klip.find((x) => x.id === "adegan-1");
  tegas(a1.dariDetik === RT.frameSumber({}, 0, { durasi: 60, dari: 15 }) / FPS && a1.dariDetik === 0.5, `dariDetik ${a1.dariDetik}`);
  const a2 = r.rencana.klip.find((x) => x.id === "adegan-2");
  tegas(a2.mode === "bisu" && !("berkas" in a2), `butir bisu tanpa berkas: ${JSON.stringify(a2)}`);
  // track audio aktif:false dilewati (tetap divalidasi)
  const t2 = dasar();
  t2.track[2].aktif = false;
  t2.track[0].butir[1].audio = { mode: "bisu" };
  const r2 = await turunkan(t2);
  tegas(r2.rencana && r2.rencana.narasi.length === 0, `narasi aktif:false dilewati: ${r2.rencana && JSON.stringify(r2.rencana.narasi)}`);
  const t3 = dasar();
  t3.track[2].aktif = false;
  t3.track[2].butir[0].aset = "tidak-ada";
  const r3 = await turunkan(t3);
  tegas(!r3.rencana && kodeAda(r3, "R02"), `track aktif:false tetap divalidasi: ${ringkas(r3)}`);
});

// ======================================================= (b) aturan klip: transisi, bergantian
daftar("(b) butir keluar berakhir di awal transisi (A-3): dua klip bergantian dengan transisi tidak bertabrakan", async () => {
  const t = dasar();
  t.track[0].butir = [
    { id: "adegan-1", jenis: "video", klip: "k1", mulai: 0, durasi: 90, audio: { mode: "bergantian" } },
    { id: "adegan-2", jenis: "video", klip: "k2", mulai: 75, durasi: 80, audio: { mode: "bergantian" }, transisi: { jenis: "pudarMelalui", durasi: 15 } },
    { id: "latar", jenis: "warna", warna: "#0b1220", mulai: 155, durasi: 145 },
  ];
  t.track[2].butir[0].mulai = 200; // narasi sesudah klip
  const r = await turunkan(t);
  tegas(r.rencana, `timeline sah:\n${ringkas(r)}`);
  const a1 = r.rencana.klip.find((x) => x.id === "adegan-1"), a2 = r.rencana.klip.find((x) => x.id === "adegan-2");
  tegas(a1.akhir === 75 && a2.mulai === 75, `akhir adegan-1 = awal transisi (75): ${a1.akhir}`);
  const v = await validasiRencana(r.rencana, dir, { fps: FPS });
  tegas(v.galat.length === 0, `tidak ada tumpang tindih pemegang suara: ${v.galat.join("; ")}`);
  // helper bersama validator dan perakit
  tegas(akhirAudioButir(90, t.track[0].butir[1]) === 75 && akhirAudioButir(90, undefined) === 90 && akhirAudioButir(90, { mulai: 90 }) === 90, "akhirAudioButir");
  tegas(butirBerikutnya(t.track[0]).get("adegan-1").id === "adegan-2", "butirBerikutnya");
});

// ======================================================= (c) fail-closed
daftar("(c) fail-closed: narasi bertabrakan dengan audio klip bergantian ditolak (R11), tanpa rencana dan tanpa WAV", async () => {
  const t = dasar();
  t.track[0].butir[1].audio = { mode: "bergantian" }; // narasi 150..239 tumpang adegan-2 90..189
  const r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "R11", "/track/0/butir/1"), `harus R11:\n${ringkas(r)}`);
  const berkas = join(dir, "tabrak.json"), wav = j("tabrak.wav");
  tulisJson(berkas, t);
  const c = await bun(audioMjs, "--timeline", berkas, "--klip-props", klipPropsBerkas, "--out", wav);
  tegas(c.kode === 2 && /timeline ditolak/.test(c.err) && /\[R11\]/.test(c.err), `exit ${c.kode}\n${c.err}`);
  tegas(!existsSync(wav), "WAV tidak boleh ditulis bila timeline ditolak");
});

daftar("(c2) fail-closed: skema salah, rujukan aset hilang, waktu bukan identitas, musik terpotong, audio klip tanpa --klip-props", async () => {
  let t = dasar();
  t.track[0].butir[0].audio.mode = "keras";
  let r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "SKEMA"), `skema:\n${ringkas(r)}`);

  t = dasar();
  t.track[2].butir[0].aset = "narasi-hantu";
  r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "R02", "/track/2/butir/0/aset"), `aset hilang:\n${ringkas(r)}`);

  // freeze pada klip bersuara: ditolak validator (R09); speed konstan dan ramp diterima (atempo, lihat (d))
  t = dasar();
  t.track[0].butir[1].waktu = { bekukan: true };
  r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "R09", "/track/0/butir/1/audio/mode"), `freeze bersuara:\n${ringkas(r)}`);
  // speed di luar jangkauan audio (0,5..4x): validator menolak (R09, #84); A04 lapis kedua diuji di uji-audio-waktu
  t = dasar();
  t.track[0].butir[1].waktu = { kecepatan: 0.4 };
  r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "R09", "/track/0/butir/1/audio/mode") && /di luar jangkauan audio/.test(ringkas(r)), `speed 0,4x bersuara:\n${ringkas(r)}`);

  // musik dipotong: R10 tidak mengatur akhir musik, audio.mjs memutar sepanjang video -> A02
  t = dasar();
  t.track[3].butir[0].durasi = 200;
  r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "A02", "/track/3/butir/0"), `musik pendek:\n${ringkas(r)}`);
  t = dasar();
  t.track[3].butir[0].dari = 30;
  r = await turunkan(t);
  tegas(!r.rencana && kodeAda(r, "A02", "/track/3/butir/0"), `musik beroffset:\n${ringkas(r)}`);

  // audio klip bersuara tanpa --klip-props
  t = dasar();
  r = await rencanaDariTimeline(t, dirTl, {});
  tegas(!r.rencana && kodeAda(r, "A01", "/track/0/butir/0/audio/mode"), `tanpa klip-props:\n${ringkas(r)}`);
  // ... tetapi timeline yang semua klipnya bisu tidak membutuhkannya
  t = dasar();
  t.track[0].butir[0].audio = { mode: "bisu" };
  t.track[0].butir[1].audio = { mode: "bisu" };
  r = await rencanaDariTimeline(t, dirTl, {});
  tegas(r.rencana, `semua bisu tanpa klip-props:\n${ringkas(r)}`);

  // klip tanpa audio di klip-props
  t = dasar();
  const tanpa = { dok: salin(klipProps.dok), dir: klipProps.dir };
  tanpa.dok.klip.find((x) => x.id === "k1").audio = null;
  r = await rencanaDariTimeline(t, dirTl, { klipProps: tanpa });
  tegas(!r.rencana && (kodeAda(r, "R09") || kodeAda(r, "A01")), `klip tanpa audio:\n${ringkas(r)}`);

  // galat dari musik: ducking di luar rentang audio.mjs (bebasDb < levelDb) ditahan validasiRencana
  t = dasar();
  t.track[3].butir[0].ducking = { levelDb: -8, bebasDb: -12 };
  r = await turunkan(t);
  tegas(r.rencana, `rencana terbentuk: ${ringkas(r)}`);
  const v = await validasiRencana(r.rencana, dir, { fps: FPS });
  tegas(v.galat.some((x) => /bebasDb harus di antara levelDb/.test(x)), `validasiRencana menolak ducking: ${v.galat.join("; ")}`);
});

daftar("(c3) fail-closed: audio.mjs menolak gainDb di luar rentang dan --fps yang berbeda dari timeline", async () => {
  const t = dasar();
  const r = await turunkan(t);
  const p = salin(r.rencana);
  p.narasi[0].gainDb = 40;
  const v = await validasiRencana(p, dir, { fps: FPS });
  tegas(v.galat.some((x) => /gainDb harus angka -60\.\.12/.test(x)), `gainDb narasi: ${v.galat.join("; ")}`);
  const berkas = join(dir, "fps.json");
  tulisJson(berkas, t);
  const c = await bun(audioMjs, "--timeline", berkas, "--klip-props", klipPropsBerkas, "--fps", "25", "--out", j("fps.wav"));
  tegas(c.kode === 2 && /berbeda dari proyek\.fps/.test(c.err), `exit ${c.kode}\n${c.err}`);
  const d = await bun(audioMjs, "--timeline", berkas, "--klip-props", klipPropsBerkas);
  tegas(d.kode === 2 && /--out/.test(d.err), `tanpa --out: exit ${d.kode}\n${d.err}`);
  const e = await bun(audioMjs, berkas, "--fps", "30", "--out", j("x.wav"), "--draf");
  tegas(e.kode === 2 && /hanya untuk --timeline/.test(e.err), `--draf tanpa --timeline: exit ${e.kode}\n${e.err}`);
});

// ======================================================= (d) kesetaraan pemetaan waktu dengan runtime
daftar("(d) pemetaan waktu: identitas ditentukan RT.petaWaktuKlip; speed konstan dan ramp diteruskan ke rencana (atempo); reverse dan freeze ditolak", async () => {
  const identitas = RT.petaWaktuKlip({ kecepatan: [{ pada: 0, nilai: 1 }, { pada: 59, nilai: 1 }] }, 60);
  tegas(identitas.every((v, n) => v === n), "ramp konstan 1x = identitas di runtime");
  for (const [nama, w] of [["speed", { kecepatan: 2 }], ["reverse", { balik: true }], ["freeze", { bekukan: true }]]) {
    const tabel = RT.petaWaktuKlip(w, 60);
    tegas(!tabel.every((v, n) => v === n), `${nama} bukan identitas di runtime`);
  }
  // identitas: rencana tanpa waktu/durasi (jalur lama, tanpa atempo)
  let t = dasar();
  t.track[0].butir[1].waktu = { kecepatan: [{ pada: 0, nilai: 1 }, { pada: 99, nilai: 1 }] };
  let r = await turunkan(t);
  tegas(r.rencana && r.rencana.klip.every((x) => x.waktu === undefined && x.durasi === undefined), `identitas tanpa waktu:\n${ringkas(r)}`);
  // speed konstan dan ramp pada klip bersuara diterima validator dan masuk rencana (klip k2 punya 120 frame;
  // 60 frame lokal pada 1,5x membaca 89 frame)
  const speed = (waktu) => {
    const x = dasar();
    x.track[0].butir[1] = { id: "adegan-2", jenis: "video", klip: "k2", mulai: 90, durasi: 60, waktu, audio: { mode: "campur", turunDb: 12 } };
    x.track[0].butir[2] = { id: "latar", jenis: "warna", warna: "#0b1220", mulai: 150, durasi: 150 };
    return x;
  };
  r = await turunkan(speed({ kecepatan: 1.5 }));
  const c = r.rencana?.klip.find((x) => x.id === "adegan-2");
  tegas(c && c.waktu.kecepatan === 1.5 && c.durasi === 60, `speed konstan masuk rencana:\n${ringkas(r)}`);
  r = await turunkan(speed({ kecepatan: [{ pada: 0, nilai: 1 }, { pada: 59, nilai: 2 }] }));
  tegas(r.rencana?.klip.find((x) => x.id === "adegan-2")?.waktu.kecepatan.length === 2, `ramp masuk rencana:\n${ringkas(r)}`);
  const v = await validasiRencana(r.rencana, dir, { fps: FPS, klipProps });
  tegas(v.galat.length === 0 && v.rencana.klip.find((x) => x.id === "adegan-2").waktuAudio.segmen.length > 1, `validasiRencana ramp: ${v.galat.join("; ")}`);
  // reverse dan freeze: validator (R09) menolak lebih dulu; A04 adalah lapis kedua (rencanaWaktuAudio, diuji di uji-audio-waktu)
  for (const w of [{ balik: true }, { bekukan: true }]) {
    t = dasar();
    t.track[0].butir[0].waktu = w;
    r = await turunkan(t);
    tegas(!r.rencana && kodeAda(r, "R09", "/track/0/butir/0/audio/mode"), `${JSON.stringify(w)} bersuara ditolak:\n${ringkas(r)}`);
  }
  const sumber = readFileSync(join(akar, "scripts", "audio.mjs"), "utf8");
  tegas(/RT\.petaWaktuKlip\(/.test(sumber) && /RT\.frameSumber\(/.test(sumber), "audio.mjs memakai RT.petaWaktuKlip dan RT.frameSumber");
});

// ======================================================= (e) rakit nyata: tabrakan dan kenyaringan
let wavUtama;
daftar("(e) rakit: CLI --timeline menulis WAV dan rencana turunan; audio klip tidak bertabrakan dengan audio utama", async () => {
  const berkas = join(dir, "timeline.json");
  tulisJson(berkas, dasar());
  wavUtama = j("campuran.wav");
  const rencanaKeluar = j("rencana", "turunan.json");
  const c = await bun(audioMjs, "--timeline", berkas, "--klip-props", klipPropsBerkas, "--out", wavUtama, "--rencana-keluar", rencanaKeluar);
  tegas(c.kode === 0, `exit ${c.kode}\n${c.err}\n${c.out}`);
  tegas(/peringatan \[W05\]/.test(c.err), `peringatan narasi di atas klip campur:\n${c.err}`);
  tegas(/Pemegang suara per rentang frame/.test(c.out) && /campur/.test(c.out), `tabel pemegang:\n${c.out}`);
  const rencana = bacaJson(rencanaKeluar);
  tegas(rencana.klip.length === 2 && rencana.narasi.length === 1, "rencana turunan tertulis");
  const w = bacaWav(wavUtama);
  dekat(w.kiri.length / w.sr, 10, 0.001, "durasi WAV (s)");
  // [0,3) klip k1 bergantian: 1000 Hz ada; narasi (330) dan musik (220) hening (jendela 0,3..2,7 di luar fade)
  const k1 = dayaDb(w, 1000, 0.3, 2.7), n330 = dayaDb(w, 330, 0.3, 2.7), m220 = dayaDb(w, 220, 0.3, 2.7);
  tegas(k1 > -30, `klip 1000 Hz terdengar: ${k1.toFixed(1)} dB`);
  tegas(k1 - n330 > 50 && k1 - m220 > 50, `klip eksklusif: 1000 Hz ${k1.toFixed(1)} dB, 330 Hz ${n330.toFixed(1)} dB, 220 Hz ${m220.toFixed(1)} dB`);
  // [6.34,8) narasi saja (tanpa klip): 1000 Hz dan 700 Hz hening
  const k700 = dayaDb(w, 700, 6.6, 7.8), k1k = dayaDb(w, 1000, 6.6, 7.8), nar = dayaDb(w, 330, 6.6, 7.8);
  tegas(nar - k700 > 40 && nar - k1k > 40, `narasi sendirian: 330 Hz ${nar.toFixed(1)}, 700 Hz ${k700.toFixed(1)}, 1000 Hz ${k1k.toFixed(1)}`);
  // klip campur diturunkan 12 dB selama narasi (jendela 1 s = 4 periode tremolo)
  const bebas = dayaDb(w, 700, 3.5, 4.5), duck = dayaDb(w, 700, 5.25, 6.25);
  console.log(`  ukur: klip1000=${k1.toFixed(1)} n330=${n330.toFixed(1)} m220=${m220.toFixed(1)} bebas700=${bebas.toFixed(1)} duck700=${duck.toFixed(1)}`);
  dekat(bebas - duck, 12, 1.5, "penurunan klip campur selama narasi (dB)");
  // musik: bebas -6 dB relatif ucapan, ducking ke -12 dB saat narasi (220 Hz unik musik), bisu saat klip bergantian
  const mBebas = dayaDb(w, 220, 8.4, 9.9), mNarasi = dayaDb(w, 220, 6.6, 7.8), mBebasAwal = dayaDb(w, 220, 3.3, 4.7);
  dekat(mBebas - mNarasi, 6, 1.5, "ducking musik saat narasi (dB)");
  tegas(mBebasAwal - mBebas < 8 && mBebasAwal - mBebas > -8, `musik bebas konsisten: ${mBebasAwal.toFixed(1)} vs ${mBebas.toFixed(1)}`);
});

daftar("(e3) rakit klip ber-speed: CLI --timeline dengan speed 1,5x memakai atempo; nada 700 Hz tetap, panjang WAV tetap, deterministik", async () => {
  const t = dasar();
  t.track[0].butir[1] = { id: "adegan-2", jenis: "video", klip: "k2", mulai: 90, durasi: 60, waktu: { kecepatan: 1.5 }, audio: { mode: "bergantian" } };
  t.track[0].butir[2] = { id: "latar", jenis: "warna", warna: "#0b1220", mulai: 150, durasi: 150 };
  const tl = join(dir, "timeline-speed.json");
  tulisJson(tl, t);
  const w1 = j("s1.wav"), w2 = j("s2.wav"), rk = j("rencana", "speed.json");
  const c = await bun(audioMjs, "--timeline", tl, "--klip-props", klipPropsBerkas, "--out", w1, "--rencana-keluar", rk);
  tegas(c.kode === 0, `exit ${c.kode}\n${c.err}\n${c.out}`);
  const d = await bun(audioMjs, "--timeline", tl, "--klip-props", klipPropsBerkas, "--out", w2);
  tegas(d.kode === 0 && Buffer.compare(readFileSync(w1), readFileSync(w2)) === 0, "dua rakitan speed identik byte demi byte");
  const rencana = bacaJson(rk);
  const k = rencana.klip.find((x) => x.id === "adegan-2");
  tegas(k.waktu.kecepatan === 1.5 && k.durasi === 60 && k.mulai === 90 && k.akhir === 150, `rencana turunan memuat waktu: ${JSON.stringify(k)}`);
  const w = bacaWav(w1);
  dekat(w.kiri.length / w.sr, 10, 0.001, "durasi WAV (s)");
  const asli = dayaDb(w, 700, 3.4, 4.8), naik = dayaDb(w, 1050, 3.4, 4.8);
  tegas(asli > -30 && asli - naik > 40, `klip 1,5x: 700 Hz ${asli.toFixed(1)} dB, 1050 Hz ${naik.toFixed(1)} dB (nada tidak boleh naik)`);
  console.log(`  ukur: 700 Hz ${asli.toFixed(1)} dB, 1050 Hz ${naik.toFixed(1)} dB`);
});

daftar("(e2) kenyaringan: narasi, klip bergantian, dan musik bebas mendekati target ucapanLufs; deterministik", async () => {
  // timeline tanpa tumpang tindih agar tiap sumber terukur sendiri: k1 bergantian, narasi, lalu musik sendirian
  const t = dasar();
  t.track[0].butir[1] = { id: "adegan-2", jenis: "video", klip: "k2", mulai: 90, durasi: 100, audio: { mode: "bisu" } };
  t.track[2].butir[0].mulai = 120; // narasi 120..209 (4,0..7,0 s)
  t.proyek.durasi = 450; // 15 s: musik bebas 7..15 s
  t.track[0].butir[2] = { id: "latar", jenis: "warna", warna: "#0b1220", mulai: 190, durasi: 260 };
  t.track[1].butir[0] = { ...KREDIT, mulai: 420 };
  t.track[3].butir[0].durasi = 450;
  const tl = join(dir, "timeline-l.json");
  tulisJson(tl, t);
  const w1 = j("l1.wav"), w2 = j("l2.wav");
  for (const w of [w1, w2]) {
    const c = await bun(audioMjs, "--timeline", tl, "--klip-props", klipPropsBerkas, "--out", w);
    tegas(c.kode === 0, `exit ${c.kode}\n${c.err}`);
  }
  tegas(Buffer.compare(readFileSync(w1), readFileSync(w2)) === 0, "dua rakitan identik byte demi byte");
  const klipL = await lufs(w1, 0.4, 2.8);
  const narasiL = await lufs(w1, 4.2, 6.8);
  dekat(klipL, -16, 1.0, "kenyaringan klip bergantian (LUFS)");
  // narasi: musik ducking ikut terukur (-12 dB di bawah, nada 330 Hz sama dengan narasi), toleransi lebih longgar
  dekat(narasiL, -16, 1.5, "kenyaringan narasi + musik ducking (LUFS)");
  // musik bebas (7,6..14,6 s): ucapanLufs + bebasDb = -22
  const musikL = await lufs(w1, 7.6, 14.6);
  dekat(musikL, -22, 1.0, "kenyaringan musik bebas (LUFS)");
});

// ======================================================= (f) trek efek suara (F8/05)
const EFEK = { id: "a-efek", jenis: "audio", butir: [] };
const butirEfek = (id, mulai, tambahan = {}) => ({ id, jenis: "audio", aset: "efek-pop", mulai, durasi: 6, ...tambahan });
/** dasar() ditambah track efek. */
function denganEfek(butir, { bisuSaja = false } = {}) {
  const t = dasar();
  if (bisuSaja) { // hanya efek: tanpa narasi, musik, dan audio klip
    t.track = [t.track[0], t.track[1], { ...EFEK, butir }];
    for (const b of t.track[0].butir) if (b.jenis === "video") b.audio = { mode: "bisu" };
  } else t.track.push({ ...EFEK, butir });
  return t;
}
/** WAV 16 bit stereo (keluaran sfx) -> kiri float [-1, 1). */
function bacaWavInt16(berkas) {
  const b = readFileSync(berkas);
  let o = 12;
  while (o < b.length) {
    const id = b.toString("ascii", o, o + 4), n = b.readUInt32LE(o + 4);
    if (id === "data") return Float32Array.from({ length: n / 4 }, (_, i) => b.readInt16LE(o + 8 + i * 4) / 32768);
    o += 8 + n;
  }
  throw new Error("tidak ada chunk data");
}
const rakitTl = async (t, nama) => {
  const tl = join(dir, `${nama}.json`), wav = j(`${nama}.wav`);
  tulisJson(tl, t);
  const c = await bun(audioMjs, "--timeline", tl, "--klip-props", klipPropsBerkas, "--out", wav, "--rencana-keluar", j("rencana", `${nama}.json`));
  tegas(c.kode === 0, `${nama}: exit ${c.kode}\n${c.err}\n${c.out}`);
  return wav;
};

daftar("(f) efek: turunan ke rencana.efek (id, berkas, mulai, gain track + butir); tanpa efek, rencana tidak memuat kunci efek", async () => {
  const t = denganEfek([butirEfek("pop-1", 33, { gainDb: -2 })]);
  t.track.at(-1).gainDb = -1;
  const r = await turunkan(t);
  tegas(r.rencana, ringkas(r));
  tegas(JSON.stringify(r.rencana.efek) === JSON.stringify([{ id: "pop-1", berkas: join(dir, "aset", "efek-pop.wav"), mulai: 33, gainDb: -3 }]), `efek: ${JSON.stringify(r.rencana.efek)}`);
  const v = await validasiRencana(r.rencana, dir, { fps: FPS });
  tegas(v.galat.length === 0 && v.rencana.efek.length === 1 && v.rencana.efek[0].akhir === 39, `validasiRencana: ${v.galat.join("; ")}`);
  const polos = await turunkan(dasar());
  tegas(!("efek" in polos.rencana), "tanpa butir efek, rencana tidak memuat efek (format lama tidak berubah)");
  // track efek aktif:false dilewati
  const t2 = denganEfek([butirEfek("pop-1", 33)]);
  t2.track.at(-1).aktif = false;
  tegas(!("efek" in (await turunkan(t2)).rencana), "track efek aktif:false dilewati");
});

daftar("(f2) efek tepat di offset sampel, tanpa normalisasi, tanpa ducking oleh narasi atau musik, dan tidak mengubah sumber lain", async () => {
  const sumber = bacaWavInt16(join(dir, "aset", "efek-pop.wav"));
  // (1) efek sendirian pada frame 33 (sampel 52800): sama dengan berkas sumber, gain 0 dB, dan senyap di sekitarnya
  const wSolo = bacaWav(await rakitTl(denganEfek([butirEfek("pop-1", 33)], { bisuSaja: true }), "efek-solo"));
  const off = (33 * 48000) / FPS;
  tegas(Number.isInteger(off), "offset sampel bulat");
  let maks = 0, luar = 0;
  for (let i = 0; i < wSolo.kiri.length; i++) {
    const harap = i >= off && i < off + sumber.length ? sumber[i - off] : 0;
    const d = Math.abs(wSolo.kiri[i] - harap);
    if (i >= off && i < off + sumber.length) maks = Math.max(maks, d); else luar = Math.max(luar, d);
  }
  tegas(maks < 1e-4 && luar === 0, `efek solo: selisih maks di dalam ${maks}, di luar ${luar}`);
  // (2) efek di tengah narasi dan musik (frame 200 = sampel 320000): B - A harus tepat sumber (tidak diredam, tidak dinormalkan)
  const wA = bacaWav(await rakitTl(dasar(), "efek-a"));
  const wB = bacaWav(await rakitTl(denganEfek([butirEfek("pop-1", 200)]), "efek-b"));
  const o2 = (200 * 48000) / FPS;
  let m2 = 0, l2 = 0;
  for (let i = 0; i < wA.kiri.length; i++) {
    const d = Math.abs(wB.kiri[i] - wA.kiri[i] - (i >= o2 && i < o2 + sumber.length ? sumber[i - o2] : 0));
    if (i >= o2 && i < o2 + sumber.length) m2 = Math.max(m2, d); else l2 = Math.max(l2, d);
  }
  tegas(m2 < 1e-4 && l2 < 1e-6, `efek di atas narasi dan musik: selisih dalam ${m2}, luar ${l2}`);
  // (3) gainDb bekerja sebagai pengali eksplisit (-6 dB = 0,5012)
  const wG = bacaWav(await rakitTl(denganEfek([butirEfek("pop-1", 33, { gainDb: -6 })], { bisuSaja: true }), "efek-gain"));
  const puncak = (x) => x.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
  dekat(20 * Math.log10(puncak(wG.kiri) / puncak(wSolo.kiri)), -6, 0.05, "gainDb efek (dB)");
});

daftar("(f3) campuran dengan efek tetap pada target kenyaringan ucapan; dua jalan identik byte demi byte", async () => {
  const w1 = await rakitTl(denganEfek([butirEfek("pop-1", 200), butirEfek("pop-2", 100, { gainDb: -3 })]), "efek-l1");
  const w2 = await rakitTl(denganEfek([butirEfek("pop-1", 200), butirEfek("pop-2", 100, { gainDb: -3 })]), "efek-l2");
  tegas(Buffer.compare(readFileSync(w1), readFileSync(w2)) === 0, "dua rakitan dengan efek identik byte demi byte");
  const A = await lufs(j("efek-a.wav"), 6.4, 7.9), B = await lufs(w1, 6.4, 7.9);
  dekat(B, -16, 1.5, "kenyaringan narasi + musik + efek (LUFS)");
  dekat(B, A, 1.0, "efek pendek tidak menggeser kenyaringan narasi (LU)");
  console.log(`  ukur: tanpa efek ${A.toFixed(2)} LUFS, dengan efek ${B.toFixed(2)} LUFS`);
});

daftar("(f4) fail-closed: efek terpotong (dari, durasi), ducking pada efek, peran tak dikenal, dan galat validasiRencana", async () => {
  let r = await turunkan(denganEfek([butirEfek("pop-1", 33, { dari: 2 })]));
  tegas(!r.rencana && kodeAda(r, "R10") && /efek tidak dapat dipotong/.test(ringkas(r)), `dari:\n${ringkas(r)}`);
  r = await turunkan(denganEfek([butirEfek("pop-1", 33, { durasi: 3 })]));
  tegas(!r.rencana && kodeAda(r, "R10"), `durasi pendek:\n${ringkas(r)}`);
  r = await turunkan(denganEfek([butirEfek("pop-1", 33, { ducking: { levelDb: -12, bebasDb: -6 } })]));
  tegas(!r.rencana && kodeAda(r, "R10") && /ducking hanya untuk butir musik/.test(ringkas(r)), `ducking:\n${ringkas(r)}`);
  // peran di luar musik, narasi, efek ditolak (fail-closed seperti sebelumnya)
  const dir2 = j("proyek-peran");
  cpSync(dir, dir2, { recursive: true });
  const am = bacaJson(join(dir2, "aset.json"));
  am.aset.find((x) => x.id === "efek-pop").audio.peran = "bising";
  tulisJson(join(dir2, "aset.json"), am);
  r = await rencanaDariTimeline(denganEfek([butirEfek("pop-1", 33)]), dir2, { klipProps });
  tegas(!r.rencana && r.galat.length > 0, `peran tak dikenal harus ditolak:\n${ringkas(r)}`);
  // validasiRencana (lapis kedua)
  const v = await validasiRencana({ durasiFrame: 300, efek: [
    { id: "a", berkas: "aset/efek-pop.wav", mulai: 10 }, { id: "a", berkas: "aset/efek-pop.wav", mulai: 20 },
    { id: "b", berkas: "aset/efek-pop.wav", mulai: 300 }, { id: "c", berkas: "aset/efek-pop.wav", mulai: 5, gainDb: 40 },
    { id: "d", berkas: "aset/hantu.wav", mulai: 5 }, { id: "e", mulai: 5 }, "bukan-objek",
  ] }, dir, { fps: FPS });
  for (const p of [/efek "a": id ganda/, /efek "b": mulai harus bilangan bulat 0\.\.299/, /efek "c": gainDb harus angka -60\.\.12/, /efek "d": berkas tidak ditemukan/, /efek "e": berkas wajib/, /efek\[6\] harus objek/]) {
    tegas(v.galat.some((x) => p.test(x)), `galat ${p} tidak ada: ${v.galat.join("; ")}`);
  }
  const v2 = await validasiRencana({ durasiFrame: 300, efek: "x" }, dir, { fps: FPS });
  tegas(v2.galat.includes("efek harus array"), `efek bukan array: ${v2.galat.join("; ")}`);
  // efek melewati akhir video: dipotong dengan peringatan
  const v3 = await validasiRencana({ durasiFrame: 300, efek: [{ id: "a", berkas: "aset/efek-pop.wav", mulai: 297 }] }, dir, { fps: FPS });
  tegas(v3.galat.length === 0 && v3.peringatan.some((x) => /melewati durasiFrame/.test(x)) && v3.rencana.efek[0].akhir === 300, `efek melewati akhir: ${v3.galat.join("; ")} ${v3.peringatan.join("; ")}`);
});

daftar("(f5) templat timeline-contoh/timeline-efek.json (efek prosedural dari bun run sfx) lolos --ketat, menurunkan rencana.efek, dan dirakit tanpa klip-props", async () => {
  const c = await bun(join(akar, "scripts", "timeline.mjs"), "periksa", join(templat, "timeline-efek.json"), "--ketat");
  tegas(c.kode === 0 && /LOLOS/.test(c.out), `periksa --ketat: exit ${c.kode}\n${c.out}${c.err}`);
  const r = await rencanaDariTimeline(bacaJson(join(templat, "timeline-efek.json")), dir, {});
  tegas(r.rencana && r.rencana.efek?.length === 1 && r.rencana.efek[0].id === "efek-pop-1" && r.rencana.efek[0].mulai === 12, `rencana templat:\n${ringkas(r)}`);
  const wav = j("templat-efek.wav");
  const m = await bun(audioMjs, "--timeline", join(dir, "timeline-efek.json"), "--out", wav);
  tegas(m.kode === 0, `rakit templat: exit ${m.kode}\n${m.err}`);
  const w = bacaWav(wav), sumber = bacaWavInt16(join(dir, "aset", "efek-pop.wav")), off = (12 * 48000) / FPS;
  tegas(Math.abs(w.kiri[off + 200] - sumber[200]) < 1e-4 && w.kiri[off - 1] === 0, "efek templat tepat di sampel 12 x 1600");
});

// ----------------------------------------------------------------- jalankan
let gagal = 0;
for (const { nama, fn } of hasil) {
  try {
    await fn();
    console.log(`ok   ${nama}`);
  } catch (e) {
    gagal++;
    console.log(`GAGAL ${nama}\n  ${String(e.message).replace(/\n/g, "\n  ")}`);
  }
}
rmSync(tmp, { recursive: true, force: true });
if (gagal) {
  console.log(`${gagal} dari ${hasil.length} uji audio timeline gagal`);
  process.exit(1);
}
console.log(`semua ${hasil.length} uji audio timeline lolos`);
