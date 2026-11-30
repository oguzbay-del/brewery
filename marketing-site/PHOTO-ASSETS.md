# GRISTORA marketing-site photo assets

**Scope:** marketing website only. Raw originals are retained in `../fotograflar-ham/`; generated delivery assets are written to `public/images/photos/`.

## Curated feature-photo source precedence

The optimizer selects eight explicit JPEG overrides from upload commit `d0ad0e29c3f90f59cfc6acaaedc63a6259424120`. It does not choose a source from filename extension or modification time. The optimizer fails before it writes assets when a required override is missing or invalid.

| Website key | Selected original | Retained ZIP entry | Archived loose JPG metadata and SHA-256 | New JPEG pixels / EXIF | Crop rectangle (left, top, right, bottom) | Delivery pixels | EN / TR detail routes | New source SHA-256 |
|---|---|---|---|---|---|---|---|---|
| `feature-analytics-reports` | `../fotograflar-ham/feature-analytics-reports.jpeg` | `feature-analytics-reports.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-analytics-reports.jpg`; JPEG, 896 × 1200, EXIF 1; `1329ae5944507b5e335a80a6fd4862d6bb3f78d1da786d48db9948d3ee01306e` | 1024 × 1024, EXIF 1 | (0, 171, 1024, 853) | 640 × 426; 896 × 597 | `/features/analytics-reports/`; `/tr/features/analytics-reports/` | `37c9f00b35617ca9b0ef81bf1b350b38784223bcc70728019c84f356a217bd82` |
| `feature-connected-devices` | `../fotograflar-ham/feature-connected-devices.jpeg` | `feature-connected-devices.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-connected-devices.jpg`; JPEG, 896 × 1200, EXIF 1; `05a9a1706e637f5e171a2c126dd63018943069ebce5b8ee8900e0088ae9e59ad` | 1024 × 1024, EXIF 1 | (0, 171, 1024, 853) | 640 × 426; 896 × 597 | `/features/connected-devices/`; `/tr/features/connected-devices/` | `927f791dc79abd27939af27eda8e9f927056c37bbb85f6d13a71d9542b443531` |
| `feature-imports-exports-tools` | `../fotograflar-ham/feature-imports-exports-tools.jpeg` | `Feature-imports-exports-tools.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-imports-exports-tools.jpg`; JPEG, 896 × 1200, EXIF 1; `936420117fd15b8ce8fdfd439f30c71a6c1578d0ce4f9458e7021c151c9fbb06` | 1024 × 1024, EXIF 1 | (0, 171, 1024, 853) | 640 × 426; 896 × 597 | `/features/imports-exports-tools/`; `/tr/features/imports-exports-tools/` | `e147b985fc2e22312ad75042c9893b453f75098381550c7c2fa99dc0f1e9df69` |
| `feature-packaging-compliance` | `../fotograflar-ham/feature-packaging-compliance.jpeg` | `feature-packaging-compliance.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-packaging-compliance.jpg`; JPEG, 896 × 1200, EXIF 1; `a938b94aee6429a4c6f6b3a47eeaa9b90518d842c94630ec453c561312d582cb` | 1024 × 1024, EXIF 1 | (0, 171, 1024, 853) | 640 × 426; 896 × 597 | `/features/packaging-compliance/`; `/tr/features/packaging-compliance/` | `fb75d3f2d428332b025c3590ee17f4498e44f8d489dd61976773dc489765b71b` |
| `feature-platform-security-data` | `../fotograflar-ham/feature-platform-security-data.jpeg` | `Feature-platform-security-data.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-platform-security-data.jpg`; JPEG, 896 × 1200, EXIF 1; `667ef0aa37e2db4bc4bc157bb2b3f8d5e52b17c097e85e24cfc5cd469677d89e` | 1024 × 1024, EXIF 1 | (0, 171, 1024, 853) | 640 × 426; 896 × 597 | `/features/platform-security-data/`; `/tr/features/platform-security-data/` | `827d25cf02660cbbb3c716ed2925d56fa15bc9bbb1ce60cd81cc6b63083fe1c2` |
| `feature-production-management` | `../fotograflar-ham/feature-production-management.jpeg` | `feature-production-management.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-production-management.jpg`; JPEG, 1408 × 768, EXIF 1; `c149428e7f5ce5f9bfe7227ba98844d724c0efa7909c5246c564dd147fe7cb46` | 896 × 1200, EXIF 1 | (0, 302, 896, 899) | 640 × 426; 896 × 597 | `/features/production-management/`; `/tr/features/production-management/` | `9b1ed8be54edc226f8a7f53e401cfde89052201186b34810ec3e6b4d062c1d7d` |
| `feature-quality-laboratory` | `../fotograflar-ham/feature-quality-laboratory.jpeg` | `feature-quality-laboratory.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-quality-laboratory.jpg`; JPEG, 896 × 1200, EXIF 1; `2beb31b518bf06f0764d50fc13f137fabb8a6fa33d4e0f1bef0eda2e1694dc86` | 1024 × 1024, EXIF 1 | (0, 171, 1024, 853) | 640 × 426; 896 × 597 | `/features/quality-laboratory/`; `/tr/features/quality-laboratory/` | `c47113d8e2d7a0f3fcf77f61d9bb29de9b4aea3c13803d4d439bde337d5f5a5f` |
| `feature-team-notifications` | `../fotograflar-ham/feature-team-notifications.jpeg` | `feature-team-notifications.jpg` | `../fotograflar-ham/yedek/2026-11-30/feature-team-notifications.jpg`; JPEG, 896 × 1200, EXIF 1; `28706af49bbf4de641835e368919a8fdf429411a7ec74f804c14917d3a01b1cb` | 1024 × 1024, EXIF 1 | (0, 68, 1024, 750) | 640 × 426; 896 × 597 | `/features/team-notifications/`; `/tr/features/team-notifications/` | `6555d5073e5c99e81c21510df74c4761404c8379f80ca5f45a66c9eff0f1067f` |

