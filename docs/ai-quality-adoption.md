# Kualitas keluaran AI dan adopsi konsep eksternal

## Metadata

- Version: `v1.0.0`
- Last updated: `2026-12-16`
- Changeset: `Menambah panduan kualitas keluaran AI berbasis bukti per jenis tugas (usulan dokumentasi).`

## Lingkup dan status

awvd adalah renderer video deterministik dari kode. Dokumen ini hanya usulan dokumentasi: ikuti [AGENTS.md](../AGENTS.md) dan keputusan di [log-keputusan.md](log-keputusan.md). Prosedur lintas-portofolio internal yang tersedia dipakai sebagai rujukan; dokumen ini bukan registri kanonik kedua dan tidak memberi izin baru. Riset konsep eksternal sebelumnya ada di [riset-rujukan-eksternal.md](riset-rujukan-eksternal.md); dokumen ini tidak menggantikannya dan hanya memuat panduan mutu per jenis tugas.

## Prosedur yang berlaku

Pertahankan Chromium headless + FFmpeg dan komposisi berindeks frame. Alur kerja yang diusulkan: topik, narasi, dan storyboard yang terverifikasi; TTS dan alignment opsional yang netral-penyedia (TTS daring hanya untuk konten publik; konten internal atau sensitif tidak dikirim ke layanan daring, AGENTS.md aturan 5); lini waktu deterministik; pratinjau frame representatif atau lembar kontak; QA tingkat frame; validasi teks dan audio; master bersih; manifest biaya dan hak; pemutaran oleh manusia. Blender dibandingkan hanya sebagai adaptor opsional yang disetujui terpisah; tidak ada impor berlisensi GPL dan tidak ada dependensi renderer baru. Baca papan koordinasi #195 sebelum implementasi atau rilis.

1. Tetapkan tugas, audiens, kriteria penerimaan, tumpukan teknologi yang disetujui, dan wewenang. Untuk UI, tetapkan arah desain dan kontrol nyata; periksa keyboard, aksesibilitas, tata letak responsif, keadaan memuat, kosong, galat, dan izin, serta kebenaran klaim. Untuk komentar, pertahankan alasan, pemberitahuan hukum, dan invarian; tidak ada perubahan kode pada tinjauan yang hanya menyangkut komentar.
2. Untuk tugas API atau cloud, pakai kontrak terkini, validasi masukan, otorisasi, isolasi, percobaan ulang dan batas waktu, penanganan rahasia, dan uji negatif. Jangan menerapkan aturan gaya visual pada pekerjaan backend, data, infrastruktur, atau yang hanya menyangkut uji.
3. Untuk tugas pembelajaran, media, atau pengetahuan, verifikasi fakta, hak, klasifikasi data, asal-usul, keterulangan, dan tinjauan manusia. Jangan menyalin ekspresi yang dilindungi, dan jangan memakai komputasi berbayar atau eksekusi eksternal tanpa izin.
4. Catat PASS / FAIL / NOT RUN / N/A per pemeriksaan yang berlaku beserta bukti, lingkungan, tingkat keparahan, dan perbaikan; alasan N/A wajib ditulis. FAIL atau NOT RUN pada pemeriksaan wajib menghalangi kesiapan. Jalankan pemeriksaan asli tanpa melemahkannya; tinjauan independen dan CI wajib mendahului merge. Implementasi lanjutan tunduk pada gerbang AWSES yang berlaku: di awvd gerbang 15 tidak berlaku karena tidak ada deployment (jalur ringkas). Tidak ada perubahan produksi atau runtime.

## Sumber dan lisensi

Hanya konsep yang diambil. Tidak ada kode, skill, berkas, atau teks yang diimpor atau disalin dari sumber di bawah.

- [Anti-Slop](https://github.com/miqdadbadjuber/anti-slop), lisensi MIT: tujuh skill ditinjau sebagai konsep, tanpa berkas yang diimpor.
- Repositori publik pada akun GitHub [davidalfasunarna](https://github.com/davidalfasunarna?tab=repositories), termasuk [3D Engineering Video](https://github.com/davidalfasunarna/3d-engineering-video-claude-skills) (GPL-3.0): hanya ditinjau sebagai konsep tingkat tinggi. Tidak ada kode, skill, atau teks yang dibaca untuk disalin atau diadaptasi, sesuai [AGENTS.md](../AGENTS.md) §Lisensi dan Aset. Repositori tanpa lisensi terverifikasi tidak dipakai sebagai sumber.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/) dan [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/) sebagai rujukan. ISO/IEC 25010 dan seri ISO/IEC 27001, 27002, 27005 disebut hanya sebagai nama standar rujukan; tidak ada klaim sertifikasi atau kesesuaian. Audit dan pin setiap impor vendor di masa depan, pertahankan pemberitahuan lisensi, dan catat asal-usulnya.

## Changelog

### 2026-12-16 - v1.0.0

- Menambah panduan kualitas keluaran AI berbasis bukti per jenis tugas dan status adopsi konsep eksternal (usulan dokumentasi).
