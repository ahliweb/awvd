#!/usr/bin/env bun
/**
 * uji-props-skema.mjs — uji skema props bertipe (KP-124): validator murni, CLI `props periksa`,
 * dan integrasi render.mjs.
 *
 *   (a) validator: tiap jenis (teks, angka, boolean, warna, pilihan, daftar, objek), batas, kunci tak
 *       dikenal dengan jalur kunci, nilai bawaan bersarang, urutan kunci kanonik, masukan tak berubah,
 *       `tambahan`, `wajib`, dan skema yang tak sah ditolak lebih dulu (tanpa browser);
 *   (b) skema contoh templat sah dan props templatnya lolos; CLI `props periksa` (kode keluar, --json, --out);
 *   (c) render.mjs: props tak sah (juga --still) keluar 2 dengan jalur kunci SEBELUM Chromium diluncurkan
 *       (peluncur palsu penghitung); skema tak sah dan --skema-props yang hilang keluar 2;
 *   (d) nilai bawaan diterapkan: still dengan bawaan md5 sama dengan still berprops eksplisit bernilai
 *       sama (dengan dan tanpa skema); MP4 tanpa skema byte-identik dengan MP4 ber-skema yang bawaannya sama;
 *       tanpa skema tidak ada pesan skema;
 *   (e) kunci cache segmen memakai props SETELAH bawaan: props bawaan, props eksplisit setara (urutan kunci
 *       berbeda) memakai cache yang sama, nilai lain membatalkannya.
 * Tanpa jaringan dan tanpa dependensi tambahan. Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-props-skema.mjs
 */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NAMA_BERKAS_SKEMA, periksaSkema, terapkanSkema } from "./props-skema.js";
