#!/usr/bin/env bun
/**
 * uji-render-massal.mjs — uji render massal (render-massal.mjs, KP-129):
 *   (a) tiga butir menghasilkan tiga MP4 yang masing-masing byte-identik dengan render.mjs langsung pada
 *       props yang sama; manifest berurut id, tanpa waktu, dengan sha256 yang cocok dengan berkas;
 *   (b) satu butir tidak sah menurut skema (juga bentuk salah) -> kode keluar 2 dengan jalur butir[i].kunci,
 *       tanpa MP4 dan tanpa manifest, sebelum subproses render mana pun berjalan;
 *   (c) id ganda (tanpa membedakan huruf besar-kecil), id tak aman (../, /, kosong, titik di akhir, manifest)
 *       dan kunci tak dikenal ditolak; daftar kosong dan argumen salah keluar 2;
 *   (d) --lanjut: MP4 yang ada dan cocok manifest tidak dirender ulang (mtime tetap), yang hilang atau
 *       rusak dirender ulang, props berubah membatalkan butirnya;
 *   (e) manifest identik byte pada dua jalan di folder berbeda dan untuk urutan masukan terbalik, JSONL
 *       setara larik JSON, --serentak 2 menghasilkan berkas identik;
 *   (f) butir yang gagal render: kode keluar 1, butir lain tetap jadi, manifest memuat status gagal, tanpa
 *       berkas sementara; --lanjut merender ulang butir gagal.
 * Komposisi mungil (160x90, 10 fps, 20 frame), tanpa jaringan dan tanpa dependensi tambahan.
 *
 *   bun scripts/uji-render-massal.mjs
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { kanonik, periksaDaftar, susunManifest, uraiDaftar } from "./render-massal.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const massalCli = join(akar, "scripts", "render-massal.mjs");
const renderCli = join(akar, "scripts", "render.mjs");
const runtimeJs = join(akar, "scripts", "runtime.js");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-massal-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const massal = (args) => jalankan(["bun", massalCli, ...args]);
const sha = async (f) => new Bun.CryptoHasher("sha256").update(await Bun.file(f).bytes()).digest("hex");
const baca = (f) => readFileSync(f, "utf8");

const SKEMA = {
  skema: 1,
  properti: {
    judul: { jenis: "teks", bawaan: "Halo", min: 1, maks: 12 },
    lebar: { jenis: "angka", bawaan: 40, min: 10, maks: 80, bulat: true },
    gagal: { jenis: "boolean", bawaan: false },
  },
};
const HTML = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#123"><div id="k" style="position:absolute;top:5px;height:30px;background:#f80"></div>
<p id="t" style="position:absolute;left:10px;top:45px;margin:0;font:18px sans-serif;color:#fff"></p>
<script src="${runtimeJs}"></script><script>defineVideo({ width: 160, height: 90, fps: 10, durationInFrames: 20, render(f, ctx) {
const p = ctx.props; if (p.gagal && f === 7) throw new Error("uji: butir sengaja gagal");
document.getElementById("k").style.left = (f * 2) + "px"; document.getElementById("k").style.width = p.lebar + "px";
document.getElementById("t").textContent = p.judul + " " + f;
} });</script>`;
mkdirSync(j("komp"), { recursive: true });
const komposisi = j("komp", "index.html");
writeFileSync(komposisi, HTML);
writeFileSync(j("komp", "props.skema.json"), JSON.stringify(SKEMA));

const TIGA = [
  { id: "c-satu", props: { judul: "Satu", lebar: 20 } },
  { id: "a-dua", props: { judul: "Dua" } },
  { id: "b-tiga", props: { lebar: 60 } },
];
const tulisDaftar = (nama, nilai) => {
  const f = j(nama);
  writeFileSync(f, typeof nilai === "string" ? nilai : JSON.stringify(nilai));
  return f;
};
const mp4 = (d) => (existsSync(d) ? readdirSync(d).filter((x) => x.endsWith(".mp4")) : []);
const manifestDi = (d) => JSON.parse(baca(join(d, "manifest.json")));

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

daftar("(a) tiga butir: MP4 byte-identik dengan render.mjs langsung, manifest berurut id dan sha256 cocok", async () => {
  const d = j("a");
  const r = await massal([komposisi, "--daftar", tulisDaftar("a.json", TIGA), "--out-dir", d]);
  tegas(r.kode === 0, `kode ${r.kode}: ${r.err}`);
  tegas(mp4(d).sort().join() === "a-dua.mp4,b-tiga.mp4,c-satu.mp4", `berkas: ${readdirSync(d)}`);
  tegas(readdirSync(d).length === 4, `hanya tiga MP4 dan manifest, tanpa sisa sementara: ${readdirSync(d)}`);
  for (const b of TIGA) {
    const langsung = j(`langsung-${b.id}.mp4`);
    const x = await jalankan(["bun", renderCli, komposisi, "--out", langsung, "--props", JSON.stringify(b.props)]);
    tegas(x.kode === 0, `render langsung ${b.id}: ${x.err}`);
    tegas((await sha(langsung)) === (await sha(join(d, `${b.id}.mp4`))), `${b.id}: MP4 massal tidak byte-identik dengan render.mjs langsung`);
  }
  const m = manifestDi(d);
  tegas(m.versi === 1 && m.butir.map((x) => x.id).join() === "a-dua,b-tiga,c-satu", `urutan manifest: ${JSON.stringify(m)}`);
  for (const x of m.butir) {
    tegas(x.berkas === `${x.id}.mp4` && x.status === "selesai" && x.sha256 === (await sha(join(d, x.berkas))), `entri ${x.id}: ${JSON.stringify(x)}`);
    tegas(/^[0-9a-f]{64}$/.test(x.kunci), `kunci ${x.id}`);
  }
  tegas(!/\d{4}-\d\d-\d\dT|"waktu"|"tanggal"/.test(baca(join(d, "manifest.json"))), "manifest tidak boleh memuat waktu");
});

daftar("(b) butir tidak sah: kode 2 dengan jalur butir[i].kunci, tanpa MP4 dan tanpa manifest", async () => {
  const d = j("b");
  const buruk = [{ id: "ok", props: { judul: "Halo" } }, { id: "salah", props: { judul: "", lebar: 5, kunci_asing: 1 } }, 7];
  const r = await massal([komposisi, "--daftar", tulisDaftar("b.json", buruk), "--out-dir", d]);
  tegas(r.kode === 2, `kode ${r.kode}`);
  tegas(/butir\[1\]\.judul: /.test(r.err) && /butir\[1\]\.lebar: /.test(r.err) && /butir\[1\]\.kunci_asing: /.test(r.err) && /butir\[2\]: harus objek/.test(r.err), `jalur: ${r.err}`);
  tegas(!/butir\[0\]/.test(r.err), "butir sah tidak boleh disebut galat");
  tegas(!existsSync(d), "tidak ada folder keluaran, MP4, atau manifest bila ada butir tidak sah");
  const t = await massal([komposisi, "--daftar", tulisDaftar("b2.json", [{ id: "x", props: { judul: 5 } }]), "--out-dir", d]);
  tegas(t.kode === 2 && /butir\[0\]\.judul: .*harus teks/.test(t.err), `jenis salah: ${t.err}`);
  const s = await massal([komposisi, "--daftar", tulisDaftar("b3.json", [{ id: "x", props: {} }]), "--skema-props", j("tidak-ada.json"), "--out-dir", d]);
  tegas(s.kode === 2 && !existsSync(d), `skema hilang: ${s.err}`);
});

daftar("(c) id ganda atau tidak aman, kunci tak dikenal, daftar kosong, argumen salah: kode 2 tanpa berkas", async () => {
  const d = j("c");
  const kasus = [
    [[{ id: "a", props: {} }, { id: "A", props: {} }], /butir\[1\]\.id: .*ganda/],
    [[{ id: "../lolos", props: {} }], /butir\[0\]\.id: .*tidak aman/],
    [[{ id: "a/b", props: {} }], /butir\[0\]\.id: .*tidak aman/],
    [[{ id: "", props: {} }], /butir\[0\]\.id: .*tidak aman/],
    [[{ id: "akhir.", props: {} }], /butir\[0\]\.id: .*tidak aman/],
    [[{ id: "manifest", props: {} }], /butir\[0\]\.id: .*tidak aman/],
    [[{ id: 5, props: {} }], /butir\[0\]\.id: harus teks/],
    [[{ id: "x", props: {}, tambahan: 1 }], /butir\[0\]\.tambahan: kunci tak dikenal/],
    [[{ id: "x" }], /butir\[0\]\.props: harus objek/],
    [[], /daftar kosong/],
  ];
  for (const [isi, pola] of kasus) {
    const r = await massal([komposisi, "--daftar", tulisDaftar("c.json", isi), "--out-dir", d]);
    tegas(r.kode === 2 && pola.test(r.err), `${JSON.stringify(isi)} -> ${r.kode} ${r.err}`);
    tegas(!existsSync(d), `folder keluaran tidak boleh dibuat untuk ${JSON.stringify(isi)}`);
  }
  const bukanLarik = await massal([komposisi, "--daftar", tulisDaftar("c2.json", { id: "x" }), "--out-dir", d]);
  tegas(bukanLarik.kode === 2 && /harus larik/.test(bukanLarik.err), bukanLarik.err);
  const rusak = await massal([komposisi, "--daftar", tulisDaftar("c3.json", "{bukan json"), "--out-dir", d]);
  tegas(rusak.kode === 2 && /bukan JSON valid/.test(rusak.err), rusak.err);
  const ok = tulisDaftar("c4.json", TIGA);
  for (const args of [[], [komposisi, "--out-dir", d], [komposisi, "--daftar", ok], [komposisi, "--daftar", ok, "--out-dir", d, "--serentak", "0"], [komposisi, "--daftar", ok, "--out-dir", d, "--crf", "99"], [komposisi, "--daftar", j("tidak-ada.json"), "--out-dir", d], [j("tidak-ada.html"), "--daftar", ok, "--out-dir", d]]) {
    const r = await massal(args);
    tegas(r.kode === 2, `argumen ${JSON.stringify(args)} harus kode 2, dapat ${r.kode}`);
  }
  tegas(!existsSync(d), "tidak ada folder keluaran");
});

daftar("(d) --lanjut: yang cocok manifest dilewati (mtime tetap), yang hilang, rusak, atau berubah props dirender ulang", async () => {
  const d = j("d");
  const f = tulisDaftar("d.json", TIGA);
  tegas((await massal([komposisi, "--daftar", f, "--out-dir", d])).kode === 0, "render awal");
  const mt = (id) => statSync(join(d, `${id}.mp4`)).mtimeMs;
  const awal = { "a-dua": mt("a-dua"), "b-tiga": mt("b-tiga"), "c-satu": mt("c-satu") };
  const manifestAwal = baca(join(d, "manifest.json"));
  const hashAsli = await sha(join(d, "b-tiga.mp4"));
  await Bun.sleep(30);
  const utuh = await massal([komposisi, "--daftar", f, "--out-dir", d, "--lanjut"]);
  tegas(utuh.kode === 0 && (utuh.err.match(/\[lewati\]/g) ?? []).length === 3, `semua dilewati: ${utuh.err}`);
  tegas(["a-dua", "b-tiga", "c-satu"].every((id) => mt(id) === awal[id]) && baca(join(d, "manifest.json")) === manifestAwal, "berkas dan manifest tidak berubah");
  rmSync(join(d, "a-dua.mp4"));
  writeFileSync(join(d, "b-tiga.mp4"), "rusak");
  await Bun.sleep(30);
  const sebagian = await massal([komposisi, "--daftar", f, "--out-dir", d, "--lanjut"]);
  tegas(sebagian.kode === 0 && (sebagian.err.match(/\[lewati\]/g) ?? []).length === 1 && /\[lewati\] c-satu/.test(sebagian.err), `hanya c-satu dilewati: ${sebagian.err}`);
  tegas(mt("c-satu") === awal["c-satu"], "c-satu tidak dirender ulang");
  tegas((await sha(join(d, "b-tiga.mp4"))) === hashAsli && baca(join(d, "manifest.json")) === manifestAwal, "butir rusak dan hilang pulih identik dengan semula");
  const ubah = TIGA.map((b) => (b.id === "c-satu" ? { ...b, props: { judul: "Lain", lebar: 20 } } : b));
  const berubah = await massal([komposisi, "--daftar", tulisDaftar("d2.json", ubah), "--out-dir", d, "--lanjut"]);
  tegas(berubah.kode === 0 && (berubah.err.match(/\[lewati\]/g) ?? []).length === 2 && !/\[lewati\] c-satu/.test(berubah.err), `props berubah: ${berubah.err}`);
  tegas((await sha(join(d, "c-satu.mp4"))) !== manifestDi(d).butir.find((x) => x.id === "a-dua").sha256 && manifestDi(d).butir.find((x) => x.id === "c-satu").sha256 === (await sha(join(d, "c-satu.mp4"))), "manifest mengikuti MP4 baru");
  tegas(baca(join(d, "manifest.json")) !== manifestAwal, "kunci c-satu berubah di manifest");
});

daftar("(e) manifest identik antar-jalan dan urutan masukan terbalik; JSONL setara; --serentak 2 identik; pembantu murni", async () => {
  const a = j("e1"), b = j("e2"), c = j("e3");
  tegas((await massal([komposisi, "--daftar", tulisDaftar("e1.json", TIGA), "--out-dir", a])).kode === 0, "jalan 1");
  const jsonl = `${[...TIGA].reverse().map((x) => JSON.stringify(x)).join("\n")}\n\n`;
  tegas((await massal([komposisi, "--daftar", tulisDaftar("e2.jsonl", jsonl), "--out-dir", b, "--serentak", "2"])).kode === 0, "jalan 2 (JSONL terbalik, serentak 2)");
  tegas(baca(join(a, "manifest.json")) === baca(join(b, "manifest.json")), "manifest harus identik");
  for (const id of ["a-dua", "b-tiga", "c-satu"]) tegas((await sha(join(a, `${id}.mp4`))) === (await sha(join(b, `${id}.mp4`))), `${id} identik antar jalan`);
  const r = await massal([komposisi, "--daftar", tulisDaftar("e3.json", "[]"), "--out-dir", c]);
  tegas(r.kode === 2, "daftar kosong");
  // pembantu murni
  tegas(kanonik({ b: 1, a: [2, { d: 1, c: 2 }] }) === kanonik({ a: [2, { c: 2, d: 1 }], b: 1 }), "kanonik tak bergantung urutan kunci");
  tegas(JSON.stringify(uraiDaftar('{"id":"x","props":{}}\n', true)) === '[{"id":"x","props":{}}]', "uraiDaftar JSONL");
  const p = periksaDaftar([{ id: "x", props: { judul: "ok" } }], SKEMA, "s.json");
  tegas(p.galat.length === 0 && p.butir[0].props.lebar === 40 && p.butir[0].asli.lebar === undefined, "bawaan diterapkan pada props akhir, masukan asli utuh");
  const m = susunManifest([{ id: "b", kunci: "k", status: "selesai", sha256: "h" }, { id: "a", kunci: "k", status: "gagal" }]);
  tegas(JSON.parse(m).butir.map((x) => x.id).join() === "a,b" && JSON.parse(m).butir[0].sha256 === null, "susunManifest urut id");
});

daftar("(f) butir gagal render: kode 1, butir lain jadi, manifest berstatus gagal, tanpa sisa; --lanjut mengulang yang gagal", async () => {
  const d = j("f");
  const isi = [{ id: "baik", props: { judul: "Baik" } }, { id: "rusak", props: { gagal: true } }];
  const r = await massal([komposisi, "--daftar", tulisDaftar("f.json", isi), "--out-dir", d]);
  tegas(r.kode === 1, `kode ${r.kode}: ${r.err}`);
  tegas(/rusak: GAGAL/.test(r.err) && /baik: selesai/.test(r.err), `laporan per butir: ${r.err}`);
  tegas(readdirSync(d).sort().join() === "baik.mp4,manifest.json", `tanpa sisa sementara atau MP4 rusak: ${readdirSync(d)}`);
  const m = manifestDi(d);
  tegas(m.butir.find((x) => x.id === "baik").status === "selesai" && m.butir.find((x) => x.id === "rusak").status === "gagal" && m.butir.find((x) => x.id === "rusak").sha256 === null, JSON.stringify(m));
  const lagi = await massal([komposisi, "--daftar", tulisDaftar("f2.json", isi), "--out-dir", d, "--lanjut"]);
  tegas(lagi.kode === 1 && /\[lewati\] baik/.test(lagi.err) && /rusak: GAGAL/.test(lagi.err), `lanjut: ${lagi.err}`);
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
