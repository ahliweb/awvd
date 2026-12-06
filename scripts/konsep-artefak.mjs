/**
 * konsep-artefak.mjs — artefak opsional di samping konsep.json: perlakuan (perlakuan.json) dan
 * lembar fakta (fakta.json). Murni, tanpa jaringan, tanpa jam sistem; keluaran deterministik.
 * Dipakai oleh `bun run konsep -- perlakuan ...` dan `... -- fakta ...` (scripts/konsep.mjs).
 *
 * Keduanya opt-in: konsep.json tanpa field `perlakuan` dan `fakta` berperilaku persis seperti sebelumnya.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, basename, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { audiensEfektif, cariDataPribadi, presetEfektif, tanggalSah } from "./konsep.mjs";

// runtime.js adalah skrip browser (UMD): dimuat dengan window sementara, sama seperti sop.mjs.
function muatRuntime() {
  const sebelum = globalThis.window;
  globalThis.window = { location: { search: "" } };
  try {
    return createRequire(import.meta.url)(join(dirname(fileURLToPath(import.meta.url)), "runtime.js"));
  } finally {
    if (sebelum === undefined) delete globalThis.window;
    else globalThis.window = sebelum;
  }
}
const { durasiBaca } = muatRuntime();

const adalahObjek = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const teksIsi = (x) => typeof x === "string" && x.trim() !== "";
const angkaPositif = (x) => typeof x === "number" && Number.isFinite(x) && x > 0;
const idSah = (x) => typeof x === "string" && /^[a-z0-9][a-z0-9-]*$/.test(x);
const tulisJson = (x) => JSON.stringify(x, null, 2) + "\n";
const detik = (n) => String(Math.round(n * 1000) / 1000).replace(".", ",");

// ------------------------------------------------------------------ perlakuan
export const FRAMING = ["lebar", "sedang", "dekat", "detail", "atas", "ekstrem-lebar"];
export const KAMERA = ["tetap", "geser", "zoom-masuk", "zoom-keluar", "ikut"];
const KUNCI_PERLAKUAN = ["versi", "konsepId", "logline", "fps", "struktur", "bidikan", "isyarat", "suara", "gaya"];
const KUNCI_STRUKTUR = ["kandidat", "terpilih", "alasan"];
const KUNCI_KANDIDAT = ["id", "nama", "ringkasan"];
const KUNCI_BIDIKAN = ["id", "durasiDetik", "durasiFrame", "framing", "kamera", "teksLayar", "alasan", "jeda"];
const KUNCI_SUARA = ["narasi", "musik", "efek"];
const KUNCI_ISYARAT = ["detik", "isyarat"];
const ISI = "[isi]";
const DESIMAL_DETIK = 1000;

/** Toleransi total durasi bidikan terhadap durasiTarget: yang lebih besar dari 0,5 s dan 2% target. */
export function toleransiDurasi(target) {
  return Math.max(0.5, target * 0.02);
}

/** Format rujukan gaya: id (huruf kecil, angka, tanda hubung) atau jalur berkas bernama gaya-visual.json. Hanya format. */
export function rujukanGayaSah(x) {
  if (typeof x !== "string" || x === "") return false;
  if (idSah(x)) return true;
  return /^[\w./-]+$/.test(x) && !x.includes("..") && basename(x) === "gaya-visual.json";
}

function cekKunciTakDikenal(obj, sah, jalur, galat) {
  for (const k of Object.keys(obj)) if (!sah.includes(k)) galat.push(`${jalur ? `${jalur}.` : ""}${k}: kunci tidak dikenal`);
}

function cariIsian(x, jalur, galat) {
  if (typeof x === "string") { if (x.includes(ISI)) galat.push(`${jalur}: belum terisi (${ISI})`); }
  else if (Array.isArray(x)) x.forEach((v, i) => cariIsian(v, `${jalur}[${i}]`, galat));
  else if (adalahObjek(x)) for (const [k, v] of Object.entries(x)) cariIsian(v, jalur ? `${jalur}.${k}` : k, galat);
}

