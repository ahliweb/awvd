#!/usr/bin/env bun
/**
 * uji-tokoh.mjs — uji modul tokoh.js (rig tokoh generik): semua pose dan emosi terhingga di tiap
 * frame, tanpa lonjakan di luar jendela transisi, keluaran identik dan tak bergantung urutan
 * pemanggilan frame, kurangiGerak meniadakan idle dan overshoot, kedip ber-seed, validasi masukan
 * fail-closed berawalan `tokoh.js:`, geometri wajah dan transform lolos daftar izin SVG
 * (aset-svg.js), serta helper DOM dengan dokumen tiruan. Data kerangka dan pose di dalam uji
 * berupa fixture minimal; tanpa jaringan dan tanpa dependensi tambahan.
 * Exit 0 bila semua lolos, 1 bila ada yang gagal.
 *
 *   bun scripts/uji-tokoh.mjs
 */
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bersihkanSvg, periksaSvg } from "./aset-svg.js";

const akar = join(dirname(fileURLToPath(import.meta.url)), "..");

// runtime.js dulu (easing, benihDidih, acak, tahan), lalu tokoh.js, dengan window/document tiruan
const tiruan = () => ({ setAttribute() {}, appendChild() {}, style: {} });
globalThis.window = { location: { search: "" } };
globalThis.document = { readyState: "complete", createElement: tiruan, head: tiruan(), documentElement: tiruan() };
await import(pathToFileURL(join(akar, "scripts", "runtime.js")).href);
await import(pathToFileURL(join(akar, "scripts", "tokoh.js")).href);
const T = globalThis.window.Tokoh;

function tegas(kondisi, pesan) { if (!kondisi) throw new Error(pesan); }
function melempar(fn, pola, nama) {
  try { fn(); } catch (e) {
    tegas(/^tokoh\.js: /.test(e.message), `${nama}: pesan tanpa awalan 'tokoh.js:': ${e.message}`);
    tegas(pola.test(e.message), `${nama}: pesan tak sesuai: ${e.message}`);
    return;
  }
  throw new Error(`${nama}: seharusnya melempar galat`);
}

const FPS = 30;
const NAMA_POSE = Object.keys(T.POSE);
const NAMA_EMOSI = Object.keys(T.EMOSI);
// Batas uji (tertulis): selama jendela transisi, langkah antar-frame satu komponen paling banyak
// 0,8 kali selisih target-ke-target komponen itu (puncak kecepatan easing + antisipasi + take);
// di luar jendela langkahnya persis 0 (idle dan kedip dimatikan untuk pengukuran ini).
const BATAS_LANGKAH = 0.8;
const JARAK_KUNCI = 40, DURASI = 12;

// Urutan yang melewati semua pose lalu semua emosi, kunci berjarak JARAK_KUNCI frame.
function urutanSemua() {
  const u = [];
  NAMA_POSE.forEach((p, i) => u.push({ pada: i * JARAK_KUNCI, pose: p, transisi: { durasi: DURASI } }));
  const mulai = NAMA_POSE.length * JARAK_KUNCI;
  NAMA_EMOSI.forEach((e, i) => u.push({ pada: mulai + i * JARAK_KUNCI, emosi: e, transisi: { durasi: DURASI } }));
  return u;
}
const akhirUrutan = (u) => u[u.length - 1].pada + JARAK_KUNCI;
const murni = { fps: FPS, idle: false, kedip: false };

function datar(k) {
  const v = [k.akar.x, k.akar.y];
  T.SENDI.forEach((s) => v.push(k.sudut[s]));
  for (const b of ["alis", "mata", "mulut"]) for (const n of Object.keys(k.wajah[b])) v.push(k.wajah[b][n]);
  v.push(k.tubuh.dy, k.tubuh.squash, k.tubuh.rot);
  return v;
}

const uji = [];
function daftar(nama, fn) { uji.push([nama, fn]); }

