#!/usr/bin/env bun
/**
 * test-avatar-nusa.mjs — unit tests of scripts/avatar-nusa.js (window.AvatarNusa): pure drawing and
 * mouth functions, looks and palette, reduced motion through tokoh.js, frame-order independence,
 * SVG allow-list, fail-closed validation. No browser. Exit 0 when all pass, 1 otherwise.
 *
 *   bun scripts/test-avatar-nusa.mjs
 */
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bersihkanSvg, periksaSvg } from "./aset-svg.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stub = () => ({ setAttribute() {}, appendChild() {}, style: {} });
globalThis.window = { location: { search: "" } };
globalThis.document = { readyState: "complete", createElement: stub, head: stub(), documentElement: stub() };
for (const name of ["runtime.js", "tokoh.js", "avatar-nusa.js"]) await import(pathToFileURL(join(root, "scripts", name)).href);
const A = globalThis.window.AvatarNusa;

function assert(condition, message) { if (!condition) throw new Error(message); }
function throws(fn, pattern, name) {
  try { fn(); } catch (e) {
    assert(/^avatar-nusa\.js: /.test(e.message), `${name}: message lacks the 'avatar-nusa.js:' prefix: ${e.message}`);
    assert(pattern.test(e.message), `${name}: unexpected message: ${e.message}`);
    return;
  }
  throw new Error(`${name}: expected an error`);
}