/** Batas baca teks layar (cps) untuk suatu konsep: yang paling ketat dari preset, profil audiens, dan caption.cps. */
export function cpsLayar(data, konsep) {
  const { nilai } = presetEfektif(data, konsep);
  const ef = audiensEfektif(data, konsep.audiens?.profil, nilai);
  const kandidat = [ef?.cps ?? nilai?.cps, konsep.caption?.cps].filter(angkaPositif);
  return kandidat.length ? Math.min(...kandidat) : 17;
}

/** Durasi bidikan dalam detik (durasiDetik atau durasiFrame/fps); null bila tak sah. */
function detikBidikan(b, fps) {
  if (angkaPositif(b.durasiDetik) && b.durasiFrame === undefined) return b.durasiDetik;
  if (Number.isInteger(b.durasiFrame) && b.durasiFrame > 0 && b.durasiDetik === undefined && angkaPositif(fps)) return b.durasiFrame / fps;
  return null;
}

/**
 * Memvalidasi perlakuan terhadap konsep. { galat[], peringatan[], totalDetik }.
 * `data` = muatData(); `konsep` = isi konsep.json yang sudah sah.
 */
export function periksaPerlakuan(data, konsep, p) {
  const galat = [];
  const peringatan = [];
  const hasil = (totalDetik = null) => ({ galat, peringatan, totalDetik });
  if (!adalahObjek(p)) { galat.push("perlakuan harus objek JSON"); return hasil(); }
  cekKunciTakDikenal(p, KUNCI_PERLAKUAN, "", galat);
  if (p.versi !== 1) galat.push("versi: harus 1");
  if (p.konsepId !== undefined && p.konsepId !== konsep.id) galat.push(`konsepId: ${JSON.stringify(p.konsepId)} tidak sama dengan id konsep ${JSON.stringify(konsep.id)}`);
  if (!teksIsi(p.logline)) galat.push("logline: wajib diisi");

  const { nilai } = presetEfektif(data, konsep);
  const fps = p.fps ?? nilai?.fps;
  if (p.fps !== undefined && !(Number.isInteger(p.fps) && p.fps >= 1 && p.fps <= 120)) galat.push("fps: bilangan bulat 1..120");

  // struktur
  if (!adalahObjek(p.struktur)) galat.push("struktur: harus objek");
  else {
    cekKunciTakDikenal(p.struktur, KUNCI_STRUKTUR, "struktur", galat);
    const kand = p.struktur.kandidat;
    const idKand = new Set();
    if (!Array.isArray(kand) || kand.length < 2) galat.push("struktur.kandidat: minimal dua kandidat struktur");
    if (Array.isArray(kand)) {
      kand.forEach((c, i) => {
        const j = `struktur.kandidat[${i}]`;
        if (!adalahObjek(c)) { galat.push(`${j}: harus objek`); return; }
        cekKunciTakDikenal(c, KUNCI_KANDIDAT, j, galat);
        if (!idSah(c.id)) galat.push(`${j}.id: huruf kecil, angka, atau tanda hubung`);
        else if (idKand.has(c.id)) galat.push(`${j}.id: ${c.id} ganda`);
        else idKand.add(c.id);
        if (!teksIsi(c.nama)) galat.push(`${j}.nama: wajib diisi`);
        if (!teksIsi(c.ringkasan)) galat.push(`${j}.ringkasan: wajib diisi`);
      });
    }
    if (!idKand.has(p.struktur.terpilih)) galat.push(`struktur.terpilih: harus id salah satu kandidat (${[...idKand].join(", ") || "tidak ada"})`);
    if (!teksIsi(p.struktur.alasan)) galat.push("struktur.alasan: alasan memilih struktur wajib diisi");
  }

  // bidikan
  let total = 0;
  let totalSah = true;
  const cps = cpsLayar(data, konsep);
  if (!Array.isArray(p.bidikan) || p.bidikan.length === 0) { galat.push("bidikan: harus daftar tak kosong"); totalSah = false; }
  else {
    const ids = new Set();
    let adaJeda = false;
    p.bidikan.forEach((b, i) => {
      const j = `bidikan[${i}]`;
      if (!adalahObjek(b)) { galat.push(`${j}: harus objek`); totalSah = false; return; }
      cekKunciTakDikenal(b, KUNCI_BIDIKAN, j, galat);
      if (!idSah(b.id)) galat.push(`${j}.id: huruf kecil, angka, atau tanda hubung`);
      else if (ids.has(b.id)) galat.push(`${j}.id: ${b.id} ganda`);
      else ids.add(b.id);
      const d = detikBidikan(b, fps);
      if (d === null) { galat.push(`${j}: tepat satu dari durasiDetik (angka > 0) atau durasiFrame (bilangan bulat > 0)`); totalSah = false; }
      else total += d;
      if (!FRAMING.includes(b.framing)) galat.push(`${j}.framing: harus salah satu dari ${FRAMING.join(", ")}`);
      if (!KAMERA.includes(b.kamera)) galat.push(`${j}.kamera: harus salah satu dari ${KAMERA.join(", ")}`);
      if (!teksIsi(b.alasan)) galat.push(`${j}.alasan: tiap bidikan wajib beralasan`);
      if (b.jeda !== undefined && typeof b.jeda !== "boolean") galat.push(`${j}.jeda: harus boolean`);
      else if (b.jeda === true) adaJeda = true;
      if (b.teksLayar !== undefined) {
        if (typeof b.teksLayar !== "string") galat.push(`${j}.teksLayar: harus teks`);
        else if (teksIsi(b.teksLayar) && d !== null && !b.teksLayar.includes(ISI)) {
          const perlu = durasiBaca(b.teksLayar, { cps, min: 0, maks: 3600 }).detik;
          if (d + 1e-9 < perlu) galat.push(`${j}.teksLayar: ${detik(perlu)} s baca pada ${cps} cps melebihi durasi bidikan ${detik(d)} s`);
        }
      }
    });
    if (!adaJeda) peringatan.push("bidikan: tidak ada bidikan jeda (jeda: true); beri ruang napas di satu titik");
  }
  if (totalSah && nilai && angkaPositif(konsep.durasiTarget)) {
    const tol = toleransiDurasi(konsep.durasiTarget);
    if (Math.abs(total - konsep.durasiTarget) > tol + 1e-9) {
      galat.push(`bidikan: total durasi ${detik(total)} s tidak cocok dengan durasiTarget ${detik(konsep.durasiTarget)} s (toleransi ${detik(tol)} s)`);
    }
  }

  // opsional: isyarat, suara, gaya
  if (p.isyarat !== undefined) {
    if (!Array.isArray(p.isyarat)) galat.push("isyarat: harus daftar");
    else p.isyarat.forEach((e, i) => {
      const j = `isyarat[${i}]`;
      if (!adalahObjek(e)) { galat.push(`${j}: harus objek`); return; }
      cekKunciTakDikenal(e, KUNCI_ISYARAT, j, galat);
      if (!(typeof e.detik === "number" && e.detik >= 0 && Number.isFinite(e.detik))) galat.push(`${j}.detik: angka >= 0`);
      else if (totalSah && e.detik > total + 1e-9) galat.push(`${j}.detik: ${detik(e.detik)} s melewati total durasi ${detik(total)} s`);
      if (!teksIsi(e.isyarat)) galat.push(`${j}.isyarat: wajib diisi`);
    });
  }
  if (p.suara !== undefined) {
    if (!adalahObjek(p.suara)) galat.push("suara: harus objek");
    else {
      cekKunciTakDikenal(p.suara, KUNCI_SUARA, "suara", galat);
      for (const k of KUNCI_SUARA) if (p.suara[k] !== undefined && typeof p.suara[k] !== "string") galat.push(`suara.${k}: harus teks`);
    }
  }
  if (p.gaya !== undefined && !rujukanGayaSah(p.gaya)) galat.push("gaya: id (huruf kecil, angka, tanda hubung) atau jalur berkas gaya-visual.json (hanya format yang dicek)");

  cariIsian(p, "", galat);
  for (const t of cariDataPribadi(p)) galat.push(`${t.jalur}: tampak memuat ${t.jenis}; hapus data pribadi (nilai tidak ditampilkan)`);
  return hasil(totalSah ? total : null);
}

