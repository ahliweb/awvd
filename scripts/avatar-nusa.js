/*!
 * avatar-nusa.js — Nusa, the built-in presenter avatar of awvd: an original flat SVG figure.
 *
 * Load AFTER runtime.js and tokoh.js, then use window.AvatarNusa. Every function is pure: a state goes
 * in, data or an SVG string comes out; no Date, Math.random, timer, or DOM. Joints and timing come from
 * the rig (tokoh.js); this file adds the drawing, the poses, the faces, the hands, and the mouth.
 * Nusa is a drawn character, not a real person, and wears no official insignia. Original work of this
 * repo (KP-152). Usage and replacement: docs/tokoh.md.
 *
 * Coordinates: origin at the hips, y down, 1 unit = 1 px at scale 1. The figure is drawn from the thighs
 * up (about y -605 to 320), both arms hanging straight down; the rig rotates them.
 *
 * API
 *   POSES, MOODS, HANDS, PIVOT, PALETTE     built-in data (frozen)
 *   keadaan(frame, urutan, options)         Tokoh.keadaan with Nusa's poses and moods, plus `tangan`
 *                                           ([left, right]) and `mulut` ({ w, h, smile })
 *   mulutPada(mouth, frame)                 mouth of a frame; mouth = { open: 0..100[], shape: string }
 *   gambar(state, { tampilan, palet })      SVG string; tampilan "hijab" (default) or "rambut"
 */