import { skemaBeradaDi } from "./props.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const renderCli = join(akar, "scripts", "render.mjs");
const propsCli = join(akar, "scripts", "props.mjs");
const runtimeJs = join(akar, "scripts", "runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-props-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
const sama = (a, b, pesan) => tegas(JSON.stringify(a) === JSON.stringify(b), `${pesan}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
async function jalankan(cmd, env) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: env ? { ...process.env, ...env } : process.env });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const renderKe = (args, env) => jalankan(["bun", renderCli, ...args], env);
const propsKe = (args) => jalankan(["bun", propsCli, ...args]);
const md5Berkas = async (f) => new Bun.CryptoHasher("md5").update(await Bun.file(f).bytes()).digest("hex");

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

/** Skema satu entri di dalam akar yang ketat. */
const akarSkema = (properti, tambahan) => ({ skema: 1, properti, ...(tambahan === undefined ? {} : { tambahan }) });
const galatJalur = (hasil) => hasil.galat.map((g) => g.jalur);
const galatKode = (hasil) => hasil.galat.map((g) => g.kode);

// ---------------------------------------------------------------- (a) validator
daftar("(a1) teks: panjang min/maks dalam titik kode, jenis salah, jalur kunci di pesan", () => {
  const s = akarSkema({ judul: { jenis: "teks", min: 2, maks: 4 } });
  sama(terapkanSkema(s, { judul: "abc" }).props, { judul: "abc" }, "teks sah");
  tegas(terapkanSkema(s, { judul: "ab" }).sah && terapkanSkema(s, { judul: "abcd" }).sah, "batas min/maks inklusif");
  tegas(terapkanSkema(s, { judul: "😀😀" }).sah, "dua emoji = dua titik kode, lolos min 2");
  const a = terapkanSkema(s, { judul: "a" });
  tegas(!a.sah && galatKode(a)[0] === "min" && a.galat[0].pesan.startsWith("judul: "), `terlalu pendek: ${JSON.stringify(a.galat)}`);
  tegas(galatKode(terapkanSkema(s, { judul: "abcde" }))[0] === "maks", "terlalu panjang");
  const t = terapkanSkema(s, { judul: 5 });
  tegas(galatKode(t)[0] === "jenis" && /harus teks, diterima angka 5/.test(t.galat[0].pesan), `jenis: ${t.galat[0].pesan}`);
  tegas(!terapkanSkema(s, { judul: null }).sah, "null bukan nilai sah");
});

daftar("(a2) angka: min/maks/bulat, tolak NaN dan Infinity, teks angka bukan angka", () => {
  const s = akarSkema({ n: { jenis: "angka", min: 0, maks: 10, bulat: true }, x: { jenis: "angka", bawaan: 1.5 } });
  sama(terapkanSkema(s, { n: 7 }).props, { n: 7, x: 1.5 }, "angka sah + bawaan");
  tegas(terapkanSkema(s, { n: 0 }).sah && terapkanSkema(s, { n: 10 }).sah, "batas inklusif");
  tegas(galatKode(terapkanSkema(s, { n: 11 }))[0] === "maks", "di atas maks");
  tegas(galatKode(terapkanSkema(s, { n: -1 }))[0] === "min", "di bawah min");
  tegas(galatKode(terapkanSkema(s, { n: 2.5 }))[0] === "bulat", "bukan bulat");
  tegas(galatKode(terapkanSkema(s, { n: "7" }))[0] === "jenis", "teks bukan angka");
  tegas(!terapkanSkema(s, { n: Number.NaN }).sah && !terapkanSkema(s, { n: Infinity }).sah, "NaN dan Infinity ditolak");
});

daftar("(a3) boolean, warna, pilihan", () => {
  const s = akarSkema({
    b: { jenis: "boolean" },
    w: { jenis: "warna" },
    p: { jenis: "pilihan", nilai: ["standar", "lansia"] },
  });
  tegas(terapkanSkema(s, { b: true, w: "#fff", p: "lansia" }).sah, "sah");
  tegas(terapkanSkema(s, { b: false, w: "#E8590C", p: "standar" }).sah, "warna huruf besar sah");
  tegas(galatKode(terapkanSkema(s, { b: "ya", w: "#fff", p: "standar" }))[0] === "jenis", "boolean salah jenis");
  for (const w of ["fff", "#ffff", "#ggg", "#fffffff", "red", "#12345", " #fff"]) {
    tegas(!terapkanSkema(s, { b: true, w, p: "standar" }).sah, `warna "${w}" harus ditolak`);
  }
  const p = terapkanSkema(s, { b: true, w: "#fff", p: "anak" });
  tegas(galatKode(p)[0] === "pilihan" && /"standar", "lansia"/.test(p.galat[0].pesan), `pilihan: ${p.galat[0].pesan}`);
});

daftar("(a4) kunci tak dikenal ditolak dengan jalur; usul kunci mirip; wajib; semua galat dikumpulkan", () => {
  const s = akarSkema({ judul: { jenis: "teks" }, opsi: { jenis: "teks", wajib: false } });
  const r = terapkanSkema(s, { judull: "x", lain: 1 });
  sama(galatJalur(r).sort(), ["judul", "judull", "lain"], "wajib + dua kunci tak dikenal");
  tegas(r.galat.find((g) => g.jalur === "judull").pesan.includes('maksudnya "judul"'), "usul kunci mirip");
  tegas(!r.galat.find((g) => g.jalur === "lain").pesan.includes("maksudnya"), "tanpa usul bila tak mirip");
  sama(terapkanSkema(s, { judul: "a" }).props, { judul: "a" }, "opsi dengan wajib:false dihilangkan bila tak ada");
  tegas(!terapkanSkema(s, []).sah && !terapkanSkema(s, null).sah && !terapkanSkema(s, "x").sah, "props bukan objek ditolak");
});

daftar("(a5) objek dan daftar bersarang: jalur `a.b` dan `daftar[2].kunci`, bawaan bersarang diterapkan", () => {
  const s = akarSkema({
    gaya: { jenis: "objek", bawaan: {}, properti: { tebal: { jenis: "boolean", bawaan: false }, ukuran: { jenis: "angka", bawaan: 12, min: 8 } } },
    butir: { jenis: "daftar", min: 1, maks: 3, butir: { jenis: "objek", properti: { nama: { jenis: "teks", min: 1 }, jumlah: { jenis: "angka", bawaan: 1, bulat: true } } } },
  });
  const ok = terapkanSkema(s, { butir: [{ nama: "a" }, { nama: "b", jumlah: 4 }] });
  sama(ok.props, { gaya: { tebal: false, ukuran: 12 }, butir: [{ nama: "a", jumlah: 1 }, { nama: "b", jumlah: 4 }] }, "bawaan bersarang");
  sama(ok.diterapkan, ["gaya", "gaya.tebal", "gaya.ukuran", "butir[0].jumlah"], "jalur bawaan yang diterapkan");
  const buruk = terapkanSkema(s, { gaya: { tebal: 1, ukur: 9 }, butir: [{ nama: "a" }, { nama: "" }, { nama: "c", jumlah: 1.5, ekstra: true }] });
  sama(galatJalur(buruk), ["gaya.tebal", "gaya.ukur", "butir[1].nama", "butir[2].jumlah", "butir[2].ekstra"], "jalur galat bersarang");
  tegas(galatKode(terapkanSkema(s, { butir: [] }))[0] === "jumlah" && galatKode(terapkanSkema(s, { butir: [{ nama: "a" }, { nama: "a" }, { nama: "a" }, { nama: "a" }] }))[0] === "jumlah", "jumlah butir");
  tegas(galatKode(terapkanSkema(s, { butir: "x" }))[0] === "jenis", "daftar bukan larik");
  tegas(galatKode(terapkanSkema(s, {}))[0] === "wajib", "daftar tanpa bawaan wajib ada");
});

daftar("(a6) urutan kunci hasil kanonik (mengikuti skema), masukan tidak berubah, hasil tidak berbagi referensi", () => {
  const s = akarSkema({ a: { jenis: "teks", bawaan: "A" }, b: { jenis: "angka", bawaan: 2 }, c: { jenis: "objek", bawaan: {}, tambahan: true, properti: {} } }, true);
  const masuk = { z: [1, { y: 2 }], b: 5, c: { q: [1] }, a: "x" };
  const beku = JSON.stringify(masuk);
  const r = terapkanSkema(s, masuk);
  tegas(r.sah, `harus sah: ${JSON.stringify(r.galat)}`);
  sama(Object.keys(r.props), ["a", "b", "c", "z"], "urutan kunci: skema dulu, lalu tambahan");
  tegas(JSON.stringify(masuk) === beku, "masukan tidak boleh berubah");
  r.props.z[1].y = 99;
  r.props.c.q.push(2);
  tegas(JSON.stringify(masuk) === beku, "hasil tidak boleh berbagi referensi dengan masukan");
  const a = JSON.stringify(terapkanSkema(s, { a: "x", b: 5, c: {}, z: 1 }).props);
  const b = JSON.stringify(terapkanSkema(s, { z: 1, c: {}, b: 5, a: "x" }).props);
  tegas(a === b, "urutan kunci masukan berbeda menghasilkan teks JSON sama (kunci cache stabil)");
});

daftar("(a7) `tambahan`: bawaan false menolak; true meneruskan; kunci __proto__ dari JSON tidak meracuni prototipe", () => {
  const ketat = akarSkema({ a: { jenis: "teks", bawaan: "x" } });
  const longgar = akarSkema({ a: { jenis: "teks", bawaan: "x" } }, true);
  tegas(!terapkanSkema(ketat, { b: 1 }).sah, "tambahan bawaan false");
  sama(terapkanSkema(longgar, { b: 1 }).props, { a: "x", b: 1 }, "tambahan true");
  const jahat = JSON.parse('{"__proto__": {"diracuni": true}}');
  const r1 = terapkanSkema(ketat, jahat);
  tegas(!r1.sah && galatKode(r1)[0] === "tak-dikenal", "__proto__ ditolak pada skema ketat");
  const r2 = terapkanSkema(longgar, jahat);
  tegas(r2.sah && ({}).diracuni === undefined && r2.props.diracuni === undefined && Object.prototype.hasOwnProperty.call(r2.props, "__proto__"), "__proto__ menjadi properti biasa, prototipe aman");
});

daftar("(a8) skema tak sah ditolak lebih dulu (tahap skema), semua galat dikumpulkan", () => {
  const kasus = [
    [null, "skema bukan objek"],
    [{ skema: 2, properti: {} }, "versi tak didukung"],
    [{ skema: 1, properti: { a: { jenis: "angkaa" } } }, "jenis tak dikenal"],
    [{ skema: 1, properti: { a: { jenis: "teks", maks: 5, min: 9 } } }, "min > maks"],
    [{ skema: 1, properti: { a: { jenis: "teks", mkas: 5 } } }, "kunci skema salah ketik"],
    [{ skema: 1, properti: { a: { jenis: "teks", bawaan: 5 } } }, "bawaan salah jenis"],
    [{ skema: 1, properti: { a: { jenis: "angka", bawaan: 50, maks: 10 } } }, "bawaan di luar batas"],
    [{ skema: 1, properti: { a: { jenis: "pilihan", nilai: ["x", "x"] } } }, "pilihan ganda"],
    [{ skema: 1, properti: { a: { jenis: "pilihan", nilai: ["x"], bawaan: "y" } } }, "bawaan bukan pilihan"],
    [{ skema: 1, properti: { a: { jenis: "daftar" } } }, "daftar tanpa butir"],
    [{ skema: 1, properti: { a: { jenis: "daftar", butir: { jenis: "teks", bawaan: "x" } } } }, "bawaan pada butir daftar"],
    [{ skema: 1, properti: { a: { jenis: "teks", bawaan: "x", wajib: true } } }, "wajib bertentangan dengan bawaan"],
    [{ skema: 1, properti: { a: { jenis: "objek" } } }, "objek tanpa properti"],
    [{ skema: 1, properti: { a: { jenis: "warna", bawaan: "biru" } } }, "bawaan warna salah"],
    [{ skema: 1, properti: {}, tambahann: true }, "kunci akar salah ketik"],
    [{ skema: 1 }, "tanpa properti"],
  ];
  for (const [s, nama] of kasus) {
    tegas(!periksaSkema(s).sah, `skema "${nama}" harus ditolak`);
    const r = terapkanSkema(s, {});
    tegas(!r.sah && r.tahap === "skema" && r.props === null, `terapkanSkema pada skema tak sah (${nama}) harus tahap skema`);
  }
  const banyak = periksaSkema({ skema: 1, properti: { a: { jenis: "angkaa" }, b: { jenis: "teks", mkas: 1 } } });
  tegas(banyak.galat.length === 2, `dua galat skema dikumpulkan sekaligus: ${banyak.galat.length}`);
  tegas(periksaSkema({ skema: 1, properti: {} }).sah, "skema kosong sah");
  const dalam = { jenis: "teks" };
  let s = dalam;
  for (let i = 0; i < 40; i++) s = { jenis: "daftar", butir: s };
  tegas(!periksaSkema({ skema: 1, properti: { a: s } }).sah, "skema terlalu dalam ditolak");
});

// ------------------------------------------------------ (b) skema contoh dan CLI
daftar("(b1) setiap templates/*/props.skema.json sah, minimal dua; props templatnya lolos; {} diberi bawaan", () => {
  const nama = readdirSync(join(akar, "templates")).filter((d) => existsSync(join(akar, "templates", d, NAMA_BERKAS_SKEMA)));
  tegas(nama.length >= 2, `minimal dua templat bersekema, ada ${nama.length}`);
  for (const d of nama) {
    const skema = JSON.parse(readFileSync(join(akar, "templates", d, NAMA_BERKAS_SKEMA), "utf8"));
    const p = periksaSkema(skema);
    tegas(p.sah, `${d}: skema tak sah: ${JSON.stringify(p.galat)}`);
    const berkasProps = join(akar, "templates", d, "props.json");
    if (existsSync(berkasProps)) {
      const r = terapkanSkema(skema, JSON.parse(readFileSync(berkasProps, "utf8")));
      tegas(r.sah, `${d}: props.json ditolak skemanya: ${JSON.stringify(r.galat)}`);
    }
    const kosong = terapkanSkema(skema, {});
    tegas(kosong.sah, `${d}: {} harus sah (semua kunci ber-bawaan): ${JSON.stringify(kosong.galat)}`);
  }
  // props kaya dari preset konsep (kunci lain di luar skema) tetap lolos di galeri berkat tambahan: true
  const g = JSON.parse(readFileSync(join(akar, "templates", "transisi-galeri", NAMA_BERKAS_SKEMA), "utf8"));
  tegas(terapkanSkema(g, { profil: "kurangiGerak", transisi: { antarBagian: { profil: "kurangiGerak" } } }).sah, "galeri menerima kunci tambahan");
  tegas(!terapkanSkema(g, { profil: "cepat" }).sah, "galeri menolak profil di luar daftar");
});

daftar("(b2) skemaBeradaDi: berkas pendamping di folder komposisi lokal; tidak untuk http(s)", () => {
  const d = j("ada");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), "<html></html>");
  tegas(skemaBeradaDi(join(d, "index.html")) === null, "tanpa berkas pendamping -> null");
  writeFileSync(join(d, NAMA_BERKAS_SKEMA), "{}");
  tegas(skemaBeradaDi(join(d, "index.html")) === join(d, NAMA_BERKAS_SKEMA), "berkas pendamping ditemukan");
  tegas(skemaBeradaDi(`file://${join(d, "index.html")}`) === join(d, NAMA_BERKAS_SKEMA), "URL file: ikut ditemukan");
  tegas(skemaBeradaDi("http://example.invalid/x/index.html") === null && skemaBeradaDi("https://example.invalid/") === null, "http(s) tidak mencari berkas pendamping");
});

