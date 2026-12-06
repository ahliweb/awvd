/*!
 * lottie.js — adaptor Lottie opsional untuk awvd (window.Lottie).
 *
 * Dimuat komposisi setelah runtime.js: <script src=".../scripts/lottie.js"></script>. Menggambar
 * animasi Lottie (JSON bodymovin) lokal tepat per nomor frame komposisi memakai pustaka `lottie-web`
 * (MIT, dependensi opsional awvd): renderer SVG, tanpa autoplay, dan satu `goToAndStop` per frame.
 * Jalur render tidak memakai requestAnimationFrame, Date, timer, maupun jaringan: data animasi dan
 * pustaka dimuat dari berkas lokal (file:), sehingga lolos pemblokiran jaringan renderer.
 * Karya asli repo ini; tidak diturunkan dari proyek lain.
 *
 * API (rincian: docs/lottie.md)
 *   Lottie.muat({ wadah, data | berkas, pustaka?, fps?, aspek? })  -> Promise<kontrol>
 *       wadah    elemen DOM atau selector CSS tempat SVG digambar
 *       data     objek animasi hasil JSON.parse; atau
 *       berkas   URL relatif terhadap dokumen komposisi (fetch dari berkas lokal)
 *       pustaka  URL berkas lottie_svg.min.js; bawaan dicari di node_modules sekitar scripts/
 *       aspek    nilai preserveAspectRatio SVG (bawaan "xMidYMid meet")
 *   kontrol.gambar(frame, { fps, tunda?, kecepatan?, ulang? })  -> frame sumber yang digambar
 *   kontrol.info                                                 -> { fps, ip, op, total, lebar, tinggi }
 *   kontrol.hancurkan()
 *   Lottie.petaFrame(frame, { fpsKomposisi, fpsSumber, total, tunda?, kecepatan?, ulang? })
 *       fungsi murni pemetaan nomor frame komposisi -> frame sumber relatif titik masuk (ip)
 *   Lottie.bacaInfo(data) -> { fps, ip, op, total, lebar, tinggi }   (memvalidasi data)
 */
