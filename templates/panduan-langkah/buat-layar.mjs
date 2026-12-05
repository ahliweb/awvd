#!/usr/bin/env bun
/**
 * buat-layar.mjs — membuat ulang layar-masuk.png, layar-beranda.png, dan manifest.json
 * dari sumber-layar.html (aplikasi fiktif buatan sendiri). Skrip pemelihara, tidak ikut
 * `bun run uji`. Kotak diukur dari elemen ber-atribut data-kotak, jadi koordinat
 * manifest selalu sama dengan gambar.
 *
 *   bun templates/panduan-langkah/buat-layar.mjs
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { cariBrowser } from "../../scripts/browser.js";

const dir = dirname(fileURLToPath(import.meta.url));
const LAYAR = [
  { id: "masuk", rute: "layar=masuk", deskripsi: "Halaman masuk Aplikasi Contoh (fiktif)." },
  { id: "beranda", rute: "layar=beranda", deskripsi: "Beranda Catatan di Aplikasi Contoh (fiktif)." },
];

const browser = await chromium.launch({ executablePath: cariBrowser(), headless: true, args: ["--disable-lcd-text", "--font-render-hinting=none"] });
try {
  const tangkapan = [];
  for (const l of LAYAR) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.goto(`file://${join(dir, "sumber-layar.html")}?${l.rute}`);
    const kotak = await page.$$eval("[data-kotak]", (els) =>
      els.filter((e) => e.offsetParent !== null).map((e) => {
        const r = e.getBoundingClientRect();
        return { label: e.getAttribute("data-kotak"), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      }));
    const berkas = `layar-${l.id}.png`;
    await page.screenshot({ path: join(dir, berkas), type: "png" });
    tangkapan.push({ id: l.id, berkas, lebar: 1920, tinggi: 1080, deskripsi: l.deskripsi, kotak });
    await page.close();
  }
  const manifest = {
    versi: 1,
    data: "fiktif (aplikasi buatan sendiri; tanpa data nyata)",
    catatan_koordinat: "kotak.x, y, w, h dalam piksel pada gambar (lebar x tinggi di tiap tangkapan); label dipakai sebagai kunci",
    tangkapan,
  };
  writeFileSync(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.error(`ditulis: ${tangkapan.map((t) => `${t.berkas} (${t.kotak.length} kotak)`).join(", ")} dan manifest.json`);
} finally {
  await browser.close();
}
