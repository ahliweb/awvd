#!/usr/bin/env bun
/**
 * uji-periksa.mjs — uji alat QC scripts/periksa.mjs (tanpa dependensi tambahan).
 * Membuat berkas uji di direktori sementara (render.mjs dan ffmpeg lavfi), menjalankan
 * periksa.mjs, lalu menegaskan kode keluar dan hasilnya. Exit 0 bila semua lolos.
 *
 *   bun scripts/uji-periksa.mjs
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");
const render = join(akar, "scripts", "render.mjs");
const periksa = join(akar, "scripts", "periksa.mjs");
const contoh = join(akar, "templates", "contoh-dasar", "index.html");
const tmp = mkdtempSync(join(tmpdir(), "awvd-periksa-"));

function tegas(kondisi, pesan) {
  if (!kondisi) throw new Error(pesan);
}
async function jalankan(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, kode] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, kode };
}
async function ffmpeg(...a) {
  const r = await jalankan(["ffmpeg", "-v", "error", "-y", ...a]);
  tegas(r.kode === 0, `ffmpeg gagal: ${r.err}`);
}
// jalankan periksa dengan --json; kembalikan { kode, hasil, err, cari(id) }
async function periksaJson(file, ...opsi) {
  const r = await jalankan(["bun", periksa, file, "--json", ...opsi]);
  let hasil = null;
  try { hasil = JSON.parse(r.out); } catch { /* biarkan null */ }
  return { kode: r.kode, hasil, err: r.err, cari: (id) => hasil?.pemeriksaan.find((p) => p.id === id) };
}
const status = (r, id) => r.cari(id)?.status;

// Pengodean seperti render.mjs: BT.709, rentang TV, profil High, faststart.
const ENCODE_BAIK = ["-vf", "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
  "-c:v", "libx264", "-profile:v", "high", "-pix_fmt", "yuv420p",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
  "-movflags", "+faststart"];
// Kedip hitam-putih: toggle luminans tiap `periode` frame pada 20 fps (periode 1 = 10 Hz).
const kedip = (periode) =>
  `color=c=black:s=320x180:r=20:d=2,format=yuv420p,geq=lum='255*mod(floor(N/${periode}),2)':cb=128:cr=128`;

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

let baik = null; // video 2 s hasil render.mjs dengan audio
async function videoBaik() {
  if (baik) return baik;
  const wav = join(tmp, "nada.wav");
  await ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:duration=3", wav);
  const f = join(tmp, "baik.mp4");
  const r = await jalankan(["bun", render, contoh, "--out", f, "--audio", wav, "--sampai", "59"]);
  tegas(r.kode === 0, `render exit ${r.kode}: ${r.err}`);
  baik = f;
  return f;
}

daftar("(a) render contoh 2 s + audio -> periksa exit 0 (encoding, kenyaringan, kilatan)", async () => {
  const f = await videoBaik();
  const r = await periksaJson(f);
  tegas(r.kode === 0, `exit ${r.kode}: ${JSON.stringify(r.hasil?.pemeriksaan.map((p) => [p.id, p.status, p.rincian]))} ${r.err}`);
  for (const id of ["encoding", "kenyaringan", "kilatan", "kilatan-merah", "hitam", "beku", "senyap"]) {
    tegas(status(r, id) === "LOLOS", `${id}: ${status(r, id)}`);
  }
  const siaran = await periksaJson(f, "--kenyaringan", "siaran");
  tegas(status(siaran, "kenyaringan") === "GAGAL", "-16 LUFS seharusnya gagal target siaran (-23)");
  tegas(siaran.kode === 1, `siaran exit ${siaran.kode}`);
});

daftar("(b) kedip hitam-putih 10 Hz -> kilatan GAGAL, exit 1; kilatan merah lolos", async () => {
  const f = join(tmp, "kedip.mp4");
  await ffmpeg("-f", "lavfi", "-i", kedip(1), ...ENCODE_BAIK, f);
  const r = await periksaJson(f);
  tegas(r.kode === 1, `exit ${r.kode}`);
  tegas(status(r, "kilatan") === "GAGAL", `kilatan ${status(r, "kilatan")}`);
  tegas(r.cari("kilatan").data.maksTransisi >= 18, `transisi ${r.cari("kilatan").data.maksTransisi}`);
  tegas(status(r, "encoding") === "LOLOS", `encoding ${status(r, "encoding")}: ${r.cari("encoding").rincian}`);
  tegas(status(r, "kilatan-merah") === "LOLOS", `kilatan-merah ${status(r, "kilatan-merah")}`);
});

