/**
 * awvd / cek-lib.js — aturan murni untuk `bun run cek` (cek komposisi di browser, F7/05, #117).
 *
 * Isi modul ini:
 *   - kumpulkanKotakTeks: fungsi yang DIJALANKAN DI HALAMAN (dilewatkan ke sesi.evaluasi di render-sesi.mjs,
 *     KP-125) untuk mengumpulkan kotak teks yang tampak beserta gaya terhitung. Baca-saja dan tidak boleh
 *     merujuk apa pun di luar dirinya.
 *   - dekodePng dan ukurKontras: kontras diukur dari piksel tangkapan, bukan dari CSS.
 *   - evaluasiFrame: aturan murni (galat dan peringatan) atas kotak yang sudah dikumpulkan; tanpa
 *     browser, tanpa jam, tanpa acak. Daftar aturan ada di ATURAN_FRAME supaya mode lain dapat
 *     menambah aturan tanpa mengubah pengumpulan.
 *   - gridPng, bedaGrid, analisisSapuan: mode sapuan (`--sapu`, F7/06 #118): pelacakan blok teks antar
 *     frame, durasi baca terhadap durasiBaca profil audiens, dan jeda mati dari tangkapan diperkecil.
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
  "teks-singkat": { tingkat: "peringatan", deskripsi: "(sapuan) blok teks utuh terlihat lebih singkat dari durasiBaca profil audiens ditambah jeda masuk" },
  "teks-tak-utuh": { tingkat: "peringatan", deskripsi: "(sapuan) blok teks tidak pernah utuh terlihat (di dalam kanvas, tidak terpotong, opasitas efektif >= 0,9)" },
  "jeda-mati": { tingkat: "peringatan", deskripsi: "(sapuan) tangkapan tidak berubah selama sedikitnya 3 detik" },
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
 * Dijalankan di halaman (sesi.evaluasi(kumpulkanKotakTeks, { lebar, tinggi })). Mengembalikan objek JSON-aman:
 *   { kotak: [{ sel, jejak (tag dan urutan saudara dari body), x, y, w, h, fontPx, bobot, warna: [r,g,b,a], opasitas, izin: [teks...], cuplikan,
 *              isi (teks penuh), caption (di bawah data-caption atau data-cek-caption),
 *              terpotong (dipotong leluhur ber-overflow > 1 px),
 *              peralihan (di bawah leluhur ber-atribut data-cek-peralihan: lapisan adegan keluar atau overlay peralihan) }],
 *     gambar: jumlah elemen gambar/svg/canvas/video yang tampak,
 *     izinDok: nilai data-cek-izin pada <html> dan <body> }
 * Kotak = gabungan persegi panjang teks (Range) dipotong oleh leluhur ber-overflow yang lebih kecil
 * dari kanvas; leluhur seukuran kanvas (mis. #layar) tidak memotong supaya luber tetap terdeteksi.
 * Elemen display:none, visibility bukan visible, atau tanpa teks tampak dilewati.
 */
