#!/usr/bin/env bun
/**
 * uji-gaya-visual.mjs — uji gaya visual sebagai data tervalidasi (KP-140): setiap gaya bawaan lolos
 * (kontras >= 4,5:1, palet kategorikal lolos penglihatan normal dan tiga simulasi buta warna);
 * kontras 3:1, kunci tak dikenal, palet gagal simulasi buta warna, font bukan nama lokal, dan laju
 * kamera di atas ambang ditolak; ambang dan daftar sfx sinkron dengan kamera.js dan sfx.js;
 * `terapkan` identik antar-jalan dan sinkron dengan props templat; Gaya.dariData menolak data tidak
 * sah dan mengembalikan token beku; kode keluar CLI; dua still templat gaya-galeri md5 identik.
 * Tanpa jaringan dan tanpa dependensi tambahan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-gaya-visual.mjs
 */
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(akar, "scripts", "gaya-visual.mjs");
const renderCli = join(akar, "scripts", "render.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-gaya-visual-"));

const tiruan = () => ({ setAttribute() {}, appendChild() {}, style: {} });
globalThis.window = { location: { search: "" } };
globalThis.document = { readyState: "complete", createElement: tiruan, head: tiruan(), documentElement: tiruan() };
for (const m of ["runtime.js", "kamera.js", "gaya.js", "gaya-visual.js"]) await import(pathToFileURL(join(akar, "scripts", m)).href);
const W = globalThis.window;
const RT = W.VideoTerprogram, GV = W.GayaVisual, G = W.Gaya, K = W.Kamera;
const { JENIS } = await import(pathToFileURL(join(akar, "scripts", "sfx.js")).href);

