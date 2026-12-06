#!/usr/bin/env bun
/**
 * uji-cek.mjs — uji `bun run cek` (scripts/cek.mjs dan cek-lib.js, F7/05 #117).
 * Tanpa jaringan. Bagian murni (dekode PNG, ukur kontras, aturan, izin) diuji tanpa browser;
 * bagian CLI memakai Chromium dengan fixture kecil di folder sementara dan sampel templat
 * dengan --sampel 3 supaya uji tetap di bawah 60 detik. Exit 0 bila semua lolos.
 *
 *   bun scripts/uji-cek.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import {
  aturanDariAudiens, dekodePng, evaluasiFrame, rapikanTemuan, tandaiStabil, teksBesar, ukurKontras, uraiIzin,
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
