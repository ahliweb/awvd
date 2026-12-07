#!/usr/bin/env bun
/**
 * uji-lint-komposisi.mjs — uji lint statis komposisi (scripts/lint-komposisi-lib.js dan CLI):
 * satu fixture per kode temuan (dibuat di folder sementara) menghasilkan tepat kode itu, teks di
 * komentar/string/regex tidak dilaporkan, pengecualian dengan alasan berlaku dan tanpa alasan
 * ditolak, kode keluar 0/1/2, --json identik dua kali jalan, semua templates/*\/index.html
 * lolos tanpa galat, dan satu templat dipindai di bawah 1 detik. Tanpa browser dan tanpa jaringan.
 * Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-lint-komposisi.mjs
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KODE, lintKomposisi, pindai } from "./lint-komposisi-lib.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(akar, "scripts", "lint-komposisi.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-lint-"));

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore", cwd: tmp });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}

let nomor = 0;
/** Menulis komposisi HTML sementara; `skrip` masuk ke <script> inline, `kepala` ke <head>. */
function komposisi({ skrip = "", kepala = "", badan = "", tanpaDefine = false, berkas = {} } = {}) {
  const dir = join(tmp, `k${++nomor}`);
  mkdirSync(dir, { recursive: true });
  for (const [nama, isi] of Object.entries(berkas)) writeFileSync(join(dir, nama), isi);
  const define = tanpaDefine ? "" : "defineVideo({ lebar: 640, tinggi: 360, fps: 30, durasi: 1, renderFrame() {} });";
  const html = `<!doctype html>\n<html><head>${kepala}</head><body>${badan}\n<script>\n${skrip}\n${define}\n</script></body></html>\n`;
  const jalur = join(dir, "index.html");
  writeFileSync(jalur, html);
  return jalur;
}
const kodeDari = (jalur) => lintKomposisi(jalur).temuan.map((t) => t.kode);
const unik = (a) => [...new Set(a)].sort();

const uji = [];
function daftar(nama, fn) {
  uji.push([nama, fn]);
}

daftar("(a) komposisi bersih: tanpa temuan", () => {
  const r = lintKomposisi(komposisi({ skrip: "const t = frame / 30; document.body.style.opacity = String(t);" }));
  tegas(r.temuan.length === 0, `temuan tak terduga: ${JSON.stringify(r.temuan)}`);
});

const fixture = {
  DET001: [
    ["Date.now()", { skrip: "const a = Date.now();" }],
    ["new Date() tanpa argumen", { skrip: "const a = new Date();" }],
    ["performance.now()", { skrip: "const a = performance.now();" }],
  ],
  DET002: [["Math.random()", { skrip: "const a = Math.random();" }]],
  DET003: [
    ["setTimeout", { skrip: "setTimeout(() => {}, 10);" }],
    ["setInterval", { skrip: "const h = setInterval(f, 10);" }],
    ["requestAnimationFrame", { skrip: "window.requestAnimationFrame(f);" }],
  ],
  NET001: [
    ["src script luar", { kepala: '<script src="https://cdn.contoh.id/x.js"></script>' }],
    ["href protokol-relatif", { kepala: '<link rel="preload" href="//cdn.contoh.id/f.woff2">' }],
    ["url() di <style>", { kepala: "<style>.a{background:url(https://contoh.id/a.png)}</style>" }],
    ["@import di <style>", { kepala: '<style>@import "https://contoh.id/a.css";</style>' }],
    ["url() di atribut style", { badan: '<div style="background:url(//contoh.id/a.png)"></div>' }],
    ["literal string JS", { skrip: 'img.src = "http://contoh.id/a.png";' }],
    ["literal template JS", { skrip: "img.src = `https://contoh.id/${frame}.png`;" }],
    ["markup di dalam string JS", { skrip: "el.innerHTML = '<img src=\"https://contoh.id/a.png\">';" }],
  ],
  STR001: [["tanpa defineVideo", { tanpaDefine: true, skrip: "const a = 1;" }]],
  CSS001: [["animation di <style>", { kepala: "<style>.a{animation:geser 1s}</style>" }], ["style.animation di JS", { skrip: "el.style.animation = 'x';" }]],
  CSS002: [["transition di <style>", { kepala: "<style>.a{transition:opacity .2s}</style>" }], ["transition di atribut style", { badan: '<div style="transition: all 1s"></div>' }]],
  CSS003: [["@keyframes", { kepala: "<style>@keyframes geser{from{left:0}to{left:9px}}</style>" }]],
  MED001: [
    ["video autoplay", { badan: '<video src="a.mp4" autoplay muted></video>' }],
    ["audio autoplay", { badan: '<audio src="a.wav" autoplay></audio>' }],
  ],
  NET002: [["fetch", { skrip: 'fetch("data.json");' }], ["XMLHttpRequest", { skrip: "const x = new XMLHttpRequest();" }]],
  BERKAS001: [["script lokal hilang", { kepala: '<script src="tidak-ada.js"></script>' }]],
  LINT001: [["izin tanpa alasan", { skrip: "const a = Math.random(); // awvd-lint-izin DET002" }]],
  LINT002: [["izin kode tak dikenal", { skrip: "const a = 1; // awvd-lint-izin XXX999 alasan" }]],
};