daftar("(a) data bawaan: 10 sendi berinduk sah, >= 8 pose, >= 10 emosi, semua terhingga", () => {
  tegas(T.SENDI.length === 10 && T.SENDI.every((s) => T.KERANGKA[s]), "SENDI dan KERANGKA tak selaras");
  for (const s of T.SENDI) {
    const { induk, pivot } = T.KERANGKA[s];
    tegas(induk === "akar" || T.SENDI.includes(induk), `${s}: induk '${induk}' tak dikenal`);
    tegas(Number.isFinite(pivot.x) && Number.isFinite(pivot.y), `${s}: pivot tak terhingga`);
  }
  tegas(NAMA_POSE.length >= 8, `pose ${NAMA_POSE.length} < 8`);
  tegas(NAMA_EMOSI.length >= 10 && NAMA_EMOSI.includes("netral"), `emosi ${NAMA_EMOSI.length} < 10 atau tanpa netral`);
  tegas(Object.isFrozen(T.POSE) && Object.isFrozen(T.EMOSI.netral.alis), "data bawaan harus dibekukan");
});

daftar("(b) semua pose dan emosi menghasilkan nilai terhingga di setiap frame (idle dan kedip menyala)", () => {
  const u = urutanSemua(), sp = T.siapkan(u), n = akhirUrutan(u);
  for (let f = -5; f <= n; f++) {
    const k = T.keadaan(f, sp, { fps: FPS, kunci: "uji" });
    tegas(datar(k).every(Number.isFinite), `frame ${f}: ada nilai tak terhingga`);
    tegas(k.kedip >= 0 && k.kedip <= 1 && Math.abs(k.napas) <= 1, `frame ${f}: kedip atau napas di luar rentang`);
    const w = k.wajah;
    tegas(w.mata.bukaan >= 0 && w.mata.bukaan <= 1 && w.mulut.bukaan >= 0 && w.mulut.bukaan <= 1, `frame ${f}: bukaan di luar 0..1`);
  }
  // setiap pose dan emosi, tepat di kuncinya, mencapai data pustakanya
  for (const [i, p] of NAMA_POSE.entries()) {
    const k = T.keadaan(i * JARAK_KUNCI + DURASI, sp, murni);
    for (const s of T.SENDI) tegas(Math.abs(k.sudut[s] - (T.POSE[p].sudut[s] ?? 0)) < 1e-9, `pose ${p}.${s} tak tercapai`);
  }
  for (const [i, e] of NAMA_EMOSI.entries()) {
    const k = T.keadaan(NAMA_POSE.length * JARAK_KUNCI + i * JARAK_KUNCI + DURASI, sp, murni);
    tegas(Math.abs(k.wajah.mulut.lengkung - T.EMOSI[e].mulut.lengkung) < 1e-9, `emosi ${e}: mulut tak tercapai`);
    tegas(Math.abs(k.wajah.alis.sudut - T.EMOSI[e].alis.sudut) < 1e-9, `emosi ${e}: alis tak tercapai`);
  }
});

daftar("(c) tanpa lonjakan antar-frame di luar jendela transisi; di dalam, langkah <= batas tertulis", () => {
  const u = urutanSemua(), sp = T.siapkan(u), n = akhirUrutan(u);
  const jendela = (f) => u.some((k) => f >= k.pada && f < k.pada + DURASI); // langkah f -> f + 1
  let maksRasio = 0;
  for (let f = 0; f < n; f++) {
    const a = datar(T.keadaan(f, sp, murni)), b = datar(T.keadaan(f + 1, sp, murni));
    const prev = [...u].reverse().find((k) => k.pada <= f);
    const jenis = prev.pose ? "pose" : "emosi";
    const tujuan = datar(T.keadaan(prev.pada + DURASI, sp, murni));
    const asal = datar(T.keadaan(Math.max(prev.pada - 1, 0), sp, murni));
    for (let i = 0; i < a.length; i++) {
      const langkah = Math.abs(b[i] - a[i]);
      if (!jendela(f)) { tegas(langkah === 0, `frame ${f} komponen ${i}: bergerak ${langkah} di luar jendela`); continue; }
      const selisih = Math.abs(tujuan[i] - asal[i]);
      if (selisih < 1e-9) continue;
      maksRasio = Math.max(maksRasio, langkah / selisih);
      tegas(langkah <= BATAS_LANGKAH * selisih + 1e-9, `frame ${f} komponen ${i} (${jenis}): langkah ${langkah} > ${BATAS_LANGKAH} * ${selisih}`);
    }
  }
  console.log(`       rasio langkah maksimum ${maksRasio.toFixed(3)} (batas ${BATAS_LANGKAH})`);
});

