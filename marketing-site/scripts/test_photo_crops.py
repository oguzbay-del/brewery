"""Focal-framing tests for the curated 3:2 feature crops.

These cover the two photos called out by issue #498 and lock in the geometry
that PHOTO-CROP-VALIDATION.md describes. The generic optimizer pipeline is
covered by test_optimize_photos.py; this module only asserts framing rules.
"""

import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image

SCRIPT = Path(__file__).with_name("optimize-photos.py")
SPEC = importlib.util.spec_from_file_location("photo_optimizer_crops", SCRIPT)
optimizer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(optimizer)

# Source geometry measured on the committed originals (see the validation
# report for the commands). Both are the native, EXIF-normalised sizes.
CARBOY_SIZE = (896, 1200)
# Top edge of the airlock in the carboy original, in source pixels.
CARBOY_AIRLOCK_TOP = 130
# Smallest acceptable gap between the crop top and the airlock top.
MIN_HEADROOM = 20

TEAM_SIZE = (1024, 1024)


class CuratedCropTests(unittest.TestCase):
    def test_fermentation_crop_keeps_the_airlock_in_frame(self):
        left, top, right, bottom = optimizer.feature_crop_bounds(
            *CARBOY_SIZE, "feature-fermentation-monitoring"
        )

        self.assertEqual((0, right, bottom), (0, CARBOY_SIZE[0], 695))
        self.assertGreaterEqual(top, 0)
        self.assertGreaterEqual(
            CARBOY_AIRLOCK_TOP - top,
            MIN_HEADROOM,
            "the crop must leave headroom above the airlock",
        )

    def test_fermentation_crop_is_not_the_old_centred_framing(self):
        # The centred 0.50 focus cropped at y=302, which cut the airlock off.
        _, top, _, _ = optimizer.feature_crop_bounds(
            *CARBOY_SIZE, "feature-fermentation-monitoring"
        )
        self.assertNotEqual(302, top)

    def test_fermentation_crop_still_reaches_the_carboy_body(self):
        _, _, _, bottom = optimizer.feature_crop_bounds(
            *CARBOY_SIZE, "feature-fermentation-monitoring"
        )
        # The carboy neck meets the body around y=450 and the beer column sits
        # below it, so the crop must not stop at the neck.
        self.assertGreaterEqual(bottom, 650)

    def test_team_crop_bounds_are_intentionally_unchanged(self):
        # 1024x1024 source: the crop spans the full width, so no lateral
        # reframing is possible. The committed bounds keep both brewers in
        # frame and are documented as accepted, not as a bug.
        self.assertEqual(
            (0, 68, 1024, 750),
            optimizer.feature_crop_bounds(*TEAM_SIZE, "feature-team-notifications"),
        )

    def test_unknown_key_centres_the_crop(self):
        width, height = 800, 1200
        target_height = int(width * 2 / 3)
        expected_top = (height // 2) - target_height // 2
        self.assertEqual(
            (0, expected_top, width, expected_top + target_height),
            optimizer.feature_crop_bounds(width, height, "no-focus-configured"),
        )

    def test_curated_crops_are_three_by_two_and_inside_the_source(self):
        shapes = [(896, 1200), (1024, 1024), (2000, 1024), (1600, 900), (1500, 1000)]
        for key in sorted(optimizer.CURATED_KEYS):
            for width, height in shapes:
                with self.subTest(key=key, size=(width, height)):
                    left, top, right, bottom = optimizer.feature_crop_bounds(
                        width, height, key
                    )
                    self.assertGreaterEqual(left, 0)
                    self.assertGreaterEqual(top, 0)
                    self.assertLessEqual(right, width)
                    self.assertLessEqual(bottom, height)
                    self.assertAlmostEqual(
                        1.5, (right - left) / (bottom - top), places=2
                    )

    def test_crop_bounds_are_deterministic(self):
        for key in sorted(optimizer.CURATED_KEYS):
            with self.subTest(key=key):
                self.assertEqual(
                    optimizer.feature_crop_bounds(*CARBOY_SIZE, key),
                    optimizer.feature_crop_bounds(*CARBOY_SIZE, key),
                )

    def test_focus_tables_only_name_curated_keys(self):
        for table in (optimizer.FOCUS_Y, optimizer.FOCUS_X):
            with self.subTest(table=id(table)):
                self.assertLessEqual(set(table), set(optimizer.CURATED_KEYS))
        for value in optimizer.FOCUS_Y.values():
            self.assertGreaterEqual(value, 0.0)
            self.assertLessEqual(value, 1.0)
        for value in optimizer.FOCUS_X.values():
            self.assertGreaterEqual(value, 0.0)
            self.assertLessEqual(value, 1.0)

    def test_curated_widths_never_upscale_the_crop(self):
        image = Image.new("RGB", (1200, 800), "navy")
        self.assertEqual(
            tuple(w for w in optimizer.CURATED_WIDTHS if w <= image.width),
            optimizer.available_widths(image, optimizer.CURATED_WIDTHS),
        )
        self.assertEqual((), optimizer.available_widths(Image.new("RGB", (600, 400)), optimizer.CURATED_WIDTHS))

    def test_curated_widths_keep_allowed_variants_below_an_upscale_boundary(self):
        image = Image.new("RGB", (800, 1200), "navy")
        cropped = optimizer.crop_feature(image, "feature-team-notifications")

        self.assertEqual(800, cropped.width)
        self.assertEqual((640,), optimizer.available_widths(cropped, optimizer.CURATED_WIDTHS))

    def test_curated_800_px_crop_writes_only_valid_640_responsive_files(self):
        image = Image.new("RGB", (800, 1200), "navy")
        cropped = optimizer.crop_feature(image, "feature-team-notifications")

        with tempfile.TemporaryDirectory() as temporary:
            output_dir = Path(temporary)
            written = optimizer.save_responsive(
                cropped,
                "feature-team-notifications",
                optimizer.CURATED_WIDTHS,
                output_dir,
                include_jpeg=True,
            )

            self.assertEqual((640,), written)
            expected = {
                "feature-team-notifications-640.avif": "AVIF",
                "feature-team-notifications-640.webp": "WEBP",
                "feature-team-notifications-640.jpg": "JPEG",
            }
            self.assertEqual(set(expected), {path.name for path in output_dir.iterdir()})
            for name, image_format in expected.items():
                with self.subTest(file=name):
                    with Image.open(output_dir / name) as output:
                        output.load()
                        self.assertEqual(image_format, output.format)
                        self.assertEqual((640, 426), output.size)

    def test_curated_delivery_dimensions_stay_three_by_two(self):
        _, top, _, bottom = optimizer.feature_crop_bounds(
            *CARBOY_SIZE, "feature-fermentation-monitoring"
        )
        crop_width, crop_height = CARBOY_SIZE[0], bottom - top
        delivered = []
        for width in optimizer.CURATED_WIDTHS:
            with self.subTest(width=width):
                self.assertLessEqual(width, crop_width)
                height = round(crop_height * width / crop_width)
                self.assertAlmostEqual(1.5, width / height, places=2)
                delivered.append((width, height))
        # The manifest records this crop's delivery size; keep it in sync.
        self.assertEqual([(640, 426), (896, 597)], delivered)


if __name__ == "__main__":
    unittest.main()