daftar("(b) satu fixture per kode temuan menghasilkan tepat kode itu", () => {
  for (const kode of Object.keys(KODE)) tegas(fixture[kode], `kode ${kode} belum punya fixture`);
  for (const [kode, kasus] of Object.entries(fixture)) {
    for (const [nama, opsi] of kasus) {
      const hasil = unik(kodeDari(komposisi(opsi)));
      const harapan = kode === "LINT001" ? ["DET002", "LINT001"] : [kode];
      tegas(hasil.join() === harapan.join(), `${kode} / ${nama}: dapat [${hasil}], harapan [${harapan}]`);
    }
  }
});

daftar("(c) tingkat keparahan: galat dan peringatan sesuai tabel KODE", () => {
  const r = lintKomposisi(komposisi({ skrip: "Math.random(); setTimeout(f, 1);", kepala: "<style>.a{transition:none}</style>" }));
  for (const t of r.temuan) tegas(t.tingkat === KODE[t.kode][0], `${t.kode} tingkat ${t.tingkat}`);
  tegas(r.temuan.some((t) => t.tingkat === "peringatan") && r.temuan.some((t) => t.tingkat === "galat"), "campuran galat dan peringatan");
});

daftar("(d) komentar, string, regex, dan template tidak menghasilkan positif palsu", () => {
  const skrip = `
// Date.now() dan Math.random() di komentar baris
/* setTimeout(f) dan requestAnimationFrame(f)
   di komentar blok http://contoh.id/x */
const a = "Date.now() setTimeout fetch(x) https://contoh.id performance.now()";
const b = 'Math.random() \\' requestAnimationFrame';
const c = \`kalimat Date.now() \${frame} lalu Math.random() \${ "setInterval" + frame }\`;
const d = /https?:\\/\\/|setTimeout|Date\\.now\\(\\)/g.test(a);
const e = frame / 2 / 3; // pembagian bukan regex
const f = "Sumber: https://contoh.id/foto. Lisensi CC0";
const ns = '<svg xmlns="http://www.w3.org/2000/svg" width="4"></svg>';
`;
  const r = lintKomposisi(komposisi({ skrip }));
  tegas(r.temuan.length === 0, `positif palsu: ${JSON.stringify(r.temuan)}`);
  const css = lintKomposisi(komposisi({ kepala: "<style>/* animation: x 1s; transition: all 1s; @keyframes k{} url(https://x.id/a.png) */ .a{content:'animation: x'}</style>" }));
  tegas(css.temuan.length === 0, `positif palsu CSS: ${JSON.stringify(css.temuan)}`);
  const html = lintKomposisi(komposisi({ kepala: "<!-- <script src=\"https://x.id/a.js\"></script> autoplay -->", badan: "<p>Kunjungi https://contoh.id dan <b>Date.now()</b></p>" }));
  tegas(html.temuan.length === 0, `positif palsu HTML: ${JSON.stringify(html.temuan)}`);
});