daftar("(d) identik pada dua kali jalan dan tak bergantung urutan pemanggilan frame", () => {
  const u = urutanSemua(), n = akhirUrutan(u);
  const opsi = { fps: FPS, kunci: "tokoh-a" };
  const urut = []; for (let f = 0; f <= n; f += 3) urut.push(f);
  const A = urut.map((f) => JSON.stringify(T.keadaan(f, u, opsi)));
  const B = urut.map((f) => JSON.stringify(T.keadaan(f, u, opsi)));
  tegas(A.every((s, i) => s === B[i]), "dua kali jalan berbeda");
  // urutan acak (pengacak ber-seed LCG) dan memakai urutan yang disiapkan lebih dulu
  const sp = T.siapkan(u);
  let seed = 12345;
  const idx = urut.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const j = seed % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  for (const i of idx) tegas(JSON.stringify(T.keadaan(urut[i], sp, opsi)) === A[i], `frame ${urut[i]}: bergantung urutan pemanggilan`);
  // kunci berbeda -> kedip berbeda; kunci sama -> sama
  const kd = (kunci) => Array.from({ length: 600 }, (_, f) => T.kedip(f, { kunci, fps: FPS })).join(",");
  tegas(kd("a") === kd("a") && kd("a") !== kd("b"), "kedip harus ber-seed per kunci");
  // tahan: frame efektif ditahan per N
  const t = T.keadaan(41, u, { ...opsi, tahan: 2 }), t2 = T.keadaan(40, u, { ...opsi, tahan: 2 });
  tegas(JSON.stringify(t) === JSON.stringify(t2), "tahan 2: frame 41 harus sama dengan 40");
});

daftar("(e) kedip: sekali tiap slot, di dalam slot, berprofil 0..1..0; napas berperiode", () => {
  const selang = Math.round(3.6 * FPS);
  for (let slot = -2; slot < 12; slot++) {
    const nilai = []; for (let f = slot * selang; f < (slot + 1) * selang; f++) nilai.push(T.kedip(f, { kunci: "x", fps: FPS }));
    const aktif = nilai.filter((v) => v > 0);
    tegas(aktif.length >= 3 && aktif.length <= 5, `slot ${slot}: ${aktif.length} frame berkedip`);
    tegas(Math.max(...aktif) === 1 && nilai.every((v) => v >= 0 && v <= 1), `slot ${slot}: puncak bukan 1`);
    const mulai = nilai.findIndex((v) => v > 0);
    tegas(nilai.slice(mulai, mulai + aktif.length).every((v) => v > 0), `slot ${slot}: kedip tak beruntun`);
  }
  const p = Math.round(FPS * 3.2);
  tegas(Math.abs(T.napas(0, { fps: FPS })) < 1e-9 && Math.abs(T.napas(p / 4, { fps: FPS }) - 1) < 1e-3, "napas: bentuk sinus");
  tegas(Math.abs(T.napas(10, { fps: FPS }) - T.napas(10 + FPS * 3.2, { fps: FPS })) < 1e-3, "napas: periode");
});

