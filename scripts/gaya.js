/*!
 * gaya.js — modul gaya prosedural (halftone, tekstur kertas, tepi kertas sobek, pita, guratan)
 * untuk awvd.
 *
 * Dimuat komposisi setelah runtime.js: <script src=".../scripts/gaya.js"></script>
 * lalu dipakai lewat window.Gaya. Mandiri (tanpa dependensi); hanya `didih` memerlukan
 * runtime.js (memakai benihDidih). Semua fungsi MURNI: keluaran (string SVG atau data titik)
 * hanya bergantung pada argumen, tanpa Date.now(), Math.random(), timer, CSS animation/
 * transition, dan tanpa menyentuh DOM (kecuali helper opsional `pasang`). Acak memakai hash
 * bilangan bulat per titik (mulberry32, Tommy Ettinger 2017, domain publik; atribusi sama
 * dengan scripts/runtime.js), jadi nilai sebuah titik tidak bergantung pada urutan pemanggilan.
 * Karya asli repo ini; tidak diturunkan dari proyek lain.
 *
 * Elemen SVG yang dihasilkan hanya dari daftar izin scripts/aset-svg.js (uji memeriksanya).
 *
 * API (rincian: docs/gaya-prosedural.md)
 *   titikHalftone({lebar, tinggi, jarak, sudut, nilai, maksR, jitter, seed}) -> [{x, y, r, v}]
 *   halftone({..., bentuk: "titik"|"garis", warna, id})                      -> string SVG
 *   kertas({lebar, tinggi, seed, mode, frekuensi, oktaf, warna, kekuatan, id}) -> string SVG
 *   potongKertas({lebar, tinggi, x, y, poligon, seed, gerigi, langkah, warna, keyline,
 *                 lebarKeyline, bayangan, id})                               -> {d, titik, svg}
 *   pita({titik, lebarAwal, lebarMaks, lebarAkhir, puncak, langkah, getar, seed, warna})
 *                                                                            -> {d, tengah, kiri, kanan, svg}
 *   guratan({titik|dari+ke, tebal, kekasaran, serabut, seed, warna, opasitas}) -> {d, svg}
 *   didih(kunci, frame, {fps, fpsDidih, kurangiGerak})                       -> seed uint32
 *   pasang(elemen, svg)                                                      tempel ke DOM
 *   dariData(gaya, {kurangiGerak})  -> token gaya visual beku (divalidasi fail-closed)   [KP-140]
 *   variabelCss(token)              -> string deklarasi CSS custom property (--gaya-*)   [KP-140]
 *   dariData dan variabelCss mendelegasikan ke scripts/gaya-visual.js (window.GayaVisual), yang
 *   harus dimuat setelah runtime.js; fungsi di atas tidak memerlukannya (docs/gaya-visual.md).
 */