daftar("(e) kode setelah template literal bersarang tetap dipindai dan nomor baris benar", () => {
  const skrip = "const a = `x ${ `y ${ 1 + 2 }` } z`;\nconst b = Math.random();";
  const r = lintKomposisi(komposisi({ skrip }));
  tegas(r.temuan.length === 1 && r.temuan[0].kode === "DET002", `temuan: ${JSON.stringify(r.temuan)}`);
  // HTML: baris 1 doctype, 2 html, 3 baris <script>, 4 baris pertama skrip, 5 kedua
  tegas(r.temuan[0].baris === 5, `baris ${r.temuan[0].baris}, harapan 5`);
  const p = pindai("a /* k */ + 'str' // x\n+ b", "js");
  tegas(p.limpa.length === "a /* k */ + 'str' // x\n+ b".length && !/k|str|x\n/.test(p.limpa.split("\n")[0].replace(/'\s*'/, "")), "limpa mempertahankan panjang dan membuang isi");
});

daftar("(f) pengecualian per baris: dengan alasan berlaku, tanpa alasan ditolak", () => {
  const sama = komposisi({ skrip: "const a = Math.random(); // awvd-lint-izin DET002 seed dipakai untuk uji, bukan render" });
  tegas(kodeDari(sama).length === 0, `izin satu baris: ${kodeDari(sama)}`);
  const sebelum = komposisi({ skrip: "/* awvd-lint-izin DET001 hanya pembanding dokumentasi */\nconst a = Date.now();\nconst b = Date.now();" });
  const rs = lintKomposisi(sebelum).temuan;
  tegas(rs.length === 1 && rs[0].kode === "DET001" && rs[0].baris === 6, `izin baris berikutnya: ${JSON.stringify(rs)}`);
  const tanpa = komposisi({ skrip: "const a = Math.random(); // awvd-lint-izin DET002" });
  tegas(unik(kodeDari(tanpa)).join() === "DET002,LINT001", `tanpa alasan: ${kodeDari(tanpa)}`);
  const lain = komposisi({ skrip: "const a = Math.random(); // awvd-lint-izin DET001 alasan untuk kode lain" });
  tegas(kodeDari(lain).join() === "DET002", "izin kode lain tidak berlaku");
  const html = komposisi({ kepala: "\n<!-- awvd-lint-izin NET001 CDN hanya untuk pratinjau manual -->\n<link rel=\"preload\" href=\"https://cdn.contoh.id/f.css\">" });
  tegas(kodeDari(html).length === 0, `izin HTML: ${kodeDari(html)}`);
  const str = komposisi({ tanpaDefine: true, kepala: "<!-- awvd-lint-izin STR001 dimuat oleh pembungkus lain -->" });
  tegas(kodeDari(str).length === 0, `izin STR001: ${kodeDari(str)}`);
});

daftar("(g) berkas JS/CSS lokal tertaut dipindai (dengan nama berkas), modul awvd tidak", () => {
  const jalur = komposisi({
    kepala: '<link rel="stylesheet" href="gaya.css"><script src="lokal.js"></script>',
    berkas: { "lokal.js": "const x = 1;\nsetInterval(f, 5);\n", "gaya.css": ".a{\n  transition: opacity 1s;\n}\n" },
  });
  const t = lintKomposisi(jalur).temuan;
  tegas(t.length === 2, `temuan: ${JSON.stringify(t)}`);
  const js = t.find((x) => x.kode === "DET003");
  const css = t.find((x) => x.kode === "CSS002");
  tegas(js.berkas.endsWith("lokal.js") && js.baris === 2, `js: ${JSON.stringify(js)}`);
  tegas(css.berkas.endsWith("gaya.css") && css.baris === 2, `css: ${JSON.stringify(css)}`);
  // defineVideo hanya di berkas lokal: STR001 tidak muncul
  const sendiri = komposisi({ tanpaDefine: true, kepala: '<script src="v.js"></script>', berkas: { "v.js": "defineVideo({});" } });
  tegas(kodeDari(sendiri).length === 0, `defineVideo di berkas lokal: ${kodeDari(sendiri)}`);
  // modul awvd (scripts/runtime.js) memakai requestAnimationFrame untuk pratinjau, tetapi tidak dipindai
  const dgRuntime = join(akar, "templates", "contoh-dasar", "index.html");
  const r = lintKomposisi(dgRuntime);
  tegas(!r.dipindai.some((p) => p.includes(`${join(akar, "scripts")}`)), "modul awvd tidak boleh dipindai");
  tegas(r.temuan.length === 0, `contoh-dasar: ${JSON.stringify(r.temuan)}`);
});

