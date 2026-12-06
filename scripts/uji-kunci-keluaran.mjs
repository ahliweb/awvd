#!/usr/bin/env bun
/**
 * uji-kunci-keluaran.mjs — kunci berkas keluaran render (`<out>.lock`, KP-128).
 *
 *   (a) modul `kunci-keluaran.mjs`: ambil dan tolak, isi kunci, lepas hanya milik sendiri, kunci basi
 *       (PID mati, host sama) diambil alih, host lain dan PID hidup dianggap hidup, kunci rusak muda
 *       ditolak dan rusak tua diambil alih, jalur kunci sama lewat symlink folder;
 *       termasuk (a6): kunci tercipta atomik beserta isinya (pembaca tak pernah melihat kunci kosong di
 *       bawah kontensi) dan berkas sementara hilang di semua jalur;
 *   (b) dua render.mjs serentak ke `--out` yang sama (video dan --still): tepat satu sukses dan satu keluar
 *       dengan kode 4 dan pesan jelas; MP4 pemenang byte-identik dengan render tanpa kontensi; kunci hilang;
 *   (c) kunci milik proses hidup menolak render dengan kode 4 tanpa menyentuh berkas keluaran dan kunci;
 *       galat argumen (kode 2) tidak membuat dan tidak menghapus kunci;
 *   (d) kunci basi diambil alih dengan peringatan dan render sukses;
 *   (e) kunci terhapus setelah sukses dan setelah galat (peluncur palsu gagal, kode 1);
 *   (f) kunci terhapus pada SIGTERM dan SIGINT yang ditangani renderer (kode 143 dan 130), tanpa berkas
 *       keluaran dan sementara; sinyal hanya dikirim ke subproses milik uji ini.
 * Tanpa jaringan dan tanpa dependensi tambahan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-kunci-keluaran.mjs
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ambilKunci, jalurKunci, KODE_KUNCI, prosesHidup } from "./kunci-keluaran.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const runtimeJs = join(akar, "scripts", "runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-kunci-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const renderKe = (args) => jalankan(["bun", renderCli, ...args]);
const md5Berkas = async (f) => new Bun.CryptoHasher("md5").update(await Bun.file(f).bytes()).digest("hex");
const tulisKunci = (jalur, isi) => writeFileSync(jalur, typeof isi === "string" ? isi : JSON.stringify(isi));

/** PID yang pasti sudah mati: subproses singkat milik uji ini yang sudah selesai. */
async function pidMati() {
  const p = Bun.spawn(["bun", "-e", "0"], { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
  await p.exited;
  tegas(!prosesHidup(p.pid), "PID subproses yang selesai seharusnya tidak hidup");
  return p.pid;
}

// komposisi mungil 160x90, 10 fps; `durasi` frame
function siapkanKomposisi(nama, durasi = 40) {
  const d = j(nama);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#123"><div id="k" style="position:absolute;top:5px;height:30px;background:#f80;width:40px"></div>
<p id="t" style="position:absolute;left:10px;top:45px;margin:0;font:18px sans-serif;color:#fff"></p>
<script src="${runtimeJs}"></script><script>defineVideo({ width: 160, height: 90, fps: 10, durationInFrames: ${durasi}, render(f) {
document.getElementById("k").style.left = (f * 2) + "px"; document.getElementById("t").textContent = "Halo " + f;
} });</script>`);
  return join(d, "index.html");
}

function pelunculPalsu() {
  const exe = j("chrome-palsu.sh");
  writeFileSync(exe, "#!/bin/sh\nexit 1\n");
  chmodSync(exe, 0o755);
  return exe;
}

const sisaSementara = (dir) => readdirSync(dir).filter((n) => n.includes(".sementara") || n.includes(".basi-") || n.includes(".baru-"));

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

// ------------------------------------------------------------------ (a) modul
daftar("(a1) ambil, isi kunci, tolak yang kedua dengan PID pemilik, lepas hanya milik sendiri", () => {
  const out = j("a1.mp4");
  const k1 = ambilKunci(out);
  tegas(k1.ok && k1.jalur === j("a1.mp4.lock") && existsSync(k1.jalur), "kunci pertama dibuat");
  const isi = JSON.parse(readFileSync(k1.jalur, "utf8"));
  tegas(isi.pid === process.pid && isi.host === hostname() && typeof isi.mulai === "string" && !Number.isNaN(Date.parse(isi.mulai)) && typeof isi.token === "string", `isi kunci: ${JSON.stringify(isi)}`);
  const k2 = ambilKunci(out);
  tegas(!k2.ok && k2.pesan.includes(`PID ${process.pid}`) && k2.pesan.includes("a1.mp4.lock") && /--out lain/.test(k2.pesan), `penolakan: ${k2.pesan}`);
  tegas(readFileSync(k1.jalur, "utf8") === JSON.stringify(isi), "kunci pertama tidak berubah oleh penolakan");
  // kunci diganti pihak lain: lepas() kita tidak boleh menghapusnya
  tulisKunci(k1.jalur, { pid: process.pid, host: hostname(), mulai: "x", token: "milik-lain" });
  k1.lepas();
  tegas(existsSync(k1.jalur), "lepas tidak menghapus kunci milik pihak lain");
  rmSync(k1.jalur);
  const k3 = ambilKunci(out);
  tegas(k3.ok, "setelah kunci hilang, bisa diambil lagi");
  k3.lepas();
  k3.lepas(); // idempoten
  tegas(!existsSync(k3.jalur), "lepas menghapus kunci sendiri");
});

daftar("(a2) kunci basi (PID mati, host sama) diambil alih dengan peringatan; tanpa sisa berkas bantu", async () => {
  const out = j("a2.mp4");
  const mati = await pidMati();
  tulisKunci(j("a2.mp4.lock"), { pid: mati, host: hostname(), mulai: "2020-01-01T00:00:00.000Z", token: "lama", out });
  const k = ambilKunci(out);
  tegas(k.ok && /kunci basi diambil alih/.test(k.peringatan) && k.peringatan.includes(`PID ${mati}`), `ambil alih: ${JSON.stringify(k)}`);
  tegas(JSON.parse(readFileSync(k.jalur, "utf8")).pid === process.pid, "kunci kini milik kita");
  tegas(sisaSementara(tmp).length === 0, `sisa berkas bantu: ${sisaSementara(tmp)}`);
  k.lepas();
});

daftar("(a3) PID hidup dan host lain dianggap hidup; PID tak sah dianggap basi", async () => {
  const hidup = Bun.spawn(["bun", "-e", "await Bun.sleep(30000)"], { stdout: "ignore", stderr: "ignore", stdin: "ignore" });
  try {
    tulisKunci(j("a3a.mp4.lock"), { pid: hidup.pid, host: hostname(), mulai: "x", token: "t" });
    tegas(!ambilKunci(j("a3a.mp4")).ok, "PID hidup milik proses lain: ditolak");
    const mati = await pidMati();
    tulisKunci(j("a3b.mp4.lock"), { pid: mati, host: "host-lain.invalid", mulai: "x", token: "t" });
    tegas(!ambilKunci(j("a3b.mp4")).ok, "host lain: tidak bisa diperiksa, dianggap hidup");
    tulisKunci(j("a3c.mp4.lock"), { pid: 0, host: hostname(), mulai: "x", token: "t" });
    tegas(!ambilKunci(j("a3c.mp4")).ok, "pid 0 bukan bilangan bulat positif: isi dianggap rusak (muda), ditolak");
  } finally {
    hidup.kill(); // subproses milik uji ini
    await hidup.exited;
  }
});

daftar("(a4) kunci rusak: muda ditolak (pemilik mungkin sedang menulis), tua diambil alih", () => {
  tulisKunci(j("a4.mp4.lock"), "");
  tegas(!ambilKunci(j("a4.mp4")).ok, "kosong dan muda: ditolak");
  const lama = new Date(Date.now() - 60_000);
  utimesSync(j("a4.mp4.lock"), lama, lama);
  const k = ambilKunci(j("a4.mp4"));
  tegas(k.ok && /diambil alih/.test(k.peringatan), `rusak dan tua: ${JSON.stringify(k)}`);
  k.lepas();
  tulisKunci(j("a4b.mp4.lock"), "{bukan json");
  const l = new Date(Date.now() - 60_000);
  utimesSync(j("a4b.mp4.lock"), l, l);
  const k2 = ambilKunci(j("a4b.mp4"));
  tegas(k2.ok, "bukan JSON dan tua: diambil alih");
  k2.lepas();
});

daftar("(a5) dua nama jalur ke folder yang sama (symlink) berbagi satu kunci", () => {
  mkdirSync(j("a5-nyata"));
  symlinkSync(j("a5-nyata"), j("a5-tautan"));
  tegas(jalurKunci(j("a5-tautan", "x.mp4")) === jalurKunci(j("a5-nyata", "x.mp4")), "jalur kunci sama");
  const k = ambilKunci(j("a5-nyata", "x.mp4"));
  tegas(k.ok && !ambilKunci(j("a5-tautan", "x.mp4")).ok, "lewat symlink tetap ditolak");
  k.lepas();
});

daftar("(a6) kunci atomik beserta isinya: tak ada jendela kunci kosong di bawah kontensi; tanpa sisa berkas sementara", async () => {
  const out = j("a6.mp4");
  const kunci = jalurKunci(out);
  // jalur sederhana: berhasil dan EEXIST tidak meninggalkan berkas sementara
  const k = ambilKunci(out);
  tegas(k.ok && sisaSementara(tmp).length === 0, `sisa setelah sukses: ${sisaSementara(tmp)}`);
  tegas(!ambilKunci(out).ok && sisaSementara(tmp).length === 0, `sisa setelah EEXIST: ${sisaSementara(tmp)}`);
  k.lepas();
  // kontensi: dua pekerja (subproses milik uji ini) berulang ambil dan lepas kunci yang sama, sementara
  // pembaca di sini memeriksa tiap kali kunci ada: isinya harus selalu JSON utuh berisi pid.
  const kode = `import { ambilKunci } from ${JSON.stringify(join(akar, "scripts", "kunci-keluaran.mjs"))};
let buruk = 0, menang = 0;
for (let i = 0; i < 300; i++) {
  const k = ambilKunci(${JSON.stringify(out)});
  if (k.ok) { menang++; k.lepas(); } else if (/tidak terbaca/.test(k.pesan)) { buruk++; console.error(k.pesan); }
}
console.log(JSON.stringify({ buruk, menang }));`;
  const pekerja = [0, 1].map(() => Bun.spawn(["bun", "-e", kode], { stdout: "pipe", stderr: "pipe", stdin: "ignore" }));
  let selesai = false, dibaca = 0, rusak = 0;
  const semua = Promise.all(pekerja.map(async (p) => ({ out: await new Response(p.stdout).text(), err: await new Response(p.stderr).text(), kode: await p.exited }))).then((r) => { selesai = true; return r; });
  while (!selesai) {
    let teks;
    try { teks = readFileSync(kunci, "utf8"); } catch { await Bun.sleep(0); continue; }
    dibaca++;
    try { if (!(JSON.parse(teks).pid > 0)) rusak++; } catch { rusak++; }
    await Bun.sleep(0);
  }
  const hasil = await semua;
  for (const h of hasil) {
    tegas(h.kode === 0, `pekerja gagal: ${h.kode} ${h.err}`);
    const { buruk, menang } = JSON.parse(h.out.trim().split("\n").pop());
    tegas(buruk === 0, `penolakan "isi kunci tidak terbaca": ${buruk} kali`);
    tegas(menang > 0, "tiap pekerja pernah memegang kunci");
  }
  tegas(rusak === 0, `pembaca melihat kunci kosong atau rusak ${rusak} dari ${dibaca} bacaan`);
  tegas(!existsSync(kunci) && sisaSementara(tmp).length === 0, `sisa setelah kontensi: ${sisaSementara(tmp)} ${existsSync(kunci)}`);
});

// ------------------------------------------------------- (b)-(f) render.mjs
daftar("(b1) dua render serentak ke --out yang sama: satu sukses, satu kode 4; MP4 pemenang byte-identik dengan tanpa kontensi", async () => {
  const k = siapkanKomposisi("b1");
  const rujukan = j("b1-rujukan.mp4");
  const r0 = await renderKe([k, "--out", rujukan, "--paralel", "1"]);
  tegas(r0.kode === 0 && !existsSync(`${rujukan}.lock`), `tanpa kontensi: ${r0.kode} ${r0.err}`);
  const out = j("b1.mp4");
  const [a, b] = await Promise.all([renderKe([k, "--out", out, "--paralel", "1"]), renderKe([k, "--out", out, "--paralel", "1"])]);
  const kode = [a.kode, b.kode].sort();
  tegas(kode[0] === 0 && kode[1] === KODE_KUNCI, `kode keluar ${a.kode}/${b.kode}\n${a.err}\n${b.err}`);
  const kalah = a.kode === KODE_KUNCI ? a : b;
  tegas(/sedang dipakai render lain/.test(kalah.err) && /b1\.mp4\.lock/.test(kalah.err) && /PID \d+/.test(kalah.err) && /--out lain/.test(kalah.err), `pesan: ${kalah.err}`);
  tegas(!/frame \d+\/40|selesai:/.test(kalah.err), "pihak yang kalah tidak merender apa pun");
  tegas((await md5Berkas(out)) === (await md5Berkas(rujukan)), "MP4 pemenang harus byte-identik dengan render tanpa kontensi");
  tegas(!existsSync(`${out}.lock`) && sisaSementara(tmp).length === 0, `kunci dan sementara bersih: ${readdirSync(tmp)}`);
});

daftar("(b2) dua --still serentak ke --out yang sama: satu sukses, satu kode 4", async () => {
  const k = siapkanKomposisi("b2");
  const rujukan = j("b2-rujukan.png");
  const r0 = await renderKe([k, "--out", rujukan, "--still", "7"]);
  tegas(r0.kode === 0, `rujukan: ${r0.err}`);
  const out = j("b2.png");
  // --still lebih singkat dari bun start sehingga kedua proses diluncurkan serentak dan satu menunggu yang lain
  // tidak dijamin; ulangi sampai kontensi terjadi, dan wajib setiap hasilnya salah satu dari {0,0} atau {0,4}.
  let tertolak = false;
  for (let i = 0; i < 6 && !tertolak; i++) {
    const hasil = await Promise.all([renderKe([k, "--out", out, "--still", "7"]), renderKe([k, "--out", out, "--still", "7"])]);
    const kode = hasil.map((h) => h.kode).sort();
    tegas((kode[0] === 0 && (kode[1] === 0 || kode[1] === KODE_KUNCI)), `kode keluar ${kode}: ${hasil.map((h) => h.err).join("\n")}`);
    tegas((await md5Berkas(out)) === (await md5Berkas(rujukan)), "PNG sama dengan rujukan");
    tertolak = kode[1] === KODE_KUNCI;
  }
  // deterministik: kunci milik proses hidup menolak --still tanpa menyentuh keluaran
  tulisKunci(j("b2c.png.lock"), { pid: process.pid, host: hostname(), mulai: "x", token: "t" });
  const c = await renderKe([k, "--out", j("b2c.png"), "--still", "7"]);
  tegas(c.kode === KODE_KUNCI && !existsSync(j("b2c.png")), `still ditolak oleh kunci hidup: ${c.kode} ${c.err}`);
  tegas(!existsSync(`${out}.lock`), "kunci still hilang");
});

daftar("(c) kunci milik proses hidup: kode 4, berkas keluaran dan kunci tak tersentuh; galat argumen tidak menyentuh kunci", async () => {
  const k = siapkanKomposisi("c");
  const out = j("c.mp4");
  writeFileSync(out, "isi-lama");
  const kunci = JSON.stringify({ pid: process.pid, host: hostname(), mulai: "2026-01-01T00:00:00.000Z", token: "tetap" });
  tulisKunci(`${out}.lock`, kunci);
  const r = await renderKe([k, "--out", out]);
  tegas(r.kode === KODE_KUNCI && r.err.includes(`PID ${process.pid}`), `kode ${r.kode}: ${r.err}`);
  tegas(readFileSync(out, "utf8") === "isi-lama", "berkas keluaran tidak disentuh");
  tegas(readFileSync(`${out}.lock`, "utf8") === kunci, "kunci pemilik tidak disentuh");
  tegas(sisaSementara(tmp).length === 0, "tanpa berkas sementara");
  // galat argumen terjadi sebelum kunci diambil: kode 2, kunci pemilik tetap utuh
  const s = await renderKe([k, "--out", out, "--crf", "99"]);
  tegas(s.kode === 2 && readFileSync(`${out}.lock`, "utf8") === kunci, `argumen salah: ${s.kode}, kunci utuh`);
  // dan tanpa kunci pemilik, galat argumen tidak membuat kunci
  const t = await renderKe([k, "--out", j("c2.mp4"), "--crf", "99"]);
  tegas(t.kode === 2 && !existsSync(j("c2.mp4.lock")), "galat argumen tidak membuat kunci");
});

daftar("(d) kunci basi diambil alih dengan peringatan, render sukses, kunci hilang", async () => {
  const k = siapkanKomposisi("d");
  const out = j("d.mp4");
  const mati = await pidMati();
  tulisKunci(`${out}.lock`, { pid: mati, host: hostname(), mulai: "2020-01-01T00:00:00.000Z", token: "basi" });
  const r = await renderKe([k, "--out", out, "--paralel", "1"]);
  tegas(r.kode === 0, `kode ${r.kode}: ${r.err}`);
  tegas(new RegExp(`peringatan: kunci basi diambil alih: .*d\\.mp4\\.lock \\(PID ${mati}`).test(r.err), `peringatan: ${r.err}`);
  tegas(existsSync(out) && !existsSync(`${out}.lock`) && sisaSementara(tmp).length === 0, "keluaran ada, kunci dan berkas bantu bersih");
});

daftar("(e) kunci hilang setelah sukses (video dan --still) dan setelah galat render (kode 1)", async () => {
  const k = siapkanKomposisi("e");
  const palsu = pelunculPalsu();
  const v = await renderKe([k, "--out", j("e.mp4"), "--paralel", "1"]);
  tegas(v.kode === 0 && !existsSync(j("e.mp4.lock")), `video: ${v.kode} ${v.err}`);
  const s = await renderKe([k, "--out", j("e.png"), "--still", "3"]);
  tegas(s.kode === 0 && !existsSync(j("e.png.lock")), `still: ${s.kode} ${s.err}`);
  const g = await renderKe([k, "--out", j("e-galat.mp4"), "--browser", palsu]);
  tegas(g.kode === 1 && !existsSync(j("e-galat.mp4.lock")) && !existsSync(j("e-galat.mp4")), `galat: ${g.kode} ${g.err}`);
  const gs = await renderKe([k, "--out", j("e-galat.png"), "--still", "1", "--browser", palsu]);
  tegas(gs.kode === 1 && !existsSync(j("e-galat.png.lock")), `galat still: ${gs.kode} ${gs.err}`);
  // setelah galat, render ulang ke jalur yang sama tidak terhalang kunci
  const u = await renderKe([k, "--out", j("e-galat.mp4"), "--paralel", "1"]);
  tegas(u.kode === 0, `ulang setelah galat: ${u.kode} ${u.err}`);
});

/** Jalankan render panjang milik uji ini, tunggu sampai merender, kirim sinyal ke subprosesnya sendiri. */
async function renderLaluSinyal(nama, sinyal, kodeDiharap) {
  const k = siapkanKomposisi(nama, 100000); // jauh lebih lama dari uji: tidak akan selesai sebelum sinyal
  const out = j(`${nama}.mp4`);
  const p = Bun.spawn(["bun", renderCli, k, "--out", out, "--paralel", "1"], { stdout: "ignore", stderr: "pipe", stdin: "ignore" });
  let galat = "";
  const dek = new TextDecoder();
  const baca = (async () => { for await (const b of p.stderr) galat += dek.decode(b, { stream: true }); })();
  try {
    const batas = Date.now() + 40_000;
    while (!/frame \d+\//.test(galat) && p.exitCode === null && Date.now() < batas) await Bun.sleep(100);
    tegas(/frame \d+\//.test(galat), `render tidak sampai merender frame: ${galat}`);
    tegas(existsSync(`${out}.lock`), "kunci ada selama render");
    p.kill(sinyal); // p adalah subproses uji ini
    const kode = await Promise.race([p.exited, Bun.sleep(30_000).then(() => "waktu habis")]);
    tegas(kode === kodeDiharap, `${sinyal}: kode keluar ${kode}, seharusnya ${kodeDiharap}\n${galat}`);
  } finally {
    if (p.exitCode === null) { p.kill("SIGKILL"); await p.exited; } // hanya bila renderer tak merespons
    await baca;
  }
  tegas(!existsSync(`${out}.lock`), `${sinyal}: kunci harus hilang`);
  tegas(!existsSync(out) && sisaSementara(tmp).length === 0, `${sinyal}: tanpa keluaran dan berkas sementara: ${readdirSync(tmp)}`);
}
daftar("(f1) SIGTERM yang ditangani renderer melepas kunci (kode 143)", () => renderLaluSinyal("f1", "SIGTERM", 143));
daftar("(f2) SIGINT yang ditangani renderer melepas kunci (kode 130)", () => renderLaluSinyal("f2", "SIGINT", 130));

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