daftar("(b2) batas 3 flash/s: 3 Hz lolos, 3,75 Hz gagal (30 fps)", async () => {
  const buat = async (periode, nama) => {
    const f = join(tmp, nama);
    await ffmpeg("-f", "lavfi", "-i",
      `color=c=black:s=320x180:r=30:d=3,format=yuv420p,geq=lum='255*mod(floor(N/${periode}),2)':cb=128:cr=128`,
      ...ENCODE_BAIK, f);
    return periksaJson(f);
  };
  const tiga = await buat(5, "tiga.mp4");
  tegas(status(tiga, "kilatan") === "LOLOS", `3 Hz: ${status(tiga, "kilatan")}`);
  const empat = await buat(4, "empat.mp4");
  tegas(status(empat, "kilatan") === "GAGAL", `3,75 Hz: ${status(empat, "kilatan")}`);
});

daftar("(b3) kedip merah jenuh <-> hitam -> kilatan merah GAGAL", async () => {
  const f = join(tmp, "merah.mp4");
  // Y/Cb/Cr merah murni (BT.601 kasar) berganti dengan hitam tiap frame
  await ffmpeg("-f", "lavfi", "-i",
    "color=c=black:s=320x180:r=20:d=2,format=yuv420p,geq=lum='81*mod(N,2)+16*(1-mod(N,2))':cb='90*mod(N,2)+128*(1-mod(N,2))':cr='240*mod(N,2)+128*(1-mod(N,2))'",
    ...ENCODE_BAIK, f);
  const r = await periksaJson(f);
  tegas(status(r, "kilatan-merah") === "GAGAL", `kilatan-merah ${status(r, "kilatan-merah")}`);
});

daftar("(c) encode tanpa penandaan bt709 dan tanpa faststart -> encoding GAGAL", async () => {
  const f = join(tmp, "polos.mp4");
  await ffmpeg("-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", f);
  const r = await periksaJson(f);
  tegas(r.kode === 1, `exit ${r.kode}`);
  const e = r.cari("encoding");
  tegas(e.status === "GAGAL", `encoding ${e.status}`);
  const teks = e.rincian.join("\n");
  tegas(/color_space/.test(teks), `rincian tidak menyebut color_space: ${teks}`);
  tegas(/faststart/.test(teks), `rincian tidak menyebut faststart: ${teks}`);
  tegas(status(r, "kenyaringan") === "LEWATI", `kenyaringan tanpa audio: ${status(r, "kenyaringan")}`);
  // tabel teks juga memuat GAGAL
  const t = await jalankan(["bun", periksa, f]);
  tegas(t.kode === 1 && /GAGAL\s+Encoding/.test(t.out), `tabel: ${t.out}`);
});

