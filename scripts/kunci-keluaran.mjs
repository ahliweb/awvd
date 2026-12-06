/**
 * kunci-keluaran.mjs — kunci eksklusif berkas keluaran render (`<out>.lock`, KP-128).
 *
 * Dua `render.mjs` yang menulis ke `--out` yang sama saling menimpa berkas sementara dan hasil akhir
 * tanpa pesan. Sebelum Chromium diluncurkan, render mengambil kunci ini; render kedua ke jalur yang
 * sama ditolak (kode keluar 4) tanpa menyentuh berkas milik render pertama.
 *
 * - Atomik beserta isinya: isi kunci (JSON: pid, host, mulai, token) ditulis lebih dulu ke berkas
 *   sementara unik (`<out>.lock.baru-<pid>-<token>`) di folder yang sama, lalu dipasang sebagai kunci
 *   dengan `link` (gagal EEXIST bila kunci sudah ada, jadi tetap eksklusif). Pembaca tidak pernah melihat
 *   kunci kosong milik render yang hidup. Berkas sementara dihapus di semua jalur. Bila sistem berkas
 *   tidak mendukung hard link, jatuh ke `open` eksklusif (`wx`) yang lama. Isi kunci hanya untuk
 *   diagnosis dan pemeriksaan kunci basi; tidak memengaruhi keluaran render sedikit pun.
 * - Kunci basi: pemilik (pid) pada host yang sama sudah tidak ada. Pemeriksaan HANYA MEMBACA
 *   (`process.kill(pid, 0)` tidak mengirim sinyal); modul ini tidak pernah menghentikan proses mana pun.
 *   Kunci basi diambil alih dengan peringatan. Bila PID dipakai ulang oleh proses lain, kunci dianggap
 *   masih hidup (aman: render ditolak, bukan ditimpa). Kunci dari host lain dianggap hidup.
 * - Lepas: hanya bila isi berkas masih memuat token pemegangnya, jadi kunci milik render lain tidak
 *   pernah terhapus oleh kesalahan.
 *
 * Karya asli repo ini.
 */
import { closeSync, linkSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { hostname } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

/** Kode keluar render.mjs untuk `--out` yang sedang dikunci render lain. */
export const KODE_KUNCI = 4;
/** Kunci kosong atau tak terbaca lebih muda dari ini dianggap sedang ditulis pemiliknya. */
const UMUR_KUNCI_RUSAK_MS = 10_000;

/** Jalur kunci untuk `--out`: folder dinormalkan lewat realpath supaya dua nama jalur ke berkas yang sama berbagi satu kunci. */
export function jalurKunci(out) {
  const abs = resolve(out);
  let dir = dirname(abs);
  try { dir = realpathSync(dir); } catch {}
  return join(dir, `${basename(abs)}.lock`);
}

/** Apakah proses `pid` ada. Hanya membaca: sinyal 0 tidak dikirim ke proses, hanya memeriksa keberadaan. */
export function prosesHidup(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM"; // ada, tetapi milik pengguna lain
  }
}

function bacaKunci(jalur) {
  let teks;
  try { teks = readFileSync(jalur, "utf8"); } catch (e) { return e.code === "ENOENT" ? { hilang: true } : { rusak: true }; }
  try {
    const d = JSON.parse(teks);
    if (d && typeof d === "object" && Number.isInteger(d.pid) && d.pid > 0) return { isi: d, teks };
  } catch {}
  return { rusak: true };
}

function umurMs(jalur) {
  try { return Date.now() - statSync(jalur).mtimeMs; } catch { return Infinity; }
}

/** Kunci dianggap basi bila pemiliknya terbukti tidak ada (host sama) atau isinya rusak dan sudah lama. */
function basi(jalur, b, host) {
  if (b.rusak) return umurMs(jalur) > UMUR_KUNCI_RUSAK_MS;
  if (b.isi.host !== host) return false;
  return !prosesHidup(b.isi.pid);
}

function uraian(b) {
  if (!b.isi) return "isi kunci tidak terbaca";
  const { pid, host, mulai } = b.isi;
  return `PID ${pid}${host ? ` di ${host}` : ""}${mulai ? `, mulai ${mulai}` : ""}`;
}