(function (akar) {
  "use strict";

  var PI = Math.PI;
  function galat(pesan) { throw new Error("gaya.js: " + pesan); }
  function jepit(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function r2(n) { var v = Math.round(n * 100) / 100; return v === 0 ? 0 : v; } // tanpa -0
  function angka(nama, v, bawah) {
    if (typeof v !== "number" || !isFinite(v)) galat("'" + nama + "' harus angka terhingga");
    if (bawah != null && v < bawah) galat("'" + nama + "' harus >= " + bawah);
    return v;
  }
  function positif(nama, v) {
    angka(nama, v);
    if (!(v > 0)) galat("'" + nama + "' harus > 0");
    return v;
  }
  function bulat(nama, v) {
    angka(nama, v);
    if (v % 1 !== 0) galat("'" + nama + "' harus bilangan bulat");
    return v;
  }
  function warnaHex(nama, v) {
    if (typeof v !== "string" || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) {
      galat("'" + nama + "' harus warna heks #rgb atau #rrggbb");
    }
    return v;
  }
  function idAman(v) {
    if (typeof v !== "string" || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(v)) {
      galat("'id' harus diawali huruf dan hanya berisi huruf, angka, '_' atau '-'");
    }
    return v;
  }
  function rgb01(hex) {
    var h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [0, 2, 4].map(function (i) { return r2(parseInt(h.substr(i, 2), 16) / 255); });
  }

  // ------------------------------------------------------------ acak ber-seed
  // Atribusi: mulberry32 oleh Tommy Ettinger (2017), domain publik.
  function mulberry32(a) {
    a = (a + 0x6d2b79f5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  // nilai [0,1) = f(seed, k, j): murni, aman untuk akses acak.
  function acak3(seed, k, j) {
    var h = (seed | 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (k | 0), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13) ^ (j | 0), 0xc2b2ae35);
    return mulberry32((h ^ (h >>> 16)) >>> 0);
  }
  function seedBulat(o, bawaan) {
    var s = o.seed == null ? bawaan : o.seed;
    return bulat("seed", s);
  }
  function smooth(t) { t = jepit(t, 0, 1); return t * t * (3 - 2 * t); }

  // ----------------------------------------------------------------- halftone
  // Kisi berputar sudut derajat dengan jarak antar-pusat `jarak`. Titik di (i, j) bernilai
  // v = nilai(x, y) (angka tetap atau fungsi posisi, dijepit ke 0..1); radius = maksR * sqrt(v)
  // sehingga LUAS titik sebanding dengan v (monoton tak turun terhadap v). Titik berradius
  // di bawah 0,2 px dibuang (v = 0 tidak menggambar apa pun).
  function parameterHalftone(o) {
    o = o || {};
    var p = {
      lebar: positif("lebar", o.lebar), tinggi: positif("tinggi", o.tinggi),
      jarak: o.jarak == null ? 12 : positif("jarak", o.jarak),
      sudut: o.sudut == null ? 45 : angka("sudut", o.sudut),
      jitter: o.jitter == null ? 0 : angka("jitter", o.jitter, 0),
      seed: seedBulat(o, 1),
    };
    p.maksR = o.maksR == null ? p.jarak * 0.62 : positif("maksR", o.maksR);
    var n = o.nilai == null ? 1 : o.nilai;
    if (typeof n === "function") p.nilai = n;
    else { angka("nilai", n); p.nilai = function () { return n; }; }
    return p;
  }
  function titikHalftone(o) {
    var p = parameterHalftone(o);
    var a = (p.sudut * PI) / 180, c = Math.cos(a), s = Math.sin(a);
    var cx = p.lebar / 2, cy = p.tinggi / 2;
    var rad = Math.sqrt(cx * cx + cy * cy) + p.jarak * 2;
    var n = Math.ceil(rad / p.jarak), keluar = [];
    for (var j = -n; j <= n; j++) {
      for (var i = -n; i <= n; i++) {
        var u = i * p.jarak, w = j * p.jarak;
        if (p.jitter) {
          u += (acak3(p.seed, i, j * 2) - 0.5) * 2 * p.jitter * p.jarak;
          w += (acak3(p.seed, i, j * 2 + 1) - 0.5) * 2 * p.jitter * p.jarak;
        }
        var x = cx + u * c - w * s, y = cy + u * s + w * c;
        if (x < -p.maksR || y < -p.maksR || x > p.lebar + p.maksR || y > p.tinggi + p.maksR) continue;
        var v = jepit(Number(p.nilai(x, y)), 0, 1);
        if (!(v === v)) galat("'nilai' mengembalikan bukan angka");
        var rr = p.maksR * Math.sqrt(v);
        if (rr < 0.2) continue;
        keluar.push({ x: r2(x), y: r2(y), r: r2(rr), v: r2(v) });
      }
    }
    return keluar;
  }
  // Garis halftone: tiap baris kisi menjadi pita bertebal sebanding dengan v (maksR * 2 * v
  // pada tebal penuh), sampel tiap jarak/2 sepanjang baris.
  function garisHalftone(p) {
    var a = (p.sudut * PI) / 180, c = Math.cos(a), s = Math.sin(a);
    var cx = p.lebar / 2, cy = p.tinggi / 2;
    var rad = Math.sqrt(cx * cx + cy * cy) + p.jarak * 2;
    var n = Math.ceil(rad / p.jarak), langkah = p.jarak / 2, d = [];
    for (var j = -n; j <= n; j++) {
      var atas = [], bawah = [];
      for (var k = -2 * n; k <= 2 * n; k++) {
        var u = k * langkah, w = j * p.jarak;
        if (p.jitter) w += (acak3(p.seed, k, j) - 0.5) * 2 * p.jitter * p.jarak;
        var x = cx + u * c - w * s, y = cy + u * s + w * c;
        if (x < -p.jarak || y < -p.jarak || x > p.lebar + p.jarak || y > p.tinggi + p.jarak) continue;
        var v = jepit(Number(p.nilai(x, y)), 0, 1);
        var h = p.maksR * v; // setengah tebal
        atas.push(r2(x - (-s) * h) + " " + r2(y - c * h)); // normal baris = (-s, c)
        bawah.push(r2(x + (-s) * h) + " " + r2(y + c * h));
      }
      if (atas.length < 2) continue;
      d.push("M" + atas.join(" L") + " L" + bawah.reverse().join(" L") + "Z");
    }
    return d.join("");
  }
  function halftone(o) {
    var p = parameterHalftone(o);
    var warna = o && o.warna != null ? warnaHex("warna", o.warna) : "#222222";
    var idAtr = o && o.id != null ? ' id="' + idAman(o.id) + '"' : "";
    var bentuk = (o && o.bentuk) || "titik";
    if (bentuk === "garis") return '<g' + idAtr + ' fill="' + warna + '"><path d="' + garisHalftone(p) + '"/></g>';
    if (bentuk !== "titik") galat("'bentuk' harus 'titik' atau 'garis'");
    var s = titikHalftone(o).map(function (t) {
      return '<circle cx="' + t.x + '" cy="' + t.y + '" r="' + t.r + '"/>';
    }).join("");
    return '<g' + idAtr + ' fill="' + warna + '">' + s + "</g>";
  }

  // ------------------------------------------------------------------- kertas
  // Tekstur kertas lewat feTurbulence dengan seed bilangan bulat tetap (hasil piksel sama
  // untuk seed sama). mode "bintik": noda halus berwarna `warna` beralfa kekuatan * derau.
  // mode "serat": derau diubah jadi relief (feDiffuseLighting) lalu bagian gelapnya dipakai
  // sebagai alfa, memberi kesan serat. Mahal di render (filter di seluruh bidang): ukur dulu
  // (docs/gaya-prosedural.md §Batasan).
  function kertas(o) {
    o = o || {};
    var w = positif("lebar", o.lebar), h = positif("tinggi", o.tinggi);
    var seed = seedBulat(o, 1);
    var mode = o.mode || "bintik";
    if (mode !== "bintik" && mode !== "serat") galat("'mode' harus 'bintik' atau 'serat'");
    var fr = o.frekuensi == null ? (mode === "serat" ? 0.04 : 0.8) : positif("frekuensi", o.frekuensi);
    var okt = o.oktaf == null ? 3 : bulat("oktaf", o.oktaf);
    if (okt < 1 || okt > 6) galat("'oktaf' harus 1..6");
    var kuat = o.kekuatan == null ? 0.12 : angka("kekuatan", o.kekuatan);
    kuat = jepit(kuat, 0, 1);
    var warna = rgb01(warnaHex("warna", o.warna == null ? "#3b2f1e" : o.warna));
    var id = idAman(o.id == null ? "kertas" : o.id);
    var rgbBaris = "0 0 0 0 " + warna[0] + " 0 0 0 0 " + warna[1] + " 0 0 0 0 " + warna[2];
    var isi;
    if (mode === "bintik") {
      isi = '<feTurbulence type="fractalNoise" baseFrequency="' + fr + '" numOctaves="' + okt + '" seed="' + seed + '" result="d"/>' +
        '<feColorMatrix type="matrix" values="' + rgbBaris + " " + r2(kuat) + ' 0 0 0 0"/>';
    } else {
      // serat memanjang: frekuensi x rendah, y tinggi
      isi = '<feTurbulence type="fractalNoise" baseFrequency="' + fr + " " + r2(fr * 20) + '" numOctaves="' + okt + '" seed="' + seed + '" result="d"/>' +
        '<feDiffuseLighting in="d" surfaceScale="1.6" diffuseConstant="1" lighting-color="#ffffff" result="l"><feDistantLight azimuth="45" elevation="62"/></feDiffuseLighting>' +
        '<feColorMatrix in="l" type="matrix" values="' + rgbBaris + " " + r2(-kuat * 2) + " 0 0 0 " + r2(kuat * 2) + '"/>';
    }
    return '<defs><filter id="' + id + '" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' + isi + "</filter></defs>" +
      '<rect width="' + r2(w) + '" height="' + r2(h) + '" fill="#000000" filter="url(#' + id + ')"/>';
  }

  // ------------------------------------------------------------- potongKertas
  // Tepi bergerigi ber-seed: keliling poligon (bawaan persegi panjang lebar x tinggi di x, y)
  // dipecah tiap ~`langkah` px dan tiap titik digeser tegak lurus tepi sejauh +-gerigi.
  // Titik ke-i selalu memakai acak3(seed, i, 0): stabil terhadap urutan pemanggilan.
  // svg = keyline (kontur putih di luar, tebal `lebarKeyline`) + bayangan lembut + kertas.
  function luasBertanda(pts) {
    var a = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
  }
  function potongKertas(o) {
    o = o || {};
    var seed = seedBulat(o, 1);
    var gerigi = o.gerigi == null ? 4 : angka("gerigi", o.gerigi, 0);
    var langkah = o.langkah == null ? 16 : positif("langkah", o.langkah);
    var dasar;
    if (o.poligon != null) {
      if (!Array.isArray(o.poligon) || o.poligon.length < 3) galat("'poligon' harus larik minimal 3 titik");
      dasar = o.poligon.map(function (t) { return { x: angka("poligon.x", t.x), y: angka("poligon.y", t.y) }; });
    } else {
      var x0 = o.x == null ? 0 : angka("x", o.x), y0 = o.y == null ? 0 : angka("y", o.y);
      var w = positif("lebar", o.lebar), h = positif("tinggi", o.tinggi);
      dasar = [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + h }, { x: x0, y: y0 + h }];
    }
    var arah = luasBertanda(dasar) >= 0 ? 1 : -1; // layar (y ke bawah): positif = searah jarum jam
    var pts = [], idx = 0;
    for (var i = 0; i < dasar.length; i++) {
      var a = dasar[i], b = dasar[(i + 1) % dasar.length];
      var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
      if (len === 0) continue;
      var nx = (dy / len) * arah, ny = (-dx / len) * arah; // normal keluar
      var m = Math.max(1, Math.round(len / langkah));
      for (var k = 0; k < m; k++) {
        var t = k / m, g = (acak3(seed, idx, 0) - 0.5) * 2 * gerigi;
        pts.push({ x: r2(a.x + dx * t + nx * g), y: r2(a.y + dy * t + ny * g) });
        idx++;
      }
    }
    var d = "M" + pts.map(function (t) { return t.x + " " + t.y; }).join(" L") + "Z";
    var warna = warnaHex("warna", o.warna == null ? "#f4ead5" : o.warna);
    var id = idAman(o.id == null ? "potong" : o.id);
    var key = o.keyline === undefined ? "#ffffff" : o.keyline;
    var lk = o.lebarKeyline == null ? 6 : angka("lebarKeyline", o.lebarKeyline, 0);
    var by = o.bayangan === undefined ? {} : o.bayangan;
    var svg = "";
    if (by) {
      var bdx = by.dx == null ? 4 : angka("bayangan.dx", by.dx), bdy = by.dy == null ? 6 : angka("bayangan.dy", by.dy);
      var bbl = by.blur == null ? 6 : angka("bayangan.blur", by.blur, 0);
      var bop = by.opasitas == null ? 0.35 : jepit(angka("bayangan.opasitas", by.opasitas), 0, 1);
      var bwr = warnaHex("bayangan.warna", by.warna == null ? "#000000" : by.warna);
      svg += '<defs><filter id="' + id + '-b" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">' +
        '<feDropShadow dx="' + r2(bdx) + '" dy="' + r2(bdy) + '" stdDeviation="' + r2(bbl) + '" flood-color="' + bwr +
        '" flood-opacity="' + r2(bop) + '"/></filter></defs>';
    }
    var filtAtr = by ? ' filter="url(#' + id + '-b)"' : "";
    if (key) {
      svg += '<path d="' + d + '" fill="' + warnaHex("keyline", key) + '" stroke="' + key + '" stroke-width="' + r2(lk * 2) +
        '" stroke-linejoin="round"' + filtAtr + "/>";
      svg += '<path d="' + d + '" fill="' + warna + '"/>';
    } else {
      svg += '<path d="' + d + '" fill="' + warna + '"' + filtAtr + "/>";
    }
    return { d: d, titik: pts, svg: '<g id="' + id + '">' + svg + "</g>" };
  }

  // --------------------------------------------------------------------- pita
  // Pita lancip sepanjang kurva Catmull-Rom (kardinal, tegangan 0,5) lewat `titik`. Tebal di
  // posisi relatif t (panjang busur 0..1): lebarAwal di t = 0 naik mulus ke lebarMaks di t =
  // puncak, lalu turun ke lebarAkhir di t = 1. Di kedua ujung, jarak tepi kiri-kanan TEPAT
  // lebarAwal dan lebarAkhir (getar tepi dikalikan sin(pi t), nol di ujung).
  function catmull(P, langkah) {
    var n = P.length, keluar = [];
    for (var i = 0; i < n - 1; i++) {
      var p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(n - 1, i + 2)];
      for (var k = 0; k < langkah; k++) {
        var t = k / langkah, t2 = t * t, t3 = t2 * t;
        keluar.push({
          x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
    }
    keluar.push({ x: P[n - 1].x, y: P[n - 1].y });
    return keluar;
  }
  function titikKontrol(nama, titik) {
    if (!Array.isArray(titik) || titik.length < 2) galat("'" + nama + "' harus larik minimal 2 titik {x, y}");
    return titik.map(function (t) { return { x: angka(nama + ".x", t.x), y: angka(nama + ".y", t.y) }; });
  }
  // data pita (tanpa pembulatan string): tengah, kiri, kanan, normal
  function dataPita(o) {
    var P = titikKontrol("titik", o.titik);
    var langkah = o.langkah == null ? 12 : bulat("langkah", o.langkah);
    if (langkah < 1) galat("'langkah' harus >= 1");
    var awal = o.lebarAwal == null ? 0 : angka("lebarAwal", o.lebarAwal, 0);
    var akhir = o.lebarAkhir == null ? 0 : angka("lebarAkhir", o.lebarAkhir, 0);
    var maks = o.lebarMaks == null ? Math.max(awal, akhir, 1) : angka("lebarMaks", o.lebarMaks, 0);
    var puncak = o.puncak == null ? 0.35 : angka("puncak", o.puncak);
    if (!(puncak > 0 && puncak < 1)) galat("'puncak' harus di antara 0 dan 1 (eksklusif)");
    var getar = o.getar == null ? 0 : angka("getar", o.getar, 0);
    var seed = seedBulat(o, 1);
    var C = catmull(P, langkah), n = C.length, pj = [0];
    for (var i = 1; i < n; i++) {
      var dx = C[i].x - C[i - 1].x, dy = C[i].y - C[i - 1].y;
      pj.push(pj[i - 1] + Math.sqrt(dx * dx + dy * dy));
    }
    var total = pj[n - 1];
    if (!(total > 0)) galat("'titik' tidak boleh berimpit semua");
    var kiri = [], kanan = [], nx = 0, ny = -1;
    for (var m = 0; m < n; m++) {
      var a = C[Math.max(0, m - 1)], b = C[Math.min(n - 1, m + 1)];
      var tx = b.x - a.x, ty = b.y - a.y, tl = Math.sqrt(tx * tx + ty * ty);
      if (tl > 0) { nx = -ty / tl; ny = tx / tl; } // bila titik berimpit, pakai normal sebelumnya
      var t = pj[m] / total;
      var lebar = t <= puncak ? awal + (maks - awal) * smooth(t / puncak) : maks + (akhir - maks) * smooth((t - puncak) / (1 - puncak));
      var win = Math.sin(PI * t);
      var gk = getar ? (acak3(seed, m, 0) - 0.5) * 2 * getar * win : 0;
      var gr = getar ? (acak3(seed, m, 1) - 0.5) * 2 * getar * win : 0;
      var hk = Math.max(0, lebar / 2 + gk), hr = Math.max(0, lebar / 2 + gr);
      kiri.push({ x: C[m].x + nx * hk, y: C[m].y + ny * hk });
      kanan.push({ x: C[m].x - nx * hr, y: C[m].y - ny * hr });
    }
    return { tengah: C, kiri: kiri, kanan: kanan, panjang: total };
  }
  function dPita(k, kn) {
    var f = function (t) { return r2(t.x) + " " + r2(t.y); };
    return "M" + k.map(f).join(" L") + " L" + kn.slice().reverse().map(f).join(" L") + "Z";
  }
  function pita(o) {
    o = o || {};
    var p = dataPita(o);
    var d = dPita(p.kiri, p.kanan);
    var warna = warnaHex("warna", o.warna == null ? "#e4572e" : o.warna);
    return { d: d, tengah: p.tengah, kiri: p.kiri, kanan: p.kanan, panjang: p.panjang,
      svg: '<path d="' + d + '" fill="' + warna + '"/>' };
  }

  // ----------------------------------------------------------------- guratan
  // Guratan kuas: badan berupa pita lancip di sepanjang kurva yang sedikit melengkung
  // (titik tengah digeser tegak lurus oleh seed sejauh +-kekasaran), ditambah `serabut`
  // garis tipis sejajar yang berhenti sebelum ujung. Berubah hanya bila `seed` berubah:
  // beri seed = didih(...) untuk guratan yang "mendidih" per kelompok didih.
  function guratan(o) {
    o = o || {};
    var tebal = o.tebal == null ? 14 : positif("tebal", o.tebal);
    var seed = seedBulat(o, 1);
    var kasar = o.kekasaran == null ? tebal * 0.4 : angka("kekasaran", o.kekasaran, 0);
    var nSer = o.serabut == null ? 6 : bulat("serabut", o.serabut);
    if (nSer < 0 || nSer > 40) galat("'serabut' harus 0..40");
    var warna = warnaHex("warna", o.warna == null ? "#222222" : o.warna);
    var opas = o.opasitas == null ? 0.9 : jepit(angka("opasitas", o.opasitas), 0, 1);
    var P;
    if (o.titik != null) P = titikKontrol("titik", o.titik);
    else {
      var a = o.dari, b = o.ke;
      if (!a || !b) galat("beri 'titik' atau pasangan 'dari' dan 'ke'");
      angka("dari.x", a.x); angka("dari.y", a.y); angka("ke.x", b.x); angka("ke.y", b.y);
      var dx = b.x - a.x, dy = b.y - a.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
      var g = (acak3(seed, 100, 0) - 0.5) * 2 * kasar;
      P = [{ x: a.x, y: a.y },
        { x: a.x + dx * 0.5 - (dy / len) * g, y: a.y + dy * 0.5 + (dx / len) * g },
        { x: b.x, y: b.y }];
    }
    var p = dataPita({ titik: P, lebarAwal: tebal * 0.3, lebarMaks: tebal, lebarAkhir: tebal * 0.12,
      puncak: 0.3, getar: tebal * 0.05, seed: seed, langkah: o.langkah == null ? 10 : o.langkah });
    var d = dPita(p.kiri, p.kanan), n = p.tengah.length, sv = "";
    for (var s = 0; s < nSer; s++) {
      var f = (s + 0.5) / nSer - 0.5; // posisi melintang -0,5..0,5 dari tebal
      var t0 = Math.floor(acak3(seed, s, 200) * 0.25 * n), t1 = n - 1 - Math.floor(acak3(seed, s, 201) * 0.3 * n);
      if (t1 - t0 < 2) continue;
      var seg = [];
      for (var m = t0; m <= t1; m++) {
        // posisi melintang di antara tepi kiri dan kanan pada sampel m
        var L = p.kiri[m], R = p.kanan[m], u = 0.5 + f * 0.9;
        seg.push(r2(R.x + (L.x - R.x) * u) + " " + r2(R.y + (L.y - R.y) * u));
      }
      var lw = r2(0.6 + acak3(seed, s, 202) * 1.0), op = r2(0.25 + acak3(seed, s, 203) * 0.35);
      sv += '<path d="M' + seg.join(" L") + '" fill="none" stroke="' + warna + '" stroke-width="' + lw +
        '" stroke-opacity="' + op + '" stroke-linecap="round"/>';
    }
    return { d: d, svg: '<g><path d="' + d + '" fill="' + warna + '" fill-opacity="' + r2(opas) + '"/>' + sv + "</g>" };
  }

  // ------------------------------------------------------------------- didih
  // Seed untuk guratan/butiran "mendidih" (berubah tiap kelompok didih, runtime.benihDidih).
  // kurangiGerak: tekstur diam, seed selalu seed kelompok pertama. Memerlukan runtime.js.
  function didih(kunci, frame, o) {
    o = o || {};
    var bd = akar.benihDidih || (akar.VideoTerprogram && akar.VideoTerprogram.benihDidih);
    if (typeof bd !== "function") galat("didih memerlukan runtime.js (benihDidih) dimuat lebih dulu");
    return bd(kunci, o.kurangiGerak ? 0 : frame, { fps: o.fps, fpsDidih: o.fpsDidih });
  }

  // Helper opsional satu-satunya yang menyentuh DOM: mengganti isi elemen SVG.
  function pasang(elemen, svg) {
    if (!elemen) galat("pasang: elemen kosong");
    elemen.innerHTML = svg;
  }

  // ------------------------------------------------- gaya visual sebagai data (KP-140)
  // Aditif: tidak mengubah fungsi di atas. Validator ada di gaya-visual.js (dimuat lebih dulu).
  function gayaVisual() {
    var gv = akar.GayaVisual || (typeof require === "function" ? require("./gaya-visual.js") : null);
    if (!gv) galat("dariData/variabelCss memerlukan gaya-visual.js (GayaVisual) dimuat lebih dulu");
    return gv;
  }
  function dariData(gaya, opsi) { return gayaVisual().validasi(gaya, opsi); }
  function variabelCss(token) { return gayaVisual().variabelCss(token); }

  var api = {
    titikHalftone: titikHalftone, halftone: halftone, kertas: kertas, potongKertas: potongKertas,
    pita: pita, guratan: guratan, didih: didih, pasang: pasang,
    dariData: dariData, variabelCss: variabelCss,
  };
  akar.Gaya = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