daftar("(b3) bun run props periksa: sah (0), tak sah (2) dengan jalur, --json, --out, skema hilang, argumen salah", async () => {
  const skema = j("cli.skema.json"), ok = j("cli-ok.json"), buruk = j("cli-buruk.json"), keluar = j("sub", "cli-keluar.json");
  writeFileSync(skema, JSON.stringify(akarSkema({ judul: { jenis: "teks", bawaan: "Halo" }, n: { jenis: "angka", bawaan: 3, bulat: true } })));
  writeFileSync(ok, JSON.stringify({ n: 5 }));
  writeFileSync(buruk, JSON.stringify({ n: 2.5, juduul: "x" }));
  const a = await propsKe(["periksa", ok, "--skema", skema, "--out", keluar]);
  tegas(a.kode === 0 && /sah menurut/.test(a.out) && /1 nilai bawaan diterapkan: judul/.test(a.out), `sah: kode ${a.kode} ${a.out} ${a.err}`);
  sama(JSON.parse(readFileSync(keluar, "utf8")), { judul: "Halo", n: 5 }, "--out berisi bawaan");
  const b = await propsKe(["periksa", buruk, "--skema", skema]);
  tegas(b.kode === 2 && /n: harus bilangan bulat/.test(b.err) && /juduul: kunci tak dikenal \(maksudnya "judul"\?\)/.test(b.err), `tak sah: kode ${b.kode} ${b.err}`);
  const c = await propsKe(["periksa", buruk, "--skema", skema, "--json", "--out", j("tak-ditulis.json")]);
  const cj = JSON.parse(c.out);
  tegas(c.kode === 2 && cj.sah === false && cj.galat.map((g) => g.jalur).join() === "n,juduul" && cj.props === null, `--json tak sah: ${c.out}`);
  tegas(!existsSync(j("tak-ditulis.json")), "--out tidak menulis bila tak sah");
  const d = await propsKe(["periksa", ok, "--skema", j("tidak-ada.json")]);
  tegas(d.kode === 2 && /berkas skema tidak ditemukan/.test(d.err), `skema hilang: ${d.err}`);
  const e = await propsKe(["periksa", ok]);
  tegas(e.kode === 2 && /props\.skema\.json/.test(e.err), `tanpa --skema dan tanpa pendamping: ${e.err}`);
  const f = await propsKe(["periksa", join(akar, "templates", "contoh-dasar", "props.json")]);
  tegas(f.kode === 0, `skema pendamping templat: ${f.err}`);
  tegas((await propsKe(["bukan-subperintah"])).kode === 2 && (await propsKe(["periksa"])).kode === 2, "argumen salah -> 2");
  const sTakSah = j("cli-skema-rusak.json");
  writeFileSync(sTakSah, JSON.stringify({ skema: 1, properti: { a: { jenis: "angkaa" } } }));
  const g = await propsKe(["periksa", ok, "--skema", sTakSah]);
  tegas(g.kode === 2 && /skema props tidak sah/.test(g.err), `skema tak sah: ${g.err}`);
});