/** Kerangka perlakuan baru: tiga bidikan berdurasi sama, semua isian `[isi]`. Deterministik. */
export function buatKerangkaPerlakuan(konsep) {
  const target = angkaPositif(konsep.durasiTarget) ? konsep.durasiTarget : 30;
  const n = 3;
  const bagi = Math.floor((target / n) * DESIMAL_DETIK) / DESIMAL_DETIK;
  const durasi = [bagi, bagi, Math.round((target - bagi * (n - 1)) * DESIMAL_DETIK) / DESIMAL_DETIK];
  return {
    versi: 1,
    konsepId: konsep.id,
    logline: ISI,
    struktur: {
      kandidat: [
        { id: "a", nama: ISI, ringkasan: ISI },
        { id: "b", nama: ISI, ringkasan: ISI },
      ],
      terpilih: "a",
      alasan: ISI,
    },
    bidikan: durasi.map((d, i) => ({
      id: `b${i + 1}`,
      durasiDetik: d,
      framing: "sedang",
      kamera: "tetap",
      teksLayar: "",
      alasan: ISI,
      jeda: i === 1,
    })),
  };
}

/** Baris Markdown ringkasan perlakuan untuk brief. `periksa` = hasil periksaPerlakuan atau null. */
export function ringkasPerlakuan(p, periksa = null) {
  const L = [];
  if (!adalahObjek(p)) return ["- (perlakuan tidak terbaca)"];
  const sel = (x) => String(x ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  L.push(`- Logline: ${sel(p.logline) || ISI}`);
  const terpilih = (p.struktur?.kandidat ?? []).find((c) => c?.id === p.struktur?.terpilih);
  L.push(`- Struktur terpilih: ${terpilih ? `${sel(terpilih.nama)} (\`${terpilih.id}\`)` : ISI}; alasan: ${sel(p.struktur?.alasan) || ISI}`);
  const bidikan = Array.isArray(p.bidikan) ? p.bidikan : [];
  const fps = p.fps;
  const total = bidikan.reduce((s, b) => s + (detikBidikan(b ?? {}, fps ?? 30) ?? 0), 0);
  L.push(`- Bidikan: ${bidikan.length}, total ${detik(total)} s${bidikan.some((b) => b?.jeda === true) ? "" : " (tanpa bidikan jeda)"}`);
  if (periksa) L.push(`- Validasi perlakuan: ${periksa.galat.length ? `GAGAL (${periksa.galat.length} galat)` : "LOLOS"}, ${periksa.peringatan.length} peringatan`);
  if (bidikan.length) {
    L.push("", "| Bidikan | Durasi (s) | Framing | Kamera | Teks layar | Alasan |", "| --- | --- | --- | --- | --- | --- |");
    for (const b of bidikan) {
      const d = detikBidikan(b ?? {}, fps ?? 30);
      L.push(`| ${sel(b?.id)}${b?.jeda === true ? " (jeda)" : ""} | ${d === null ? "?" : detik(d)} | ${sel(b?.framing)} | ${sel(b?.kamera)} | ${sel(b?.teksLayar) || "-"} | ${sel(b?.alasan)} |`);
    }
  }
  return L;
}

// ------------------------------------------------------------------ fakta
export const STATUS_FAKTA = ["terverifikasi", "perlu-cek", "ditolak"];
const KUNCI_FAKTA = ["id", "klaim", "nilai", "satuan", "sumber", "status", "catatan"];
const KUNCI_SUMBER = ["judul", "penerbit", "url", "diaksesPada", "kutipan"];

/** Memvalidasi lembar fakta (array entri). { galat[], peringatan[] }. Tanpa jaringan: url hanya dicek bentuknya. */
export function periksaFakta(f) {
  const galat = [];
  const peringatan = [];
  if (!Array.isArray(f)) { galat.push("lembar fakta harus array entri"); return { galat, peringatan }; }
  const ids = new Set();
  f.forEach((e, i) => {
    const j = `[${i}]`;
    if (!adalahObjek(e)) { galat.push(`${j}: harus objek`); return; }
    cekKunciTakDikenal(e, KUNCI_FAKTA, j, galat);
    if (!idSah(e.id)) galat.push(`${j}.id: huruf kecil, angka, atau tanda hubung`);
    else if (ids.has(e.id)) galat.push(`${j}.id: ${e.id} ganda`);
    else ids.add(e.id);
    if (!teksIsi(e.klaim)) galat.push(`${j}.klaim: wajib diisi`);
    if (!STATUS_FAKTA.includes(e.status)) galat.push(`${j}.status: harus salah satu dari ${STATUS_FAKTA.join(", ")}`);
    if (e.nilai !== undefined) {
      if (!(typeof e.nilai === "number" ? Number.isFinite(e.nilai) : teksIsi(e.nilai) && ekstrakAngka(e.nilai).length === 1)) {
        galat.push(`${j}.nilai: angka, atau teks berisi tepat satu angka (mis. "45%", "Rp5.000", "1.234,5")`);
      }
    }
    if (e.satuan !== undefined && !teksIsi(e.satuan)) galat.push(`${j}.satuan: harus teks`);
    if (e.catatan !== undefined && typeof e.catatan !== "string") galat.push(`${j}.catatan: harus teks`);
    const sumber = e.sumber;
    if (!Array.isArray(sumber)) galat.push(`${j}.sumber: harus daftar (boleh kosong untuk status selain terverifikasi)`);
    else {
      if (e.status === "terverifikasi" && sumber.length === 0) galat.push(`${j}: entri terverifikasi wajib punya sumber`);
      if (e.status === "perlu-cek" && sumber.length === 0) peringatan.push(`${j}: entri perlu-cek belum punya sumber`);
      sumber.forEach((s, k) => {
        const js = `${j}.sumber[${k}]`;
        if (!adalahObjek(s)) { galat.push(`${js}: harus objek`); return; }
        cekKunciTakDikenal(s, KUNCI_SUMBER, js, galat);
        if (!teksIsi(s.judul)) galat.push(`${js}.judul: wajib diisi`);
        if (!teksIsi(s.penerbit)) galat.push(`${js}.penerbit: wajib diisi`);
        if (s.url !== undefined && !(typeof s.url === "string" && /^https?:\/\/[^\s/]+\.[^\s/]+\S*$/i.test(s.url))) galat.push(`${js}.url: harus berbentuk http(s)://domain/... (bentuk saja; tidak diverifikasi daring)`);
        if (s.diaksesPada === undefined) {
          if (e.status === "terverifikasi") galat.push(`${js}.diaksesPada: wajib untuk entri terverifikasi (YYYY-MM-DD)`);
        } else if (!tanggalSah(s.diaksesPada)) galat.push(`${js}.diaksesPada: harus tanggal YYYY-MM-DD yang sah`);
        if (s.kutipan !== undefined && typeof s.kutipan !== "string") galat.push(`${js}.kutipan: harus teks`);
      });
    }
  });
  cariIsian(f, "", galat);
  for (const t of cariDataPribadi(f)) galat.push(`${t.jalur}: tampak memuat ${t.jenis}; hapus data pribadi (nilai tidak ditampilkan)`);
  return { galat, peringatan };
}

