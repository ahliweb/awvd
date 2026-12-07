/**
 * awvd / lint-komposisi-lib.js — lint statis komposisi (dipakai scripts/lint-komposisi.mjs, uji,
 * dan kelak `bun run cek`). Aturan murni: tanpa browser, tanpa jaringan.
 *
 * Memindai HTML komposisi, `<script>` inline, `<style>`, atribut `style`, dan berkas JS/CSS lokal
 * yang ditautkan. Modul awvd sendiri (folder tempat berkas ini berada) tidak dipindai, dan salinan
 * yang byte-identik dengan salah satunya (tervendor di samping komposisi, #200) dilewati dengan catatan. Aturan JS
 * dijalankan pada kode setelah komentar, isi string, dan isi regex dibuang (tokenizer ringan:
 * string, template literal bersarang, regex literal sederhana, komentar), sehingga teks di komentar
 * atau string tidak menjadi positif palsu. Kode temuan stabil; lihat KODE di bawah dan
 * docs/lint-komposisi.md. Pengecualian per baris: komentar `awvd-lint-izin <KODE> <alasan>`.
 *
 * Batas yang disengaja: ini heuristik teks, bukan parser. Tidak mengikuti `import`/`require`,
 * tidak mengevaluasi kode, dan tidak menjamin determinisme; ia menangkap pelanggaran yang jelas
 * lebih awal. Karya asli repo ini; konsepnya terinspirasi linter statis proyek lain (Apache-2.0),
 * rancangan dan kode temuan ditulis sendiri.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** Kode temuan: [tingkat, ringkasan]. Kode tidak dipakai ulang. */
export const KODE = {
  DET001: ["galat", "Waktu nyata (Date.now, new Date() tanpa argumen, performance.now)"],
  DET002: ["galat", "Math.random tak ber-seed (pakai acak(seed))"],
  DET003: ["galat", "setTimeout, setInterval, atau requestAnimationFrame"],
  NET001: ["galat", "URL non-lokal (http:, https:, //) di src, href, url(), @import, atau literal string"],
  STR001: ["galat", "Komposisi tanpa pemanggilan defineVideo"],
  LINT001: ["galat", "Pengecualian awvd-lint-izin tanpa alasan"],
  LINT002: ["galat", "Pengecualian awvd-lint-izin dengan kode tak dikenal"],
  CSS001: ["peringatan", "CSS animation"],
  CSS002: ["peringatan", "CSS transition"],
  CSS003: ["peringatan", "CSS @keyframes"],
  MED001: ["peringatan", "<video>/<audio> dengan autoplay"],
  NET002: ["peringatan", "fetch atau XMLHttpRequest"],
  BERKAS001: ["peringatan", "Berkas JS/CSS tertaut tidak terbaca"],
};

const DIR_AWVD = dirname(fileURLToPath(import.meta.url));

function bacaBerkas(jalur) {
  try {
    return readFileSync(jalur, "utf8");
  } catch {
    return null;
  }
}

const hashBerkas = (buf) => createHash("sha256").update(buf).digest("hex");
let petaModulAwvd = null;
/** sha256 isi berkas .js/.mjs di folder scripts/ awvd yang terpasang -> jalur relatif modul ("runtime.js"). */
function modulAwvd() {
  if (petaModulAwvd) return petaModulAwvd;
  petaModulAwvd = new Map();
  const jelajah = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = join(dir, e.name);
      if (e.isDirectory()) jelajah(p);
      else if (e.isFile() && /\.m?js$/.test(e.name)) {
        const h = hashBerkas(readFileSync(p));
        if (!petaModulAwvd.has(h)) petaModulAwvd.set(h, relative(DIR_AWVD, p).split(sep).join("/"));
      }
    }
  };
  jelajah(DIR_AWVD);
  return petaModulAwvd;
}
/**
 * Nama modul awvd bila berkas di `jalur` byte-identik dengan salah satu modul di scripts/ awvd yang
 * terpasang (salinan tervendor); null bila berbeda satu byte pun, tak terbaca, atau bukan JS.
 * Berkas yang realpath-nya ada di folder scripts/ awvd itu sendiri (templat di repo, atau tautan
 * node_modules/awvd/scripts/X.js) bukan salinan: ia diperlakukan seperti sebelum #200 (tidak dilewati
 * di sini; pelewatan modul asli tetap urusan `lewati`).
 */
