/**
 * awvd / render-sesi.mjs — sesi browser bersama untuk render.mjs dan render-segmen.mjs.
 *
 * Satu sesi = satu proses Chromium headless + satu halaman komposisi: pemblokiran jaringan,
 * pemuatan eksplisit font dan gambar, penangkapan frame lewat CDP, dan pemanasan. Dipakai oleh
 * orkestrator (probe konfigurasi dan mode --still) dan oleh setiap pekerja segmen, sehingga
 * semua proses menangkap piksel dengan jalur kode yang sama.
 * Karya asli repo ini.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

export const BATAS_WAKTU_VIDEO_MS = 15000;
/** Batas tunggu `<img>` yang baru dibuat atau berganti src di dalam render(), per tangkapan (KP-145). */
export const BATAS_GAMBAR_MS = 15000;
/** Jumlah frame pemanasan (dirender, ditangkap, dibuang) sebelum setiap segmen atau still. */
export const JUMLAH_PEMANASAN = 2;
/** Kualitas JPEG untuk --tangkap jpeg (deterministik di Chromium yang sama, lossy). */
export const KUALITAS_JPEG = 95;

const BATAS_DAFTAR_BLOKIR = 20;

// -------------------------------------------------------------- motion blur sub-frame
/** Sudut rana bawaan `--blur-gerak` (derajat): rana terbuka separuh durasi frame, seperti kamera film 180 derajat. */
export const SUDUT_RANA_BAWAAN = 180;
/** Rentang jumlah sampel sub-frame per frame untuk `--blur-gerak N`. */
export const SAMPEL_BLUR_MIN = 2;
export const SAMPEL_BLUR_MAKS = 16;

/**
 * Frame pecahan (relatif terhadap nomor frame, bukan absolut) untuk N sampel pada sudut rana tertentu.
 * Rana terbuka s = sudut / 360 frame, DIPUSATKAN pada instan frame (offset 0 = isi frame tanpa blur). Interval
 * rana dibagi N bagian sama panjang dan sampel k diambil di tengah bagian ke-k:
 *   offset(k) = ((2k + 1) / (2N) - 1/2) * s   untuk k = 0..N-1
 * Offsetnya simetris terhadap 0 dan seluruhnya di [-s/2, s/2], jadi sudut <= 360 menjaga frame pecahan di
 * dalam [n - 0,5; n + 0,5] (rentang yang diterima renderFrame). Bobot rata (rana kotak); perata-rataan di ffmpeg.
 */
export function offsetSampel(jumlah, sudut = SUDUT_RANA_BAWAAN) {
  const s = sudut / 360;
  return Array.from({ length: jumlah }, (_, k) => ((2 * k + 1) / (2 * jumlah) - 0.5) * s);
}