// ------------------------------------------------------------------ angka Indonesia
const ANGKA_RE = /(?<![\w/:])(?<!\w-)(?:(Rp\.?\s?)?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[,.]\d+)?)(?:\s?(%|persen\b))?)(?![\w/:])(?!-\d)(?!,\d)/g;

/** Mengubah teks angka Indonesia ("1.234,5", "3,5", "3.5") menjadi Number; null bila tak sah. */
export function normalisasiAngka(teks) {
  const t = String(teks).trim();
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+(?:[,.]\d+)?$/.test(t)) return Number(t.replace(",", "."));
  return null;
}

/** Angka bertanda di teks: [{ nilai, satuan: "persen"|"rupiah"|null, teks }]. Urutan kemunculan. */
export function ekstrakAngka(teks) {
  const hasil = [];
  for (const m of String(teks).matchAll(ANGKA_RE)) {
    const nilai = normalisasiAngka(m[2]);
    if (nilai === null) continue;
    hasil.push({ nilai, satuan: m[3] ? "persen" : m[1] ? "rupiah" : null, teks: m[0].trim() });
  }
  return hasil;
}

const SATUAN = { nol: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9 };
const KELIPATAN = { ribu: 1e3, juta: 1e6, miliar: 1e9, milyar: 1e9, triliun: 1e12 };
const PENANDA_ANGKA = new Set(["puluh", "belas", "ratus", "ribu", "juta", "miliar", "milyar", "triliun", "sepuluh", "sebelas", "seratus", "seribu", "persen", "rupiah", "koma"]);