function modulTervendor(jalur) {
  if (!/\.m?js$/i.test(jalur)) return null;
  try {
    const nyata = realpathSync(jalur);
    const dirNyata = realpathSync(DIR_AWVD);
    if (nyata === dirNyata || nyata.startsWith(dirNyata + sep)) return null;
    return modulAwvd().get(hashBerkas(readFileSync(nyata))) ?? null;
  } catch {
    return null;
  }
}

function lewatiAwvd(jalur) {
  return jalur === DIR_AWVD || jalur.startsWith(DIR_AWVD + sep);
}

// ------------------------------------------------------------------ utilitas baris

function tabelBaris(teks) {
  const awal = [0];
  for (let i = 0; i < teks.length; i++) if (teks[i] === "\n") awal.push(i + 1);
  return awal;
}

/** Nomor baris 0-based untuk indeks `idx` (pencarian biner pada tabel awal baris). */
function barisDi(awal, idx) {
  let lo = 0;
  let hi = awal.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (awal[mid] <= idx) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// ------------------------------------------------------------------ tokenizer JS/CSS

const KATA_KUNCI_SEBELUM_REGEX = new Set([
  "return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "else", "do", "instanceof", "yield", "await",
]);

function regexBoleh(terakhir) {
  if (terakhir === "") return true;
  if (terakhir === "str" || terakhir === "angka") return false;
  if (terakhir.startsWith("id:")) return KATA_KUNCI_SEBELUM_REGEX.has(terakhir.slice(3));
  return !(terakhir === ")" || terakhir === "]" || terakhir === "}" || terakhir === "++" || terakhir === "--");
}

/**
 * Membuang komentar, isi string, dan isi regex dari JS atau CSS. Panjang dan baris dipertahankan
 * (karakter yang dibuang menjadi spasi, newline tetap), jadi indeks pada `limpa` sama dengan
 * indeks pada `teks`.
 * @returns {{limpa:string, literal:{nilai:string,baris:number}[], komentar:{teks:string,baris:number,akhir:number,sendiri:boolean}[]}}
 *   `baris` dan `akhir` 0-based relatif terhadap awal `teks`.
 */
export function pindai(teks, jenis) {
  const js = jenis === "js";
  const n = teks.length;
  const out = teks.split("");
  const awal = tabelBaris(teks);
  const literal = [];
  const komentar = [];
  const tumpukan = [];
  let kedalaman = 0;
  let terakhir = "";
  let i = 0;

  const kosong = (a, b) => {
    for (let k = a; k < b; k++) if (out[k] !== "\n" && out[k] !== "\r") out[k] = " ";
  };
  const catatKomentar = (a, b) => {
    const baris = barisDi(awal, a);
    const sendiri = !/\S/.test(out.slice(awal[baris], a).join(""));
    komentar.push({ teks: teks.slice(a, b), baris, akhir: barisDi(awal, Math.max(a, b - 1)), sendiri });
    kosong(a, b);
  };
  const catatLiteral = (a, b) => {
    literal.push({ nilai: teks.slice(a, b), baris: barisDi(awal, a) });
    kosong(a, b);
  };
  const lanjutTemplat = (mulai) => {
    let j = mulai;
    while (j < n) {
      const ch = teks[j];
      if (ch === "\\") j += 2;
      else if (ch === "`") {
        catatLiteral(mulai, Math.min(j, n));
        i = j + 1;
        terakhir = "str";
        return;
      } else if (ch === "$" && teks[j + 1] === "{") {
        catatLiteral(mulai, j);
        tumpukan.push(kedalaman);
        kedalaman++;
        i = j + 2;
        terakhir = "{";
        return;
      } else j++;
    }
    catatLiteral(mulai, n);
    i = n;
  };

  while (i < n) {
    const c = teks[i];
    const d = teks[i + 1];
    if (js && c === "/" && d === "/") {
      let e = teks.indexOf("\n", i);
      if (e < 0) e = n;
      catatKomentar(i, e);
      i = e;
    } else if (c === "/" && d === "*") {
      const e = teks.indexOf("*/", i + 2);
      const akhir = e < 0 ? n : e + 2;
      catatKomentar(i, akhir);
      i = akhir;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n) {
        const ch = teks[j];
        if (ch === "\\") j += 2;
        else if (ch === c || ch === "\n") break;
        else j++;
      }
      j = Math.min(j, n);
      catatLiteral(i + 1, j);
      i = teks[j] === c ? j + 1 : j;
      terakhir = "str";
    } else if (js && c === "`") {
      lanjutTemplat(i + 1);
    } else if (js && c === "/" && regexBoleh(terakhir)) {
      let j = i + 1;
      let kelas = false;
      let tutup = false;
      while (j < n) {
        const ch = teks[j];
        if (ch === "\\") j += 2;
        else if (ch === "\n") break;
        else if (kelas) {
          if (ch === "]") kelas = false;
          j++;
        } else if (ch === "[") {
          kelas = true;
          j++;
        } else if (ch === "/") {
          tutup = true;
          break;
        } else j++;
      }
      if (tutup) {
        kosong(i + 1, j);
        i = j + 1;
        while (i < n && /[a-z]/i.test(teks[i])) i++;
        terakhir = "str";
      } else {
        i++;
        terakhir = "/";
      }
    } else if (js && c === "{") {
      kedalaman++;
      i++;
      terakhir = "{";
    } else if (js && c === "}") {
      kedalaman--;
      if (tumpukan.length && kedalaman === tumpukan[tumpukan.length - 1]) {
        tumpukan.pop();
        lanjutTemplat(i + 1);
      } else {
        i++;
        terakhir = "}";
      }
    } else if (/\s/.test(c)) {
      i++;
    } else if (js && /[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w$]/.test(teks[j])) j++;
      terakhir = "id:" + teks.slice(i, j);
      i = j;
    } else if (js && /[0-9]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(teks[j])) j++;
      terakhir = "angka";
      i = j;
    } else if (js && (c === "+" || c === "-") && d === c) {
      terakhir = c + c;
      i += 2;
    } else {
      terakhir = c;
      i++;
    }
  }
  return { limpa: out.join(""), literal, komentar };
}

