#!/usr/bin/env bun
/**
 * uji-cek.mjs — uji `bun run cek` (scripts/cek.mjs dan cek-lib.js, F7/05 #117).
 * Tanpa jaringan. Bagian murni (dekode PNG, ukur kontras, aturan, izin) diuji tanpa browser;
 * bagian CLI memakai Chromium dengan fixture kecil di folder sementara dan sampel templat
 * dengan --sampel 3 supaya uji tetap di bawah 60 detik. Exit 0 bila semua lolos.
 *
 *   bun scripts/uji-cek.mjs
 */
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { cariBrowser } from "./browser.js";
import { bukaSesi, buatJaring } from "./render-sesi.mjs";
import {
  analisisSapuan, aturanDariAudiens, bedaGrid, dekodePng, evaluasiFrame, gridPng, kumpulkanKotakTeks, rapikanTemuan, tandaiStabil, teksBesar, ukurKontras, uraiIzin,
} from "./cek-lib.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cek = join(akar, "scripts", "cek.mjs");
const runtimeUrl = pathToFileURL(join(akar, "scripts", "runtime.js")).href;
const RT = createRequire(import.meta.url)("./runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-cek-"));
const audiensData = JSON.parse(await Bun.file(join(akar, "data", "audiens.json")).text());

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
/** Jalankan cek.mjs; kembalikan { kode, err, json, mentah } (json dari --json bila ada). */
async function cekJson(file, ...opsi) {
  const r = await jalankan(["bun", cek, file, "--json", ...opsi]);
  let json = null;
  try { json = JSON.parse(r.out); } catch { /* biarkan null */ }
  return { kode: r.kode, err: r.err, json, mentah: r.out };
}
const kodeSet = (r, frame) => new Set(r.json.temuan.filter((t) => frame === undefined || t.frame === frame).map((t) => t.kode));

