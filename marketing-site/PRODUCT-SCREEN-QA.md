# Product screen QA evidence collector (MQ-08A)

This note describes the opt-in collector in `scripts/audit-product-screens.mjs`.
The collector gathers evidence for product screenshot placements in the built
marketing site. It is a review aid. It does not change the site.

## Purpose

The collector separates three questions that a single screenshot cannot answer:

1. Does the full-size link open the same file that the page displays?
2. Does the displayed image come from enough source pixels?
3. Does CSS clip the image, or does the source image itself cut the subject?

The collector records geometry, computed styles and screenshot evidence for each
placement. A human reviewer compares the evidence with the source image.

## Scope

The collector covers the built site in both languages. It discovers the actual
English and Turkish routes that contain `#product-screens`. It checks every
placement on those routes.

The default viewport widths are 320, 390, 768, 1024 and 1440 CSS pixels. The
default focus keys are `tk`, `qa`, `lt`, `inv`, `fe` and `hw`. The caller can
change both lists.

## Non-goals

The collector does not:

- infer whether a source capture is authentic;
- recover missing source pixels with image generation;
- claim that a screenshot is readable;
- change copy, alt text, labels or catalogue data;
- change gallery code, images, package scripts or workflows;
- add a dependency;
- run in CI by default;
- install a browser.

When Playwright or Chromium is missing, the collector reports the missing
browser and exits with an error. It does not simulate success.

## Inputs

The caller supplies all inputs as arguments. The collector writes no run input
to a file.

| Argument | Required | Meaning |
| --- | --- | --- |
| `--base-url` | Yes | Local built-site URL. The host must be `localhost`, `127.0.0.1` or a loopback address. |
| `--out` | Yes | Temporary output directory for evidence. |
| `--routes` | No | Comma-separated same-origin routes. When set, route discovery is skipped. |
| `--viewports` | No | Comma-separated viewport widths. Default `320,390,768,1024,1440`. |
| `--focus-keys` | No | Comma-separated keys marked as focus. Default `tk,qa,lt,inv,fe,hw`. |
| `--max-pages` | No | Discovery page limit. Default `80`. |
| `--timeout` | No | Navigation timeout in milliseconds. Default `20000`. |
| `--strict` | No | Exit with code 1 when an error finding exists. |
| `--help` | No | Show the argument summary. |

The collector follows only same-origin links. It aborts cross-origin requests
and records the blocked origin as an information finding. It does not follow
arbitrary network URLs.

## Outputs

All outputs go under `--out`:

- `findings.json`: machine-readable findings with severity, category, route,
  language, key, viewport and evidence.
- `observations.json`: one record per figure per route per viewport. The record
  has natural size, declared size, rendered box, clip chain and screenshot path.
- `summary.txt`: a short human summary with the finding counts.
- `screens/<lang>/<viewport>/<route>/contact.png`: one section screenshot.
- `screens/<lang>/<viewport>/<route>/<key>.png`: one figure screenshot per key.

The output directory is temporary evidence. It is not a committed baseline.

## Finding categories

| Category | Default severity | Meaning |
| --- | --- | --- |
| `image_decode_failed` | error | The image did not complete or decode, or the source has no pixels. |
| `link_mismatch` | error | The full-size link target differs from the displayed image source. |
| `label_missing` | error | A key, title or alt text is missing. |
| `link_name_missing` | error or warn | The full-size link has no accessible name, or the name omits the visible title. |
| `label_inconsistent` | warn | The alt text differs from the visible title. |
| `caption_missing` | warn | The visible concept caption is missing. |
| `declared_dimension_mismatch` | warn | The declared width or height differs from the decoded source pixels. |
| `dimension_inconsistent_across_langs` | error | One key has different declared dimensions on different pages. |
| `label_inconsistent_across_pages` | warn | One key has different titles on pages in the same language. |
| `platform_wording_unverified` | info | The copy names a platform. A reviewer must verify the claim. |
| `css_clip` | info or warn | An ancestor clips the image box. The evidence gives the clip delta and the clip chain. |
| `source_upscale` | info | The rendered width is larger than the source width. The browser upscales the source. |
| `screenshot_failed` | warn | The collector could not write a screenshot. |
| `figure_extract_failed` | warn | The collector could not read the figure geometry. |
| `route_unreachable` | warn | A discovered route did not load. |
| `cross_origin_blocked` | info | The collector blocked a cross-origin request. |

## Crop classification

The collector uses the bounding box of the image and the padding box of the
first clipping ancestor. A positive delta means the ancestor clips the image.

The mobile gallery uses `.screen-crop` with `overflow: hidden` below 600 px.
The collector marks a clip inside `.screen-crop` at or below 600 px as
`info`. The message says the crop is intentional. The reviewer still compares
the screenshot with the source image. The collector does not decide whether the
source image cuts the subject.

A clip outside the known mobile rule is a `warn`. A declared dimension that is
larger than the decoded source is a `warn`. The reviewer checks both cases.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The run completed. Findings do not fail the run by default. |
| 1 | `--strict` was set and an error finding exists. |
| 2 | Playwright is not available. |
| 3 | Chromium did not start. |
| 4 | No route with `#product-screens` was found. |
| 64 | An argument is invalid or missing. |

## Relationship to other work

- PR #468 owns `ProductScreens.astro`, `productScreens.ts` and
  `PRODUCT-SCREEN-REGISTER.md`. This collector does not modify them.
- Issue #496 is a separate editorial photo delivery audit. This collector does
  not cover editorial photos.
- The collector uses the existing Playwright dependency. It adds no package,
  no package script and no workflow step.
