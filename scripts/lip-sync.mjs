#!/usr/bin/env bun
/**
 * awvd / lip-sync.mjs — mouth opening and shape per frame from the output of `bun run narasi`.
 *
 *   bun scripts/lip-sync.mjs <narration-dir> [--audio FILE] [--language id|en] [--out FILE]
 *
 * Reads kata.json (word timing) in <narration-dir> and the sound: by default the WAV segments listed in
 * rencana-audio.json, or with --audio one WAV or mix that starts at frame 0 of the video (narration only:
 * music in a mix also moves the mouth). Writes { version, fps, open: 0..100[], shape } to mouth.json,
 * one entry and one letter per frame, for composition props (AvatarNusa.mulutPada, docs/tokoh.md).
 * The mouth is how loud the voice is; the shape comes from the letters of the words, so it is an
 * approximation, not phoneme alignment. No network. Exit 0 done, 2 bad arguments or input, 1 failure.
 * Original work of this repo (KP-152).
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { analisisDariBerkas } from "./analisis-audio.mjs";
import { normalisasiTeks } from "./normalisasi-id.mjs";

/** Fraction of a sentence's reference loudness under which a frame is silence. */
const GATE = 0.08;
/** Loudness (permil RMS) under which nothing is speech, whatever the sentence. */
const FLOOR = 4;
const ATTACK = 0.85;
const RELEASE = 0.55;
const CLOSED_BELOW = 8;
const LIMITS = { jsonBytes: 20_000_000, frames: 216_000, words: 100_000, segments: 5_000 };

const isVowel = (c) => "aiueo".includes(c);

/**
 * Indonesian spelling is close to its sound, so letters are enough. A vowel weighs twice a consonant;
 * a consonant without a shape of its own takes the next vowel, else the one before.
 */
export function letterUnits(word) {
  const letters = [...word.normalize("NFD").toLowerCase().replace(/[^a-z]/g, "")];
  return letters.map((c, i) => {
    if (isVowel(c)) return { shape: c, weight: 2 };
    if ("mbp".includes(c)) return { shape: "m", weight: 1 };
    if ("fv".includes(c)) return { shape: "f", weight: 1 };
    const near = letters.slice(i + 1).find(isVowel) ?? letters.slice(0, i).reverse().find(isVowel) ?? "e";
    return { shape: near, weight: 1 };
  });
}

/** Shape of each frame of one word. A closed-lips letter gets a frame even in a short word. */
function wordShapes(spoken, frames) {
  const units = letterUnits(spoken);
  if (units.length === 0 || frames <= 0) return [];
  const total = units.reduce((a, u) => a + u.weight, 0);
  const starts = [];
  units.reduce((at, u) => (starts.push(at), at + u.weight), 0);
  const out = Array.from({ length: frames }, (_, f) => {
    const t = ((f + 0.5) / frames) * total;
    return units[starts.findLastIndex((s) => s <= t)].shape;
  });
  units.forEach((u, i) => {
    if (u.shape !== "m") return;
    const first = Math.floor((starts[i] / total) * frames);
    const end = Math.max(first + 1, Math.ceil(((starts[i] + u.weight) / total) * frames));
    if (!out.slice(first, end).includes("m")) out[Math.min(frames - 1, Math.floor(((starts[i] + u.weight / 2) / total) * frames))] = "m";
  });
  return out;
}

/** Sentence ranges from kata.json words: a sentence is a run with the same scene and sentence number. */
export function sentencesFromWords(words) {
  const out = [];
  let key = null;
  for (const w of words) {
    const next = JSON.stringify([w.adegan, w.kalimat]);
    if (next === key) out.at(-1).to = w.akhirFrame;
    else out.push({ from: w.mulaiFrame, to: w.akhirFrame });
    key = next;
  }
  return out;
}

/**
 * Pure. { total, loudness: permil RMS per frame, sentences: [{ from, to }], words: [{ from, to, spoken }] }
 * -> { open: number[] (0..100), shape: string ("-" while closed) }.
 */
export function lipSync({ total, loudness, sentences, words }) {
  const target = new Array(total).fill(0);
  const speaking = new Array(total).fill(false);
  for (const s of sentences) {
    const from = Math.max(0, s.from);
    const to = Math.min(total, s.to);
    const sorted = Array.from({ length: Math.max(0, to - from) }, (_, i) => loudness[from + i] ?? 0).sort((a, b) => a - b);
    if (sorted.length === 0) continue;
    // Each sentence has its own reference, so quiet and loud ones both use the whole range.
    const reference = sorted[Math.floor(0.95 * (sorted.length - 1))];
    const gate = Math.max(FLOOR, reference * GATE);
    if (reference <= gate) continue;
    for (let f = from; f < to; f++) {
      const level = Math.min(1, Math.max(0, ((loudness[f] ?? 0) - gate) / (reference - gate)));
      speaking[f] = true;
      target[f] = 100 * level ** 0.7;
    }
  }

  const open = new Array(total).fill(0);
  let level = 0;
  for (let f = 0; f < total; f++) {
    level = speaking[f] ? level + (target[f] - level) * (target[f] > level ? ATTACK : RELEASE) : 0;
    if (target[f] === 0 && level < CLOSED_BELOW) level = 0;
    open[f] = Math.round(level);
  }

  const shapes = new Array(total);
  for (const w of words) {
    wordShapes(w.spoken, w.to - w.from).forEach((shape, i) => {
      if (w.from + i < total) shapes[w.from + i] = shape;
    });
  }
  // Sound between two word estimates keeps the shape next to it.
  let last = "a";
  let shape = "";
  for (let f = 0; f < total; f++) {
    last = shapes[f] ?? last;
    shape += open[f] === 0 ? "-" : last;
  }
  return { open, shape };
}