const FPS = 30;
const SEQUENCE = [
  { pada: 0, pose: "idle", emosi: "friendly" },
  { pada: 40, pose: "wave", emosi: "excited", transisi: { durasi: 14 } },
  { pada: 90, pose: "point", emosi: "looking", transisi: { durasi: 14 } },
];
const MOUTH = { open: [0, 0, 0, 90, 90, 90, 90, 0, 0, 0, 0, 0], shape: "---aaaa-----" };
const state = (frame, options) => A.keadaan(frame, SEQUENCE, { fps: FPS, mouth: MOUTH, ...options });
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-400 -700 800 1100">${inner}</svg>`;

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("the mouth is closed in silence, open on a vowel, and changes gradually", () => {
  assert(A.mulutPada(MOUTH, 0).h === 0 && A.mulutPada(MOUTH, 11).h === 0, "silence must be closed");
  assert(A.mulutPada(MOUTH, 5).h > 12, "a vowel must open");
  for (let f = 1; f < 12; f++) assert(Math.abs(A.mulutPada(MOUTH, f).h - A.mulutPada(MOUTH, f - 1).h) <= 8, `jump at frame ${f}`);
});
test("m, b and p close the lips even between two loud vowels", () => {
  const m = { open: Array(9).fill(80), shape: "aaaamaaaa" };
  assert(A.mulutPada(m, 4).h === 0, `lips must meet, h = ${A.mulutPada(m, 4).h}`);
  assert(A.mulutPada(m, 2).h > 0, "the vowel before stays open");
});
test("frames outside the mouth data, and no data at all, are silent", () => {
  const loud = { open: [90, 90], shape: "aa" };
  assert(A.mulutPada(loud, 500).h === 0, "past the end must be closed");
  assert(A.mulutPada(undefined, 3).h === 0, "no data must be closed");
});
test("mouth data is validated", () => {
  throws(() => A.mulutPada({ open: [1, 2], shape: "a" }, 0), /same length/, "length");
  throws(() => A.mulutPada({ open: [101], shape: "a" }, 0), /0\.\.100/, "range");
  throws(() => A.mulutPada({ open: [1], shape: "a", extra: 1 }, 0), /unknown key/, "key");
});
test("the hijab is the default look, hair is the option, and both pass the SVG allow-list", () => {
  const s = state(60);
  const hijab = A.gambar(s), hair = A.gambar(s, { tampilan: "rambut" });
  assert(hijab === A.gambar(s, { tampilan: "hijab" }), "default must be hijab");
  assert(hijab !== hair && hijab.includes(A.PALETTE.hijab) && !hair.includes(A.PALETTE.hijab), "looks must differ");
  for (const [name, out] of [["hijab", hijab], ["rambut", hair]]) {
    const check = periksaSvg(svg(out));
    assert(check.galat.length === 0, `${name}: ${check.galat.join("; ")}`);
    const clean = bersihkanSvg(svg(out));
    assert(clean.svg !== null && clean.dibuang.length === 0, `${name}: removed ${JSON.stringify(clean.dibuang)}`);
    assert(!/NaN|undefined|Infinity/.test(out), `${name}: broken number in output`);
  }
});
test("a palette key replaces a color; two palettes do not share a pattern id", () => {
  const s = state(60);
  const red = A.gambar(s, { palet: { vest: "#aa0000", batik: "#123456" } });
  assert(red.includes("#aa0000") && !red.includes(A.PALETTE.vest), "vest color not replaced");
  const id = (out) => /<pattern id="([^"]+)"/.exec(out)[1];
  assert(id(red) !== id(A.gambar(s)), "pattern id must depend on the pattern colors");
});
test("unknown look, palette key, option, color, pose and hand are refused", () => {
  const s = state(0);
  throws(() => A.gambar(s, { tampilan: "cap" }), /tampilan/, "look");
  throws(() => A.gambar(s, { palet: { shoe: "#000000" } }), /palet/, "palette key");
  throws(() => A.gambar(s, { palet: { vest: 'red" onload="x' } }), /#rgb/, "color");
  throws(() => A.gambar(s, { look: "hijab" }), /unknown key/, "option");
  throws(() => A.gambar({ ...s, tangan: ["fist", "open"] }), /hand/, "hand");
  let message = "";
  try { A.keadaan(0, [{ pada: 0, pose: "fly" }], { fps: FPS }); } catch (e) { message = e.message; }
  assert(/^tokoh\.js: .*fly/.test(message), `unknown pose must be refused by the rig: ${message}`);
});
test("poses move the arms and the hands follow the pose", () => {
  assert(Object.keys(A.POSES).every((p) => A.HANDS[p] && A.HANDS[p].length === 2), "every pose needs two hands");
  assert(state(20).tangan.join() === "relaxed,relaxed", "idle hands");
  assert(state(70).tangan.join() === "relaxed,open", "wave hands");
  assert(state(120).tangan.join() === "point,relaxed", "point hands");
  assert(state(42).tangan.join() === "relaxed,relaxed" && state(46).tangan.join() === "relaxed,open", "hand changes a few frames into the move");
  assert(A.gambar(state(20)) !== A.gambar(state(70)), "poses must look different");
});
test("kurangiGerak removes blink, breath and transitions, and keeps the mouth", () => {
  const still = (f) => state(f, { kurangiGerak: true, mouth: undefined });
  assert(A.gambar(still(5)) === A.gambar(still(30)), "no idle motion");
  for (let f = 0; f < 120; f++) assert(still(f).kedip === 0 && still(f).napas === 0, `blink or breath at ${f}`);
  assert(still(40).tangan.join() === "relaxed,open", "cut: hands change on the key frame");
  assert(A.gambar(state(5)) !== A.gambar(state(30)), "idle motion is there without kurangiGerak");
  const talking = state(5, { kurangiGerak: true });
  assert(talking.mulut.h > 0, "the mouth still follows the voice");
});
test("the same input gives the same picture whatever was drawn before", () => {
  const frames = [0, 5, 41, 46, 95, 120];
  const first = new Map(frames.map((f) => [f, A.gambar(state(f))]));
  for (const f of [...frames].reverse()) assert(A.gambar(state(f)) === first.get(f), `frame ${f} differs`);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log(`ok   ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
console.log(failed === 0 ? `\nall ${tests.length} avatar-nusa tests passed` : `\n${failed} of ${tests.length} tests failed`);
process.exit(failed === 0 ? 0 : 1);