daftar("(d) subtitle: baris 50 karakter + cps tinggi -> GAGAL dengan nomor cue; subtitle baik lolos", async () => {
  const f = await videoBaik();
  const panjang = "abcdefghi ".repeat(6).trim().slice(0, 50);
  tegas(panjang.length === 50, "baris uji bukan 50 karakter");
  const buruk = join(tmp, "buruk.vtt");
  writeFileSync(buruk, [
    "WEBVTT", "",
    "00:00:00.000 --> 00:00:01.000", `${panjang}`, "",
    "00:00:01.200 --> 00:00:03.200", "Halo awvd", "",
    "00:00:03.000 --> 00:00:05.000", "Cue ketiga tumpang tindih", "",
    "00:00:05.500 --> 00:00:05.800", "Terlalu singkat", "",
  ].join("\n"));
  const r = await periksaJson(f, "--subtitle", buruk);
  tegas(r.kode === 1, `exit ${r.kode}`);
  const s = r.cari("subtitle");
  tegas(s.status === "GAGAL", `subtitle ${s.status}`);
  const jenis = (j, cue) => s.data.masalah.some((m) => m.jenis === j && m.cue === cue);
  tegas(jenis("baris-terlalu-panjang", 1), "cue 1 harus melebihi 42 karakter");
  tegas(jenis("cps-terlalu-tinggi", 1), "cue 1 harus melebihi cps");
  tegas(jenis("durasi-terlalu-pendek", 4), "cue 4 harus terlalu pendek");
  tegas(s.data.masalah.some((m) => m.jenis === "tumpang-tindih"), "cue 2 dan 3 harus tumpang tindih");
  tegas(s.rincian.some((x) => /cue 1:/.test(x)), `rincian tanpa nomor cue: ${s.rincian}`);
  // subtitle baik: SRT juga
  const baikVtt = join(tmp, "baik.vtt");
  writeFileSync(baikVtt, "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHalo awvd\n\n00:00:01.200 --> 00:00:02.200\nSelamat datang\n");
  const ok = await periksaJson(f, "--subtitle", baikVtt);
  tegas(ok.kode === 0 && ok.cari("subtitle").status === "LOLOS", `subtitle baik: exit ${ok.kode} ${JSON.stringify(ok.cari("subtitle"))}`);
  const baikSrt = join(tmp, "baik.srt");
  writeFileSync(baikSrt, "1\n00:00:00,000 --> 00:00:01,000\nHalo awvd\n\n2\n00:00:01.200 --> 00:00:02.200\nSelamat datang\n");
  const ok2 = await periksaJson(f, "--subtitle", baikSrt);
  tegas(ok2.kode === 0 && ok2.cari("subtitle").data.cue === 2, "SRT baik harus lolos dengan 2 cue");
  // --cps ketat membuat cue baik gagal
  const ketat = await periksaJson(f, "--subtitle", baikVtt, "--cps", "5");
  tegas(ketat.kode === 1 && ketat.cari("subtitle").data.masalah.some((m) => m.jenis === "cps-terlalu-tinggi"), "--cps 5 harus gagal");
});

daftar("(d2) subtitle: cue yang bisa dipecah lebih baik -> PERINGATAN, exit 0", async () => {
  const f = await videoBaik();
  const vtt = join(tmp, "saran.vtt");
  // dua baris sah (<= 42), tetapi pecahBaris memilih potongan lain ("...mendaftar layanan" / "secara daring ...")
  writeFileSync(vtt, "WEBVTT\n\n00:00:00.000 --> 00:00:04.000\nWarga dapat mendaftar\nlayanan secara daring melalui situs resmi\n");
  const r = await periksaJson(f, "--subtitle", vtt);
  const s = r.cari("subtitle");
  tegas(s.status === "PERINGATAN" && r.kode === 0, `status ${s.status}, exit ${r.kode}: ${JSON.stringify(s.rincian)}`);
  tegas(s.data.peringatan[0].cue === 1, "peringatan harus menyebut cue 1");
});

daftar("(d2) subtitle: durasi tepat batas dengan stempel dibulatkan ms lolos; 24 frame @30 fps tetap gagal", async () => {
  const f = await videoBaik();
  const tulis = (nama, baris) => {
    const b = join(tmp, nama);
    writeFileSync(b, `WEBVTT\n\n${baris}\nHalo\n`);
    return b;
  };
  const jenisDurasi = async (baris, jenis) => {
    const r = await periksaJson(f, "--subtitle", tulis("bulat.vtt", baris), "--cps", "30");
    return r.cari("subtitle").data.masalah.some((m) => m.jenis === jenis);
  };
  // 25 frame @30 fps = 5/6 s = 0,8333 s -> ditulis 0,833 s (gagal sebelum toleransi 1 ms)
  tegas(!(await jenisDurasi("00:00:00.000 --> 00:00:00.833", "durasi-terlalu-pendek")), "25 frame (0,833 s) harus lolos");
  tegas(!(await jenisDurasi("00:00:01.000 --> 00:00:01.833", "durasi-terlalu-pendek")), "25 frame dengan awal 1,000 harus lolos");
  tegas(await jenisDurasi("00:00:00.000 --> 00:00:00.832", "durasi-terlalu-pendek"), "0,832 s di luar toleransi harus gagal");
  tegas(await jenisDurasi("00:00:00.000 --> 00:00:00.800", "durasi-terlalu-pendek"), "24 frame (0,800 s) harus gagal");
  // batas maksimum 7 s: toleransi 1 ms yang sama
  tegas(!(await jenisDurasi("00:00:00.000 --> 00:00:07.001", "durasi-terlalu-panjang")), "7,001 s harus lolos");
  tegas(await jenisDurasi("00:00:00.000 --> 00:00:07.002", "durasi-terlalu-panjang"), "7,002 s harus gagal");
});

