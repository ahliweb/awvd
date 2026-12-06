/*!
 * kamera.js — kamera kanvas kontinu ("satu pengambilan") untuk awvd.
 *
 * Dimuat komposisi SETELAH runtime.js: <script src=".../scripts/kamera.js"></script>, lalu dipakai
 * lewat window.Kamera. Memakai keyframe, kurvaMonoton, benihDidih, dan acak dari runtime.js.
 * Semua fungsi MURNI dari nomor frame: tanpa Date.now(), Math.random(), timer, CSS animation.
 * Karya asli repo ini. Ide umum (kamera tunggal yang bergerak melintasi kanvas besar dari
 * ketukan ke ketukan, tanpa potong) hanya gagasan; tidak ada kode, nama, atau angka proyek lain.
 *
 * MODEL
 *   Dunia 2D (piksel dunia, y ke bawah). Keadaan kamera: { x, y, zoom, rot } dengan (x, y) =
 *   titik dunia yang tepat di pusat bingkai, zoom > 0 (1 = piksel dunia = piksel layar), dan rot
 *   (derajat, searah jarum jam, di sekitar pusat bingkai). Layar = pusat + getar + R(rot) * zoom * (p - c).
 *   Lapisan dunia diberi transform-origin 0 0 dan `transform` dari jalur().
 *
 * API (rincian: docs/kamera-kontinu.md)
 *   jalur(frame, titik [{ pada, x, y, zoom = 1, rot = 0, easing }], { lebar, tinggi, fps, mulus,
 *         kurangiGerak, getar }) -> { x, y, zoom, rot, lebar, tinggi, gx, gy, transform,
 *         transformOrigin, kurangiGerak }
 *   keLayar(keadaan, { x, y }) -> { x, y }       titik dunia -> piksel layar
 *   keDunia(keadaan, { x, y }) -> { x, y }       piksel layar -> titik dunia (kebalikan tepat)
 *   bingkaiKe({ x, y, w, h }, { lebar, tinggi, margin = 0, rot = 0 }) -> keadaan yang memusatkan kotak
 *   getar(frame, { kunci, besar, fps, fpsGetar = 12, langkah = 0.5 }) -> { x, y } (piksel layar)
 *   periksaLaju(titik, { lebar, tinggi, fps, mulus }) -> { ok, peringatan[], segmen[], ambang }
 *   ambang  -> ambang peringatan laju
 */