/** Mengurai satu deret kata bilangan (tanpa "koma") menjadi angka; null bila susunannya tak sah. */
function kataKeBilangan(kata) {
  let total = 0;
  let cur = 0; // bagian di bawah seribu yang sedang dibentuk
  let pend = null; // kata satuan yang menunggu puluh, belas, ratus, atau kelipatan
  for (const w of kata) {
    if (w in SATUAN) { if (pend !== null) return null; pend = SATUAN[w]; }
    else if (w === "sepuluh") cur += 10;
    else if (w === "sebelas") cur += 11;
    else if (w === "seratus") cur += 100;
    else if (w === "seribu") total += 1000;
    else if (w === "belas") { if (pend === null) return null; cur += pend + 10; pend = null; }
    else if (w === "puluh") { if (pend === null) return null; cur += pend * 10; pend = null; }
    else if (w === "ratus") { if (pend === null) return null; cur += pend * 100; pend = null; }
    else if (w in KELIPATAN) { cur += pend ?? 0; total += (cur || 1) * KELIPATAN[w]; cur = 0; pend = null; }
    else return null;
  }
  return total + cur + (pend ?? 0);
}

/**
 * Angka yang ditulis dengan kata (dari `bacaan`), bila mudah: kata bilangan bertanda (puluh, belas, ratus, ribu,
 * juta, sepuluh, sebelas, seratus, seribu) atau diikuti "persen"/"rupiah"/"koma". Kata bilangan tunggal tanpa
 * penanda ("satu wadah") dilewati. Mengembalikan [{ nilai, satuan, teks }].
 */