const bawaan = JSON.parse(readFileSync(join(akar, "data", "gaya-visual.json"), "utf8"));
const jenisVideo = Object.keys(JSON.parse(readFileSync(join(akar, "data", "jenis-video.json"), "utf8")).jenis);
const salin = (o) => JSON.parse(JSON.stringify(o));
const sha = (b) => createHash("md5").update(b).digest("hex");
function tegas(kondisi, pesan) { if (!kondisi) throw new Error(pesan); }
function ditolak(gaya, pola, nama) {
  const h = GV.periksa(gaya);
  tegas(!h.sah, `${nama}: seharusnya ditolak`);
  tegas(h.galat.some((e) => pola.test(`${e.jalur}: ${e.pesan}`)), `${nama}: galat tak sesuai: ${GV.pesanGalat(h.galat)}`);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore", cwd: akar });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }
const satu = () => salin(bawaan.gaya[0]);

daftar("(a) 5-6 gaya bawaan, id unik, semua lolos validator dan kontras >= 4,5:1", () => {
  tegas(bawaan.gaya.length >= 5 && bawaan.gaya.length <= 6, `jumlah gaya ${bawaan.gaya.length}, harus 5-6`);
  const h = GV.periksaBerkas(bawaan);
  tegas(h.sah, "berkas bawaan tak sah: " + GV.pesanGalat(h.galat));
  for (const g of bawaan.gaya) {
    const p = g.palet;
    for (const t of [p.teks, p.teksRedup]) for (const l of [p.latar, p.permukaan]) {
      tegas(RT.kontras(t, l) >= 4.5, `${g.id}: kontras ${t} di atas ${l} < 4,5`);
    }
    const pp = RT.periksaPalet(p.kategorikal, { latar: p.latar, kontrasMin: 3 });
    tegas(pp.lolos, `${g.id}: periksaPalet gagal`);
    for (const k of ["normal", "protanopia", "deuteranopia", "tritanopia"]) tegas(pp.minPerKondisi[k] >= 10, `${g.id}: ${k} min ${pp.minPerKondisi[k]}`);
    for (const j of g.jenisVideo) tegas(jenisVideo.includes(j), `${g.id}: jenis video ${j} tak ada di data/jenis-video.json`);
  }
});

daftar("(b) gaya dengan kontras teks 3:1 ditolak", () => {
  const g = satu();
  g.palet.teks = "#949494"; // sekitar 3:1 di atas krem
  const k = RT.kontras(g.palet.teks, g.palet.latar);
  tegas(k > 2.7 && k < 3.4, `fixture kontras ${k} bukan sekitar 3:1`);
  ditolak(g, /palet\.teks: kontras terhadap latar/, "teks 3:1");
  const g2 = satu(); g2.palet.teksRedup = "#949494";
  ditolak(g2, /palet\.teksRedup: kontras/, "teksRedup 3:1");
});

daftar("(c) kunci tak dikenal ditolak di setiap tingkat", () => {
  const a = satu(); a.warnaBaru = 1; ditolak(a, /^warnaBaru: kunci tak dikenal/, "akar");
  const b = satu(); b.palet.biru = "#0000ff"; ditolak(b, /palet\.biru: kunci tak dikenal/, "palet");
  const c = satu(); c.tipografi.judul.miring = true; ditolak(c, /tipografi\.judul\.miring: kunci tak dikenal/, "font");
  const d = satu(); d.gerak.mantul = 1; ditolak(d, /gerak\.mantul: kunci tak dikenal/, "gerak");
  const e = satu(); e.tekstur.cat = {}; ditolak(e, /tekstur\.cat: kunci tak dikenal/, "tekstur");
  const f = satu(); f.suara = { bpmMin: 80, bpmMax: 90, sfx: ["pop"], vokal: 1 }; ditolak(f, /suara\.vokal: kunci tak dikenal/, "suara");
  const h = GV.periksaBerkas({ versi: 1, gaya: [satu()], tambahan: 1 });
  tegas(!h.sah && /tambahan: kunci tak dikenal/.test(GV.pesanGalat(h.galat)), "kunci berkas tak dikenal harus ditolak");
});

daftar("(d) palet yang gagal simulasi buta warna ditolak (normal lolos)", () => {
  const g = satu();
  g.palet.kategorikal = ["#b03030", "#2f7a30", "#3f05b3"]; // merah dan hijau: beda di mata normal, mirip di deutan/protan
  const pp = RT.periksaPalet(g.palet.kategorikal, { latar: g.palet.latar, kontrasMin: 3 });
  tegas(pp.minPerKondisi.normal >= 10, "fixture harus lolos penglihatan normal: " + pp.minPerKondisi.normal);
  tegas(pp.pasangan.some((x) => x.kondisi !== "normal"), "fixture harus gagal di salah satu simulasi");
  ditolak(g, /palet\.kategorikal: warna \d dan \d terlalu mirip pada (protanopia|deuteranopia|tritanopia)/, "buta warna");
  const g2 = satu(); g2.palet.kategorikal = ["#2d87b4", "#2d87b5", "#ca5216"];
  ditolak(g2, /terlalu mirip pada normal/, "warna kembar");
  const g3 = satu(); g3.palet.kategorikal = ["#2d87b4", "#ca5216"];
  ditolak(g3, /palet\.kategorikal: harus larik 3-8/, "terlalu sedikit");
  const g4 = satu(); g4.palet.kategorikal = ["#fbf8f0", "#ca5216", "#3f05b3"];
  ditolak(g4, /palet\.kategorikal\[0\]: kontras terhadap latar/, "kontras grafis");
});

daftar("(e) font hanya nama lokal; URL, jalur, dan berkas ditolak", () => {
  for (const n of ["https://fonts.example/x.woff2", "url(x.woff)", "/usr/share/fonts/a.ttf", "Inter.woff2", "Fira \"Sans\"", "http", "../x"]) {
    const g = satu(); g.tipografi.isi.keluarga = [n];
    ditolak(g, /tipografi\.isi\.keluarga\[0\]: hanya nama keluarga font lokal/, "font " + n);
  }
  const g = satu(); g.tipografi.isi.skala = 0.8; ditolak(g, /tipografi\.isi\.skala/, "skala < 1");
  const h = satu(); h.tipografi.isi.bobot = 450; ditolak(h, /tipografi\.isi\.bobot/, "bobot bukan kelipatan 100");
  tegas(GV.periksa(satu()).sah, "nama font lokal dan generik harus sah");
});

daftar("(f) kamera, gerak, tekstur, suara: batas ditolak; ambang sinkron dengan Kamera dan sfx", () => {
  tegas(JSON.stringify(GV.AMBANG_KAMERA) === JSON.stringify(K.ambang), "AMBANG_KAMERA tidak sama dengan Kamera.ambang");
  tegas(JSON.stringify([...GV.JENIS_SFX].sort()) === JSON.stringify(Object.keys(JENIS).sort()), "JENIS_SFX tidak sama dengan sfx.js JENIS");
  tegas(JSON.stringify([...GV.JENIS_VIDEO].sort()) === JSON.stringify([...jenisVideo].sort()), "JENIS_VIDEO tidak sama dengan data/jenis-video.json");
  const a = satu(); a.kamera.zoomPerDetik = K.ambang.zoomPerDetik + 0.01; ditolak(a, /kamera\.zoomPerDetik/, "zoom");
  const b = satu(); b.kamera.panLebarPerDetik = K.ambang.panLebarPerDetik + 0.01; ditolak(b, /kamera\.panLebarPerDetik/, "pan");
  const c = satu(); c.kamera.rotDerajatPerDetik = 21; ditolak(c, /kamera\.rotDerajatPerDetik/, "rot");
  const d = satu(); d.gerak.easing = "melompat"; ditolak(d, /gerak\.easing: harus salah satu/, "easing");
  const e = satu(); e.gerak.masukFrame = 0; ditolak(e, /gerak\.masukFrame/, "masukFrame 0");
  const f = satu(); f.tekstur.kertas = { mode: "kasar", kekuatan: 0.1 }; ditolak(f, /tekstur\.kertas\.mode/, "mode kertas");
  const g = satu(); g.suara = { bpmMin: 120, bpmMax: 90, sfx: ["pop"] }; ditolak(g, /suara\.bpmMin/, "bpm terbalik");
  const h = satu(); h.suara = { bpmMin: 80, bpmMax: 90, sfx: ["bel"] }; ditolak(h, /suara\.sfx\[0\]/, "sfx tak dikenal");
  const i = satu(); delete i.palet; ditolak(i, /^palet: wajib ada/, "palet hilang");
  tegas(GV.periksaBerkas({ versi: 1, gaya: [satu(), satu()] }).galat.some((x) => /id ganda/.test(x.pesan)), "id ganda harus ditolak");
});

daftar("(g) Gaya.dariData: menolak data tidak sah, token beku, deterministik, kurangiGerak, variabelCss", () => {
  let melempar = false;
  try { G.dariData({ ...satu(), x: 1 }); } catch (e) { melempar = /gaya tidak sah/.test(e.message) && /x: kunci tak dikenal/.test(e.message); }
  tegas(melempar, "dariData harus melempar untuk data tidak sah");
  for (const buruk of [null, 5, "gaya", [], {}]) {
    let m = false; try { G.dariData(buruk); } catch { m = true; }
    tegas(m, "dariData harus menolak " + JSON.stringify(buruk));
  }
  const masukan = satu();
  const t = G.dariData(masukan);
  tegas(Object.isFrozen(t) && Object.isFrozen(t.palet) && Object.isFrozen(t.palet.kategorikal) && Object.isFrozen(t.tipografi.judul.keluarga), "token harus beku dalam");
  tegas(!Object.isFrozen(masukan), "masukan tidak boleh ikut dibekukan");
  tegas(JSON.stringify(t) === JSON.stringify(G.dariData(salin(masukan))), "token tidak deterministik");
  const kg = G.dariData(bawaan.gaya.find((x) => x.id === "kolase-hangat"), { kurangiGerak: true });
  tegas(kg.gerak.padaDua === false && kg.kamera.zoomPerDetik === 0 && kg.tekstur.guratan.didihFps === 0, "kurangiGerak harus mematikan pada-dua, kamera, dan didih");
  const css = G.variabelCss(t);
  tegas(css === G.variabelCss(G.dariData(salin(masukan))), "variabelCss tidak deterministik");
  tegas(/--gaya-latar: #fbf8f1;/.test(css) && /--gaya-kat-4: #721d1d;/.test(css) && /--gaya-font-judul: system-ui, "Segoe UI", Roboto, "DejaVu Sans", sans-serif;/.test(css) && /--gaya-masuk-frame: 18;/.test(css), "variabelCss isi tak sesuai:\n" + css);
  let m = false; try { G.variabelCss({}); } catch { m = true; }
  tegas(m, "variabelCss harus menolak token tidak lengkap");
});

daftar("(h) CLI: daftar, periksa, kode keluar", async () => {
  const d = await jalankan(["bun", cli, "daftar", "--json"]);
  tegas(d.kode === 0 && JSON.parse(d.out).length === bawaan.gaya.length, "daftar gagal: " + d.err);
  const ok = await jalankan(["bun", cli, "periksa", join(akar, "data", "gaya-visual.json")]);
  tegas(ok.kode === 0 && /sah: \d gaya/.test(ok.out), "periksa bawaan harus sah: " + ok.out + ok.err);
  const buruk = satu(); buruk.palet.teks = "#949494";
  const f = join(tmp, "buruk.json"); writeFileSync(f, JSON.stringify(buruk));
  const bad = await jalankan(["bun", cli, "periksa", f]);
  tegas(bad.kode === 2 && /palet\.teks/.test(bad.err), `periksa buruk: kode ${bad.kode} ${bad.err}`);
  const tunggal = join(tmp, "satu.json"); writeFileSync(tunggal, JSON.stringify(satu()));
  tegas((await jalankan(["bun", cli, "periksa", tunggal])).kode === 0, "objek gaya tunggal harus sah");
  tegas((await jalankan(["bun", cli, "terapkan", "tidak-ada"])).kode === 2, "id tak dikenal harus kode 2");
  tegas((await jalankan(["bun", cli, "terapkan"])).kode === 2, "terapkan tanpa argumen kode 2");
  tegas((await jalankan(["bun", cli, "bukan-perintah"])).kode === 2, "perintah tak dikenal kode 2");
  tegas((await jalankan(["bun", cli, "periksa", join(tmp, "tidak-ada.json")])).kode === 1, "berkas tak terbaca kode 1");
});

daftar("(i) terapkan: props identik dua kali jalan, gabung props dasar, sinkron dengan templat", async () => {
  const a = await jalankan(["bun", cli, "terapkan", "kolase-hangat"]);
  const b = await jalankan(["bun", cli, "terapkan", "kolase-hangat"]);
  tegas(a.kode === 0 && a.out === b.out && a.out.length > 100, "terapkan tidak identik antar-jalan");
  const t = JSON.parse(a.out);
  tegas(JSON.stringify(t.gaya) === JSON.stringify(G.dariData(bawaan.gaya.find((x) => x.id === "kolase-hangat"))), "token CLI harus sama dengan Gaya.dariData");
  const dasar = join(tmp, "dasar.json"); writeFileSync(dasar, JSON.stringify({ judul: "Halo", kurangiGerak: false }));
  const c = JSON.parse((await jalankan(["bun", cli, "terapkan", "data-gelap", "--props", dasar])).out);
  tegas(c.judul === "Halo" && c.gaya.id === "data-gelap", "props dasar harus tergabung");
  const berGaya = join(tmp, "bergaya.json"); writeFileSync(berGaya, JSON.stringify({ gaya: 1 }));
  tegas((await jalankan(["bun", cli, "terapkan", "data-gelap", "--props", berGaya])).kode === 2, "props yang sudah memuat 'gaya' harus ditolak");
  const kg = JSON.parse((await jalankan(["bun", cli, "terapkan", "kolase-hangat", "--kurangi-gerak"])).out);
  tegas(kg.kurangiGerak === true && kg.gaya.gerak.padaDua === false, "--kurangi-gerak");
  const berkas = join(tmp, "milik.json"); writeFileSync(berkas, JSON.stringify({ ...satu(), id: "milik-proyek" }));
  tegas(JSON.parse((await jalankan(["bun", cli, "terapkan", berkas])).out).gaya.id === "milik-proyek", "gaya berkas proyek harus bisa diterapkan");
  const semua = await jalankan(["bun", cli, "terapkan", "--semua"]);
  tegas(semua.kode === 0 && semua.out === readFileSync(join(akar, "templates", "gaya-galeri", "props.json"), "utf8"),
    "templates/gaya-galeri/props.json tidak sinkron: jalankan `bun run gaya-visual -- terapkan --semua --out templates/gaya-galeri/props.json`");
});

daftar("(j) templat gaya-galeri: lint lolos dan dua still md5 identik", async () => {
  const lint = await jalankan(["bun", join(akar, "scripts", "lint-komposisi.mjs"), join(akar, "templates", "gaya-galeri"), "--ketat"]);
  tegas(lint.kode === 0, "lint-komposisi gagal: " + lint.out + lint.err);
  const hash = [];
  for (const n of ["x", "y"]) {
    const f = join(tmp, n + ".png");
    const r = await jalankan(["bun", renderCli, join(akar, "templates", "gaya-galeri", "index.html"), "--out", f, "--still", "80", "--props-file", join(akar, "templates", "gaya-galeri", "props.json")]);
    tegas(r.kode === 0, "render still gagal: " + r.err);
    hash.push(sha(readFileSync(f)));
  }
  tegas(hash[0] === hash[1], "dua still tidak identik");
});

let gagal = 0;
try {
  for (const [nama, fn] of uji) {
    try { await fn(); console.log(`ok   ${nama}`); } catch (e) { gagal++; console.log(`GAGAL ${nama}\n     ${e.message}`); }
  }
} finally { rmSync(tmp, { recursive: true, force: true }); }
console.log(gagal ? `\n${gagal} uji gagal` : `\nsemua ${uji.length} uji lolos`);
process.exit(gagal ? 1 : 0);
