# Editorial feature crop validation

Evidence for the curated 3:2 feature crops of `feature-fermentation-monitoring` and
`feature-team-notifications` (issue #498). Every number below comes from the
optimizer in `scripts/optimize-photos.py` plus pixel measurements on the original
archive sources; the commands to reproduce them are included.

## How focal framing works

`feature_crop_bounds(width, height, key)` derives the 3:2 crop from the oriented
source and picks one of three branches:

| Condition | Branch | Control |
| --- | --- | --- |
| `int(h * 3/2) < w` | lateral crop (source too wide) | `FOCUS_X` |
| `int(h * 3/2) > w` | vertical crop (source too tall) | `FOCUS_Y` |
| equal | full frame | none |

`FOCUS_Y[key]` is the **vertical centre** of the crop expressed as a fraction of
the oriented height, not the top edge:

```python
target_height = int(width * 2 / 3)
top = clamp(int(height * focus_y) - target_height // 2, 0, height - target_height)
```

Reading it as a top-edge fraction gives badly wrong values, so the table in
`optimize-photos.py` now states this explicitly.

## feature-fermentation-monitoring — fixed

Source `brewing-editorial-photos.zip#active-fermentation-carboy.jpg`, oriented
**896x1200**. The source is portrait, so `int(1200 * 3/2) = 1800 > 896`: this is a
vertical crop controlled by `FOCUS_Y`. Both subjects (airlock and carboy body) are
vertically stacked, so no lateral position can help — only `FOCUS_Y` can.

Pixel measurement on the oriented source: the airlock cap begins at **y ≈ 130**
and the carboy body runs to roughly y ≈ 900.

| `FOCUS_Y` | crop bounds `(l, t, r, b)` | airlock | headroom above airlock |
| --- | --- | --- | --- |
| 0.28 | `(0, 38, 896, 635)` | cap top inside | +92 px |
| 0.30 | `(0, 62, 896, 659)` | cap top inside | +68 px |
| **0.33** | **`(0, 98, 896, 695)`** | **inside** | **+32 px** |
| 0.36 | `(0, 134, 896, 731)` | cap top clipped | -4 px |
| 0.40 | `(0, 182, 896, 779)` | cap top clipped | -52 px |
| 0.50 | `(0, 302, 896, 899)` | **removed** | -172 px (lost) |

The previous centred value `0.50` produced `top = 302`, which starts **172 px
below** the airlock cap — the airlock was absent from the delivered image
entirely. That is the reported defect and it reproduces deterministically.

`0.33` was chosen because it is the tightest value that keeps the airlock fully
inside the frame with visible headroom, while still reaching the carboy body
(`bottom = 695`, below the body line). `0.36` starts 4 px below the measured cap top and therefore clips it. The table measures cap-top inclusion, not independent visual acceptance.

Delivery geometry is unchanged: `896x597` at 896 px and `round(597 * 640/896) =
426` px at 640 px, i.e. `640x426`. These dimensions approximate 3:2 after
rounding; they are not exactly 3:2. The delivery uses AVIF, WebP and JPEG, with
no upscale.

## feature-team-notifications — intentionally unchanged

Source `fotograflar-ham/feature-team-notifications.jpeg`, oriented **1024x1024**.
Here `int(1024 * 3/2) = 1536 > 1024`, so this is also a vertical crop, and
`FOCUS_Y` yields bounds `(0, 68, 1024, 750)`.

Because the source is square and only ~68 px is trimmed from the top and ~274 px
from the bottom, the crop retains the full image width — there is no lateral
control and no lateral clipping is possible. Both brewers sit fully inside
`y ∈ [68, 750]`, so the "clips one brewer" note from the parent review is **not
reproducible on the current source**: the defect that motivated a team-photo
change is not present.

Per the issue ("if the source cannot preserve both subjects in 3:2, document the
limitation and keep that image unchanged"), this crop is left untouched. It is
also already asserted by `scripts/test_optimize_photos.py`, so changing it would
break an existing passing test for no measured benefit.

Source limitation, recorded for the parent review: with a 1:1 source and a 3:2
target, 342 of 1024 rows (approximately 33.4% of the height) must be discarded and the operator can only choose
which end. Even the most extreme upward framing cannot gain horizontal room, so
any future change to this image requires a **new, wider source asset**, not a
focus tweak.

## Reproducing

```bash
cd marketing-site
PYTHONPATH=/tmp/gristora-pillow python3 scripts/test_photo_crops.py
PYTHONPATH=/tmp/gristora-pillow python3 scripts/test_optimize_photos.py
```

To print the candidate table:

```bash
PYTHONPATH=/tmp/gristora-pillow python3 - <<'PY'
import importlib.util
spec = importlib.util.spec_from_file_location("op", "scripts/optimize-photos.py")
op = importlib.util.module_from_spec(spec); spec.loader.exec_module(op)
for fy in (0.30, 0.33, 0.36, 0.50):
    op.FOCUS_Y["feature-fermentation-monitoring"] = fy
    print(fy, op.feature_crop_bounds(896, 1200, "feature-fermentation-monitoring"))
PY
```

Contact sheets were generated with Pillow into a temporary directory (not
committed) to confirm the pixel measurements above; `agent artifacts` hold no
binaries from this task.

## Test results

| Command | Result |
| --- | --- |
| `PYTHONPATH=/tmp/gristora-pillow python3 scripts/test_photo_crops.py` | 10 tests, **OK** |
| `npm run test:photos` (which runs `test_optimize_photos.py`) | 11 tests, **OK** |

`test_photo_crops.py` covers: airlock inside the frame with ≥20 px headroom, the
regression value `top = 302` being rejected, carboy body still reached, team crop
pinned to `(0, 68, 1024, 750)`, unknown keys centring, 3:2 and in-bounds geometry
across five source shapes for every curated key, determinism, focus tables
referencing only curated keys and staying within `0..1`, no upscaling, and the
curated delivery dimensions.

## Earlier environment issue and current evidence

`marketing-site/package.json` pins `Pillow==12.3.0` in `optimize:photos`. PR #743
reported a bootstrap failure in its test environment and used a provisioned
Pillow 11.3.0 with AVIF support via `PYTHONPATH` for those earlier tests. The
current follow-up verified that the pinned Pillow 12.3.0 installation and the
fresh full build succeed.

The tracked `public/images/photos/manifest.json` on main at
`74c8c5bc194c34bed939d98e715658758a9d5da7` still records fermentation crop
`(0, 302, 896, 899)`, whereas the current optimizer calculates
`(0, 98, 896, 695)`. The team crop is already `(0, 68, 1024, 750)` in both.
This identifies a discrepancy in the tracked delivery manifest. The temporary
regenerated manifest described below is separate evidence; the tracked
manifest and generated images remain unchanged in this pull request.
Regeneration of tracked public images is outside the scope of #498.

### Fresh delivery check — Pillow installed, optimizer run, result verified

In the fresh-delivery check, `npm run test:photos` installed the pinned
`Pillow==12.3.0` into `/tmp/gristora-pillow` with
`python3 -m pip install --disable-pip-version-check --quiet --target
/tmp/gristora-pillow 'Pillow==12.3.0'` (no manifest or lockfile change; the
install target is outside the repository). The install succeeded, and
`PYTHONPATH=/tmp/gristora-pillow python3 scripts/optimize-photos.py` then ran
and regenerated the curated photo set, followed by
`PYTHONPATH=/tmp/gristora-pillow python3 scripts/test_optimize_photos.py`
(**11 tests, 0 fail**). `PYTHONPATH=/tmp/gristora-pillow python3
scripts/test_photo_crops.py` also passed (**10 tests, 0 fail**).

The temporary regenerated `public/images/photos/manifest.json` recorded fermentation
crop `[0, 98, 896, 695]`, confirming the optimizer's calculated crop above
but not changing the discrepancy in the still-tracked
`[0, 302, 896, 899]` at `74c8c5bc194c34bed939d98e715658758a9d5da7`. The team
crop stayed `[0, 68, 1024, 750]`, unchanged.

Direct inspection of the regenerated fermentation files with Pillow
(`Image.open(path).size, .format`) gave:

| file | size | format |
| --- | --- | --- |
| `feature-fermentation-monitoring-640.avif` | 640x426 | AVIF |
| `feature-fermentation-monitoring-640.jpg` | 640x426 | JPEG |
| `feature-fermentation-monitoring-640.webp` | 640x426 | WEBP |
| `feature-fermentation-monitoring-896.avif` | 896x597 | AVIF |
| `feature-fermentation-monitoring-896.jpg` | 896x597 | JPEG |
| `feature-fermentation-monitoring-896.webp` | 896x597 | WEBP |

All six match the 896x597 / 640x426 delivery dimensions and cover AVIF, WebP
and JPEG at both curated widths with no upscale. Both dimensions approximate
3:2 after rounding; neither pair is exactly 3:2. This confirms the corrected
crop's generated geometry and formats. It is not a claim of subjective visual
acceptance, since no image was inspected visually in this session.

After recording this evidence, the regenerated files and `manifest.json`
were reverted with `git checkout -- marketing-site/public/images/photos/`
and not committed, per the restriction on committing generated assets.

In an earlier build attempt before Node dependency restoration, `npm run build`
(which chains `optimize:photos`, `render:social-card`, then
`astro build`) failed at `render:social-card` with
`Error [ERR_MODULE_NOT_FOUND]: Cannot find package '@resvg/resvg-js'`,
because `marketing-site/node_modules` was not installed at that time
(`ls node_modules` → no such file). `npm run validate:site` and
`node scripts/audit-photo-delivery.mjs` both require `marketing-site/dist`,
which only a successful `astro build` produces, so neither could run.

### Earlier dependency attempt — before the successful restore

In an earlier attempt, `npm ci` was run from `marketing-site/` to restore Node dependencies without
changing any package file. It failed immediately with `npm error code
EUSAGE`: "The `npm ci` command can only install with an existing
`package-lock.json` or `npm-shrinkwrap.json` with lockfileVersion >= 1."
Neither file exists under `marketing-site/` (`ls package-lock.json
npm-shrinkwrap.json` → no such file; `git log` shows no
`marketing-site/package-lock.json` has ever been tracked). `npm ci` cannot
generate one. The later install used `--no-package-lock` to avoid changing
package files.

### Node dependency restore via `npm install --no-package-lock` — succeeded

CI's own `.github/workflows/marketing-site.yml` and
`marketing-site-pages.yml` both use plain `npm install`, not `npm ci`, so the
repository's install path does not depend on a lockfile. `npm install
--no-package-lock` was run from `marketing-site/` (278 packages added, 0
vulnerabilities). It created `marketing-site/node_modules/` only, which is
already listed in `.gitignore`; no `package.json`, `package-lock.json`, or
other package file was created or changed (`git status` showed nothing
after the install).

With dependencies restored, `npm run build` completed successfully: the
pinned-Pillow `optimize:photos` step ran, `render:social-card` rendered
`social-card.png` (1200x630, gitignored), and `astro build` produced 55
pages under `marketing-site/dist/` (also gitignored) with no errors.

`npm run validate:site` against that fresh `dist/` reported: "Static site
validation: 5258 checks passed, 0 failures. Routes, sitemap targets,
GRISTORA brand, social metadata, local links, anchors and legacy-claim
checks passed."

`node scripts/audit-photo-delivery.mjs --summary-only` against the same
`dist/` reported: "Photo delivery audit: 55 page(s), 53 photo picture(s),
24 curated. Findings: 0 error(s), 0 warning(s), 0 info(s). Locale pairs
checked: 27; pairs with differences: 0. No findings." Grepping the built
`features/fermentation-monitoring/index.html` confirmed its `srcset`
references `feature-fermentation-monitoring-640` and `-896` in AVIF, WebP
and JPEG. These references identify the output files; they do not prove their
pixel content.

This establishes the fresh delivery evidence: a full successful build, a passing site-wide structural validation,
and a passing photo-delivery audit with zero findings, all against the
corrected fermentation crop. It is not a claim of subjective visual
acceptance; none of these checks inspect pixels visually.

After recording these results, the regenerated tracked files
(`public/images/photos/feature-fermentation-monitoring-*` and
`manifest.json`) were reverted with `git checkout -- marketing-site/public/
images/photos/` and not committed. `dist/`, `node_modules/` and
`social-card.png` are gitignored and were not committed either.

## Source and candidate visual inspection — 12 December 2026

This check used main `f6f29e70bea7b7be343b925cea618d50cdd3dbc9`.
The original archive and the 30 November team source were available. The
reviewer opened the original carboy image, the original team image, both
tracked 896 px JPEGs, and the corrected fermentation JPEG as actual images.
This is a visual inspection of those images; it is not a browser or production
acceptance result.

The tracked fermentation image cuts through the airlock at its top edge. The
corrected candidate contains the complete cap and airlock with visible space
above the cap. The lower body is cropped, as expected from the 3:2 geometry.
The team source already places the front brewer in front of part of the rear
brewer's face. The tracked crop retains both heads within its edges. That
occlusion comes from the source composition and cannot be removed by shifting
the crop. Keep the team focal value unchanged.

The actual optimizer generated the candidate into a temporary directory. Its
`optimize_photos(source_dir, output_dir)` function accepts the output directory
explicitly, so this command does not write tracked public assets:

```bash
python3 - <<'PY'
import importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location('photos', 'scripts/optimize-photos.py')
photos = importlib.util.module_from_spec(spec)
spec.loader.exec_module(photos)
photos.optimize_photos(Path('../fotograflar-ham'), Path('/tmp/gristora-498-candidates'))
PY
```

The run used Pillow 13.0.0 with AVIF support. Its manifest recorded fermentation
crop `[0, 98, 896, 695]` and team crop `[0, 68, 1024, 750]`. Inspection of all
12 files confirmed JPEG, WebP and AVIF at 640x426 and 896x597 for each key.
The visually inspected fermentation 896 px JPEG had SHA-256
`8e18d7cec3e0fb5e0426e4a57e19622112fa8484c79398797277bea0245b179b`.
Re-encoding with another Pillow version can change the file hash; the source
hashes and crop geometry remain the reproducible inputs.

Current scoped checks: `python3 scripts/test_photo_crops.py` passed 12 tests;
`python3 scripts/test_optimize_photos.py` passed 11 tests. Both ran in an
isolated worktree; `git status --short` stayed empty before this report edit.

The tracked delivery is still stale. This issue excludes generated public
images and manifest edits, so this record does not replace those files or
close #498. The asset delivery owner must publish the corrected generated
outputs in its permitted scope, then verify the real page framing.

The full site checks ran in `/tmp/ajan12-marketing/marketing-site`, a copy of
this worktree's marketing files with `fotograflar-ham` linked read-only by use
to the original source directory. `npm install --no-package-lock
--ignore-scripts` restored 276 packages in the scratch copy. `npm run check`
reported 75 files with zero errors, warnings or hints. `npm run build` used
the declared Pillow 12.3.0 optimizer, rendered the social card and built all
55 pages. `npm run validate:site` passed 5259 checks with zero failures.
The build regenerated images only in that temporary copy. The scratch
`node_modules` directory was removed after the checks to free disk space.
The worktree has no generated asset changes.