(function (akar) {
  "use strict";

  function galat(pesan) { throw new Error("lottie.js: " + pesan); }
  function angka(nama, v) {
    if (typeof v !== "number" || !isFinite(v)) galat("'" + nama + "' harus angka terhingga");
    return v;
  }

  // ------------------------------------------------------------ pemetaan frame (murni)
  /**
   * Waktu komposisi (frame / fpsKomposisi) dikalikan `kecepatan` menjadi waktu sumber, lalu dikali
   * fpsSumber. Hasil relatif terhadap titik masuk (ip), dalam [0, total - 1]: `op` pada Lottie
   * eksklusif (seperti After Effects), jadi frame sumber terakhir yang tampil adalah total - 1.
   * Tanpa `ulang`, frame sebelum `tunda` menahan frame pertama dan frame setelah akhir menahan
   * frame terakhir; dengan `ulang`, animasi berputar (modulo total) dari `tunda`.
   * Pecahan dipertahankan (lottie-web menginterpolasi antar-frame sumber) dan dibulatkan ke 1e-6
   * agar bebas dari derau titik-mengambang yang bergantung pada urutan operasi.
   */
  function petaFrame(frame, o) {
    o = o || {};
    var fk = angka("fpsKomposisi", o.fpsKomposisi);
    var fs = angka("fpsSumber", o.fpsSumber);
    var total = angka("total", o.total);
    var tunda = o.tunda == null ? 0 : angka("tunda", o.tunda);
    var kecepatan = o.kecepatan == null ? 1 : angka("kecepatan", o.kecepatan);
    angka("frame", frame);
    if (!(fk > 0)) galat("'fpsKomposisi' harus > 0");
    if (!(fs > 0)) galat("'fpsSumber' harus > 0");
    if (!(total > 0)) galat("'total' harus > 0");
    if (!(kecepatan > 0)) galat("'kecepatan' harus > 0");
    var s = ((frame - tunda) / fk) * kecepatan * fs;
    if (!(s > 0)) s = 0;
    if (o.ulang) s = s % total;
    var akhir = Math.max(0, total - 1);
    if (s > akhir && !o.ulang) s = akhir;
    return Math.round(s * 1e6) / 1e6;
  }

  function bacaInfo(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.layers)) galat("data animasi bukan Lottie (tanpa 'layers')");
    var fps = angka("fr", data.fr), ip = angka("ip", data.ip), op = angka("op", data.op);
    if (!(fps > 0)) galat("'fr' (fps sumber) harus > 0");
    if (!(op > ip)) galat("'op' harus lebih besar dari 'ip'");
    return { fps: fps, ip: ip, op: op, total: op - ip, lebar: angka("w", data.w), tinggi: angka("h", data.h) };
  }

  // ------------------------------------------------------------ pemuatan berkas lokal
  var skripAwal = typeof document !== "undefined" ? document.currentScript : null;
  var dasarSkrip = skripAwal && skripAwal.src ? skripAwal.src.replace(/[^\/]*$/, "") : "";
  var janjiPustaka = null;

  function injeksiSkrip(url) {
    return new Promise(function (selesai, tolak) {
      var s = document.createElement("script");
      s.src = url;
      s.onload = function () { selesai(); };
      s.onerror = function () { tolak(new Error("tidak termuat: " + url)); };
      (document.head || document.documentElement).appendChild(s);
    });
  }

  function muatPustaka(url) {
    if (akar.lottie && typeof akar.lottie.loadAnimation === "function") return Promise.resolve(akar.lottie);
    if (janjiPustaka) return janjiPustaka;
    var kandidat = url ? [url] : dasarSkrip ? [
      dasarSkrip + "../node_modules/lottie-web/build/player/lottie_svg.min.js", // awvd berdiri sendiri
      dasarSkrip + "../../lottie-web/build/player/lottie_svg.min.js",           // awvd di node_modules repo proyek
    ] : [];
    if (!kandidat.length) galat("jalur pustaka lottie-web tidak diketahui; beri opsi 'pustaka'");
    var gagal = [];
    var coba = function (i) {
      if (i >= kandidat.length) return Promise.reject(new Error("lottie.js: pustaka lottie-web tidak ditemukan (" + gagal.join("; ") + "); jalankan bun install atau beri opsi 'pustaka'"));
      return injeksiSkrip(kandidat[i]).then(function () {
        if (!akar.lottie || typeof akar.lottie.loadAnimation !== "function") throw new Error("berkas bukan pustaka lottie-web: " + kandidat[i]);
        return akar.lottie;
      }, function (e) { gagal.push(e.message); return coba(i + 1); });
    };
    janjiPustaka = coba(0);
    janjiPustaka.catch(function () { janjiPustaka = null; });
    return janjiPustaka;
  }

  function ambilData(o) {
    if (o.data != null) return Promise.resolve(o.data);
    if (typeof o.berkas !== "string" || !o.berkas) galat("beri opsi 'data' atau 'berkas'");
    var url = new URL(o.berkas, document.baseURI).href;
    if (!/^file:/i.test(url)) galat("hanya berkas lokal (file:) yang diizinkan: " + o.berkas);
    return fetch(url).then(function (r) {
      if (!r.ok && r.status !== 0) throw new Error("lottie.js: gagal membaca " + o.berkas + " (" + r.status + ")");
      return r.json();
    });
  }

  // ------------------------------------------------------------ muat dan gambar
  function muat(o) {
    o = o || {};
    var wadah = typeof o.wadah === "string" ? document.querySelector(o.wadah) : o.wadah;
    if (!wadah) galat("'wadah' tidak ditemukan");
    return Promise.all([muatPustaka(o.pustaka), ambilData(o)]).then(function (h) {
      var lib = h[0];
      var data = JSON.parse(JSON.stringify(h[1])); // lottie-web memodifikasi data; jangan sentuh milik pemanggil
      var info = bacaInfo(data);
      var anim = lib.loadAnimation({
        container: wadah,
        renderer: "svg",
        loop: false,
        autoplay: false,
        animationData: data,
        rendererSettings: { preserveAspectRatio: o.aspek || "xMidYMid meet", progressiveLoad: false },
      });
      return new Promise(function (selesai, tolak) {
        var beres = false;
        function siap() { if (beres) return; beres = true; selesai(kontrol); }
        var kontrol = {
          info: info,
          gambar: function (frame, c) {
            c = c || {};
            var fk = c.fps != null ? c.fps : o.fps;
            var s = petaFrame(frame, { fpsKomposisi: fk, fpsSumber: info.fps, total: info.total, tunda: c.tunda, kecepatan: c.kecepatan, ulang: c.ulang });
            anim.goToAndStop(s, true);
            return s;
          },
          hancurkan: function () { anim.destroy(); },
        };
        anim.addEventListener("DOMLoaded", siap);
        anim.addEventListener("data_failed", function () { if (!beres) { beres = true; tolak(new Error("lottie.js: data animasi ditolak lottie-web")); } });
        if (anim.isLoaded) siap();
      });
    });
  }

  var api = { muat: muat, petaFrame: petaFrame, bacaInfo: bacaInfo };
  akar.Lottie = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
