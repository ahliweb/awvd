# awvd: citra render referensi (F9/06, KP-133).
#
# Tujuan: satu lingkungan render yang terpin (Chromium, ffmpeg/libx264, font) supaya MP4 yang
# dihasilkan di dalam citra ini sama antar-mesin yang menjalankannya. Dokumentasi: docs/docker.md.
# Dibangun dan diuji oleh workflow .github/workflows/docker.yml, bukan di mesin kerja (EKS-22).
#
# Memperbarui pin: ubah digest basis, versi paket apt, atau versi Bun di bawah, lalu biarkan workflow
# Docker memverifikasi ulang (lihat docs/docker.md §Memperbarui pin).

# Ubuntu 24.04 (noble), indeks multi-arsitektur; digest diambil dari registri pada 2026-12-06.
FROM ubuntu:24.04@sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391

# Versi Bun sama dengan .github/workflows/uji.yml; sha256 dari SHASUMS256.txt rilis resminya.
ARG BUN_VERSION=1.4.5
ARG BUN_SHA256=94559b3b528995a49452f9f2404cec74f2efd7d06e0a000a8cd214b02c3666eb
# Paket distro terpin (arsip Ubuntu noble, 2026-12-06).
ARG FFMPEG_VERSION=7:6.1.1-3ubuntu5
ARG LIBX264_VERSION=2:0.164.3108+git31e19f9-1
ARG FONTS_NOTO_CORE_VERSION=20201225-2
ARG FONTS_DEJAVU_VERSION=2.37-8

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    TZ=UTC \
    PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
    PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1

# ffmpeg dan font terpin; pustaka sistem yang dibutuhkan Chromium headless shell dipasang manual
# (bukan `playwright install --with-deps`, yang menarik paket font berlisensi campuran).
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates unzip fontconfig \
      "ffmpeg=${FFMPEG_VERSION}" "libx264-164=${LIBX264_VERSION}" \
      "fonts-noto-core=${FONTS_NOTO_CORE_VERSION}" "fonts-dejavu-core=${FONTS_DEJAVU_VERSION}" \
      libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 \
      libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2t64 libpango-1.0-0 \
      libcairo2 libx11-6 libxcb1 libxext6 libdbus-1-3 libexpat1 \
 && rm -rf /var/lib/apt/lists/* \
 && fc-cache -f

# Bun dari rilis resmi, diverifikasi sha256.
ADD https://github.com/oven-sh/bun/releases/download/bun-v${BUN_VERSION}/bun-linux-x64.zip /tmp/bun.zip
RUN echo "${BUN_SHA256}  /tmp/bun.zip" | sha256sum -c - \
 && unzip -q /tmp/bun.zip -d /tmp/bun \
 && install -m 0755 /tmp/bun/bun-linux-x64/bun /usr/local/bin/bun \
 && rm -rf /tmp/bun /tmp/bun.zip \
 && ln -s bun /usr/local/bin/bunx \
 && bun --version

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

# Chromium headless shell: versi mengikuti playwright-core di package.json/bun.lock.
RUN bunx playwright-core install chromium-headless-shell \
 && chmod -R a+rX /opt/ms-playwright

COPY scripts ./scripts
COPY templates ./templates
COPY data ./data

# Pengguna non-root; folder kerja (mount) ada di /kerja.
RUN mkdir -p /kerja && chown ubuntu:ubuntu /kerja
USER ubuntu
WORKDIR /kerja
ENTRYPOINT ["bun", "/app/scripts/render.mjs"]
