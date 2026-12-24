/*!
 * tokoh.js — rig tokoh generik untuk awvd: pose dan emosi dari data, dihitung per frame.
 *
 * Dimuat komposisi SETELAH runtime.js: <script src=".../scripts/tokoh.js"></script>, lalu dipakai
 * lewat window.Tokoh. Memakai easing, benihDidih, acak, dan tahan dari runtime.js.
 * Semua fungsi MURNI dari nomor frame (kecuali pasang/terapkan, helper DOM opsional): tanpa
 * Date.now(), Math.random(), timer, CSS animation. Karya asli repo ini: kerangka, pustaka pose,
 * pustaka emosi, dan model gerak ditulis sendiri; tidak meniru tokoh, nama, atau tabel proyek lain.
 * The rig draws no character: a project maps its own SVG parts to the joints, or uses the built-in
 * presenter avatar in avatar-nusa.js (KP-152).
 *
 * MODEL
 *   Kerangka humanoid sederhana (11 sendi bernama, berinduk). Pivot sendi dalam KOORDINAT SVG pose
 *   diam (origin di pinggul, y ke bawah) supaya <g transform="rotate(a px py)"> bersarang langsung
 *   bekerja. "kiri" dan "kanan" = sisi kiri dan kanan LAYAR (x lebih kecil = kiri). Sudut dalam
 *   derajat apa adanya seperti SVG rotate: positif = searah jarum jam.
 *   Pose = { akar: { x, y }, sudut: { sendi: derajat } }; sendi yang tak ditulis bernilai 0.
 *   Emosi = { alis: { tinggi, sudut, selisih }, mata: { bukaan, pandangX, pandangY },
 *             mulut: { lengkung, bukaan, lebar }, badan: { dy, squash, rot },
 *             antisipasi?, take?, kuatTake? }; bagian yang tak ditulis memakai nilai netral.
 *   Urutan kunci [{ pada, pose?, emosi?, transisi? }]: pada naik tegas; pose dan emosi nama
 *   pustaka atau objek sebaris; transisi = { durasi = 10, easing, antisipasi, take,
 *   kuatAntisipasi = 0.12, kuatTake } dalam frame. Nilai di frame f dihitung tanpa status dari
 *   urutan, jadi hasilnya tak bergantung urutan pemanggilan frame.
 *
 * API (rincian: docs/tokoh.md)
 *   SENDI, KERANGKA, POSE, EMOSI                          data bawaan (dibekukan)
 *   keadaan(frame, urutan, { fps, kunci, kurangiGerak, tahan, tahanMulai, idle, kedip, pustaka, ... })
 *     -> { frame, akar, sudut, wajah, tubuh, kedip, napas, kurangiGerak }
 *   siapkan(urutan, { pustaka }) -> urutan tervalidasi untuk dipakai ulang di keadaan()
 *   kedip(frame, { kunci, fps, selang, durasi }) -> 0..1      napas(frame, { fps, periode }) -> -1..1
 *   susun(keadaan, { pivot, alas }) -> { akar, sendi: { nama: "rotate(a px py)" } }
 *   wajah(w, { geom, kedip }) -> { alisKiri, alisKanan, mataKiri, mataKanan, mulut, pupilKiri, pupilKanan }
 *   gambarWajah(w, opsi) -> string <g> SVG (hanya elemen g, path, circle)
 *   cerminkan(pose, { pustaka }) -> pose dicerminkan kiri-kanan
 *   pasang(peta, { dokumen, pivot, geom }) / terapkan(pegangan, keadaan)   helper DOM opsional
 */
