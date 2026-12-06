/**
 * awvd / cek-lib.js — aturan murni untuk `bun run cek` (cek komposisi di browser, F7/05, #117).
 *
 * Isi modul ini:
 *   - kumpulkanKotakTeks: fungsi yang DIJALANKAN DI HALAMAN (disuntikkan sebagai teks oleh cek.mjs)
 *     untuk mengumpulkan kotak teks yang tampak beserta gaya terhitung. Tidak boleh merujuk apa pun di
 *     luar dirinya.
 *   - dekodePng dan ukurKontras: kontras diukur dari piksel tangkapan, bukan dari CSS.
 *   - evaluasiFrame: aturan murni (galat dan peringatan) atas kotak yang sudah dikumpulkan; tanpa
 *     browser, tanpa jam, tanpa acak. Daftar aturan ada di ATURAN_FRAME supaya mode lain (mis. sapuan
 *     keterbacaan berbasis durasi, #118) dapat menambah aturan tanpa mengubah pengumpulan.
 *
 * Ambang ukuran teks dan kontras berasal dari runtime.js (`ukuranTeks`, `kontras`, `areaAman`,
 * `areaAmanVertikal`) dan data/audiens.json; tidak ada angka ambang baru di sini selain batas WCAG
 * teks besar. Konsep audit DOM terinspirasi alat sejenis (Apache-2.0); kode dan ambang ditulis asli.
 */
import { inflateSync } from "node:zlib";
import { createRequire } from "node:module";

const runtime = createRequire(import.meta.url)("./runtime.js");

/** Tingkat dan deskripsi tiap kode temuan (kode stabil; jangan diganti nama). */
export const KODE = {
  "galat-halaman": { tingkat: "galat", deskripsi: "galat halaman atau console.error selama sampel" },
  "teks-luber": { tingkat: "galat", deskripsi: "teks sebagian keluar dari kanvas" },
  "teks-luar-area-aman": { tingkat: "peringatan", deskripsi: "teks di luar area aman (areaAman 16:9, areaAmanVertikal potret)" },
  "teks-kecil": { tingkat: "peringatan", deskripsi: "ukuran font di bawah ukuranTeks peran terkecil untuk profil audiens" },
  "kontras-rendah": { tingkat: "peringatan", deskripsi: "kontras teks terukur dari piksel di bawah ambang WCAG 2.2 SC 1.4.3" },
  "frame0-kosong": { tingkat: "peringatan", deskripsi: "frame 0 tanpa konten tampak dan piksel seragam (thumbnail kosong)" },
  "izin-tanpa-alasan": { tingkat: "peringatan", deskripsi: "data-cek-izin tanpa alasan tidak menekan temuan" },
};

/** Toleransi (px) di luar tepi sebelum teks dianggap keluar; menyerap pembulatan subpiksel. */
export const TOLERANSI_PX = 1;
/** Jarak warna (Euclid RGB) di bawah ini dianggap warna yang sama dengan teks. */
const JARAK_SAMA = 16;
/** Bin latar harus memuat sekurangnya sebagian ini dari piksel latar agar ikut diukur. */
const PORSI_BIN_LATAR = 0.05;
/** Bin yang lebih dekat dari ini ke ruas latar-teks dianggap campuran, bukan latar. */
const JARAK_RUAS = 24;
/** Batas piksel sampel per kotak untuk ukuran kontras. */
const MAKS_SAMPEL = 20000;

// ------------------------------------------------------------------ halaman
/**
 * Dijalankan di halaman (lewat teks fungsinya). Mengembalikan objek JSON-aman:
 *   { kotak: [{ sel, x, y, w, h, fontPx, bobot, warna: [r,g,b,a], opasitas, izin: [teks...], cuplikan }],
 *     gambar: jumlah elemen gambar/svg/canvas/video yang tampak }
 * Kotak = gabungan persegi panjang teks (Range) dipotong oleh leluhur ber-overflow yang lebih kecil
 * dari kanvas; leluhur seukuran kanvas (mis. #layar) tidak memotong supaya luber tetap terdeteksi.
 * Elemen display:none, visibility bukan visible, atau tanpa teks tampak dilewati.
 */