// ------------------------------------------------------------------ input (allow-list, fail-closed)
class InputError extends Error {}
const reject = (message) => { throw new InputError(message); };
const count = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function object(label, value, allowed) {
  if (!value || typeof value !== "object" || Array.isArray(value)) reject(`${label} must be an object`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) reject(`${label}: unknown key "${key}"`);
  return value;
}

function readJson(file) {
  let size;
  try { size = statSync(file).size; } catch { reject(`cannot read ${file}`); }
  if (size > LIMITS.jsonBytes) reject(`${file} is larger than ${LIMITS.jsonBytes} bytes`);
  try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { reject(`${file} is not valid JSON: ${e.message}`); }
}

/** kata.json as written by `bun run narasi` (also its `transkripsi` subcommand). */
function checkWords(data) {
  object("kata.json", data, ["versi", "fps", "sumber", "durasiFrame", "caption", "tinjauan", "adegan", "kata"]);
  if (data.versi !== 1) reject("kata.json: only versi 1 is supported");
  if (!count(data.fps, 1, 120)) reject("kata.json: fps must be an integer 1..120");
  if (!count(data.durasiFrame, 1, LIMITS.frames)) reject(`kata.json: durasiFrame must be an integer 1..${LIMITS.frames}`);
  if (!Array.isArray(data.kata) || data.kata.length > LIMITS.words) reject(`kata.json: kata must be an array of at most ${LIMITS.words} words`);
  data.kata.forEach((w, i) => {
    object(`kata.json kata[${i}]`, w, ["teks", "tampil", "mulai", "akhir", "mulaiFrame", "akhirFrame", "adegan", "kalimat", "penutur", "cue", "keyakinan"]);
    if (typeof w.teks !== "string" || w.teks.length > 200) reject(`kata.json kata[${i}]: teks must be a short string`);
    if (!count(w.mulaiFrame, 0, data.durasiFrame) || !count(w.akhirFrame, w.mulaiFrame + 1, data.durasiFrame + data.fps)) reject(`kata.json kata[${i}]: bad mulaiFrame or akhirFrame`);
  });
  return data;
}

/** rencana-audio.json as written by `bun run narasi`: the frozen WAV of each segment and its start frame. */
function checkPlan(data, dir, words) {
  object("rencana-audio.json", data, ["versi", "fps", "durasiFrame", "narasi"]);
  if (data.versi !== 1) reject("rencana-audio.json: only versi 1 is supported");
  if (data.fps !== words.fps) reject("rencana-audio.json and kata.json have different fps");
  if (!Array.isArray(data.narasi) || data.narasi.length > LIMITS.segments) reject("rencana-audio.json: narasi must be an array");
  return data.narasi.map((s, i) => {
    object(`rencana-audio.json narasi[${i}]`, s, ["id", "berkas", "mulai", "sha256"]);
    if (typeof s.berkas !== "string") reject(`rencana-audio.json narasi[${i}]: berkas must be a path`);
    if (!count(s.mulai, 0, LIMITS.frames)) reject(`rencana-audio.json narasi[${i}]: mulai must be a frame`);
    return { file: localFile(resolve(dir, s.berkas)), from: s.mulai };
  });
}

/** Only an existing local file reaches ffmpeg (no URL or protocol string). */
function localFile(path) {
  try { if (statSync(path).isFile()) return path; } catch { /* reported below */ }
  return reject(`audio file not found: ${path}`);
}

const HELP = `awvd lip-sync: mouth per frame from narration output

  bun run lip-sync <narration-dir> [--audio FILE] [--language id|en] [--out FILE]

  <narration-dir>   folder written by bun run narasi (kata.json, rencana-audio.json)
  --audio FILE      one WAV or mix that starts at frame 0, instead of the segments of rencana-audio.json
  --language id|en  how numbers in the words are read (default id)
  --out FILE        default <narration-dir>/mouth.json`;

async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: { audio: { type: "string" }, language: { type: "string", default: "id" }, out: { type: "string" }, help: { type: "boolean", short: "h" } } });
  } catch (e) { reject(e.message); }
  const { values, positionals } = parsed;
  if (values.help) return console.log(HELP);
  if (positionals.length !== 1) reject("give exactly one narration folder (see --help)");
  if (!["id", "en"].includes(values.language)) reject("--language must be id or en");
  const dir = resolve(positionals[0]);
  const words = checkWords(readJson(join(dir, "kata.json")));
  const tracks = values.audio === undefined
    ? checkPlan(readJson(join(dir, "rencana-audio.json")), dir, words)
    : [{ file: localFile(resolve(values.audio)), from: 0 }];

  const total = words.durasiFrame;
  const loudness = new Array(total).fill(0);
  for (const track of tracks) {
    const { rms } = await analisisDariBerkas(track.file, { fps: words.fps });
    rms.forEach((v, i) => {
      if (track.from + i < total) loudness[track.from + i] = v;
    });
  }
  const mouth = lipSync({
    total,
    loudness,
    sentences: sentencesFromWords(words.kata),
    words: words.kata.map((w) => ({ from: w.mulaiFrame, to: w.akhirFrame, spoken: normalisasiTeks(w.teks, values.language) })),
  });
  const out = resolve(values.out ?? join(dir, "mouth.json"));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ version: 1, fps: words.fps, open: mouth.open, shape: mouth.shape }) + "\n");
  console.log(`lip-sync: ${out} (${total} frames, ${mouth.open.filter((v) => v > 0).length} with the mouth open)`);
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (e) {
    console.error(`lip-sync: ${e.message}`);
    process.exit(e instanceof InputError ? 2 : 1);
  }
}
