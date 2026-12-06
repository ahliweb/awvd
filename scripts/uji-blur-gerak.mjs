#!/usr/bin/env bun
/**
 * uji-blur-gerak.mjs — motion blur sub-frame opt-in (`render.mjs --blur-gerak N [--sudut-rana S]`, KP-135):
 *   (a) protokol runtime: renderFrame(f) tanpa opsi tetap membulatkan (ctx.frame bilangan bulat); frame pecahan
 *       hanya lewat { pecahan: true } dan hanya bila defineVideo({ subFrame: true }); komposisi tanpa itu menolak;
 *       rentang sah Math.round(f) di 0..durasi-1; subFrame bukan boolean ditolak; offsetSampel simetris;
 *   (b) perilaku helper pada frame pecahan seperti yang didokumentasikan (kontinu, tangga, bulat);
 *   (c) panjang jejak blur: persegi 40 px bergerak lurus kecepatan tetap; lebar tepi tak-tegas = 40 + v x s x (N-1)/N
 *       (v px/frame, s = sudut/360) dalam toleransi 2,5 px, untuk tiga pasangan kecepatan x sudut; --md5-tangkapan
 *       memuat satu baris per tangkapan (N per frame);
 *   (d) objek diam: keluaran dengan blur sama persis (byte MP4) dengan tanpa blur; `subFrame: true` saja tidak
 *       mengubah byte MP4 saat flag mati;
 *   (e) determinisme: dua render blur byte-identik, juga --paralel 1 vs 3 (tiga segmen);
 *   (f) kunci cache: tanpa blur kuncinya sama persis dengan rumus lama, dengan blur berbeda (juga N dan sudut);
 *       lewat CLI: render ulang ber-cache hit semua dan byte-identik, render tanpa blur atau dengan N lain di folder
 *       cache yang sama tidak memakai segmen blur;
 *   (g) penolakan kode 2 SEBELUM Chromium (peluncur palsu tak pernah dipanggil): N di luar 2..16, sudut di luar
 *       1..360, --sudut-rana tanpa --blur-gerak, --still, --format webm/png/gif; komposisi tanpa subFrame ditolak
 *       kode 2 setelah probe, tanpa berkas keluaran dan tanpa kunci.
 * Komposisi mungil 160x90, fps 2 (ukuran segmen tetap 4 frame). Tanpa jaringan dan tanpa dependensi tambahan.
 * Exit 0 bila semua lolos, 1 bila ada yang gagal. Byte MP4 bawaan terhadap main sebelum fitur ini dibuktikan di PR
 * (render yang sama dari main dan dari branch), karena butuh salinan skrip lama.
 *
 *   bun scripts/uji-blur-gerak.mjs
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cariBrowser } from "./browser.js";
import { kunciGlobal, sha256Teks } from "./render-cache.mjs";
import { bukaSesi, buatJaring, offsetSampel, SUDUT_RANA_BAWAAN, urlKomposisi } from "./render-sesi.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const runtimeJs = join(akar, "scripts", "runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-blur-"));
const j = (...p) => join(tmp, ...p);

const LEBAR = 160;
const TINGGI = 90;
const SISI = 40; // sisi persegi (px)
const BARIS = 50; // baris piksel yang diukur (di tengah persegi: y 30..70)

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd, { biner = false } = {}) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([
    biner ? new Response(p.stdout).arrayBuffer().then((b) => Buffer.from(b)) : new Response(p.stdout).text(),
    new Response(p.stderr).text(), p.exited,
  ]);
  return { out, err, kode };
}
const renderKe = (args) => jalankan(["bun", renderCli, ...args]);
const md5Berkas = async (f) => new Bun.CryptoHasher("md5").update(await Bun.file(f).bytes()).digest("hex");

/** Semua frame sebuah MP4 sebagai piksel abu-abu mentah (satu Buffer, frame demi frame). */
async function pikselAbu(file) {
  const r = await jalankan(["ffmpeg", "-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { biner: true });
  tegas(r.kode === 0, `dekode ${file}: ${r.err}`);
  return r.out;
}
const barisFrame = (abu, n) => [...abu.subarray(n * LEBAR * TINGGI + BARIS * LEBAR, n * LEBAR * TINGGI + (BARIS + 1) * LEBAR)];

/**
 * Persegi putih SISI x SISI di atas hitam, kiri = awal + frame * kecepatan (px per frame). `subFrame` dan `durasi`
 * dapat diatur; kecepatan 0 = diam. Hanya render(frame) yang menggerakkan (tanpa timer, tanpa CSS).
 */
function siapkan(nama, { kecepatan, awal = 10, subFrame = true, durasi = 4 }) {
  const d = j(nama);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000">
<div id="k" style="position:absolute;top:30px;width:${SISI}px;height:${SISI}px;background:#fff"></div>
<div id="t" style="display:none"></div>
<script src="${runtimeJs}"></script><script>defineVideo({ width: ${LEBAR}, height: ${TINGGI}, fps: 2, durationInFrames: ${durasi},${subFrame ? " subFrame: true," : ""}
render(f, ctx) {
  document.getElementById("k").style.left = (${awal} + f * ${kecepatan}) + "px";
  document.getElementById("t").textContent = JSON.stringify({ f, detik: ctx.detik });
} });</script>`);
  return join(d, "index.html");
}

function pelunculPalsu() {
  const exe = j("chrome-palsu.sh");
  writeFileSync(exe, "#!/bin/sh\nexit 1\n");
  chmodSync(exe, 0o755);
  return exe;
}

async function dalamSesi(url, fn) {
  const sesi = await bukaSesi({ url: urlKomposisi(url), props: {}, exe: cariBrowser(), jaring: buatJaring({}), skalaRaster: 1 });
  try {
    return await fn(sesi);
  } finally {
    await sesi.tutup();
  }
}
const teksHalaman = (sesi) => sesi.evaluasi(() => JSON.parse(document.getElementById("t").textContent));
const galatDari = async (janji) => {
  try { await janji; } catch (e) { return String(e.message); }
  return null;
};

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

const mulus = siapkan("mulus", { kecepatan: 24, durasi: 8 });
const tanpaSub = siapkan("tanpa-sub", { kecepatan: 24, durasi: 8, subFrame: false });

// ---------------------------------------------------------------------------------------------- (a)
daftar("(a) protokol runtime: pembulatan lama, frame pecahan opt-in, rentang, validasi, offsetSampel", async () => {
  await dalamSesi(mulus, async (sesi) => {
    tegas(sesi.subFrame === true, "sesi.subFrame harus true untuk komposisi ber-subFrame");
    tegas(!("subFrame" in sesi.cfg) && Object.keys(sesi.cfg).join() === "width,height,fps,durationInFrames", `cfg (bagian kunci cache) tak boleh berubah: ${Object.keys(sesi.cfg)}`);
    await sesi.ambil(1.5);
    let t = await teksHalaman(sesi);
    tegas(t.f === 2 && t.detik === 1, `tanpa opsi, 1,5 dibulatkan ke 2: ${JSON.stringify(t)}`);
    await sesi.ambil(1.4);
    t = await teksHalaman(sesi);
    tegas(t.f === 1 && t.detik === 0.5, `tanpa opsi, 1,4 -> 1: ${JSON.stringify(t)}`);
    await sesi.ambil(1.25, true);
    t = await teksHalaman(sesi);
    tegas(t.f === 1.25 && t.detik === 0.625, `pecahan dipakai apa adanya, detik = f / fps: ${JSON.stringify(t)}`);
    await sesi.ambil(-0.4, true);
    t = await teksHalaman(sesi);
    tegas(t.f === -0.4, `frame pecahan -0,4 sah (Math.round = 0): ${JSON.stringify(t)}`);
    await sesi.ambil(7.4, true);
    for (const buruk of [-0.6, 7.5, 8, Number.NaN]) {
      const g = await galatDari(sesi.ambil(buruk, true));
      tegas(g && /di luar 0\.\.7/.test(g), `frame pecahan ${buruk} harus ditolak di luar 0..7: ${g}`);
    }
    for (const buruk of [-0.6, 7.5]) {
      const g = await galatDari(sesi.ambil(buruk));
      tegas(g && /di luar 0\.\.7/.test(g), `pembulatan lama menolak ${buruk} seperti dulu: ${g}`);
    }
  });
  await dalamSesi(tanpaSub, async (sesi) => {
    tegas(sesi.subFrame === false, "komposisi tanpa subFrame: sesi.subFrame false");
    const g = await galatDari(sesi.ambil(1.5, true));
    tegas(g && /subFrame: true/.test(g), `frame pecahan harus ditolak tanpa subFrame: ${g}`);
    await sesi.ambil(1.5); // pembulatan lama tetap jalan
    const t = await teksHalaman(sesi);
    tegas(t.f === 2, `pembulatan lama tak berubah: ${JSON.stringify(t)}`);
  });
  const jelek = await dalamSesi(mulus, (sesi) => sesi.evaluasi(() => {
    try { window.defineVideo({ width: 1, height: 1, fps: 1, durationInFrames: 1, subFrame: "ya", render() {} }); return "tidak melempar"; } catch (e) { return e.message; }
  }));
  tegas(/'subFrame' harus true atau false/.test(jelek), `subFrame bukan boolean ditolak: ${jelek}`);
  // offsetSampel: simetris, di dalam +-s/2, N=4 dan sudut 180 diketahui persis
  const o4 = offsetSampel(4, SUDUT_RANA_BAWAAN);
  tegas(SUDUT_RANA_BAWAAN === 180 && o4.join() === "-0.1875,-0.0625,0.0625,0.1875", `offset N=4 sudut 180: ${o4}`);
  for (const [N, sudut] of [[2, 360], [3, 90], [16, 270]]) {
    const o = offsetSampel(N, sudut);
    const s = sudut / 360;
    tegas(o.length === N && Math.abs(o.reduce((a, b) => a + b, 0)) < 1e-12 && o.every((v) => Math.abs(v) < s / 2), `offset N=${N} sudut ${sudut}: ${o}`);
    tegas(o.every((v, k) => Math.abs(v + o[N - 1 - k]) < 1e-12), `offset simetris N=${N}: ${o}`);
  }
});

// ---------------------------------------------------------------------------------------------- (b)
daftar("(b) helper pada frame pecahan: kontinu, tangga (tahan, benihDidih), bulat (frameSumber)", async () => {
  const h = await dalamSesi(mulus, (sesi) => sesi.evaluasi(() => {
    const coba = (fn) => { try { return fn(); } catch (e) { return `GALAT: ${e.message}`; } };
    return {
      interpolasi: interpolasi(1.5, [0, 3], [0, 30]),
      pegas: pegas(1.5, 30, { dari: 0, ke: 1 }),
      urutan: urutan(2.5, { dari: 2, durasi: 4 }),
      fade: fade(0.5, 100, { masuk: 2 }),
      berjenjang: berjenjang(10.5, 2, { jeda: 3 }),
      tahan: [tahan(0.9, 2), tahan(1.9, 2), tahan(2, 2), tahan(2.4, 2), tahan(-0.2, 2)],
      didihSama: benihDidih("k", 1.0, { fps: 24, fpsDidih: 12 }) === benihDidih("k", 1.9, { fps: 24, fpsDidih: 12 }),
      didihBeda: benihDidih("k", 1.9, { fps: 24, fpsDidih: 12 }) !== benihDidih("k", 2.1, { fps: 24, fpsDidih: 12 }),
      klipLantai: indeksFrameKlip({ jumlah: 10 }, 3.6),
      frameSumber: coba(() => frameSumber({ kecepatan: 1 }, 1.5, { durasi: 10 })),
      klipWaktu: coba(() => indeksFrameKlip({ jumlah: 10 }, 1.5, { waktu: { kecepatan: 1 }, durasi: 10 })),
    };
  }));
  tegas(h.interpolasi === 15, `interpolasi kontinu: ${h.interpolasi}`);
  tegas(h.pegas > 0 && h.pegas < 1.2, `pegas kontinu: ${h.pegas}`);
  tegas(h.urutan.lokal === 0.5 && h.urutan.aktif === true && h.urutan.progres === 0.125, `urutan kontinu: ${JSON.stringify(h.urutan)}`);
  tegas(h.fade === 0.25, `fade kontinu: ${h.fade}`);
  tegas(h.berjenjang === 4.5, `berjenjang kontinu: ${h.berjenjang}`);
  tegas(h.tahan.join() === "0,0,2,2,-0.2", `tahan memakai lantai (tangga): ${h.tahan}`);
  tegas(h.didihSama && h.didihBeda, `benihDidih tangga: sama dalam kelompok (${h.didihSama}), beda antar-kelompok (${h.didihBeda})`);
  tegas(h.klipLantai === 3, `indeksFrameKlip tanpa waktu memakai lantai: ${h.klipLantai}`);
  tegas(/^GALAT: frameSumber: frameLokal harus bilangan bulat/.test(h.frameSumber), `frameSumber menolak pecahan: ${h.frameSumber}`);
  tegas(/^GALAT: indeksFrameKlip: frameLokal harus bilangan bulat/.test(h.klipWaktu), `indeksFrameKlip dengan waktu menolak pecahan: ${h.klipWaktu}`);
});

// ---------------------------------------------------------------------------------------------- (c)
/** Lebar tepi tak-tegas: jumlah piksel baris yang tidak hitam (>= 16) pada frame n. */
const lebarJejak = (abu, n) => barisFrame(abu, n).filter((v) => v >= 16).length;

daftar("(c) panjang jejak blur = kecepatan x sudut rana: lebar = 40 + v x s x (N-1)/N, toleransi 2,5 px", async () => {
  const N = 8;
  // [kecepatan px/frame, sudut, frame yang diukur]; v x s = panjang rana dalam piksel: 12, 24, 24
  const kasus = [[24, 180, 3], [48, 180, 1], [24, 360, 3]];
  const lebar = [];
  for (const [v, sudut, n] of kasus) {
    const kom = siapkan(`jejak-${v}-${sudut}`, { kecepatan: v, awal: 10 });
    const out = j(`jejak-${v}-${sudut}.mp4`);
    const md5f = j(`jejak-${v}-${sudut}.md5`);
    const r = await renderKe([kom, "--out", out, "--blur-gerak", String(N), "--sudut-rana", String(sudut), "--crf", "4", "--md5-tangkapan", md5f]);
    tegas(r.kode === 0, `render v=${v} sudut=${sudut} kode ${r.kode}\n${r.err}`);
    tegas(/blur gerak: 8 sampel per frame, sudut rana \d+ derajat/.test(r.err) && /blur gerak 8 sampel @ \d+ derajat/.test(r.err), `pesan blur:\n${r.err}`);
    const baris = readFileSync(md5f, "utf8").trim().split("\n");
    tegas(baris.length === 4 * N && baris[0].startsWith("0.0 ") && baris[N].startsWith("1.0 ") && baris.at(-1).startsWith(`3.${N - 1} `), `md5 per tangkapan: ${baris.length} baris, ${baris[0]}, ${baris.at(-1)}`);
    const abu = await pikselAbu(out);
    tegas(abu.length === 4 * LEBAR * TINGGI, `4 frame keluaran: ${abu.length}`);
    const harapan = SISI + v * (sudut / 360) * (N - 1) / N;
    const e = lebarJejak(abu, n);
    lebar.push(e);
    tegas(Math.abs(e - harapan) <= 2.5, `v=${v} sudut=${sudut}: lebar ${e} px, diharapkan ${harapan.toFixed(2)} +-2,5`);
    const baru = barisFrame(abu, n);
    tegas(Math.max(...baru) >= 250, `plateau putih tetap utuh (bobot rata, kecerahan tidak menumpuk): maks ${Math.max(...baru)}`);
    tegas(baru.filter((x) => x >= 40 && x <= 215).length >= 8, "ada lereng bertingkat di tepi (bukan tepi tegas)");
  }
  tegas(lebar[1] - SISI > 1.7 * (lebar[0] - SISI), `jejak v=48 sekitar dua kali v=24 (sudut sama): ${lebar}`);
  tegas(lebar[2] - SISI > 1.7 * (lebar[0] - SISI), `jejak sudut 360 sekitar dua kali sudut 180 (v sama): ${lebar}`);
  // kontrol: tanpa blur tepi tegas 40 px
  const tegasOut = j("tanpa-blur.mp4");
  const r = await renderKe([siapkan("tanpa-blur", { kecepatan: 24 }), "--out", tegasOut, "--crf", "4"]);
  tegas(r.kode === 0, `render tanpa blur kode ${r.kode}\n${r.err}`);
  const e0 = lebarJejak(await pikselAbu(tegasOut), 3);
  tegas(Math.abs(e0 - SISI) <= 2.5, `tanpa blur lebar ${e0} px, diharapkan ${SISI}`);
});

// ---------------------------------------------------------------------------------------------- (d)
daftar("(d) objek diam: MP4 dengan blur sama persis dengan tanpa blur; subFrame: true saja tidak mengubah byte", async () => {
  const diam = siapkan("diam", { kecepatan: 0 });
  const diamTanpaSub = siapkan("diam-tanpa-sub", { kecepatan: 0, subFrame: false });
  const [a, b, c, d] = await Promise.all([
    renderKe([diam, "--out", j("diam-polos.mp4")]),
    renderKe([diam, "--out", j("diam-blur4.mp4"), "--blur-gerak", "4"]),
    renderKe([diam, "--out", j("diam-blur7.mp4"), "--blur-gerak", "7", "--sudut-rana", "270"]),
    renderKe([diamTanpaSub, "--out", j("diam-tanpa-sub.mp4")]),
  ]);
  for (const r of [a, b, c, d]) tegas(r.kode === 0, `render kode ${r.kode}\n${r.err}`);
  const polos = await md5Berkas(j("diam-polos.mp4"));
  tegas(await md5Berkas(j("diam-blur4.mp4")) === polos, "objek diam, N=4 sudut 180: MP4 harus identik dengan tanpa blur");
  tegas(await md5Berkas(j("diam-blur7.mp4")) === polos, "objek diam, N=7 sudut 270: MP4 harus identik dengan tanpa blur");
  tegas(await md5Berkas(j("diam-tanpa-sub.mp4")) === polos, "subFrame: true tidak mengubah byte MP4 saat flag mati");
  // gerak: render tanpa blur dari komposisi ber-subFrame sama dengan komposisi tanpa subFrame
  const [p, q] = await Promise.all([
    renderKe([mulus, "--out", j("gerak-sub.mp4"), "--paralel", "1"]),
    renderKe([tanpaSub, "--out", j("gerak-tanpa-sub.mp4"), "--paralel", "1"]),
  ]);
  tegas(p.kode === 0 && q.kode === 0, `render gerak tanpa blur: ${p.kode}/${q.kode}\n${p.err}\n${q.err}`);
  tegas(await md5Berkas(j("gerak-sub.mp4")) === await md5Berkas(j("gerak-tanpa-sub.mp4")), "gerak tanpa blur: subFrame: true tidak mengubah byte");
});

// ---------------------------------------------------------------------------------------------- (e)
daftar("(e) determinisme: dua render blur byte-identik, --paralel 1 vs 3 (tiga segmen) identik, berbeda dari tanpa blur", async () => {
  const kom = siapkan("paralel", { kecepatan: 9, durasi: 12 });
  const [a, b, c, d] = await Promise.all([
    renderKe([kom, "--out", j("p1.mp4"), "--blur-gerak", "3", "--paralel", "1"]),
    renderKe([kom, "--out", j("p1b.mp4"), "--blur-gerak", "3", "--paralel", "1"]),
    renderKe([kom, "--out", j("p3.mp4"), "--blur-gerak", "3", "--paralel", "3"]),
    renderKe([kom, "--out", j("polos.mp4"), "--paralel", "1"]),
  ]);
  for (const r of [a, b, c, d]) tegas(r.kode === 0, `render kode ${r.kode}\n${r.err}`);
  tegas(/\(3 segmen, 3 pekerja\)/.test(c.err) && /\(3 segmen, 1 pekerja\)/.test(a.err), `jumlah segmen dan pekerja:\n${a.err}\n${c.err}`);
  const m = await md5Berkas(j("p1.mp4"));
  tegas(await md5Berkas(j("p1b.mp4")) === m, "dua render blur identik byte");
  tegas(await md5Berkas(j("p3.mp4")) === m, "paralel 3 identik dengan paralel 1");
  tegas(await md5Berkas(j("polos.mp4")) !== m, "blur mengubah keluaran benda bergerak");
  const probe = await jalankan(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries", "stream=nb_read_packets,r_frame_rate,duration", "-of", "json", j("p3.mp4")]);
  const s = JSON.parse(probe.out).streams[0];
  tegas(s.nb_read_packets === "12" && s.r_frame_rate === "2/1" && Number(s.duration) === 6, `12 frame pada 2 fps, bukan ${12 * 3}: ${JSON.stringify(s)}`);
});

// ---------------------------------------------------------------------------------------------- (f)
daftar("(f) kunci cache: tanpa blur sama dengan rumus lama, blur membedakan N dan sudut; hit hanya untuk blur yang sama", async () => {
  const dasar = { lingkungan: { skema: 1 }, url: "file:///x/index.html", props: "{}", cfg: { width: 160, height: 90, fps: 2, durationInFrames: 12 }, skala: 1, crf: 18, tangkap: "png", ukuranSegmen: 4 };
  const lama = sha256Teks(JSON.stringify({ lingkungan: dasar.lingkungan, url: dasar.url, props: dasar.props, cfg: dasar.cfg, skala: 1, crf: 18, tangkap: "png", ukuranSegmen: 4 }));
  tegas(kunciGlobal(dasar) === lama, "tanpa blur kunci harus sama persis dengan rumus sebelum KP-135");
  const kunci = new Set([
    kunciGlobal(dasar),
    kunciGlobal({ ...dasar, blur: { sampel: 4, sudut: 180 } }),
    kunciGlobal({ ...dasar, blur: { sampel: 4, sudut: 90 } }),
    kunciGlobal({ ...dasar, blur: { sampel: 8, sudut: 180 } }),
  ]);
  tegas(kunci.size === 4, "kunci berbeda untuk tanpa blur, N dan sudut berbeda");

  const kom = siapkan("cache", { kecepatan: 9, durasi: 12 });
  const cache = j("cache-segmen");
  const bandingkan = async (...tambahan) => renderKe([kom, "--paralel", "2", "--cache-segmen", "--cache-dir", cache, ...tambahan]);
  const a = await bandingkan("--out", j("c1.mp4"), "--blur-gerak", "3");
  tegas(a.kode === 0 && /cache segmen: 0 hit, 3 render/.test(a.err), `render awal ber-cache:\n${a.err}`);
  const b = await bandingkan("--out", j("c2.mp4"), "--blur-gerak", "3");
  tegas(b.kode === 0 && /cache segmen: 3 hit, 0 render/.test(b.err), `render ulang harus hit semua:\n${b.err}`);
  tegas(await md5Berkas(j("c1.mp4")) === await md5Berkas(j("c2.mp4")), "render dari cache byte-identik");
  const polos = await bandingkan("--out", j("c3.mp4"));
  tegas(polos.kode === 0 && /cache segmen: 0 hit, 3 render/.test(polos.err), `tanpa blur tidak memakai segmen blur:\n${polos.err}`);
  const lain = await bandingkan("--out", j("c4.mp4"), "--blur-gerak", "4");
  tegas(lain.kode === 0 && /cache segmen: 0 hit, 3 render/.test(lain.err), `N lain tidak memakai segmen blur N=3:\n${lain.err}`);
  const sudut = await bandingkan("--out", j("c5.mp4"), "--blur-gerak", "3", "--sudut-rana", "90");
  tegas(sudut.kode === 0 && /cache segmen: 0 hit, 3 render/.test(sudut.err), `sudut lain tidak memakai segmen blur sudut 180:\n${sudut.err}`);
  const tanpaCache = await renderKe([kom, "--out", j("c6.mp4"), "--blur-gerak", "3", "--paralel", "1"]);
  tegas(tanpaCache.kode === 0 && await md5Berkas(j("c6.mp4")) === await md5Berkas(j("c1.mp4")), "render tanpa cache byte-identik dengan render ber-cache");
});

// ---------------------------------------------------------------------------------------------- (g)
daftar("(g) penolakan kode 2 sebelum Chromium; komposisi tanpa subFrame ditolak kode 2 tanpa keluaran dan kunci", async () => {
  const palsu = pelunculPalsu(); // dipanggil hanya bila validasi lolos; kode 1 = sampai ke Chromium
  const sebelumChromium = [
    [["--blur-gerak", "1"], /--blur-gerak tidak valid/],
    [["--blur-gerak", "17"], /--blur-gerak harus 2\.\.16/],
    [["--blur-gerak", "2.5"], /--blur-gerak tidak valid/],
    [["--blur-gerak", "abc"], /--blur-gerak tidak valid/],
    [["--blur-gerak", "4", "--sudut-rana", "0"], /--sudut-rana tidak valid/],
    [["--blur-gerak", "4", "--sudut-rana", "361"], /--sudut-rana harus 1\.\.360/],
    [["--sudut-rana", "180"], /--sudut-rana butuh --blur-gerak/],
    [["--blur-gerak", "4", "--still", "1"], /tidak bisa dipakai bersama --still/],
    [["--blur-gerak", "4", "--format", "webm", "--out", j("x.webm")], /--blur-gerak hanya untuk --format mp4/],
    [["--blur-gerak", "4", "--format", "png", "--out", j("x-png")], /--blur-gerak hanya untuk --format mp4/],
    [["--blur-gerak", "4", "--format", "gif", "--out", j("x.gif")], /--blur-gerak hanya untuk --format mp4/],
  ];
  for (const [args, pola] of sebelumChromium) {
    const keluar = args.includes("--out") ? [] : ["--out", j("tolak.mp4")];
    const r = await renderKe([mulus, ...args, ...keluar, "--browser", palsu]);
    tegas(r.kode === 2 && pola.test(r.err), `${args.join(" ")}: kode ${r.kode}, pesan:\n${r.err}`);
    tegas(!existsSync(j("tolak.mp4")) && !existsSync(j("tolak.mp4.lock")) && !existsSync(j("x.webm")) && !existsSync(j("x.gif")) && !existsSync(j("x-png")), `${args.join(" ")}: tanpa keluaran dan kunci`);
  }
  // kontrol: kombinasi sah lolos validasi dan baru gagal di peluncur palsu (kode 1)
  const lolos = await renderKe([mulus, "--out", j("tolak.mp4"), "--blur-gerak", "16", "--sudut-rana", "360", "--browser", palsu]);
  tegas(lolos.kode === 1, `kombinasi sah harus mencapai peluncur palsu (kode 1): ${lolos.kode}\n${lolos.err}`);
  // komposisi tanpa subFrame: ditolak setelah probe (satu-satunya yang membaca pernyataan komposisi), sebelum pekerja
  const r = await renderKe([tanpaSub, "--out", j("tanpa-dukungan.mp4"), "--blur-gerak", "4"]);
  tegas(r.kode === 2 && /subFrame: true/.test(r.err) && /--blur-gerak/.test(r.err), `komposisi tanpa subFrame: kode ${r.kode}\n${r.err}`);
  tegas(!/frame \d+\/\d+/.test(r.err) && !existsSync(j("tanpa-dukungan.mp4")) && !existsSync(j("tanpa-dukungan.mp4.lock")) && !existsSync(j("tanpa-dukungan.mp4.sementara")), "tanpa pekerja, keluaran, kunci, atau berkas sementara");
});

const t0 = Date.now();
let gagal = 0;
try {
  for (const [nama, fn] of uji) {
    const t = Date.now();
    try {
      await fn();
      console.log(`LOLOS  ${nama} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    } catch (e) {
      gagal++;
      console.log(`GAGAL  ${nama}: ${e.message}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${uji.length - gagal}/${uji.length} lolos, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(gagal ? 1 : 0);