// ------------------------------------------------------------------ aturan

const RE_DET001 = [
  /(?<![\w$])Date\s*\.\s*now\b/g,
  /(?<![\w$.])new\s+Date\s*\(\s*\)/g,
  /(?<![\w$.])Date\s*\(\s*\)/g,
  /(?<![\w$])performance\s*\.\s*now\b/g,
];
const RE_DET002 = /(?<![\w$])Math\s*\.\s*random\b/g;
const RE_DET003 = /(?<![\w$])(?:setTimeout|setInterval|requestAnimationFrame)\b/g;
const RE_NET002 = [/(?<![\w$.])(?:(?:window|self|globalThis)\s*\.\s*)?fetch\s*\(/g, /(?<![\w$])XMLHttpRequest\b/g];
const RE_STYLE_JS = /\.\s*style\s*\.\s*(?:animation|transition)\w*\s*=/g;
const RE_DEFINE_VIDEO = /(?<![\w$])defineVideo\s*\(/;

const RE_CSS_ANIMATION = /(?<![\w-])(?:-[a-z]+-)?animation(?:-[a-z-]+)?\s*:/gi;
const RE_CSS_TRANSITION = /(?<![\w-])(?:-[a-z]+-)?transition(?:-[a-z-]+)?\s*:/gi;
const RE_CSS_KEYFRAMES = /@(?:-[a-z]+-)?keyframes\b/gi;
const RE_CSS_URL_LUAR = /url\(\s*(?:(?:https?|wss?|ftp):|\/\/)/gi;

const RE_ATTR_LUAR = /^\s*(?:(?:https?|wss?|ftp):|\/\/)/i;
// Literal string dianggap URL permintaan bila (1) seluruh string diawali URL non-lokal, atau
// (2) URL muncul di konteks markup/CSS di dalam string (src=, href=, url(), @import). URL di tengah
// kalimat biasa (mis. "Sumber: https://..." pada teks atribusi) adalah data, bukan permintaan.
const RE_LITERAL_AWAL = /^\s*((?:(?:https?|wss?|ftp):\/\/|\/\/(?=[a-z0-9-]+\.[a-z]))[^\s"'<>)\\]*)/i;
const RE_LITERAL_KONTEKS =
  /(?:\b(?:src|href|poster|srcset|data|action)\s*=\s*["']?|url\(\s*["']?|@import\s+(?:url\(\s*)?["']?)((?:(?:https?|wss?|ftp):)?\/\/[^\s"'<>)\\]+)/i;
// namespace XML/SVG adalah pengenal, bukan permintaan jaringan
const NAMESPACE_AMAN = /^(?:(?:https?|wss?):)?\/\/www\.w3\.org\//i;

function ringkasUrl(s) {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > 70 ? t.slice(0, 67) + "..." : t;
}

function urlLuarDiLiteral(nilai) {
  for (const re of [RE_LITERAL_AWAL, RE_LITERAL_KONTEKS]) {
    const m = re.exec(nilai);
    if (m && !NAMESPACE_AMAN.test(m[1])) return m[1];
  }
  return null;
}

function cocokSemua(re, teks, fn) {
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(teks)) !== null) {
    fn(m);
    if (m[0].length === 0) re.lastIndex++;
  }
}

class Konteks {
  constructor({ baca, lewati, tervendor }) {
    this.baca = baca;
    this.lewati = lewati;
    this.tervendor = tervendor;
    this.dilewati = new Map(); // jalur -> nama modul awvd yang identik
    this.temuan = [];
    this.kunci = new Set();
    this.izin = new Map(); // berkas -> Set("KODE@baris")
    this.izinBerkas = new Set(); // "KODE" berlaku sepanjang berkas, per berkas: "berkas|KODE"
    this.dipindai = new Set();
    this.adaDefine = false;
  }

  tambah(berkas, baris, kode, pesan) {
    const k = `${berkas}|${baris}|${kode}|${pesan}`;
    if (this.kunci.has(k)) return;
    this.kunci.add(k);
    this.temuan.push({ berkas, baris, kode, tingkat: KODE[kode][0], pesan });
  }

  /** Mendaftarkan pengecualian dari daftar komentar; `barisAwal` 1-based baris pertama segmen. */
  daftarIzin(berkas, komentar, barisAwal) {
    for (const k of komentar) {
      const p = k.teks.indexOf("awvd-lint-izin");
      if (p < 0) continue;
      const baris = barisAwal + k.baris;
      let sisa = k.teks.slice(p + "awvd-lint-izin".length).split("\n")[0];
      sisa = sisa.replace(/(?:\*\/|-->)\s*$/, "").trim();
      const bagian = sisa.split(/\s+/);
      const kode = (bagian[0] || "").toUpperCase();
      const alasan = bagian.slice(1).join(" ").trim();
      if (!kode || !Object.hasOwn(KODE, kode) || kode.startsWith("LINT")) {
        this.tambah(berkas, baris, "LINT002", `awvd-lint-izin dengan kode tak dikenal: "${bagian[0] || ""}"`);
        continue;
      }
      if (!alasan) {
        this.tambah(berkas, baris, "LINT001", `awvd-lint-izin ${kode} tanpa alasan; alasan wajib ditulis`);
        continue;
      }
      if (!this.izin.has(berkas)) this.izin.set(berkas, new Set());
      const s = this.izin.get(berkas);
      s.add(`${kode}@${baris}`);
      if (k.sendiri) s.add(`${kode}@${barisAwal + k.akhir + 1}`);
      if (kode === "STR001") this.izinBerkas.add(`${berkas}|${kode}`);
    }
  }

  periksaJs(berkas, teks, barisAwal) {
    this.dipindai.add(berkas);
    const p = pindai(teks, "js");
    this.daftarIzin(berkas, p.komentar, barisAwal);
    const awal = tabelBaris(p.limpa);
    const baris = (idx) => barisAwal + barisDi(awal, idx);
    if (RE_DEFINE_VIDEO.test(p.limpa)) this.adaDefine = true;
    for (const re of RE_DET001) {
      cocokSemua(re, p.limpa, (m) => {
        const nama = m[0].replace(/\s+/g, " ");
        this.tambah(berkas, baris(m.index), "DET001", `Waktu nyata (${nama}); turunkan waktu dari frame atau ctx.detik`);
      });
    }
    cocokSemua(RE_DET002, p.limpa, (m) =>
      this.tambah(berkas, baris(m.index), "DET002", "Math.random tak ber-seed; pakai acak(seed)"));
    cocokSemua(RE_DET003, p.limpa, (m) =>
      this.tambah(berkas, baris(m.index), "DET003", `${m[0]} tidak deterministik; gerak hanya dari nomor frame`));
    for (const re of RE_NET002) {
      cocokSemua(re, p.limpa, (m) =>
        this.tambah(berkas, baris(m.index), "NET002", `${m[0].replace(/\s*\($/, "")}: permintaan jaringan diblokir renderer (kode keluar 3)`));
    }
    cocokSemua(RE_STYLE_JS, p.limpa, (m) => {
      const kode = /animation/.test(m[0]) ? "CSS001" : "CSS002";
      this.tambah(berkas, baris(m.index), kode, `${KODE[kode][1]} lewat properti style; runtime mematikannya`);
    });
    for (const l of p.literal) {
      const u = urlLuarDiLiteral(l.nilai);
      if (u) this.tambah(berkas, barisAwal + l.baris, "NET001", `URL non-lokal di literal string: ${ringkasUrl(u)}`);
    }
  }

  /** CSS dari `<style>`, berkas CSS tertaut, atau isi atribut style. */
  periksaCss(berkas, teks, barisAwal) {
    this.dipindai.add(berkas);
    const p = pindai(teks, "css");
    this.daftarIzin(berkas, p.komentar, barisAwal);
    const awal = tabelBaris(p.limpa);
    const baris = (idx) => barisAwal + barisDi(awal, idx);
    cocokSemua(RE_CSS_ANIMATION, p.limpa, (m) =>
      this.tambah(berkas, baris(m.index), "CSS001", "CSS animation; runtime mematikannya, gerak harus dari frame"));
    cocokSemua(RE_CSS_TRANSITION, p.limpa, (m) =>
      this.tambah(berkas, baris(m.index), "CSS002", "CSS transition; runtime mematikannya, gerak harus dari frame"));
    cocokSemua(RE_CSS_KEYFRAMES, p.limpa, (m) =>
      this.tambah(berkas, baris(m.index), "CSS003", "@keyframes tidak dipakai; gerak harus dari frame"));
    cocokSemua(RE_CSS_URL_LUAR, p.limpa, (m) =>
      this.tambah(berkas, baris(m.index), "NET001", `URL non-lokal di url(): ${ringkasUrl(m[0])}`));
    for (const l of p.literal) {
      const u = urlLuarDiLiteral(l.nilai);
      if (u) this.tambah(berkas, barisAwal + l.baris, "NET001", `URL non-lokal di string CSS: ${ringkasUrl(u)}`);
    }
  }

  periksaHtml(berkas, teks) {
    this.dipindai.add(berkas);
    const awal = tabelBaris(teks);
    const baris = (idx) => 1 + barisDi(awal, idx);
    const dir = dirname(berkas);
    const tertaut = []; // {jenis, jalur, baris}
    const re =
      /<!--[\s\S]*?(?:-->|$)|<(script|style)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)(?:<\/\1\s*>|$)|<([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
    const komentarHtml = [];
    let m;
    while ((m = re.exec(teks)) !== null) {
      if (m[0].startsWith("<!--")) {
        const b = barisDi(awal, m.index);
        komentarHtml.push({
          teks: m[0],
          baris: b,
          akhir: barisDi(awal, Math.max(m.index, m.index + m[0].length - 1)),
          sendiri: !/\S/.test(teks.slice(awal[b], m.index)),
        });
        continue;
      }
      const nama = (m[1] || m[4]).toLowerCase();
      const atribut = m[1] ? m[2] : m[5];
      const awalAtribut = m.index + 1 + (m[1] || m[4]).length;
      const attrs = {};
      const reAttr = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      let a;
      while ((a = reAttr.exec(atribut)) !== null) {
        const kunci = a[1].toLowerCase();
        const nilai = a[2] ?? a[3] ?? a[4] ?? "";
        const b = baris(awalAtribut + a.index);
        attrs[kunci] = nilai;
        if (kunci === "src" || kunci === "href" || kunci === "poster" || kunci === "xlink:href") {
          if (RE_ATTR_LUAR.test(nilai)) this.tambah(berkas, b, "NET001", `URL non-lokal di ${kunci}: ${ringkasUrl(nilai)}`);
        } else if (kunci === "srcset") {
          for (const bagian of nilai.split(",")) {
            if (RE_ATTR_LUAR.test(bagian)) this.tambah(berkas, b, "NET001", `URL non-lokal di srcset: ${ringkasUrl(bagian)}`);
          }
        } else if (kunci === "style") {
          this.periksaCss(berkas, nilai, b);
        } else if (kunci === "autoplay" && (nama === "video" || nama === "audio")) {
          this.tambah(berkas, b, "MED001", `<${nama}> dengan autoplay tidak deterministik; pemutaran dikendalikan frame`);
        }
      }
      const bTag = baris(m.index);
      if (nama === "script") {
        const jenisScript = (attrs.type || "").trim().toLowerCase();
        const js = jenisScript === "" || jenisScript === "module" || /^(?:text|application)\/(?:x-)?(?:java|ecma)script$/.test(jenisScript);
        if (!js) continue;
        if (attrs.src !== undefined) {
          if (!RE_ATTR_LUAR.test(attrs.src)) tertaut.push({ jenis: "js", nilai: attrs.src, baris: bTag });
        } else {
          const mulai = m.index + 1 + m[1].length + m[2].length + 1;
          this.periksaJs(berkas, m[3], baris(mulai));
        }
      } else if (nama === "style") {
        const jenisStyle = (attrs.type || "").trim().toLowerCase();
        if (jenisStyle === "" || jenisStyle === "text/css") {
          const mulai = m.index + 1 + m[1].length + m[2].length + 1;
          this.periksaCss(berkas, m[3], baris(mulai));
        }
      } else if (nama === "link" && /(?:^|\s)stylesheet(?:\s|$)/i.test(attrs.rel || "") && attrs.href !== undefined) {
        if (!RE_ATTR_LUAR.test(attrs.href)) tertaut.push({ jenis: "css", nilai: attrs.href, baris: bTag });
      }
    }
    this.daftarIzin(berkas, komentarHtml, 1);

    for (const t of tertaut) {
      let nilai = t.nilai.trim().split(/[?#]/)[0];
      if (/^(?:data|blob|about):/i.test(nilai) || nilai === "") continue;
      let jalur;
      try {
        jalur = /^file:/i.test(nilai) ? fileURLToPath(nilai) : resolve(dir, decodeURIComponent(nilai));
      } catch {
        jalur = resolve(dir, nilai);
      }
      if (this.lewati(jalur) || this.dipindai.has(jalur)) continue;
      const modul = t.jenis === "js" && this.tervendor ? this.tervendor(jalur) : null;
      if (modul) {
        this.dilewati.set(jalur, modul);
        continue;
      }
      const isi = this.baca(jalur);
      if (isi == null) {
        this.tambah(berkas, t.baris, "BERKAS001", `Berkas tertaut tidak terbaca: ${ringkasUrl(t.nilai)}`);
        continue;
      }
      if (t.jenis === "js") this.periksaJs(jalur, isi, 1);
      else this.periksaCss(jalur, isi, 1);
    }
  }
}

/**
 * Memindai satu komposisi HTML beserta JS/CSS lokal yang ditautkan.
 * @param {string} jalur berkas HTML komposisi
 * @param {{baca?:(jalur:string)=>string|null, lewati?:(jalur:string)=>boolean, tervendor?:((jalur:string)=>string|null)|false}} [opsi]
 *   tervendor: nama modul awvd bila berkas byte-identik dengannya (dilewati); false mematikan pelewatan.
 * @returns {{berkas:string, dipindai:string[], dilewati:{berkas:string,modul:string}[], temuan:{berkas:string,baris:number,kode:string,tingkat:string,pesan:string}[]}}
 *   berkas dalam jalur mutlak; temuan terurut (berkas, baris, kode) dan sudah disaring pengecualian.
 */
export function lintKomposisi(jalur, { baca = bacaBerkas, lewati = lewatiAwvd, tervendor = modulTervendor } = {}) {
  const berkas = resolve(jalur);
  const teks = baca(berkas);
  if (teks == null) throw new Error(`berkas tidak terbaca: ${jalur}`);
  const k = new Konteks({ baca, lewati, tervendor: tervendor || null });
  k.periksaHtml(berkas, teks);
  if (!k.adaDefine && !k.izinBerkas.has(`${berkas}|STR001`)) {
    k.tambah(berkas, 1, "STR001", "Tidak ada pemanggilan defineVideo(...) di komposisi (inline atau berkas lokal tertaut)");
  }
  const temuan = k.temuan
    .filter((t) => t.kode.startsWith("LINT") || !k.izin.get(t.berkas)?.has(`${t.kode}@${t.baris}`))
    .sort((a, b) => (a.berkas < b.berkas ? -1 : a.berkas > b.berkas ? 1 : a.baris - b.baris || (a.kode < b.kode ? -1 : a.kode > b.kode ? 1 : 0)));
  const dilewati = [...k.dilewati].map(([b, modul]) => ({ berkas: b, modul })).sort((a, b) => (a.berkas < b.berkas ? -1 : a.berkas > b.berkas ? 1 : 0));
  return { berkas, dipindai: [...k.dipindai].sort(), dilewati, temuan };
}