daftar("(g2) salinan modul awvd tervendor yang byte-identik dilewati dengan catatan; salinan yang diubah tetap dipindai (#200)", async () => {
  const asli = readFileSync(join(akar, "scripts", "runtime.js"), "utf8");
  const tautan = '<script src="runtime.js"></script>';
  // salinan identik: tidak ada temuan, dicatat di dilewati, tidak ada di dipindai
  const identik = komposisi({ kepala: tautan, berkas: { "runtime.js": asli } });
  const r = lintKomposisi(identik);
  tegas(r.temuan.length === 0, `salinan identik: ${JSON.stringify(r.temuan.map((t) => [t.kode, t.berkas, t.baris]))}`);
  tegas(r.dilewati.length === 1 && r.dilewati[0].modul === "runtime.js" && r.dilewati[0].berkas.endsWith("runtime.js"), `dilewati: ${JSON.stringify(r.dilewati)}`);
  tegas(!r.dipindai.some((x) => x.endsWith("runtime.js")), "salinan identik tidak dihitung dipindai");
  // salinan diubah (satu baris tambahan, juga perubahan satu byte): tetap dipindai dan dilaporkan
  const diubah = komposisi({ kepala: tautan, berkas: { "runtime.js": asli + "\nconst acak = Math.random();\n" } });
  const d = lintKomposisi(diubah);
  tegas(d.dilewati.length === 0 && d.temuan.some((t) => t.kode === "DET002" && t.berkas.endsWith("runtime.js")), `salinan diubah: ${JSON.stringify(d.temuan.map((t) => t.kode))}`);
  const satuByte = komposisi({ kepala: tautan, berkas: { "runtime.js": asli + " " } });
  tegas(lintKomposisi(satuByte).dilewati.length === 0, "perubahan satu byte tidak boleh dilewati");
  // salinan identik dengan nama lain tetap dikenali; tervendor: false mematikan pelewatan
  const nama = komposisi({ kepala: '<script src="vendor/rt.js"></script>', berkas: {} });
  mkdirSync(join(dirname(nama), "vendor"));
  writeFileSync(join(dirname(nama), "vendor", "rt.js"), asli);
  tegas(lintKomposisi(nama).dilewati.length === 1 && lintKomposisi(nama).temuan.length === 0, "nama berbeda, isi identik");
  tegas(lintKomposisi(identik, { tervendor: false }).temuan.length > 0, "tervendor:false memindai salinan identik");
  // modul asli (realpath di scripts/ awvd) bukan salinan: tidak dilewati sebagai tervendor, tetap dipindai
  // bila `lewati` dimatikan (adaptor lottie.js), baik lewat jalur relatif maupun tautan simbolik
  const dirAsli = komposisi({ kepala: "", berkas: {} });
  const rel = (p) => p.split("\\").join("/");
  writeFileSync(dirAsli, `<!doctype html><html><head><script src="${rel(join(akar, "scripts", "lottie.js"))}"></script></head><body><script>defineVideo({});</script></body></html>`);
  const asliTanpaLewati = lintKomposisi(dirAsli, { lewati: () => false });
  tegas(asliTanpaLewati.dilewati.length === 0 && asliTanpaLewati.dipindai.some((p) => p.endsWith("lottie.js")), `modul asli: ${JSON.stringify(asliTanpaLewati.dilewati)}`);
  const tautanSim = komposisi({ kepala: '<script src="tautan-rt.js"></script>', berkas: {} });
  symlinkSync(join(akar, "scripts", "runtime.js"), join(dirname(tautanSim), "tautan-rt.js"));
  const viaTautan = lintKomposisi(tautanSim, { lewati: () => false });
  tegas(viaTautan.dilewati.length === 0 && viaTautan.dipindai.some((p) => p.endsWith("tautan-rt.js")), `tautanSim ke modul asli: ${JSON.stringify(viaTautan.dilewati)}`);
  // CLI: folder dengan salinan identik keluar 0 dan mencatat; salinan diubah keluar 2
  const ok = await jalankan(["bun", cli, dirname(identik)]);
  tegas(ok.kode === 0 && /dilewati: salinan modul awvd tervendor \(identik dengan scripts\/runtime\.js\)/.test(ok.out), `CLI identik: ${ok.kode} ${ok.out}`);
  const oj = JSON.parse((await jalankan(["bun", cli, dirname(identik), "--json"])).out);
  tegas(oj.lolos === true && oj.dilewati.length === 1 && oj.dilewati[0].modul === "runtime.js" && !oj.berkas.some((x) => x.endsWith("runtime.js")), `JSON identik: ${JSON.stringify(oj)}`);
  const buruk = await jalankan(["bun", cli, dirname(diubah)]);
  tegas(buruk.kode === 2 && /runtime\.js/.test(buruk.out) && !/dilewati/.test(buruk.out), `CLI diubah: ${buruk.kode} ${buruk.out}`);
});

