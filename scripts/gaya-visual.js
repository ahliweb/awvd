/*!
 * gaya-visual.js — gaya visual sebagai data tervalidasi untuk awvd (KP-140).
 *
 * Satu gaya adalah objek data (palet, tipografi, gerak, kamera, tekstur, suara opsional), bukan
 * prosa. Validator ini fail-closed: kunci tak dikenal, kontras teks < 4,5:1, palet kategorikal yang
 * gagal uji penglihatan normal atau tiga simulasi buta warna, font bukan nama lokal, dan laju
 * kamera di atas ambang peringatan Kamera semuanya ditolak. Modul mandiri dan murni (tanpa
 * Date.now, Math.random, timer, DOM, berkas, atau jaringan). Rumus kontras dan uji palet TIDAK
 * diduplikasi: dipakai dari runtime.js (kontras, periksaPalet, easing).
 *
 * Dimuat setelah runtime.js: <script src=".../scripts/gaya-visual.js"></script> (window.GayaVisual),
 * atau di Bun: createRequire(import.meta.url)("./gaya-visual.js"). Karya asli repo ini.
 *
 * API (rincian: docs/gaya-visual.md)
 *   periksa(gaya)                -> { sah, galat: [{ jalur, pesan }] }
 *   validasi(gaya, { kurangiGerak }) -> token beku (salinan dalam, urutan kunci kanonik); melempar
 *                                   Error berisi semua galat bila tidak sah
 *   variabelCss(token)           -> string deklarasi CSS custom property (--gaya-*), deterministik
 *   periksaBerkas(data)          -> { sah, galat, gaya } untuk berkas { versi: 1, gaya: [...] } atau satu objek gaya
 *   KUNCI, VERSI, KONTRAS_TEKS_MIN, AMBANG_KAMERA, JENIS_SFX
 */
