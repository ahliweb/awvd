#!/usr/bin/env bun
/**
 * test-lip-sync.mjs — tests of scripts/lip-sync.mjs: letter shapes, mouth opening from loudness, and the
 * CLI over narasi output (kata.json, rencana-audio.json, WAV or mix). Needs ffmpeg; all audio is a
 * synthetic tone. Exit 0 when all pass, 1 otherwise.
 *
 *   bun scripts/test-lip-sync.mjs
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { letterUnits, lipSync, sentencesFromWords } from "./lip-sync.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "scripts", "lip-sync.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-test-lip-sync-"));
const j = (...p) => join(tmp, ...p);
function assert(condition, message) { if (!condition) throw new Error(message); }
async function run(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}
const ffmpeg = async (args) => {
  const r = await run(["ffmpeg", "-v", "error", "-y", ...args]);
  assert(r.code === 0, `ffmpeg: ${r.err}`);
};

const FPS = 30;
const word = (teks, mulaiFrame, akhirFrame, extra = {}) => ({ teks, tampil: teks, mulai: mulaiFrame / FPS, akhir: akhirFrame / FPS, mulaiFrame, akhirFrame, adegan: "a", kalimat: 0, penutur: "narator", cue: 1, ...extra });
const words = () => ({ versi: 1, fps: FPS, sumber: "estimasi", durasiFrame: 90, adegan: [{ id: "a", mulaiFrame: 0, durasiFrame: 90 }], kata: [word("mama", 30, 60)] });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("letters give shapes: vowels weigh double, m b p close, f v bite, others borrow a vowel", () => {
  const shapes = (w) => letterUnits(w).map((u) => u.shape).join("");
  assert(shapes("bapak") === "mamaa", shapes("bapak"));
  assert(shapes("foto") === "fooo", shapes("foto"));
  assert(shapes("2.") === "", "digits have no letters");
  assert(letterUnits("a")[0].weight === 2 && letterUnits("k")[0].weight === 1, "weights");
});
test("sentences are the runs of words with the same scene and sentence number", () => {
  const s = sentencesFromWords([word("a", 3, 5), word("b", 6, 9), word("c", 20, 24, { kalimat: 1 }), word("d", 40, 44, { adegan: "b" })]);
  assert(JSON.stringify(s) === JSON.stringify([{ from: 3, to: 9 }, { from: 20, to: 24 }, { from: 40, to: 44 }]), JSON.stringify(s));
});
test("silence is closed, sound opens, and a short m still gets a frame", () => {
  const total = 60;
  const loudness = Array.from({ length: total }, (_, f) => (f >= 20 && f < 40 ? 200 : 0));
  const m = lipSync({ total, loudness, sentences: [{ from: 10, to: 50 }], words: [{ from: 20, to: 40, spoken: "ama" }] });
  assert(m.open.length === total && m.shape.length === total, "lengths");
  assert(m.open.slice(0, 20).every((v) => v === 0) && m.shape.slice(0, 20) === "-".repeat(20), "silent before");
  assert(m.open.slice(45).every((v) => v === 0), "silent after");
  assert(m.open[30] > 60, `open while loud: ${m.open[30]}`);
  assert(m.shape.slice(20, 40).includes("m"), m.shape);
  const quiet = lipSync({ total, loudness: loudness.map((v) => v / 10), sentences: [{ from: 10, to: 50 }], words: [] });
  assert(quiet.open[30] > 60, "each sentence has its own loudness reference");
});
test("CLI: per-segment WAV of the narration plan, deterministic, silence closed", async () => {
  const dir = j("narasi");
  mkdirSync(dir, { recursive: true });
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=1", join(dir, "tone.wav")]);
  writeFileSync(join(dir, "kata.json"), JSON.stringify(words()));
  writeFileSync(join(dir, "rencana-audio.json"), JSON.stringify({ versi: 1, fps: FPS, durasiFrame: 90, narasi: [{ id: "a", berkas: "tone.wav", mulai: 30, sha256: "x" }] }));
  const r = await run(["bun", cli, dir, "--out", j("m1.json")]);
  assert(r.code === 0, `exit ${r.code}: ${r.err}`);
  const m = JSON.parse(readFileSync(j("m1.json"), "utf8"));
  assert(m.version === 1 && m.fps === FPS && m.open.length === 90 && m.shape.length === 90, "layout");
  assert(m.open.slice(0, 30).every((v) => v === 0) && m.open.slice(64).every((v) => v === 0), "silence");
  assert(m.open[45] > 50 && /[am]/.test(m.shape.slice(30, 60)), "speech");
  await run(["bun", cli, dir, "--out", j("m2.json")]);
  assert(readFileSync(j("m1.json"), "utf8") === readFileSync(j("m2.json"), "utf8"), "not byte identical");

  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=1", "-af", "adelay=1000,apad=pad_dur=1", j("mix.wav")]);
  const x = await run(["bun", cli, dir, "--audio", j("mix.wav"), "--out", j("m3.json")]);
  assert(x.code === 0, `mix exit ${x.code}: ${x.err}`);
  const mix = JSON.parse(readFileSync(j("m3.json"), "utf8"));
  assert(mix.open[45] > 50 && mix.open[10] === 0 && mix.open[80] === 0, "mix");
});
test("CLI: bad arguments and bad input exit 2 and write nothing", async () => {
  const dir = j("bad");
  mkdirSync(dir, { recursive: true });
  const cases = [
    ["no directory", []],
    ["unknown flag", [dir, "--nope"]],
    ["unknown key in kata.json", [dir], { ...words(), extra: 1 }],
    ["unknown key in a word", [dir], { ...words(), kata: [word("a", 1, 2, { extra: 1 })] }],
    ["bad version", [dir], { ...words(), versi: 2 }],
    ["bad frame", [dir], { ...words(), kata: [word("a", 5, 2)] }],
    ["huge duration", [dir], { ...words(), durasiFrame: 10_000_000 }],
  ];
  for (const [name, args, kata] of cases) {
    if (kata) writeFileSync(join(dir, "kata.json"), JSON.stringify(kata));
    const r = await run(["bun", cli, ...args, "--out", j("never.json")]);
    assert(r.code === 2, `${name}: exit ${r.code} ${r.err}`);
    assert(!(await Bun.file(j("never.json")).exists()), `${name}: wrote output`);
  }
});

let failed = 0;
try {
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok   ${name}`); }
    catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(failed === 0 ? `\nall ${tests.length} lip-sync tests passed` : `\n${failed} of ${tests.length} tests failed`);
process.exit(failed === 0 ? 0 : 1);