export function kumpulkanKotakTeks({ lebar, tinggi }) {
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

  // jejak struktural dari <body>: tag dan urutan di antara semua saudara elemen, identitas blok antar frame
  function jejak(el) {
    const bagian = [];
    for (let a = el; a && a !== document.body && a.parentElement; a = a.parentElement) {
      bagian.unshift(a.tagName.toLowerCase() + Array.prototype.indexOf.call(a.parentElement.children, a));
    }
    return bagian.join("/");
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
  const izinDok = [];
  for (const a of [document.documentElement, document.body]) {
    const v = a && a.getAttribute("data-cek-izin");
    if (v) izinDok.push(v);
  }
  const semua = [document.body].concat(Array.from(document.body.querySelectorAll("*")));
  for (const el of semua) {
    if (LEWATI[el.tagName]) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility !== "visible") continue;

    // opasitas efektif, skala transform, dan pemotongan oleh leluhur
    let opasitas = 1, skala = 1, tersembunyi = false, caption = false, peralihan = false;
    const klip = [];
    for (let a = el; a; a = a.parentElement) {
      const sa = getComputedStyle(a);
      if (sa.display === "none") { tersembunyi = true; break; }
      if (a.hasAttribute("data-caption") || a.hasAttribute("data-cek-caption")) caption = true;
      if (a.hasAttribute("data-cek-peralihan")) peralihan = true;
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
    const asli = [x0, y0, x1, y1];
    for (const r of klip) {
      x0 = Math.max(x0, r.left); y0 = Math.max(y0, r.top);
      x1 = Math.min(x1, r.right); y1 = Math.min(y1, r.bottom);
    }
    if (!(x1 > x0 && y1 > y0)) continue;
    const terpotong = Math.abs(x0 - asli[0]) > 1 || Math.abs(y0 - asli[1]) > 1 || Math.abs(x1 - asli[2]) > 1 || Math.abs(y1 - asli[3]) > 1;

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
      sel: selektor(el), jejak: jejak(el),
      x: bulat(x0), y: bulat(y0), w: bulat(x1 - x0), h: bulat(y1 - y0),
      fontPx: bulat(parseFloat(cs.fontSize) * skala),
      bobot: parseInt(cs.fontWeight, 10) || 400,
      warna: [warna[0], warna[1], warna[2], warna[3]],
      opasitas: bulat(opasitas),
      izin,
      cuplikan: isi.length > 24 ? isi.slice(0, 24) + "..." : isi,
      isi, caption, terpotong, peralihan,
    });
  }
  return { kotak, gambar, izinDok };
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
  const cps = Math.min(...daftar.map((n) => n.cps ?? 17));
  return {
    profil: [...profil],
    pengaliUkuranTeks: pengali,
    cps,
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
  if (konteks.kotak.length > 0 || konteks.gambar > 0 || !pikselSeragam(konteks.png)) return [];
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
  // teks tak tampak (alfa total < 5%: opacity 0, warna transparan, fill tanpa warna) tidak dinilai sama sekali
  const kotak = tandaiStabil(p.kotak, p.kotakPembanding ?? null).filter((k) => k.stabil && k.warna[3] * k.opasitas >= 0.05);
  const konteksAturan = { frame: p.frame, lebar: p.lebar, tinggi: p.tinggi, kotak, gambar: p.gambar || 0, png: p.png, aman, minUkuranPx, aturan };

  const mentah = [];
  for (const fn of ATURAN_FRAME) mentah.push(...fn(konteksAturan));

  return jadikanTemuan(mentah, p.frame);
}

/** Ubah hasil aturan mentah menjadi temuan, dengan menerapkan data-cek-izin dari kotak teksnya. */
function jadikanTemuan(mentah, frame) {
  const temuan = [];
  for (const t of mentah) {
    const k = t.kotakTeks;
    if (k) {
      const izin = uraiIzin(k.izin).filter((i) => i.kode === t.kode);
      if (izin.some((i) => i.alasan)) continue; // dikecualikan dengan alasan
      if (izin.length) {
        temuan.push({ frame, kode: "izin-tanpa-alasan", tingkat: KODE["izin-tanpa-alasan"].tingkat, selektor: k.sel, kotak: kotakRingkas(k), pesan: `data-cek-izin untuk ${t.kode} tanpa alasan tidak menekan temuan` });
      }
    }
    const baris = { frame, kode: t.kode, tingkat: KODE[t.kode].tingkat, selektor: k ? k.sel : null, kotak: k ? kotakRingkas(k) : null, pesan: t.pesan };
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

// ------------------------------------------------------------------ sapuan
/** Jeda masuk (detik) ditambahkan ke durasiBaca: waktu mata menemukan teks yang baru muncul. */
export const JEDA_MASUK_DETIK = 0.4;
/** Tangkapan yang tidak berubah selama sedikitnya ini (detik) dilaporkan sebagai jeda mati. */
export const JEDA_MATI_DETIK = 3;
/** Opasitas efektif minimum agar blok teks dihitung utuh terlihat. */
export const OPASITAS_UTUH = 0.9;
/** Alfa total di bawah ini dianggap tak tampak (menutup blok); sama dengan evaluasiFrame. */
const ALFA_TAMPAK = 0.05;
/** Kolom grid tangkapan diperkecil; baris mengikuti rasio bingkai. */
export const KOLOM_GRID = 64;
/** Selisih rata-rata kanal (0..255) per sel grid di atas ini dihitung sebagai perubahan piksel. */
export const AMBANG_BEDA_GRID = 3;

/** Perkecil tangkapan ke grid rata-rata kotak (kolom x baris, RGB). Deterministik, bilangan bulat. */
export function gridPng(png, kolom = KOLOM_GRID) {
  const k = Math.max(1, Math.min(kolom, png.w));
  const b = Math.max(1, Math.min(Math.round((k * png.h) / png.w), png.h));
  const data = new Uint8Array(k * b * 3);
  for (let j = 0; j < b; j++) {
    const y0 = Math.floor((j * png.h) / b), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * png.h) / b));
    for (let i = 0; i < k; i++) {
      const x0 = Math.floor((i * png.w) / k), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * png.w) / k));
      let r = 0, g = 0, bl = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const o = (y * png.w + x) * 4;
          r += png.data[o]; g += png.data[o + 1]; bl += png.data[o + 2];
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const t = (j * k + i) * 3;
      data[t] = Math.round(r / n); data[t + 1] = Math.round(g / n); data[t + 2] = Math.round(bl / n);
    }
  }
  return { k, b, data };
}