(function (akar) {
  "use strict";

  var VERSI = 1;
  var KONTRAS_TEKS_MIN = 4.5; // WCAG 2.2 SC 1.4.3 (teks biasa)
  var KONTRAS_GRAFIS_MIN = 3; // WCAG 2.2 SC 1.4.11 (objek grafis)
  // Sama dengan Kamera.ambang (scripts/kamera.js); disalin supaya modul mandiri dan dijaga uji-gaya-visual.mjs.
  var AMBANG_KAMERA = { zoomPerDetik: 0.15, panLebarPerDetik: 0.25, rotDerajatPerDetik: 20 };
  // Sama dengan kunci JENIS di scripts/sfx.js (modul ESM; dijaga uji-gaya-visual.mjs).
  var JENIS_SFX = ["klik", "pop", "whoosh", "thump", "ding", "kertas", "ketik"];
  var FONT_GENERIK = ["serif", "sans-serif", "monospace", "system-ui", "cursive", "fantasy"];

  var KUNCI = {
    akar: ["id", "nama", "uraian", "jenisVideo", "palet", "tipografi", "gerak", "kamera", "tekstur", "suara"],
    palet: ["latar", "permukaan", "teks", "teksRedup", "aksen", "kategorikal"],
    peran: ["judul", "isi", "keterangan"],
    fon: ["keluarga", "bobot", "skala"],
    gerak: ["easing", "masukFrame", "keluarFrame", "padaDua"],
    kamera: ["zoomPerDetik", "panLebarPerDetik", "rotDerajatPerDetik"],
    tekstur: ["halftone", "kertas", "guratan"],
    halftone: ["jarak", "sudut", "maksRasio"],
    kertas: ["mode", "kekuatan"],
    guratan: ["tebal", "serabut", "didihFps"],
    suara: ["bpmMin", "bpmMax", "sfx"],
  };
  var JENIS_VIDEO = ["formal", "edukasi", "kreatif", "promo", "produk", "panduan", "dokumenter", "sosial", "data", "testimoni", "psa", "internal", "acara"];

  function runtime() {
    var rt = akar.VideoTerprogram || (typeof require === "function" ? require("./runtime.js") : null);
    if (!rt || !rt.kontras || !rt.periksaPalet || !rt.easing) {
      throw new Error("gaya-visual.js: runtime.js (kontras, periksaPalet, easing) harus dimuat lebih dulu");
    }
    return rt;
  }
  function adalahObjek(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function ok(v) { return typeof v === "number" && isFinite(v); }
  function r2(n) { return Math.round(n * 100) / 100; }

  // ------------------------------------------------------------------ validasi
  function periksa(gaya) {
    var rt = runtime();
    var galat = [];
    function g(jalur, pesan) { galat.push({ jalur: jalur, pesan: pesan }); }

    function kunciTakDikenal(obj, boleh, jalur) {
      Object.keys(obj).forEach(function (k) {
        if (boleh.indexOf(k) < 0) g(jalur ? jalur + "." + k : k, "kunci tak dikenal (boleh: " + boleh.join(", ") + ")");
      });
    }
    function objek(v, jalur, boleh, wajib) {
      if (v === undefined) { if (wajib) g(jalur, "wajib ada"); return null; }
      if (!adalahObjek(v)) { g(jalur, "harus objek"); return null; }
      kunciTakDikenal(v, boleh, jalur);
      return v;
    }
    function angka(v, jalur, min, maks, bulat) {
      if (!ok(v)) { g(jalur, "harus angka terhingga"); return false; }
      if (bulat && v % 1 !== 0) { g(jalur, "harus bilangan bulat"); return false; }
      if (v < min || v > maks) { g(jalur, "harus di rentang " + min + ".." + maks + ", diterima " + v); return false; }
      return true;
    }
    function warna(v, jalur) {
      if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) { g(jalur, "harus warna heks #rrggbb"); return false; }
      return true;
    }
    function kontrasMin(a, b, jalurA, namaB, min) {
      var k = rt.kontras(a, b);
      if (k < min) g(jalurA, "kontras terhadap " + namaB + " " + r2(k) + ":1, minimal " + min + ":1");
    }

    if (!adalahObjek(gaya)) { g("", "gaya harus objek"); return { sah: false, galat: galat }; }
    kunciTakDikenal(gaya, KUNCI.akar, "");
    if (typeof gaya.id !== "string" || !/^[a-z][a-z0-9-]{1,31}$/.test(gaya.id)) g("id", "harus huruf kecil, angka, '-' (2-32 karakter, diawali huruf)");
    if (typeof gaya.nama !== "string" || gaya.nama.trim() === "" || gaya.nama.length > 60) g("nama", "harus teks 1-60 karakter");
    if (gaya.uraian !== undefined && (typeof gaya.uraian !== "string" || gaya.uraian.length > 300)) g("uraian", "harus teks paling banyak 300 karakter");
    if (gaya.jenisVideo !== undefined) {
      if (!Array.isArray(gaya.jenisVideo) || gaya.jenisVideo.length < 1 || gaya.jenisVideo.length > 6) g("jenisVideo", "harus larik 1-6 jenis video");
      else gaya.jenisVideo.forEach(function (j, i) {
        if (JENIS_VIDEO.indexOf(j) < 0) g("jenisVideo[" + i + "]", "jenis video tak dikenal: " + JSON.stringify(j));
      });
    }

    // ---- palet
    var p = objek(gaya.palet, "palet", KUNCI.palet, true);
    if (p) {
      var wajibWarna = ["latar", "permukaan", "teks", "teksRedup", "aksen"];
      var sahWarna = {};
      wajibWarna.forEach(function (k) {
        if (p[k] === undefined) g("palet." + k, "wajib ada");
        else sahWarna[k] = warna(p[k], "palet." + k);
      });
      if (sahWarna.teks && sahWarna.latar) kontrasMin(p.teks, p.latar, "palet.teks", "latar", KONTRAS_TEKS_MIN);
      if (sahWarna.teks && sahWarna.permukaan) kontrasMin(p.teks, p.permukaan, "palet.teks", "permukaan", KONTRAS_TEKS_MIN);
      if (sahWarna.teksRedup && sahWarna.latar) kontrasMin(p.teksRedup, p.latar, "palet.teksRedup", "latar", KONTRAS_TEKS_MIN);
      if (sahWarna.teksRedup && sahWarna.permukaan) kontrasMin(p.teksRedup, p.permukaan, "palet.teksRedup", "permukaan", KONTRAS_TEKS_MIN);
      if (sahWarna.aksen && sahWarna.latar) kontrasMin(p.aksen, p.latar, "palet.aksen", "latar", KONTRAS_GRAFIS_MIN);
      if (p.kategorikal === undefined) g("palet.kategorikal", "wajib ada");
      else if (!Array.isArray(p.kategorikal) || p.kategorikal.length < 3 || p.kategorikal.length > 8) g("palet.kategorikal", "harus larik 3-8 warna");
      else {
        var semuaSah = true;
        p.kategorikal.forEach(function (w, i) { if (!warna(w, "palet.kategorikal[" + i + "]")) semuaSah = false; });
        if (semuaSah) {
          var opsiPalet = { kontrasMin: KONTRAS_GRAFIS_MIN };
          if (sahWarna.latar) opsiPalet.latar = p.latar;
          var hasil = rt.periksaPalet(p.kategorikal, opsiPalet);
          hasil.pasangan.forEach(function (x) {
            g("palet.kategorikal", "warna " + x.a + " dan " + x.b + " terlalu mirip pada " + x.kondisi + " (deltaE " + x.deltaE + ", minimal 10)");
          });
          hasil.lemahKontras.forEach(function (x) {
            g("palet.kategorikal[" + x.i + "]", "kontras terhadap latar " + x.kontras + ":1, minimal " + KONTRAS_GRAFIS_MIN + ":1");
          });
        }
      }
    }

    // ---- tipografi
    var t = gaya.tipografi;
    if (t === undefined) g("tipografi", "wajib ada");
    else if (!adalahObjek(t)) g("tipografi", "harus objek");
    else {
      kunciTakDikenal(t, KUNCI.peran, "tipografi");
      ["judul", "isi"].forEach(function (k) { if (t[k] === undefined) g("tipografi." + k, "wajib ada"); });
      KUNCI.peran.forEach(function (k) {
        if (t[k] === undefined) return;
        var jl = "tipografi." + k;
        var f = objek(t[k], jl, KUNCI.fon, true);
        if (!f) return;
        if (!Array.isArray(f.keluarga) || f.keluarga.length < 1 || f.keluarga.length > 6) g(jl + ".keluarga", "harus larik 1-6 nama keluarga font lokal");
        else f.keluarga.forEach(function (n, i) {
          var jn = jl + ".keluarga[" + i + "]";
          if (typeof n !== "string") g(jn, "harus teks");
          else if (FONT_GENERIK.indexOf(n) >= 0) return;
          else if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,47}$/.test(n) || /^(https?|ftp|data|file)$/i.test(n) || /\.(woff2?|ttf|otf)$/i.test(n)) {
            g(jn, "hanya nama keluarga font lokal (tanpa URL, jalur, kutip, atau berkas): " + JSON.stringify(n));
          }
        });
        if (f.bobot === undefined) g(jl + ".bobot", "wajib ada");
        else if (angka(f.bobot, jl + ".bobot", 100, 900, true) && f.bobot % 100 !== 0) g(jl + ".bobot", "harus kelipatan 100");
        if (f.skala === undefined) g(jl + ".skala", "wajib ada");
        else angka(f.skala, jl + ".skala", 1, 4, false); // pengali di atas ukuran minimum ukuranTeks(); tidak boleh mengecil
      });
    }

    // ---- gerak
    var ge = objek(gaya.gerak, "gerak", KUNCI.gerak, true);
    if (ge) {
      var namaEasing = Object.keys(rt.easing).filter(function (k) { return k !== "bezier" && typeof rt.easing[k] === "function"; });
      if (namaEasing.indexOf(ge.easing) < 0) g("gerak.easing", "harus salah satu dari " + namaEasing.join(", "));
      ["masukFrame", "keluarFrame"].forEach(function (k) {
        if (ge[k] === undefined) g("gerak." + k, "wajib ada"); else angka(ge[k], "gerak." + k, 1, 90, true);
      });
      if (typeof ge.padaDua !== "boolean") g("gerak.padaDua", "harus boolean");
    }

    // ---- kamera
    var ka = objek(gaya.kamera, "kamera", KUNCI.kamera, true);
    if (ka) {
      KUNCI.kamera.forEach(function (k) {
        if (ka[k] === undefined) g("kamera." + k, "wajib ada"); else angka(ka[k], "kamera." + k, 0, AMBANG_KAMERA[k], false);
      });
    }

    // ---- tekstur
    var te = objek(gaya.tekstur, "tekstur", KUNCI.tekstur, true);
    if (te) {
      var h = objek(te.halftone, "tekstur.halftone", KUNCI.halftone, false);
      if (h) {
        if (h.jarak === undefined) g("tekstur.halftone.jarak", "wajib ada"); else angka(h.jarak, "tekstur.halftone.jarak", 4, 64, false);
        if (h.sudut === undefined) g("tekstur.halftone.sudut", "wajib ada"); else angka(h.sudut, "tekstur.halftone.sudut", 0, 90, false);
        if (h.maksRasio === undefined) g("tekstur.halftone.maksRasio", "wajib ada"); else angka(h.maksRasio, "tekstur.halftone.maksRasio", 0.1, 0.7, false);
      }
      var ke = objek(te.kertas, "tekstur.kertas", KUNCI.kertas, false);
      if (ke) {
        if (ke.mode !== "bintik" && ke.mode !== "serat") g("tekstur.kertas.mode", "harus 'bintik' atau 'serat'");
        if (ke.kekuatan === undefined) g("tekstur.kertas.kekuatan", "wajib ada"); else angka(ke.kekuatan, "tekstur.kertas.kekuatan", 0, 0.3, false);
      }
      var gu = objek(te.guratan, "tekstur.guratan", KUNCI.guratan, false);
      if (gu) {
        if (gu.tebal === undefined) g("tekstur.guratan.tebal", "wajib ada"); else angka(gu.tebal, "tekstur.guratan.tebal", 1, 40, false);
        if (gu.serabut === undefined) g("tekstur.guratan.serabut", "wajib ada"); else angka(gu.serabut, "tekstur.guratan.serabut", 0, 40, true);
        if (gu.didihFps === undefined) g("tekstur.guratan.didihFps", "wajib ada"); else angka(gu.didihFps, "tekstur.guratan.didihFps", 0, 15, true);
      }
    }

    // ---- suara (opsional)
    if (gaya.suara !== undefined) {
      var su = objek(gaya.suara, "suara", KUNCI.suara, true);
      if (su) {
        var a = su.bpmMin, b = su.bpmMax;
        var sahA = a !== undefined ? angka(a, "suara.bpmMin", 40, 200, true) : (g("suara.bpmMin", "wajib ada"), false);
        var sahB = b !== undefined ? angka(b, "suara.bpmMax", 40, 200, true) : (g("suara.bpmMax", "wajib ada"), false);
        if (sahA && sahB && a > b) g("suara.bpmMin", "tidak boleh lebih besar dari bpmMax");
        if (!Array.isArray(su.sfx) || su.sfx.length < 1) g("suara.sfx", "harus larik berisi paling sedikit satu jenis sfx");
        else su.sfx.forEach(function (j, i) {
          if (JENIS_SFX.indexOf(j) < 0) g("suara.sfx[" + i + "]", "jenis sfx tak dikenal: " + JSON.stringify(j) + " (tersedia: " + JENIS_SFX.join(", ") + ")");
        });
      }
    }

    return { sah: galat.length === 0, galat: galat };
  }

  function pesanGalat(galat) {
    return galat.map(function (x) { return (x.jalur || "(akar)") + ": " + x.pesan; }).join("\n");
  }

  function bekukanDalam(o) {
    if (o !== null && typeof o === "object") {
      Object.keys(o).forEach(function (k) { bekukanDalam(o[k]); });
      Object.freeze(o);
    }
    return o;
  }

  // Salinan dalam dengan urutan kunci kanonik (KUNCI) supaya keluaran JSON identik antar-jalan.
  function kanonik(gaya) {
    var o = {};
    KUNCI.akar.forEach(function (k) {
      if (gaya[k] === undefined) return;
      var v = gaya[k];
      if (k === "palet") v = { latar: v.latar, permukaan: v.permukaan, teks: v.teks, teksRedup: v.teksRedup, aksen: v.aksen, kategorikal: v.kategorikal.slice() };
      else if (k === "tipografi") {
        v = {};
        KUNCI.peran.forEach(function (n) {
          if (gaya.tipografi[n]) v[n] = { keluarga: gaya.tipografi[n].keluarga.slice(), bobot: gaya.tipografi[n].bobot, skala: gaya.tipografi[n].skala };
        });
      } else if (k === "gerak") v = { easing: v.easing, masukFrame: v.masukFrame, keluarFrame: v.keluarFrame, padaDua: v.padaDua };
      else if (k === "kamera") v = { zoomPerDetik: v.zoomPerDetik, panLebarPerDetik: v.panLebarPerDetik, rotDerajatPerDetik: v.rotDerajatPerDetik };
      else if (k === "tekstur") {
        v = {};
        KUNCI.tekstur.forEach(function (n) {
          if (gaya.tekstur[n] === undefined) return;
          var s = {};
          KUNCI[n].forEach(function (m) { s[m] = gaya.tekstur[n][m]; });
          v[n] = s;
        });
      } else if (k === "suara") v = { bpmMin: v.bpmMin, bpmMax: v.bpmMax, sfx: v.sfx.slice() };
      else if (k === "jenisVideo") v = v.slice();
      o[k] = v;
    });
    return o;
  }

  // opsi.kurangiGerak: gerak diam (tanpa pada-dua, kamera 0) dan tekstur guratan tidak mendidih.
  function validasi(gaya, opsi) {
    var h = periksa(gaya);
    if (!h.sah) throw new Error("gaya-visual.js: gaya tidak sah:\n" + pesanGalat(h.galat));
    var o = kanonik(gaya);
    if (opsi && opsi.kurangiGerak) {
      o.gerak.padaDua = false;
      o.kamera = { zoomPerDetik: 0, panLebarPerDetik: 0, rotDerajatPerDetik: 0 };
      if (o.tekstur.guratan) o.tekstur.guratan.didihFps = 0;
    }
    return bekukanDalam(o);
  }

  function kebabHuruf(s) { return s.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); }); }
  function keluargaCss(daftar) {
    return daftar.map(function (n) { return FONT_GENERIK.indexOf(n) >= 0 || /^[A-Za-z0-9_-]+$/.test(n) ? n : '"' + n + '"'; }).join(", ");
  }

  // Deklarasi CSS custom property dari token (urutan tetap). Tempel ke `style` elemen akar komposisi.
  function variabelCss(token) {
    if (!adalahObjek(token) || !token.palet || !token.tipografi || !token.gerak) throw new Error("gaya-visual.js: variabelCss: token gaya tidak lengkap (gunakan hasil validasi / Gaya.dariData)");
    var d = [];
    ["latar", "permukaan", "teks", "teksRedup", "aksen"].forEach(function (k) { d.push("--gaya-" + kebabHuruf(k) + ": " + token.palet[k] + ";"); });
    token.palet.kategorikal.forEach(function (w, i) { d.push("--gaya-kat-" + (i + 1) + ": " + w + ";"); });
    KUNCI.peran.forEach(function (n) {
      var f = token.tipografi[n];
      if (!f) return;
      d.push("--gaya-font-" + n + ": " + keluargaCss(f.keluarga) + ";");
      d.push("--gaya-bobot-" + n + ": " + f.bobot + ";");
      d.push("--gaya-skala-" + n + ": " + f.skala + ";");
    });
    d.push("--gaya-masuk-frame: " + token.gerak.masukFrame + ";");
    d.push("--gaya-keluar-frame: " + token.gerak.keluarFrame + ";");
    return d.join("\n");
  }

  // Berkas gaya: { versi: 1, gaya: [...] } atau satu objek gaya. Id harus unik.
  function periksaBerkas(data) {
    var galat = [], daftar;
    if (adalahObjek(data) && data.gaya !== undefined) {
      Object.keys(data).forEach(function (k) {
        if (["versi", "catatan", "gaya"].indexOf(k) < 0) galat.push({ jalur: k, pesan: "kunci tak dikenal (boleh: versi, catatan, gaya)" });
      });
      if (data.versi !== VERSI) galat.push({ jalur: "versi", pesan: "harus " + VERSI });
      if (!Array.isArray(data.gaya) || data.gaya.length < 1) { galat.push({ jalur: "gaya", pesan: "harus larik berisi paling sedikit satu gaya" }); daftar = []; }
      else daftar = data.gaya;
    } else daftar = [data];
    var lihat = {};
    daftar.forEach(function (x, i) {
      var awalan = Array.isArray(data && data.gaya) ? "gaya[" + i + "]." : "";
      periksa(x).galat.forEach(function (e) { galat.push({ jalur: awalan + (e.jalur || "(akar)"), pesan: e.pesan }); });
      if (adalahObjek(x) && typeof x.id === "string") {
        if (lihat[x.id]) galat.push({ jalur: awalan + "id", pesan: "id ganda: " + x.id });
        lihat[x.id] = true;
      }
    });
    return { sah: galat.length === 0, galat: galat, gaya: galat.length === 0 ? daftar : [] };
  }

  var api = {
    periksa: periksa, validasi: validasi, variabelCss: variabelCss, periksaBerkas: periksaBerkas, pesanGalat: pesanGalat,
    KUNCI: KUNCI, VERSI: VERSI, KONTRAS_TEKS_MIN: KONTRAS_TEKS_MIN, AMBANG_KAMERA: AMBANG_KAMERA, JENIS_SFX: JENIS_SFX, JENIS_VIDEO: JENIS_VIDEO,
  };
  akar.GayaVisual = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