/** Galat `link` yang berarti sistem berkas tidak mendukung hard link (bukan kunci yang sudah ada). */
const TANPA_LINK = new Set(["EPERM", "ENOSYS", "ENOTSUP", "EOPNOTSUPP", "EXDEV", "EMLINK"]);

/**
 * Pasang kunci baru secara eksklusif dan atomik beserta isinya. Melempar EEXIST bila kunci sudah ada.
 * Berkas sementara selalu dihapus (berhasil, EEXIST, maupun galat lain).
 */
function pasangKunci(jalur, isi, sementara) {
  try {
    writeFileSync(sementara, isi); // nama unik (token acak): tidak perlu "wx", EEXIST di sini bukan kunci yang sudah ada
    linkSync(sementara, jalur);
  } catch (e) {
    if (!TANPA_LINK.has(e.code)) throw e;
    // cadangan: tanpa hard link; jendela kunci kosong sempit kembali ada, tetapi tetap eksklusif
    const fd = openSync(jalur, "wx");
    try { writeSync(fd, isi); } finally { closeSync(fd); }
  } finally {
    try { rmSync(sementara, { force: true }); } catch {}
  }
}

/**
 * Ambil kunci untuk `out`. Mengembalikan `{ ok: true, jalur, lepas(), peringatan? }` atau
 * `{ ok: false, pesan }` bila dipegang render lain. Galat sistem berkas lain dilempar.
 * `lepas()` aman dipanggil berulang dan dari handler sinyal/exit (sinkron).
 */
export function ambilKunci(out, { pid = process.pid, host = hostname() } = {}) {
  const jalur = jalurKunci(out);
  const token = crypto.randomUUID();
  const isi = JSON.stringify({ pid, host, mulai: new Date().toISOString(), token, out: resolve(out) });
  let peringatan = null;

  for (let percobaan = 0; percobaan < 3; percobaan++) {
    try {
      pasangKunci(jalur, isi, `${jalur}.baru-${pid}-${token.slice(0, 8)}`);
      let lepas_ = false;
      return {
        ok: true,
        jalur,
        peringatan,
        lepas() {
          if (lepas_) return;
          lepas_ = true;
          const b = bacaKunci(jalur);
          if (b.isi && b.isi.token === token) { try { rmSync(jalur, { force: true }); } catch {} }
        },
      };
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    // kunci sudah ada: milik render yang hidup, atau basi
    const b = bacaKunci(jalur);
    if (b.hilang) continue; // dilepas di antara dua pemeriksaan; coba lagi
    if (!basi(jalur, b, host)) {
      return { ok: false, pesan: `${out} sedang dipakai render lain (kunci ${jalur}: ${uraian(b)}). Tunggu sampai selesai, atau pakai --out lain.` };
    }
    // Ambil alih kunci basi: pindahkan dulu ke nama unik (rename atomik), lalu periksa isinya sama dengan
    // yang dinilai basi. Bila ternyata berbeda (render lain mengambilnya lebih dulu), kembalikan dan tolak.
    const sementara = `${jalur}.basi-${pid}-${token.slice(0, 8)}`;
    try { renameSync(jalur, sementara); } catch (e) { if (e.code === "ENOENT") continue; throw e; }
    const lama = bacaKunci(sementara);
    if (lama.teks === b.teks || (lama.rusak && b.rusak)) {
      rmSync(sementara, { force: true });
      peringatan = `kunci basi diambil alih: ${jalur} (${uraian(b)} tidak lagi berjalan)`;
      continue;
    }
    try { linkSync(sementara, jalur); } catch {}
    rmSync(sementara, { force: true });
    return { ok: false, pesan: `${out} sedang dipakai render lain (kunci ${jalur}: ${uraian(lama)}). Tunggu sampai selesai, atau pakai --out lain.` };
  }
  return { ok: false, pesan: `tidak bisa mengambil kunci ${jalur} (berubah terus oleh render lain). Coba lagi.` };
}