// ------------------------------------------------------- (c)-(e) render.mjs
// Komposisi mungil 160x90, 10 fps, 40 frame (2 segmen). Membaca props langsung dari ctx.props TANPA
// bawaan di kode, sehingga hasil hanya benar bila bawaan datang dari skema.
const SKEMA_UJI = {
  skema: 1,
  properti: {
    judul: { jenis: "teks", bawaan: "Halo", min: 1, maks: 20 },
    warna: { jenis: "warna", bawaan: "#ff8800" },
    lebar: { jenis: "angka", bawaan: 40, min: 10, maks: 80, bulat: true },
    tanda: { jenis: "daftar", bawaan: ["a", "b"], min: 0, maks: 3, butir: { jenis: "teks", min: 1 } },
    gaya: { jenis: "objek", bawaan: {}, properti: { tebal: { jenis: "boolean", bawaan: false } } },
  },
};
const PROPS_BAWAAN = { judul: "Halo", warna: "#ff8800", lebar: 40, tanda: ["a", "b"], gaya: { tebal: false } };
const HTML_UJI = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#123"><div id="k" style="position:absolute;top:5px;height:30px"></div>
<p id="t" style="position:absolute;left:10px;top:45px;margin:0;font:18px sans-serif;color:#fff"></p>
<script src="${runtimeJs}"></script><script>defineVideo({ width: 160, height: 90, fps: 10, durationInFrames: 40, render(f, ctx) {
const p = ctx.props, k = document.getElementById("k"), t = document.getElementById("t");
k.style.left = (f * 2) + "px"; k.style.width = p.lebar + "px"; k.style.background = p.warna;
t.textContent = p.judul + " " + p.tanda.join(",") + " " + f; t.style.fontWeight = p.gaya.tebal ? "700" : "400";
} });</script>`;

function siapkanKomposisi(nama, { skema = SKEMA_UJI } = {}) {
  const d = j(nama);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "index.html"), HTML_UJI);
  if (skema) writeFileSync(join(d, NAMA_BERKAS_SKEMA), JSON.stringify(skema));
  return join(d, "index.html");
}

// peluncur palsu: mencatat setiap eksekusi lalu gagal, sehingga "Chromium diluncurkan" bisa dihitung
let urutanPalsu = 0;
function pelunculPalsu() {
  const n = ++urutanPalsu;
  const exe = j(`chrome-palsu-${n}.sh`), tanda = j(`peluncuran-${n}.txt`);
  writeFileSync(exe, `#!/bin/sh\necho x >> "${tanda}"\nexit 1\n`);
  chmodSync(exe, 0o755);
  return { exe, tanda, jumlah: () => (existsSync(tanda) ? readFileSync(tanda, "utf8").split("\n").filter(Boolean).length : 0) };
}