export function ekstrakAngkaKata(teks) {
  const kata = String(teks).toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  const bilangan = (w) => w in SATUAN || w in KELIPATAN || ["puluh", "belas", "ratus", "sepuluh", "sebelas", "seratus", "seribu"].includes(w);
  const hasil = [];
  for (let i = 0; i < kata.length;) {
    if (!bilangan(kata[i])) { i++; continue; }
    let j = i;
    while (j < kata.length && bilangan(kata[j])) j++;
    const deret = kata.slice(i, j);
    let nilai = kataKeBilangan(deret);
    let akhir = j;
    let berpenanda = deret.some((w) => PENANDA_ANGKA.has(w));
    if (nilai !== null && kata[j] === "koma") {
      let desimal = "";
      let k = j + 1;
      while (k < kata.length && kata[k] in SATUAN) { desimal += SATUAN[kata[k]]; k++; }
      if (desimal) { nilai = Number(`${nilai}.${desimal}`); akhir = k; berpenanda = true; }
    }
    let satuan = null;
    if (kata[akhir] === "persen") { satuan = "persen"; akhir++; berpenanda = true; }
    else if (kata[akhir] === "rupiah") { satuan = "rupiah"; akhir++; berpenanda = true; }
    if (nilai !== null && berpenanda) hasil.push({ nilai, satuan, teks: kata.slice(i, akhir).join(" ") });
    i = Math.max(akhir, j);
  }
  return hasil;
}