daftar("(f) kurangiGerak meniadakan idle, kedip, dan overshoot; transisi langsung", () => {
  const u = urutanSemua(), sp = T.siapkan(u), n = akhirUrutan(u);
  const normal = { fps: FPS, kunci: "tokoh-a" }, kg = { ...normal, kurangiGerak: true };
  let adaIdle = false, adaKedip = false, adaOver = false;
  for (let f = 0; f <= n; f++) {
    const a = T.keadaan(f, sp, normal), b = T.keadaan(f, sp, kg);
    tegas(b.kedip === 0 && b.napas === 0 && b.kurangiGerak === true, `frame ${f}: idle atau kedip menyala`);
    if (a.napas !== 0) adaIdle = true;
    if (a.kedip > 0) adaKedip = true;
  }
  tegas(adaIdle && adaKedip, "pembanding: mode normal harus punya idle dan kedip");
  // transisi langsung: nilai tepat di kunci = target, sebelum kunci = nilai kunci sebelumnya
  for (const [i, k] of u.entries()) {
    const di = datar(T.keadaan(k.pada, sp, kg)), jenisPose = !!k.pose;
    const ref = datar(T.keadaan(k.pada + DURASI, sp, murni));
    for (let c = 0; c < di.length; c++) {
      if (jenisPose ? c >= 2 + T.SENDI.length : c < 2 + T.SENDI.length) continue;
      tegas(Math.abs(di[c] - ref[c]) < 1e-9, `kunci ${i} komponen ${c}: kurangiGerak harus langsung ke target`);
    }
  }
  // tanpa overshoot: tiap komponen tetap di antara nilai asal dan targetnya pada setiap frame
  const lembut = T.siapkan([{ pada: 0, emosi: "netral" }, { pada: 10, emosi: "kaget", transisi: { durasi: 12 } }]);
  let lewat = 0;
  for (let f = 0; f <= 40; f++) {
    const a = T.keadaan(f, lembut, { ...murni }), b = T.keadaan(f, lembut, { ...murni, kurangiGerak: true });
    const hi = Math.max(T.EMOSI.netral.mata.bukaan, T.EMOSI.kaget.mata.bukaan), lo = Math.min(T.EMOSI.netral.mata.bukaan, T.EMOSI.kaget.mata.bukaan);
    tegas(b.wajah.mata.bukaan >= lo - 1e-9 && b.wajah.mata.bukaan <= hi + 1e-9, `frame ${f}: overshoot pada kurangiGerak`);
    const top = T.EMOSI.kaget.badan.squash;
    if (a.tubuh.squash > top + 1e-9) lewat++;
    tegas(b.tubuh.squash <= top + 1e-9, `frame ${f}: squash melampaui target pada kurangiGerak`);
  }
  tegas(lewat > 0, "pembanding: mode normal harus punya overshoot squash");
  // profil bernama sama dengan flag
  tegas(JSON.stringify(T.keadaan(15, lembut, { ...murni, profil: "kurangiGerak" })) === JSON.stringify(T.keadaan(15, lembut, { ...murni, kurangiGerak: true })), "profil kurangiGerak harus sama dengan flag");
});

daftar("(g) antisipasi dan take dibatasi jendela transisi", () => {
  const sp = T.siapkan([{ pada: 0, pose: "berdiri" }, { pada: 20, pose: "bersorak", transisi: { durasi: 16, antisipasi: 3, take: 4, kuatAntisipasi: 0.2, kuatTake: 0.25 } }]);
  const s = (f) => T.keadaan(f, sp, murni).sudut.lenganAtasKiri;
  const asal = T.POSE.berdiri.sudut.lenganAtasKiri, tujuan = T.POSE.bersorak.sudut.lenganAtasKiri;
  tegas(s(19) === asal && s(20) === asal, "sebelum dan tepat di awal jendela harus nilai asal");
  tegas(s(22) < asal, "antisipasi harus menarik berlawanan arah target");
  tegas(Math.max(...Array.from({ length: 17 }, (_, i) => s(20 + i))) > tujuan, "take harus melampaui target di dalam jendela");
  tegas(s(36) === tujuan && s(37) === tujuan && s(200) === tujuan, "di luar jendela harus tepat di target");
  // kunci berikutnya memotong transisi tanpa lonjakan (kontinu di frame kunci)
  const potong = T.siapkan([{ pada: 0, pose: "berdiri" }, { pada: 20, pose: "bersorak", transisi: { durasi: 16, take: 4 } }, { pada: 26, pose: "berdiri", transisi: { durasi: 10 } }]);
  const a = T.keadaan(25, potong, murni).sudut.lenganAtasKiri, b = T.keadaan(26, potong, murni).sudut.lenganAtasKiri, c = T.keadaan(27, potong, murni).sudut.lenganAtasKiri;
  tegas(Math.abs(b - a) < 100 && Math.abs(c - b) < 100, "pemotongan transisi harus kontinu");
  const tetap = T.keadaan(26, potong, murni).sudut.lenganAtasKiri, prev = T.keadaan(26 - 1e-6, potong, murni).sudut.lenganAtasKiri;
  tegas(Math.abs(tetap - prev) < 1e-3, "kontinu di frame kunci");
});

