#!/usr/bin/env bun
/**
 * awvd / render-segmen.mjs — pekerja internal render.mjs. Bukan antarmuka publik: flag dan
 * keluarannya boleh berubah tanpa pemberitahuan; pakai `bun run render`.
 *
 * Merender satu segmen frame (dari..sampai, inklusif) di proses Chromium sendiri:
 *   pemanasan 2 frame (dibuang) -> tangkap PNG/JPEG -> ffmpeg x264 video-saja (-threads 2)
 *   -> MP4 sementara -> remux ke MPEG-TS (`--out`) untuk digabung `-c copy` oleh render.mjs.
 *
 * Format lain (`--format`, KP-134; bawaan `mp4` = jalur di atas, tidak berubah):
 *   webm : ffmpeg libvpx-vp9 `yuva420p` (alfa), langsung ke `--out` (satu segmen utuh, serial)
 *   gif  : ffmpeg ke berkas antara tanpa rugi, lalu palettegen dan paletteuse (dua-pass) ke `--out`
 *   png  : `--out` adalah FOLDER; tiap tangkapan ditulis apa adanya sebagai `frame-<nomor>.png`
 *          (ffmpeg hanya dipakai bila --skala < 1, untuk memperkecil); `--digit` lebar nomor
 * `--transparan` (webm dan png) membuat latar bawaan halaman transparan saat tangkapan.
 *
 * Dengan `--deps F` (cache segmen): semua berkas lokal yang diminta halaman selama proses ini hidup
 * dicatat, lalu manifest berkas + sha256 ditulis ke F (render-cache.mjs). Hanya mendengarkan peristiwa
 * jaringan; tidak memengaruhi piksel.
 *
 * Protokol ke render.mjs: stdout memuat baris `P <k>` (k = frame selesai di segmen ini); pesan galat
 * ada di stderr; kode keluar 0 berhasil, 1 galat render, 3 permintaan jaringan diblokir, 143 dihentikan.
 * Karya asli repo ini.
 */
import { parseArgs } from "node:util";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cariBrowser } from "./browser.js";
import { buatPelacak } from "./render-cache.mjs";
import { bukaSesi, buatJaring, filterPerkecil, hostAsal, klasifikasiGalat, urlKomposisi } from "./render-sesi.mjs";

// Parameter encode per segmen. Dipatok agar keluaran tidak bergantung jumlah inti mesin:
// -threads 2 membuat x264 memakai jumlah thread tetap (thread otomatis mengubah byte keluaran).
const THREAD_X264 = 2;

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "props-file": { type: "string" },
    dari: { type: "string" },
    sampai: { type: "string" },
    skala: { type: "string" },
    crf: { type: "string" },
    tangkap: { type: "string", default: "png" },
    browser: { type: "string" },
    "izinkan-jaringan": { type: "boolean", default: false },
    cfg: { type: "string" },
    out: { type: "string" },
    md5: { type: "string" },
    deps: { type: "string" },
    format: { type: "string", default: "mp4" },
    transparan: { type: "boolean", default: false },
    digit: { type: "string", default: "6" },
  },
});

const dari = Number(o.dari);
const sampai = Number(o.sampai);
const skala = Number(o.skala);
const crf = Number(o.crf);
const cfgDiharapkan = JSON.parse(o.cfg);
const jaring = buatJaring({ izinkan: o["izinkan-jaringan"], asalKomposisi: hostAsal(positionals[0]) });
const tmpMp4 = `${o.out}.mp4`;
const FORMAT = o.format;
const digit = Number(o.digit);
const tmpAntara = `${o.out}.antara.nut`; // gif: tangkapan tanpa rugi untuk dua pass
const tmpPalet = `${o.out}.palet.png`;
const lacak = o.deps ? buatPelacak() : null;

function argumenFfmpeg({ fps, w, h }) {
  const a = ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps),
    "-c:v", o.tangkap === "jpeg" ? "mjpeg" : "png", "-i", "-", "-map", "0:v"];
  // Crop dulu: dimensi ganjil dipotong 1 px ke genap (yuv420p mewajibkan genap).
  // Lalu RGB penuh (sRGB dari browser) -> YUV BT.709 rentang TV, eksplisit.
  // Skala < 1: perkecil dari tangkapan skala 1 ke w x h (RGB, sebelum konversi warna).
  const perkecil = skala < 1 ? `${filterPerkecil(w, h)},` : "";
  a.push("-vf", `${perkecil}crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`);
  // Profil sesuai YouTube Help "Recommended upload encoding settings": H.264 High,
  // 4:2:0, progresif, B-frame 2, GOP tertutup = setengah fps, SDR BT.709.
  a.push(
    "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-pix_fmt", "yuv420p", "-r", String(fps),
    "-profile:v", "high", "-bf", "2", "-g", String(Math.max(1, Math.round(fps / 2))), "-flags", "+cgop",
    "-threads", String(THREAD_X264),
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-f", "mp4", tmpMp4,
  );
  return a;
}