/** true bila ada sel grid yang berbeda lebih dari `ambang` pada salah satu kanal. */
export function bedaGrid(a, c, ambang = AMBANG_BEDA_GRID) {
  if (a.k !== c.k || a.b !== c.b) return true;
  for (let i = 0; i < a.data.length; i++) if (Math.abs(a.data[i] - c.data[i]) > ambang) return true;
  return false;
}

const adaHuruf = (t) => /\p{L}/u.test(t);
/** Teks berikutnya melanjutkan blok: sama, tumbuh atau menyusut sebagai awalan, atau sama-sama tanpa huruf (angka berjalan). */
function bersambung(lama, baru) {
  return lama === baru || baru.startsWith(lama) || lama.startsWith(baru) || (!adaHuruf(lama) && !adaHuruf(baru));
}

const bulat2 = (n) => Math.round(n * 100) / 100;
const detikTeks = (n) => String(bulat2(n)).replace(".", ",");

/**
 * Analisis sapuan: pelacakan blok teks antar frame, aturan durasi baca, dan jeda mati. Murni.
 *
 * Blok = satu elemen (selektor dan urutannya) selama teksnya bersambung: sama, tumbuh sebagai awalan
 * (efek ketik) atau menyusut, atau sama-sama tanpa huruf (angka berjalan). Teks akhir blok = teks
 * terpanjang (angka berjalan: yang terakhir). Blok ditutup bila elemen hilang, tak tampak (alfa total
 * < 5%), atau teksnya berganti tak bersambung. Elemen caption (data-caption, data-cek-caption)
 * dilewati karena diatur oleh lint subtitle (`periksa --subtitle`).
 *
 * Lapisan peralihan (#199): kotak bertanda `peralihan` (leluhur ber-data-cek-peralihan: lapisan adegan
 * yang sedang keluar atau overlay peralihan yang memudar) tetap menyambung dan memperpanjang blok yang
 * sudah ada, tetapi **tidak pernah memulai blok baru**. Teks yang hanya terlihat di dalam jendela
 * peralihan, tanpa pernah tampil sebelumnya di luar lapisan itu, tidak dinilai (dilaporkan di `dilewati`).
 * Blok yang sudah ada tetap dinilai dari sampel di luar peralihan, jadi teks yang sungguh terlalu singkat
 * di adegannya sendiri tetap ditandai.
 *
 * Sampel utuh = teks sama dengan teks akhir, di dalam kanvas (toleransi 1 px), tidak terpotong
 * leluhur, opasitas efektif >= 0,9. Durasi utuh = deret sampel utuh berurutan terpanjang, dihitung
 * batas bawahnya: (frame akhir - frame awal + 1) / fps. Minimum = durasiBaca(teks akhir, { cps profil
 * paling lambat }) + JEDA_MASUK_DETIK.
 *
 * Jeda mati = sampel berurutan yang grid tangkapannya tidak menyimpang lebih dari ambang dari sampel
 * jangkar (pergeseran lambat menumpuk terhadap jangkar), batas bawah (frame akhir - awal + 1) / fps
 * >= JEDA_MATI_DETIK.
 *
 * @param {object} p
 * @param {number} p.fps
 * @param {number} p.lebar
 * @param {number} p.tinggi
 * @param {{frame:number,kotak:object[],grid:object,izinDok?:string[]}[]} p.sampel urut menurut frame
 * @param {ReturnType<typeof aturanDariAudiens>} p.aturan
 * @returns {{temuan: object[], blok: object[], dilewati: {frame:number,selektor:string,teks:string}[]}}
 */
