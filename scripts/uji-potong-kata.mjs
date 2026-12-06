#!/usr/bin/env bun
/**
 * uji-potong-kata.mjs — uji rencana potong per kata dan penerapannya ke timeline
 * (scripts/potong-kata.mjs). kata.json dan analisis audio dibuat sintetis oleh uji ini (tanpa
 * whisper, tanpa jaringan); satu-satunya alat luar adalah ffmpeg untuk klip mkv fixture timeline
 * (video lavfi, tanpa aset pihak ketiga). Exit 0 bila lolos, 1 bila gagal.
 *
 *   bun scripts/uji-potong-kata.mjs
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  GalatPotong, PARAMETER_KATA, bantalanFrame, parseBuang, pengisiBawaan, periksaRencanaKata,
  rencanaDariKata, rencanaKeJson, terapkanRencanaKata,
} from "./potong-kata.mjs";
import { periksaTimeline } from "./timeline.mjs";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(akar, "scripts", "potong-kata.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-uji-potong-kata-"));
const j = (...p) => join(tmp, ...p);

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
function samaIsi(a, b, nama) {
  tegas(JSON.stringify(a) === JSON.stringify(b), `${nama}: dapat ${JSON.stringify(a)}, harapan ${JSON.stringify(b)}`);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
const bun = (...a) => jalankan(["bun", ...a]);
const salin = (o) => JSON.parse(JSON.stringify(o));
const tulisJson = (f, o) => writeFileSync(f, `${JSON.stringify(o, null, 2)}\n`);
const bacaJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");

const hasil = [];
async function uji(nama, fn) {
  try {
    await fn();
    hasil.push([nama, true]);
    console.log(`lolos  ${nama}`);
  } catch (e) {
    hasil.push([nama, false]);
    console.error(`GAGAL  ${nama}: ${e.message}`);
  }
}
async function galatDengan(fn, pecahan, nama) {
  try { await fn(); } catch (e) {
    tegas(e instanceof GalatPotong && e.message.includes(pecahan), `${nama}: galat tak sesuai: ${e.message}`);
    return;
  }
  throw new Error(`${nama}: seharusnya ditolak`);
}

// ---- fixture sintetis: 30 fps, 159 frame, satu adegan
const FPS = 30;
const w = (teks, awal, akhir, adegan = "transkripsi") => ({ teks, tampil: teks, mulai: awal / FPS, akhir: akhir / FPS, mulaiFrame: awal, akhirFrame: akhir, adegan, kalimat: 0, penutur: "narator", cue: 1 });
/** indeks: 0 selamat, 1 eh (pengisi, menempel kata 0), 2 pagi, 3 Em, (pengisi, melintasi senyap), 4 dunia, 5-6 yaitu (pilihan), 7 anu (pengisi), 8 selesai. */
const KATA = [
  w("selamat", 0, 10), w("eh,", 10, 15), w("pagi", 24, 38), w("Em", 40, 66), w("dunia", 69, 80),
  w("yaitu", 84, 90), w("yaitu", 90, 96), w("anu", 96, 100), w("selesai", 144, 159),
];
const kataJson = (sumber = "whisper", kata = KATA) => ({
  versi: 1, fps: FPS, sumber, durasiFrame: 159, adegan: [{ id: "transkripsi", mulaiFrame: 0, durasiFrame: 159 }], kata: salin(kata),
});
const analisisSenyap = (senyap = [[15, 24], [39, 69], [84, 144]], jumlahFrame = 159) => ({ versi: 1, fps: FPS, jumlahFrame, sumber: "sintetis", senyap: senyap.map(([awal, akhir]) => ({ awal, akhir })) });
const BUANG = new Set([5, 6]);
const OPSI = { buang: BUANG, pengisi: pengisiBawaan() };
const pasangan = (r) => r.dibuang.map((d) => [d.awal, d.akhir]);

