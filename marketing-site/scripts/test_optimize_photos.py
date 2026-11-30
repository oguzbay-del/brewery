import hashlib
import importlib.util
import json
import tempfile
import unittest
import zipfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image, features


SCRIPT = Path(__file__).with_name("optimize-photos.py")
SPEC = importlib.util.spec_from_file_location("photo_optimizer", SCRIPT)
optimizer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(optimizer)


def jpeg_bytes(color, size=(1200, 1200), exif=None):
    image = Image.new("RGB", size, color)
    result = BytesIO()
    image.save(result, format="JPEG", exif=exif or b"")
    return result.getvalue()


class PhotoOptimizerTests(unittest.TestCase):
    def test_explicit_overrides_win_and_other_curated_keys_use_zip(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source_dir = root / "fotograflar-ham"
            source_dir.mkdir()
            zip_path = source_dir / "brewing-editorial-photos.zip"
            source_paths = []
            with zipfile.ZipFile(zip_path, "w") as archive:
                for member_stem, key in optimizer.CURATED_MAP.items():
                    color = (15, 220, 35) if key not in optimizer.SOURCE_OVERRIDES else (20, 35, 220)
                    archive.writestr(f"{member_stem}.jpg", jpeg_bytes(color))
                    if key in optimizer.SOURCE_OVERRIDES:
                        legacy_path = source_dir / f"{key}.jpg"
                        legacy_path.write_bytes(jpeg_bytes((220, 30, 20)))
                        source_paths.append(legacy_path)

            for key, filename in optimizer.SOURCE_OVERRIDES.items():
                source_path = source_dir / filename
                source_path.write_bytes(jpeg_bytes((230, 25, 20)))
                source_paths.append(source_path)
            source_paths.append(zip_path)
            original_hashes = {
                path: hashlib.sha256(path.read_bytes()).hexdigest()
                for path in source_paths
            }

            selected = {}

            def capture(image, key, widths, output_dir, include_jpeg=False):
                selected[key] = (image.getpixel((image.width // 2, image.height // 2)), widths, include_jpeg)
                return optimizer.available_widths(image, widths)

            output_dir = root / "first"
            with patch.object(optimizer, "save_responsive", side_effect=capture):
                optimizer.optimize_photos(source_dir, output_dir)
            first_manifest = (output_dir / "manifest.json").read_bytes()

            self.assertEqual(set(optimizer.CURATED_KEYS), set(selected))
            for key, (pixel, widths, include_jpeg) in selected.items():
                self.assertEqual((640, 896), widths)
                self.assertTrue(include_jpeg)
                if key in optimizer.SOURCE_OVERRIDES:
                    self.assertGreater(pixel[0], pixel[2])
                else:
                    self.assertGreater(pixel[1], pixel[0])

            manifest = json.loads(first_manifest)
            for key, filename in optimizer.SOURCE_OVERRIDES.items():
                self.assertEqual(
                    f"fotograflar-ham/{filename}", manifest["photos"][key]["source"]
                )
                self.assertEqual(optimizer.SOURCE_COMMIT, manifest["photos"][key]["source_commit"])
            for key in optimizer.CURATED_KEYS - set(optimizer.SOURCE_OVERRIDES):
                self.assertIn(
                    "fotograflar-ham/brewing-editorial-photos.zip#",
                    manifest["photos"][key]["source"],
                )

            second_dir = root / "second"
            with patch.object(optimizer, "save_responsive", side_effect=capture):
                optimizer.optimize_photos(source_dir, second_dir)
            self.assertEqual(first_manifest, (second_dir / "manifest.json").read_bytes())
            for path, digest in original_hashes.items():
                self.assertEqual(digest, hashlib.sha256(path.read_bytes()).hexdigest())

    def test_missing_override_fails_instead_of_using_zip(self):
        with tempfile.TemporaryDirectory() as temporary:
            source_dir = Path(temporary)
            with self.assertRaisesRegex(FileNotFoundError, "feature-analytics-reports.jpeg"):
                optimizer.optimize_photos(source_dir, source_dir / "output")

    def test_too_small_curated_source_fails_instead_of_upscaling(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source_dir = root / "fotograflar-ham"
            source_dir.mkdir()
            with zipfile.ZipFile(source_dir / "brewing-editorial-photos.zip", "w") as archive:
                for member_stem, key in optimizer.CURATED_MAP.items():
                    archive.writestr(f"{member_stem}.jpg", jpeg_bytes((15, 220, 35)))
                    if key in optimizer.SOURCE_OVERRIDES:
                        (source_dir / f"{key}.jpg").write_bytes(jpeg_bytes((220, 30, 20)))
            for key, filename in optimizer.SOURCE_OVERRIDES.items():
                size = (320, 320) if key == "feature-quality-laboratory" else (1200, 1200)
                (source_dir / filename).write_bytes(jpeg_bytes((230, 25, 20), size=size))

            with self.assertRaisesRegex(ValueError, "too small"):
                optimizer.optimize_photos(source_dir, root / "output")

    def test_invalid_override_names_the_bad_source(self):
        with tempfile.TemporaryDirectory() as temporary:
            source_dir = Path(temporary)
            bad_source = source_dir / "feature-analytics-reports.jpeg"
            bad_source.write_bytes(b"not an image")
            with self.assertRaisesRegex(ValueError, "feature-analytics-reports.jpeg"):
                optimizer.optimize_photos(source_dir, source_dir / "output")

    def test_exif_orientation_is_normalized_for_the_derivative(self):
        exif = Image.Exif()
        exif[274] = 6
        contents = jpeg_bytes((200, 30, 20), size=(20, 40), exif=exif)
        image, metadata = optimizer.load_rgb(BytesIO(contents), "oriented.jpeg")
        self.assertEqual([20, 40], metadata["dimensions"])
        self.assertEqual(6, metadata["orientation"])
        self.assertEqual((40, 20), image.size)

    def test_team_crop_bounds_keep_faces_and_remain_inside_source(self):
        bounds = optimizer.feature_crop_bounds(1024, 1024, "feature-team-notifications")
        self.assertEqual((0, 68, 1024, 750), bounds)
        left, top, right, bottom = bounds
        self.assertGreaterEqual(left, 0)
        self.assertGreaterEqual(top, 0)
        self.assertLessEqual(right, 1024)
        self.assertLessEqual(bottom, 1024)
        self.assertAlmostEqual(1.5, (right - left) / (bottom - top), places=2)

    def test_landscape_focus_stays_inside_source_bounds(self):
        with patch.dict(optimizer.FOCUS_X, {"wide-photo": 0.80}):
            bounds = optimizer.feature_crop_bounds(2000, 1024, "wide-photo")
        self.assertEqual((464, 0, 2000, 1024), bounds)

    @unittest.skipUnless(features.check("avif"), "Pillow AVIF encoder is unavailable")
    def test_stable_format_names_and_no_upscale(self):
        with tempfile.TemporaryDirectory() as temporary:
            output_dir = Path(temporary)
            image = Image.new("RGB", (1024, 683), "navy")
            widths = optimizer.save_responsive(
                image, "feature-team-notifications", (640, 896, 1152), output_dir, True
            )
            self.assertEqual((640, 896), widths)
            expected = {
                f"feature-team-notifications-{width}.{extension}"
                for width in widths
                for extension in ("avif", "webp", "jpg")
            }
            self.assertEqual(expected, {path.name for path in output_dir.iterdir()})
            for width in widths:
                for extension in ("avif", "webp", "jpg"):
                    with Image.open(output_dir / f"feature-team-notifications-{width}.{extension}") as image_file:
                        self.assertEqual(width, image_file.width)

            small_dir = output_dir / "small"
            small = Image.new("RGB", (480, 320), "navy")
            self.assertEqual(
                (), optimizer.save_responsive(small, "small-photo", (640, 896), small_dir)
            )
            self.assertEqual([], list(small_dir.iterdir()))

    def test_stale_curated_variants_are_pruned(self):
        with tempfile.TemporaryDirectory() as temporary:
            output_dir = Path(temporary)
            stale = [
                output_dir / f"feature-team-notifications-{width}.{extension}"
                for width in (960, 1152)
                for extension in ("avif", "webp")
            ]
            for path in stale:
                path.write_bytes(b"stale variant")
            unrelated = output_dir / "unrelated-photo-960.avif"
            unrelated.write_bytes(b"keep me")
            current = output_dir / "feature-team-notifications-896.avif"
            current.write_bytes(b"keep me too")

            removed = optimizer.prune_stale_variants(
                "feature-team-notifications", (640, 896), output_dir
            )

            self.assertEqual(sorted(path.name for path in stale), removed)
            for path in stale:
                self.assertFalse(path.exists(), path.name)
            self.assertTrue(unrelated.is_file())
            self.assertTrue(current.is_file())

    @unittest.skipUnless(features.check("avif"), "Pillow AVIF encoder is unavailable")
    def test_optimizer_removes_stale_curated_variants_on_run(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source_dir = root / "fotograflar-ham"
            source_dir.mkdir()
            with zipfile.ZipFile(source_dir / "brewing-editorial-photos.zip", "w") as archive:
                for member_stem, key in optimizer.CURATED_MAP.items():
                    archive.writestr(f"{member_stem}.jpg", jpeg_bytes((15, 220, 35)))
                    if key in optimizer.SOURCE_OVERRIDES:
                        (source_dir / f"{key}.jpg").write_bytes(jpeg_bytes((220, 30, 20)))
            for filename in optimizer.SOURCE_OVERRIDES.values():
                (source_dir / filename).write_bytes(jpeg_bytes((230, 25, 20)))

            output_dir = root / "output"
            output_dir.mkdir()
            (output_dir / "feature-team-notifications-960.avif").write_bytes(b"stale variant")

            optimizer.optimize_photos(source_dir, output_dir)

            self.assertFalse((output_dir / "feature-team-notifications-960.avif").exists())
            self.assertTrue((output_dir / "feature-team-notifications-896.avif").is_file())

    @unittest.skipUnless(features.check("avif"), "Pillow AVIF encoder is unavailable")
    def test_curated_outputs_cover_all_keys_formats_and_widths(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source_dir = root / "fotograflar-ham"
            source_dir.mkdir()
            zip_path = source_dir / "brewing-editorial-photos.zip"
            with zipfile.ZipFile(zip_path, "w") as archive:
                for member_stem, key in optimizer.CURATED_MAP.items():
                    color = (15, 220, 35) if key not in optimizer.SOURCE_OVERRIDES else (20, 35, 220)
                    archive.writestr(f"{member_stem}.jpg", jpeg_bytes(color))
                    if key in optimizer.SOURCE_OVERRIDES:
                        (source_dir / f"{key}.jpg").write_bytes(jpeg_bytes((220, 30, 20)))
            for filename in optimizer.SOURCE_OVERRIDES.values():
                (source_dir / filename).write_bytes(jpeg_bytes((230, 25, 20)))

            output_dir = root / "output"
            optimizer.optimize_photos(source_dir, output_dir)
            manifest = json.loads((output_dir / "manifest.json").read_text())
            self.assertEqual(set(optimizer.CURATED_KEYS), set(manifest["photos"]))
            for key in optimizer.CURATED_KEYS:
                self.assertEqual([640, 896], manifest["photos"][key]["variant_widths"])
                for width, height in ((640, 427), (896, 597)):
                    for extension in ("avif", "webp", "jpg"):
                        path = output_dir / f"{key}-{width}.{extension}"
                        self.assertTrue(path.is_file(), path.name)
                        with Image.open(path) as image:
                            self.assertEqual((width, height), image.size)
                with Image.open(output_dir / f"{key}-896.jpg") as image:
                    pixel = image.convert("RGB").getpixel((image.width // 2, image.height // 2))
                if key in optimizer.SOURCE_OVERRIDES:
                    self.assertGreater(pixel[0], pixel[2])
                else:
                    self.assertGreater(pixel[1], pixel[0])


if __name__ == "__main__":
    unittest.main()