// ---------------------------------------------------------------- URL komposisi
/** @throws {Error} dengan properti kode = 2 bila berkas komposisi tidak ada */
export function urlKomposisi(arg) {
  if (/^https?:\/\//i.test(arg) || /^file:\/\//i.test(arg)) return arg;
  const p = resolve(arg);
  if (!existsSync(p)) throw Object.assign(new Error(`komposisi tidak ditemukan: ${arg}`), { kode: 2 });
  return pathToFileURL(p).href;
}

export function hostAsal(arg) {
  if (!/^https?:\/\//i.test(arg)) return null;
  try { return new URL(arg).host; } catch { return null; }
}

function samaAsal(asalKomposisi, url) {
  if (!asalKomposisi) return false;
  try {
    const u = new URL(url);
    return /^(?:https?|wss?):$/.test(u.protocol) && u.host === asalKomposisi;
  } catch {
    return false;
  }
}

// --------------------------------------------------------------------- jaringan
/**
 * Pencatat permintaan jaringan yang diblokir. Hanya skema lokal (file, data, about, blob) yang lolos
 * tanpa dicegat; selebihnya (http, https, ws, wss, ftp, ...) dicegat context.route / routeWebSocket,
 * dibatalkan, dan dicatat. Route saja tidak menutup WebSocket, jadi keduanya dipasang.
 */
export function buatJaring({ izinkan = false, asalKomposisi = null } = {}) {
  const diblokir = new Map(); // "METODE url" -> { metode, url, jenis }
  const jaring = {
    izinkan,
    asalKomposisi,
    diblokir,
    catat(metode, url, jenis) {
      const kunci = `${metode} ${url}`;
      if (!diblokir.has(kunci)) diblokir.set(kunci, { metode, url, jenis });
    },
    ada: () => !izinkan && diblokir.size > 0,
    pesan() {
      const daftar = [...diblokir.values()];
      const baris = daftar.slice(0, BATAS_DAFTAR_BLOKIR).map((d) => `  ${d.metode} ${d.url} (${d.jenis})`);
      if (daftar.length > BATAS_DAFTAR_BLOKIR) baris.push(`  ... dan ${daftar.length - BATAS_DAFTAR_BLOKIR} lainnya`);
      return `${daftar.length} permintaan jaringan diblokir (hanya file:, data:, about:, blob: yang diizinkan):\n${baris.join("\n")}\n` +
        "Pakai aset lokal yang tercatat (bun run aset); --izinkan-jaringan hanya untuk pratinjau, bukan rilis.";
    },
    periksa() {
      if (jaring.ada()) throw new JaringanDiblokir(jaring.pesan());
    },
  };
  return jaring;
}

export class JaringanDiblokir extends Error {
  constructor(pesan) {
    super(pesan);
    this.kode = 3;
  }
}

async function pasangPemblokiranJaringan(context, jaring) {
  await context.route(/^(?!(?:file|data|about|blob):)/i, (route) => {
    const req = route.request();
    if (samaAsal(jaring.asalKomposisi, req.url())) return route.continue();
    jaring.catat(req.method(), req.url(), req.resourceType());
    return route.abort("blockedbyclient");
  });
  await context.routeWebSocket(/.*/, (ws) => {
    if (samaAsal(jaring.asalKomposisi, ws.url())) {
      ws.connectToServer();
      return;
    }
    jaring.catat("WS", ws.url(), "websocket");
    ws.close({ code: 1008, reason: "diblokir awvd" });
  });
}

/**
 * Ubah galat menjadi { kode, pesan } sesuai kontrak kode keluar: permintaan yang diblokir hampir selalu
 * penyebab utama (kode 3); galat lain hanya dampaknya.
 */
export function klasifikasiGalat(jaring, e) {
  if (jaring.ada()) {
    let pesan = `render.mjs: ${jaring.pesan()}`;
    if (!(e instanceof JaringanDiblokir)) pesan += `\ngalat yang menyertai: ${e.message}`;
    return { kode: 3, pesan };
  }
  return { kode: 1, pesan: `render.mjs: ${e.message}` };
}

// ------------------------------------------------------------------ filter video
/** Filter perkecil deterministik (swscale lanczos, pembulatan akurat) untuk skala < 1. */
export const filterPerkecil = (w, h) => `scale=${w}:${h}:flags=lanczos+accurate_rnd+full_chroma_int`;

// ------------------------------------------------------------------------ sesi
/**
 * Buka sesi: luncurkan Chromium, pasang pemblokiran jaringan, buka komposisi, tunggu window.video,
 * muat font dan gambar. Bila gagal di tengah jalan, browser ditutup sebelum galat dilempar.
 *
 * @param {object} p
 * @param {string} p.url URL komposisi (hasil urlKomposisi)
 * @param {object} p.props objek props (window.videoProps)
 * @param {string} p.exe jalur Chromium
 * @param {ReturnType<typeof buatJaring>} p.jaring
 * @param {number} p.skalaRaster faktor clip.scale (>= 1)
 * @param {"png"|"jpeg"} [p.tangkap]
 * @param {boolean} [p.transparan] latar bawaan halaman dibuat transparan saat tangkapan (CDP
 *   Emulation.setDefaultBackgroundColorOverride, alfa 0), jadi PNG tangkapan memuat alfa asli untuk bagian halaman
 *   yang tidak dilukis komposisi. Hanya dipakai `--format webm|png` (KP-134); bawaan false = jalur lama persis
 *   (latar putih bawaan Chromium), tanpa satu pun panggilan CDP tambahan.
 * @param {number} [p.batasGambarMs] batas tunggu `<img>` yang baru muncul atau berganti src setelah renderFrame
 *   (bawaan BATAS_GAMBAR_MS = 15 detik); lewat batas, `ambil` gagal (kode keluar 1) alih-alih menangkap frame
 *   dengan gambar yang belum tergambar (KP-145)
 * @param {(s: string) => void} [p.log] penerima pesan halaman (bawaan console.error)
 * @param {{catat(url: string): void, tidakBisa(alasan: string): void}} [p.lacak] pelacak berkas untuk cache
 *   segmen (render-cache.mjs); hanya mendengarkan peristiwa jaringan, tidak mengubah halaman atau keluaran
 *
 * Objek sesi yang dikembalikan: { cfg, subFrame, versiBrowser, periksaDom, ambil, hangatkan, jaring, sinkron, tutup,
 * evaluasi }. `ambil(n, pecahan = false)`: dengan pecahan true, n boleh pecahan (sampel motion blur; lihat offsetSampel). `evaluasi(fn, arg)` adalah hook baca-saja untuk alat pemeriksa seperti cek.mjs (KP-125):
 *   - `fn` HARUS fungsi JavaScript (bukan string) yang ditulis di kode awvd sendiri. Teks fungsi dikirim ke
 *     halaman, jadi `fn` tidak boleh merujuk variabel di luar dirinya. Fungsi dari input pengguna (props,
 *     argumen CLI, berkas komposisi) tidak boleh dilewatkan; string ditolak dengan TypeError.
 *   - `arg` satu nilai JSON-aman (opsional); hasilnya JSON-aman dan dikembalikan apa adanya.
 *   - `fn` hanya membaca halaman: tidak mengubah DOM, tidak memasang timer atau pendengar peristiwa, dan
 *     tidak memanggil window.video.renderFrame. Hook tidak memengaruhi `ambil`, `hangatkan`, `sinkron`,
 *     maupun byte tangkapan; render.mjs, render-segmen.mjs, dan lembar.mjs tidak memakainya.
 *   - Dipanggil di antara dua `ambil`, halaman tepat berada pada frame yang baru dirender.
 */
export async function bukaSesi({ url, props, exe, jaring, skalaRaster, tangkap = "png", transparan = false, batasGambarMs = BATAS_GAMBAR_MS, log = (s) => console.error(s), lacak = null }) {
  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    args: [
      "--allow-file-access-from-files", // fetch()/font dari file:// bertetangga
      "--force-color-profile=srgb",
      "--font-render-hinting=none",
      "--hide-scrollbars",
      // Raster parsial menggambar ulang hanya bagian tile yang tak valid di atas isi tangkapan sebelumnya,
      // sehingga piksel sebuah frame bergantung pada riwayat tangkapan (urutan, lompatan, awal-dingin).
      // Dengan raster penuh tangkapan frame N sama untuk urutan apa pun (KP-116, uji-independensi-frame.mjs).
      "--disable-partial-raster",
    ],
  }).catch((e) => { throw new Error(`gagal meluncurkan browser (${exe}): ${e.message}`); });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    if (!jaring.izinkan) await pasangPemblokiranJaringan(context, jaring);
    if (lacak) {
      // semua permintaan konteks (dokumen, skrip, CSS, font, gambar, media, fetch, iframe, worker; juga
      // yang gagal) dicatat; skema lokal selain file: tak punya isi di disk yang perlu dilacak
      context.on("request", (r) => {
        const u = r.url();
        if (/^file:/i.test(u)) lacak.catat(u);
        else if (!/^(?:data|about|blob):/i.test(u)) lacak.tidakBisa(`permintaan non-lokal: ${u}`);
      });
      context.on("serviceworker", () => lacak.tidakBisa("service worker"));
    }
    const page = await context.newPage();
    if (lacak) {
      page.on("worker", (w) => lacak.tidakBisa(`Web Worker: ${w.url()}`));
      page.on("popup", () => lacak.tidakBisa("jendela popup"));
    }
    page.on("pageerror", (e) => log(`[halaman] galat: ${e.message}`));
    page.on("console", (m) => {
      // pemblokiran jaringan sudah dilaporkan lengkap di akhir; jangan dobel dengan galat sumber per permintaan
      if (m.type() === "error" && !(!jaring.izinkan && /ERR_BLOCKED_BY_CLIENT/.test(m.text()))) log(`[halaman] ${m.text()}`);
    });
    await page.addInitScript((p) => { window.videoProps = p; }, props);
    try {
      await page.goto(url, { waitUntil: "load", timeout: 30000 });
    } catch (e) {
      throw new Error(`gagal membuka ${url}: ${e.message}`);
    }

    try {
      await page.waitForFunction(
        () => window.video && typeof window.video.renderFrame === "function",
        null,
        { timeout: BATAS_WAKTU_VIDEO_MS },
      );
    } catch {
      throw new Error(
        `window.video tidak terdefinisi dalam ${BATAS_WAKTU_VIDEO_MS / 1000} detik. ` +
        "Pastikan komposisi memuat runtime.js dan memanggil defineVideo(...).",
      );
    }
    const { subFrame, ...cfg } = await page.evaluate(() => {
      const v = window.video;
      return { width: v.width, height: v.height, fps: v.fps, durationInFrames: v.durationInFrames, subFrame: v.subFrame === true };
    });
    for (const k of ["width", "height", "fps", "durationInFrames"]) {
      if (!Number.isFinite(cfg[k]) || cfg[k] <= 0) throw new Error(`window.video.${k} tidak valid: ${cfg[k]}`);
    }
    await page.setViewportSize({ width: cfg.width, height: cfg.height });

    // Muat eksplisit setiap @font-face sebelum frame pertama. `document.fonts.ready` saja tidak
    // memuat face yang belum dipakai DOM awal, sehingga elemen berfont yang dibuat di render()
    // bisa tertangkap dengan font cadangan lalu bergeser (uji lokal: lebar 168,6 px -> 189,8 px).
    const fontGagal = await page.evaluate(async () => {
      const muka = [...document.fonts];
      const hasil = await Promise.allSettled(muka.map((f) => f.load()));
      await document.fonts.ready;
      const gagalMuat = muka
        .filter((f, i) => hasil[i].status === "rejected" || f.status === "error")
        .map((f) => `${f.family} (bobot ${f.weight}, gaya ${f.style})`);
      // tunggu gambar siap
      const imgs = [...document.images];
      for (const v of document.querySelectorAll("video[poster]")) {
        const im = new Image();
        im.src = v.poster;
        imgs.push(im);
      }
      await Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise((ok) => {
        im.addEventListener("load", ok, { once: true });
        im.addEventListener("error", ok, { once: true });
      }))));
      await Promise.all(imgs.map((im) => (im.decode ? im.decode().catch(() => {}) : null)));
      return gagalMuat;
    });
    jaring.periksa(); // pesan "diblokir" lebih jelas daripada "gambar/font gagal dimuat"
    if (fontGagal.length) throw new Error(`font gagal dimuat: ${fontGagal.join(", ")}. Periksa url() di @font-face (berkas lokal, format didukung Chromium).`);
    const rusak = await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.currentSrc || i.src));
    if (rusak.length) throw new Error(`gambar gagal dimuat: ${rusak.join(", ")}`);

    // Tangkap via CDP. PNG lossless (optimizeForSpeed mengurangi kompresi: lebih cepat, berkas lebih besar);
    // JPEG hanya untuk pratinjau draf (--tangkap jpeg).
    const cdp = await context.newCDPSession(page);
    if (transparan) await cdp.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    const param = tangkap === "jpeg" ? { format: "jpeg", quality: KUALITAS_JPEG } : { format: "png", optimizeForSpeed: true };
    // `pecahan` true: frame pecahan untuk sampel motion blur (hanya komposisi ber-subFrame, lihat runtime.js);
    // bawaan false memanggil renderFrame(n) persis seperti sebelumnya.
    const ambil = async (n, pecahan = false) => {
      const macet = await page.evaluate(async ([f, pecahanHalaman, batasMs]) => {
        await window.video.renderFrame(f, pecahanHalaman ? { pecahan: true } : undefined);
        // jaring pengaman: face yang baru ditambahkan di dalam render() dimuat sebelum tangkapan
        const fs = document.fonts;
        if (fs.size) {
          const belum = [...fs].filter((x) => x.status === "unloaded" || x.status === "loading");
          if (belum.length) await Promise.allSettled(belum.map((x) => x.load()));
          if (fs.status === "loading") await fs.ready;
        }
        // jaring pengaman gambar (KP-145): `<img>` yang baru muncul di DOM atau berganti src di dalam render()
        // dimuat dan didekode asinkron oleh Chromium, jadi tangkapan pertama yang memakainya, pada mesin
        // berbeban, bisa terjadi sebelum gambar tergambar. Tiap pasangan (elemen, sumber) ditunggu sekali:
        // load atau error (gambar rusak tidak menahan), lalu decode(). loading="lazy" dilewati karena
        // Chromium sengaja tidak memuatnya sampai mendekati viewport. Membaca saja: DOM tidak diubah.
        const kunci = Symbol.for("awvd.gambarDitunggu");
        const dilihat = window[kunci] || (window[kunci] = new WeakMap());
        const baru = [];
        for (const im of document.images) {
          if (im.loading === "lazy") continue;
          const sumber = im.currentSrc || im.src;
          if (!sumber) continue;
          let set = dilihat.get(im);
          if (!set) dilihat.set(im, (set = new Set()));
          if (set.has(sumber)) continue;
          set.add(sumber);
          baru.push(im);
        }
        if (!baru.length) return [];
        let pewaktu;
        const lewatBatas = new Promise((ok) => { pewaktu = setTimeout(() => ok(false), batasMs); });
        const selesai = new Set();
        const siap = Promise.all(baru.map(async (im) => {
          if (!im.complete) {
            await new Promise((ok) => {
              im.addEventListener("load", ok, { once: true });
              im.addEventListener("error", ok, { once: true });
            });
          }
          if (im.naturalWidth && im.decode) await im.decode().catch(() => {});
          selesai.add(im);
        })).then(() => true);
        const tepat = await Promise.race([siap, lewatBatas]);
        clearTimeout(pewaktu);
        return tepat ? [] : baru.filter((im) => !selesai.has(im)).map((im) => im.currentSrc || im.src);
      }, [n, pecahan, batasGambarMs]);
      if (macet.length) {
        throw new Error(
          `gambar belum selesai dimuat dalam ${String(batasGambarMs / 1000).replace(".", ",")} detik setelah renderFrame(${n}): ${macet.join(", ")}. ` +
          "Pra-muat gambar di luar render() atau periksa sumbernya; tangkapan tanpa gambar tidak deterministik.",
        );
      }
      const { data } = await cdp.send("Page.captureScreenshot", {
        ...param,
        // skala >= 1 lewat clip.scale: layout tetap w x h, raster dibuat ulang tajam pada ukuran akhir
        clip: { x: 0, y: 0, width: cfg.width, height: cfg.height, scale: skalaRaster },
      });
      jaring.periksa();
      return Buffer.from(data, "base64");
    };

    // Pemanasan: render dan tangkap dua frame terdekat sebelum `mulai` (dua frame pertama komposisi bila
    // `mulai` < 2), lalu buang hasilnya. Sebelum raster parsial dimatikan, dua tangkapan pertama sebuah
    // proses Chromium dapat berbeda beberapa piksel dari frame yang sama di tengah proses (efek awal-dingin);
    // kini terukur sama (KP-116), tetapi pemanasan dipertahankan sebagai jaring pengaman (mencabutnya
    // keputusan terpisah).
    const hangatkan = async (mulai) => {
      const awal = Math.max(0, mulai - JUMLAH_PEMANASAN);
      for (let n = awal; n < awal + JUMLAH_PEMANASAN && n < cfg.durationInFrames; n++) await ambil(n);
    };

    return {
      cfg,
      /** Komposisi menyatakan defineVideo({ subFrame: true }); bukan bagian cfg agar kunci cache tak berubah. */
      subFrame,
      versiBrowser: browser.version(),
      /** Elemen yang isinya tak terlacak lengkap lewat peristiwa jaringan; teks alasan atau null. */
      periksaDom: async () => {
        const n = await page.evaluate(() => document.querySelectorAll("iframe,frame,video,audio,object,embed").length);
        return n > 0 ? `${n} elemen iframe/video/audio/object/embed di halaman` : null;
      },
      ambil,
      hangatkan,
      jaring,
      /** Lewatkan satu putaran halaman: pastikan catatan permintaan frame terakhir sudah masuk. */
      sinkron: () => page.evaluate(() => 0),
      /** Jalankan fungsi baca-saja milik awvd di halaman komposisi (kontrak di komentar bukaSesi, KP-125). */
      evaluasi: (fn, arg) => {
        if (typeof fn !== "function") throw new TypeError("evaluasi: fn harus fungsi (kode awvd), bukan string atau nilai lain");
        return page.evaluate(fn, arg);
      },
      tutup: () => browser.close().catch(() => {}),
    };
  } catch (e) {
    await browser.close().catch(() => {});
    throw e;
  }
}