daftar("(e) argumen salah -> exit 2", async () => {
  const f = await videoBaik();
  const kasus = [
    [],
    [f, "--jenis", "iklan"],
    [f, "--kenyaringan", "mati"],
    [f, "--cps", "0"],
    [join(tmp, "tidak-ada.mp4")],
    [f, "--subtitle", join(tmp, "tidak-ada.vtt")],
    [join(tmp, "nada.wav")], // tanpa trek video
    [f, f],
  ];
  for (const a of kasus) {
    const r = await jalankan(["bun", periksa, ...a]);
    tegas(r.kode === 2, `${JSON.stringify(a)}: exit ${r.kode}, harapan 2 (${r.err.split("\n")[0]})`);
  }
});

daftar("(f) --json menghasilkan JSON valid; --jenis penjelasan/promo memengaruhi durasi", async () => {
  const f = await videoBaik();
  const r = await jalankan(["bun", periksa, f, "--json", "--jenis", "penjelasan"]);
  const j = JSON.parse(r.out);
  tegas(typeof j.lolos === "boolean" && Array.isArray(j.pemeriksaan), "bentuk JSON tidak sesuai");
  tegas(j.lolos === (r.kode === 0), "lolos tidak konsisten dengan exit code");
  for (const p of j.pemeriksaan) {
    tegas(["LOLOS", "GAGAL", "PERINGATAN", "INFO", "LEWATI"].includes(p.status), `status ${p.status}`);
  }
  const d = j.pemeriksaan.find((p) => p.id === "durasi");
  tegas(d.status === "LOLOS", `durasi penjelasan 2 s: ${d.status}`);
  const pr = (await periksaJson(f, "--jenis", "promo")).cari("durasi");
  tegas(pr.status === "INFO", `durasi promo: ${pr.status}`);
  const teks = await jalankan(["bun", periksa, f]);
  tegas(/LOLOS\s+Encoding/.test(teks.out) && /bukan sertifikasi PEAT/.test(teks.out), "tabel teks tidak lengkap");
});

// Fixture hitam/beku/senyap: 160x90, 10 fps, audio sinus 48 kHz; murah dibuat dan dianalisis.
// kotakHitam: [[mulai, akhir], ...] detik; senyapAt: idem untuk audio; beku: loop frame ke-20.
async function buatKosong(nama, { detik, kotakHitam = [], senyapAt = [], beku = false, audio = true }) {
  const f = join(tmp, nama);
  const vf = [];
  if (beku) vf.push(`loop=loop=${(detik - 5) * 10}:size=1:start=20`);
  for (const [a, b] of kotakHitam) vf.push(`drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,${a},${b})'`);
  const masukan = ["-f", "lavfi", "-i", `testsrc2=s=160x90:r=10:d=${beku ? 5 : detik}`];
  if (audio) masukan.push("-f", "lavfi", "-i", `sine=frequency=440:duration=${detik}`);
  const opsi = [...masukan];
  if (vf.length) opsi.push("-vf", vf.join(","));
  if (audio && senyapAt.length) opsi.push("-af", senyapAt.map(([a, b]) => `volume=enable='between(t,${a},${b})':volume=0`).join(","));
  opsi.push("-c:v", "libx264", "-pix_fmt", "yuv420p");
  if (audio) opsi.push("-c:a", "aac", "-ar", "48000");
  await ffmpeg(...opsi, f);
  return periksaJson(f);
}