The new source SHA-256 values were checked against commit `d0ad0e29c3f90f59cfc6acaaedc63a6259424120`. Each archived loose JPG has the same SHA-256 as its original path before the move. The ZIP, all eight new files, and earlier `yedek/` files remain unchanged.

The other four curated keys use the unchanged ZIP entries:

| Website key | ZIP source |
|---|---|
| `feature-fermentation-monitoring` | `active-fermentation-carboy.jpg` |
| `feature-equipment-calibration` | `Feature-equipment-calibration.jpg` |
| `feature-planning-scheduling` | `feature-planning-scheduling.jpg` |
| `feature-inventory-costing` | `feature-inventory-costing.jpg` |

The ZIP retains all twelve originals. The generated `public/images/photos/manifest.json` records each selected source path, source commit where known, source SHA-256, original and EXIF-normalized dimensions, crop rectangle, and delivered widths.

The source and crop comparison showed these subject changes: analytics keeps five comparison glasses; connected-devices shows the mounted sensor without a hand; imports keeps the laptop and brew records; packaging keeps the canning line and cans; platform-security keeps the cabinet key; production keeps the brewer between fermenters; quality keeps the microscope, samples, and dishes; team-notifications shows both brewers, the valve, and their hands. The connected-devices alt text now matches the visible sensor.

All eight keys appear on their English and Turkish detail routes listed above. A built-site scan found no other page placement for these keys. Feature listing pages do not render these photos.

## Delivery formats and dimensions

- AVIF is served first for efficient modern-browser delivery.
- WebP is the second choice.
- JPEG is the final fallback for the curated photos; the original ZIP remains unchanged.
- Each curated image is cropped to the existing 3:2 feature-photo composition and emitted at 640 px and 896 px. The optimizer skips any width that exceeds the cropped source width.
- The curated outputs are 640 × 426 and 896 × 597. Their stable names and AVIF/WebP/JPEG formats match `src/components/PagePhoto.astro`.
- The team-notifications source uses vertical focus 0.40. Its crop is `(0, 68, 1024, 750)`; the crop retains both faces, the valve, and the hands.
- The curated photo figure is capped at 896 px on desktop so the site does not enlarge a smaller source beyond its native width.
- Non-curated feature photos are emitted at 640/768/960/1152 px; page-hero photos are emitted at 640/768/960/1408 px. The 768 px candidate gives mobile browsers a closer 2×-density choice between the 640 and 960 px variants.
- The optimizer deletes generated variants of the twelve curated keys that are outside `CURATED_WIDTHS`. Such a variant is a stale copy from an older source and no page references it. The 30 Nov run removed 48 stale 960/1152 AVIF and WebP files. The cleanup is deterministic, so each run keeps the same file set.

The existing `<picture>` implementation therefore keeps AVIF/WebP delivery while adding a universally readable JPEG fallback. AVIF/WebP are supported by current major browsers; the JPEG fallback covers older clients and constrained image decoders. See [MDN's image format guide](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Image_types).

## Build

`npm run build` runs `npm run optimize:photos` before Astro builds the static site. The optimizer reads the eight required overrides and the ZIP, then writes the generated AVIF, WebP, JPEG derivatives, and source manifest. GitHub Actions and Cloudflare Pages build the same assets from the same committed sources.

Run `npm run optimize:photos` before `npm run dev` when previewing changed source photos locally.
Run `npm run test:photos` to test source precedence, source integrity, EXIF normalization, crop bounds, stable output names, and no-upscale behavior.

## Guardrails

- Do not overwrite or recompress the ZIP or JPEG originals.
- Do not change page copy, claims, product functionality or unrelated visuals as part of photo work.
- Keep alt text in `src/data/photos.ts` accurate in both English and Turkish.
- Confirm visual crop, focus and mobile presentation in the built site before accepting the change.

## MQ-09C verification evidence

- [Before/after source contact sheet](https://github.com/user-attachments/assets/01e85056-1e4e-4df5-9523-b354b6e323be)
- [New 896 px delivery crops](https://github.com/user-attachments/assets/1c9e66e3-20ca-4aa1-9771-8cd939b81fde)
- [Desktop 1440 px page rendering](https://github.com/user-attachments/assets/201e9b74-381f-451c-9690-3d170cf9b3f1)
- [Mobile 390 px page rendering](https://github.com/user-attachments/assets/c839babf-d309-437f-af44-fbf85bc97d0d)
- [Tablet 1024 px page rendering](https://github.com/user-attachments/assets/5ee1c3bf-f4dd-48ef-bded-b3a0d82903be)
- [Full evidence comment on PR #722](https://github.com/oguzbay-del/brewery/pull/722#issuecomment-7290424254)
