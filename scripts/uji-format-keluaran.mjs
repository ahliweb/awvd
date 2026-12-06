#!/usr/bin/env bun
/**
 * uji-format-keluaran.mjs — format keluaran render.mjs (`--format mp4|webm|png|gif`, KP-134):
 *   (a) webm: VP9 beralfa. ffprobe: codec vp9, ukuran, 12 paket, tag AlphaMode; dekoder libvpx-vp9 melapor
 *       yuva420p; piksel latar halaman alfa 0 dan piksel komposisi alfa 255; tanpa trek audio; dua render
 *       byte-identik, juga dengan --paralel 3 (diabaikan dengan peringatan) dan --cache-segmen (diabaikan);
 *   (b) webm + --audio: trek Opus 48 kHz stereo, alfa video tetap utuh (tag dan piksel), dua render byte-identik;
 *   (c) png: folder frame-<nomor>.png sejumlah rentang, rgba, alfa asli, urutan benar; --paralel 1 dan 3 (tiga
 *       segmen) byte-identik per berkas; render ulang menimpa frame lama tetapi tidak menyentuh berkas lain;
 *       --dari/--sampai dan --skala 0.5 (jalur ffmpeg) memberi jumlah dan ukuran yang benar;
 *   (d) gif: 12 frame, ukuran benar, palet dua-pass (isi frame benar, latar opak putih), dua render byte-identik,
 *       --skala 0.5 memperkecil;
 *   (e) mp4: `--format mp4` eksplisit byte-identik dengan tanpa flag; h264 yuv420p BT.709 tanpa alfa;
 *   (f) kombinasi tidak sah keluar dengan kode 2 SEBELUM Chromium (peluncur palsu tidak pernah dipanggil), tanpa
 *       berkas keluaran, tanpa kunci; folder png berisi berkas asing tidak disentuh;
 *   (g) kunci keluaran png: `<folder>.lock` ditolak dengan kode 4 tanpa menyentuh folder, dan hilang setelah render.
 * Komposisi mungil 160x90 berlatar halaman transparan. Tanpa jaringan dan tanpa dependensi tambahan.
 * Exit 0 bila semua lolos, 1 bila ada yang gagal. Byte MP4 bawaan terhadap versi sebelum fitur ini dibuktikan di
 * PR (render yang sama dari main dan dari branch), karena butuh salinan skrip lama.
 *
 *   bun scripts/uji-format-keluaran.mjs
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ambilKunci, KODE_KUNCI } from "./kunci-keluaran.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const runtimeJs = join(akar, "scripts", "runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-format-"));
const j = (...p) => join(tmp, ...p);

const LEBAR = 160;
const TINGGI = 90;
const FRAME = 12;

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
const md5Teks = (b) => new Bun.CryptoHasher("md5").update(b).digest("hex");
const md5Berkas = async (f) => md5Teks(await Bun.file(f).bytes());
const md5Folder = async (d) => {
  const nama = readdirSync(d).sort();
  return Promise.all(nama.map(async (n) => `${n} ${await md5Berkas(join(d, n))}`));
};

async function ffprobe(file, ekstra = []) {
  const r = await jalankan(["ffprobe", "-v", "error", ...ekstra, "-count_packets", "-show_streams", "-show_format", "-of", "json", file]);
  tegas(r.kode === 0, `ffprobe ${file} gagal: ${r.err}`);
  return JSON.parse(r.out);
}
const strm = (jj, jenis) => jj.streams.find((s) => s.codec_type === jenis);
const tag = (s, nama) => Object.entries(s.tags ?? {}).find(([k]) => k.toLowerCase() === nama.toLowerCase())?.[1];

/** Dekode frame ke-n menjadi RGBA mentah (webm beralfa butuh dekoder libvpx-vp9 eksplisit). */
async function pikselFrame(file, n, { vp9 = false, lebar = LEBAR, tinggi = TINGGI } = {}) {
  const r = await jalankan(["ffmpeg", "-v", "error", ...(vp9 ? ["-c:v", "libvpx-vp9"] : []), "-i", file,
    "-vf", `select=eq(n\\,${n})`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { biner: true });
  tegas(r.kode === 0 && r.out.length === lebar * tinggi * 4, `dekode ${file} frame ${n}: kode ${r.kode}, ${r.out.length} byte ${r.err}`);
  return (x, y) => [...r.out.subarray((y * lebar + x) * 4, (y * lebar + x) * 4 + 4)];
}
const dekat = (a, b, t = 12) => a.every((v, i) => Math.abs(v - b[i]) <= t);

// Halaman TANPA latar (transparan saat tangkapan webm/png): persegi oranye tetap di (20..80, 20..50) dan
// persegi biru kecil yang bergeser 10 px per frame di baris bawah (frame n berada di x = 10n .. 10n+19).
function siapkanKomposisi(nama, { fps = 2, durasi = FRAME } = {}) {
  const d = j(nama);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0">
<div style="position:absolute;left:20px;top:20px;width:60px;height:30px;background:#f80"></div>
<div id="k" style="position:absolute;top:60px;width:20px;height:20px;background:#08f"></div>
<script src="${runtimeJs}"></script><script>defineVideo({ width: ${LEBAR}, height: ${TINGGI}, fps: ${fps}, durationInFrames: ${durasi}, render(f) {
document.getElementById("k").style.left = (f * 10) + "px";
} });</script>`);
  return join(d, "index.html");
}
const komposisi = siapkanKomposisi("kom"); // fps 2: ukuran segmen tetap 4 frame, jadi 3 segmen untuk png

function pelunculPalsu() {
  const exe = j("chrome-palsu.sh");
  writeFileSync(exe, "#!/bin/sh\nexit 1\n");
  chmodSync(exe, 0o755);
  return exe;
}

async function siapkanAudio() {
  const f = j("nada.wav");
  const r = await jalankan(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=8:sample_rate=44100", "-ac", "1", f]);
  tegas(r.kode === 0 && existsSync(f), `audio uji gagal dibuat: ${r.err}`);
  return f;
}

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

// Hasil render yang dipakai bersama (dirender serentak per kelompok agar uji tetap cepat)
const R = {};
const tunggu = async (r, ket) => {
  const h = await r;
  tegas(h.kode === 0, `${ket}: kode ${h.kode}\n${h.err}`);
  return h;
};

daftar("render kelompok 1: webm (dua kali, satu dengan --paralel 3 dan --cache-segmen), webm + audio (dua kali)", async () => {
  const nada = await siapkanAudio();
  const cacheDir = j("cache-webm");
  const [w1, w2, a1, a2] = await Promise.all([
    renderKe([komposisi, "--format", "webm", "--out", j("w1.webm")]),
    renderKe([komposisi, "--format", "webm", "--out", j("w2.webm"), "--paralel", "3", "--cache-segmen", "--cache-dir", cacheDir]),
    renderKe([komposisi, "--format", "webm", "--audio", nada, "--out", j("a1.webm")]),
    renderKe([komposisi, "--format", "webm", "--audio", nada, "--out", j("a2.webm")]),
  ]);
  for (const [r, k] of [[w1, "webm 1"], [w2, "webm 2"], [a1, "webm audio 1"], [a2, "webm audio 2"]]) tegas(r.kode === 0, `${k}: kode ${r.kode}\n${r.err}`);
  R.w2 = w2;
  R.cacheDir = cacheDir;
});

daftar("(a) webm: vp9 beralfa (yuva420p), 12 paket, tag AlphaMode, tanpa audio; piksel alfa 0 di latar dan 255 di komposisi", async () => {
  const p = await ffprobe(j("w1.webm"));
  const v = strm(p, "video");
  tegas(v && v.codec_name === "vp9" && v.width === LEBAR && v.height === TINGGI, `video: ${JSON.stringify(v)}`);
  tegas(Number(v.nb_read_packets) === FRAME, `paket video ${v.nb_read_packets}, seharusnya ${FRAME}`);
  tegas(!strm(p, "audio"), "webm tanpa --audio tidak punya trek audio");
  tegas(p.format.format_name.includes("webm"), `wadah: ${p.format.format_name}`);
  tegas(tag(v, "alpha_mode") === "1", `tag AlphaMode: ${JSON.stringify(v.tags)}`);
  const dek = await jalankan(["ffmpeg", "-hide_banner", "-c:v", "libvpx-vp9", "-i", j("w1.webm"), "-frames:v", "1", "-f", "null", "-"]);
  tegas(/Video: vp9[^\n]*yuva420p/.test(dek.err), `dekoder libvpx-vp9 harus melapor yuva420p:\n${dek.err}`);
  const f0 = await pikselFrame(j("w1.webm"), 0, { vp9: true });
  tegas(f0(150, 10)[3] === 0, `latar halaman harus transparan: ${f0(150, 10)}`);
  tegas(f0(50, 35)[3] === 255 && dekat(f0(50, 35), [255, 136, 0, 255]), `persegi oranye harus opak: ${f0(50, 35)}`);
  const f11 = await pikselFrame(j("w1.webm"), 11, { vp9: true });
  tegas(f11(120, 70)[3] === 255 && dekat(f11(120, 70), [0, 136, 255, 255]), `persegi biru frame 11 di x=120: ${f11(120, 70)}`);
  tegas(f11(10, 70)[3] === 0, `x=10 pada frame 11 kosong (transparan): ${f11(10, 70)}`);
  tegas(f0(10, 70)[3] === 255, `persegi biru frame 0 di x=10: ${f0(10, 70)}`);
});

daftar("(a) webm: dua render byte-identik, juga dengan --paralel 3 (diabaikan, peringatan) dan --cache-segmen (diabaikan, tanpa folder cache)", async () => {
  const [a, b] = [await md5Berkas(j("w1.webm")), await md5Berkas(j("w2.webm"))];
  tegas(a === b, `webm tidak identik: ${a} vs ${b}`);
  tegas(/--paralel diabaikan untuk --format webm/.test(R.w2.err), `peringatan --paralel:\n${R.w2.err}`);
  tegas(/--cache-segmen diabaikan untuk --format webm/.test(R.w2.err), `peringatan --cache-segmen:\n${R.w2.err}`);
  tegas(!existsSync(R.cacheDir), "tidak ada folder cache untuk webm");
  tegas(/\(1 segmen, 1 pekerja\)/.test(R.w2.err) && /format webm/.test(R.w2.err), `ringkasan:\n${R.w2.err}`);
});

daftar("(b) webm + audio: trek Opus 48 kHz stereo, alfa video tetap utuh, dua render byte-identik, tanpa sisa berkas", async () => {
  const p = await ffprobe(j("a1.webm"));
  const v = strm(p, "video");
  const a = strm(p, "audio");
  tegas(v.codec_name === "vp9" && Number(v.nb_read_packets) === FRAME && tag(v, "alpha_mode") === "1", `video: ${JSON.stringify(v)}`);
  tegas(a && a.codec_name === "opus" && Number(a.sample_rate) === 48000 && a.channels === 2, `audio: ${JSON.stringify(a)}`);
  const dur = Number(p.format.duration);
  tegas(Math.abs(dur - FRAME / 2) < 0.05, `durasi ${dur}, seharusnya ${FRAME / 2} (audio 8 s dipotong sepanjang video)`);
  const f0 = await pikselFrame(j("a1.webm"), 0, { vp9: true });
  tegas(f0(150, 10)[3] === 0 && f0(50, 35)[3] === 255, `alfa harus utuh setelah tahap audio: ${f0(150, 10)} ${f0(50, 35)}`);
  tegas(await md5Berkas(j("a1.webm")) === await md5Berkas(j("a2.webm")), "webm + audio tidak identik antar render");
  const sisa = readdirSync(tmp).filter((n) => n.includes(".sementara") || n.endsWith(".lock"));
  tegas(sisa.length === 0, `sisa: ${sisa}`);
});

daftar("(c) png: folder frame-<nomor>.png sejumlah rentang, rgba beralfa asli, urutan benar; --paralel 1 dan 3 (tiga segmen) byte-identik", async () => {
  const [p1, p3] = await Promise.all([
    tunggu(renderKe([komposisi, "--format", "png", "--out", j("p1"), "--paralel", "1"]), "png paralel 1"),
    tunggu(renderKe([komposisi, "--format", "png", "--out", j("p3"), "--paralel", "3"]), "png paralel 3"),
  ]);
  const nama = Array.from({ length: FRAME }, (_, i) => `frame-${String(i).padStart(6, "0")}.png`);
  for (const d of ["p1", "p3"]) tegas(JSON.stringify(readdirSync(j(d)).sort()) === JSON.stringify(nama), `${d}: ${readdirSync(j(d))}`);
  tegas(/\(3 segmen, 3 pekerja\)/.test(p3.err) && /\(3 segmen, 1 pekerja\)/.test(p1.err), `segmen:\n${p1.err}\n${p3.err}`);
  const m1 = await md5Folder(j("p1"));
  const m3 = await md5Folder(j("p3"));
  tegas(JSON.stringify(m1) === JSON.stringify(m3), `PNG tidak identik antar jumlah pekerja:\n${m1.join("\n")}\n--\n${m3.join("\n")}`);
  tegas(new Set(m1.map((l) => l.split(" ")[1])).size === FRAME, "setiap frame berbeda (persegi biru bergeser)");
  const pr = await ffprobe(join(j("p1"), nama[0]));
  const v = strm(pr, "video");
  tegas(v.codec_name === "png" && v.pix_fmt === "rgba" && v.width === LEBAR && v.height === TINGGI, `png: ${JSON.stringify(v)}`);
  const f0 = await pikselFrame(join(j("p1"), nama[0]), 0);
  tegas(f0(150, 10)[3] === 0 && f0(50, 35).join() === "255,136,0,255" && f0(10, 70).join() === "0,136,255,255", `piksel frame 0: ${f0(150, 10)} ${f0(50, 35)} ${f0(10, 70)}`);
  const f11 = await pikselFrame(join(j("p1"), nama[11]), 0);
  tegas(f11(120, 70).join() === "0,136,255,255" && f11(10, 70)[3] === 0, `piksel frame 11 (nomor berkas = nomor frame): ${f11(120, 70)} ${f11(10, 70)}`);
  tegas(!existsSync(j("p1.lock")) && !existsSync(j("p1.sementara")), "tanpa kunci dan folder sementara");
});

daftar("(c) png: render ulang menimpa frame lama dan tidak menyentuh berkas lain; --dari/--sampai dan --skala 0.5", async () => {
  // frame lama dari render sebelumnya (nomor di luar rentang baru) dibuang; hasil sama dengan render pertama
  writeFileSync(join(j("p1"), "frame-000099.png"), "lama");
  const ulang = await renderKe([komposisi, "--format", "png", "--out", j("p1"), "--paralel", "2"]);
  tegas(ulang.kode === 0, `render ulang: ${ulang.kode}\n${ulang.err}`);
  tegas(readdirSync(j("p1")).length === FRAME && !existsSync(join(j("p1"), "frame-000099.png")), `frame lama harus dibuang: ${readdirSync(j("p1"))}`);
  tegas(JSON.stringify(await md5Folder(j("p1"))) === JSON.stringify(await md5Folder(j("p3"))), "render ulang identik dengan sebelumnya");
  // rentang + skala: tiga frame (4..6), 80x45 lewat ffmpeg, nomor tetap nomor frame
  const k = await renderKe([komposisi, "--format", "png", "--out", j("p-kecil"), "--dari", "4", "--sampai", "6", "--skala", "0.5"]);
  tegas(k.kode === 0, `rentang kecil: ${k.kode}\n${k.err}`);
  tegas(JSON.stringify(readdirSync(j("p-kecil")).sort()) === JSON.stringify(["frame-000004.png", "frame-000005.png", "frame-000006.png"]), `berkas: ${readdirSync(j("p-kecil"))}`);
  const v = strm(await ffprobe(join(j("p-kecil"), "frame-000005.png")), "video");
  tegas(v.width === LEBAR / 2 && v.height === TINGGI / 2 && v.pix_fmt === "rgba", `diperkecil: ${JSON.stringify(v)}`);
  const f = await pikselFrame(join(j("p-kecil"), "frame-000005.png"), 0, { lebar: LEBAR / 2, tinggi: TINGGI / 2 });
  tegas(f(75, 5)[3] === 0 && f(35, 17)[3] === 255, `alfa tetap setelah diperkecil: ${f(75, 5)} ${f(35, 17)}`);
});

daftar("(d) gif: 12 frame, ukuran benar, isi dan latar opak putih, dua render byte-identik, --skala 0.5", async () => {
  const [g1, g2, gk] = await Promise.all([
    tunggu(renderKe([komposisi, "--format", "gif", "--out", j("g1.gif")]), "gif 1"),
    tunggu(renderKe([komposisi, "--format", "gif", "--out", j("g2.gif")]), "gif 2"),
    tunggu(renderKe([komposisi, "--format", "gif", "--out", j("gk.gif"), "--skala", "0.5"]), "gif kecil"),
  ]);
  const p = await ffprobe(j("g1.gif"), ["-count_frames"]);
  const v = strm(p, "video");
  tegas(v.codec_name === "gif" && v.width === LEBAR && v.height === TINGGI && Number(v.nb_read_frames) === FRAME, `gif: ${JSON.stringify(v)}`);
  tegas(Math.abs(Number(p.format.duration) - FRAME / 2) < 0.02, `durasi ${p.format.duration}`);
  tegas(await md5Berkas(j("g1.gif")) === await md5Berkas(j("g2.gif")), "gif tidak identik antar render");
  const f0 = await pikselFrame(j("g1.gif"), 0);
  tegas(dekat(f0(50, 35), [255, 136, 0, 255], 4) && f0(150, 10).join() === "255,255,255,255", `piksel frame 0: ${f0(50, 35)} ${f0(150, 10)} (latar gif opak putih)`);
  const f11 = await pikselFrame(j("g1.gif"), 11);
  tegas(dekat(f11(120, 70), [0, 136, 255, 255], 4) && f11(10, 70).join() === "255,255,255,255", `piksel frame 11: ${f11(120, 70)} ${f11(10, 70)}`);
  const vk = strm(await ffprobe(j("gk.gif"), ["-count_frames"]), "video");
  tegas(vk.width === LEBAR / 2 && vk.height === TINGGI / 2 && Number(vk.nb_read_frames) === FRAME, `gif kecil: ${JSON.stringify(vk)}`);
  tegas(!/peringatan: \d+ fps terlalu rapat/.test(g1.err), "2 fps tidak diperingatkan");
});

daftar("(e) mp4: --format mp4 eksplisit byte-identik dengan tanpa flag; h264 yuv420p BT.709 tanpa alfa", async () => {
  const [a, b] = await Promise.all([
    tunggu(renderKe([komposisi, "--out", j("m-bawaan.mp4")]), "mp4 bawaan"),
    tunggu(renderKe([komposisi, "--format", "mp4", "--out", j("m-eksplisit.mp4")]), "mp4 eksplisit"),
  ]);
  tegas(await md5Berkas(j("m-bawaan.mp4")) === await md5Berkas(j("m-eksplisit.mp4")), "mp4 bawaan dan --format mp4 harus identik");
  const v = strm(await ffprobe(j("m-bawaan.mp4")), "video");
  tegas(v.codec_name === "h264" && v.pix_fmt === "yuv420p" && v.color_space === "bt709" && Number(v.nb_read_packets) === FRAME, `mp4: ${JSON.stringify(v)}`);
  const norm = (t) => t.replace(/[\d.]+ (s|fps)/g, "").replace(/m-(bawaan|eksplisit)/g, "m").replace(/format mp4/g, "");
  tegas(norm(a.err).replace(/\n\s*\n/g, "\n") === norm(b.err).replace(/\n\s*\n/g, "\n"), `pesan mp4 harus sama:\n${a.err}\n--\n${b.err}`);
  tegas(!/format /.test(a.err.split("selesai:")[1] ?? ""), `ringkasan mp4 tidak menyebut format:\n${a.err}`);
});

daftar("(f) kombinasi tidak sah: kode 2 sebelum Chromium, tanpa keluaran dan kunci; folder png dengan berkas asing tidak disentuh", async () => {
  const palsu = pelunculPalsu(); // dipanggil hanya bila render lolos validasi dan meluncurkan browser (kode 1)
  const srt = j("t.srt");
  writeFileSync(srt, "1\n00:00:00,000 --> 00:00:01,000\nHalo\n");
  const nada = j("nada.wav");
  mkdirSync(j("asing"));
  writeFileSync(j("asing", "catatan.txt"), "milik pengguna");
  writeFileSync(j("asing", "frame-000001.png"), "lama");
  writeFileSync(j("berkas-biasa"), "x");
  mkdirSync(j("folder-webm.webm"));
  const kasus = [
    ["format tak dikenal", ["--format", "avi", "--out", j("x1.avi")], /--format tidak valid: "avi"/],
    ["webm + subtitle", ["--format", "webm", "--subtitle", srt, "--out", j("x2.webm")], /--subtitle hanya untuk --format mp4/],
    ["png + subtitle", ["--format", "png", "--subtitle", srt, "--out", j("x3")], /--subtitle hanya untuk --format mp4/],
    ["gif + subtitle", ["--format", "gif", "--subtitle", srt, "--out", j("x4.gif")], /--subtitle hanya untuk --format mp4/],
    ["png + audio", ["--format", "png", "--audio", nada, "--out", j("x5")], /--audio hanya untuk --format mp4 dan webm/],
    ["gif + audio", ["--format", "gif", "--audio", nada, "--out", j("x6.gif")], /--audio hanya untuk --format mp4 dan webm/],
    ["png + kenyaringan", ["--format", "png", "--kenyaringan", "web", "--out", j("x7")], /--kenyaringan hanya untuk --format mp4 dan webm/],
    ["gif + kenyaringan", ["--format", "gif", "--kenyaringan", "mati", "--out", j("x8.gif")], /--kenyaringan hanya untuk --format mp4 dan webm/],
    ["webm + tangkap jpeg", ["--format", "webm", "--tangkap", "jpeg", "--out", j("x9.webm")], /--tangkap jpeg membuang alfa/],
    ["png + tangkap jpeg", ["--format", "png", "--tangkap", "jpeg", "--out", j("x10")], /--tangkap jpeg membuang alfa/],
    ["webm + still", ["--format", "webm", "--still", "0", "--out", j("x11.webm")], /tidak bisa dipakai bersama --still/],
    ["png + still", ["--format", "png", "--still", "0", "--out", j("x12")], /tidak bisa dipakai bersama --still/],
    ["webm ke .mp4", ["--format", "webm", "--out", j("x13.mp4")], /--out harus berekstensi \.webm/],
    ["gif ke .webm", ["--format", "gif", "--out", j("x14.webm")], /--out harus berekstensi \.gif/],
    ["webm ke folder", ["--format", "webm", "--out", j("folder-webm.webm")], /--out adalah folder/],
    ["png ke berkas", ["--format", "png", "--out", j("berkas-biasa")], /harus berupa folder/],
    ["png ke folder berisi berkas asing", ["--format", "png", "--out", j("asing")], /berisi berkas selain frame-<nomor>\.png \(catatan\.txt\)/],
  ];
  for (const [nama, args, pola] of kasus) {
    const r = await renderKe([komposisi, ...args, "--browser", palsu]);
    tegas(r.kode === 2 && pola.test(r.err), `${nama}: kode ${r.kode}, pesan:\n${r.err}`);
  }
  for (const n of readdirSync(tmp)) tegas(!/^x\d+(\.|$)/.test(n), `keluaran tidak boleh ada: ${n}`);
  tegas(!readdirSync(tmp).some((n) => n.endsWith(".lock") || n.endsWith(".sementara")), `kunci atau sementara tersisa: ${readdirSync(tmp)}`);
  tegas(readFileSync(j("asing", "catatan.txt"), "utf8") === "milik pengguna" && readFileSync(j("asing", "frame-000001.png"), "utf8") === "lama", "folder asing tidak disentuh");
  tegas(readFileSync(j("berkas-biasa"), "utf8") === "x", "berkas biasa tidak disentuh");
  // kontrol: kombinasi sah lolos validasi (sampai ke peluncur palsu, kode 1), jadi uji ini memang mencapai batas Chromium
  const lolos = await renderKe([komposisi, "--format", "webm", "--out", j("x-ok.webm"), "--browser", palsu]);
  tegas(lolos.kode === 1, `kombinasi sah harus lolos validasi dan gagal di peluncur palsu (kode 1): ${lolos.kode}\n${lolos.err}`);
  tegas(!existsSync(j("x-ok.webm")) && !existsSync(j("x-ok.webm.lock")), "galat peluncur: tanpa keluaran dan kunci");
});

daftar("(g) kunci keluaran png: <folder>.lock menolak dengan kode 4 tanpa menyentuh folder; hilang setelah render", async () => {
  const out = j("p-kunci");
  mkdirSync(out);
  writeFileSync(join(out, "frame-000007.png"), "lama");
  const k = ambilKunci(out);
  tegas(k.ok && k.jalur === j("p-kunci.lock"), `kunci: ${JSON.stringify(k)}`);
  try {
    const r = await renderKe([komposisi, "--format", "png", "--out", out]);
    tegas(r.kode === KODE_KUNCI && /sedang dipakai render lain/.test(r.err), `kode ${r.kode}\n${r.err}`);
    tegas(readdirSync(out).join() === "frame-000007.png" && readFileSync(join(out, "frame-000007.png"), "utf8") === "lama", "folder tidak disentuh");
    tegas(!existsSync(j("p-kunci.sementara")), "tanpa folder sementara");
  } finally {
    k.lepas();
  }
  const ok = await renderKe([komposisi, "--format", "png", "--out", out, "--dari", "0", "--sampai", "1"]);
  tegas(ok.kode === 0 && readdirSync(out).sort().join() === "frame-000000.png,frame-000001.png" && !existsSync(j("p-kunci.lock")), `setelah kunci lepas: ${ok.kode}\n${ok.err}\n${readdirSync(out)}`);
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