/** Pemeriksaan invarian rencana terhadap kata.json: partisi, tanpa tumpang tindih, kata dipertahankan utuh, durasi bulat. */
function periksaInvarian(r, kj, dibuangIdx) {
  const semua = [...r.dipertahankan, ...r.dibuang].sort((p, q) => p.awal - q.awal);
  tegas(semua[0].awal === r.rentang.awal && semua.at(-1).akhir === r.rentang.akhir, "bagian tidak menutup rentang");
  for (let i = 1; i < semua.length; i++) tegas(semua[i].awal === semua[i - 1].akhir, `celah atau tumpang tindih di ${semua[i].awal}`);
  const jumlahKept = r.dipertahankan.reduce((n, d) => n + (d.akhir - d.awal), 0);
  tegas(r.durasiSesudah === jumlahKept && Number.isInteger(r.durasiSesudah), `durasiSesudah ${r.durasiSesudah} != ${jumlahKept}`);
  tegas(r.durasiSebelum === r.durasiSesudah + r.dibuang.reduce((n, d) => n + d.durasi, 0), "durasi sebelum != sesudah + dibuang");
  kj.kata.forEach((k, i) => {
    if (dibuangIdx.has(i)) return;
    for (const d of r.dibuang) tegas(k.akhirFrame <= d.awal || k.mulaiFrame >= d.akhir, `kata dipertahankan [${i}] ${k.teks} terpotong oleh [${d.awal}, ${d.akhir})`);
  });
  tegas(!/\.\d/.test(JSON.stringify(r.dibuang) + JSON.stringify(r.dipertahankan)), "pecahan di rentang");
}

// ---- fixture timeline: klip mkv video lavfi (159 frame)
const dirTl = j("tl");
mkdirSync(join(dirTl, "aset"), { recursive: true });
const mkv = join(dirTl, "aset", "ucapan.mkv");
const ff = await jalankan(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", `color=c=0x203040:size=160x90:rate=${FPS}:duration=5.3`,
  "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", mkv]);
tegas(ff.kode === 0, `ffmpeg gagal membuat klip uji: ${ff.err}`);
tulisJson(join(dirTl, "sumber.json"), {
  proyek: { tujuan: "nonkomersial" },
  sumber: [{
    id: "ucapan", berkas: "aset/ucapan.mkv", sha256: sha(mkv), judul: "Klip uji potong kata", pencipta: "Proyek awvd",
    sumberUrl: "https://github.com/ahliweb/awvd", lisensi: "CC0-1.0", perubahan: "dibuat ffmpeg lavfi; 5,3 detik",
  }],
  klip: [{ id: "k-ucapan", sumber: "ucapan", lebar: 160, tinggi: 90, dari: 0, panjang: 5.3 }],
});
const tlAsal = {
  skema: 1,
  proyek: { lebar: 160, tinggi: 90, fps: FPS, durasi: 189 },
  manifes: { sumber: "sumber.json" },
  track: [
    { id: "t-video", jenis: "video", butir: [
      { id: "ucapan", jenis: "video", klip: "k-ucapan", mulai: 0, durasi: 159 },
      { id: "penutup", jenis: "warna", warna: "#102030", mulai: 159, durasi: 30 },
    ] },
  ],
};
const fileTl = join(dirTl, "timeline.json");
tulisJson(fileTl, tlAsal);
const bytesAsal = readFileSync(fileTl);
const fileKata = j("kata.json");
tulisJson(fileKata, kataJson());
const fileAnalisis = j("analisis-audio.json");
tulisJson(fileAnalisis, analisisSenyap());

