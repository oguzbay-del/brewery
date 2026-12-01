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
426` px at 640 px, i.e. `640x426`, both exactly 3:2 within rounding, AVIF + WebP + JPEG,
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
python3 - <<'PY'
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
| `python3 scripts/test_photo_crops.py` | 10 tests, **OK** |
| `python3 scripts/test_optimize_photos.py` | 11 tests, **OK** |

`test_photo_crops.py` covers: airlock inside the frame with ≥20 px headroom, the
regression value `top = 302` being rejected, carboy body still reached, team crop
pinned to `(0, 68, 1024, 750)`, unknown keys centring, 3:2 and in-bounds geometry
across five source shapes for every curated key, determinism, focus tables
referencing only curated keys and staying within `0..1`, no upscaling, and the
curated delivery dimensions.

## Known pre-existing blocker (not changed here)

`marketing-site/package.json` pins `Pillow==12.3.0` in `optimize:photos`. PR #743
reported a bootstrap failure in its test environment and used a provisioned
Pillow 11.3.0 with AVIF support via `PYTHONPATH` for the tests above. Current
package availability and a fresh full build have not been verified in this
follow-up.

The tracked `public/images/photos/manifest.json` on main at
`74c8c5bc194c34bed939d98e715658758a9d5da7` still records fermentation crop
`(0, 302, 896, 899)`, whereas the current optimizer calculates
`(0, 98, 896, 695)`. The team crop is already `(0, 68, 1024, 750)` in both.
This verifies a discrepancy between the optimizer and the tracked delivery
manifest, not the live website. A successful fresh build and inspection of
its actual output are required to establish delivery. Regeneration of tracked
public images is outside the scope of #498.

### Fresh delivery check attempted in this follow-up — blocked, not run

`npm run test:photos` and `npm run optimize:photos` both pip-install
`Pillow==12.3.0` into `/tmp/gristora-pillow` before running the optimizer, and
no Pillow is provisioned in this task's environment (`python3 -c "import
PIL"` fails; no AVIF-capable Pillow exists elsewhere on the system). This
follow-up's task scope forbids installing dependencies, so neither script was
run and no build output, manifest, or dist was produced here. `npm run
validate:site` and `node scripts/audit-photo-delivery.mjs` both require
`marketing-site/dist`, which does not exist without a successful
`optimize:photos` step, so they also could not run.

What was run instead, successfully, without installing anything: `node
--test scripts/check-build-payload.test.mjs scripts/check-localized-links.test.mjs`
(57 tests, 0 fail) and `node --test scripts/audit-photo-delivery.test.mjs`
(10 tests, 0 fail). These exercise synthetic build payloads, not the real
photo pipeline, so they do not establish delivery evidence for the two
corrected crops; they only confirm no regression in the unrelated script
tests that do not need Pillow.

The manifest discrepancy above therefore remains unresolved: the fresh build
and delivery check this document still owes has not been performed in this
session, because the only path to it (installing Pillow) is out of scope.
A future pass with an environment that already provides Pillow, or an
explicit approval to install it, is required to close this gap.