daftar("(c1) props tak sah: exit 2 dengan jalur kunci, SEBELUM Chromium diluncurkan (video dan --still)", async () => {
  const k = siapkanKomposisi("c1");
  const pal = pelunculPalsu();
  const buruk = JSON.stringify({ judull: "x", lebar: "lebar", warna: "merah", tanda: ["a", 5, ""] });
  for (const tambahan of [[], ["--still", "3"]]) {
    const r = await renderKe([k, "--out", j("c1.mp4"), "--props", buruk, "--browser", pal.exe, ...tambahan]);
    tegas(r.kode === 2, `${tambahan.join(" ") || "video"}: exit ${r.kode}, seharusnya 2: ${r.err}`);
    for (const potong of ["judull: kunci tak dikenal", "lebar: harus angka", "warna: harus warna", "tanda[1]: harus teks", "tanda[2]: teks terlalu pendek"]) {
      tegas(r.err.includes(potong), `pesan memuat "${potong}": ${r.err}`);
    }
    tegas(pal.jumlah() === 0, `Chromium diluncurkan ${pal.jumlah()}x padahal props tak sah`);
    tegas(!existsSync(j("c1.mp4")), "tidak ada keluaran");
  }
  // kontrol: props sah memang mencapai peluncuran (peluncur palsu terpanggil), jadi penghitung berfungsi
  const ok = await renderKe([k, "--out", j("c1.mp4"), "--props", "{}", "--browser", pal.exe]);
  tegas(ok.kode !== 0 && ok.kode !== 2 && pal.jumlah() >= 1, `kontrol: exit ${ok.kode}, peluncuran ${pal.jumlah()}: ${ok.err}`);
  tegas(/props: skema .*props\.skema\.json dipakai \(6 nilai bawaan diterapkan: judul, warna, lebar, tanda, gaya/.test(ok.err), `ringkasan skema: ${ok.err}`);
});

daftar("(c2) skema tak sah dan --skema-props hilang: exit 2 sebelum Chromium; --skema-props mengalahkan berkas pendamping", async () => {
  const k = siapkanKomposisi("c2");
  const pal = pelunculPalsu();
  const rusak = j("c2-rusak.json");
  writeFileSync(rusak, JSON.stringify({ skema: 1, properti: { a: { jenis: "angkaa" } } }));
  const a = await renderKe([k, "--out", j("c2.mp4"), "--skema-props", rusak, "--browser", pal.exe]);
  tegas(a.kode === 2 && /skema props tidak sah/.test(a.err) && /a: jenis "angkaa" tidak dikenal/.test(a.err), `skema tak sah: ${a.kode} ${a.err}`);
  const b = await renderKe([k, "--out", j("c2.mp4"), "--skema-props", j("tidak-ada.json"), "--browser", pal.exe]);
  tegas(b.kode === 2 && /berkas skema tidak ditemukan/.test(b.err), `skema hilang: ${b.kode} ${b.err}`);
  writeFileSync(j("c2-teks.json"), "bukan json");
  const c = await renderKe([k, "--out", j("c2.mp4"), "--skema-props", j("c2-teks.json"), "--browser", pal.exe]);
  tegas(c.kode === 2 && /bukan JSON valid/.test(c.err), `skema bukan JSON: ${c.kode} ${c.err}`);
  // skema eksplisit (hanya `judul`) menggantikan berkas pendamping: kunci `lebar` kini tak dikenal
  const sempit = j("c2-sempit.json");
  writeFileSync(sempit, JSON.stringify(akarSkema({ judul: { jenis: "teks", bawaan: "x" } })));
  const d = await renderKe([k, "--out", j("c2.mp4"), "--skema-props", sempit, "--props", '{"lebar":40}', "--browser", pal.exe]);
  tegas(d.kode === 2 && /lebar: kunci tak dikenal/.test(d.err), `--skema-props mengalahkan pendamping: ${d.kode} ${d.err}`);
  tegas(pal.jumlah() === 0, `Chromium diluncurkan ${pal.jumlah()}x pada galat skema (a=${a.kode} b=${b.kode} c=${c.kode} d=${d.kode})`);
});

daftar("(d1) --still dengan bawaan skema md5 sama dengan still berprops eksplisit bernilai sama (dengan dan tanpa skema)", async () => {
  const bersekema = siapkanKomposisi("d1-skema");
  const tanpa = siapkanKomposisi("d1-tanpa", { skema: null });
  const [a, b, c, d] = [j("d1-a.png"), j("d1-b.png"), j("d1-c.png"), j("d1-d.png")];
  const hasil = await Promise.all([
    renderKe([bersekema, "--out", a, "--still", "17", "--props", "{}"]),
    renderKe([bersekema, "--out", b, "--still", "17", "--props", JSON.stringify(PROPS_BAWAAN)]),
    renderKe([tanpa, "--out", c, "--still", "17", "--props", JSON.stringify(PROPS_BAWAAN)]),
    renderKe([bersekema, "--out", d, "--still", "17", "--props", '{"judul":"Lain"}']),
  ]);
  for (const r of hasil) tegas(r.kode === 0, `still: exit ${r.kode}: ${r.err}`);
  const [ma, mb, mc, md] = [await md5Berkas(a), await md5Berkas(b), await md5Berkas(c), await md5Berkas(d)];
  tegas(ma === mb, "still bawaan skema harus identik dengan still props eksplisit (skema sama)");
  tegas(ma === mc, "still bawaan skema harus identik dengan still tanpa skema berprops eksplisit");
  tegas(ma !== md, "kontrol: props berbeda menghasilkan still berbeda");
  tegas(/props: skema .* dipakai \(6 nilai bawaan diterapkan/.test(hasil[0].err), `still: ringkasan skema: ${hasil[0].err}`);
  tegas(/props: skema .* dipakai \(tanpa nilai bawaan yang diterapkan\)/.test(hasil[1].err), `still eksplisit penuh: ${hasil[1].err}`);
  tegas(!/props: skema/.test(hasil[2].err), `tanpa skema tidak boleh ada pesan skema: ${hasil[2].err}`);
});

daftar("(d2) MP4 tanpa skema byte-identik dengan MP4 ber-skema yang bawaannya sama; tanpa skema keluaran CLI tanpa pesan skema", async () => {
  const bersekema = siapkanKomposisi("d2-skema");
  const tanpa = siapkanKomposisi("d2-tanpa", { skema: null });
  const [a, b] = [j("d2-skema.mp4"), j("d2-tanpa.mp4")];
  const [ra, rb] = await Promise.all([
    renderKe([bersekema, "--out", a, "--paralel", "1", "--props", "{}"]),
    renderKe([tanpa, "--out", b, "--paralel", "1", "--props", JSON.stringify(PROPS_BAWAAN)]),
  ]);
  tegas(ra.kode === 0 && rb.kode === 0, `render: ${ra.err} ${rb.err}`);
  tegas((await md5Berkas(a)) === (await md5Berkas(b)), "MP4 ber-skema (props {} + bawaan) harus byte-identik dengan MP4 tanpa skema berprops eksplisit sama");
  tegas(!/skema|props:/.test(rb.err), `tanpa skema, stderr tidak memuat apa pun tentang skema/props: ${rb.err}`);
});

daftar("(e) kunci cache segmen memakai props SETELAH bawaan: bawaan = eksplisit setara (urutan kunci beda) hit; nilai lain miss", async () => {
  const k = siapkanKomposisi("e");
  const cache = j("e-cache");
  const jalan = async (nama, props) => {
    const r = await renderKe([k, "--out", j(`e-${nama}.mp4`), "--props", props, "--cache-segmen", "--cache-dir", cache, "--paralel", "1"]);
    tegas(r.kode === 0, `${nama}: exit ${r.kode}: ${r.err}`);
    const m = /cache segmen: (\d+) hit, (\d+) render/.exec(r.err);
    tegas(m, `${nama}: laporan cache tidak ada: ${r.err}`);
    return { hit: Number(m[1]), render: Number(m[2]) };
  };
  const a = await jalan("bawaan", "{}");
  tegas(a.hit === 0 && a.render === 2, `render pertama harus miss semua: ${JSON.stringify(a)}`);
  const terbalik = JSON.stringify({ gaya: { tebal: false }, tanda: ["a", "b"], lebar: 40, warna: "#ff8800", judul: "Halo" });
  const b = await jalan("eksplisit", terbalik);
  tegas(b.hit === 2 && b.render === 0, `props eksplisit setara (urutan kunci terbalik) harus hit semua: ${JSON.stringify(b)}`);
  const c = await jalan("parsial", '{"judul":"Halo"}');
  tegas(c.hit === 2 && c.render === 0, `props parsial yang setelah bawaan sama harus hit: ${JSON.stringify(c)}`);
  const d = await jalan("lain", '{"judul":"Lain"}');
  tegas(d.hit === 0 && d.render === 2, `nilai props berbeda harus miss: ${JSON.stringify(d)}`);
  tegas((await md5Berkas(j("e-bawaan.mp4"))) === (await md5Berkas(j("e-eksplisit.mp4"))), "MP4 dari cache hit harus byte-identik");
});

// ----------------------------------------------------------------- jalankan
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