export function kumpulkanKotakTeks(lebar, tinggi) {
  const LEWATI = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, HEAD: 1, TITLE: 1, META: 1, LINK: 1 };
  const bulat = (n) => Math.round(n * 100) / 100;
  const seukuranKanvas = (r) => r.left <= 0.5 && r.top <= 0.5 && r.right >= lebar - 0.5 && r.bottom >= tinggi - 0.5;

  function selektor(el) {
    const bagian = [];
    let a = el;
    for (let i = 0; a && a !== document.body && i < 4; i++) {
      let s = a.tagName.toLowerCase();
      if (a.id) { bagian.unshift(s + "#" + a.id); break; }
      const kelas = Array.from(a.classList).slice(0, 2);
      if (kelas.length) s += "." + kelas.join(".");
      else if (a.parentElement) {
        const saudara = Array.from(a.parentElement.children).filter((c) => c.tagName === a.tagName);
        if (saudara.length > 1) s += ":nth-of-type(" + (saudara.indexOf(a) + 1) + ")";
      }
      bagian.unshift(s);
      a = a.parentElement;
    }
    return bagian.join(">");
  }

  function urai(w) {
    const angka = (w.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number);
    if (/^color\(/i.test(w)) return [angka[1] * 255, angka[2] * 255, angka[3] * 255, angka.length > 4 ? angka[4] : 1];
    return [angka[0], angka[1], angka[2], angka.length > 3 ? angka[3] : 1];
  }

  function skalaTransform(cs) {
    if (!cs.transform || cs.transform === "none") return 1;
    try {
      const m = new DOMMatrix(cs.transform);
      return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
    } catch (e) { return 1; }
  }

  const kotak = [];
  let gambar = 0;
  const semua = [document.body].concat(Array.from(document.body.querySelectorAll("*")));
  for (const el of semua) {
    if (LEWATI[el.tagName]) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility !== "visible") continue;

    // opasitas efektif, skala transform, dan pemotongan oleh leluhur
    let opasitas = 1, skala = 1, tersembunyi = false;
    const klip = [];
    for (let a = el; a; a = a.parentElement) {
      const sa = getComputedStyle(a);
      if (sa.display === "none") { tersembunyi = true; break; }
      opasitas *= parseFloat(sa.opacity);
      skala *= skalaTransform(sa);
      if (a !== el && (sa.overflowX !== "visible" || sa.overflowY !== "visible")) {
        const r = a.getBoundingClientRect();
        if (!seukuranKanvas(r)) klip.push(r);
      }
    }
    if (tersembunyi) continue;

    if (/^(IMG|SVG|CANVAS|VIDEO)$/i.test(el.tagName)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && opasitas > 0.01) gambar++;
    }

    const teks = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (!teks.length) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of teks) {
      const rg = document.createRange();
      rg.selectNodeContents(n);
      for (const r of Array.from(rg.getClientRects())) {
        if (r.width <= 0 || r.height <= 0) continue;
        x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top);
        x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
      }
    }
    if (!(x1 > x0 && y1 > y0)) continue;
    for (const r of klip) {
      x0 = Math.max(x0, r.left); y0 = Math.max(y0, r.top);
      x1 = Math.min(x1, r.right); y1 = Math.min(y1, r.bottom);
    }
    if (!(x1 > x0 && y1 > y0)) continue;

    const izin = [];
    for (let a = el; a; a = a.parentElement) {
      const v = a.getAttribute("data-cek-izin");
      if (v) izin.push(v);
    }
    // teks SVG: ukuran dalam satuan pengguna diskalakan oleh CTM layar; warna dari fill, bukan color
    let warna;
    if (el instanceof SVGElement) {
      const m = el.getScreenCTM && el.getScreenCTM();
      if (m) skala = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
      warna = /^rgb|^color\(/i.test(cs.fill) ? urai(cs.fill) : [0, 0, 0, 0]; // fill none/url(): tak terukur
      warna[3] *= parseFloat(cs.fillOpacity);
    } else warna = urai(cs.color);
    const isi = teks.map((n) => n.nodeValue.trim()).join(" ").replace(/\s+/g, " ");
    kotak.push({
      sel: selektor(el),
      x: bulat(x0), y: bulat(y0), w: bulat(x1 - x0), h: bulat(y1 - y0),
      fontPx: bulat(parseFloat(cs.fontSize) * skala),
      bobot: parseInt(cs.fontWeight, 10) || 400,
      warna: [warna[0], warna[1], warna[2], warna[3]],
      opasitas: bulat(opasitas),
      izin,
      cuplikan: isi.length > 24 ? isi.slice(0, 24) + "..." : isi,
    });
  }
  return { kotak, gambar };
}