daftar("(h) validasi masukan fail-closed berawalan 'tokoh.js:'", () => {
  const ok1 = [{ pada: 0, pose: "berdiri" }];
  melempar(() => T.keadaan(NaN, ok1, { fps: FPS }), /frame/, "frame NaN");
  melempar(() => T.keadaan(0, ok1, {}), /fps/, "tanpa fps");
  melempar(() => T.keadaan(0, ok1, { fps: 0 }), /fps/, "fps 0");
  melempar(() => T.keadaan(0, [], { fps: FPS }), /urutan/, "urutan kosong");
  melempar(() => T.keadaan(0, "x", { fps: FPS }), /urutan/, "urutan bukan larik");
  melempar(() => T.siapkan([{ pada: 0 }]), /pose.*emosi/, "kunci tanpa pose/emosi");
  melempar(() => T.siapkan([{ pada: 5, pose: "berdiri" }, { pada: 5, pose: "duduk" }]), /naik tegas/, "pada tidak naik");
  melempar(() => T.siapkan([{ pada: "0", pose: "berdiri" }]), /pada/, "pada string");
  melempar(() => T.siapkan([{ pada: 0, pose: "terbang" }]), /tidak dikenal.*tersedia/, "pose tak dikenal");
  melempar(() => T.siapkan([{ pada: 0, emosi: "girang" }]), /tidak dikenal/, "emosi tak dikenal");
  melempar(() => T.siapkan([{ pada: 0, pose: { sudut: { sayap: 10 } } }]), /sayap/, "sendi tak dikenal");
  melempar(() => T.siapkan([{ pada: 0, pose: { sudut: { kepala: Infinity } } }]), /kepala/, "sudut tak terhingga");
  melempar(() => T.siapkan([{ pada: 0, pose: { sudut: { kepala: 400 } } }]), /360/, "sudut > 360");
  melempar(() => T.siapkan([{ pada: 0, emosi: { mata: { warna: 1 } } }]), /warna/, "parameter emosi tak dikenal");
  melempar(() => T.siapkan([{ pada: 0, emosi: { mulut: { lengkung: "senyum" } } }]), /lengkung/, "parameter bukan angka");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri", ekstra: 1 }]), /ekstra/, "kunci urutan tak dikenal");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri", transisi: { durasi: 2.5 } }]), /durasi/, "durasi pecahan");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri", transisi: { durasi: 4, antisipasi: 2, take: 2 } }]), /lebih kecil dari durasi/, "antisipasi+take >= durasi");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri", transisi: { easing: "tidakAda" } }]), /easing/, "easing tak dikenal");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri", transisi: { kuatTake: 2 } }]), /kuatTake/, "kuatTake > 1");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri" }], { pustaka: { pose: { "a b": {} } } }), /nama/, "nama pustaka tak sah");
  melempar(() => T.siapkan([{ pada: 0, pose: "berdiri" }], { pustaka: { emosi: { x: { mata: { z: 1 } } } } }), /z/, "pustaka tak sah");
  melempar(() => T.susun({}), /keadaan/, "susun keadaan salah");
  melempar(() => T.susun(T.keadaan(0, ok1, murni), { pivot: { sayap: { x: 0, y: 0 } } }), /sayap/, "pivot sendi salah");
  melempar(() => T.susun(T.keadaan(0, ok1, murni), { pivot: { kepala: { x: 0 } } }), /pivot/, "pivot tanpa y");
  melempar(() => T.wajah({}), /wajah/, "wajah salah");
  melempar(() => T.wajah(T.keadaan(0, ok1, murni).wajah, { kedip: 2 }), /kedip/, "kedip > 1");
  melempar(() => T.wajah(T.keadaan(0, ok1, murni).wajah, { geom: { lebarMata: -1 } }), /lebarMata/, "geom negatif");
  melempar(() => T.gambarWajah(T.keadaan(0, ok1, murni).wajah, { warna: '"><script>' }), /warna/, "warna jahat");
  melempar(() => T.cerminkan("terbang"), /tidak dikenal/, "cermin pose tak dikenal");
  melempar(() => T.kedip(0, { fps: FPS, durasi: 0 }), /durasi/, "kedip durasi 0");
  melempar(() => T.napas(0, { fps: FPS, periode: 0 }), /periode/, "napas periode 0");
  melempar(() => T.pasang({ akar: "a" }, { dokumen: {} }), /dokumen/, "pasang tanpa dokumen DOM");
});