// Bagian masukan ffmpeg yang sama untuk semua format: rangkaian tangkapan lewat pipa.
const masukanPipa = (fps) => ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(fps),
  "-c:v", o.tangkap === "jpeg" ? "mjpeg" : "png", "-i", "-", "-map", "0:v"];

// webm: VP9 dengan alfa. Konversi warna sama dengan mp4 (RGB penuh -> YUV BT.709 rentang TV) tetapi ke
// yuva420p; alfa dibawa apa adanya (lurus, bukan premultiplied). Parameter dipatok agar byte keluaran tidak
// bergantung mesin: threads 2 tanpa row-mt, auto-alt-ref 0 (wajib untuk alfa), lag-in-frames 0, `-fflags
// +bitexact` + `-map_metadata -1` (tanpa versi aplikasi penulis dan UID acak di wadah).
function argumenWebm({ fps, w, h }) {
  const perkecil = skala < 1 ? `${filterPerkecil(w, h)},` : "";
  return [...masukanPipa(fps),
    "-vf", `${perkecil}crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuva420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
    "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-crf", String(crf), "-b:v", "0", "-deadline", "good", "-cpu-used", "2",
    "-row-mt", "0", "-tile-columns", "0", "-threads", String(THREAD_X264), "-auto-alt-ref", "0", "-lag-in-frames", "0",
    "-g", String(Math.max(1, Math.round(fps / 2) * 4)),
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-fps_mode", "passthrough", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-f", "webm", o.out];
}

// gif pass 0: tangkapan (diperkecil bila skala < 1) disimpan tanpa rugi di berkas antara, RGB tanpa alfa.
function argumenGifAntara({ fps, w, h }) {
  const perkecil = skala < 1 ? `${filterPerkecil(w, h)},` : "";
  return [...masukanPipa(fps), "-vf", `${perkecil}format=rgb24`, "-c:v", "png", "-fps_mode", "passthrough", "-f", "nut", tmpAntara];
}
// gif pass 1 dan 2: palet 256 warna dari statistik SELURUH frame, lalu dither bayer tetap. Parameter dipatok.
const ARGUMEN_PALET = ["-hide_banner", "-loglevel", "error", "-y", "-i", tmpAntara,
  "-vf", "palettegen=max_colors=256:stats_mode=full", "-frames:v", "1", "-update", "1", tmpPalet];
const ARGUMEN_GIF = ["-hide_banner", "-loglevel", "error", "-y", "-i", tmpAntara, "-i", tmpPalet,
  "-filter_complex", "[0:v][1:v]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle",
  "-fps_mode", "passthrough", "-loop", "0", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:v", "+bitexact", "-f", "gif", o.out];

// png dengan --skala < 1: perkecil lewat ffmpeg (filter yang sama dengan mode video), alfa dipertahankan.
function argumenPngKecil({ fps, w, h }) {
  return [...masukanPipa(fps), "-vf", filterPerkecil(w, h), "-c:v", "png", "-pix_fmt", "rgba", "-fps_mode", "passthrough",
    "-start_number", String(dari), "-f", "image2", join(o.out, `frame-%0${digit}d.png`)];
}

const namaFramePng = (n) => `frame-${String(n).padStart(digit, "0")}.png`;

let sesi = null;
let ffmpeg = null;
let kodeKeluar = 0;

async function bersihkan() {
  if (ffmpeg && ffmpeg.exitCode === null) {
    // SIGKILL: ffmpeg menahan stdin terbuka dan tidak keluar karena SIGTERM; keluarannya memang dibuang
    try { ffmpeg.kill("SIGKILL"); } catch {}
    await ffmpeg.exited.catch(() => {});
  }
  if (sesi) await sesi.tutup();
  for (const f of [tmpMp4, tmpAntara, tmpPalet]) { try { unlinkSync(f); } catch {} }
}

async function jalankanFfmpegTahap(argumen, nama) {
  const p = Bun.spawn(["ffmpeg", ...argumen], { stdout: "ignore", stderr: "pipe" });
  const [galat, kode] = await Promise.all([new Response(p.stderr).text(), p.exited]);
  if (kode !== 0) throw new Error(`ffmpeg ${nama} segmen ${dari}..${sampai} gagal (exit ${kode}):\n${galat.trim()}`);
}

// render.mjs menghentikan pekerja (SIGTERM) saat pekerja lain gagal atau pengguna menekan Ctrl+C
process.on("SIGTERM", () => { bersihkan().finally(() => process.exit(143)); });

try {
  const props = JSON.parse(readFileSync(o["props-file"], "utf8"));
  sesi = await bukaSesi({
    url: urlKomposisi(positionals[0]),
    props,
    exe: cariBrowser(o.browser),
    jaring,
    skalaRaster: Math.max(skala, 1),
    tangkap: o.tangkap,
    ...(o.transparan ? { transparan: true } : {}),
    log: (s) => console.error(s),
    lacak,
  });
  const { cfg } = sesi;
  for (const k of Object.keys(cfgDiharapkan)) {
    if (cfg[k] !== cfgDiharapkan[k]) throw new Error(`window.video.${k} berubah antar proses (${cfgDiharapkan[k]} lalu ${cfg[k]}); komposisi harus deterministik`);
  }
  if (sampai >= cfg.durationInFrames) throw new Error(`segmen ${dari}..${sampai} di luar komposisi 0..${cfg.durationInFrames - 1}`);
  const lebar = Math.round(cfg.width * skala);
  const tinggi = Math.round(cfg.height * skala);

  await sesi.hangatkan(dari);

  // png tanpa pengecilan tidak memakai ffmpeg: tangkapan Chromium ditulis apa adanya
  const pakaiFfmpeg = FORMAT !== "png" || skala < 1;
  const argumen = { mp4: argumenFfmpeg, webm: argumenWebm, gif: argumenGifAntara, png: argumenPngKecil }[FORMAT];
  let stderrFfmpeg = Promise.resolve("");
  let ffmpegMati = false;
  if (pakaiFfmpeg) {
    ffmpeg = Bun.spawn(["ffmpeg", ...argumen({ fps: cfg.fps, w: lebar, h: tinggi })], {
      stdin: "pipe", stdout: "ignore", stderr: "pipe",
    });
    stderrFfmpeg = new Response(ffmpeg.stderr).text(); // kuras agar tidak buntu
    ffmpeg.exited.then(() => { ffmpegMati = true; });
  }

  const md5 = o.md5 ? [] : null;
  for (let n = dari; n <= sampai; n++) {
    if (ffmpegMati) break;
    const buf = await sesi.ambil(n);
    if (md5) md5.push(`${n} ${new Bun.CryptoHasher("md5").update(buf).digest("hex")}`);
    if (ffmpeg) {
      ffmpeg.stdin.write(buf);
      await ffmpeg.stdin.flush();
    } else {
      await Bun.write(join(o.out, namaFramePng(n)), buf);
    }
    process.stdout.write(`P ${n - dari + 1}\n`);
  }
  await sesi.sinkron();
  jaring.periksa();
  if (lacak) {
    const alasanDom = await sesi.periksaDom();
    if (alasanDom) lacak.tidakBisa(alasanDom);
    await lacak.tulis(o.deps);
  }
  if (ffmpeg) {
    await ffmpeg.stdin.end();
    const kode = await ffmpeg.exited;
    const pesanFfmpeg = (await stderrFfmpeg).trim();
    if (kode !== 0) throw new Error(`ffmpeg gagal (exit ${kode}):\n${pesanFfmpeg}`);
    if (pesanFfmpeg) console.error(pesanFfmpeg);
  }
  if (md5) writeFileSync(o.md5, `${md5.join("\n")}\n`);

  if (FORMAT === "mp4") {
    // MP4 -> MPEG-TS tanpa encode ulang: render.mjs menggabung segmen lewat concat demuxer `-c copy`
    const remux = Bun.spawn(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", tmpMp4,
      "-c", "copy", "-bsf:v", "h264_mp4toannexb", "-f", "mpegts", o.out], { stdout: "ignore", stderr: "pipe" });
    const [galatRemux, kodeRemux] = await Promise.all([new Response(remux.stderr).text(), remux.exited]);
    if (kodeRemux !== 0) throw new Error(`ffmpeg remux segmen ${dari}..${sampai} gagal (exit ${kodeRemux}):\n${galatRemux.trim()}`);
  } else if (FORMAT === "gif") {
    await jalankanFfmpegTahap(ARGUMEN_PALET, "palettegen");
    await jalankanFfmpegTahap(ARGUMEN_GIF, "paletteuse");
  }
} catch (e) {
  const { kode, pesan } = klasifikasiGalat(jaring, e);
  console.error(pesan);
  kodeKeluar = kode;
} finally {
  await bersihkan();
}
process.exit(kodeKeluar);