/** Skrip yang disuntikkan ke halaman sebelum skrip komposisi: membungkus window.video.renderFrame. */
export function skripSuntik(penanda) {
  return "<script>(function(){var v;var K=" + kumpulkanKotakTeks.toString() + ";" +
    "Object.defineProperty(window,'video',{configurable:true,get:function(){return v;},set:function(x){" +
    "v=x;if(!x||typeof x.renderFrame!=='function')return;var asli=x.renderFrame;" +
    "x.renderFrame=function(f){return asli.call(x,f).then(function(n){" +
    "return(document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(function(){" +
    "try{var h=K(x.width,x.height);h.frame=n;console.error(" + JSON.stringify(penanda) + "+JSON.stringify(h));}" +
    "catch(e){console.error(" + JSON.stringify(penanda) + "+JSON.stringify({frame:n,galat:String(e&&e.message||e)}));}" +
    "return n;});});};}});})();</script>";
}

/** Sisipkan skrip suntikan dan <base> ke teks HTML komposisi (setelah <head>, atau di awal). */
export function suntikkanHtml(html, baseHref, penanda) {
  const sisip = "<base href=\"" + baseHref.replace(/"/g, "&quot;") + "\">" + skripSuntik(penanda);
  const m = /<head[^>]*>/i.exec(html) || /<html[^>]*>/i.exec(html);
  if (!m) return sisip + html;
  const i = m.index + m[0].length;
  return html.slice(0, i) + sisip + html.slice(i);
}

// -------------------------------------------------------------------- PNG
/** Dekode PNG 8-bit tanpa interlace (warna RGB atau RGBA, keluaran tangkapan Chromium). */
export function dekodePng(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (b[i] !== sig[i]) throw new Error("dekodePng: bukan berkas PNG");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, w = 0, h = 0, tipe = 0, idat = [];
  while (p < b.length) {
    const n = dv.getUint32(p);
    const nama = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const isi = b.subarray(p + 8, p + 8 + n);
    if (nama === "IHDR") {
      w = dv.getUint32(p + 8); h = dv.getUint32(p + 12);
      if (b[p + 16] !== 8 || b[p + 20] !== 0) throw new Error("dekodePng: hanya 8-bit tanpa interlace");
      tipe = b[p + 17];
    } else if (nama === "IDAT") idat.push(isi);
    else if (nama === "IEND") break;
    p += 12 + n;
  }
  if (tipe !== 2 && tipe !== 6) throw new Error("dekodePng: hanya tipe warna RGB atau RGBA (tipe " + tipe + ")");
  const bpp = tipe === 6 ? 4 : 3;
  const mentah = inflateSync(Buffer.concat(idat));
  const baris = w * bpp;
  const data = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(baris), cur = new Uint8Array(baris);
  for (let y = 0; y < h; y++) {
    const f = mentah[y * (baris + 1)];
    const src = mentah.subarray(y * (baris + 1) + 1, (y + 1) * (baris + 1));
    for (let i = 0; i < baris; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const pa = Math.abs(up - c), pb = Math.abs(a - c), pc = Math.abs(a + up - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      } else if (f !== 0) throw new Error("dekodePng: filter tidak dikenal " + f);
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      data[o] = cur[x * bpp]; data[o + 1] = cur[x * bpp + 1]; data[o + 2] = cur[x * bpp + 2];
      data[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    const t = prev; prev = cur; cur = t;
  }
  return { w, h, data };
}

/** true bila setiap piksel berbeda paling banyak `toleransi` per kanal dari piksel pertama. */
export function pikselSeragam(png, toleransi = 3) {
  const d = png.data;
  const r = d[0], g = d[1], bl = d[2];
  for (let i = 4; i < d.length; i += 4) {
    if (Math.abs(d[i] - r) > toleransi || Math.abs(d[i + 1] - g) > toleransi || Math.abs(d[i + 2] - bl) > toleransi) return false;
  }
  return true;
}

// ----------------------------------------------------------------- kontras
const jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Jarak titik p ke ruas garis a-b di ruang RGB. */
function jarakKeRuas(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const kuad = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  let t = kuad === 0 ? 0 : ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / kuad;
  t = Math.max(0, Math.min(1, t));
  return jarak(p, [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]);
}
const campur = (t, alfa, l) => [0, 1, 2].map((i) => t[i] * alfa + l[i] * (1 - alfa));

/**
 * Ukur kontras teks terhadap latar dari piksel tangkapan di dalam kotak teks.
 * Latar = bin warna dominan (kuantisasi 8 tingkat per kanal) yang bukan warna teks; bila beberapa bin
 * memuat sedikitnya 5% piksel latar (gradien), yang terburuk dipakai. Warna teks = warna terhitung
 * (CSS), dicampur dengan latar bila alfa total < 1. Piksel tepi huruf (anti-alias) tersebar di banyak
 * bin kecil sehingga tidak ikut. Mengembalikan { rasio, latar: [r,g,b], teks: [r,g,b] } atau null
 * bila kotak terlalu kecil. Batasan: latar foto atau gradien tajam hanya didekati; bayangan teks
 * besar dapat dihitung sebagai latar.
 */
export function ukurKontras(png, kotak, warnaTeks, alfa) {
  const x0 = Math.max(0, Math.floor(kotak.x)), y0 = Math.max(0, Math.floor(kotak.y));
  const x1 = Math.min(png.w, Math.ceil(kotak.x + kotak.w)), y1 = Math.min(png.h, Math.ceil(kotak.y + kotak.h));
  const lb = x1 - x0, tg = y1 - y0;
  if (lb < 2 || tg < 2) return null;
  const langkah = Math.max(1, Math.ceil(Math.sqrt((lb * tg) / MAKS_SAMPEL)));
  const bin = new Map();
  for (let y = y0; y < y1; y += langkah) {
    for (let x = x0; x < x1; x += langkah) {
      const o = (y * png.w + x) * 4;
      const r = png.data[o], g = png.data[o + 1], bl = png.data[o + 2];
      const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (bl >> 3);
      const e = bin.get(k);
      if (e) { e.n++; e.r += r; e.g += g; e.b += bl; } else bin.set(k, { k, n: 1, r, g, b: bl });
    }
  }
  const urut = [...bin.values()]
    .map((e) => ({ n: e.n, k: e.k, rgb: [e.r / e.n, e.g / e.n, e.b / e.n] }))
    .sort((a, b) => b.n - a.n || a.k - b.k);
  const teksDi = (l) => (alfa >= 1 ? warnaTeks.slice(0, 3) : campur(warnaTeks, alfa, l));
  // latar utama = bin terpadat yang bukan warna teks (bila huruf mendominasi kotak, bin huruf dilewati)
  const utama = urut.find((e) => jarak(e.rgb, teksDi(e.rgb)) > JARAK_SAMA);
  if (!utama) return { rasio: 1, latar: urut[0].rgb.map(Math.round), teks: teksDi(urut[0].rgb).map(Math.round) };
  const tampak = teksDi(utama.rgb);
  // Bin lain dihitung sebagai latar hanya bila bukan campuran teks dan latar utama: piksel tepi huruf
  // (anti-alias) dan huruf yang diredupkan lapisan lain (fade, filter) terletak pada ruas
  // latar-utama..teks. Gradien searah ruas itu tidak terukur (menghindari positif palsu).
  const latar = urut.filter((e) => e === utama || (jarak(e.rgb, tampak) > JARAK_SAMA && jarakKeRuas(e.rgb, utama.rgb, tampak) > JARAK_RUAS));
  const total = latar.reduce((s, e) => s + e.n, 0);
  let terburuk = null;
  for (const e of latar) {
    if (e !== utama && e.n < total * PORSI_BIN_LATAR) continue;
    const t = teksDi(e.rgb);
    const rasio = runtime.kontras(t.map((v) => Math.min(255, Math.max(0, Math.round(v)))), e.rgb.map(Math.round));
    if (!terburuk || rasio < terburuk.rasio) terburuk = { rasio, latar: e.rgb.map(Math.round), teks: t.map(Math.round) };
  }
  return terburuk;
}

// ----------------------------------------------------------------- aturan
/**
 * Aturan dari profil audiens (data/audiens.json). Beberapa profil digabung yang paling ketat
 * (pengali ukuran teks dan kontras = maksimum), sama dengan aturanKomposisi di data audiens.
 * @param {object} dataAudiens isi data/audiens.json
 * @param {string[]} profil nama profil
 * @param {string} [konteks] konteks tonton ukuranTeks (bawaan ponselLanskap, atau ponselVertikalPenuh untuk potret)
 */
export function aturanDariAudiens(dataAudiens, profil, konteks) {
  const daftar = profil.map((p) => {
    const d = dataAudiens.profil?.[p];
    if (!d) throw new Error(`profil audiens tidak dikenal: "${p}" (pilih ${Object.keys(dataAudiens.profil).join(", ")})`);
    return d.nilai;
  });
  const pengali = Math.max(...daftar.map((n) => n.pengaliUkuranTeks));
  const kontrasTeks = Math.max(...daftar.map((n) => n.kontrasTeksMin));
  return {
    profil: [...profil],
    pengaliUkuranTeks: pengali,
    kontrasTeks,
    // WCAG 2.2 SC 1.4.3 (teks besar 3:1) dan 1.4.6 (AAA teks besar 4,5:1)
    kontrasTeksBesar: kontrasTeks >= 7 ? 4.5 : 3,
    konteks: konteks || null,
  };
}

/** Teks besar menurut WCAG: >= 24 px, atau >= 18,66 px dan tebal (>= 700); px ukuran bingkai video. */
export function teksBesar(fontPx, bobot) {
  return fontPx >= 24 || (bobot >= 700 && fontPx >= 18.66);
}

const sama = (a, b, eps) => Math.abs(a - b) <= eps;

/** Kotak stabil bila ada pasangan di frame pembanding dengan persegi panjang dan opasitas sama. */
export function tandaiStabil(kotak, pembanding) {
  const hitung = new Map();
  const kunci = (k) => {
    const n = hitung.get(k.sel) || 0;
    hitung.set(k.sel, n + 1);
    return k.sel + "|" + n;
  };
  if (!pembanding) return kotak.map((k) => { kunci(k); return { ...k, stabil: true }; });
  const peta = new Map();
  const hitungP = new Map();
  for (const k of pembanding) {
    const n = hitungP.get(k.sel) || 0;
    hitungP.set(k.sel, n + 1);
    peta.set(k.sel + "|" + n, k);
  }
  return kotak.map((k) => {
    const p = peta.get(kunci(k));
    const stabil = !!p && sama(p.x, k.x, 0.5) && sama(p.y, k.y, 0.5) && sama(p.w, k.w, 0.5) && sama(p.h, k.h, 0.5) &&
      sama(p.opasitas, k.opasitas, 0.01) && sama(p.fontPx, k.fontPx, 0.01);
    return { ...k, stabil };
  });
}

/** Uraikan data-cek-izin: "KODE alasan; KODE2 alasan" -> [{ kode, alasan }] (alasan boleh kosong). */
export function uraiIzin(daftar) {
  const hasil = [];
  for (const teks of daftar || []) {
    for (const bagian of String(teks).split(";")) {
      const m = /^\s*(\S+)\s*(.*)$/.exec(bagian);
      if (m) hasil.push({ kode: m[1], alasan: m[2].trim() });
    }
  }
  return hasil;
}

const bulat1 = (n) => Math.round(n * 10) / 10;
const kotakRingkas = (k) => ({ x: bulat1(k.x), y: bulat1(k.y), w: bulat1(k.w), h: bulat1(k.h) });

function aturanLuberDanAman(konteks) {
  const { lebar, tinggi, aman } = konteks;
  const hasil = [];
  for (const k of konteks.kotak) {
    const kanan = k.x + k.w, bawah = k.y + k.h;
    const berpotongan = kanan > 0 && bawah > 0 && k.x < lebar && k.y < tinggi;
    if (!berpotongan) continue; // seluruhnya di luar kanvas: tidak tampak, bukan luber
    const keluar = k.x < -TOLERANSI_PX || k.y < -TOLERANSI_PX || kanan > lebar + TOLERANSI_PX || bawah > tinggi + TOLERANSI_PX;
    if (keluar) {
      hasil.push({ kode: "teks-luber", kotakTeks: k, pesan: `teks "${k.cuplikan}" keluar dari kanvas ${lebar}x${tinggi}` });
    } else if (k.x < aman.x - TOLERANSI_PX || k.y < aman.y - TOLERANSI_PX ||
      kanan > aman.x + aman.w + TOLERANSI_PX || bawah > aman.y + aman.h + TOLERANSI_PX) {
      hasil.push({ kode: "teks-luar-area-aman", kotakTeks: k, pesan: `teks "${k.cuplikan}" di luar area aman (${aman.x},${aman.y} ${aman.w}x${aman.h})` });
    }
  }
  return hasil;
}

function aturanUkuran(konteks) {
  const hasil = [];
  const min = konteks.minUkuranPx;
  for (const k of konteks.kotak) {
    if (k.fontPx < min) hasil.push({ kode: "teks-kecil", kotakTeks: k, pesan: `ukuran font ${k.fontPx} px di bawah minimum ${min} px (ukuranTeks, audiens ${konteks.aturan.profil.join("+")}, konteks ${konteks.aturan.konteks})` });
  }
  return hasil;
}

function aturanKontras(konteks) {
  const hasil = [];
  if (!konteks.png) return hasil;
  for (const k of konteks.kotak) {
    const alfa = Math.max(0, Math.min(1, k.warna[3] * k.opasitas));
    if (alfa < 0.05) continue; // tak tampak (atau teks transparan: tak dapat diukur)
    const ukur = ukurKontras(konteks.png, k, k.warna, alfa);
    if (!ukur) continue;
    const besar = teksBesar(k.fontPx, k.bobot);
    const ambang = besar ? konteks.aturan.kontrasTeksBesar : konteks.aturan.kontrasTeks;
    const rasio = Math.round(ukur.rasio * 100) / 100;
    if (rasio < ambang) {
      hasil.push({ kode: "kontras-rendah", kotakTeks: k, rasio, pesan: `kontras terukur ${rasio}:1 (teks ${hex(ukur.teks)} pada ${hex(ukur.latar)}), di bawah ${ambang}:1${besar ? " (teks besar)" : ""}` });
    }
  }
  return hasil;
}

const hex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");

function aturanFrame0(konteks) {
  if (konteks.frame !== 0 || !konteks.png) return [];
  const adaTeks = konteks.kotak.some((k) => k.warna[3] * k.opasitas >= 0.05);
  if (adaTeks || konteks.gambar > 0 || !pikselSeragam(konteks.png)) return [];
  return [{ kode: "frame0-kosong", kotakTeks: null, pesan: "frame 0 tidak memuat teks atau gambar yang tampak dan pikselnya seragam; thumbnail dan pratinjau akan kosong" }];
}

/**
 * Daftar aturan per frame. Tiap aturan menerima konteks { frame, lebar, tinggi, kotak (stabil saja),
 * gambar, png, aman, minUkuranPx, aturan } dan mengembalikan [{ kode, kotakTeks, pesan, ... }].
 * Mode lain (mis. sapuan keterbacaan, #118) menambahkan aturan sendiri tanpa mengubah pengumpulan.
 */
export const ATURAN_FRAME = [aturanLuberDanAman, aturanUkuran, aturanKontras, aturanFrame0];

/**
 * Evaluasi satu frame sampel.
 * @param {object} p
 * @param {number} p.frame
 * @param {number} p.lebar
 * @param {number} p.tinggi
 * @param {object[]} p.kotak hasil kumpulkanKotakTeks().kotak di frame ini
 * @param {object[]|null} p.kotakPembanding kotak frame pembanding (untuk stabilitas); null = anggap stabil
 * @param {number} [p.gambar]
 * @param {{w:number,h:number,data:Uint8Array}|null} p.png tangkapan frame ini
 * @param {ReturnType<typeof aturanDariAudiens>} p.aturan
 * @returns {object[]} temuan { frame, kode, tingkat, selektor, kotak, pesan }
 */
export function evaluasiFrame(p) {
  const potret = p.tinggi > p.lebar;
  const konteks = p.aturan.konteks || (potret ? "ponselVertikalPenuh" : "ponselLanskap");
  const aturan = { ...p.aturan, konteks };
  const aman = potret ? runtime.areaAmanVertikal(p.lebar, p.tinggi) : runtime.areaAman(p.lebar, p.tinggi).aksi;
  const minUkuranPx = runtime.ukuranTeks(p.tinggi, "keterangan", p.aturan.pengaliUkuranTeks, konteks).px;
  // elemen yang bergerak atau berubah dibanding frame pembanding dilewati: masuk dan keluar layar normal
  const kotak = tandaiStabil(p.kotak, p.kotakPembanding ?? null).filter((k) => k.stabil);
  const konteksAturan = { frame: p.frame, lebar: p.lebar, tinggi: p.tinggi, kotak, gambar: p.gambar || 0, png: p.png, aman, minUkuranPx, aturan };

  const mentah = [];
  for (const fn of ATURAN_FRAME) mentah.push(...fn(konteksAturan));

  const temuan = [];
  for (const t of mentah) {
    const k = t.kotakTeks;
    if (k) {
      const izin = uraiIzin(k.izin).filter((i) => i.kode === t.kode);
      if (izin.some((i) => i.alasan)) continue; // dikecualikan dengan alasan
      if (izin.length) {
        temuan.push({ frame: p.frame, kode: "izin-tanpa-alasan", tingkat: KODE["izin-tanpa-alasan"].tingkat, selektor: k.sel, kotak: kotakRingkas(k), pesan: `data-cek-izin untuk ${t.kode} tanpa alasan tidak menekan temuan` });
      }
    }
    const baris = { frame: p.frame, kode: t.kode, tingkat: KODE[t.kode].tingkat, selektor: k ? k.sel : null, kotak: k ? kotakRingkas(k) : null, pesan: t.pesan };
    if (t.rasio !== undefined) baris.rasio = t.rasio;
    temuan.push(baris);
  }
  return temuan;
}

/** Urutkan temuan deterministik (frame, tingkat galat dulu, kode, selektor) dan buang duplikat persis. */
export function rapikanTemuan(temuan) {
  const jenis = new Set();
  const unik = temuan.filter((t) => {
    const k = JSON.stringify([t.frame, t.kode, t.selektor, t.pesan]);
    if (jenis.has(k)) return false;
    jenis.add(k);
    return true;
  });
  const nilaiFrame = (f) => (f === null ? -1 : f);
  return unik
    .map((t, i) => ({ t, i }))
    .sort((a, b) => nilaiFrame(a.t.frame) - nilaiFrame(b.t.frame) || a.i - b.i)
    .map((e) => e.t);
}

/** Tabel teks: frame, kode, selektor, kotak, pesan. */
export function formatTabel(temuan) {
  if (!temuan.length) return "tidak ada temuan";
  const baris = [["frame", "tingkat", "kode", "selektor", "kotak", "pesan"]];
  for (const t of temuan) {
    baris.push([
      t.frame === null ? "muat" : String(t.frame), t.tingkat, t.kode, t.selektor ?? "-",
      t.kotak ? `${t.kotak.x},${t.kotak.y} ${t.kotak.w}x${t.kotak.h}` : "-", t.pesan,
    ]);
  }
  const lebar = baris[0].slice(0, 5).map((_, c) => Math.max(...baris.map((b) => b[c].length)));
  return baris.map((b) => b.slice(0, 5).map((s, c) => s.padEnd(lebar[c])).join("  ") + "  " + b[5]).join("\n");
}