daftar("(i) pustaka proyek, pivot sendiri, dan cerminkan", () => {
  const pustaka = { pose: { hormat: { sudut: { badan: 30, kepala: 10 } } }, emosi: { cemberut: { mulut: { lengkung: -0.9 } } } };
  const sp = T.siapkan([{ pada: 0, pose: "berdiri" }, { pada: 10, pose: "hormat", emosi: "cemberut", transisi: { durasi: 6 } }], { pustaka });
  const k = T.keadaan(30, sp, murni);
  tegas(k.sudut.badan === 30 && k.wajah.mulut.lengkung === -0.9 && k.wajah.alis.tinggi === 0, "pustaka proyek tak terpakai atau bagian tak ditulis bukan netral");
  const t = T.susun(k, { pivot: { kepala: { x: 5, y: -77 } } });
  tegas(t.sendi.kepala === "rotate(10 5 -77)" && t.sendi.badan === "rotate(30 0 0)", `transform: ${t.sendi.kepala} ${t.sendi.badan}`);
  const c = T.cerminkan("melambai");
  tegas(c.sudut.lenganAtasKiri === 150 && c.sudut.lenganAtasKanan === -4 && c.sudut.kepala === 4 && c.akar.x === 0, "cerminkan: kiri-kanan dan tanda sudut");
  tegas(JSON.stringify(T.cerminkan(c)) === JSON.stringify(T.cerminkan(T.cerminkan("melambai"))) && JSON.stringify(T.cerminkan(c)) !== JSON.stringify(c), "cerminkan harus involusi");
  const ganda = T.cerminkan(T.cerminkan("menunjuk"));
  for (const s of T.SENDI) tegas(ganda.sudut[s] === (T.POSE.menunjuk.sudut[s] ?? 0), `cerminkan dua kali: ${s}`);
});

daftar("(j) geometri wajah, transform, dan gambarWajah hanya memakai elemen dan atribut dalam daftar izin SVG", () => {
  const u = urutanSemua(), sp = T.siapkan(u);
  const bungkus = (isi) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-100 -200 200 400" width="200" height="400">${isi}</svg>`;
  const polaD = /^[MQLZ0-9 .\-]+$/;
  for (let f = 0; f <= akhirUrutan(u); f += 7) {
    const k = T.keadaan(f, sp, { fps: FPS, kunci: "svg" });
    const d = T.wajah(k.wajah, { kedip: k.kedip });
    for (const [nama, isi] of Object.entries(d)) {
      if (typeof isi === "string") tegas(polaD.test(isi) && !/NaN|Infinity/.test(isi), `frame ${f} ${nama}: path tak sah '${isi}'`);
      else tegas(Number.isFinite(isi.x) && Number.isFinite(isi.y) && Number.isFinite(isi.r) && isi.r >= 0, `frame ${f} ${nama}: pupil tak sah`);
    }
    const t = T.susun(k);
    // grup sendi bersarang sesuai kerangka, dengan wajah di dalam grup kepala
    const sarang = (s) => `<g id="${s}" transform="${t.sendi[s]}">`;
    const isi = `<g transform="${t.akar}">${sarang("badan")}${sarang("kepala")}${T.gambarWajah(k.wajah, { kedip: k.kedip })}` +
      `${sarang("lenganAtasKanan")}${sarang("lenganBawahKanan")}<rect width="4" height="4"/></g></g></g></g></g>`;
    const svg = bungkus(isi);
    const p = periksaSvg(svg);
    tegas(p.galat.length === 0, `frame ${f}: ${p.galat.join("; ")}`);
    const b = bersihkanSvg(svg);
    tegas(b.svg !== null && b.dibuang.length === 0, `frame ${f}: dibuang ${JSON.stringify(b.dibuang)}`);
  }
  // mulut terbuka tertutup rapat dan cekung: path berbeda, tidak kosong
  const w = T.keadaan(0, [{ pada: 0, emosi: "kaget" }], murni).wajah;
  tegas(/Z$/.test(T.wajah(w).mulut) && !/Z$/.test(T.wajah(T.keadaan(0, [{ pada: 0, emosi: "netral" }], murni).wajah).mulut), "mulut terbuka tertutup Z; mulut rapat tidak");
  // mata menutup saat kedip penuh; pupil hilang
  const tutup = T.wajah(w, { kedip: 1 });
  tegas(tutup.pupilKiri.r === 0, "pupil harus hilang saat mata menutup penuh");
  // alis bingung: selisih menggeser kiri dan kanan berlawanan
  const bg = T.wajah(T.keadaan(0, [{ pada: 0, emosi: "bingung" }], murni).wajah);
  tegas(bg.alisKiri.split(" ")[2] !== bg.alisKanan.split(" ")[2], "selisih alis harus membuat kiri dan kanan berbeda tinggi");
  // gambarWajah: tanpa pupil bila mata menutup; warna kustom lolos
  const s = T.gambarWajah(w, { warna: "#123", isiMata: "#eee", isiMulut: "#400", tebal: 2, kedip: 1 });
  tegas(!/<circle/.test(s) && /stroke="#123"/.test(s), "gambarWajah: pupil dan warna");
});