daftar("(g) hitam 3 s di tengah -> PERINGATAN, rentang di tabel dan --json", async () => {
  const r = await buatKosong("hitam-tengah.mp4", { detik: 12, kotakHitam: [[4, 7]] });
  const h = r.cari("hitam");
  tegas(h.status === "PERINGATAN", `hitam ${h.status}: ${h.ringkas}`);
  const x = h.data.tengah[0];
  tegas(x && Math.abs(x.mulai - 4) < 0.3 && Math.abs(x.durasi - 3) < 0.3, `rentang ${JSON.stringify(h.data.tengah)}`);
  tegas(h.rincian.some((t) => /4\.\d+-7\.\d+ s/.test(t)), `rincian ${h.rincian}`);
  tegas(h.wajib === true && h.status !== "GAGAL", "hitam wajib dan bukan GAGAL");
});

daftar("(g2) video hampir seluruhnya hitam -> hitam GAGAL, hasil GAGAL, exit 1", async () => {
  const r = await buatKosong("hitam-penuh.mp4", { detik: 10, kotakHitam: [[0.3, 10]] });
  tegas(status(r, "hitam") === "GAGAL", `hitam ${status(r, "hitam")}`);
  tegas(r.hasil.lolos === false && r.kode === 1, `lolos ${r.hasil.lolos}, exit ${r.kode}`);
  tegas(r.cari("hitam").data.rasio >= 0.9, `rasio ${r.cari("hitam").data.rasio}`);
});

daftar("(g3) hitam di tepi tidak ditandai; senyap di tepi tidak ditandai", async () => {
  // hitam 2,5 s di awal (melebihi 2 s tapi menyentuh awal) dan 0,5 s di akhir; senyap 3,5 s di awal
  const r = await buatKosong("tepi.mp4", { detik: 10, kotakHitam: [[0, 2.5], [9.5, 10]], senyapAt: [[0, 3.5]] });
  const h = r.cari("hitam");
  tegas(h.status === "LOLOS", `hitam ${h.status}: ${h.rincian}`);
  tegas(h.data.rentang.some((x) => x.awal), `rentang ${JSON.stringify(h.data.rentang)}`);
  tegas(status(r, "senyap") === "LOLOS", `senyap ${status(r, "senyap")}: ${r.cari("senyap").rincian}`);
  tegas(r.cari("senyap").data.rentang.some((x) => x.awal), "senyap tepi harus tercatat di data.rentang");
});

daftar("(g4) frame beku 7 s -> beku PERINGATAN (tidak wajib)", async () => {
  const r = await buatKosong("beku.mp4", { detik: 12, beku: true });
  const b = r.cari("beku");
  tegas(b.status === "PERINGATAN" && b.wajib === false, `beku ${b.status} wajib=${b.wajib}`);
  tegas(b.data.rentang[0].durasi >= 6, `rentang ${JSON.stringify(b.data.rentang)}`);
  tegas(status(r, "hitam") === "LOLOS" && status(r, "senyap") === "LOLOS", "hitam dan senyap harus lolos");
});

daftar("(g5) senyap 4 s di tengah -> PERINGATAN; tanpa audio -> LEWATI", async () => {
  const r = await buatKosong("senyap.mp4", { detik: 12, senyapAt: [[4, 8]] });
  const s = r.cari("senyap");
  tegas(s.status === "PERINGATAN" && s.wajib === false, `senyap ${s.status}`);
  tegas(Math.abs(s.data.tengah[0].mulai - 4) < 0.3 && Math.abs(s.data.tengah[0].durasi - 4) < 0.3, `rentang ${JSON.stringify(s.data.tengah)}`);
  const tanpa = await buatKosong("tanpa-audio.mp4", { detik: 6, audio: false });
  tegas(status(tanpa, "senyap") === "LEWATI", `tanpa audio ${status(tanpa, "senyap")}`);
});