// ---------------------------------------------------------------- fixture
// Halaman 1920x1080 (frame 0 kosong: semua elemen disembunyikan, latar putih seragam). Dari frame 1
// elemen tampil dan diam, sehingga lolos pemeriksaan stabilitas. console.error sengaja di frame 4.
const abuDuaBanding = (() => {
  let terbaik = 0;
  for (let g = 120; g < 255; g++) {
    if (Math.abs(RT.kontras([g, g, g], [255, 255, 255]) - 2) < Math.abs(RT.kontras([terbaik, terbaik, terbaik], [255, 255, 255]) - 2)) terbaik = g;
  }
  return terbaik;
})();
function halaman({ isi, frame0Tampil = false, galatDiFrame = null, durasi = 6 }) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>fixture cek</title><style>
html, body { margin: 0; background: #fff; }
#k { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #fff; font-family: "DejaVu Sans", "Liberation Sans", sans-serif; }
.t { position: absolute; margin: 0; white-space: nowrap; color: #111; }
</style></head><body><div id="k">${isi}</div>
<script src="${runtimeUrl}"></script>
<script>
defineVideo({ width: 1920, height: 1080, fps: 30, durationInFrames: ${durasi}, render: function (frame, ctx) {
  var tampil = ${frame0Tampil ? "true" : "frame >= 1"};
  var semua = document.querySelectorAll(".t");
  for (var i = 0; i < semua.length; i++) {
    semua[i].style.display = tampil ? "block" : "none";
    if (ctx.props.judul && semua[i].id === "judul") semua[i].textContent = ctx.props.judul;
  }
  ${galatDiFrame === null ? "" : `if (frame === ${galatDiFrame}) console.error("galat sengaja uji cek");`}
} });
</script></body></html>`;
}
const gray = `rgb(${abuDuaBanding},${abuDuaBanding},${abuDuaBanding})`;
const elemenCacat = (izin = {}) => `
<div id="baik" class="t" style="left:300px;top:150px;font-size:72px">Teks yang baik</div>
<div id="luber" class="t" ${izin.luber ?? ""} style="left:1500px;top:300px;font-size:80px">Teks melewati tepi kanan</div>
<div id="aman" class="t" ${izin.aman ?? ""} style="left:20px;top:500px;font-size:60px">Teks di luar area aman</div>
<div id="pudar" class="t" ${izin.pudar ?? ""} style="left:300px;top:620px;font-size:64px;color:${gray}">Kontras sekitar dua banding satu</div>
<div id="kecil" class="t" ${izin.kecil ?? ""} style="left:300px;top:760px;font-size:12px">teks terlalu kecil</div>`;

const berkas = {
  cacat: join(tmp, "cacat.html"),
  izin: join(tmp, "izin.html"),
  bersih: join(tmp, "bersih.html"),
};
writeFileSync(berkas.cacat, halaman({ isi: elemenCacat(), galatDiFrame: 4 }));
writeFileSync(berkas.izin, halaman({
  isi: `<div data-cek-izin="teks-kecil kredit sengaja kecil; kontras-rendah watermark disengaja">${elemenCacat({
    luber: 'data-cek-izin="teks-luber judul sengaja dipotong tepi"',
    aman: 'data-cek-izin="teks-luar-area-aman hiasan tepi"',
  })}</div>`,
}));
writeFileSync(berkas.bersih, halaman({
  frame0Tampil: true,
  isi: `<div id="judul" class="t" style="left:300px;top:300px;font-size:72px">Judul yang aman dan terbaca</div>
<div id="sedang" class="t" style="left:300px;top:500px;font-size:48px">Teks sedang yang cukup untuk umum</div>`,
}));

// --------------------------------------------------------------- pembantu PNG
function pngDari(w, h, piksel, tipeFilter = 0) {
  const bpp = 3;
  const baris = w * bpp;
  const mentah = Buffer.alloc((baris + 1) * h);
  const asli = Buffer.alloc(baris * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = piksel(x, y);
    asli.set([r, g, b], y * baris + x * bpp);
  }
  for (let y = 0; y < h; y++) {
    mentah[y * (baris + 1)] = tipeFilter;
    for (let i = 0; i < baris; i++) {
      const v = asli[y * baris + i];
      const a = i >= bpp ? asli[y * baris + i - bpp] : 0;
      const up = y > 0 ? asli[(y - 1) * baris + i] : 0;
      const c = i >= bpp && y > 0 ? asli[(y - 1) * baris + i - bpp] : 0;
      let pred = 0;
      if (tipeFilter === 1) pred = a;
      else if (tipeFilter === 2) pred = up;
      else if (tipeFilter === 3) pred = (a + up) >> 1;
      else if (tipeFilter === 4) {
        const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      mentah[y * (baris + 1) + 1 + i] = (v - pred) & 255;
    }
  }
  const potong = (nama, isi) => {
    const b = Buffer.alloc(12 + isi.length);
    b.writeUInt32BE(isi.length, 0);
    b.write(nama, 4, "latin1");
    isi.copy(b, 8);
    return b; // CRC tidak dihitung ulang: dekoder tidak memeriksanya
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), potong("IHDR", ihdr), potong("IDAT", deflateSync(mentah)), potong("IEND", Buffer.alloc(0))]);
}
const pngRata = (w, h, fn) => dekodePng(pngDari(w, h, fn));

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

// ------------------------------------------------------------- uji murni
daftar("dekodePng: kelima jenis filter PNG menghasilkan piksel yang sama", () => {
  const fn = (x, y) => [(x * 7 + y * 3) & 255, (x * 5) & 255, (y * 11 + x) & 255];
  for (let f = 0; f <= 4; f++) {
    const p = pngRata(9, 7, fn);
    const q = dekodePng(pngDari(9, 7, fn, f));
    tegas(q.w === 9 && q.h === 7, `ukuran filter ${f}`);
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) {
      const o = (y * 9 + x) * 4;
      tegas(q.data[o] === fn(x, y)[0] && q.data[o + 1] === fn(x, y)[1] && q.data[o + 2] === fn(x, y)[2] && q.data[o + 3] === 255, `piksel ${x},${y} filter ${f}`);
      tegas(p.data[o] === q.data[o], `filter ${f} berbeda dari filter 0`);
    }
  }
});

daftar("ukurKontras: hitam di putih, abu di putih, teks redup, dan latar gradien", () => {
  const putihHitam = pngRata(100, 40, (x, y) => (x >= 10 && x < 20 && y >= 10 && y < 30 ? [0, 0, 0] : [255, 255, 255]));
  const k1 = ukurKontras(putihHitam, { x: 0, y: 0, w: 100, h: 40 }, [0, 0, 0, 1], 1);
  tegas(Math.abs(k1.rasio - 21) < 0.01, `hitam di putih ${k1.rasio}`);
  const abu = pngRata(100, 40, (x, y) => (x >= 10 && x < 40 && y >= 10 && y < 30 ? [abuDuaBanding, abuDuaBanding, abuDuaBanding] : [255, 255, 255]));
  const k2 = ukurKontras(abu, { x: 0, y: 0, w: 100, h: 40 }, [abuDuaBanding, abuDuaBanding, abuDuaBanding, 1], 1);
  tegas(k2.rasio > 1.9 && k2.rasio < 2.1, `abu ${k2.rasio}`);
  // huruf mendominasi kotak: latar tetap putih
  const dominan = pngRata(100, 40, (x) => (x < 80 ? [0, 0, 0] : [255, 255, 255]));
  const k3 = ukurKontras(dominan, { x: 0, y: 0, w: 100, h: 40 }, [0, 0, 0, 1], 1);
  tegas(Math.abs(k3.rasio - 21) < 0.01, `huruf dominan ${k3.rasio}`);
  // huruf diredupkan lapisan lain (warna CSS #fff, tampak abu): campuran teks-latar bukan latar
  const redup = pngRata(100, 40, (x, y) => (x >= 10 && x < 60 && y >= 10 && y < 30 ? [218, 220, 224] : [27, 34, 46]));
  const k4 = ukurKontras(redup, { x: 0, y: 0, w: 100, h: 40 }, [248, 250, 252, 1], 1);
  tegas(k4.rasio > 10, `huruf redup ${k4.rasio}`);
  // teks setengah buram: warna tampak dicampur dengan latar
  const buram = pngRata(100, 40, (x, y) => (x >= 10 && x < 60 && y >= 10 && y < 30 ? [128, 128, 128] : [255, 255, 255]));
  const k5 = ukurKontras(buram, { x: 0, y: 0, w: 100, h: 40 }, [0, 0, 0, 1], 0.5);
  tegas(k5.rasio > 3.5 && k5.rasio < 4.5, `alfa 0,5 ${k5.rasio}`);
  // gradien: bagian terang berbeda rona (bin >= 5%) menentukan kontras terburuk untuk teks putih
  // (gradien searah ruas latar-teks, mis. abu gelap ke abu terang, tidak terukur: lihat docs/cek-komposisi.md)
  const grad = pngRata(100, 40, (x) => (x < 50 ? [20, 20, 20] : [255, 230, 150]));
  const k6 = ukurKontras(grad, { x: 0, y: 0, w: 100, h: 40 }, [255, 255, 255, 1], 1);
  tegas(k6.rasio < 2, `gradien terburuk ${k6.rasio}`);
});

daftar("teksBesar, uraiIzin, dan aturanDariAudiens", () => {
  tegas(teksBesar(24, 400) && !teksBesar(23, 400) && teksBesar(19, 700) && !teksBesar(18, 700), "batas teks besar");
  const iz = uraiIzin(["teks-kecil alasan satu; kontras-rendah", " teks-luber  alasan lain "]);
  tegas(iz.length === 3 && iz[0].kode === "teks-kecil" && iz[0].alasan === "alasan satu" && iz[1].alasan === "" && iz[2].alasan === "alasan lain", JSON.stringify(iz));
  const umum = aturanDariAudiens(audiensData, ["umum"]);
  tegas(umum.pengaliUkuranTeks === 1 && umum.kontrasTeks === 4.5 && umum.kontrasTeksBesar === 3, JSON.stringify(umum));
  const gabung = aturanDariAudiens(audiensData, ["umum", "lansia"]);
  tegas(gabung.pengaliUkuranTeks === 1.5 && gabung.kontrasTeks === 7 && gabung.kontrasTeksBesar === 4.5, JSON.stringify(gabung));
  let pesan = "";
  try { aturanDariAudiens(audiensData, ["tidak-ada"]); } catch (e) { pesan = e.message; }
  tegas(/tidak dikenal/.test(pesan), `profil salah: ${pesan}`);
});

daftar("tandaiStabil: elemen yang bergerak atau baru dilewati", () => {
  const dasar = { sel: "div#a", x: 10, y: 10, w: 100, h: 20, fontPx: 30, opasitas: 1 };
  const r = tandaiStabil([dasar, { ...dasar, sel: "div#b" }, { ...dasar, sel: "div#c" }], [dasar, { ...dasar, sel: "div#b", x: 40 }]);
  tegas(r[0].stabil && !r[1].stabil && !r[2].stabil, JSON.stringify(r.map((k) => k.stabil)));
  tegas(tandaiStabil([dasar], null)[0].stabil, "tanpa pembanding dianggap stabil");
});

daftar("evaluasiFrame: aturan murni, izin dengan alasan, dan urutan deterministik", () => {
  const aturan = aturanDariAudiens(audiensData, ["umum"]);
  const k = (sel, x, y, w, h, extra = {}) => ({ sel, x, y, w, h, fontPx: 60, bobot: 400, warna: [0, 0, 0, 1], opasitas: 1, izin: [], cuplikan: sel, ...extra });
  const png = pngRata(64, 36, () => [255, 255, 255]);
  const kotak = [
    k("a", 100, 100, 200, 60),
    k("b", 1800, 100, 200, 60), // luber (kanvas 1920 lebar)
    k("c", 10, 400, 200, 60), // luar area aman
    k("d", 100, 500, 200, 20, { fontPx: 12 }), // kecil
    k("e", 100, 700, 200, 60, { izin: ["teks-luar-area-aman"] }), // izin tanpa alasan (tapi di area aman: tak ada temuan)
    k("f", 20, 800, 200, 60, { izin: ["teks-luar-area-aman hiasan tepi"] }), // dikecualikan
    k("g", 20, 900, 200, 60, { izin: ["teks-luar-area-aman"] }), // izin tanpa alasan: tetap ada temuan + peringatan izin
    k("h", 5000, 100, 100, 50), // seluruhnya di luar kanvas: bukan luber
  ];
  kotak.push(k("i", 5000 - 4900, 100, 400, 60, { opasitas: 0 })); // tak tampak: luber diabaikan
  kotak.push(k("j", 1850, 300, 300, 60, { warna: [0, 0, 0, 0] })); // warna transparan: diabaikan
  const t = evaluasiFrame({ frame: 7, lebar: 1920, tinggi: 1080, kotak, kotakPembanding: null, png: null, aturan });
  const peta = (s) => t.filter((x) => x.selektor === s).map((x) => x.kode);
  tegas(peta("a").length === 0, `a ${peta("a")}`);
  tegas(peta("b").join() === "teks-luber", `b ${peta("b")}`);
  tegas(peta("c").join() === "teks-luar-area-aman", `c ${peta("c")}`);
  tegas(peta("d").join() === "teks-kecil", `d ${peta("d")}`);
  tegas(peta("i").length === 0 && peta("j").length === 0, `teks tak tampak ${peta("i")} ${peta("j")}`);
  tegas(peta("e").length === 0 && peta("f").length === 0 && peta("h").length === 0, `e,f,h ${peta("e")} ${peta("f")} ${peta("h")}`);
  tegas(peta("g").sort().join() === "izin-tanpa-alasan,teks-luar-area-aman", `g ${peta("g")}`);
  tegas(t.every((x) => x.frame === 7 && (x.tingkat === "galat" || x.tingkat === "peringatan")), "bentuk temuan");
  tegas(t.find((x) => x.kode === "teks-luber").tingkat === "galat", "luber adalah galat");
  // area aman potret memakai areaAmanVertikal
  const potret = evaluasiFrame({ frame: 0, lebar: 1080, tinggi: 1920, kotak: [k("p", 100, 1700, 300, 60)], kotakPembanding: null, png: null, aturan });
  tegas(potret.some((x) => x.kode === "teks-luar-area-aman"), "potret: zona bawah platform");
  tegas(JSON.stringify(rapikanTemuan([...t, ...t])) === JSON.stringify(rapikanTemuan(t)), "duplikat dibuang");
});

daftar("frame0-kosong: piksel seragam tanpa konten saja", () => {
  const aturan = aturanDariAudiens(audiensData, ["umum"]);
  const seragam = pngRata(32, 18, () => [10, 20, 30]);
  const bergaris = pngRata(32, 18, (x) => (x < 16 ? [10, 20, 30] : [90, 20, 30]));
  const p = (png, extra = {}) => evaluasiFrame({ frame: 0, lebar: 1920, tinggi: 1080, kotak: [], kotakPembanding: null, png, aturan, ...extra }).map((x) => x.kode);
  tegas(p(seragam).join() === "frame0-kosong", "seragam tanpa konten");
  tegas(p(bergaris).length === 0, "ada variasi piksel");
  tegas(p(seragam, { gambar: 1 }).length === 0, "ada gambar tampak");
  tegas(evaluasiFrame({ frame: 5, lebar: 1920, tinggi: 1080, kotak: [], kotakPembanding: null, png: seragam, aturan }).length === 0, "hanya frame 0");
});

// --------------------------------------------------------- uji murni: sapuan
// Sampel sintetis: kotak teks dengan isi penuh; grid berubah per sampel kecuali `diam`.
const gridPolos = (v) => ({ k: 4, b: 3, data: new Uint8Array(12 * 3).fill(v) });
const kt = (sel, isi, extra = {}) => ({ sel, x: 100, y: 100, w: 300, h: 50, fontPx: 48, bobot: 400, warna: [0, 0, 0, 1], opasitas: 1, izin: [], cuplikan: isi, isi, caption: false, terpotong: false, ...extra });
function sapu(kotakPer, { fps = 30, langkah = 6, diam = false, aturan = aturanDariAudiens(audiensData, ["umum"]), izinDok } = {}) {
  const sampel = kotakPer.map((kotak, i) => ({ frame: i * langkah, kotak, grid: gridPolos(diam ? 10 : (i * 20) % 250), izinDok }));
  return analisisSapuan({ fps, lebar: 1280, tinggi: 720, sampel, aturan });
}
const kodeDari = (h, sel) => h.temuan.filter((t) => sel === undefined || t.selektor === sel).map((t) => t.kode);

daftar("gridPng dan bedaGrid: rata-rata kotak deterministik, ambang selisih", () => {
  const a = pngRata(128, 72, (x) => (x < 64 ? [10, 20, 30] : [200, 100, 50]));
  const g = gridPng(a);
  tegas(g.k === 64 && g.b === 36 && g.data.length === 64 * 36 * 3, `ukuran grid ${g.k}x${g.b}`);
  tegas(g.data[0] === 10 && g.data[(63) * 3] === 200, "nilai sel kiri dan kanan");
  tegas(!bedaGrid(g, gridPng(a)), "tangkapan sama tidak berbeda");
  const sedikit = pngRata(128, 72, (x) => (x < 64 ? [12, 20, 30] : [200, 100, 50]));
  tegas(!bedaGrid(g, gridPng(sedikit)), "selisih 2 di bawah ambang");
  const banyak = pngRata(128, 72, (x) => (x < 64 ? [20, 20, 30] : [200, 100, 50]));
  tegas(bedaGrid(g, gridPng(banyak)), "selisih 10 di atas ambang");
});

daftar("sapuan murni: aturanDariAudiens membawa cps terkecil; lansia menaikkan durasi minimum", () => {
  tegas(aturanDariAudiens(audiensData, ["umum"]).cps === 17 && aturanDariAudiens(audiensData, ["lansia"]).cps === 14, "cps profil");
  tegas(aturanDariAudiens(audiensData, ["umum", "lansia"]).cps === 14, "gabungan memakai cps terkecil");
  const teks = "Teks cukup panjang untuk menguji lansia";
  const perluUmum = RT.durasiBaca(teks, { cps: 17 }).detik + 0.4;
  const perluLansia = RT.durasiBaca(teks, { cps: 14 }).detik + 0.4;
  // utuh 15 sampel x 6 frame: (84 + 1) / 30 = 2,83 s, di antara dua minimum
  const kotakPer = Array.from({ length: 15 }, () => [kt("div#t", teks)]);
  const umum = sapu(kotakPer);
  const lansia = sapu(kotakPer, { aturan: aturanDariAudiens(audiensData, ["lansia"]) });
  const utuh = umum.blok[0].utuhDetik;
  tegas(utuh > perluUmum && utuh < perluLansia, `prasyarat: utuh ${utuh}, umum ${perluUmum}, lansia ${perluLansia}`);
  tegas(!kodeDari(umum).includes("teks-singkat"), `umum: ${kodeDari(umum)}`);
  tegas(kodeDari(lansia).includes("teks-singkat") && lansia.blok[0].perluDetik > umum.blok[0].perluDetik, `lansia: ${kodeDari(lansia)}`);
});

daftar("sapuan murni: teks ketik satu blok; angka berjalan satu blok; ganti teks memulai blok baru", () => {
  const akhir = "Mengetik sampai selesai";
  const ketik = Array.from({ length: 30 }, (_, i) => [kt("div#k", akhir.slice(0, Math.min(akhir.length, 3 + i)))]);
  const h = sapu(ketik);
  tegas(h.blok.length === 1 && h.blok[0].teks === akhir, `ketik: ${JSON.stringify(h.blok)}`);
  tegas(!kodeDari(h).length, `ketik tak bertemuan: ${kodeDari(h)}`);
  // waktu baca dihitung dari teks utuh, bukan dari awal mengetik: 3 sampel utuh terlalu singkat
  const singkat = sapu(Array.from({ length: 24 }, (_, i) => [kt("div#k", akhir.slice(0, Math.min(akhir.length, 1 + i)))]));
  tegas(singkat.blok.length === 1 && kodeDari(singkat).join() === "teks-singkat", `ketik singkat: ${kodeDari(singkat)} ${JSON.stringify(singkat.blok)}`);
  const angka = sapu(Array.from({ length: 20 }, (_, i) => [kt("div#n", `${i * 5}%`)]));
  tegas(angka.blok.length === 1, `angka berjalan: ${angka.blok.length} blok`);
  const ganti = sapu(Array.from({ length: 20 }, (_, i) => [kt("div#g", i < 10 ? "Teks pertama" : "Teks kedua beda")]));
  tegas(ganti.blok.length === 2, `ganti teks: ${ganti.blok.length} blok`);
});

daftar("sapuan murni: peralihan antar adegan berselektor kembar tidak memecah blok (jejak struktural, #185)", () => {
  // dua adegan berjudul selektor sama; tumpuk: adegan 1 di jejak "div0/div0/h20", adegan 2 di "div0/div1/h20"
  const j1 = "div0/div0/h20", j2 = "div0/div1/h20", j2geser = "div0/div0/h20";
  const sel = "div#k>div.s>h2.t";
  const A = "Judul adegan pertama", B = "Judul adegan kedua";
  const kotakPer = [];
  for (let i = 0; i < 40; i++) {
    const k = [];
    if (i < 20) k.push(kt(sel, A, { jejak: j1 })); // adegan 1 tampil, lalu dilepas dari DOM
    if (i >= 15 && i < 20) k.push(kt(sel, B, { jejak: j2, opasitas: 0.4 })); // pudar masuk saat tumpuk
    if (i >= 20) k.push(kt(sel, B, { jejak: j2geser })); // adegan 1 lepas: adegan 2 bergeser ke urutan 0
    kotakPer.push(k);
  }
  const h = sapu(kotakPer, { langkah: 6 });
  tegas(h.blok.length === 2, `dua blok, bukan serpihan: ${JSON.stringify(h.blok)}`);
  tegas(kodeDari(h).length === 0, `tanpa temuan palsu: ${kodeDari(h)}`);
  const b = h.blok.find((x) => x.teks === B);
  tegas(b && b.mulai === 15 * 6 && b.akhir === 39 * 6, `blok kedua utuh sepanjang hidupnya: ${JSON.stringify(b)}`);
  // kilasan singkat sungguhan tetap ditandai (utuh 4 sampel x 6 frame = 0,8 s < minimum)
  const kilas = sapu(Array.from({ length: 30 }, (_, i) => (i >= 10 && i < 14 ? [kt("div#kilas", "Kilasan singkat sungguhan", { jejak: "div1" })] : [])), { langkah: 6 });
  tegas(kodeDari(kilas).join() === "teks-singkat", `kilasan singkat: ${kodeDari(kilas)}`);
  // sampel lama tanpa jejak: perilaku selektor + urutan tidak berubah
  const lama = sapu(Array.from({ length: 30 }, () => [kt("div#lama", "Tanpa jejak")]));
  tegas(lama.blok.length === 1 && !kodeDari(lama).length, "tanpa jejak");
});

daftar("sapuan murni: tidak pernah utuh (terpotong, keluar kanvas, redup), caption dan teks tak tampak dilewati, izin", () => {
  const per = (extra) => Array.from({ length: 30 }, () => extra());
  const h = sapu(per(() => [
    kt("div#potong", "Teks dipotong pagar", { terpotong: true }),
    kt("div#luar", "Teks keluar kanvas", { x: 1200, w: 300 }),
    kt("div#redup", "Teks redup", { opasitas: 0.5 }),
    kt("div#cap", "Caption pendek", { caption: true, opasitas: 0.5 }),
    kt("div#gaib", "Tak tampak", { opasitas: 0 }),
    kt("div#izin", "Teks dipotong sengaja", { terpotong: true, izin: ["teks-tak-utuh ticker sengaja terpotong"] }),
    kt("div#baik", "Teks baik dan lama"),
  ]));
  for (const s of ["div#potong", "div#luar", "div#redup"]) tegas(kodeDari(h, s).join() === "teks-tak-utuh", `${s}: ${kodeDari(h, s)}`);
  for (const s of ["div#cap", "div#gaib", "div#izin", "div#baik"]) tegas(kodeDari(h, s).length === 0, `${s} bertemuan ${kodeDari(h, s)}`);
  tegas(h.blok.every((b) => b.selektor !== "div#cap" && b.selektor !== "div#gaib"), "blok caption dan tak tampak tidak dilacak");
});

daftar("sapuan murni: jeda mati dari tangkapan tak berubah >= 3 s (batas bawah), jangkar menangkap pergeseran lambat, izin dokumen", () => {
  const kosong = Array.from({ length: 20 }, () => []); // 20 sampel x 6 frame = frame 0..114
  const mati = sapu(kosong, { diam: true });
  const jm = mati.temuan.filter((t) => t.kode === "jeda-mati");
  tegas(jm.length === 1 && jm[0].frame === 0 && jm[0].tingkat === "peringatan", `jeda mati: ${JSON.stringify(mati.temuan)}`);
  // 15 sampel: (84 + 1) / 30 = 2,83 s < 3 s
  tegas(!kodeDari(sapu(Array.from({ length: 15 }, () => []), { diam: true })).includes("jeda-mati"), "2,83 s bukan jeda mati");
  // jeda 3,03 s di tengah gerak: hanya satu temuan, dimulai di frame awal jeda
  const sampel = Array.from({ length: 40 }, (_, i) => ({ frame: i * 6, kotak: [], grid: gridPolos(i < 10 || i >= 30 ? (i * 20) % 250 : 77) }));
  const tengah = analisisSapuan({ fps: 30, lebar: 1280, tinggi: 720, sampel, aturan: aturanDariAudiens(audiensData, ["umum"]) });
  const jt = tengah.temuan.filter((t) => t.kode === "jeda-mati");
  tegas(jt.length === 1 && jt[0].frame === 60, `jeda tengah: ${JSON.stringify(jt)}`);
  // pergeseran lambat (2 per sampel) menumpuk terhadap jangkar sehingga bukan jeda mati
  const lambat = Array.from({ length: 20 }, (_, i) => ({ frame: i * 6, kotak: [], grid: gridPolos(10 + i * 2) }));
  tegas(analisisSapuan({ fps: 30, lebar: 1280, tinggi: 720, sampel: lambat, aturan: aturanDariAudiens(audiensData, ["umum"]) }).temuan.length === 0, "pergeseran lambat");
  tegas(!kodeDari(sapu(kosong, { diam: true, izinDok: ["jeda-mati layar statis disengaja"] })).includes("jeda-mati"), "izin dokumen dengan alasan");
  const tanpa = kodeDari(sapu(kosong, { diam: true, izinDok: ["jeda-mati"] }));
  tegas(tanpa.includes("jeda-mati") && tanpa.includes("izin-tanpa-alasan"), `izin tanpa alasan: ${tanpa}`);
});

// --------------------------------------------------------------- uji CLI
daftar("CLI: setiap cacat sengaja menghasilkan kode temuannya (kode keluar 2)", async () => {
  const r = await cekJson(berkas.cacat, "--frame", "0,3,4");
  tegas(r.json, `JSON tidak terbaca: ${r.err}`);
  tegas(r.kode === 2, `kode keluar ${r.kode}`);
  const k3 = kodeSet(r, 3);
  for (const kode of ["teks-luber", "teks-luar-area-aman", "kontras-rendah", "teks-kecil"]) tegas(k3.has(kode), `${kode} tidak ada di frame 3: ${[...k3]}`);
  tegas(kodeSet(r, 0).has("frame0-kosong"), "frame0-kosong tidak ada");
  tegas(kodeSet(r, 4).has("galat-halaman"), "galat-halaman tidak ada di frame 4");
  const sel = (kode) => r.json.temuan.find((t) => t.frame === 3 && t.kode === kode)?.selektor;
  tegas(sel("teks-luber") === "div#luber" && sel("teks-luar-area-aman") === "div#aman" && sel("kontras-rendah") === "div#pudar" && sel("teks-kecil") === "div#kecil", `selektor ${JSON.stringify(r.json.temuan.filter((t) => t.frame === 3).map((t) => [t.kode, t.selektor]))}`);
  const rasio = r.json.temuan.find((t) => t.kode === "kontras-rendah").rasio;
  tegas(rasio > 1.9 && rasio < 2.1, `rasio kontras ${rasio}`);
  tegas(!r.json.temuan.some((t) => t.selektor === "div#baik"), "elemen baik tidak boleh bertemuan");
  tegas(r.json.ringkasan.galat >= 2 && r.json.ringkasan.peringatan >= 4, JSON.stringify(r.json.ringkasan));
  tegas(r.json.kanvas.lebar === 1920 && r.json.sampel.join() === "0,3,4" && r.json.audiens.join() === "umum", "kepala JSON");
});

daftar("CLI: keluaran JSON identik pada dua kali jalan", async () => {
  const a = await cekJson(berkas.cacat, "--sampel", "4");
  const b = await cekJson(berkas.cacat, "--sampel", "4");
  tegas(a.json && a.mentah === b.mentah, "JSON dua kali jalan berbeda");
});

daftar("CLI: komposisi bersih tanpa temuan (kode keluar 0), props lewat --props", async () => {
  const r = await cekJson(berkas.bersih, "--sampel", "3");
  tegas(r.kode === 0 && r.json.temuan.length === 0, `bersih: kode ${r.kode} ${r.mentah}`);
  const panjang = await cekJson(berkas.bersih, "--sampel", "2", "--props", JSON.stringify({ judul: "Judul yang sangat panjang ".repeat(8) }));
  tegas(panjang.kode === 2 && kodeSet(panjang).has("teks-luber"), `props panjang: kode ${panjang.kode} ${[...kodeSet(panjang)]}`);
  const file = join(tmp, "props.json");
  writeFileSync(file, JSON.stringify({ judul: "Judul pendek" }));
  const dariBerkas = await cekJson(berkas.bersih, "--sampel", "2", "--props-file", file);
  tegas(dariBerkas.kode === 0, `props-file: kode ${dariBerkas.kode}`);
});

daftar("CLI: --audiens lansia memperketat ukuran teks; --ketat menjadikan peringatan gagal", async () => {
  const umum = await cekJson(berkas.bersih, "--sampel", "1");
  tegas(umum.kode === 0 && umum.json.temuan.length === 0, "umum tanpa temuan");
  const lansia = await cekJson(berkas.bersih, "--sampel", "1", "--audiens", "lansia");
  tegas(lansia.kode === 0 && kodeSet(lansia).has("teks-kecil"), `lansia: kode ${lansia.kode} ${[...kodeSet(lansia)]}`);
  const ketat = await cekJson(berkas.bersih, "--sampel", "1", "--audiens", "lansia", "--ketat");
  tegas(ketat.kode === 2, `--ketat kode ${ketat.kode}`);
});

daftar("CLI: data-cek-izin dengan alasan menekan temuan; tanpa alasan tidak", async () => {
  const r = await cekJson(berkas.izin, "--frame", "3");
  tegas(r.json, `JSON: ${r.err}`);
  tegas(r.kode === 0, `kode keluar ${r.kode}: ${JSON.stringify(r.json.temuan)}`);
  tegas(r.json.temuan.length === 0, `masih ada temuan: ${JSON.stringify(r.json.temuan)}`);
  // varian tanpa alasan: izin pada #kecil tanpa alasan tidak menekan
  const tanpa = join(tmp, "izin-tanpa-alasan.html");
  writeFileSync(tanpa, halaman({ isi: `<div id="kecil" class="t" data-cek-izin="teks-kecil" style="left:300px;top:760px;font-size:12px">teks terlalu kecil</div>` }));
  const t = await cekJson(tanpa, "--frame", "3");
  tegas(kodeSet(t, 3).has("teks-kecil") && kodeSet(t, 3).has("izin-tanpa-alasan"), `tanpa alasan: ${[...kodeSet(t, 3)]}`);
});

daftar("CLI: galat pemakaian memberi kode keluar 1", async () => {
  const kasus = [
    [["bun", cek], "tanpa komposisi"],
    [["bun", cek, join(tmp, "tidak-ada.html")], "berkas tidak ada"],
    [["bun", cek, berkas.bersih, "--sampel", "0"], "--sampel 0"],
    [["bun", cek, berkas.bersih, "--frame", "a"], "--frame bukan angka"],
    [["bun", cek, berkas.bersih, "--sampel", "2", "--frame", "0"], "--sampel dan --frame"],
    [["bun", cek, berkas.bersih, "--audiens", "tidak-ada"], "profil audiens salah"],
    [["bun", cek, berkas.bersih, "--props", "[1]"], "props bukan objek"],
    [["bun", cek, "https://contoh.invalid/x.html"], "URL"],
    [["bun", cek, berkas.bersih, "--frame", "99"], "frame di luar rentang"],
  ];
  for (const [cmd, nama] of kasus) {
    const r = await jalankan(cmd);
    tegas(r.kode === 1, `${nama}: kode ${r.kode}`);
    tegas(/^cek\.mjs: /m.test(r.err), `${nama}: pesan galat tidak berawalan cek.mjs: "${r.err.trim().slice(0, 80)}"`);
  }
});

// ---------------------------------------------------- komposisi asli dan hook sesi (KP-125)
// Komposisi dengan <base href> sendiri (skrip relatif dimuat lewat base) dan ukuran teks dari query
// (location.search): keduanya dinilai apa adanya karena komposisi dimuat dari URL aslinya.
const dirBase = join(tmp, "komposisi-base");
mkdirSync(join(dirBase, "isi"), { recursive: true });
writeFileSync(join(dirBase, "isi", "teks.js"), 'window.TEKS_FIXTURE = "Judul dari berkas relatif";');
writeFileSync(join(dirBase, "index.html"), `<!doctype html><html><head><meta charset="utf-8"><base href="isi/"><title>fixture base</title><style>
html, body { margin: 0; background: #fff; }
#k { position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #fff; font-family: "DejaVu Sans", "Liberation Sans", sans-serif; }
#judul { position: absolute; left: 300px; top: 300px; margin: 0; white-space: nowrap; color: #111; }
</style></head><body><div id="k"><div id="judul"></div></div>
<script src="${runtimeUrl}"></script>
<script src="teks.js"></script>
<script>
defineVideo({ width: 1920, height: 1080, fps: 30, durationInFrames: 4, render: function () {
  if (typeof window.TEKS_FIXTURE !== "string") throw new Error("teks.js tidak termuat lewat <base> komposisi");
  var el = document.getElementById("judul");
  el.textContent = window.TEKS_FIXTURE;
  el.style.fontSize = (new URLSearchParams(location.search).get("ukuran") || "72") + "px";
} });
</script></body></html>`);
const urlBase = pathToFileURL(join(dirBase, "index.html")).href;
const isiFolder = (d) => readdirSync(d, { recursive: true }).sort().join("|");

daftar("CLI: komposisi ber-<base> sendiri dan dengan query dinilai apa adanya (tanpa salinan sementara)", async () => {
  const sebelum = isiFolder(dirBase);
  const r = await cekJson(join(dirBase, "index.html"), "--sampel", "3");
  tegas(r.json, `JSON: ${r.err}`);
  tegas(r.kode === 0 && r.json.temuan.length === 0, `base: kode ${r.kode} ${JSON.stringify(r.json.temuan)}`);
  const kecil = await cekJson(`${urlBase}?ukuran=12`, "--sampel", "3");
  tegas(kecil.json, `JSON query: ${kecil.err}`);
  tegas(kecil.kode === 0 && kodeSet(kecil).has("teks-kecil"), `query ukuran=12: kode ${kecil.kode} ${[...kodeSet(kecil)]}`);
  const besar = await cekJson(`${urlBase}?ukuran=80`, "--sampel", "3");
  tegas(besar.json && besar.kode === 0 && besar.json.temuan.length === 0, `query ukuran=80: kode ${besar.kode} ${besar.mentah.slice(0, 200)}`);
  tegas(isiFolder(dirBase) === sebelum, `folder komposisi berubah: ${sebelum} -> ${isiFolder(dirBase)}`);
  const tidakAda = await jalankan(["bun", cek, `${pathToFileURL(join(dirBase, "tidak-ada.html")).href}?x=1`]);
  tegas(tidakAda.kode === 1 && /^cek\.mjs: komposisi tidak ditemukan/m.test(tidakAda.err), `file:// tidak ada: kode ${tidakAda.kode} ${tidakAda.err.trim().slice(0, 80)}`);
});

daftar("bukaSesi: evaluasi(fn, arg) baca-saja, menolak string, dan tidak mengubah byte tangkapan", async () => {
  const exe = cariBrowser();
  const buka = () => bukaSesi({ url: pathToFileURL(berkas.bersih).href, props: {}, exe, jaring: buatJaring(), skalaRaster: 1, log: () => {} });
  const a = await buka();
  const b = await buka();
  try {
    tegas(await a.evaluasi((x) => x.m + document.title.length, { m: 1 }) === 1 + "fixture cek".length, "hasil evaluasi");
    let ditolak = null;
    try { a.evaluasi("1+1"); } catch (e) { ditolak = e; }
    tegas(ditolak instanceof TypeError, `string harus ditolak dengan TypeError: ${ditolak}`);
    const urutan = async (sesi, dengan) => {
      await sesi.hangatkan(1);
      const hasil = [];
      for (const f of [1, 2, 3, 2]) {
        hasil.push(await sesi.ambil(f));
        if (dengan) await sesi.evaluasi(kumpulkanKotakTeks, { lebar: sesi.cfg.width, tinggi: sesi.cfg.height });
      }
      return hasil;
    };
    const polos = await urutan(a, false);
    const berhook = await urutan(b, true);
    tegas(polos.every((buf, i) => buf.equals(berhook[i])), "byte tangkapan berubah karena evaluasi");
    tegas(!a.jaring.ada() && !b.jaring.ada(), "evaluasi memicu permintaan jaringan");
  } finally {
    await a.tutup();
    await b.tutup();
  }
});

// Sampel templat dengan props contohnya; yang butuh persiapan klip (klip-tertanam, reaction, timeline)
// ditutup oleh uji klip dan timeline masing-masing.
daftar("templat: tanpa galat (peringatan diperbolehkan)", async () => {
  const props = async (nama) => {
    const f = join(akar, "templates", nama, "props.json");
    return (await Bun.file(f).exists()) ? ["--props-file", f] : [];
  };
  const narasi = join(tmp, "narasi-props.json");
  const bp = await jalankan(["bun", join(akar, "templates", "narasi-contoh", "buat-props.mjs"), "--out", narasi]);
  tegas(bp.kode === 0, `buat-props narasi gagal: ${bp.err}`);
  const daftarTemplat = [
    ["contoh-dasar", await props("contoh-dasar")],
    ["aset-contoh", []],
    ["reframe-contoh", []],
    ["sop", await props("sop")],
    ["transisi-galeri", await props("transisi-galeri")],
    ["panduan-langkah", await props("panduan-langkah")],
    ["narasi-contoh", ["--props-file", narasi]],
  ];
  const masalah = [];
  for (const [nama, opsi] of daftarTemplat) {
    const r = await cekJson(join(akar, "templates", nama, "index.html"), "--sampel", "3", ...opsi);
    if (!r.json) masalah.push(`${nama}: ${r.err.trim().slice(0, 200)}`);
    else if (r.kode !== 0 || r.json.ringkasan.galat !== 0) masalah.push(`${nama}: ${r.json.ringkasan.galat} galat: ${JSON.stringify(r.json.temuan.filter((t) => t.tingkat === "galat"))}`);
  }
  tegas(masalah.length === 0, masalah.join(" | "));
});

daftar("sapuan murni: lapisan peralihan (data-cek-peralihan) tidak memulai blok; kilasan sungguhan tetap ditandai (#199)", () => {
  const J = "Judul bersama dua adegan";
  // adegan 1 (jejak j1) tampil 0-19 sampel; peralihan 15-19: lapisan keluar memudar, adegan 2 (jejak j2) masuk dengan teks identik
  // dan catatan "Selipan" hanya muncul di dalam jendela peralihan pada lapisan keluar yang memudar
  const per = (peralihan) => {
    const kotakPer = [];
    for (let i = 0; i < 40; i++) {
      const k = [];
      if (i < 20) k.push(kt("h2.t", J, { jejak: "div0/h20", opasitas: i >= 15 ? 0.5 : 1, peralihan: peralihan && i >= 15 }));
      if (i >= 15 && i < 20) k.push(kt("p.s", "Selipan hanya saat peralihan", { jejak: "div0/p1", y: 300, opasitas: 0.5, peralihan }));
      if (i >= 15) k.push(kt("h2.t", J, { jejak: "div1/h20", opasitas: i < 18 ? 0.4 : 1 }));
      kotakPer.push(k);
    }
    return kotakPer;
  };
  const tanda = sapu(per(true), { langkah: 6 });
  tegas(kodeDari(tanda).length === 0, `lapisan bertanda tanpa temuan palsu: ${kodeDari(tanda)}`);
  tegas(tanda.dilewati.length === 1 && tanda.dilewati[0].teks === "Selipan hanya saat peralihan", `dilewati: ${JSON.stringify(tanda.dilewati)}`);
  tegas(tanda.blok.length === 2 && tanda.blok.every((b) => b.teks === J), `blok judul tetap dinilai: ${JSON.stringify(tanda.blok)}`);
  // tanpa penanda perilaku lama: teks yang hanya terlihat memudar dilaporkan tak utuh
  const tanpa = sapu(per(false), { langkah: 6 });
  tegas(kodeDari(tanpa).includes("teks-tak-utuh") && tanpa.dilewati.length === 0, `tanpa penanda: ${kodeDari(tanpa)}`);
  // kilasan 0,5 detik sungguhan di adegannya sendiri tetap ditandai walau kemudian memudar di lapisan peralihan
  const kilas = sapu(Array.from({ length: 30 }, (_, i) => (i >= 10 && i < 14 ? [kt("div#kilas", "Kilasan singkat sungguhan", { jejak: "div1" })]
    : i >= 14 && i < 17 ? [kt("div#kilas", "Kilasan singkat sungguhan", { jejak: "div1", opasitas: 0.5, peralihan: true })] : [])), { langkah: 6 });
  tegas(kodeDari(kilas).join() === "teks-singkat", `kilasan sebelum peralihan: ${kodeDari(kilas)}`);
  // kilasan 0,5 detik di lapisan peralihan saja tidak dinilai (bukan teks adegan)
  const hanyaPeralihan = sapu(Array.from({ length: 30 }, (_, i) => (i >= 10 && i < 14 ? [kt("div#kilas", "Kilasan singkat sungguhan", { jejak: "div1", peralihan: true })] : [])), { langkah: 6 });
  tegas(kodeDari(hanyaPeralihan).length === 0 && hanyaPeralihan.dilewati.length === 1, `hanya di peralihan: ${kodeDari(hanyaPeralihan)}`);
});

// ------------------------------------------------------------ uji CLI: sapuan
// Halaman 1280x720, 30 fps. Elemen diatur per frame lewat tampil(id, dari, sampai). Kotak merah bergerak
// terus supaya tangkapan selalu berubah (tanpa itu seluruh sisa video dihitung jeda mati).
function halamanSapu({ isi, render, durasi = 150, gerak = true, bodyAttr = "" }) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>fixture sapu</title><style>
html, body { margin: 0; background: #fff; }
#k { position: relative; width: 1280px; height: 720px; overflow: hidden; background: #fff; font-family: "DejaVu Sans", "Liberation Sans", sans-serif; }
.t { position: absolute; margin: 0; white-space: nowrap; color: #111; font-size: 48px; display: none; }
#g { position: absolute; top: 640px; width: 40px; height: 40px; background: #c33; }
</style></head><body ${bodyAttr}><div id="k">${gerak ? '<div id="g"></div>' : ""}${isi}</div>
<script src="${runtimeUrl}"></script>
<script>
function tampil(id, a, b, frame) { document.getElementById(id).style.display = frame >= a && frame < b ? "block" : "none"; }
defineVideo({ width: 1280, height: 720, fps: 30, durationInFrames: ${durasi}, render: function (frame) {
  ${gerak ? 'document.getElementById("g").style.left = ((frame * 8) % 1200) + "px";' : ""}
  ${render}
} });
</script></body></html>`;
}
const berkasSapu = join(tmp, "sapu.html");
writeFileSync(berkasSapu, halamanSapu({
  durasi: 200,
  isi: `
<div id="pendek" class="t" style="left:100px;top:60px">Judul singkat</div>
<div id="lama" class="t" style="left:100px;top:140px">Judul yang tampil lama</div>
<div id="ketik" class="t" style="left:100px;top:220px"></div>
<div id="ticker" class="t" style="left:0;top:300px">Berita berjalan yang lebih lebar daripada kanvas ini sehingga tak pernah muat utuh sama sekali di layar</div>
<div id="lewat" class="t" style="left:0;top:380px">Berita pendek</div>
<div id="pagar" style="position:absolute;left:100px;top:460px;width:300px;height:60px;overflow:hidden"><div id="dalam" class="t" style="left:0;top:0">Teks panjang yang terpotong pagar kontainer</div></div>
<div id="cap" data-caption="pop-on" class="t" style="left:100px;top:540px">Caption sekilas</div>
<div id="cap2" data-cek-caption class="t" style="left:100px;top:600px">Caption buatan sendiri</div>`,
  render: `
  tampil("pendek", 10, 25, frame);          // 0,5 detik
  tampil("lama", 40, 130, frame);           // 3 detik
  var akhir = "Mengetik teks ini sampai selesai", n = Math.max(0, Math.min(akhir.length, Math.floor((frame - 10) / 2)));
  document.getElementById("ketik").textContent = akhir.slice(0, n);
  tampil("ketik", 12, 200, frame);
  tampil("ticker", 0, 200, frame); document.getElementById("ticker").style.left = (1280 - frame * 10) + "px";
  tampil("lewat", 0, 200, frame); document.getElementById("lewat").style.left = (1280 - frame * 8) + "px";
  tampil("dalam", 0, 200, frame); document.getElementById("dalam").style.left = (200 - frame) + "px";
  tampil("cap", 20, 28, frame); tampil("cap2", 30, 38, frame);`,
}));
const berkasStatis = join(tmp, "statis.html");
writeFileSync(berkasStatis, halamanSapu({ durasi: 120, gerak: false, isi: `<div id="judul" class="t" style="left:100px;top:100px">Layar diam empat detik</div>`, render: 'tampil("judul", 0, 120, frame);' }));
const berkasStatisIzin = join(tmp, "statis-izin.html");
writeFileSync(berkasStatisIzin, halamanSapu({ durasi: 120, gerak: false, bodyAttr: 'data-cek-izin="jeda-mati kartu statis disengaja"', isi: `<div id="judul" class="t" style="left:100px;top:100px">Layar diam empat detik</div>`, render: 'tampil("judul", 0, 120, frame);' }));

const transisiUrl = pathToFileURL(join(akar, "scripts", "transisi.js")).href;
// dua adegan dengan judul identik dan transisi pudar 10 frame (frame 80..89); catatan hanya muncul di lapisan keluar
// selama peralihan. `Transisi.terapkan` memberi data-cek-peralihan pada lapisan keluar; berkas "tanpa" tidak memakai terapkan.
const halamanPeralihan = (pakaiTerapkan) => `<!doctype html><html><head><meta charset="utf-8"><title>fixture peralihan</title><style>
html, body { margin: 0; background: #fff; }
#k { position: relative; width: 1280px; height: 720px; overflow: hidden; background: #fff; font-family: "DejaVu Sans", "Liberation Sans", sans-serif; }
.a { position: absolute; left: 0; top: 0; width: 1280px; height: 720px; background: #fff; }
.t { position: absolute; margin: 0; white-space: nowrap; color: #111; font-size: 48px; left: 100px; }
#g { position: absolute; top: 640px; width: 40px; height: 40px; background: #c33; }
</style></head><body><div id="k"><div id="g"></div>
<div class="a" id="a0"><h2 class="t" style="top:100px">Judul bersama kedua adegan</h2><p class="t" id="cat" style="top:300px;display:none">Catatan peralihan</p></div>
<div class="a" id="a1"><h2 class="t" style="top:100px">Judul bersama kedua adegan</h2></div></div>
<script src="${runtimeUrl}"></script><script src="${transisiUrl}"></script>
<script>
var Tr = window.Transisi, susun = Tr.susunAdegan([{ durasi: 90 }, { durasi: 90, transisi: { jenis: "pudar", durasi: 10 } }], { fps: 30 });
var el = [document.getElementById("a0"), document.getElementById("a1")];
defineVideo({ width: 1280, height: 720, fps: 30, durationInFrames: susun.total, render: function (frame) {
  document.getElementById("g").style.left = ((frame * 8) % 1200) + "px";
  var s = susun.pada(frame);
  s.adegan.forEach(function (a, i) { ${pakaiTerapkan ? "Tr.terapkan({ keluar: a.gaya, aktif: a.keluar === true }, { keluar: el[i] });" : "Tr.terapkan({ keluar: a.gaya }, { keluar: el[i] });"} });
  document.getElementById("cat").style.display = frame >= 82 && frame < 90 ? "block" : "none";
} });
</script></body></html>`;
const berkasPeralihan = join(tmp, "peralihan.html");
writeFileSync(berkasPeralihan, halamanPeralihan(true));
const berkasTanpaPenanda = join(tmp, "peralihan-tanpa.html");
writeFileSync(berkasTanpaPenanda, halamanPeralihan(false));

daftar("CLI --sapu: teks di lapisan keluar selama peralihan (Transisi.terapkan) tidak dinilai; tanpa penanda tetap ditandai", async () => {
  const r = await cekJson(berkasPeralihan, "--sapu");
  tegas(r.json, `JSON: ${r.err}`);
  tegas(!r.json.temuan.some((t) => t.kode === "teks-singkat" || t.kode === "teks-tak-utuh"), `tanpa temuan palsu: ${JSON.stringify(r.json.temuan)}`);
  tegas(r.json.dilewati.length === 1 && r.json.dilewati[0].teks === "Catatan peralihan", `dilewati: ${JSON.stringify(r.json.dilewati)}`);
  const t = await cekJson(berkasTanpaPenanda, "--sapu");
  tegas(t.json && t.json.temuan.some((x) => (x.kode === "teks-tak-utuh" || x.kode === "teks-singkat") && /Catatan/.test(x.pesan)), `tanpa penanda: ${JSON.stringify(t.json?.temuan)}`);
  const teks = await jalankan(["bun", cek, berkasPeralihan, "--sapu"]);
  tegas(/tidak dinilai/.test(teks.out), `tabel teks: ${teks.out}`);
});

daftar("CLI --sapu: judul 0,5 detik ditandai singkat, 3 detik tidak; ketik satu blok; berjalan dan terpotong tak utuh; caption dilewati", async () => {
  const r = await cekJson(berkasSapu, "--sapu");
  tegas(r.json, `JSON: ${r.err}`);
  tegas(r.json.mode === "sapu" && r.json.sapuan.langkah === 6 && r.json.sapuan.cps === 17 && !("sampel" in r.json), `kepala sapuan: ${JSON.stringify(r.json.sapuan)}`);
  tegas(r.kode === 0 && r.json.ringkasan.galat === 0, `kode ${r.kode} ${JSON.stringify(r.json.ringkasan)}`);
  const kode = (sel) => r.json.temuan.filter((t) => t.selektor === sel).map((t) => t.kode);
  tegas(kode("div#pendek").join() === "teks-singkat", `pendek: ${kode("div#pendek")}`);
  tegas(kode("div#lama").length === 0, `lama: ${kode("div#lama")}`);
  tegas(kode("div#ketik").length === 0 && r.json.blok.filter((b) => b.selektor === "div#ketik").length === 1, `ketik: ${kode("div#ketik")} ${JSON.stringify(r.json.blok.filter((b) => b.selektor === "div#ketik"))}`);
  tegas(kode("div#ticker").join() === "teks-tak-utuh", `ticker lebar: ${kode("div#ticker")}`);
  tegas(kode("div#lewat").length === 0, `ticker pendek yang melintas utuh: ${kode("div#lewat")}`);
  tegas(kode("div#pagar>div#dalam").join() === "teks-tak-utuh" || kode("div#dalam").join() === "teks-tak-utuh", `terpotong pagar: ${JSON.stringify(r.json.temuan.map((t) => [t.kode, t.selektor]))}`);
  tegas(!r.json.blok.some((b) => /cap/.test(b.selektor)), "caption tidak dilacak");
  tegas(!r.json.temuan.some((t) => t.kode === "jeda-mati"), "komposisi bergerak tanpa jeda mati");
  const pendek = r.json.blok.find((b) => b.selektor === "div#pendek");
  tegas(pendek.utuhDetik > 0.4 && pendek.utuhDetik <= 0.5, `durasi terukur pendek ${pendek.utuhDetik}`);
  const lama = r.json.blok.find((b) => b.selektor === "div#lama");
  tegas(lama.utuhDetik > 2.8 && lama.utuhDetik <= 3, `durasi terukur lama ${lama.utuhDetik}`);
});

daftar("CLI --sapu: JSON identik dua kali jalan; langkah eksplisit; profil lansia menaikkan durasi minimum", async () => {
  const a = await cekJson(berkasSapu, "--sapu", "10");
  const b = await cekJson(berkasSapu, "--sapu=10");
  tegas(a.json && a.mentah === b.mentah, "JSON dua kali jalan berbeda");
  tegas(a.json.sapuan.langkah === 10 && a.json.sapuan.jumlahSampel === 21, `langkah eksplisit: ${JSON.stringify(a.json.sapuan)}`);
  const lansia = await cekJson(berkasSapu, "--sapu", "--audiens", "lansia");
  const umum = await cekJson(berkasSapu, "--sapu");
  const perlu = (r) => r.json.blok.find((x) => x.selektor === "div#lama").perluDetik;
  tegas(lansia.json.sapuan.cps === 14 && perlu(lansia) > perlu(umum), `lansia ${perlu(lansia)} vs umum ${perlu(umum)}`);
  const ketat = await cekJson(berkasSapu, "--sapu", "--ketat");
  tegas(ketat.kode === 2, `--ketat dengan peringatan: kode ${ketat.kode}`);
});

daftar("CLI --sapu: komposisi statis 4 detik ditandai jeda mati; izin dokumen beralasan menekannya", async () => {
  const r = await cekJson(berkasStatis, "--sapu");
  tegas(r.json && r.json.temuan.some((t) => t.kode === "jeda-mati" && t.frame === 0), `statis: ${r.err} ${JSON.stringify(r.json?.temuan)}`);
  tegas(r.kode === 0, `jeda mati adalah peringatan: kode ${r.kode}`);
  const izin = await cekJson(berkasStatisIzin, "--sapu");
  tegas(izin.json && !izin.json.temuan.some((t) => t.kode === "jeda-mati"), `izin: ${JSON.stringify(izin.json?.temuan)}`);
});

daftar("CLI --sapu: galat pemakaian (digabung --sampel atau --frame, langkah nol) kode keluar 1; mode sampel tak berubah", async () => {
  for (const [opsi, nama] of [[["--sapu", "--sampel", "3"], "--sapu dengan --sampel"], [["--sapu", "--frame", "0"], "--sapu dengan --frame"], [["--sapu=0"], "langkah 0"], [["--sapu=x"], "langkah bukan angka"]]) {
    const r = await jalankan(["bun", cek, berkasStatis, ...opsi]);
    tegas(r.kode === 1 && /^cek\.mjs: /m.test(r.err), `${nama}: kode ${r.kode} ${r.err.trim().slice(0, 80)}`);
  }
  const lama = await cekJson(berkasStatis, "--sampel", "2");
  tegas(lama.json && !("mode" in lama.json) && Array.isArray(lama.json.sampel) && lama.json.sampel.length === 2, "mode sampel tanpa kunci baru");
});

daftar("templat --sapu: tanpa galat (peringatan keterbacaan diperbolehkan)", async () => {
  const props = async (nama) => {
    const f = join(akar, "templates", nama, "props.json");
    return (await Bun.file(f).exists()) ? ["--props-file", f] : [];
  };
  const narasi = join(tmp, "narasi-props-sapu.json");
  const bp = await jalankan(["bun", join(akar, "templates", "narasi-contoh", "buat-props.mjs"), "--out", narasi]);
  tegas(bp.kode === 0, `buat-props narasi gagal: ${bp.err}`);
  const daftarTemplat = [
    ["contoh-dasar", await props("contoh-dasar")],
    ["aset-contoh", []],
    ["reframe-contoh", []],
    ["sop", await props("sop")],
    ["transisi-galeri", await props("transisi-galeri")],
    ["panduan-langkah", await props("panduan-langkah")],
    ["narasi-contoh", ["--props-file", narasi]],
  ];
  const masalah = [];
  for (const [nama, opsi] of daftarTemplat) {
    const r = await cekJson(join(akar, "templates", nama, "index.html"), "--sapu", "45", ...opsi);
    if (!r.json) masalah.push(`${nama}: ${r.err.trim().slice(0, 200)}`);
    else if (r.kode !== 0 || r.json.ringkasan.galat !== 0) masalah.push(`${nama}: ${r.json.ringkasan.galat} galat: ${JSON.stringify(r.json.temuan.filter((t) => t.tingkat === "galat"))}`);
  }
  tegas(masalah.length === 0, masalah.join(" | "));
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
