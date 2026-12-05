#!/usr/bin/env bun
/**
 * uji-panduan.mjs — uji templat video panduan langkah (templates/panduan-langkah):
 * pencarian kotak menurut label (fail-closed), jadwal dan keadaan per frame (murni), pembangun
 * (bangun.mjs), props.json yang sinkron, still render (ukuran, sorotan di elemen yang benar,
 * identik byte pada dua render), dan halaman pemutar di Chromium (bab, track caption, lompat bab).
 * Butuh Chromium dan ffmpeg. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-panduan.mjs
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { cariBrowser } from "./browser.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirT = join(akar, "templates", "panduan-langkah");
const renderMjs = join(akar, "scripts", "render.mjs");
const bangunMjs = join(dirT, "bangun.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-panduan-"));
const j = (...p) => join(tmp, ...p);

// runtime.js dan panduan.js adalah skrip browser; dimuat dengan window sementara
function muat(jalur) {
  const sebelum = globalThis.window;
  globalThis.window = { location: { search: "" } };
  try {
    return createRequire(import.meta.url)(jalur);
  } finally {
    if (sebelum === undefined) delete globalThis.window;
    else globalThis.window = sebelum;
  }
}
const RT = muat(join(akar, "scripts", "runtime.js"));
const PL = muat(join(dirT, "panduan.js"));
const bangun = await import(bangunMjs);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
function galat(fn, kata, nama) {
  try { fn(); } catch (e) {
    tegas(e.message.includes(kata), `${nama}: pesan "${e.message}" tanpa "${kata}"`);
    return e.message;
  }
  throw new Error(`${nama}: tidak melempar galat`);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const bacaJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const salin = (o) => JSON.parse(JSON.stringify(o));

const naskah = bacaJson(join(dirT, "naskah.json"));
const manifest = bacaJson(join(dirT, "manifest.json"));
const propsBerkas = join(dirT, "props.json");
const tabel = bacaJson(join(akar, "data", "audiens.json"));
const props = bangun.gabungProps(naskah, manifest, tabel);
const R = PL.rencana(props, { durasiBaca: RT.durasiBaca });
const FPS = R.fps;

function pngUkuran(buf) {
  tegas(buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a", "bukan PNG");
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}
async function still(frame, keluar, berkasProps = propsBerkas) {
  const r = await jalankan(["bun", renderMjs, join(dirT, "index.html"), "--props-file", berkasProps, "--still", String(frame), "--out", keluar]);
  tegas(r.kode === 0, `render still ${frame} exit ${r.kode}: ${r.err}`);
  return readFileSync(keluar);
}
async function piksel(png, x, y) {
  const r = Bun.spawn(["ffmpeg", "-v", "error", "-i", png, "-vf", `crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { stdout: "pipe", stderr: "pipe" });
  const buf = Buffer.from(await new Response(r.stdout).arrayBuffer());
  await r.exited;
  tegas(buf.length === 3, `piksel (${x},${y}) tidak terbaca`);
  return [buf[0], buf[1], buf[2]];
}

const uji = [];
const daftar = (nama, fn) => uji.push([nama, fn]);

daftar("(a) cariKotak: label ditemukan persis; label atau layar yang tidak ada gagal dan menyebut daftar", () => {
  const k = PL.cariKotak(manifest, "masuk", "Kolom surel");
  tegas(k.label === "Kolom surel" && k.w > 0 && k.h > 0, "kotak Kolom surel tidak sesuai");
  k.x = -1; // salinan: tidak boleh mengubah manifest
  tegas(PL.cariKotak(manifest, "masuk", "Kolom surel").x !== -1, "cariKotak harus mengembalikan salinan");
  const pesan = galat(() => PL.cariKotak(manifest, "masuk", "Tombol Keluar"), 'label "Tombol Keluar" tidak ada di layar "masuk"', "label hilang");
  for (const l of ["Kolom surel", "Kolom kata sandi", "Tombol Masuk"]) tegas(pesan.includes(`"${l}"`), `daftar label tanpa ${l}: ${pesan}`);
  galat(() => PL.cariKotak(manifest, "masuk", "kolom surel"), "tidak ada", "huruf kecil berbeda = label lain (tanpa pencocokan longgar)");
  const p2 = galat(() => PL.cariKotak(manifest, "tak-ada", "x"), 'layar "tak-ada" tidak ada', "layar hilang");
  tegas(p2.includes('"masuk"') && p2.includes('"beranda"'), `daftar layar tanpa isi: ${p2}`);
});

daftar("(b) manifest: periksaManifest menolak bentuk salah; manifest contoh sah, 2 sampai 6 kotak per layar", () => {
  tegas(manifest.tangkapan.every((t) => t.kotak.length >= 2 && t.kotak.length <= 6), "tiap layar contoh butuh 2 sampai 6 kotak");
  const m = salin(manifest);
  m.tangkapan[0].kotak[0].w = 0;
  galat(() => PL.periksaManifest(m), "x, y, w, h", "w nol");
  const m2 = salin(manifest);
  m2.tangkapan[0].kotak[1].label = m2.tangkapan[0].kotak[0].label;
  galat(() => PL.periksaManifest(m2), "duplikat", "label duplikat");
  const m3 = salin(manifest);
  m3.tangkapan[0].kotak[0].x = 1900;
  galat(() => PL.periksaManifest(m3), "keluar dari gambar", "kotak di luar gambar");
  galat(() => PL.periksaManifest({ tangkapan: [] }), "tidak kosong", "tangkapan kosong");
  for (const t of manifest.tangkapan) {
    const [w, h] = pngUkuran(readFileSync(join(dirT, t.berkas)));
    tegas(w === t.lebar && h === t.tinggi, `${t.berkas}: PNG ${w}x${h}, manifest ${t.lebar}x${t.tinggi}`);
  }
});

daftar("(c) rencana: label fokus salah menghentikan pembangunan dengan daftar label; bagian lain divalidasi", () => {
  const n = salin(naskah);
  n.adegan[2].kalimat[1].fokus = "Kolom password";
  const pesan = galat(() => bangun.gabungProps(n, manifest, tabel), 'label "Kolom password" tidak ada di layar "masuk"', "fokus salah");
  tegas(pesan.includes('"Tombol Masuk"'), `pesan tanpa daftar label: ${pesan}`);
  const n2 = salin(naskah); n2.adegan[1].bab = "b9";
  galat(() => bangun.gabungProps(n2, manifest, tabel), 'bab "b9" tidak ada', "bab tak dikenal");
  const n3 = salin(naskah); n3.adegan[2].kalimat[0].langkah = "x".repeat(PL.konstanta.MAKS_LANGKAH + 1);
  galat(() => bangun.gabungProps(n3, manifest, tabel), "maksimum", "langkah terlalu panjang");
  const n4 = salin(naskah); n4.adegan[2].layar = "tak-ada";
  galat(() => bangun.gabungProps(n4, manifest, tabel), 'layar "tak-ada" tidak ada', "layar tak dikenal");
  const n5 = salin(naskah); n5.adegan[2].kalimat = [];
  galat(() => bangun.gabungProps(n5, manifest, tabel), "kalimat[] wajib", "layar tanpa kalimat");
  const n6 = salin(naskah); n6.profil = ["tak-ada"];
  galat(() => bangun.gabungProps(n6, manifest, tabel), "tidak dikenal", "profil tak dikenal");
});

daftar("(d) bangun.mjs: label salah = exit 2, daftar label di stderr, tidak ada berkas keluaran", async () => {
  const n = salin(naskah);
  n.adegan[2].kalimat[0].fokus = "Kolom tidak ada";
  writeFileSyncJson(j("rusak.json"), n);
  const r = await jalankan(["bun", bangunMjs, "--naskah", j("rusak.json"), "--out", j("keluar-rusak")]);
  tegas(r.kode === 2, `exit ${r.kode}`);
  tegas(r.err.includes('label "Kolom tidak ada"') && r.err.includes('"Kolom surel"'), `stderr: ${r.err}`);
  tegas(!existsSync(j("keluar-rusak")), "folder keluaran tidak boleh dibuat saat galat");
});

daftar("(e) rencana: aturan durasi, nomor langkah per bab, cue, dan jadwal bab", () => {
  const K = PL.konstanta;
  // nomor langkah mulai 1 di tiap bab; kalimat tanpa langkah tidak bernomor
  const layar = R.adegan.filter((a) => a.jenis === "layar");
  tegas(layar.length === 2, "dua adegan layar");
  tegas(layar[0].kalimat.map((k) => k.nomor).join() === "1,2,3", `nomor bab 1: ${layar[0].kalimat.map((k) => k.nomor)}`);
  tegas(layar[1].kalimat.map((k) => k.nomor).join() === "1,0", `nomor bab 2: ${layar[1].kalimat.map((k) => k.nomor)}`);
  // durasi kalimat = jepit(karakter / cps, 2,5 .. 9) + 0,8 detik
  const cps = R.cps;
  tegas(cps === 14, `cps efektif ${cps} (paling ketat umum 17 dan lansia 14)`);
  for (const A of R.adegan) for (const k of A.kalimat) {
    const harap = Math.round((Math.min(K.MAKS_DETIK, Math.max(K.MIN_DETIK, Array.from(k.teks).length / cps)) + K.HOLD_DETIK) * FPS);
    tegas(k.durasi === harap, `durasi "${k.teks}": ${k.durasi}, harapan ${harap}`);
  }
  // durasi eksplisit mengalahkan aturan teks
  const p = salin(props); p.adegan[2].kalimat[2].durasi = 7;
  const R2 = PL.rencana(p, { durasiBaca: RT.durasiBaca });
  tegas(R2.adegan[2].kalimat[2].durasi === 7 * FPS, "durasi eksplisit tidak dipakai");
  // jadwal bersambung tanpa celah dan total sama dengan jumlah adegan
  let t = 0;
  for (const A of R.adegan) { tegas(A.mulai === t, `adegan ${A.indeks} mulai ${A.mulai} bukan ${t}`); t += A.durasi; }
  tegas(R.total === t, "total frame");
  tegas(R.total >= 30 * FPS && R.total <= 45 * FPS, `durasi contoh ${(R.total / FPS).toFixed(1)} s di luar 30 sampai 45 s`);
  tegas(R.bab.every((b) => b.mulai >= 0 && b.akhir > b.mulai), "bab tanpa jadwal");
  // cue: urut, tidak tumpang tindih, dan dalam batas cps (durasi cue >= karakter / cps)
  for (let i = 0; i < R.cues.length; i++) {
    const c = R.cues[i];
    tegas(c.akhir > c.mulai, `cue ${i} durasi nol`);
    if (i) tegas(c.mulai >= R.cues[i - 1].akhir - 1e-9, `cue ${i} tumpang tindih`);
    tegas(Array.from(c.teks).length / (c.akhir - c.mulai) <= cps + 1e-9, `cue ${i} melebihi ${cps} cps`);
  }
});

daftar("(f) keadaanLayar: murni, sorotan tepat di elemen berlabel, lencana tidak menutup elemen atau panel", () => {
  const bingkai = { W: 1920, H: 1080 };
  const aman = RT.areaAman(1920, 1080).grafis;
  const panel = { x: 120, y: 806, w: 1680, h: 200 };
  let sorotCek = 0;
  for (const A of R.adegan.filter((a) => a.jenis === "layar")) {
    for (let f = 0; f < A.durasi; f++) {
      const S = PL.keadaanLayar(A, f, bingkai);
      tegas(JSON.stringify(S) === JSON.stringify(PL.keadaanLayar(A, f, bingkai)), `frame ${f}: keadaan tidak murni`);
      tegas(S.gelap >= 0 && S.gelap <= 1, "gelap di luar 0..1");
      if (f === 0 || f === A.durasi - 1) tegas(S.gelap > 0.5, `adegan ${A.indeks} frame ${f}: harus hampir gelap (pudar lewat gelap)`);
      if (S.sorot && S.sorot.alfa >= 0.999) {
        const k = A.kalimat[S.kalimat];
        const c = PL.keLayar(S.kamera, k.kotak.x + k.kotak.w / 2, k.kotak.y + k.kotak.h / 2, 1920);
        // pusat sorotan = pusat kotak berlabel di layar (kamera yang sedang bergerak boleh bergeser dalam pembulatan)
        if (f - A.kalimat[S.kalimat].mulai >= PL.konstanta.GERAK) {
          tegas(Math.abs(S.sorot.x + S.sorot.w / 2 - c.x) <= 1 && Math.abs(S.sorot.y + S.sorot.h / 2 - c.y) <= 1, `adegan ${A.indeks} frame ${f}: sorotan tidak berpusat di "${k.fokus}"`);
          sorotCek++;
        }
        // kotak yang disorot di atas panel langkah
        tegas(S.sorot.y + S.sorot.h <= panel.y, `adegan ${A.indeks} frame ${f}: sorotan menyentuh panel`);
        if (S.lencana) {
          const pos = PL.posisiLencana(S.sorot, 104, aman, panel, 22);
          const b = { x: pos.x, y: pos.y, w: 104, h: 104 };
          const ir = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
          tegas(pos.sisi !== "terpaksa", `adegan ${A.indeks} frame ${f}: lencana tak punya tempat bebas`);
          tegas(!ir(b, S.sorot), `adegan ${A.indeks} frame ${f}: lencana menutup elemen (${pos.sisi})`);
          tegas(!ir(b, panel), `adegan ${A.indeks} frame ${f}: lencana menutup panel`);
          tegas(b.x >= aman.x && b.y >= aman.y && b.x + b.w <= aman.x + aman.w && b.y + b.h <= aman.y + aman.h, `lencana di luar area aman (${pos.sisi})`);
        }
      }
    }
  }
  tegas(sorotCek > 100, `terlalu sedikit frame sorotan yang diperiksa (${sorotCek})`);
  // kamera tidak menyisakan tepi kosong: gambar menutup bingkai selama zoom >= overview
  const A = R.adegan[2], k = A.kalimat[0];
  const sas = PL.kameraSasaran(k.kotak, A.gambar, bingkai);
  tegas(sas.z > 1 && sas.z <= 1.6 + 1e-9, `zoom sasaran ${sas.z}`);
  const kiri = PL.keLayar(sas, 0, 0, 1920), kanan = PL.keLayar(sas, A.gambar.lebar, A.gambar.tinggi, 1920);
  tegas(kiri.x <= 1e-6 && kiri.y <= 1e-6 && kanan.x >= 1920 - 1e-6 && kanan.y >= 1080 - 1e-6, "gambar tidak menutup bingkai");
});

daftar("(g) kurangiGerak: kamera dan kursor berpindah seketika, tanpa riak", () => {
  const A = R.adegan[2], bingkai = { W: 1920, H: 1080, gerak: "kurangiGerak" };
  const kal = A.kalimat[0];
  const sas = PL.kameraSasaran(kal.kotak, A.gambar, bingkai);
  const S0 = PL.keadaanLayar(A, kal.mulai, bingkai);
  tegas(Math.abs(S0.kamera.z - sas.z) < 1e-9 && Math.abs(S0.kamera.cx - sas.cx) < 1e-9, "kamera harus langsung di sasaran");
  let riak = false;
  for (let f = 0; f < A.durasi; f++) if (PL.keadaanLayar(A, f, bingkai).riak) riak = true;
  tegas(!riak, "riak klik harus mati");
  let riakStandar = false;
  for (let f = 0; f < A.durasi; f++) if (PL.keadaanLayar(A, f, { W: 1920, H: 1080 }).riak) riakStandar = true;
  tegas(riakStandar, "profil standar harus punya riak klik");
  tegas(PL.keadaanLayar(A, 0, { W: 1920, H: 1080, gerak: "kurangiGerak" }).gelap > 0.5, "pudar lewat gelap tetap ada");
});

daftar("(h) props.json di folder templat sinkron dengan keluaran bangun.mjs", async () => {
  const r = await jalankan(["bun", bangunMjs, "--out", j("hasil")]);
  tegas(r.kode === 0, `bangun exit ${r.kode}: ${r.err}`);
  tegas(readFileSync(j("hasil", "props.json"), "utf8") === readFileSync(propsBerkas, "utf8"),
    "props.json basi: jalankan bun templates/panduan-langkah/bangun.mjs --sinkron");
  const vtt = readFileSync(j("hasil", "caption.vtt"), "utf8");
  const cues = RT.parseVtt(vtt);
  tegas(cues.length === R.cues.length, `VTT ${cues.length} cue, rencana ${R.cues.length}`);
  tegas(Math.abs(cues[1].mulai - R.cues[1].mulai) < 0.002, "waktu cue VTT berbeda dari rencana");
  tegas(readFileSync(j("hasil", "pemutar.html"), "utf8").includes("addTextTrack"), "pemutar.html tanpa addTextTrack");
});

daftar("(i) still render: kartu bab, langkah bersorot, penutup; dua render identik byte; sorotan di elemen berlabel", async () => {
  const bab = R.adegan.find((a) => a.jenis === "kartu");
  const layar = R.adegan[2];
  const fLangkah = layar.mulai + layar.kalimat[0].mulai + 82; // kalimat 1 sudah diam: sorotan, kursor, lencana, panel
  const penutup = R.adegan[R.adegan.length - 1];
  const bingkai = [bab.mulai + 60, fLangkah, penutup.mulai + 70];
  const a = {};
  for (const f of bingkai) {
    const png = await still(f, j(`s${f}.png`));
    const [w, h] = pngUkuran(png);
    tegas(w === 1920 && h === 1080, `still ${f}: ${w}x${h}`);
    a[f] = png;
  }
  const ulang = await still(fLangkah, j("ulang.png"));
  tegas(Buffer.compare(a[fLangkah], ulang) === 0, "dua render still yang sama tidak identik byte");
  tegas(Buffer.compare(a[bingkai[0]], a[bingkai[2]]) !== 0, "kartu dan penutup tidak boleh sama");
  // cincin sorotan (amber) tepat di atas tepi atas elemen berlabel
  const S = PL.keadaanLayar(layar, fLangkah - layar.mulai, { W: 1920, H: 1080 });
  tegas(S.sorot && S.sorot.alfa === 1, "sorotan harus penuh pada frame uji");
  const [r, g, b] = await piksel(j(`s${fLangkah}.png`), Math.round(S.sorot.x + S.sorot.w / 2), S.sorot.y - 8);
  tegas(Math.abs(r - 251) <= 4 && Math.abs(g - 191) <= 4 && Math.abs(b - 36) <= 4, `cincin sorotan tidak di tempatnya: rgb(${r},${g},${b})`);
  // di dalam elemen "Kolom surel" (putih) pada still: bagian dalam kotak tidak diredupkan
  const [pr, pg, pb] = await piksel(j(`s${fLangkah}.png`), S.sorot.x + S.sorot.w - 40, S.sorot.y + 22);
  tegas(pr > 200 && pg > 200 && pb > 200, `isi kotak yang disorot harus terang: rgb(${pr},${pg},${pb})`);
  const [lr, lg, lb] = await piksel(j(`s${fLangkah}.png`), 40, 540);
  tegas(lr < 150 && lg < 150 && lb < 170, `sekitar kotak harus diredupkan: rgb(${lr},${lg},${lb})`);
});

daftar("(j) pemutar.html di Chromium: bab, track caption dari data tertanam, lompat bab, tanpa galat konsol", async () => {
  const browser = await chromium.launch({ executablePath: cariBrowser(), headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    const galatKonsol = [];
    page.on("pageerror", (e) => galatKonsol.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) galatKonsol.push(m.text()); });
    await page.goto(`file://${j("hasil", "pemutar.html")}`);
    const info = await page.evaluate(() => {
      const v = document.getElementById("video");
      const t = v.textTracks[0];
      return {
        tombol: [...document.querySelectorAll("nav button")].map((b) => b.textContent),
        jumlahTrek: v.textTracks.length, jenis: t && t.kind, bahasa: t && t.language, mode: t && t.mode, cues: t && t.cues.length,
        teksCue: t && t.cues[1] && t.cues[1].text, transkrip: document.querySelectorAll(".transkrip li").length,
        lang: document.documentElement.lang, tautan: [...document.querySelectorAll("#unduh a")].map((a) => a.textContent),
      };
    });
    const babData = R.bab.length + 2; // pengantar dan penutup
    tegas(info.tombol.length === babData, `tombol bab ${info.tombol.length}, harapan ${babData}`);
    tegas(info.jumlahTrek === 1 && info.jenis === "captions" && info.bahasa === "id" && info.mode === "showing", `track: ${JSON.stringify(info)}`);
    tegas(info.cues === R.cues.length && info.teksCue === R.cues[1].teks, `cue ${info.cues}, teks ${info.teksCue}`);
    tegas(info.transkrip === R.cues.length, `transkrip ${info.transkrip} baris, harapan ${R.cues.length}`);
    tegas(info.lang === "id" && info.tautan.length >= 2, "bahasa atau tautan unduh");
    // klik bab ke-2 (Bab 1): fokus keyboard, currentTime dan aria-current
    await page.locator("nav button").nth(1).focus();
    await page.keyboard.press("Enter");
    const setelah = await page.evaluate(() => ({ t: document.getElementById("video").currentTime, aktif: [...document.querySelectorAll("nav button")].findIndex((b) => b.getAttribute("aria-current") === "true") }));
    const mulai = R.adegan.find((a) => a.jenis === "kartu").mulai / FPS;
    tegas(setelah.aktif === 1 && Math.abs(setelah.t - mulai) < 0.05, `setelah Enter: ${JSON.stringify(setelah)}, harapan bab 1 di ${mulai}`);
    await page.keyboard.press("3");
    const lagi = await page.evaluate(() => [...document.querySelectorAll("nav button")].findIndex((b) => b.getAttribute("aria-current") === "true"));
    tegas(lagi === 2, `tombol angka 3 harus memilih bab ke-3, dapat ${lagi}`);
    tegas(!galatKonsol.length, `galat konsol: ${galatKonsol.join(" | ")}`);
  } finally {
    await browser.close();
  }
});

daftar("(k) kontras teks templat memenuhi kontrasTeksMin profil efektif (paling ketat umum dan lansia)", () => {
  const min = props.audiensEfektif.kontrasTeksMin;
  tegas(min === 7, `kontrasTeksMin efektif ${min}`);
  for (const [fg, bg, nama] of [["#f8fafc", "#0b1220", "panel"], ["#ffffff", "#9a3412", "lencana"], ["#cbd5e1", "#16294d", "ringkasan"], ["#fbbf24", "#16294d", "aksen"]]) {
    tegas(RT.kontras(fg, bg) >= min, `${nama}: kontras ${RT.kontras(fg, bg).toFixed(2)} < ${min}`);
  }
  // ukuran teks yang dipakai komposisi sama dengan ukuranTeks() untuk pengali efektif pada tiga konteks tonton
  for (const konteks of ["ponselLanskap", "laptop", "tv"]) {
    const a = RT.ukuranTeks(1080, "isi", props.audiensEfektif.pengaliUkuranTeks, konteks).px;
    const b = RT.ukuranTeks(1080, "isi", RT.ukuranTeks.pengaliAudiens.lansia, konteks).px;
    tegas(a === b, `isi ${konteks}: ${a} px bukan ${b} px (lansia)`);
  }
  const isi = RT.ukuranTeks(1080, "isi", props.audiensEfektif.pengaliUkuranTeks, props.konteks).px;
  tegas(isi >= 73, `teks panel ${isi} px, minimal 73 px untuk lansia pada ponsel lanskap`);
});

daftar("(l) templat tidak memuat jalur lokal atau URL selain example.* (data fiktif, tanpa jaringan luar)", () => {
  const terlarang = [/\/home\//, /https?:\/\/(?!example\.|www\.w3\.org|github\.com\/ahliweb\/awvd)/i];
  for (const f of readdirSync(dirT).filter((n) => /\.(html|mjs|js|json|md)$/.test(n))) {
    const isi = readFileSync(join(dirT, f), "utf8");
    for (const re of terlarang) tegas(!re.test(isi), `${f} cocok ${re}`);
  }
});

function writeFileSyncJson(f, o) { writeFileSync(f, JSON.stringify(o)); }

let gagal = 0;
try {
  for (const [nama, fn] of uji) {
    try {
      await fn();
      console.log(`ok   ${nama}`);
    } catch (e) {
      gagal++;
      console.log(`GAGAL ${nama}\n      ${String(e.message).split("\n").join("\n      ")}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(gagal ? `\n${gagal} uji gagal` : `\nsemua ${uji.length} uji lolos`);
process.exit(gagal ? 1 : 0);