daftar("(k) helper DOM pasang/terapkan dengan dokumen tiruan; modul lain tak menyentuh DOM", () => {
  const dok = { ada: {}, getElementById(id) { return this.ada[id] ?? null; } };
  const el = (id) => (dok.ada[id] = { id, attrs: {}, setAttribute(n, v) { this.attrs[n] = v; } });
  ["rig", "badan", "kepala", "alisL", "alisR", "mataL", "mataR", "mulut", "pupL"].forEach(el);
  const peta = { akar: "rig", sendi: { badan: "badan", kepala: "kepala" }, wajah: { alisKiri: "alisL", alisKanan: "alisR", mataKiri: "mataL", mataKanan: "mataR", mulut: "mulut", pupilKiri: "pupL" } };
  const h = T.pasang(peta, { dokumen: dok });
  const k = T.keadaan(12, [{ pada: 0, pose: "berpikir", emosi: "bingung" }], { fps: FPS });
  T.terapkan(h, k);
  const t = T.susun(k);
  tegas(dok.ada.rig.attrs.transform === t.akar && dok.ada.kepala.attrs.transform === t.sendi.kepala, "transform tak tertulis");
  tegas(/^M /.test(dok.ada.mulut.attrs.d) && /^M /.test(dok.ada.alisL.attrs.d) && dok.ada.pupL.attrs.r !== undefined, "d atau pupil tak tertulis");
  tegas(Object.keys(dok.ada.badan.attrs).join() === "transform", "hanya transform yang boleh ditulis ke sendi");
  melempar(() => T.pasang({ sendi: { kepala: "tidakAda" } }, { dokumen: dok }), /tidak ditemukan/, "id tak ada");
  melempar(() => T.pasang({ sendi: { sayap: "badan" } }, { dokumen: dok }), /sayap/, "sendi tak dikenal di peta");
  melempar(() => T.pasang({ sendi: { kepala: "a b" } }, { dokumen: dok }), /id/, "id jahat");
  melempar(() => T.terapkan({}, k), /pegangan/, "pegangan salah");
});

let gagal = 0;
const t0 = Date.now();
for (const [nama, fn] of uji) {
  const t = Date.now();
  try {
    await fn();
    console.log(`LOLOS  ${nama} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) {
    gagal++;
    console.log(`GAGAL  ${nama}: ${e.message}`);
  }
}
console.log(`\n${uji.length - gagal}/${uji.length} lolos, total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(gagal ? 1 : 0);
