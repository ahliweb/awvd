#!/usr/bin/env bun
/**
 * uji-konsep-artefak.mjs — uji artefak perlakuan dan lembar fakta (scripts/konsep-artefak.mjs, subperintah
 * `perlakuan` dan `fakta` di scripts/konsep.mjs). Tanpa jaringan, tanpa dependensi tambahan.
 * Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-konsep-artefak.mjs
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buatBrief, muatData } from "./konsep.mjs";
import {
  buatKerangkaPerlakuan, cocokkanNaskah, ekstrakAngka, ekstrakAngkaKata, normalisasiAngka, periksaFakta,
  periksaPerlakuan, rujukanGayaSah,
} from "./konsep-artefak.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const contoh = join(akar, "templates", "konsep-contoh");
const cli = join(akar, "scripts", "konsep.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-konsep-artefak-"));
const data = muatData();

const tegas = (kondisi, pesan) => { if (!kondisi) throw new Error(pesan); };
const klon = (x) => JSON.parse(JSON.stringify(x));
const baca = (f) => readFileSync(f, "utf8");
const bacaJson = (f) => JSON.parse(baca(f));
const ada = (daftar, re) => daftar.some((x) => re.test(x));
async function jalankan(...a) {
  const p = Bun.spawn(["bun", cli, ...a], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const konsep = bacaJson(join(contoh, "konsep.json"));
const perlakuan = () => klon(bacaJson(join(contoh, "perlakuan.json")));
const fakta = () => klon(bacaJson(join(contoh, "fakta.json")));
const naskah = () => klon(bacaJson(join(contoh, "naskah.json")));

const uji = [];
const u = (nama, fn) => uji.push([nama, fn]);

// ------------------------------------------------------------------ perlakuan
u("perlakuan contoh lolos tanpa galat dan peringatan", () => {
  const r = periksaPerlakuan(data, konsep, perlakuan());
  tegas(r.galat.length === 0 && r.peringatan.length === 0, `galat: ${r.galat.join("; ")} peringatan: ${r.peringatan.join("; ")}`);
  tegas(r.totalDetik === 150, `total ${r.totalDetik}`);
});

u("total durasi yang tidak cocok dengan durasiTarget gagal; selisih dalam toleransi lolos", () => {
  const p = perlakuan();
  p.bidikan[0].durasiDetik = 30; // total 140 s dari 150 s
  tegas(ada(periksaPerlakuan(data, konsep, p).galat, /total durasi 140 s tidak cocok dengan durasiTarget 150 s/), "selisih 10 s harus gagal");
  const q = perlakuan();
  q.bidikan[0].durasiDetik = 42; // total 152 s, toleransi 3 s
  tegas(periksaPerlakuan(data, konsep, q).galat.length === 0, "selisih 2 s harus lolos (toleransi 2% = 3 s)");
});

u("durasiFrame memakai fps perlakuan atau preset; tepat satu dari detik atau frame", () => {
  const p = perlakuan();
  p.fps = 30;
  p.bidikan[0] = { ...p.bidikan[0], durasiDetik: undefined, durasiFrame: 1200 }; // 40 s
  tegas(periksaPerlakuan(data, konsep, p).galat.length === 0, "durasiFrame 1200 pada 30 fps = 40 s harus lolos");
  p.bidikan[1].durasiFrame = 10;
  tegas(ada(periksaPerlakuan(data, konsep, p).galat, /bidikan\[1\]: tepat satu dari durasiDetik/), "detik dan frame sekaligus harus gagal");
});

u("bidikan tanpa alasan gagal; kunci, id, framing, dan kamera tak sah gagal", () => {
  const p = perlakuan();
  p.bidikan[1].alasan = "  ";
  tegas(ada(periksaPerlakuan(data, konsep, p).galat, /bidikan\[1\]\.alasan: tiap bidikan wajib beralasan/), "alasan kosong harus gagal");
  const q = perlakuan();
  q.bidikan[0].framing = "miring";
  q.bidikan[1].kamera = "terbang";
  q.bidikan[2].id = q.bidikan[0].id;
  q.bidikan[3].rahasia = 1;
  const g = periksaPerlakuan(data, konsep, q).galat;
  for (const re of [/bidikan\[0\]\.framing/, /bidikan\[1\]\.kamera/, /bidikan\[2\]\.id: .* ganda/, /bidikan\[3\]\.rahasia: kunci tidak dikenal/]) tegas(ada(g, re), `galat ${re} tidak ada: ${g.join("; ")}`);
});

u("teks layar yang melebihi cps profil konsep gagal (durasiBaca runtime)", () => {
  const p = perlakuan();
    p.bidikan[0].teksLayar = "Teks layar yang cukup panjang untuk dibaca"; // 41 karakter = 2,4 s pada 17 cps
  p.bidikan[0].durasiDetik = 2;
  p.bidikan[1].durasiDetik = 98; // total tetap 150
  const r = periksaPerlakuan(data, konsep, p);
  tegas(ada(r.galat, /bidikan\[0\]\.teksLayar: .* s baca pada 17 cps melebihi durasi bidikan 2 s/), `harus gagal: ${r.galat.join("; ")}`);
  // profil lowVision/anak memperketat cps: teks yang pas pada 17 cps bisa gagal pada 13 cps
  const k = klon(konsep);
  k.audiens.profil = ["anak"];
  const q = perlakuan();
  q.bidikan[0].teksLayar = "A".repeat(60);
  q.bidikan[0].durasiDetik = 4; // 60/17 = 3,53 s lolos pada 17 cps; 60/13 = 4,62 s gagal pada 13 cps
  q.bidikan[1].durasiDetik = 96;
  tegas(!ada(periksaPerlakuan(data, konsep, q).galat, /teksLayar/), "17 cps harus lolos");
  tegas(ada(periksaPerlakuan(data, k, q).galat, /teksLayar: .* pada 13 cps/), "profil anak (13 cps) harus gagal");
});

u("tanpa bidikan jeda hanya peringatan", () => {
  const p = perlakuan();
  p.bidikan[2].jeda = false;
  const r = periksaPerlakuan(data, konsep, p);
  tegas(r.galat.length === 0 && ada(r.peringatan, /tidak ada bidikan jeda/), `${r.galat.join("; ")} / ${r.peringatan.join("; ")}`);
});

u("struktur: minimal dua kandidat, terpilih dan alasan wajib; konsepId harus sama", () => {
  const p = perlakuan();
  p.struktur.kandidat.pop();
  p.struktur.terpilih = "tidak-ada";
  p.struktur.alasan = "";
  p.konsepId = "lain";
  const g = periksaPerlakuan(data, konsep, p).galat;
  for (const re of [/minimal dua kandidat/, /struktur\.terpilih/, /struktur\.alasan/, /konsepId/]) tegas(ada(g, re), `galat ${re} tidak ada: ${g.join("; ")}`);
});

u("isyarat, suara, dan gaya divalidasi bentuknya; rujukan gaya hanya dicek format", () => {
  tegas(rujukanGayaSah("bersih-datar") && rujukanGayaSah("proyek/gaya-visual.json") && rujukanGayaSah("gaya-visual.json"), "format sah harus diterima");
  tegas(!rujukanGayaSah("../gaya-visual.json") && !rujukanGayaSah("lain.json") && !rujukanGayaSah("Gaya Besar") && !rujukanGayaSah(""), "format tak sah harus ditolak");
  const p = perlakuan();
  p.isyarat[0].detik = 999;
  p.suara.musik = 5;
  p.gaya = "../gaya-visual.json";
  const g = periksaPerlakuan(data, konsep, p).galat;
  for (const re of [/isyarat\[0\]\.detik: .* melewati total durasi/, /suara\.musik/, /gaya: id/]) tegas(ada(g, re), `galat ${re} tidak ada: ${g.join("; ")}`);
});

u("kerangka perlakuan: durasi sama dengan target, semua isian [isi] ditolak sampai diisi, deterministik", () => {
  const k = buatKerangkaPerlakuan(konsep);
  tegas(JSON.stringify(k) === JSON.stringify(buatKerangkaPerlakuan(konsep)), "kerangka tidak deterministik");
  const total = k.bidikan.reduce((s, b) => s + b.durasiDetik, 0);
  tegas(Math.abs(total - konsep.durasiTarget) < 1e-9, `total kerangka ${total}`);
  const r = periksaPerlakuan(data, konsep, k);
  tegas(ada(r.galat, /logline: wajib diisi|belum terisi/) && ada(r.galat, /bidikan\[0\]\.alasan: belum terisi/), `kerangka harus gagal: ${r.galat.join("; ")}`);
  tegas(!ada(r.galat, /total durasi/), "kerangka tidak boleh gagal pada durasi");
});

u("perlakuan menolak data pribadi", () => {
  const p = perlakuan();
  p.suara.narasi = "hubungi budi@contoh.example";
  tegas(ada(periksaPerlakuan(data, konsep, p).galat, /suara\.narasi: tampak memuat surel/), "surel harus ditolak");
});

// ------------------------------------------------------------------ fakta
u("fakta contoh lolos; perlu-cek tanpa sumber hanya peringatan", () => {
  const r = periksaFakta(fakta());
  tegas(r.galat.length === 0 && r.peringatan.length === 1, `${r.galat.join("; ")} / ${r.peringatan.join("; ")}`);
});

u("fakta terverifikasi tanpa sumber atau tanpa diaksesPada gagal", () => {
  const f = fakta();
  f[0].sumber = [];
  tegas(ada(periksaFakta(f).galat, /\[0\]: entri terverifikasi wajib punya sumber/), "tanpa sumber harus gagal");
  const g = fakta();
  delete g[0].sumber[0].diaksesPada;
  tegas(ada(periksaFakta(g).galat, /\[0\]\.sumber\[0\]\.diaksesPada: wajib/), "tanpa diaksesPada harus gagal");
  const h = fakta();
  h[0].sumber[0].diaksesPada = "2026-02-30";
  tegas(ada(periksaFakta(h).galat, /diaksesPada: harus tanggal YYYY-MM-DD/), "tanggal tak sah harus gagal");
});

u("fakta: id ganda, status, url, kunci tak dikenal, data pribadi, dan isian [isi] ditolak", () => {
  const f = fakta();
  f[1].id = f[0].id;
  f[1].status = "mungkin";
  f[0].sumber[0].url = "ftp://x";
  f[2].tambahan = true;
  f[2].catatan = "kontak 0812-3456-7890";
  f[2].klaim = "[isi]";
  const g = periksaFakta(f).galat;
  for (const re of [/\[1\]\.id: .* ganda/, /\[1\]\.status/, /url: harus berbentuk http/, /\[2\]\.tambahan: kunci tidak dikenal/, /nomor telepon/, /\[2\]\.klaim: belum terisi/]) tegas(ada(g, re), `galat ${re} tidak ada: ${g.join("; ")}`);
  tegas(ada(periksaFakta({}).galat, /harus array/), "bukan array harus gagal");
});

// ------------------------------------------------------------------ angka Indonesia
u("normalisasi angka format Indonesia", () => {
  const kasus = [["1.234,5", 1234.5], ["1.234.567", 1234567], ["45", 45], ["3,5", 3.5], ["3.5", 3.5], ["5.000", 5000], ["0,25", 0.25], ["1.2345", 1.2345]];
  for (const [teks, nilai] of kasus) tegas(normalisasiAngka(teks) === nilai, `${teks} -> ${normalisasiAngka(teks)}, harusnya ${nilai}`);
  tegas(normalisasiAngka("abc") === null && normalisasiAngka("1.2.3") === null, "bukan angka harus null");
});

u("ekstrak angka: persen, rupiah, ribuan, dan yang dilewati", () => {
  const e = (t) => ekstrakAngka(t).map((x) => `${x.nilai}${x.satuan ? ":" + x.satuan : ""}`);
  const sama = (t, h) => tegas(JSON.stringify(e(t)) === JSON.stringify(h), `${t} -> ${JSON.stringify(e(t))}, harusnya ${JSON.stringify(h)}`);
  sama("Naik 45% dari 1.234,5 unit.", ["45:persen", "1234.5"]);
  sama("Harganya Rp5.000 per buah, atau Rp 12.500.", ["5000:rupiah", "12500:rupiah"]);
  sama("Sebanyak 12 persen warga.", ["12:persen"]);
  sama("Tanggal 06-12-2026 pukul 10:30.", []); // tanggal dan jam dilewati
  sama("Kode G1 dan COVID-19 bukan angka.", []);
  sama("Rentang 5-10 hari dilewati.", []);
  sama("Selesai di 5.000.", ["5000"]);
});

u("ekstrak angka kata dari bacaan: hanya bilangan bertanda", () => {
  const e = (t) => ekstrakAngkaKata(t).map((x) => `${x.nilai}${x.satuan ? ":" + x.satuan : ""}`);
  const sama = (t, h) => tegas(JSON.stringify(e(t)) === JSON.stringify(h), `${t} -> ${JSON.stringify(e(t))}, harusnya ${JSON.stringify(h)}`);
  sama("sembilan puluh persen peserta", ["90:persen"]);
  sama("lima ribu rupiah", ["5000:rupiah"]);
  sama("seratus dua puluh tiga", ["123"]);
  sama("tiga koma lima persen", ["3.5:persen"]);
  sama("dua belas dan sebelas", ["12", "11"]);
  sama("satu juta dua ratus ribu", ["1200000"]);
  sama("satu wadah dan dua langkah", []); // kata bilangan tunggal tanpa penanda dilewati
});

// ------------------------------------------------------------------ pencocokan naskah
u("angka naskah tanpa entri memberi peringatan; cocok terverifikasi aman", () => {
  const r = cocokkanNaskah(fakta(), naskah());
  tegas(r.galat.length === 0, `galat: ${r.galat.join("; ")}`);
  tegas(r.peringatan.length === 1 && /adegan\[a2\]\.kalimat\[0\]: angka "12" tidak punya entri fakta/.test(r.peringatan[0]), r.peringatan.join("; "));
  tegas(r.jumlahAngka === 3, `jumlahAngka ${r.jumlahAngka}`); // 45, 90% (bacaan sama, tidak dihitung ganda), 12
});

u("angka yang cocok dengan entri perlu-cek atau ditolak memberi galat", () => {
  const n = { adegan: [{ id: "x", kalimat: ["Ada 3 bidang wajib.", "Waktunya 45 detik."] }] };
  const r = cocokkanNaskah(fakta(), n); // 3 = jumlah-bidang (perlu-cek)
  tegas(r.galat.length === 1 && /kalimat\[0\]: angka "3" hanya cocok dengan entri perlu-cek \(jumlah-bidang\)/.test(r.galat[0]), r.galat.join("; "));
  const f = fakta();
  f[0].status = "ditolak";
  const s = cocokkanNaskah(f, n);
  tegas(ada(s.galat, /angka "45" cocok dengan entri ditolak \(waktu-tambah-tautan\)/), s.galat.join("; "));
});

u("satuan dibandingkan bila keduanya diketahui; angka dari bacaan ikut dicocokkan", () => {
  const f = fakta();
  const n = { adegan: [{ id: "x", kalimat: [
    "Sebanyak 45% setuju.", // 45 persen vs entri 45 detik (satuan teks bebas, bukan persen): satuan fakta null -> cocok
    { teks: "Hasilnya baik.", bacaan: "sembilan puluh persen peserta berhasil" },
  ] }] };
  const r = cocokkanNaskah(f, n);
  tegas(r.galat.length === 0 && r.peringatan.length === 0, `${r.galat.join("; ")} / ${r.peringatan.join("; ")}`);
  const g = fakta();
  g[1].nilai = "Rp90";
  const s = cocokkanNaskah(g, { adegan: [{ id: "x", kalimat: ["Kenaikan 90% tercatat."] }] });
  tegas(s.peringatan.length === 1 && /angka "90%" tidak punya entri/.test(s.peringatan[0]), `satuan beda harus tak cocok: ${s.peringatan.join("; ")}`);
});

u("bentuk naskah tak sah dilaporkan sebagai galat", () => {
  tegas(ada(cocokkanNaskah(fakta(), {}).galat, /daftar adegan/), "tanpa adegan harus galat");
  tegas(ada(cocokkanNaskah(fakta(), { adegan: [{ id: "x", kalimat: [5] }] }).galat, /harus teks atau objek dengan teks/), "kalimat bukan teks harus galat");
});

// ------------------------------------------------------------------ CLI dan integrasi dengan konsep
u("perlakuan baru dan brief: keluaran byte-identik pada dua kali jalan", async () => {
  const a = join(tmp, "a.json");
  const b = join(tmp, "b.json");
  tegas((await jalankan("perlakuan", "baru", join(contoh, "konsep.json"), "--out", a)).kode === 0, "perlakuan baru gagal");
  tegas((await jalankan("perlakuan", "baru", join(contoh, "konsep.json"), "--out", b)).kode === 0, "perlakuan baru gagal");
  tegas(baca(a) === baca(b), "perlakuan baru tidak byte-identik");
  tegas((await jalankan("perlakuan", "baru", join(contoh, "konsep.json"), "--out", a)).kode === 2, "menimpa tanpa --timpa harus exit 2");
  const r = await jalankan("perlakuan", "periksa", a, "--konsep", join(contoh, "konsep.json"));
  tegas(r.kode === 2 && /belum terisi/.test(r.out), "kerangka harus gagal periksa");
  // konsep dengan rujukan: brief memuat ringkasan perlakuan, identik dua kali
  const dir = join(tmp, "proyek");
  Bun.spawnSync(["mkdir", "-p", dir]);
  for (const f of ["perlakuan.json", "fakta.json", "naskah.json"]) copyFileSync(join(contoh, f), join(dir, f));
  const k = klon(konsep);
  k.perlakuan = "perlakuan.json";
  k.fakta = "fakta.json";
  writeFileSync(join(dir, "konsep.json"), JSON.stringify(k, null, 2) + "\n");
  const b1 = await jalankan("brief", join(dir, "konsep.json"));
  const b2 = await jalankan("brief", join(dir, "konsep.json"));
  tegas(b1.kode === 0 && b1.out === b2.out, "brief bertautan tidak byte-identik");
  tegas(/## Perlakuan/.test(b1.out) && /Bidikan: 4, total 150 s/.test(b1.out) && /Validasi perlakuan: LOLOS/.test(b1.out) && /buka-menu/.test(b1.out), "ringkasan perlakuan tidak ada di brief");
});

u("konsep tanpa rujukan: brief, periksa, dan preset sama seperti sebelumnya", async () => {
  tegas(buatBrief(data, konsep) === buatBrief(data, konsep, {}), "buatBrief berubah tanpa tambahan");
  tegas(!/## Perlakuan/.test(buatBrief(data, konsep)), "bagian Perlakuan tidak boleh ada tanpa rujukan");
  const r = await jalankan("brief", join(contoh, "konsep.json"));
  tegas(r.out === baca(join(contoh, "brief.md")), "brief konsep contoh berubah (brief.md basi atau perilaku bergeser)");
  const p = await jalankan("periksa", join(contoh, "konsep.json"));
  tegas(p.kode === 0 && !/perlakuan|fakta/i.test(p.out), `periksa konsep contoh berubah: ${p.out}`);
});

u("konsep periksa memvalidasi berkas yang dirujuk; berkas hilang atau rusak gagal", async () => {
  const dir = join(tmp, "rujuk");
  Bun.spawnSync(["mkdir", "-p", dir]);
  for (const f of ["perlakuan.json", "fakta.json"]) copyFileSync(join(contoh, f), join(dir, f));
  const k = klon(konsep);
  k.perlakuan = "perlakuan.json";
  k.fakta = "fakta.json";
  const tulisKonsep = () => writeFileSync(join(dir, "konsep.json"), JSON.stringify(k, null, 2) + "\n");
  tulisKonsep();
  let r = await jalankan("periksa", join(dir, "konsep.json"));
  tegas(r.kode === 0 && /fakta: \[2\]: entri perlu-cek belum punya sumber/.test(r.out), `periksa bertautan: ${r.out}`);
  const p = perlakuan();
  p.bidikan[0].alasan = "";
  writeFileSync(join(dir, "perlakuan.json"), JSON.stringify(p));
  r = await jalankan("periksa", join(dir, "konsep.json"));
  tegas(r.kode === 2 && /GAGAL\s+perlakuan: bidikan\[0\]\.alasan/.test(r.out), `perlakuan rusak harus gagal: ${r.out}`);
  k.fakta = "tidak-ada.json";
  tulisKonsep();
  r = await jalankan("periksa", join(dir, "konsep.json"));
  tegas(r.kode === 2 && /fakta: berkas tidak ditemukan/.test(r.out), `rujukan hilang harus gagal: ${r.out}`);
  k.fakta = 5;
  tulisKonsep();
  r = await jalankan("periksa", join(dir, "konsep.json"));
  tegas(r.kode === 2 && /fakta: harus jalur berkas/.test(r.out), `tipe rujukan salah harus gagal: ${r.out}`);
});

u("CLI fakta periksa: exit 0 dengan peringatan, exit 2 pada galat naskah", async () => {
  const f = join(contoh, "fakta.json");
  let r = await jalankan("fakta", "periksa", f, "--naskah", join(contoh, "naskah.json"));
  tegas(r.kode === 0 && /PERINGATAN\s+adegan\[a2\]\.kalimat\[0\]: angka "12"/.test(r.out) && /Hasil: LOLOS \(0 galat, 2 peringatan\)/.test(r.out), r.out);
  const r2 = await jalankan("fakta", "periksa", f, "--naskah", join(contoh, "naskah.json"));
  tegas(r.out === r2.out, "keluaran fakta periksa tidak byte-identik");
  const n = join(tmp, "naskah-bidang.json");
  writeFileSync(n, JSON.stringify({ adegan: [{ id: "x", kalimat: ["Ada 3 bidang wajib."] }] }));
  r = await jalankan("fakta", "periksa", f, "--naskah", n);
  tegas(r.kode === 2 && /GAGAL\s+adegan\[x\]\.kalimat\[0\]: angka "3" hanya cocok dengan entri perlu-cek/.test(r.out), r.out);
  r = await jalankan("fakta", "periksa", join(tmp, "tidak-ada.json"));
  tegas(r.kode === 2, "berkas tidak ada harus exit 2");
  r = await jalankan("fakta", "baru");
  tegas(r.kode === 2, "subperintah tak dikenal harus exit 2");
});

// ------------------------------------------------------------------ jalankan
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