// Fixture potongan: 160x90, 10 fps, tanpa audio. Tiap shot = sumber lavfi berbeda (warna datar
// atau pola) sepanjang `n` frame; shot digabung dengan concat (potongan keras) atau xfade.
const WARNA = ["0x2060c0", "0xd0a020", "0x30b060", "0xc03080", "0x80e0e0", "0xe08030"];
function sumberShot(i, n) {
  if (i % 3 === 1) return `testsrc2=s=160x90:r=10:d=${n / 10}`;
  return `color=c=${WARNA[i % WARNA.length]}:s=160x90:r=10:d=${n / 10}`;
}
async function buatShot(nama, panjang) {
  const f = join(tmp, nama);
  const masuk = panjang.flatMap((n, i) => ["-f", "lavfi", "-i", sumberShot(i, n)]);
  const gabung = panjang.map((_, i) => `[${i}:v]format=yuv420p,setsar=1`).map((x, i) => `${x}[v${i}]`).join(";")
    + `;${panjang.map((_, i) => `[v${i}]`).join("")}concat=n=${panjang.length}:v=1:a=0[o]`;
  await ffmpeg(...masuk, "-filter_complex", gabung, "-map", "[o]", "-c:v", "libx264", "-pix_fmt", "yuv420p", f);
  return f;
}
const tulisTimeline = (nama, durasi, butir) => {
  const f = join(tmp, nama);
  writeFileSync(f, JSON.stringify({
    skema: 1, proyek: { lebar: 160, tinggi: 90, fps: 10, durasi },
    track: [{ id: "latar", jenis: "video", butir }],
  }));
  return f;
};
const butirWarna = (id, mulai, durasi, transisi) => ({ id, jenis: "warna", warna: "#2060c0", mulai, durasi, ...(transisi ? { transisi } : {}) });

daftar("(h) potongan keras di frame 30 terdeteksi (toleransi 1 frame); satu shot -> tidak ada potongan", async () => {
  const f = await buatShot("potong2.mp4", [30, 30]);
  const r = await periksaJson(f);
  const p = r.cari("potongan");
  tegas(p.status === "INFO", `potongan ${p.status}: ${p.ringkas}`);
  tegas(p.data.potongan.length === 1 && Math.abs(p.data.potongan[0].frame - 30) <= 1, `potongan ${JSON.stringify(p.data.potongan)}`);
  tegas(p.rincian.some((t) => /frame 30 /.test(t) || /frame 3[01] /.test(t)), `rincian ${p.rincian}`);
  tegas(status(r, "kadens") === "LEWATI", `kadens ${status(r, "kadens")}`);
  const satu = await buatShot("satu.mp4", [40]);
  const s = (await periksaJson(satu)).cari("potongan");
  tegas(s.status === "INFO" && s.data.potongan.length === 0, `satu shot: ${s.status} ${JSON.stringify(s.data.potongan)}`);
});

daftar("(h2) xfade 15 frame tidak terdeteksi sebagai potongan", async () => {
  const f = join(tmp, "xfade.mp4");
  await ffmpeg("-f", "lavfi", "-i", "testsrc2=s=160x90:r=10:d=3", "-f", "lavfi", "-i", "color=c=0xd0a020:s=160x90:r=10:d=3",
    "-filter_complex", "[0:v][1:v]xfade=transition=fade:duration=1.5:offset=1.5,format=yuv420p[o]",
    "-map", "[o]", "-c:v", "libx264", "-pix_fmt", "yuv420p", f);
  const p = (await periksaJson(f)).cari("potongan");
  tegas(p.data.potongan.length === 0, `xfade terdeteksi sebagai potongan: ${JSON.stringify(p.data.potongan)}`);
  // pembanding: tanpa xfade, dua sumber yang sama terdeteksi satu potongan
  const keras = (await periksaJson(await buatShot("keras-pembanding.mp4", [30, 30]))).cari("potongan");
  tegas(keras.data.potongan.length === 1, "pembanding potongan keras harus satu");
});