try {
  await uji("(a) kata: pengisi dan rentang pilihan terbuang, kata lain utuh, bantalan merapatkan rentang yang menempel kata dipertahankan", () => {
    const kj = kataJson();
    const r = rencanaDariKata(kj, OPSI);
    // eh [10,15) menempel selamat (akhir 10): bantalan 80 ms = 2 frame -> [12,15); Em [40,66): bantalan tak mengikat (pagi akhir 38 + 2 = 40, dunia awal 69 - 2 = 67);
    // yaitu yaitu anu [84,100): dunia akhir 80 + 2 = 82 < 84 -> utuh
    samaIsi(pasangan(r), [[12, 15], [40, 66], [84, 100]], "rentang dibuang");
    samaIsi(r.dibuang.map((d) => d.alasan), [["pengisi"], ["pengisi"], ["pengisi", "pilihan"]], "alasan");
    samaIsi(r.dibuang.map((d) => d.kata.map((k) => k.indeks)), [[1], [3], [5, 6, 7]], "kata terkait");
    tegas(r.dibuang[1].kata[0].teks === "Em", "teks kata terkait");
    tegas(r.parameter.bantalanMs === 80 && r.parameter.bantalanFrame === 2, "bantalan bawaan");
    periksaInvarian(r, kj, new Set([1, 3, 5, 6, 7]));
    tegas(r.durasiSebelum === 159 && r.durasiSesudah === 159 - 3 - 26 - 16, `durasi ${r.durasiSesudah}`);
    tegas(r.tinjauan.status === "belum-ditinjau" && r.jenis === "potong-kata" && r.ringkasan.kataDibuang === 5, "blok tinjauan dan ringkasan");
    // tanpa pengisi: hanya pilihan; tanpa pilihan: hanya pengisi
    samaIsi(pasangan(rencanaDariKata(kj, { buang: BUANG, pengisi: null })), [[84, 94]], "hanya pilihan (anu menempel: bantalan 2 frame)");
    samaIsi(pasangan(rencanaDariKata(kj, { pengisi: OPSI.pengisi })), [[12, 15], [40, 66], [98, 100]], "hanya pengisi (yaitu menempel: bantalan 2 frame)");
    tegas(rencanaDariKata(kj, {}).dibuang.length === 0, "tanpa pengisi dan pilihan: tak ada potongan");
    // bantalan 0 tidak merapatkan; bantalan besar membatalkan rentang yang menempel
    samaIsi(pasangan(rencanaDariKata(kj, { ...OPSI, bantalanMs: 0 })).at(0), [10, 15], "bantalan 0");
    tegas(bantalanFrame(30, 80) === 2 && bantalanFrame(25, 80) === 2 && bantalanFrame(30, 0) === 0 && PARAMETER_KATA.bantalanMs === 80, "konversi bantalan");
  });

  await uji("(b) kata terbuang di antara kata dipertahankan yang rapat dilewati dengan peringatan (tidak memotong kata dipertahankan)", () => {
    const kecil = kataJson("whisper", [w("a", 0, 10), w("eh", 10, 14), w("b", 14, 30)]);
    kecil.durasiFrame = 30; kecil.adegan[0].durasiFrame = 30;
    const r = rencanaDariKata(kecil, { pengisi: OPSI.pengisi });
    tegas(r.dibuang.length === 0 && r.peringatan.some((p) => p.includes("tidak dibuang")), `harus dilewati: ${JSON.stringify(r.peringatan)}`);
    const longgar = rencanaDariKata(kecil, { pengisi: OPSI.pengisi, bantalanMs: 0 });
    samaIsi(pasangan(longgar), [[10, 14]], "bantalan 0 membuang utuh");
    periksaInvarian(longgar, kecil, new Set([1]));
  });

  await uji("(c) gabungan dengan senyap: rentang tumpang tindih digabung, alasan dan kata digabung, kata dipertahankan tidak dilanggar", () => {
    const kj = kataJson();
    const r = rencanaDariKata(kj, { ...OPSI, analisis: analisisSenyap() });
    // senyap dipotong [43,65) dan [88,140); Em [40,66) menelan yang pertama; [84,100) bersambung ke [88,140)
    samaIsi(pasangan(r), [[12, 15], [40, 66], [84, 140]], "rentang gabungan");
    samaIsi(r.dibuang.map((d) => d.alasan), [["pengisi"], ["pengisi", "senyap"], ["pengisi", "pilihan", "senyap"]], "alasan gabungan");
    samaIsi(r.dibuang[2].kata.map((k) => k.indeks), [5, 6, 7], "kata gabungan");
    periksaInvarian(r, kj, new Set([1, 3, 5, 6, 7]));
    tegas(r.durasiSesudah === 159 - 3 - 26 - 56 && r.ringkasan.rentangSenyap === 2 && r.parameter.senyap.sisaFrame === 4, "durasi dan ringkasan gabungan");
    // senyap yang tidak beririsan tetap berdiri sendiri; kata yang dipertahankan memangkas senyap
    const sendiri = rencanaDariKata(kataJson("whisper", [w("a", 0, 5), w("b", 140, 159)]), { analisis: analisisSenyap([[39, 69]]) });
    samaIsi([pasangan(sendiri), sendiri.dibuang[0].alasan, sendiri.dibuang[0].kata], [[[43, 65]], ["senyap"], []], "senyap saja");
    const pangkas = rencanaDariKata(kj, { pengisi: null, analisis: analisisSenyap([[20, 45]]), paramSenyap: { potongMinMs: 300 } });
    samaIsi(pasangan(pangkas), [[38, 40]], "senyap [24,41) dipangkas kata pagi [24,38) dan Em [40,66)");
    tegas(pangkas.peringatan.some((p) => p.includes("beririsan")), "peringatan pemangkasan");
    periksaInvarian(pangkas, kj, new Set());
    // rentang jendela memotong semua rentang
    const jendela = rencanaDariKata(kj, { ...OPSI, analisis: analisisSenyap(), rentang: { awal: 50, akhir: 120 } });
    samaIsi(pasangan(jendela), [[50, 66], [84, 120]], "jendela");
    tegas(jendela.durasiSebelum === 70, "durasi jendela");
    // fps analisis berbeda ditolak
    return galatDengan(() => rencanaDariKata(kj, { ...OPSI, analisis: { ...analisisSenyap(), fps: 25 } }), "fps analisis", "fps beda");
  });

  await uji("(d) determinisme: rencana byte-identik dua kali jalan (fungsi dan CLI)", async () => {
    const opsi = { ...OPSI, analisis: analisisSenyap() };
    const a = rencanaKeJson(rencanaDariKata(kataJson(), opsi));
    const b = rencanaKeJson(rencanaDariKata(kataJson(), opsi));
    tegas(a === b, "fungsi tidak byte-identik");
    const argumen = [cli, fileKata, "--buang", "5-6", "--analisis", fileAnalisis];
    const r1 = await bun(...argumen, "--rencana", j("r1.json"));
    const r2 = await bun(...argumen, "--rencana", j("r2.json"));
    tegas(r1.kode === 0 && r2.kode === 0, `CLI gagal: ${r1.err}${r2.err}`);
    tegas(readFileSync(j("r1.json"), "utf8") === a && sha(j("r1.json")) === sha(j("r2.json")), "CLI tidak byte-identik atau berbeda dari fungsi");
    tegas(r1.out.includes("belum-ditinjau"), "CLI harus mengingatkan status tinjauan");
  });

  await uji("(e) basis waktu: adegan ganda butuh --adegan atau --offset-frame; offset dan adegan menggeser frame ke basis audio", async () => {
    // dua adegan: a (frame 0..100) dan b (100..259)
    const dua = {
      versi: 1, fps: FPS, sumber: "whisper", durasiFrame: 259,
      adegan: [{ id: "a", mulaiFrame: 0, durasiFrame: 100 }, { id: "b", mulaiFrame: 100, durasiFrame: 159 }],
      kata: [w("halo", 2, 20, "a"), w("eh", 30, 50, "a"), w("dunia", 60, 90, "a"), w("uh", 110, 130, "b"), w("lagi", 140, 170, "b")],
    };
    await galatDengan(() => rencanaDariKata(dua, { pengisi: pengisiBawaan() }), "basis frame ambigu", "adegan ganda tanpa basis");
    const tunggalGeser = { ...dua, adegan: [{ id: "b", mulaiFrame: 100, durasiFrame: 159 }], kata: dua.kata.filter((k) => k.adegan === "b"), durasiFrame: 259 };
    await galatDengan(() => rencanaDariKata(tunggalGeser, {}), "berawal di frame 100", "satu adegan beroffset tanpa basis");
    const absolut = rencanaDariKata(dua, { pengisi: pengisiBawaan(), offsetFrame: 0 });
    samaIsi(pasangan(absolut), [[30, 50], [110, 130]], "offset 0 = basis absolut");
    tegas(absolut.jumlahFrame === 259 && absolut.basis.offsetFrame === 0 && absolut.basis.adegan === null, "basis tercatat");
    const adegB = rencanaDariKata(dua, { pengisi: pengisiBawaan(), adegan: "b" });
    samaIsi(pasangan(adegB), [[10, 30]], "adegan b: frame relatif awal adegan");
    tegas(adegB.jumlahFrame === 159 && adegB.rentang.akhir === 159 && adegB.basis.adegan === "b" && adegB.basis.offsetFrame === 100, "basis adegan tercatat");
    // dengan --offset-frame 100 kata adegan a berframe negatif -> ditolak
    await galatDengan(() => rencanaDariKata(dua, { pengisi: pengisiBawaan(), offsetFrame: 100 }), "sebelum basis", "kata sebelum offset");
    await galatDengan(() => rencanaDariKata(dua, { adegan: "z" }), "tidak ada di kata.json", "adegan tak dikenal");
    await galatDengan(() => rencanaDariKata(dua, { adegan: "a", offsetFrame: 0 }), "tidak boleh bersamaan", "adegan dan offset bersamaan");
    await galatDengan(() => rencanaDariKata(dua, { adegan: "b", buang: new Set([0]) }), "di luar basis", "buang di luar adegan");
    // kata melewati akhir audio analisis ditolak
    await galatDengan(() => rencanaDariKata(dua, { offsetFrame: 0, analisis: { ...analisisSenyap([], 150), fps: FPS } }), "melewati panjang audio", "audio lebih pendek");
    // CLI: kata.json adegan ganda tanpa flag = exit 2
    const f = j("dua.json"); tulisJson(f, dua);
    const c1 = await bun(cli, f, "--rencana", j("dua-r.json"));
    tegas(c1.kode === 2 && c1.err.includes("ambigu") && !existsSync(j("dua-r.json")), `CLI tanpa basis: ${c1.kode} ${c1.err}`);
    const c2 = await bun(cli, f, "--adegan", "b", "--rencana", j("dua-r.json"));
    tegas(c2.kode === 0 && bacaJson(j("dua-r.json")).basis.adegan === "b", `CLI --adegan: ${c2.err}`);
  });

  await uji("(f) sumber stempel: estimasi ditolak kecuali diizinkan eksplisit; sumber lain berperingatan; skema kata.json diperiksa", async () => {
    await galatDengan(() => rencanaDariKata(kataJson("estimasi"), OPSI), "tidak cocok untuk memotong", "estimasi");
    const izin = rencanaDariKata(kataJson("estimasi"), { ...OPSI, izinkanEstimasi: true });
    tegas(izin.peringatan.some((p) => p.includes("estimasi")) && izin.sumberKata === "estimasi", "peringatan estimasi");
    for (const s of ["campuran", "penanda-tts"]) tegas(rencanaDariKata(kataJson(s), OPSI).peringatan.some((p) => p.includes(s)), `peringatan ${s}`);
    tegas(rencanaDariKata(kataJson("whisper"), OPSI).peringatan.length === 0, "whisper tanpa peringatan");
    const c = await bun(cli, (() => { const f = j("est.json"); tulisJson(f, kataJson("estimasi")); return f; })(), "--rencana", j("est-r.json"));
    tegas(c.kode === 2 && !existsSync(j("est-r.json")), `CLI estimasi: ${c.kode}`);
    const c2 = await bun(cli, j("est.json"), "--izinkan-estimasi", "--rencana", j("est-r.json"));
    tegas(c2.kode === 0 && c2.out.includes("peringatan"), `CLI estimasi diizinkan: ${c2.kode} ${c2.err}`);
    for (const [ubah, kata] of [
      [(d) => { d.versi = 2; }, "versi kata.json"],
      [(d) => { d.fps = 29.97; }, "fps kata.json"],
      [(d) => { d.kata[3].mulaiFrame = 30; }, "tidak berurutan"],
      [(d) => { d.kata[0].akhirFrame = 0; }, "tidak berurutan"],
      [(d) => { d.kata[0].mulaiFrame = 1.5; }, "bilangan bulat"],
      [(d) => { d.kata[0].adegan = "x"; }, "adegan tak dikenal"],
      [(d) => { d.adegan = []; }, "larik adegan"],
      [(d) => { d.kata = {}; }, "larik kata"],
    ]) {
      const d = kataJson(); ubah(d);
      await galatDengan(() => rencanaDariKata(d, OPSI), kata, `skema ${kata}`);
    }
    await galatDengan(() => rencanaDariKata(kataJson(), { ...OPSI, bantalanMs: -1 }), "bantalan harus", "bantalan negatif");
  });

  await uji("(g) daftar pengisi: bawaan ternormalisasi, ganti dan tambah lewat berkas JSON, --buang diurai dan dibatasi", async () => {
    const bawaan = pengisiBawaan();
    for (const k of ["eh", "em", "emm", "ehm", "hmm", "anu", "uh", "um"]) tegas(bawaan.has(k), `bawaan memuat ${k}`);
    tegas(!bawaan.has("ya") && !bawaan.has("jadi"), "kata biasa tidak masuk daftar bawaan");
    // normalisasi: "Eh," dan "Em" cocok; kata lain tidak
    tegas(rencanaDariKata(kataJson(), { pengisi: new Set(["pagi"]) }).dibuang.length === 1, "daftar pengganti dipakai apa adanya");
    // CLI: --pengisi mengganti, --pengisi-tambah menambah, larik atau objek diterima
    const fp = j("pengisi.json"); tulisJson(fp, { kata: ["Pagi", "DUNIA"] });
    const g = await bun(cli, fileKata, "--pengisi", fp, "--rencana", j("g1.json"));
    tegas(g.kode === 0, `CLI --pengisi: ${g.err}`);
    samaIsi(bacaJson(j("g1.json")).dibuang.map((d) => d.kata.map((k) => k.teks)), [["pagi"], ["dunia"]], "pengganti membuang pagi dan dunia saja");
    const fq = j("tambah.json"); tulisJson(fq, ["selesai"]);
    const t = await bun(cli, fileKata, "--pengisi-tambah", fq, "--rencana", j("g2.json"));
    tegas(t.kode === 0 && bacaJson(j("g2.json")).dibuang.at(-1).kata.some((k) => k.teks === "selesai"), `CLI --pengisi-tambah: ${t.err}`);
    const n = await bun(cli, fileKata, "--tanpa-pengisi", "--rencana", j("g3.json"));
    tegas(n.kode === 0 && bacaJson(j("g3.json")).dibuang.length === 0, "CLI --tanpa-pengisi");
    tegas((await bun(cli, fileKata, "--tanpa-pengisi", "--pengisi", fp, "--rencana", j("g4.json"))).kode === 2, "--tanpa-pengisi bersama --pengisi ditolak");
    const rusak = j("rusak.json"); tulisJson(rusak, ["eh", 7]);
    tegas((await bun(cli, fileKata, "--pengisi", rusak, "--rencana", j("g5.json"))).kode === 2, "daftar pengisi rusak ditolak");
    samaIsi([...parseBuang("12-15,40, 2")].sort((a, b) => a - b), [2, 12, 13, 14, 15, 40], "parseBuang");
    for (const buruk of ["", "a", "5-", "9-3", "1,,2", "-4"]) await galatDengan(() => parseBuang(buruk), "--buang", `--buang ${JSON.stringify(buruk)}`);
    await galatDengan(() => rencanaDariKata(kataJson(), { buang: new Set([99]) }), "hanya punya 9 kata", "indeks di luar kata.json");
    const d = await bun(cli, fileKata, "--daftar");
    tegas(d.kode === 0 && d.out.includes("dunia") && !existsSync(j("rencana-potong.json")), "--daftar mencetak tanpa menulis rencana");
  });

  await uji("(h) periksaRencanaKata menolak rencana yang disunting menjadi tak konsisten", async () => {
    const dasar = rencanaDariKata(kataJson(), { ...OPSI, analisis: analisisSenyap() });
    periksaRencanaKata(dasar);
    for (const [ubah, kata] of [
      [(r) => { r.jenis = "potong-senyap"; }, "bukan rencana potong-kata"],
      [(r) => { r.dibuang[0].awal -= 1; r.dibuang[0].durasi += 1; }, "tidak menutup rentang"],
      [(r) => { r.dibuang[1].durasi = 3; }, "durasi = akhir - awal"],
      [(r) => { r.dibuang[0].alasan = ["acak"]; }, "alasan"],
      [(r) => { r.dibuang[0].alasan = []; }, "alasan"],
      [(r) => { r.dipertahankan[1].awalKeluar += 1; }, "awalKeluar"],
      [(r) => { r.durasiSesudah += 1; }, "durasiSesudah"],
      [(r) => { r.dipertahankan.pop(); }, "rencana"],
      [(r) => { r.rentang.akhir += 5; }, "rencana"],
      [(r) => { r.dibuang[0].awal = 0.5; }, "bilangan bulat"],
    ]) {
      const r = salin(dasar); ubah(r);
      await galatDengan(() => periksaRencanaKata(r), kata, `rencana tersunting (${kata})`);
    }
    // rentang manual dengan alasan "manual" diterima bila konsisten
    const manual = salin(dasar);
    manual.dibuang = [{ awal: 20, akhir: 24, durasi: 4, alasan: ["manual"], kata: [] }];
    manual.dipertahankan = [{ awal: 0, akhir: 20, awalKeluar: 0 }, { awal: 24, akhir: 159, awalKeluar: 20 }];
    manual.durasiSesudah = 155;
    periksaRencanaKata(manual);
  });

  await uji("(i) penerapan hanya dari rencana yang sudah ditinjau; hasil lolos --ketat, durasi sesuai, sumber tak berubah", async () => {
    const t = bacaJson(fileTl);
    const rencana = rencanaDariKata(kataJson(), { ...OPSI, analisis: analisisSenyap() });
    await galatDengan(() => terapkanRencanaKata(t, "ucapan", rencana), "belum ditinjau", "belum ditinjau");
    const salah = salin(rencana); salah.tinjauan.status = "disetujui";
    await galatDengan(() => terapkanRencanaKata(t, "ucapan", salah), "belum ditinjau", "status tak dikenal");
    const tanpaBlok = salin(rencana); delete tanpaBlok.tinjauan;
    await galatDengan(() => terapkanRencanaKata(t, "ucapan", tanpaBlok), "belum ditinjau", "tanpa blok tinjauan");
    const ditinjau = salin(rencana); ditinjau.tinjauan.status = "ditinjau";
    const { timeline, pecahan, dibuang } = terapkanRencanaKata(t, "ucapan", ditinjau);
    tegas(pecahan.length === 4 && dibuang === 85, `pecahan ${pecahan.length}, dibuang ${dibuang}`);
    const butir = timeline.track[0].butir;
    const total = butir.slice(0, 4).reduce((n, b) => n + b.durasi, 0);
    tegas(total === ditinjau.durasiSesudah && total === 74, `jumlah durasi pecahan ${total}`);
    samaIsi(butir.slice(0, 4).map((b) => [b.mulai, b.dari ?? 0, b.durasi]), [[0, 0, 12], [12, 15, 25], [37, 66, 18], [55, 140, 19]], "pecahan");
    tegas(butir[4].id === "penutup" && butir[4].mulai === 74 && timeline.proyek.durasi === 104, "butir berikutnya digeser, durasi proyek");
    const v = await periksaTimeline(timeline, { dir: dirTl, ketat: true });
    tegas(v.lolos, `timeline hasil gagal --ketat: ${JSON.stringify(v.galat)}`);
    tegas(Buffer.compare(readFileSync(fileTl), bytesAsal) === 0 && JSON.stringify(t) === JSON.stringify(tlAsal), "sumber berubah");
    // rencana potong-senyap (tanpa blok tinjauan potong-kata) tidak diterima jalur ini
    await galatDengan(() => terapkanRencanaKata(t, "ucapan", { versi: 1, fps: FPS, rentang: { awal: 0, akhir: 159 }, dipertahankan: [], dibuang: [] }), "bukan rencana potong-kata", "rencana senyap");
  });

  await uji("(j) CLI: rencana dari jendela butir, penerapan ditolak sebelum ditinjau (tanpa berkas), diterapkan setelah ditinjau, sumber dilindungi", async () => {
    const fr = j("rencana-b.json");
    const bikin = await bun(cli, fileKata, "--buang", "5-6", "--analisis", fileAnalisis, "--timeline", fileTl, "--butir", "ucapan", "--rencana", fr);
    tegas(bikin.kode === 0, `buat rencana: ${bikin.err}`);
    const rencana = bacaJson(fr);
    tegas(rencana.tinjauan.status === "belum-ditinjau" && rencana.rentang.akhir === 159, "rencana CLI");
    const keluar = join(dirTl, "timeline-potong.json");
    const tolak = await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", keluar);
    tegas(tolak.kode === 2 && tolak.err.includes("belum ditinjau") && !existsSync(keluar), `belum ditinjau: ${tolak.kode} ${tolak.err}`);
    rencana.tinjauan.status = "ditinjau"; tulisJson(fr, rencana);
    const ok = await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", keluar);
    tegas(ok.kode === 0 && existsSync(keluar), `penerapan: ${ok.kode} ${ok.err}`);
    const tl = bacaJson(keluar);
    tegas(tl.track[0].butir.length === 5 && tl.proyek.durasi === 104, "timeline hasil");
    tegas(Buffer.compare(readFileSync(fileTl), bytesAsal) === 0, "sumber berubah setelah penerapan");
    const cek = await bun(join(akar, "scripts", "timeline.mjs"), "periksa", keluar, "--ketat");
    tegas(cek.kode === 0, `bun run timeline periksa --ketat menolak hasil: ${cek.out}${cek.err}`);
    const keluar2 = join(dirTl, "timeline-potong-2.json");
    tegas((await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", keluar2)).kode === 0 && sha(keluar) === sha(keluar2), "hasil tidak byte-identik");
    // rencana yang disunting menjadi tak konsisten ditolak tanpa menulis
    const rusak = salin(rencana); rusak.dipertahankan[0].akhir += 1; tulisJson(j("rusak-r.json"), rusak);
    const kr = join(dirTl, "timeline-rusak.json");
    const r1 = await bun(cli, "--terapkan", j("rusak-r.json"), "--timeline", fileTl, "--butir", "ucapan", "--out", kr);
    tegas(r1.kode === 2 && !existsSync(kr), `rencana rusak: ${r1.kode} ${r1.err}`);
    // sumber tidak ditimpa: --out = timeline, --out = rencana, --rencana = kata.json, tautan simbolik, folder lain
    const sebelum = [sha(fileTl), sha(fr), sha(fileKata)];
    const t1 = await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", fileTl);
    tegas(t1.kode === 2 && t1.err.includes("sumber tidak boleh ditimpa"), `--out = timeline: ${t1.kode} ${t1.err}`);
    const tautan = join(dirTl, "tautan.json"); symlinkSync(fileTl, tautan);
    const t2 = await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", tautan);
    tegas(t2.kode === 2 && sha(fileTl) === sebelum[0], `--out tautan simbolik: ${t2.kode} ${t2.err}`);
    const t3 = await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", fr);
    tegas(t3.kode === 2 && sha(fr) === sebelum[1], `--out = rencana: ${t3.kode}`);
    const t4 = await bun(cli, fileKata, "--rencana", fileKata);
    tegas(t4.kode === 2 && sha(fileKata) === sebelum[2], `--rencana = kata.json: ${t4.kode}`);
    const t5 = await bun(cli, "--terapkan", fr, "--timeline", fileTl, "--butir", "ucapan", "--out", j("lain-folder.json"));
    tegas(t5.kode === 2 && t5.err.includes("folder yang sama"), `--out folder lain: ${t5.kode}`);
    tegas(Buffer.compare(readFileSync(fileTl), bytesAsal) === 0, "sumber berubah setelah percobaan penimpaan");
  });

  await uji("(k) CLI fail-closed: argumen tak sah, butir bukan video, fps timeline berbeda, kombinasi flag yang salah", async () => {
    const sebelum = new Set();
    const tolak = async (args, pecahan, nama) => {
      const r = await bun(cli, ...args);
      tegas(r.kode === 2 && r.err.includes(pecahan), `${nama}: kode ${r.kode} ${r.err}`);
      sebelum.add(nama);
    };
    await tolak([], "tepat satu masukan", "tanpa masukan");
    await tolak([fileKata, "--out", j("x.json")], "hanya untuk --terapkan", "--out saat membuat");
    await tolak([fileKata, "--butir", "ucapan"], "bersama --timeline", "--butir tanpa timeline");
    await tolak([fileKata, "--timeline", fileTl], "membutuhkan --butir", "--timeline tanpa butir");
    await tolak([fileKata, "--potong-min-ms", "300"], "bersama --analisis", "param senyap tanpa analisis");
    await tolak([fileKata, "--buang", "x"], "--buang", "--buang rusak");
    await tolak([fileKata, "--bantalan-ms", "-3"], "bilangan bulat", "bantalan rusak");
    await tolak([j("tidak-ada.json")], "tidak ditemukan", "kata.json tak ada");
    await tolak(["--terapkan", j("rencana-b.json"), "--timeline", fileTl], "membutuhkan --timeline, --butir, dan --out", "--terapkan tanpa out");
    await tolak(["--terapkan", j("rencana-b.json"), fileKata, "--timeline", fileTl, "--butir", "ucapan", "--out", join(dirTl, "z.json")], "masukan posisional", "terapkan dengan posisional");
    await tolak([fileKata, "--timeline", fileTl, "--butir", "penutup"], "hanya butir klip video", "butir bukan video");
    await tolak([fileKata, "--timeline", fileTl, "--butir", "tidak-ada"], "tidak ada di timeline", "butir tak ada");
    const tl25 = salin(tlAsal); tl25.proyek.fps = 25; tulisJson(join(dirTl, "tl25.json"), tl25);
    await tolak([fileKata, "--timeline", join(dirTl, "tl25.json"), "--butir", "ucapan"], "fps kata.json", "fps timeline beda");
    // rencana yang dibuat untuk rentang lain ditolak penerapannya oleh terapkanKeTimeline
    const tlSempit = salin(tlAsal); tlSempit.track[0].butir[0].durasi = 100; tlSempit.proyek.durasi = 130; tlSempit.track[0].butir[1].mulai = 100; tulisJson(join(dirTl, "tl-sempit.json"), tlSempit);
    const ditinjau = bacaJson(j("rencana-b.json"));
    const r = await bun(cli, "--terapkan", j("rencana-b.json"), "--timeline", join(dirTl, "tl-sempit.json"), "--butir", "ucapan", "--out", join(dirTl, "tl-sempit-hasil.json"));
    tegas(ditinjau.tinjauan.status === "ditinjau" && r.kode === 2 && r.err.includes("tidak cocok dengan jendela baca"), `rentang beda: ${r.kode} ${r.err}`);
    tegas(!existsSync(join(dirTl, "tl-sempit-hasil.json")), "tidak boleh menulis bila ditolak");
  });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const gagal = hasil.filter(([, ok]) => !ok);
console.log(`\n${hasil.length - gagal.length}/${hasil.length} uji potong-kata lolos`);
process.exit(gagal.length ? 1 : 0);