(function (root) {
  "use strict";

  function fail(message) { throw new Error("avatar-nusa.js: " + message); }
  function deepFreeze(o) {
    Object.keys(o).forEach(function (k) { if (o[k] && typeof o[k] === "object") deepFreeze(o[k]); });
    return Object.freeze(o);
  }
  function checkKeys(label, value, allowed) {
    if (!value || typeof value !== "object" || Array.isArray(value)) fail(label + " must be an object");
    Object.keys(value).forEach(function (k) {
      if (allowed.indexOf(k) < 0) fail(label + ": unknown key '" + k + "' (allowed: " + allowed.join(", ") + ")");
    });
  }

  var PALETTE = deepFreeze({
    skin: "#d09567", skinShade: "#b87b50", cheek: "#e0765a",
    hair: "#2c1d18", hairLight: "#46302a", ink: "#2a1a14",
    vest: "#0f766e", vestDark: "#0b5b55", vestLight: "#14877e",
    cream: "#fbf1de", batik: "#c98d55", batikDark: "#8a5a30",
    hijab: "#e9d9bf", hijabDark: "#cdb692", hijabInner: "#b99f78",
    lanyard: "#f59e0b", card: "#ffffff", cardLine: "#cbd5e1",
    lip: "#b04b3c", mouth: "#5f1d1d", tongue: "#d8736b", tooth: "#ffffff",
  });
  var LOOKS = ["hijab", "rambut"];

  var PIVOT = deepFreeze({
    badan: { x: 0, y: 40 },
    kepala: { x: 0, y: -372 },
    lenganAtasKiri: { x: -134, y: -276 },
    lenganBawahKiri: { x: -134, y: -104 },
    lenganAtasKanan: { x: 134, y: -276 },
    lenganBawahKanan: { x: 134, y: -104 },
  });
  var FLOOR_POINT = deepFreeze({ x: 0, y: 320 }); // squash and breathing keep this point in place

  /**
   * Poses for the rig. "Left" is the left of the picture; the left arm explains. The forearm angles are
   * counted so that a hand travels in front of the body between poses, never in a wide arc outside.
   */
  var POSES = deepFreeze({
    idle: { sudut: { lenganAtasKiri: 7, lenganBawahKiri: -82, lenganAtasKanan: -7, lenganBawahKanan: 80 } },
    explain: { sudut: { badan: -1, kepala: -2, lenganAtasKiri: 14, lenganBawahKiri: -226, lenganAtasKanan: -7, lenganBawahKanan: 80 } },
    invite: { sudut: { badan: -1, kepala: 1.5, lenganAtasKiri: 10, lenganBawahKiri: -238, lenganAtasKanan: -7, lenganBawahKanan: 80 } },
    point: { sudut: { badan: -1.5, kepala: -3, lenganAtasKiri: 14, lenganBawahKiri: -248, lenganAtasKanan: -7, lenganBawahKanan: 80 } },
    wave: { sudut: { kepala: 3, lenganAtasKiri: 7, lenganBawahKiri: -82, lenganAtasKanan: -14, lenganBawahKanan: 212 } },
    greet: { sudut: { badan: 1, kepala: 4, lenganAtasKiri: 7, lenganBawahKiri: -82, lenganAtasKanan: -16, lenganBawahKanan: 122 } },
    open: { sudut: { lenganAtasKiri: 14, lenganBawahKiri: -248, lenganAtasKanan: -14, lenganBawahKanan: 248 } },
  });
  /** Faces (brows and eyes) for the rig. The mouth is not part of a face: it follows the voice. */
  var MOODS = deepFreeze({
    friendly: { alis: { tinggi: 0.2, sudut: 2 }, mata: { bukaan: 1, pandangX: 0, pandangY: 0 } },
    looking: { alis: { tinggi: 0.35, sudut: 2 }, mata: { bukaan: 1, pandangX: -1, pandangY: 0.1 } },
    excited: { alis: { tinggi: 0.7, sudut: 2 }, mata: { bukaan: 1, pandangX: 0, pandangY: 0 } },
  });
  var HAND_NAMES = ["relaxed", "open", "point"];
  /** The hand each arm shows in a pose: [left, right]. */
  var HANDS = deepFreeze({
    idle: ["relaxed", "relaxed"], explain: ["open", "relaxed"], invite: ["open", "relaxed"], point: ["point", "relaxed"],
    wave: ["relaxed", "open"], greet: ["relaxed", "relaxed"], open: ["open", "open"],
  });
  var HAND_CHANGE = 6; // frames into a move at which the hands change

  var n = function (v) { return (Math.round(v * 100) / 100).toString(); };

  // ---- mouth: one shape per spoken letter, softened over the neighboring frames
  var SHAPES = {
    "-": { w: 20, h: 0, smile: 11 }, m: { w: 17, h: 0, smile: 3 }, f: { w: 18, h: 5, smile: 3 },
    a: { w: 18, h: 19, smile: 4 }, e: { w: 20, h: 13, smile: 6 }, i: { w: 21, h: 9, smile: 7 },
    o: { w: 12.5, h: 17, smile: 1 }, u: { w: 9.5, h: 11, smile: 1 },
  };
  var SOFTEN = [1, 2, 3, 2, 1];

  /** Width, height, and smile of the mouth at `frame`. No data and frames outside it are silent. */
  function mulutPada(mouth, frame) {
    var open = [], shape = "";
    if (mouth != null) {
      checkKeys("mouth", mouth, ["version", "fps", "open", "shape"]);
      open = mouth.open;
      shape = mouth.shape;
      if (!Array.isArray(open) || typeof shape !== "string" || open.length !== shape.length) fail("mouth.open and mouth.shape must have the same length");
    }
    if (!Number.isFinite(frame)) fail("frame must be a finite number");
    var sum = { w: 0, h: 0, smile: 0 }, weight = 0, at = Math.floor(frame), closedLips = false;
    for (var i = -2; i <= 2; i++) {
      var f = at + i, inside = f >= 0 && f < open.length;
      var level = inside ? open[f] : 0;
      if (!(level >= 0 && level <= 100)) fail("mouth.open values must be 0..100");
      var letter = inside ? shape.charAt(f) : "-";
      if (!Object.prototype.hasOwnProperty.call(SHAPES, letter)) fail("mouth.shape has an unknown letter '" + letter + "'");
      var s = SHAPES[letter], k = SOFTEN[i + 2], o = level / 100;
      sum.w += k * s.w; sum.h += k * s.h * (o ? 0.2 + 0.8 * o : 0); sum.smile += k * s.smile; weight += k;
      if (i === 0) closedLips = letter === "m";
    }
    // m, b, and p: the lips meet, whatever the neighbors do.
    return { w: sum.w / weight, h: closedLips ? 0 : sum.h / weight, smile: sum.smile / weight };
  }

  function mouthSvg(C, m) {
    var w = m.w, h = m.h, s = m.smile;
    if (h < 1.4)
      return '<path d="M ' + n(-w) + " 0 Q 0 " + n(s * 1.5) + " " + n(w) + ' 0" fill="none" stroke="' + C.lip + '" stroke-width="4.6" stroke-linecap="round"/>';
    var top = -h * 0.36 + s * 0.35, bottom = h * 1.3 + s * 0.6;
    var shape = "M " + n(-w) + " 0 Q " + n(-w * 0.55) + " " + n(top) + " 0 " + n(top) + " Q " + n(w * 0.55) + " " + n(top) + " " + n(w) + " 0 Q " + n(w * 0.7) + " " + n(bottom) + " 0 " + n(bottom) + " Q " + n(-w * 0.7) + " " + n(bottom) + " " + n(-w) + " 0 Z";
    var teeth = Math.min(6.5, h * 0.34), tw = w * 0.72;
    return '<path d="' + shape + '" fill="' + C.mouth + '"/>' +
      '<path d="M ' + n(-tw) + " " + n(top * 0.55 + 1) + " Q 0 " + n(top + 1.2) + " " + n(tw) + " " + n(top * 0.55 + 1) + " L " + n(tw * 0.86) + " " + n(top * 0.55 + teeth) + " Q 0 " + n(top + teeth + 3) + " " + n(-tw * 0.86) + " " + n(top * 0.55 + teeth) + ' Z" fill="' + C.tooth + '"/>' +
      (h > 9 ? '<path d="M ' + n(-w * 0.52) + " " + n(bottom * 0.72) + " Q 0 " + n(bottom * 0.4) + " " + n(w * 0.52) + " " + n(bottom * 0.72) + " Q 0 " + n(bottom * 1.08) + " " + n(-w * 0.52) + " " + n(bottom * 0.72) + ' Z" fill="' + C.tongue + '"/>' : "") +
      '<path d="' + shape + '" fill="none" stroke="' + C.lip + '" stroke-width="4.2" stroke-linejoin="round"/>';
  }

  // ---- face, drawn around the center of the head
  function eye(C, x, look, close, open) {
    var ry = Math.max(1.3, 11.2 * open * (1 - close)), lid = 4 + 11 * open * (1 - close);
    return '<g transform="translate(' + n(x + look.x * 3.4) + " " + n(-4 + look.y * 2.4) + ')">' +
      '<ellipse rx="8.4" ry="' + n(ry) + '" fill="' + C.ink + '"/>' +
      (ry > 6 ? '<circle cx="-2.6" cy="' + n(-ry * 0.38) + '" r="2.9" fill="#fff"/>' : "") +
      '</g><path d="M ' + n(x - 15) + " " + n(-4 - lid * 0.55) + " Q " + n(x) + " " + n(-6 - lid * 1.25) + " " + n(x + 15) + " " + n(-4 - lid * 0.5) + '" fill="none" stroke="' + C.ink + '" stroke-width="4" stroke-linecap="round"/>';
  }

  function face(C, s) {
    var w = s.wajah, look = { x: w.mata.pandangX, y: w.mata.pandangY };
    var brow = function (side) {
      var y = -33 - w.alis.tinggi * 7, a = side * (w.alis.sudut || 0);
      return '<path transform="translate(' + side * 35 + " " + n(y) + ") rotate(" + n(a) + ')" d="M ' + -side * 17 + " 3 Q " + side * 2 + " -8 " + side * 18 + ' 3" fill="none" stroke="' + C.hair + '" stroke-width="5.4" stroke-linecap="round"/>';
    };
    return '<ellipse cx="-45" cy="27" rx="15" ry="9.5" fill="' + C.cheek + '" opacity=".34"/><ellipse cx="45" cy="27" rx="15" ry="9.5" fill="' + C.cheek + '" opacity=".34"/>' +
      brow(-1) + brow(1) + eye(C, -33, look, s.kedip, w.mata.bukaan) + eye(C, 33, look, s.kedip, w.mata.bukaan) +
      '<path d="M -6 19 Q 1 26 8 18" fill="none" stroke="' + C.skinShade + '" stroke-width="3.6" stroke-linecap="round"/>' +
      '<g transform="translate(0 46)">' + mouthSvg(C, s.mulut) + "</g>";
  }

  var FACE = "M -70 -486 C -72 -440 -60 -402 -31 -383 C -12 -372 12 -372 31 -383 C 60 -402 72 -440 70 -486 C 70 -544 40 -566 0 -566 C -40 -566 -70 -544 -70 -486 Z";

  function headHair(C, s) {
    return '<ellipse cx="-71" cy="-462" rx="9" ry="15" fill="' + C.skinShade + '"/><ellipse cx="71" cy="-462" rx="9" ry="15" fill="' + C.skinShade + '"/>' +
      '<path d="' + FACE + '" fill="' + C.skin + '"/>' +
      '<g transform="translate(0 -470)">' + face(C, s) + "</g>" +
      '<path d="M 22 -560 C -14 -556 -58 -532 -72 -462 C -94 -478 -96 -546 -56 -578 C -22 -604 44 -604 70 -574 C 98 -544 92 -480 73 -462 C 70 -516 52 -546 22 -560 Z" fill="' + C.hair + '"/>' +
      '<path d="M 24 -574 C -14 -578 -56 -560 -76 -512" fill="none" stroke="' + C.hairLight + '" stroke-width="5" stroke-linecap="round" opacity=".8"/>';
  }
  function hairBack(C) {
    return '<path d="M -88 -480 C -96 -562 -52 -596 0 -596 C 52 -596 96 -562 88 -480 C 98 -430 104 -380 92 -326 C 60 -312 30 -320 0 -320 C -30 -320 -60 -312 -92 -326 C -104 -380 -98 -430 -88 -480 Z" fill="' + C.hair + '"/>';
  }

  function headHijab(C, s) {
    return '<path d="M 0 -602 C -64 -602 -102 -556 -101 -484 C -100 -440 -94 -408 -102 -376 C -110 -350 -80 -330 0 -330 C 80 -330 110 -350 102 -376 C 94 -408 100 -440 101 -484 C 102 -556 64 -602 0 -602 Z" fill="' + C.hijab + '"/>' +
      '<path d="M -72 -500 C -72 -552 -40 -574 0 -574 C 40 -574 72 -552 72 -500 L 68 -520 C 58 -548 34 -560 0 -560 C -34 -560 -58 -548 -68 -520 Z" fill="' + C.hijabInner + '"/>' +
      '<path d="M -68 -486 C -70 -442 -58 -404 -30 -386 C -12 -376 12 -376 30 -386 C 58 -404 70 -442 68 -486 C 68 -540 40 -560 0 -560 C -40 -560 -68 -540 -68 -486 Z" fill="' + C.skin + '"/>' +
      '<g transform="translate(0 -470)">' + face(C, s) + "</g>" +
      '<path d="M -70 -470 C -68 -424 -44 -384 0 -378 C 44 -384 68 -424 70 -470 C 82 -420 72 -352 0 -350 C -72 -352 -82 -420 -70 -470 Z" fill="' + C.hijab + '"/>' +
      '<path d="M -69 -470 C -67 -424 -44 -384 0 -378 C 44 -384 67 -424 69 -470" fill="none" stroke="' + C.hijabDark + '" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M -84 -552 C -98 -520 -96 -470 -92 -430" fill="none" stroke="' + C.hijabDark + '" stroke-width="4" stroke-linecap="round" opacity=".7"/>';
  }
  /** The part of the hijab that lies on the shoulders and the chest: it does not turn with the head. */
  function hijabDrape(C) {
    return '<path d="M -98 -392 C -104 -356 -146 -330 -166 -292 C -132 -232 -70 -196 -6 -188 C 64 -196 134 -234 166 -292 C 146 -330 104 -356 98 -392 Z" fill="' + C.hijab + '"/>' +
    '<g fill="none" stroke="' + C.hijabDark + '" stroke-width="4.4" stroke-linecap="round" opacity=".85"><path d="M -72 -352 C -52 -300 -4 -262 66 -246"/><path d="M -92 -336 C -78 -282 -34 -236 24 -214"/><path d="M 78 -346 C 70 -316 52 -292 28 -274"/></g>';
  }

  // ---- hands: drawn from the wrist (0, 0), fingers pointing down
  var finger = function (C, x1, y1, x2, y2, w) { return '<path d="M ' + x1 + " " + y1 + " L " + x2 + " " + y2 + '" stroke="' + C.skin + '" stroke-width="' + w + '" stroke-linecap="round"/>'; };
  function handSvg(C, hand) {
    var HAND = {
    relaxed: '<path d="M -17 -8 C -23 10 -23 32 -15 47 C -9 57 9 57 15 47 C 22 32 21 10 17 -8 Z" fill="' + C.skin + '"/><path d="M 14 4 C 28 10 31 26 24 36 C 20 41 13 37 13 28 Z" fill="' + C.skin + '"/>' +
      '<g stroke="' + C.skinShade + '" stroke-width="2.4" stroke-linecap="round" fill="none"><path d="M -8 32 L -7 50"/><path d="M 0 33 L 0 52"/><path d="M 8 32 L 7 50"/><path d="M 14 12 C 17 20 17 28 14 34"/></g>',
    open: '<g fill="none">' + finger(C, -13, 32, -23, 62, 11) + finger(C, -5, 36, -9, 72, 11.5) + finger(C, 4, 36, 6, 72, 11.5) + finger(C, 12, 33, 20, 63, 11) + finger(C, 14, 14, 35, 30, 12) + '</g><path d="M -17 -8 C -22 8 -23 26 -17 40 C -8 48 8 48 16 40 C 23 26 21 8 17 -8 Z" fill="' + C.skin + '"/>' +
      '<path d="M -8 30 C -2 24 8 22 14 18" fill="none" stroke="' + C.skinShade + '" stroke-width="2.4" stroke-linecap="round" opacity=".8"/>',
    point: '<g fill="none">' + finger(C, -11, 34, -15, 82, 12) + '</g><path d="M -17 -8 C -22 8 -23 24 -18 38 C -10 48 10 50 17 40 C 23 26 21 8 17 -8 Z" fill="' + C.skin + '"/>' +
      '<g fill="' + C.skin + '" stroke="' + C.skinShade + '" stroke-width="2.2"><rect x="-6" y="28" width="12" height="24" rx="6"/><rect x="4" y="27" width="12" height="22" rx="6"/></g><path d="M 16 6 C 24 14 14 26 -2 28" fill="none" stroke="' + C.skin + '" stroke-width="11" stroke-linecap="round"/>',
  };
    return HAND[hand];
  }

  // ---- arms: the left one is drawn, the right one is its mirror image
  function arm(C, pattern, side, hand, joints) {
    var upper = joints["lenganAtas" + side], lower = joints["lenganBawah" + side];
    var draw = '<g transform="translate(-134 0)">' +
      '<path d="M -37 -276 A 37 37 0 0 1 37 -276 L 30 -104 A 30 30 0 0 1 -30 -104 Z" fill="url(#' + pattern + ')"/><path d="M 37 -276 L 30 -104 A 30 30 0 0 1 12 -80 L 18 -290 Z" fill="' + C.batikDark + '" opacity=".16"/></g>';
    var fore = '<g transform="translate(-134 0)"><g transform="translate(0 58)">' + handSvg(C, hand) + "</g>" +
      '<path d="M -30 -104 A 30 30 0 0 1 30 -104 L 23 50 Q 0 58 -23 50 Z" fill="url(#' + pattern + ')"/><path d="M 30 -104 L 23 50 Q 16 54 8 54 L 12 -120 Z" fill="' + C.batikDark + '" opacity=".16"/>' +
      '<path d="M -24.5 40 Q 0 49 24.5 40 L 23 56 Q 0 65 -23 56 Z" fill="' + C.vest + '"/></g>';
    var mirror = side === "Kanan" ? ["<g transform=\"scale(-1 1)\">", "</g>"] : ["", ""];
    return '<g transform="' + upper + '">' + mirror[0] + draw + mirror[1] + '<g transform="' + lower + '">' + mirror[0] + fore + mirror[1] + "</g></g>";
  }

  function vestSvg(C) {
    var vestPanel = '<path d="M -64 -338 C -98 -328 -128 -318 -148 -298 C -136 -236 -126 -186 -126 -140 C -122 -100 -119 -60 -124 -20 L -134 78 Q -80 94 -20 82 L -14 -176 C -22 -236 -42 -300 -64 -338 Z" fill="' + C.vest + '"/>' +
      '<path d="M -64 -338 C -42 -300 -22 -236 -14 -176 L -20 82" fill="none" stroke="' + C.vestDark + '" stroke-width="6" stroke-linecap="round"/>';
    return vestPanel + '<g transform="scale(-1 1)">' + vestPanel + "</g>";
  }
  function torsoSvg(C, pattern) {
    return '<path d="M -58 -342 C -100 -332 -142 -318 -160 -282 C -146 -200 -120 -140 -112 -80 C -114 -20 -122 40 -126 74 C -136 160 -146 240 -152 320 L 152 320 C 146 240 136 160 126 74 C 122 40 114 -20 112 -80 C 120 -140 146 -200 160 -282 C 142 -318 100 -332 58 -342 Z" fill="url(#' + pattern + ')"/>' +
    '<path d="M 0 -300 L 0 320" stroke="' + C.batikDark + '" stroke-width="3" opacity=".45"/>' +
    '<g fill="' + C.batikDark + '"><circle cx="8" cy="-150" r="4"/><circle cx="8" cy="-90" r="4"/><circle cx="8" cy="-30" r="4"/><circle cx="8" cy="30" r="4"/></g>' +
    vestSvg(C) +
    '<path d="M -108 -34 L -54 -30 L -56 30 Q -82 36 -110 28 Z" fill="' + C.vestLight + '"/><path d="M -109 -20 L -54 -16" stroke="' + C.vestDark + '" stroke-width="4"/>' +
    '<path d="M 108 -34 L 54 -30 L 56 30 Q 82 36 110 28 Z" fill="' + C.vestLight + '"/><path d="M 109 -20 L 54 -16" stroke="' + C.vestDark + '" stroke-width="4"/>';
  }
  function neckSvg(C) {
    return '<path d="M -28 -410 L -30 -346 Q 0 -306 30 -346 L 28 -410 Z" fill="' + C.skin + '"/><path d="M -28 -392 Q 0 -352 28 -392 L 28 -376 Q 0 -340 -28 -376 Z" fill="' + C.skinShade + '" opacity=".7"/>' +
    '<path d="M -34 -352 L -66 -334 L -34 -290 L -2 -314 Z" fill="' + C.cream + '"/><path d="M 34 -352 L 66 -334 L 34 -290 L 2 -314 Z" fill="' + C.cream + '"/>' +
    '<path d="M -34 -352 L -2 -314 L -34 -290" fill="none" stroke="' + C.batik + '" stroke-width="3"/><path d="M 34 -352 L 2 -314 L 34 -290" fill="none" stroke="' + C.batik + '" stroke-width="3"/>';
  }
  function lanyard(C, top) {
    return '<path d="M -44 ' + top + " L 0 -208 L 44 " + top + '" fill="none" stroke="' + C.lanyard + '" stroke-width="8" stroke-linejoin="round"/>' +
      '<rect x="-6" y="-216" width="12" height="16" rx="3" fill="#94a3b8"/><rect x="-33" y="-202" width="66" height="86" rx="8" fill="' + C.card + '"/>' +
      '<rect x="-33" y="-202" width="66" height="19" rx="8" fill="' + C.vestLight + '"/><circle cx="0" cy="-164" r="9.5" fill="' + C.cardLine + '"/><path d="M -16 -139 C -16 -154 16 -154 16 -139 Z" fill="' + C.cardLine + '"/>' +
      '<path d="M -19 -128 L 19 -128" stroke="' + C.cardLine + '" stroke-width="5" stroke-linecap="round"/>';
  }

  /** Patterns the drawing refers to. The id carries the colors, so two palettes on a page do not collide. */
  function patternDefs(C, id) {
    return '<defs><pattern id="' + id + '" width="46" height="46" patternUnits="userSpaceOnUse"><rect width="46" height="46" fill="' + C.cream + '"/>' +
      [[11.5, 11.5, 45], [34.5, 11.5, -45], [11.5, 34.5, -45], [34.5, 34.5, 45]].map(function (p) {
        return '<g transform="translate(' + p[0] + " " + p[1] + ") rotate(" + p[2] + ')"><ellipse rx="6.4" ry="11.4" fill="' + C.batik + '"/><ellipse rx="1.8" ry="5.6" fill="' + C.cream + '"/></g>';
      }).join("") + [[23, 23], [0, 0], [46, 0], [0, 46], [46, 46]].map(function (p) {
        return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.8" fill="' + C.batikDark + '"/>';
      }).join("") + "</pattern></defs>";
  }

  function paletteOf(palet) {
    var C = {};
    Object.keys(PALETTE).forEach(function (k) { C[k] = PALETTE[k]; });
    if (palet == null) return C;
    checkKeys("palet", palet, Object.keys(PALETTE));
    Object.keys(palet).forEach(function (k) {
      if (typeof palet[k] !== "string" || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(palet[k])) fail("palet." + k + " must be #rgb or #rrggbb");
      C[k] = palet[k];
    });
    return C;
  }

  function rig() {
    if (!root.Tokoh) fail("load tokoh.js before using this function");
    return root.Tokoh;
  }

  /** The pair of hands at a frame: the pose key in force, changing a few frames into its move. */
  function handsAt(frame, urutan, cut) {
    var keys = urutan.filter(function (k) { return k.pose != null; });
    var at = 0;
    while (at + 1 < keys.length && keys[at + 1].pada <= frame) at++;
    if (!cut && at > 0 && frame - keys[at].pada < HAND_CHANGE) at--;
    var pose = keys.length ? keys[at].pose : null;
    return (typeof pose === "string" && HANDS[pose] ? HANDS[pose] : HANDS.idle).slice();
  }

  function keadaan(frame, urutan, options) {
    var o = {}, mouth = null;
    Object.keys(options || {}).forEach(function (k) { if (k === "mouth") mouth = options[k]; else o[k] = options[k]; });
    if (!Array.isArray(urutan)) fail("urutan must be an array of keys");
    var extra = o.pustaka || {};
    var merge = function (base, more) {
      var out = {};
      Object.keys(base).forEach(function (k) { out[k] = base[k]; });
      Object.keys(more || {}).forEach(function (k) { out[k] = more[k]; });
      return out;
    };
    o.pustaka = { pose: merge(POSES, extra.pose), emosi: merge(MOODS, extra.emosi) };
    if (o.kunci == null) o.kunci = "nusa";
    var state = rig().keadaan(frame, urutan, o);
    state.tangan = handsAt(state.frame, urutan, state.kurangiGerak);
    state.mulut = mulutPada(mouth, frame);
    return state;
  }

  /** The whole figure as an SVG string (place and scale it with an outer <g transform>). */
  function gambar(state, options) {
    var o = options == null ? {} : options;
    checkKeys("options", o, ["tampilan", "palet"]);
    var look = o.tampilan == null ? "hijab" : o.tampilan;
    if (LOOKS.indexOf(look) < 0) fail("tampilan must be one of: " + LOOKS.join(", "));
    var C = paletteOf(o.palet), hijab = look === "hijab";
    var hands = state.tangan == null ? HANDS.idle : state.tangan;
    if (!Array.isArray(hands) || hands.length !== 2 || hands.some(function (h) { return HAND_NAMES.indexOf(h) < 0; }))
      fail("tangan must be [left, right], each a hand: " + HAND_NAMES.join(", "));
    var mouth = state.mulut == null ? SHAPES["-"] : state.mulut;
    if (!(Number.isFinite(mouth.w) && Number.isFinite(mouth.h) && Number.isFinite(mouth.smile))) fail("mulut must be { w, h, smile }");
    var placed = rig().susun(state, { pivot: PIVOT, alas: FLOOR_POINT }), j = placed.sendi;
    var s = { wajah: state.wajah, kedip: state.kedip, mulut: mouth };
    var pattern = "avatar-nusa-batik-" + [C.cream, C.batik, C.batikDark].join("-").replace(/#/g, "");
    return patternDefs(C, pattern) + '<g transform="' + placed.akar + '"><g transform="' + j.badan + '">' +
      (hijab ? "" : '<g transform="' + j.kepala + '">' + hairBack(C) + "</g>") +
      torsoSvg(C, pattern) + (hijab ? hijabDrape(C) : neckSvg(C)) + lanyard(C, hijab ? -262 : -330) +
      '<g transform="' + j.kepala + '">' + (hijab ? headHijab(C, s) : headHair(C, s)) + "</g>" +
      arm(C, pattern, "Kanan", hands[1], j) + arm(C, pattern, "Kiri", hands[0], j) + "</g></g>";
  }

  var api = Object.freeze({ POSES: POSES, MOODS: MOODS, HANDS: HANDS, PIVOT: PIVOT, PALETTE: PALETTE, keadaan: keadaan, mulutPada: mulutPada, gambar: gambar });
  root.AvatarNusa = api;
})(typeof window !== "undefined" ? window : globalThis);
