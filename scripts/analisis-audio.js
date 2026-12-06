/*!
 * analisis-audio.js — helper murni untuk memakai keluaran `bun run analisis-audio`
 * (analisis-audio.json) di komposisi.
 *
 * Dimuat komposisi (tidak bergantung pada runtime.js): <script src=".../scripts/analisis-audio.js"></script>
 * lalu dipakai lewat window.AnalisisAudio. Data (isi analisis-audio.json) dikirim lewat props.
 * Semua fungsi MURNI dari nomor frame dan data: tanpa pembacaan jam, bilangan acak, timer, CSS
 * animation/transition, dan tanpa DOM. Frame di luar rentang data dianggap senyap (level 0).
 * Karya asli repo ini.
 *
 * API (rincian: docs/analisis-audio.md)
 *   level(data, frame, pita?)   -> bilangan bulat 0..1000: dB data dipetakan linear dari lantai (-60 dB) ke 0 dB;
 *                                  tanpa `pita` = level RMS keseluruhan, dengan `pita` (indeks 0..jumlahPita-1) = energi pita itu
 *   desibel(data, frame, pita?) -> dB x 10 mentah (bilangan bulat, lantai data.lantaiDb10)
 *   senyap(data, frame)         -> {indeks, awal, akhir} interval senyap yang memuat frame, atau null
 *   halus(data, frame, {jendela, pita}) -> rata-rata level di jendela frame berpusat (bawaan 5, dibulatkan ke ganjil, dijepit di tepi)
 */
(function (akar) {
  "use strict";

  var LANTAI_TAMPIL = -600; // dB x 10 yang dipetakan ke level 0

  function periksa(data) {
    if (!data || !Array.isArray(data.db) || !Array.isArray(data.pita) || !Array.isArray(data.senyap)) {
      throw new Error("AnalisisAudio: data harus berisi larik `db`, `pita`, dan `senyap` (isi analisis-audio.json)");
    }
  }
  function periksaPita(data, pita) {
    if (!(Number.isInteger(pita) && pita >= 0 && pita < data.jumlahPita)) {
      throw new Error("AnalisisAudio: pita harus bilangan bulat 0.." + (data.jumlahPita - 1));
    }
  }
  function ada(data, frame) {
    return Number.isInteger(frame) && frame >= 0 && frame < data.db.length;
  }
  function desibel(data, frame, pita) {
    periksa(data);
    if (pita !== undefined) periksaPita(data, pita);
    if (!ada(data, frame)) return data.lantaiDb10;
    return pita === undefined ? data.db[frame] : data.pita[frame][pita];
  }
  function keLevel(db10) {
    var v = Math.round(((db10 - LANTAI_TAMPIL) * 1000) / -LANTAI_TAMPIL);
    return v < 0 ? 0 : v > 1000 ? 1000 : v;
  }
  function level(data, frame, pita) {
    return keLevel(desibel(data, frame, pita));
  }
  function senyap(data, frame) {
    periksa(data);
    if (!ada(data, frame)) return null;
    var s = data.senyap;
    for (var i = 0; i < s.length; i++) {
      if (frame >= s[i].awal && frame < s[i].akhir) return { indeks: i, awal: s[i].awal, akhir: s[i].akhir };
    }
    return null;
  }
  function halus(data, frame, opsi) {
    periksa(data);
    var o = opsi || {};
    var j = o.jendela === undefined ? 5 : o.jendela;
    if (!(Number.isInteger(j) && j >= 1)) throw new Error("AnalisisAudio: jendela harus bilangan bulat >= 1");
    if (o.pita !== undefined) periksaPita(data, o.pita);
    var sisi = Math.floor(j / 2);
    var a = Math.max(0, frame - sisi), z = Math.min(data.db.length - 1, frame + sisi);
    if (!ada(data, frame) || a > z) return 0;
    var jml = 0;
    for (var f = a; f <= z; f++) jml += level(data, f, o.pita);
    return Math.round(jml / (z - a + 1));
  }

  var API = { level: level, desibel: desibel, senyap: senyap, halus: halus };
  akar.AnalisisAudio = API;
})(typeof window !== "undefined" ? window : globalThis);