(function (akar) {
  "use strict";

  function galat(fn, pesan) { throw new Error("tokoh.js: " + fn + ": " + pesan); }
  function ok(v) { return typeof v === "number" && isFinite(v); }
  function r(n, d) {
    var k = Math.pow(10, d == null ? 4 : d);
    var v = Math.round(n * k) / k;
    return v === 0 ? 0 : v; // hindari -0
  }
  function runtime(fn) {
    var rt = akar.VideoTerprogram || (typeof require === "function" ? require("./runtime.js") : null);
    if (!rt || !rt.easing || !rt.benihDidih || !rt.acak || !rt.tahan) {
      galat(fn, "runtime.js (easing, benihDidih, acak, tahan) harus dimuat lebih dulu");
    }
    return rt;
  }
  function salin(o) { return JSON.parse(JSON.stringify(o)); }
  function bekukan(o) {
    if (o && typeof o === "object") { Object.keys(o).forEach(function (k) { bekukan(o[k]); }); Object.freeze(o); }
    return o;
  }

  // ------------------------------------------------------------------ kerangka
  var SENDI = ["badan", "kepala", "lenganAtasKiri", "lenganBawahKiri", "lenganAtasKanan", "lenganBawahKanan",
    "kakiKiri", "betisKiri", "kakiKanan", "betisKanan"];
  // Pivot bawaan (koordinat pose diam; origin pinggul, y ke bawah; tinggi tokoh sekitar 260).
  var KERANGKA = bekukan({
    badan: { induk: "akar", pivot: { x: 0, y: 0 } },
    kepala: { induk: "badan", pivot: { x: 0, y: -120 } },
    lenganAtasKiri: { induk: "badan", pivot: { x: -38, y: -100 } },
    lenganBawahKiri: { induk: "lenganAtasKiri", pivot: { x: -44, y: -45 } },
    lenganAtasKanan: { induk: "badan", pivot: { x: 38, y: -100 } },
    lenganBawahKanan: { induk: "lenganAtasKanan", pivot: { x: 44, y: -45 } },
    kakiKiri: { induk: "akar", pivot: { x: -18, y: 0 } },
    betisKiri: { induk: "kakiKiri", pivot: { x: -18, y: 55 } },
    kakiKanan: { induk: "akar", pivot: { x: 18, y: 0 } },
    betisKanan: { induk: "kakiKanan", pivot: { x: 18, y: 55 } }
  });
  var ALAS = { x: 0, y: 110 }; // titik tumpu squash dan rotasi tubuh (telapak kaki)

  function pose(x, y, s) { return { akar: { x: x, y: y }, sudut: s }; }
  var POSE_DASAR = {
    berdiri: pose(0, 0, { lenganAtasKiri: 4, lenganAtasKanan: -4, lenganBawahKiri: 2, lenganBawahKanan: -2 }),
    melambai: pose(0, 0, { lenganAtasKanan: -150, lenganBawahKanan: 30, lenganAtasKiri: 4, kepala: -4 }),
    menunjuk: pose(0, 0, { lenganAtasKanan: -80, lenganBawahKanan: -4, lenganAtasKiri: 4, kepala: -5, badan: -2 }),
    berpikir: pose(0, 0, { lenganAtasKanan: 30, lenganBawahKanan: 150, lenganAtasKiri: -20, lenganBawahKiri: -70, kepala: 8 }),
    bersorak: pose(0, -12, { lenganAtasKiri: 150, lenganAtasKanan: -150, lenganBawahKiri: 10, lenganBawahKanan: -10, kepala: -4,
      kakiKiri: 6, kakiKanan: -6 }),
    angkatBahu: pose(0, 2, { lenganAtasKiri: 22, lenganBawahKiri: 70, lenganAtasKanan: -22, lenganBawahKanan: -70, kepala: 8 }),
    duduk: pose(0, 40, { lenganAtasKiri: 8, lenganBawahKiri: -20, lenganAtasKanan: -8, lenganBawahKanan: 20,
      kakiKiri: 32, betisKiri: -32, kakiKanan: -32, betisKanan: 32 }),
    berjalan: pose(0, 0, { badan: 2, lenganAtasKiri: -16, lenganAtasKanan: 16, kakiKiri: 14, betisKiri: -8, kakiKanan: -14, betisKanan: 10 })
  };

  var BAGIAN_EMOSI = { alis: ["tinggi", "sudut", "selisih"], mata: ["bukaan", "pandangX", "pandangY"],
    mulut: ["lengkung", "bukaan", "lebar"], badan: ["dy", "squash", "rot"] };
  var BAGIAN = ["alis", "mata", "mulut", "badan"];
  function emosi(a, m, u, b, gaya) {
    var o = {
      alis: { tinggi: a[0], sudut: a[1], selisih: a[2] || 0 },
      mata: { bukaan: m[0], pandangX: m[1] || 0, pandangY: m[2] || 0 },
      mulut: { lengkung: u[0], bukaan: u[1], lebar: u[2] },
      badan: { dy: b[0], squash: b[1], rot: b[2] || 0 }
    };
    if (gaya) { o.antisipasi = gaya[0]; o.take = gaya[1]; o.kuatTake = gaya[2]; }
    return o;
  }
  var EMOSI_DASAR = {
    netral: emosi([0, 0], [0.7], [0.1, 0, 1], [0, 0]),
    senang: emosi([0.3, 6], [0.6], [0.8, 0.3, 1.2], [-2, 0.02], [0, 3, 0.18]),
    sedih: emosi([-0.1, 18], [0.45, 0, 0.3], [-0.6, 0, 0.9], [3, -0.03, 2]),
    kaget: emosi([1, 4], [1], [0, 0.8, 0.6], [-6, 0.06], [2, 4, 0.3]),
    marah: emosi([-0.2, -22], [0.5], [-0.5, 0.15, 1], [1, -0.02, -1], [1, 2, 0.12]),
    bingung: emosi([0.2, 8, 0.5], [0.75, 0.3, -0.2], [-0.15, 0, 0.8], [0, 0, 4]),
    takut: emosi([0.8, 16], [0.95], [-0.3, 0.5, 0.8], [2, -0.04], [2, 3, 0.2]),
    malu: emosi([0.1, 10], [0.4, -0.5, 0.5], [0.3, 0, 0.7], [2, -0.02, -3]),
    bangga: emosi([0.4, -4], [0.5, 0, -0.2], [0.6, 0, 1.1], [-4, 0.03], [0, 3, 0.15]),
    mengantuk: emosi([-0.3, 4], [0.2], [-0.05, 0.15, 0.9], [4, -0.04, 3]),
    geli: emosi([0.3, 4], [0.25], [1, 0.8, 1.3], [-2, 0.03], [0, 3, 0.2]),
    penasaran: emosi([0.6, -2], [0.9, 0, -0.3], [0.2, 0.2, 0.7], [-2, 0.02, 2], [1, 3, 0.15])
  };
  var POSE = bekukan(salin(POSE_DASAR));
  var EMOSI = bekukan(salin(EMOSI_DASAR));

  // ------------------------------------------------------------ normalisasi data
  var POLA_NAMA = /^[A-Za-z][A-Za-z0-9_-]*$/;
  var BATAS_ABS = 1000;

  function cekAngka(fn, label, v) {
    if (!ok(v) || Math.abs(v) > BATAS_ABS) galat(fn, label + " harus angka terhingga (|nilai| <= " + BATAS_ABS + ")");
    return v;
  }
  function cekKunciObjek(fn, label, o, izin) {
    if (!o || typeof o !== "object" || Array.isArray(o)) galat(fn, label + " harus objek");
    Object.keys(o).forEach(function (k) {
      if (izin.indexOf(k) < 0) galat(fn, label + ": kunci '" + k + "' tidak dikenal (izin: " + izin.join(", ") + ")");
    });
  }

  function normPose(fn, label, p) {
    cekKunciObjek(fn, label, p, ["akar", "sudut"]);
    var akarP = { x: 0, y: 0 }, sudut = {};
    SENDI.forEach(function (s) { sudut[s] = 0; });
    if (p.akar != null) {
      cekKunciObjek(fn, label + ".akar", p.akar, ["x", "y"]);
      if (p.akar.x != null) akarP.x = cekAngka(fn, label + ".akar.x", p.akar.x);
      if (p.akar.y != null) akarP.y = cekAngka(fn, label + ".akar.y", p.akar.y);
    }
    if (p.sudut != null) {
      cekKunciObjek(fn, label + ".sudut", p.sudut, SENDI);
      Object.keys(p.sudut).forEach(function (s) {
        var a = cekAngka(fn, label + ".sudut." + s, p.sudut[s]);
        if (Math.abs(a) > 360) galat(fn, label + ".sudut." + s + " harus di antara -360 dan 360 derajat");
        sudut[s] = a;
      });
    }
    return { akar: akarP, sudut: sudut };
  }

  function normEmosi(fn, label, e) {
    cekKunciObjek(fn, label, e, BAGIAN.concat(["antisipasi", "take", "kuatTake"]));
    var o = {};
    BAGIAN.forEach(function (b) {
      o[b] = {};
      BAGIAN_EMOSI[b].forEach(function (k) { o[b][k] = EMOSI_DASAR.netral[b][k]; });
      if (e[b] != null) {
        cekKunciObjek(fn, label + "." + b, e[b], BAGIAN_EMOSI[b]);
        Object.keys(e[b]).forEach(function (k) { o[b][k] = cekAngka(fn, label + "." + b + "." + k, e[b][k]); });
      }
    });
    ["antisipasi", "take", "kuatTake"].forEach(function (k) {
      if (e[k] != null) {
        cekAngka(fn, label + "." + k, e[k]);
        if (e[k] < 0) galat(fn, label + "." + k + " harus >= 0");
        o[k] = e[k];
      }
    });
    return o;
  }

  // Pustaka efektif: bawaan + tambahan proyek (nama tambahan boleh menimpa bawaan).
  var LIB_BAWAAN = null;
  function pustakaEfektif(fn, p) {
    if (p == null && LIB_BAWAAN) return LIB_BAWAAN;
    var h = { pose: {}, emosi: {} };
    Object.keys(POSE_DASAR).forEach(function (k) { h.pose[k] = normPose(fn, "pose '" + k + "'", POSE_DASAR[k]); });
    Object.keys(EMOSI_DASAR).forEach(function (k) { h.emosi[k] = normEmosi(fn, "emosi '" + k + "'", EMOSI_DASAR[k]); });
    if (p == null) { LIB_BAWAAN = h; return h; }
    cekKunciObjek(fn, "pustaka", p, ["pose", "emosi"]);
    ["pose", "emosi"].forEach(function (j) {
      if (p[j] == null) return;
      if (typeof p[j] !== "object" || Array.isArray(p[j])) galat(fn, "pustaka." + j + " harus objek nama -> data");
      Object.keys(p[j]).forEach(function (nama) {
        if (!POLA_NAMA.test(nama)) galat(fn, "pustaka." + j + ": nama '" + nama + "' tidak sah (huruf, angka, _ atau -)");
        var label = "pustaka." + j + "." + nama;
        h[j][nama] = j === "pose" ? normPose(fn, label, p[j][nama]) : normEmosi(fn, label, p[j][nama]);
      });
    });
    return h;
  }

  function selesaikan(fn, jenis, nilai, lib, label) {
    if (typeof nilai === "string") {
      if (!Object.prototype.hasOwnProperty.call(lib[jenis], nilai)) {
        galat(fn, label + ": " + jenis + " '" + nilai + "' tidak dikenal (tersedia: " + Object.keys(lib[jenis]).join(", ") + ")");
      }
      return lib[jenis][nilai];
    }
    return jenis === "pose" ? normPose(fn, label, nilai) : normEmosi(fn, label, nilai);
  }

  // ------------------------------------------------------------ vektor datar
  function vekPose(p) {
    var v = [p.akar.x, p.akar.y];
    SENDI.forEach(function (s) { v.push(p.sudut[s]); });
    return v;
  }
  function dariVekPose(v) {
    var sudut = {};
    SENDI.forEach(function (s, i) { sudut[s] = r(v[2 + i]); });
    return { akar: { x: r(v[0]), y: r(v[1]) }, sudut: sudut };
  }
  function vekEmosi(e) {
    var v = [];
    BAGIAN.forEach(function (b) { BAGIAN_EMOSI[b].forEach(function (k) { v.push(e[b][k]); }); });
    return v;
  }
  function dariVekEmosi(v) {
    var o = {}, i = 0;
    BAGIAN.forEach(function (b) { o[b] = {}; BAGIAN_EMOSI[b].forEach(function (k) { o[b][k] = v[i++]; }); });
    return o;
  }
  function jepit(x, a, b) { return Math.min(b, Math.max(a, x)); }

  // ------------------------------------------------------------ jalur transisi
  function mulus(u) { return u * u * (3 - 2 * u); }

  function resolusiEasing(fn, rt, e) {
    if (e == null) return rt.easing.masukKeluarCubic;
    if (typeof e === "function") return e;
    if (typeof e === "string") {
      if (typeof rt.easing[e] !== "function" || e === "bezier" || e === "langkah") {
        galat(fn, "easing '" + e + "' tidak dikenal");
      }
      return rt.easing[e];
    }
    if (Array.isArray(e) && e.length === 4 && e.every(ok) && typeof rt.easing.bezier === "function") {
      return rt.easing.bezier(e[0], e[1], e[2], e[3]);
    }
    return galat(fn, "easing harus nama, fungsi, atau [x1, y1, x2, y2]");
  }

  // Nilai segmen dari `awal` ke `tujuan` pada u = frame - pada. Fase: antisipasi (menarik mundur),
  // utama (menuju tujuan + overshoot), take (menetap dari overshoot). Hanya di dalam jendela
  // [0, durasi]; di luarnya nilai tetap `tujuan`.
  function segmen(awal, tujuan, ev, u, langsung) {
    var d = ev.durasi;
    if (langsung || d <= 0 || u >= d) return tujuan;
    var A = ev.antisipasi, T = ev.take, ka = A > 0 ? ev.kuatAntisipasi : 0, kt = T > 0 ? ev.kuatTake : 0, p;
    if (u < A) p = -ka * mulus(u / A);
    else if (u < d - T) p = -ka + (1 + kt + ka) * ev.ease((u - A) / (d - T - A));
    else p = 1 + kt - kt * mulus((u - (d - T)) / T);
    return tujuan.map(function (t, i) { return awal[i] + (t - awal[i]) * p; });
  }

  function evalJalur(jalur, f, langsung) {
    var ev = jalur.ev, awal = ev[0].vek, i, idx = 0, awalIdx = awal;
    // awal tiap segmen = nilai segmen sebelumnya pada frame `pada` segmen ini (kontinu)
    for (i = 1; i < ev.length; i++) {
      if (f < ev[i].pada) break;
      awalIdx = i === 1 ? ev[0].vek : segmen(awalIdx, ev[i - 1].vek, ev[i - 1], ev[i].pada - ev[i - 1].pada, langsung);
      idx = i;
    }
    if (idx === 0) return ev[0].vek;
    // awalIdx kini = awal segmen idx
    return segmen(awalIdx, ev[idx].vek, ev[idx], f - ev[idx].pada, langsung);
  }

  // ------------------------------------------------------------ urutan kunci
  function siapkan(urutan, opsi) {
    var fn = "siapkan";
    if (urutan && urutan.__tokoh === true) return urutan;
    opsi = opsi || {};
    var rt = runtime(fn), lib = pustakaEfektif(fn, opsi.pustaka);
    if (!Array.isArray(urutan) || urutan.length < 1) galat(fn, "urutan harus larik >= 1 kunci { pada, pose?, emosi?, transisi? }");
    var jalurPose = { ev: [] }, jalurEmosi = { ev: [] };
    urutan.forEach(function (k, i) {
      var l = "urutan[" + i + "]";
      cekKunciObjek(fn, l, k, ["pada", "pose", "emosi", "transisi"]);
      if (!ok(k.pada)) galat(fn, l + ".pada harus angka terhingga");
      if (i > 0 && !(k.pada > urutan[i - 1].pada)) galat(fn, "pada harus naik tegas (" + l + ")");
      if (k.pose == null && k.emosi == null) galat(fn, l + " harus punya 'pose' atau 'emosi'");
      var t = k.transisi || {};
      cekKunciObjek(fn, l + ".transisi", t, ["durasi", "easing", "antisipasi", "take", "kuatAntisipasi", "kuatTake"]);
      [["pose", jalurPose], ["emosi", jalurEmosi]].forEach(function (jj) {
        var jenis = jj[0], jalur = jj[1];
        if (k[jenis] == null) return;
        var data = selesaikan(fn, jenis, k[jenis], lib, l + "." + jenis);
        var durasi = t.durasi == null ? 10 : t.durasi;
        var ev = {
          pada: k.pada,
          vek: jenis === "pose" ? vekPose(data) : vekEmosi(data),
          durasi: durasi,
          antisipasi: t.antisipasi == null ? (data.antisipasi == null ? 0 : data.antisipasi) : t.antisipasi,
          take: t.take == null ? (data.take == null ? 0 : data.take) : t.take,
          kuatAntisipasi: t.kuatAntisipasi == null ? 0.12 : t.kuatAntisipasi,
          kuatTake: t.kuatTake == null ? (data.kuatTake == null ? 0.15 : data.kuatTake) : t.kuatTake,
          ease: resolusiEasing(fn, rt, t.easing)
        };
        ["durasi", "antisipasi", "take"].forEach(function (nm) {
          if (!ok(ev[nm]) || ev[nm] < 0 || ev[nm] % 1 !== 0) galat(fn, l + ".transisi." + nm + " harus bilangan bulat >= 0");
        });
        ["kuatAntisipasi", "kuatTake"].forEach(function (nm) {
          if (!ok(ev[nm]) || ev[nm] < 0 || ev[nm] > 1) galat(fn, l + ".transisi." + nm + " harus angka 0 sampai 1");
        });
        // Bawaan dari data emosi dipangkas supaya muat; nilai eksplisit di transisi harus muat.
        if (t.antisipasi == null) ev.antisipasi = Math.min(ev.antisipasi, Math.max(0, durasi - 1));
        if (t.take == null) ev.take = Math.min(ev.take, Math.max(0, durasi - 1 - ev.antisipasi));
        if (ev.antisipasi + ev.take > 0 && ev.antisipasi + ev.take >= durasi) {
          galat(fn, l + ".transisi: antisipasi + take harus lebih kecil dari durasi");
        }
        jalur.ev.push(ev);
      });
    });
    if (!jalurPose.ev.length) jalurPose.ev.push({ pada: urutan[0].pada, vek: vekPose(lib.pose.berdiri), durasi: 0, antisipasi: 0, take: 0, kuatAntisipasi: 0, kuatTake: 0, ease: null });
    if (!jalurEmosi.ev.length) jalurEmosi.ev.push({ pada: urutan[0].pada, vek: vekEmosi(lib.emosi.netral), durasi: 0, antisipasi: 0, take: 0, kuatAntisipasi: 0, kuatTake: 0, ease: null });
    return { __tokoh: true, pose: jalurPose, emosi: jalurEmosi };
  }

  // ------------------------------------------------------------ kedip dan napas
  function cekFps(fn, v) { if (!ok(v) || v <= 0) galat(fn, "'fps' harus angka positif"); }

  // Kedip ber-seed: waktu dibagi slot `selang` detik; tiap slot punya satu kedipan di offset acak
  // (dari benihDidih(kunci, nomor slot)); profil segitiga 0..1..0 selama `durasi` frame.
  function kedip(frame, o) {
    var fn = "kedip";
    o = o || {};
    var rt = runtime(fn);
    if (!ok(frame)) galat(fn, "frame harus angka terhingga");
    cekFps(fn, o.fps);
    var selangDetik = o.selang == null ? 3.6 : o.selang, dur = o.durasi == null ? 5 : o.durasi;
    if (!ok(selangDetik) || selangDetik <= 0) galat(fn, "'selang' harus angka positif (detik)");
    if (!ok(dur) || dur < 1 || dur % 1 !== 0) galat(fn, "'durasi' harus bilangan bulat >= 1 (frame)");
    var kunci = o.kunci == null ? "tokoh" : o.kunci;
    if (typeof kunci !== "string" && !ok(kunci)) galat(fn, "'kunci' harus string atau angka");
    var selang = Math.max(Math.round(selangDetik * o.fps), dur + 1);
    var slot = Math.floor(frame / selang);
    var u0 = rt.acak(rt.benihDidih(String(kunci) + "#kedip", slot, { fps: 1, fpsDidih: 1 }))();
    var mulai = slot * selang + Math.floor(u0 * (selang - dur + 1));
    var u = (frame - mulai + 0.5) / dur;
    if (u <= 0 || u >= 1) return 0;
    return r(1 - Math.abs(2 * u - 1));
  }

  function napas(frame, o) {
    var fn = "napas";
    o = o || {};
    if (!ok(frame)) galat(fn, "frame harus angka terhingga");
    cekFps(fn, o.fps);
    var p = o.periode == null ? 3.2 : o.periode;
    if (!ok(p) || p <= 0) galat(fn, "'periode' harus angka positif (detik)");
    return r(Math.sin((2 * Math.PI * frame) / (o.fps * p)));
  }

  // ------------------------------------------------------------ keadaan per frame
  function keadaan(frame, urutan, o) {
    var fn = "keadaan";
    o = o || {};
    var rt = runtime(fn);
    if (!ok(frame)) galat(fn, "frame harus angka terhingga");
    cekFps(fn, o.fps);
    var sp = siapkan(urutan, { pustaka: o.pustaka });
    var kurangi = !!o.kurangiGerak || o.profil === "kurangiGerak";
    var f = frame;
    if (o.tahan != null) f = rt.tahan(frame, o.tahan, { mulai: o.tahanMulai == null ? 0 : o.tahanMulai });
    var p = dariVekPose(evalJalur(sp.pose, f, kurangi));
    var e = dariVekEmosi(evalJalur(sp.emosi, f, kurangi));
    var idle = o.idle !== false && !kurangi;
    var berkedip = o.kedip !== false && !kurangi;
    var nap = idle ? napas(f, { fps: o.fps, periode: o.napasPeriode }) : 0;
    var ked = berkedip ? kedip(f, { kunci: o.kunci, fps: o.fps, selang: o.kedipSelang, durasi: o.kedipDurasi }) : 0;
    var napasDy = o.napasDy == null ? 1.2 : o.napasDy, napasSq = o.napasSquash == null ? 0.008 : o.napasSquash;
    if (!ok(napasDy) || !ok(napasSq)) galat(fn, "'napasDy' dan 'napasSquash' harus angka terhingga");
    var w = {
      alis: { tinggi: r(jepit(e.alis.tinggi, -1.5, 1.5)), sudut: r(jepit(e.alis.sudut, -45, 45)), selisih: r(jepit(e.alis.selisih, -1.5, 1.5)) },
      mata: { bukaan: r(jepit(e.mata.bukaan, 0, 1)), pandangX: r(jepit(e.mata.pandangX, -1, 1)), pandangY: r(jepit(e.mata.pandangY, -1, 1)) },
      mulut: { lengkung: r(jepit(e.mulut.lengkung, -1, 1)), bukaan: r(jepit(e.mulut.bukaan, 0, 1)), lebar: r(jepit(e.mulut.lebar, 0.2, 2)) }
    };
    return {
      frame: f,
      akar: p.akar,
      sudut: p.sudut,
      wajah: w,
      tubuh: { dy: r(e.badan.dy + nap * napasDy), squash: r(jepit(e.badan.squash + nap * napasSq, -0.5, 0.5)), rot: r(e.badan.rot) },
      kedip: ked,
      napas: nap,
      kurangiGerak: kurangi
    };
  }

  // ------------------------------------------------------------ transform SVG
  function pivotEfektif(fn, ganti) {
    var p = {};
    SENDI.forEach(function (s) { p[s] = { x: KERANGKA[s].pivot.x, y: KERANGKA[s].pivot.y }; });
    if (ganti != null) {
      cekKunciObjek(fn, "pivot", ganti, SENDI);
      Object.keys(ganti).forEach(function (s) {
        var v = ganti[s];
        if (!v || !ok(v.x) || !ok(v.y)) galat(fn, "pivot." + s + " harus { x, y } angka terhingga");
        p[s] = { x: v.x, y: v.y };
      });
    }
    return p;
  }
  function cekKeadaan(fn, k) {
    if (!k || !k.akar || !k.sudut || !k.tubuh || !ok(k.akar.x) || !ok(k.akar.y)) {
      galat(fn, "keadaan tidak sah (hasil keadaan() diharapkan)");
    }
    SENDI.forEach(function (s) { if (!ok(k.sudut[s])) galat(fn, "keadaan.sudut." + s + " harus angka terhingga"); });
    if (!ok(k.tubuh.dy) || !ok(k.tubuh.squash) || !ok(k.tubuh.rot)) galat(fn, "keadaan.tubuh tidak sah");
  }

  // Transform untuk grup akar dan tiap sendi. Grup SVG disarangkan menurut KERANGKA, bagian digambar
  // pada pose diam, dan tiap grup sendi diberi transform "rotate(a px py)".
  function susun(k, o) {
    var fn = "susun";
    o = o || {};
    cekKeadaan(fn, k);
    var pv = pivotEfektif(fn, o.pivot);
    var alas = o.alas == null ? ALAS : o.alas;
    if (!ok(alas.x) || !ok(alas.y)) galat(fn, "'alas' harus { x, y } angka terhingga");
    var sy = 1 + k.tubuh.squash, sx = 1 / sy;
    var akarT = "translate(" + r(k.akar.x) + " " + r(k.akar.y + k.tubuh.dy) + ") rotate(" + r(k.tubuh.rot) + " " + r(alas.x) + " " + r(alas.y) +
      ") translate(" + r(alas.x) + " " + r(alas.y) + ") scale(" + r(sx, 5) + " " + r(sy, 5) + ") translate(" + r(-alas.x) + " " + r(-alas.y) + ")";
    var sendi = {};
    SENDI.forEach(function (s) { sendi[s] = "rotate(" + r(k.sudut[s]) + " " + r(pv[s].x) + " " + r(pv[s].y) + ")"; });
    return { akar: akarT, sendi: sendi };
  }

  // ------------------------------------------------------------ geometri wajah
  var GEOM_BAWAAN = {
    mataKiri: { x: -22, y: -6 }, mataKanan: { x: 22, y: -6 }, lebarMata: 16, tinggiMata: 14,
    alisKiri: { x: -22, y: -30 }, alisKanan: { x: 22, y: -30 }, lebarAlis: 20, jangkauanAlis: 8,
    mulut: { x: 0, y: 24 }, lebarMulut: 30, pupil: 4
  };
  function geomEfektif(fn, g) {
    var h = salin(GEOM_BAWAAN);
    if (g == null) return h;
    cekKunciObjek(fn, "geom", g, Object.keys(GEOM_BAWAAN));
    Object.keys(g).forEach(function (kk) {
      var v = g[kk];
      if (typeof GEOM_BAWAAN[kk] === "object") {
        if (!v || !ok(v.x) || !ok(v.y)) galat(fn, "geom." + kk + " harus { x, y } angka terhingga");
        h[kk] = { x: v.x, y: v.y };
      } else {
        if (!ok(v) || v <= 0) galat(fn, "geom." + kk + " harus angka positif");
        h[kk] = v;
      }
    });
    return h;
  }
  function cekWajah(fn, w) {
    if (!w || !w.alis || !w.mata || !w.mulut) galat(fn, "wajah tidak sah (keadaan.wajah diharapkan)");
    [["alis", ["tinggi", "sudut", "selisih"]], ["mata", ["bukaan", "pandangX", "pandangY"]], ["mulut", ["lengkung", "bukaan", "lebar"]]].forEach(function (j) {
      j[1].forEach(function (kk) { if (!ok(w[j[0]][kk])) galat(fn, "wajah." + j[0] + "." + kk + " harus angka terhingga"); });
    });
  }
  function n(v) { return String(r(v, 2)); }

  function pathAlis(g, pusat, tinggi, sudut, kiri) {
    var a = (sudut * Math.PI) / 180, setengah = g.lebarAlis / 2;
    var dx = Math.cos(a) * setengah, dy = Math.sin(a) * setengah;
    var cy = pusat.y - tinggi * g.jangkauanAlis;
    // ujung dalam di sisi tengah wajah (kanan alis kiri, kiri alis kanan); sudut positif = ujung dalam naik
    var sg = kiri ? 1 : -1;
    var dalamX = pusat.x + sg * dx, dalamY = cy - dy, luarX = pusat.x - sg * dx, luarY = cy + dy;
    return "M " + n(luarX) + " " + n(luarY) + " Q " + n(pusat.x) + " " + n(cy - 4) + " " + n(dalamX) + " " + n(dalamY);
  }
  function pathMata(g, pusat, bukaan) {
    var s = g.lebarMata / 2, h = bukaan * g.tinggiMata / 2;
    return "M " + n(pusat.x - s) + " " + n(pusat.y) + " Q " + n(pusat.x) + " " + n(pusat.y - 2 * h) + " " + n(pusat.x + s) + " " + n(pusat.y) +
      " Q " + n(pusat.x) + " " + n(pusat.y + 2 * h) + " " + n(pusat.x - s) + " " + n(pusat.y) + " Z";
  }
  function pathMulut(g, w) {
    var s = (g.lebarMulut * w.lebar) / 2, hm = g.lebarMulut * 0.25, x = g.mulut.x, y = g.mulut.y;
    var kiriX = x - s, kananX = x + s;
    if (w.bukaan < 0.02) {
      return "M " + n(kiriX) + " " + n(y) + " Q " + n(x) + " " + n(y + 2 * w.lengkung * hm) + " " + n(kananX) + " " + n(y);
    }
    var atas = w.lengkung * hm * 0.5;
    var bawah = Math.max(atas + 0.01, w.lengkung * hm + w.bukaan * g.lebarMulut * 0.45);
    return "M " + n(kiriX) + " " + n(y) + " Q " + n(x) + " " + n(y + 2 * atas) + " " + n(kananX) + " " + n(y) +
      " Q " + n(x) + " " + n(y + 2 * bawah) + " " + n(kiriX) + " " + n(y) + " Z";
  }

  function wajah(w, o) {
    var fn = "wajah";
    o = o || {};
    cekWajah(fn, w);
    var g = geomEfektif(fn, o.geom);
    var ked = o.kedip == null ? 0 : o.kedip;
    if (!ok(ked) || ked < 0 || ked > 1) galat(fn, "'kedip' harus angka 0 sampai 1");
    var buka = w.mata.bukaan * (1 - ked), selisih = w.alis.selisih;
    function pupil(pusat) {
      var h = buka * g.tinggiMata / 2;
      return {
        x: r(pusat.x + w.mata.pandangX * g.lebarMata * 0.25, 2),
        y: r(pusat.y + w.mata.pandangY * Math.max(h - g.pupil * 0.5, 0), 2),
        r: r(g.pupil * jepit(h / (g.tinggiMata * 0.3), 0, 1), 2)
      };
    }
    return {
      alisKiri: pathAlis(g, g.alisKiri, w.alis.tinggi + selisih, w.alis.sudut, true),
      alisKanan: pathAlis(g, g.alisKanan, w.alis.tinggi - selisih, w.alis.sudut, false),
      mataKiri: pathMata(g, g.mataKiri, buka),
      mataKanan: pathMata(g, g.mataKanan, buka),
      mulut: pathMulut(g, w.mulut),
      pupilKiri: pupil(g.mataKiri),
      pupilKanan: pupil(g.mataKanan)
    };
  }

  function cekWarna(fn, nama, v) {
    if (typeof v !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(v)) galat(fn, "'" + nama + "' harus warna #rgb atau #rrggbb");
    return v;
  }
  function gambarWajah(w, o) {
    var fn = "gambarWajah";
    o = o || {};
    var tinta = cekWarna(fn, "warna", o.warna == null ? "#222222" : o.warna);
    var putih = cekWarna(fn, "isiMata", o.isiMata == null ? "#ffffff" : o.isiMata);
    var dalam = cekWarna(fn, "isiMulut", o.isiMulut == null ? "#5a1a24" : o.isiMulut);
    var tebal = o.tebal == null ? 3 : o.tebal;
    if (!ok(tebal) || tebal <= 0) galat(fn, "'tebal' harus angka positif");
    var d = wajah(w, { geom: o.geom, kedip: o.kedip });
    var gars = ' fill="none" stroke="' + tinta + '" stroke-width="' + n(tebal) + '" stroke-linecap="round" stroke-linejoin="round"';
    var s = '<g stroke-linejoin="round">';
    s += '<path d="' + d.alisKiri + '"' + gars + "/>" + '<path d="' + d.alisKanan + '"' + gars + "/>";
    [["mataKiri", "pupilKiri"], ["mataKanan", "pupilKanan"]].forEach(function (m) {
      s += '<path d="' + d[m[0]] + '" fill="' + putih + '" stroke="' + tinta + '" stroke-width="' + n(tebal * 0.7) + '" stroke-linejoin="round"/>';
      if (d[m[1]].r >= 0.3) s += '<circle cx="' + n(d[m[1]].x) + '" cy="' + n(d[m[1]].y) + '" r="' + n(d[m[1]].r) + '" fill="' + tinta + '"/>';
    });
    var terbuka = w.mulut.bukaan >= 0.02;
    s += '<path d="' + d.mulut + '" fill="' + (terbuka ? dalam : "none") + '" stroke="' + tinta + '" stroke-width="' + n(tebal) + '" stroke-linecap="round" stroke-linejoin="round"/>';
    return s + "</g>";
  }

  // ------------------------------------------------------------ cermin
  function cerminkan(p, o) {
    var fn = "cerminkan";
    o = o || {};
    var lib = pustakaEfektif(fn, o.pustaka);
    var d = selesaikan(fn, "pose", p, lib, "pose");
    var sudut = {};
    SENDI.forEach(function (s) {
      var t = s.replace(/Kiri$/, "\u0000").replace(/Kanan$/, "Kiri").replace("\u0000", "Kanan");
      sudut[t] = d.sudut[s] === 0 ? 0 : -d.sudut[s];
    });
    return { akar: { x: d.akar.x === 0 ? 0 : -d.akar.x, y: d.akar.y }, sudut: sudut };
  }

  // ------------------------------------------------------------ helper DOM opsional
  // peta: { akar: "id", sendi: { nama: "id" }, wajah: { alisKiri: "id", ..., pupilKiri: "id" } }.
  // Satu-satunya bagian modul yang menyentuh DOM; menulis hanya atribut transform, d, cx, cy, r.
  var KUNCI_WAJAH = ["alisKiri", "alisKanan", "mataKiri", "mataKanan", "mulut"];
  var KUNCI_PUPIL = ["pupilKiri", "pupilKanan"];
  function pasang(peta, o) {
    var fn = "pasang";
    o = o || {};
    var dok = o.dokumen || (typeof document !== "undefined" ? document : null);
    if (!dok || typeof dok.getElementById !== "function") galat(fn, "butuh dokumen DOM (opsi 'dokumen' atau global document)");
    cekKunciObjek(fn, "peta", peta || {}, ["akar", "sendi", "wajah"]);
    var pv = pivotEfektif(fn, o.pivot), geom = geomEfektif(fn, o.geom);
    function cari(id, label) {
      if (typeof id !== "string" || !POLA_NAMA.test(id)) galat(fn, label + ": id '" + id + "' tidak sah");
      var el = dok.getElementById(id);
      if (!el) galat(fn, label + ": elemen #" + id + " tidak ditemukan");
      return el;
    }
    var h = { akar: null, sendi: {}, wajah: {}, pivot: pv, geom: geom };
    if (peta.akar != null) h.akar = cari(peta.akar, "peta.akar");
    if (peta.sendi != null) {
      cekKunciObjek(fn, "peta.sendi", peta.sendi, SENDI);
      Object.keys(peta.sendi).forEach(function (s) { h.sendi[s] = cari(peta.sendi[s], "peta.sendi." + s); });
    }
    if (peta.wajah != null) {
      cekKunciObjek(fn, "peta.wajah", peta.wajah, KUNCI_WAJAH.concat(KUNCI_PUPIL));
      Object.keys(peta.wajah).forEach(function (kk) { h.wajah[kk] = cari(peta.wajah[kk], "peta.wajah." + kk); });
    }
    return h;
  }
  function terapkan(h, k) {
    var fn = "terapkan";
    if (!h || !h.sendi || !h.pivot) galat(fn, "pegangan tidak sah (hasil pasang() diharapkan)");
    cekKeadaan(fn, k);
    var t = susun(k, { pivot: h.pivot });
    if (h.akar) h.akar.setAttribute("transform", t.akar);
    Object.keys(h.sendi).forEach(function (s) { h.sendi[s].setAttribute("transform", t.sendi[s]); });
    if (Object.keys(h.wajah).length) {
      var d = wajah(k.wajah, { geom: h.geom, kedip: k.kedip });
      KUNCI_WAJAH.forEach(function (kk) { if (h.wajah[kk]) h.wajah[kk].setAttribute("d", d[kk]); });
      KUNCI_PUPIL.forEach(function (kk) {
        if (!h.wajah[kk]) return;
        h.wajah[kk].setAttribute("cx", n(d[kk].x));
        h.wajah[kk].setAttribute("cy", n(d[kk].y));
        h.wajah[kk].setAttribute("r", n(d[kk].r));
      });
    }
  }

  var api = {
    SENDI: SENDI, KERANGKA: KERANGKA, POSE: POSE, EMOSI: EMOSI,
    siapkan: siapkan, keadaan: keadaan, kedip: kedip, napas: napas, susun: susun,
    wajah: wajah, gambarWajah: gambarWajah, cerminkan: cerminkan, pasang: pasang, terapkan: terapkan
  };
  akar.Tokoh = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