export function analisisSapuan(p) {
  const { fps, lebar, tinggi, sampel } = p;
  const cps = p.aturan.cps ?? 17;
  const utuhDi = (k) => !k.terpotong && k.opasitas >= OPASITAS_UTUH &&
    k.x >= -TOLERANSI_PX && k.y >= -TOLERANSI_PX && k.x + k.w <= lebar + TOLERANSI_PX && k.y + k.h <= tinggi + TOLERANSI_PX;

  // ---- pelacakan blok
  // Kunci blok = jejak struktural elemen (bila ada); sampel lama tanpa jejak memakai selektor + urutan
  // di antara selektor yang sama. Blok yatim (kuncinya tak lagi dipakai, mis. adegan lain dilepas dari
  // DOM sehingga urutan saudara bergeser) disambung ke elemen baru dengan selektor dan teks persis sama.
  const aktif = new Map();
  const semuaBlok = [];
  const dilewati = [];
  for (const s of sampel) {
    const hitung = new Map();
    const dipakai = new Set();
    const baru = [];
    for (const k of s.kotak) {
      if (k.caption || !k.isi || k.warna[3] * k.opasitas < ALFA_TAMPAK) continue;
      let kunci;
      if (k.jejak !== undefined) kunci = "j|" + k.jejak;
      else {
        const n = hitung.get(k.sel) || 0;
        hitung.set(k.sel, n + 1);
        kunci = k.sel + "|" + n;
      }
      const b = aktif.get(kunci);
      if (b && bersambung(b.teksTerakhir, k.isi)) { dipakai.add(kunci); catat(b, s, k); } else baru.push({ k, kunci });
    }
    const yatim = () => [...aktif.entries()].filter(([kn]) => !dipakai.has(kn));
    const tambah = [];
    for (const { k, kunci } of baru) {
      let b;
      if (k.jejak !== undefined) {
        const y = yatim().find(([kn, c]) => c.sel === k.sel && c.teksTerakhir === k.isi && !tambah.some((t) => t.asal === kn));
        if (y) { tambah.push({ asal: y[0], kunci, b: y[1] }); b = y[1]; }
      }
      if (!b && k.peralihan) {
        // hanya terlihat di lapisan peralihan: tidak memulai blok (tidak dinilai)
        if (!dilewati.some((d) => d.selektor === k.sel && d.teks === k.cuplikan)) dilewati.push({ frame: s.frame, selektor: k.sel, teks: k.cuplikan });
        continue;
      }
      if (!b) {
        b = { sel: k.sel, izin: k.izin || [], mulai: s.frame, entri: [] };
        semuaBlok.push(b);
        tambah.push({ asal: null, kunci, b });
      }
      catat(b, s, k);
    }
    // tutup yang tak hadir atau diganti; pasang kunci baru
    const hidup = new Map();
    for (const kn of dipakai) hidup.set(kn, aktif.get(kn));
    for (const t of tambah) hidup.set(t.kunci, t.b);
    aktif.clear();
    for (const [kn, b] of hidup) aktif.set(kn, b);
  }
  function catat(b, s, k) {
    b.teksTerakhir = k.isi;
    b.entri.push({ frame: s.frame, isi: k.isi, utuhPosisi: utuhDi(k), kotak: k });
  }

  // ---- aturan durasi baca dan tak pernah utuh
  const mentah = [];
  const blok = [];
  for (const b of semuaBlok) {
    let teksAkhir = b.entri[0].isi;
    const angkaSaja = !adaHuruf(teksAkhir);
    for (const e of b.entri) if (angkaSaja ? true : e.isi.length >= teksAkhir.length) teksAkhir = e.isi;
    // deret sampel utuh berurutan terpanjang (berurutan dalam daftar sampel blok, yang selalu bersambung)
    let terbaik = null, saatIni = null;
    for (const e of b.entri) {
      if (e.isi === teksAkhir && e.utuhPosisi) {
        saatIni = saatIni ? { ...saatIni, akhir: e.frame } : { awal: e.frame, akhir: e.frame, kotak: e.kotak };
        if (!terbaik || saatIni.akhir - saatIni.awal > terbaik.akhir - terbaik.awal) terbaik = saatIni;
      } else saatIni = null;
    }
    const perlu = runtime.durasiBaca(teksAkhir, { cps }).detik + JEDA_MASUK_DETIK;
    const utuh = terbaik ? (terbaik.akhir - terbaik.awal + 1) / fps : 0;
    const wakil = terbaik ? terbaik.kotak : b.entri[0].kotak;
    const kotakTeks = { ...wakil, izin: b.izin, cuplikan: teksAkhir.length > 24 ? teksAkhir.slice(0, 24) + "..." : teksAkhir };
    blok.push({
      selektor: b.sel, teks: kotakTeks.cuplikan, mulai: b.entri[0].frame, akhir: b.entri[b.entri.length - 1].frame,
      utuhDetik: bulat2(utuh), perluDetik: bulat2(perlu),
    });
    const frame = terbaik ? terbaik.awal : b.entri[0].frame;
    if (!terbaik) {
      mentah.push({ frame, kode: "teks-tak-utuh", kotakTeks, pesan: `teks "${kotakTeks.cuplikan}" tidak pernah utuh terlihat (di dalam kanvas ${lebar}x${tinggi}, tidak terpotong, opasitas >= ${OPASITAS_UTUH})` });
    } else if (utuh < perlu) {
      mentah.push({ frame, kode: "teks-singkat", kotakTeks, pesan: `teks "${kotakTeks.cuplikan}" utuh terlihat ${detikTeks(utuh)} s, kurang dari ${detikTeks(perlu)} s (durasiBaca ${cps} cps + jeda masuk ${detikTeks(JEDA_MASUK_DETIK)} s)` });
    }
  }
  const temuan = [];
  for (const m of mentah) temuan.push(...jadikanTemuan([m], m.frame));

  // ---- jeda mati
  const izinDok = uraiIzin(sampel.flatMap((s) => s.izinDok || [])).filter((i) => i.kode === "jeda-mati");
  const tekan = izinDok.some((i) => i.alasan);
  if (izinDok.length && !tekan) {
    temuan.push({ frame: null, kode: "izin-tanpa-alasan", tingkat: KODE["izin-tanpa-alasan"].tingkat, selektor: null, kotak: null, pesan: "data-cek-izin untuk jeda-mati tanpa alasan tidak menekan temuan" });
  }
  if (!tekan && sampel.length) {
    const tutup = (awal, akhir) => {
      const detik = (sampel[akhir].frame - sampel[awal].frame + 1) / fps;
      if (detik >= JEDA_MATI_DETIK) {
        temuan.push({
          frame: sampel[awal].frame, kode: "jeda-mati", tingkat: KODE["jeda-mati"].tingkat, selektor: null, kotak: null,
          pesan: `tangkapan tidak berubah sedikitnya ${detikTeks(detik)} s (frame ${sampel[awal].frame} sampai ${sampel[akhir].frame}); minimum ${JEDA_MATI_DETIK} s`,
        });
      }
    };
    let jangkar = 0;
    for (let i = 1; i < sampel.length; i++) {
      if (bedaGrid(sampel[jangkar].grid, sampel[i].grid)) { tutup(jangkar, i - 1); jangkar = i; }
    }
    tutup(jangkar, sampel.length - 1);
  }
  return { temuan, blok, dilewati };
}