const samaNilai = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Nilai terstruktur sebuah entri fakta: { nilai, satuan } atau null bila tak bernilai. */
export function nilaiFakta(e) {
  if (e.nilai === undefined) return null;
  let nilai = null;
  let satuan = null;
  if (typeof e.nilai === "number") nilai = e.nilai;
  else {
    const a = ekstrakAngka(e.nilai)[0];
    if (a) { nilai = a.nilai; satuan = a.satuan; }
  }
  if (nilai === null) return null;
  const s = String(e.satuan ?? "").trim().toLowerCase();
  if (s === "%" || s === "persen") satuan = "persen";
  else if (s === "rp" || s === "rupiah") satuan = "rupiah";
  return { nilai, satuan };
}

/** Membaca teks kalimat naskah.json: [{ lokasi, teks, bacaan }]. Galat bila bentuk tak sah. */
export function kalimatNaskah(naskah) {
  const galat = [];
  const kalimat = [];
  if (!adalahObjek(naskah) || !Array.isArray(naskah.adegan)) return { kalimat, galat: ["naskah: harus objek dengan daftar adegan[]"] };
  naskah.adegan.forEach((a, i) => {
    const id = adalahObjek(a) && teksIsi(a.id) ? a.id : String(i);
    if (!adalahObjek(a) || !Array.isArray(a.kalimat)) { galat.push(`naskah.adegan[${id}]: kalimat[] wajib`); return; }
    a.kalimat.forEach((k, n) => {
      const lokasi = `adegan[${id}].kalimat[${n}]`;
      if (typeof k === "string") kalimat.push({ lokasi, teks: k, bacaan: null });
      else if (adalahObjek(k) && typeof k.teks === "string") kalimat.push({ lokasi, teks: k.teks, bacaan: typeof k.bacaan === "string" ? k.bacaan : null });
      else galat.push(`naskah.${lokasi}: harus teks atau objek dengan teks`);
    });
  });
  return { kalimat, galat };
}

/**
 * Mencocokkan angka naskah dengan entri fakta. Satu angka:
 *  - tanpa entri bernilai yang sama: PERINGATAN;
 *  - cocok dengan entri terverifikasi: aman;
 *  - cocok hanya dengan perlu-cek, atau dengan entri ditolak: galat.
 * Satuan dibandingkan hanya bila keduanya diketahui (persen, rupiah). Mengembalikan { galat[], peringatan[], periksa }.
 */
