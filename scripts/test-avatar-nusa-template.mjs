#!/usr/bin/env bun
/**
 * test-avatar-nusa-template.mjs — tests of templates/avatar-nusa: the frozen mouth data matches its
 * generator, length, identical still for the same frame, different pictures per segment, reduced motion,
 * both looks, ASET.md. Needs Chromium. Exit 0 when all pass, 1 otherwise.
 *
 *   bun scripts/test-avatar-nusa-template.mjs
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const template = join(root, "templates", "avatar-nusa");
const render = join(root, "scripts", "render.mjs");
const tmp = mkdtempSync(join(tmpdir(), "awvd-test-avatar-nusa-"));
const j = (...p) => join(tmp, ...p);
const md5 = (buf) => createHash("md5").update(buf).digest("hex");
function assert(condition, message) { if (!condition) throw new Error(message); }
async function run(cmd) {
  const p = Bun.spawn(cmd, { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { out, err, code };
}
const props = join(template, "props.json");
async function still(frame, name, propsFile = props) {
  const r = await run(["bun", render, join(template, "index.html"), "--props-file", propsFile, "--still", String(frame), "--out", j(name)]);
  assert(r.code === 0, `still ${frame} exit ${r.code}: ${r.err}`);
  return md5(readFileSync(j(name)));
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("props.json, ASET.md, and frozen mouth data that matches its generator", async () => {
  const p = JSON.parse(readFileSync(props, "utf8"));
  assert(p.kurangiGerak === false && p.tampilan === "hijab", "default props");
  const notes = readFileSync(join(template, "ASET.md"), "utf8");
  assert(/karya asli/i.test(notes) && notes.includes("2026-12-24") && /suara sintetis/i.test(notes), "ASET.md");
  const r = await run(["bun", join(template, "make-mouth.mjs"), "--out", j("mouth.js")]);
  assert(r.code === 0, `make-mouth exit ${r.code}: ${r.err}`);
  assert(readFileSync(j("mouth.js"), "utf8") === readFileSync(join(template, "mouth.js"), "utf8"), "mouth.js is stale");
});
test("300 frames (10 s at 30 fps)", async () => {
  await still(299, "last.png");
  const r = await run(["bun", render, join(template, "index.html"), "--still", "300", "--out", j("out.png")]);
  assert(r.code !== 0, "frame 300 must be refused");
});
test("two stills of the same frame are byte identical", async () => {
  for (const f of [45, 160]) assert((await still(f, `a${f}.png`)) === (await still(f, `b${f}.png`)), `frame ${f} differs`);
});
test("segments differ from each other", async () => {
  const seen = new Set();
  for (const f of [10, 60, 150, 220, 290]) seen.add(await still(f, `s${f}.png`));
  assert(seen.size === 5, `expected five different pictures, got ${seen.size}`);
});
test("looks differ, and kurangiGerak removes idle motion", async () => {
  writeFileSync(j("hair.json"), JSON.stringify({ tampilan: "rambut" }));
  writeFileSync(j("reduced.json"), JSON.stringify({ kurangiGerak: true }));
  assert((await still(60, "h.png")) !== (await still(60, "r.png", j("hair.json"))), "looks");
  assert((await still(1, "n1.png")) !== (await still(12, "n2.png")), "idle motion without kurangiGerak");
  assert((await still(1, "k1.png", j("reduced.json"))) === (await still(12, "k2.png", j("reduced.json"))), "idle motion with kurangiGerak");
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
console.log(failed === 0 ? `\nall ${tests.length} avatar-nusa template tests passed` : `\n${failed} of ${tests.length} tests failed`);
process.exit(failed === 0 ? 0 : 1);