daftar("(h3) kadens: lima shot sama panjang -> PERINGATAN; panjang bervariasi -> tidak", async () => {
  const sama = await periksaJson(await buatShot("lima-sama.mp4", [20, 20, 20, 20, 20]));
  tegas(sama.cari("potongan").data.potongan.length === 4, `potongan ${JSON.stringify(sama.cari("potongan").data.potongan)}`);
  const k = sama.cari("kadens");
  tegas(k.status === "PERINGATAN" && k.wajib === false, `kadens ${k.status}: ${k.ringkas}`);
  tegas(sama.hasil.lolos === (sama.hasil.pemeriksaan.filter((p) => p.wajib && p.status === "GAGAL").length === 0), "kadens tidak boleh memengaruhi lolos");
  tegas(k.data.shot === 5 && k.data.cv < 0.15, `data ${JSON.stringify(k.data)}`);
  const beda = await periksaJson(await buatShot("lima-beda.mp4", [10, 30, 15, 45, 20]));
  const kb = beda.cari("kadens");
  tegas(kb.status === "LOLOS" && kb.data.cv >= 0.15, `variasi: ${kb.status} ${JSON.stringify(kb.data)}`);
});

daftar("(h4) --timeline: potongan yang dideklarasikan tidak diperingatkan, yang tak dideklarasikan ya; transisi diterima", async () => {
  const f = await buatShot("tl.mp4", [30, 30]);
  const cocok = tulisTimeline("tl-cocok.json", 60, [butirWarna("a", 0, 30), butirWarna("b", 30, 30)]);
  const ok = await periksaJson(f, "--timeline", cocok);
  const pk = ok.cari("potongan");
  tegas(pk.status === "INFO" && pk.data.potongan.length === 1 && pk.data.timeline.takTerduga.length === 0, `cocok: ${pk.status} ${pk.ringkas}`);
  const geser = tulisTimeline("tl-geser.json", 60, [butirWarna("a", 0, 28), butirWarna("b", 28, 32)]);
  const g = (await periksaJson(f, "--timeline", geser)).cari("potongan");
  tegas(g.status === "PERINGATAN" && g.data.timeline.takTerduga.length === 1, `tak terduga: ${g.status} ${g.ringkas}`);
  tegas(g.rincian.length === 1 && g.wajib === false, `rincian ${g.rincian}`);
  const satuFrame = tulisTimeline("tl-1.json", 60, [butirWarna("a", 0, 29), butirWarna("b", 29, 31)]);
  tegas((await periksaJson(f, "--timeline", satuFrame)).cari("potongan").status === "INFO", "selisih 1 frame harus diterima");
  // transisi dideklarasikan yang mencakup potongan: diterima
  const trans = tulisTimeline("tl-trans.json", 75, [butirWarna("a", 0, 40), butirWarna("b", 25, 50, { jenis: "sapu", durasi: 15 })]);
  const t = (await periksaJson(f, "--timeline", trans)).cari("potongan");
  tegas(t.status === "INFO", `transisi: ${t.status} ${t.ringkas}`);
  // --timeline bersama --subtitle (runtime.js dimuat dua jalur) tetap menilai subtitle
  const baikVtt2 = join(tmp, "baik2.vtt");
  writeFileSync(baikVtt2, "WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nHalo awvd\n");
  const gabung = await periksaJson(f, "--timeline", cocok, "--subtitle", baikVtt2);
  tegas(gabung.cari("subtitle")?.status === "LOLOS", `subtitle + timeline: ${JSON.stringify(gabung.cari("subtitle"))}`);
  // tanpa --timeline hanya INFO (sudah diuji di atas); timeline tak valid -> exit 2
  const buruk = join(tmp, "tl-buruk.json");
  writeFileSync(buruk, JSON.stringify({ skema: 1, proyek: { lebar: 160 }, track: [] }));
  const e = await jalankan(["bun", periksa, f, "--timeline", buruk]);
  tegas(e.kode === 2, `timeline tak valid: exit ${e.kode}`);
  const e2 = await jalankan(["bun", periksa, f, "--timeline", join(tmp, "tidak-ada.json")]);
  tegas(e2.kode === 2, `timeline hilang: exit ${e2.kode}`);
});

daftar("(h5) keluaran --json potongan dan kadens stabil dua kali jalan", async () => {
  const f = await buatShot("stabil.mp4", [20, 20, 20, 20, 20]);
  const ambil = async () => {
    const r = await periksaJson(f);
    return JSON.stringify([r.cari("potongan"), r.cari("kadens")]);
  };
  const a = await ambil();
  tegas(a === await ambil(), "keluaran --json potongan/kadens berbeda antar-jalan");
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