export function cocokkanNaskah(fakta, naskah) {
  const galat = [];
  const peringatan = [];
  const { kalimat, galat: galatNaskah } = kalimatNaskah(naskah);
  galat.push(...galatNaskah);
  const entri = fakta.map((e) => ({ e, v: nilaiFakta(e) })).filter((x) => x.v);
  let jumlah = 0;
  for (const k of kalimat) {
    const angka = ekstrakAngka(k.teks);
    if (k.bacaan !== null) {
      for (const a of ekstrakAngkaKata(k.bacaan)) {
        if (!angka.some((x) => samaNilai(x.nilai, a.nilai) && (!x.satuan || !a.satuan || x.satuan === a.satuan))) angka.push(a);
      }
    }
    for (const a of angka) {
      jumlah++;
      const cocok = entri.filter(({ v }) => samaNilai(v.nilai, a.nilai) && (!v.satuan || !a.satuan || v.satuan === a.satuan));
      const lokasi = `${k.lokasi}: angka "${a.teks}"`;
      if (cocok.length === 0) { peringatan.push(`${lokasi} tidak punya entri fakta`); continue; }
      const ditolak = cocok.filter(({ e }) => e.status === "ditolak");
      const aman = cocok.some(({ e }) => e.status === "terverifikasi");
      if (ditolak.length) galat.push(`${lokasi} cocok dengan entri ditolak (${ditolak.map(({ e }) => e.id).join(", ")})`);
      else if (!aman) galat.push(`${lokasi} hanya cocok dengan entri perlu-cek (${cocok.map(({ e }) => e.id).join(", ")})`);
    }
  }
  return { galat, peringatan, jumlahAngka: jumlah };
}

// ------------------------------------------------------------------ berkas dan rujukan dari konsep
function bacaJson(berkas) {
  try {
    return { isi: JSON.parse(readFileSync(berkas, "utf8")), galat: null };
  } catch (e) {
    return { isi: null, galat: `tidak bisa membaca ${berkas}: ${e.message}` };
  }
}

const jalurRujukan = (dir, rujukan) => (isAbsolute(rujukan) ? rujukan : resolve(dir, rujukan));

/**
 * Memvalidasi artefak yang dirujuk konsep (field `perlakuan` dan `fakta`, jalur relatif terhadap folder konsep.json).
 * Konsep tanpa rujukan: { galat: [], peringatan: [] } (tidak ada perubahan perilaku).
 */
export function periksaRujukanArtefak(data, konsep, dirKonsep) {
  const galat = [];
  const peringatan = [];
  for (const [kunci, periksa] of [
    ["perlakuan", (isi) => periksaPerlakuan(data, konsep, isi)],
    ["fakta", (isi) => periksaFakta(isi)],
  ]) {
    if (konsep[kunci] === undefined) continue;
    if (!teksIsi(konsep[kunci])) { galat.push(`${kunci}: harus jalur berkas (teks)`); continue; }
    const berkas = jalurRujukan(dirKonsep, konsep[kunci]);
    if (!existsSync(berkas)) { galat.push(`${kunci}: berkas tidak ditemukan: ${konsep[kunci]}`); continue; }
    const { isi, galat: g } = bacaJson(berkas);
    if (g) { galat.push(`${kunci}: ${g}`); continue; }
    const r = periksa(isi);
    galat.push(...r.galat.map((x) => `${kunci}: ${x}`));
    peringatan.push(...r.peringatan.map((x) => `${kunci}: ${x}`));
  }
  return { galat, peringatan };
}

/** Baris tambahan brief untuk perlakuan yang dirujuk; null bila konsep tak merujuk perlakuan. */
export function bagianBriefPerlakuan(data, konsep, dirKonsep) {
  if (!teksIsi(konsep.perlakuan)) return null;
  const berkas = jalurRujukan(dirKonsep, konsep.perlakuan);
  if (!existsSync(berkas)) return [`- Berkas perlakuan tidak ditemukan: \`${konsep.perlakuan}\``];
  const { isi, galat } = bacaJson(berkas);
  if (galat) return [`- Berkas perlakuan tidak terbaca: \`${konsep.perlakuan}\``];
  return [`- Berkas: \`${konsep.perlakuan}\``, ...ringkasPerlakuan(isi, periksaPerlakuan(data, konsep, isi))];
}

export { bacaJson, tulisJson as tulisJsonArtefak };