(function (akar) {
  "use strict";

  // Ambang peringatan laju. Zoom 15 %/detik dan pan 25 % lebar/detik SAMA dengan peringatan
  // Transisi.kamera (scripts/transisi.js, fungsi kamera: "ambang keputusan desain"); disalin
  // sebagai angka supaya modul ini mandiri, dan uji-kamera.mjs memeriksa keselarasannya.
  // Ambang rotasi 20 derajat/detik adalah keputusan desain baru (KP-119).
  var AMBANG = { zoomPerDetik: 0.15, panLebarPerDetik: 0.25, rotDerajatPerDetik: 20 };

  function galat(fn, pesan) { throw new Error("Kamera." + fn + ": " + pesan); }
  function ok(v) { return typeof v === "number" && isFinite(v); }
  function r(n, d) {
    var k = Math.pow(10, d == null ? 4 : d);
    var v = Math.round(n * k) / k;
    return v === 0 ? 0 : v; // hindari -0
  }
  function runtime(fn) {
    var rt = akar.VideoTerprogram || (typeof require === "function" ? require("./runtime.js") : null);
    if (!rt || !rt.keyframe || !rt.kurvaMonoton || !rt.benihDidih) {
      galat(fn, "runtime.js (keyframe, kurvaMonoton, benihDidih) harus dimuat lebih dulu");
    }
    return rt;
  }

  function cekUkuran(fn, o) {
    if (!o || typeof o !== "object") galat(fn, "butuh opsi { lebar, tinggi }");
    if (!ok(o.lebar) || o.lebar <= 0) galat(fn, "'lebar' harus angka positif");
    if (!ok(o.tinggi) || o.tinggi <= 0) galat(fn, "'tinggi' harus angka positif");
  }

  function cekTitik(fn, titik) {
    if (!Array.isArray(titik) || titik.length < 1) galat(fn, "butuh >= 1 titik { pada, x, y }");
    titik.forEach(function (t, i) {
      var l = "titik[" + i + "]";
      if (!t || typeof t !== "object") galat(fn, l + " harus objek");
      if (!ok(t.pada)) galat(fn, l + ".pada harus angka terhingga");
      if (i > 0 && !(t.pada > titik[i - 1].pada)) galat(fn, "pada harus naik tegas (" + l + ")");
      if (!ok(t.x) || !ok(t.y)) galat(fn, l + ".x dan .y harus angka terhingga");
      if (t.zoom != null && (!ok(t.zoom) || t.zoom <= 0)) galat(fn, l + ".zoom harus angka positif");
      if (t.rot != null && !ok(t.rot)) galat(fn, l + ".rot harus angka terhingga");
    });
  }

  // Keadaan di frame tertentu tanpa getar, dari titik kunci. zoom diinterpolasi di ruang log
  // supaya zoom terasa seragam (rasio tetap per frame).
  function keadaanDasar(rt, fn, frame, titik, mulus, kurangi) {
    function nilai(t) { return [t.x, t.y, Math.log(t.zoom == null ? 1 : t.zoom), t.rot == null ? 0 : t.rot]; }
    var v;
    if (titik.length === 1) {
      v = nilai(titik[0]);
    } else if (kurangi) {
      // potong lalu tahan: titik i berlaku sejak frame `pada`-nya, tanpa pan antara
      var idx = 0;
      for (var i = 0; i < titik.length; i++) if (frame >= titik[i].pada) idx = i;
      v = nilai(titik[idx]);
    } else if (mulus) {
      v = rt.kurvaMonoton(frame, titik.map(function (t) { return { pada: t.pada, nilai: nilai(t) }; }));
    } else {
      v = rt.keyframe(frame, titik.map(function (t, i) {
        var k = { pada: t.pada, nilai: nilai(t) };
        if (i < titik.length - 1 && t.easing != null) k.easing = t.easing;
        return k;
      }), { easing: "masukKeluarCubic" });
    }
    return { x: v[0], y: v[1], zoom: Math.exp(v[2]), rot: v[3] };
  }

  // Getar ber-seed dan terkuantisasi: seed dari benihDidih(kunci, frame) sehingga bergeser per
  // kelompok didih (bukan tiap frame), lalu acak(seed) -> dua nilai -1..1 * besar, dibulatkan ke
  // kelipatan `langkah` piksel layar. Murni; tidak bergantung urutan pemanggilan.
  function getar(frame, o) {
    var fn = "getar";
    o = o || {};
    var rt = runtime(fn);
    if (!ok(frame)) galat(fn, "frame harus angka terhingga");
    if (!ok(o.fps) || o.fps <= 0) galat(fn, "'fps' harus angka positif");
    if (!ok(o.besar) || o.besar < 0) galat(fn, "'besar' harus angka >= 0 (piksel layar)");
    var fpsGetar = o.fpsGetar == null ? 12 : o.fpsGetar;
    var langkah = o.langkah == null ? 0.5 : o.langkah;
    if (!ok(fpsGetar) || fpsGetar <= 0) galat(fn, "'fpsGetar' harus angka positif");
    if (!ok(langkah) || langkah <= 0) galat(fn, "'langkah' harus angka positif");
    var kunci = o.kunci == null ? "kamera" : o.kunci;
    if (o.kurangiGerak || o.besar === 0) return { x: 0, y: 0 };
    var acak = rt.acak(rt.benihDidih(kunci, frame, { fps: o.fps, fpsDidih: fpsGetar }));
    function q(u) { var v = Math.round(((u * 2 - 1) * o.besar) / langkah) * langkah; return v === 0 ? 0 : v; }
    var x = q(acak());
    return { x: x, y: q(acak()) };
  }

  function jalur(frame, titik, o) {
    var fn = "jalur";
    o = o || {};
    var rt = runtime(fn);
    if (!ok(frame)) galat(fn, "frame harus angka terhingga");
    cekUkuran(fn, o);
    cekTitik(fn, titik);
    var kurangi = !!o.kurangiGerak || o.profil === "kurangiGerak";
    var d = keadaanDasar(rt, fn, frame, titik, !!o.mulus, kurangi);
    var g = { x: 0, y: 0 };
    if (o.getar) {
      if (!ok(o.fps) || o.fps <= 0) galat(fn, "opsi 'getar' butuh 'fps' positif");
      g = getar(frame, { kunci: o.getar.kunci, besar: o.getar.besar, fps: o.fps, fpsGetar: o.getar.fpsGetar, langkah: o.getar.langkah, kurangiGerak: kurangi });
    }
    var s = { x: d.x, y: d.y, zoom: d.zoom, rot: d.rot, lebar: o.lebar, tinggi: o.tinggi, gx: g.x, gy: g.y };
    s.transform = "translate(" + r(o.lebar / 2 + g.x) + "px," + r(o.tinggi / 2 + g.y) + "px) rotate(" + r(d.rot) +
      "deg) scale(" + r(d.zoom, 6) + ") translate(" + r(-d.x) + "px," + r(-d.y) + "px)";
    s.transformOrigin = "0 0";
    s.kurangiGerak = kurangi;
    return s;
  }

  function cekKeadaan(fn, k) {
    if (!k || !ok(k.x) || !ok(k.y) || !ok(k.zoom) || k.zoom <= 0 || !ok(k.lebar) || !ok(k.tinggi)) {
      galat(fn, "keadaan kamera tidak sah (hasil jalur() atau bingkaiKe() diharapkan)");
    }
  }
  function cekTitikXY(fn, p) {
    if (!p || !ok(p.x) || !ok(p.y)) galat(fn, "titik harus { x, y } angka terhingga");
  }
  function sudut(k) {
    var a = ((k.rot || 0) * Math.PI) / 180;
    return { c: Math.cos(a), s: Math.sin(a) };
  }

  function keLayar(k, p) {
    cekKeadaan("keLayar", k); cekTitikXY("keLayar", p);
    var a = sudut(k), dx = (p.x - k.x) * k.zoom, dy = (p.y - k.y) * k.zoom;
    return { x: k.lebar / 2 + (k.gx || 0) + a.c * dx - a.s * dy, y: k.tinggi / 2 + (k.gy || 0) + a.s * dx + a.c * dy };
  }
  function keDunia(k, p) {
    cekKeadaan("keDunia", k); cekTitikXY("keDunia", p);
    var a = sudut(k), dx = p.x - k.lebar / 2 - (k.gx || 0), dy = p.y - k.tinggi / 2 - (k.gy || 0);
    return { x: k.x + (a.c * dx + a.s * dy) / k.zoom, y: k.y + (-a.s * dx + a.c * dy) / k.zoom };
  }

  // Keadaan yang memusatkan `kotak` dan memuatnya utuh (zoom = rasio terkecil) dengan `margin`
  // piksel layar di tiap sisi. Dengan rot != 0 kotak diukur sebagai kotak terputar (selubungnya).
  function bingkaiKe(kotak, o) {
    var fn = "bingkaiKe";
    o = o || {};
    if (!kotak || !ok(kotak.x) || !ok(kotak.y) || !ok(kotak.w) || !ok(kotak.h) || kotak.w <= 0 || kotak.h <= 0) {
      galat(fn, "kotak harus { x, y, w, h } dengan w dan h positif");
    }
    cekUkuran(fn, o);
    var margin = o.margin == null ? 0 : o.margin, rot = o.rot == null ? 0 : o.rot;
    if (!ok(margin) || margin < 0) galat(fn, "'margin' harus angka >= 0");
    if (!ok(rot)) galat(fn, "'rot' harus angka terhingga");
    var lAda = o.lebar - 2 * margin, tAda = o.tinggi - 2 * margin;
    if (!(lAda > 0 && tAda > 0)) galat(fn, "margin terlalu besar untuk ukuran bingkai");
    var a = (rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    var bw = kotak.w * c + kotak.h * s, bh = kotak.w * s + kotak.h * c;
    return { x: kotak.x + kotak.w / 2, y: kotak.y + kotak.h / 2, zoom: Math.min(lAda / bw, tAda / bh), rot: rot, lebar: o.lebar, tinggi: o.tinggi, gx: 0, gy: 0 };
  }

  // Memeriksa laju tiap segmen titik kunci terhadap ambang (rata-rata per segmen, seperti
  // Transisi.kamera). Pan dihitung di ruang layar (jarak dunia * zoom rata-rata) per lebar bingkai.
  // `puncakPan` (lebar/detik, dicuplik per frame) hanya informasi: easing membuat puncak > rata-rata.
  function periksaLaju(titik, o) {
    var fn = "periksaLaju";
    o = o || {};
    cekUkuran(fn, o);
    if (!ok(o.fps) || o.fps <= 0) galat(fn, "'fps' harus angka positif");
    cekTitik(fn, titik);
    var rt = runtime(fn), segmen = [], peringatan = [];
    for (var i = 0; i < titik.length - 1; i++) {
      var a = titik[i], b = titik[i + 1], detik = (b.pada - a.pada) / o.fps;
      var za = a.zoom == null ? 1 : a.zoom, zb = b.zoom == null ? 1 : b.zoom;
      var jarak = Math.hypot(b.x - a.x, b.y - a.y) * ((za + zb) / 2);
      var lajuPan = jarak / o.lebar / detik;
      var lajuZoom = Math.abs(zb - za) / detik;
      var lajuRot = Math.abs((b.rot || 0) - (a.rot || 0)) / detik;
      var puncak = 0, prev = null;
      for (var f = a.pada; f <= b.pada; f++) {
        var d = keadaanDasar(rt, fn, f, titik, !!o.mulus, false);
        if (prev) puncak = Math.max(puncak, Math.hypot(d.x * d.zoom - prev.x * prev.zoom, d.y * d.zoom - prev.y * prev.zoom) / o.lebar * o.fps);
        prev = d;
      }
      var pesan = [];
      if (lajuZoom > AMBANG.zoomPerDetik) pesan.push("laju zoom " + r(lajuZoom * 100, 1) + " %/detik > " + AMBANG.zoomPerDetik * 100 + " %/detik: risiko vestibular");
      if (lajuPan > AMBANG.panLebarPerDetik) pesan.push("laju pan " + r(lajuPan * 100, 1) + " % lebar/detik > " + AMBANG.panLebarPerDetik * 100 + " % lebar/detik: risiko vestibular");
      if (lajuRot > AMBANG.rotDerajatPerDetik) pesan.push("laju rotasi " + r(lajuRot, 1) + " derajat/detik > " + AMBANG.rotDerajatPerDetik + " derajat/detik: risiko vestibular");
      pesan.forEach(function (p) { peringatan.push("segmen " + i + " (frame " + a.pada + "-" + b.pada + "): " + p); });
      segmen.push({ dari: a.pada, ke: b.pada, lajuPan: r(lajuPan, 4), lajuZoom: r(lajuZoom, 4), lajuRot: r(lajuRot, 2), puncakPan: r(puncak, 4), peringatan: pesan });
    }
    return { ok: peringatan.length === 0, peringatan: peringatan, segmen: segmen, ambang: AMBANG };
  }

  var api = { jalur: jalur, keLayar: keLayar, keDunia: keDunia, bingkaiKe: bingkaiKe, getar: getar, periksaLaju: periksaLaju, ambang: AMBANG };
  akar.Kamera = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