daftar("(h) CLI: kode keluar 0/1/2, --ketat, --json, folder", async () => {
  const bersih = komposisi({ skrip: "const a = frame;" });
  const galat = komposisi({ skrip: "Math.random();" });
  const peringatan = komposisi({ kepala: "<style>.a{transition:none}</style>" });
  const tab = await jalankan(["bun", cli, galat]);
  tegas(tab.kode === 2 && /DET002/.test(tab.out) && /index\.html/.test(tab.out), `tabel: ${tab.kode} ${tab.out}`);
  tegas((await jalankan(["bun", cli, bersih])).kode === 0, "bersih harus 0");
  const p0 = await jalankan(["bun", cli, peringatan]);
  tegas(p0.kode === 0 && /CSS002/.test(p0.out), `peringatan tanpa --ketat harus 0: ${p0.kode}`);
  tegas((await jalankan(["bun", cli, peringatan, "--ketat"])).kode === 2, "peringatan dengan --ketat harus 2");
  tegas((await jalankan(["bun", cli])).kode === 1, "tanpa argumen harus 1");
  tegas((await jalankan(["bun", cli, join(tmp, "tidak-ada.html")])).kode === 1, "berkas tak ada harus 1");
  tegas((await jalankan(["bun", cli, "--tidak-dikenal", bersih])).kode === 1, "flag salah harus 1");
  const kosong = join(tmp, "folder-kosong");
  mkdirSync(kosong);
  tegas((await jalankan(["bun", cli, kosong])).kode === 1, "folder tanpa index.html harus 1");
  const j1 = await jalankan(["bun", cli, dirname(galat), dirname(peringatan), "--json"]);
  const j2 = await jalankan(["bun", cli, dirname(galat), dirname(peringatan), "--json"]);
  tegas(j1.kode === 2 && j1.out === j2.out, "--json identik dua kali jalan");
  const o = JSON.parse(j1.out);
  tegas(o.versi === 1 && o.ringkasan.galat === 1 && o.ringkasan.peringatan === 1 && o.lolos === false, `json: ${j1.out}`);
  tegas(o.temuan.every((t) => t.berkas && t.baris > 0 && t.kode && t.tingkat && t.pesan), "bentuk temuan JSON");
  // folder induk memeriksa rekursif semua index.html
  const rek = await jalankan(["bun", cli, tmp, "--json"]);
  tegas(JSON.parse(rek.out).berkas.length >= 3, "folder rekursif");
});

daftar("(i) semua templates/*/index.html lolos tanpa galat", () => {
  const dir = join(akar, "templates");
  const semua = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => join(dir, e.name, "index.html"));
  let ada = 0;
  for (const j of semua) {
    let r;
    try {
      r = lintKomposisi(j);
    } catch {
      continue; // folder tanpa index.html
    }
    ada++;
    const galat = r.temuan.filter((t) => t.tingkat === "galat");
    tegas(galat.length === 0, `${j}: ${JSON.stringify(galat)}`);
  }
  tegas(ada >= 10, `hanya ${ada} templat diperiksa`);
});

daftar("(j) satu templat dipindai di bawah 1 detik (CLI utuh)", async () => {
  const t0 = performance.now();
  const r = await jalankan(["bun", cli, join(akar, "templates", "transisi-galeri", "index.html")]);
  const ms = performance.now() - t0;
  tegas(r.kode === 0, `kode ${r.kode}: ${r.out}${r.err}`);
  tegas(ms < 1000, `${Math.round(ms)} ms (batas 1000)`);
});

let gagal = 0;
try {
  for (const [nama, fn] of uji) {
    try {
      await fn();
      console.log(`  ok   ${nama}`);
    } catch (e) {
      gagal++;
      console.log(`  GAGAL ${nama}\n       ${String(e.message).split("\n").join("\n       ")}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(gagal ? `uji-lint-komposisi: ${gagal} GAGAL` : `uji-lint-komposisi: ${uji.length} lolos`);
process.exit(gagal ? 1 : 0);
