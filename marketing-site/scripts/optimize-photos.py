"""Build responsive website photo assets from raw JPGs and curated sources.

Raw sources live in ../fotograflar-ham/. Eight explicit 30 Nov JPEG sources
override matching legacy ZIP entries; the ZIP supplies the other four curated
feature photos.
"""
import hashlib
import json
import pathlib
import zipfile
from io import BytesIO

from PIL import Image, ImageOps, features

root = pathlib.Path(__file__).resolve().parents[1]
src = root.parent / "fotograflar-ham"
out = root / "public" / "images" / "photos"

SOURCE_COMMIT = "d0ad0e29c3f90f59cfc6acaaedc63a6259424120"
WIDTHS = (480, 640, 768, 960, 1408)
FEATURE_WIDTHS = (480, 640, 768, 960, 1152)
CURATED_WIDTHS = (640, 896)

# Vertical focal position (0 = top, 1 = bottom) for 3:2 feature crops.
# This is the fraction of the source height that the crop is centred on, not
# the top edge of the crop.
FOCUS_Y = {
    # The 896x1200 carboy source is cropped to 896x597, so only half of the
    # frame survives. Centring on 0.33 keeps the airlock and its headroom in
    # frame (crop top lands at y=98); the previous centred 0.50 cut the airlock
    # off entirely (crop top at y=302).
    "feature-fermentation-monitoring": 0.33,
    "feature-quality-laboratory": 0.50,
    "feature-packaging-compliance": 0.50,
    "feature-team-notifications": 0.40,
    "feature-connected-devices": 0.50,
    "feature-imports-exports-tools": 0.50,
    "feature-analytics-reports": 0.50,
}

# Horizontal focal position (0 = left, 1 = right) for landscape crops.
FOCUS_X = {}

# Website key -> required 30 Nov source file.
SOURCE_OVERRIDES = {
    "feature-analytics-reports": "feature-analytics-reports.jpeg",
    "feature-connected-devices": "feature-connected-devices.jpeg",
    "feature-imports-exports-tools": "feature-imports-exports-tools.jpeg",
    "feature-packaging-compliance": "feature-packaging-compliance.jpeg",
    "feature-platform-security-data": "feature-platform-security-data.jpeg",
    "feature-production-management": "feature-production-management.jpeg",
    "feature-quality-laboratory": "feature-quality-laboratory.jpeg",
    "feature-team-notifications": "feature-team-notifications.jpeg",
}

# ZIP filename stem -> stable website photo key.
CURATED_MAP = {
    "active-fermentation-carboy": "feature-fermentation-monitoring",
    "Feature-equipment-calibration": "feature-equipment-calibration",
    "feature-planning-scheduling": "feature-planning-scheduling",
    "feature-inventory-costing": "feature-inventory-costing",
    "feature-production-management": "feature-production-management",
    "feature-quality-laboratory": "feature-quality-laboratory",
    "feature-packaging-compliance": "feature-packaging-compliance",
    "feature-team-notifications": "feature-team-notifications",
    "feature-connected-devices": "feature-connected-devices",
    "Feature-imports-exports-tools": "feature-imports-exports-tools",
    "Feature-platform-security-data": "feature-platform-security-data",
    "feature-analytics-reports": "feature-analytics-reports",
}
CURATED_KEYS = set(CURATED_MAP.values())


def load_rgb(source, label):
    try:
        with Image.open(source) as decoded:
            decoded.load()
            metadata = {
                "format": decoded.format,
                "dimensions": list(decoded.size),
                "orientation": decoded.getexif().get(274, 1),
            }
            image = ImageOps.exif_transpose(decoded).convert("RGB")
            metadata["oriented_dimensions"] = list(image.size)
            return image, metadata
    except Exception as error:
        raise ValueError(f"Invalid photo image {label}: {error}") from error


def sha256_bytes(contents):
    return hashlib.sha256(contents).hexdigest()


def sha256_file(path):
    digest = hashlib.sha256()
    with pathlib.Path(path).open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def feature_crop_bounds(width, height, key):
    target_width = int(height * 3 / 2)
    if target_width < width:
        center_x = int(width * FOCUS_X.get(key, 0.5))
        left = min(max(center_x - target_width // 2, 0), width - target_width)
        return left, 0, left + target_width, height
    if target_width > width:
        target_height = int(width * 2 / 3)
        center_y = int(height * FOCUS_Y.get(key, 0.5))
        top = min(max(center_y - target_height // 2, 0), height - target_height)
        return 0, top, width, top + target_height
    return 0, 0, width, height


def crop_feature(image, key):
    return image.crop(feature_crop_bounds(*image.size, key))


def available_widths(image, widths):
    return tuple(width for width in widths if 0 < width <= image.width)


def prune_stale_variants(key, kept_widths, output_dir):
    """Delete earlier generated variants of a curated key that this run does not write.

    Curated photos are emitted only at CURATED_WIDTHS. A variant outside that set
    is a stale copy from an older source and no page references it.
    """
    kept = set(kept_widths)
    removed = []
    for path in sorted(pathlib.Path(output_dir).glob(f"{key}-*")):
        if path.suffix.lstrip(".").lower() not in {"avif", "webp", "jpg"}:
            continue
        width = path.stem.rsplit("-", 1)[-1]
        if not width.isdigit() or int(width) in kept:
            continue
        path.unlink()
        removed.append(path.name)
    return removed


def save_responsive(image, key, widths, output_dir, include_jpeg=False):
    output_dir = pathlib.Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    written_widths = available_widths(image, widths)
    for target_width in written_widths:
        target_height = round(image.height * target_width / image.width)
        resized = image if target_width == image.width else image.resize(
            (target_width, target_height), Image.Resampling.LANCZOS
        )
        resized.save(output_dir / f"{key}-{target_width}.avif", quality=65, speed=6)
        resized.save(output_dir / f"{key}-{target_width}.webp", quality=84, method=6)
        if include_jpeg:
            resized.save(
                output_dir / f"{key}-{target_width}.jpg",
                quality=90,
                optimize=True,
                progressive=True,
            )
    return written_widths


def source_record(source_path, source_commit, source_hash, metadata, image, crop, widths):
    return {
        "source": source_path,
        "source_commit": source_commit,
        "source_sha256": source_hash,
        "format": metadata["format"],
        "dimensions": metadata["dimensions"],
        "orientation": metadata["orientation"],
        "oriented_dimensions": metadata["oriented_dimensions"],
        "crop": list(crop) if crop else None,
        "delivery_dimensions": list(image.size),
        "variant_widths": list(widths),
    }


def optimize_photos(source_dir, output_dir):
    source_dir = pathlib.Path(source_dir)
    output_dir = pathlib.Path(output_dir)
    archive_path = source_dir / "brewing-editorial-photos.zip"

    override_images = {}
    for key, filename in sorted(SOURCE_OVERRIDES.items()):
        path = source_dir / filename
        if not path.is_file():
            raise FileNotFoundError(f"Required 30 Nov photo source is missing: {path}")
        contents = path.read_bytes()
        image, metadata = load_rgb(BytesIO(contents), path)
        override_images[key] = (image, metadata, sha256_bytes(contents), path)

    if not archive_path.is_file():
        raise FileNotFoundError(f"Required curated photo archive not found: {archive_path}")

    archive_hash = sha256_file(archive_path)
    fallback_images = {}
    try:
        with zipfile.ZipFile(archive_path) as bundle:
            archive_members = {}
            for member in sorted(bundle.namelist()):
                if pathlib.Path(member).suffix.lower() not in {".jpg", ".jpeg"}:
                    continue
                key = CURATED_MAP.get(pathlib.Path(member).stem)
                if key is None:
                    continue
                if key in archive_members:
                    raise ValueError(f"Duplicate curated photo source for {key}: {member}")
                archive_members[key] = member

            required_fallbacks = CURATED_KEYS - set(SOURCE_OVERRIDES)
            missing = sorted(required_fallbacks - archive_members.keys())
            if missing:
                raise FileNotFoundError(
                    "Curated photo archive is missing required keys: " + ", ".join(missing)
                )
            for key in sorted(required_fallbacks):
                member = archive_members[key]
                contents = bundle.read(member)
                image, metadata = load_rgb(BytesIO(contents), f"{archive_path}#{member}")
                fallback_images[key] = (
                    image,
                    metadata,
                    sha256_bytes(contents),
                    member,
                )
    except zipfile.BadZipFile as error:
        raise ValueError(f"Invalid curated photo archive: {archive_path}") from error

    output_dir.mkdir(parents=True, exist_ok=True)
    manifest = {
        "source_commit": SOURCE_COMMIT,
        "archive": {
            "path": "fotograflar-ham/brewing-editorial-photos.zip",
            "sha256": archive_hash,
        },
        "photos": {},
    }

    for file in sorted(source_dir.glob("*.jpg")) + sorted(source_dir.glob("*.png")):
        if file.stem in CURATED_KEYS:
            continue
        image, metadata = load_rgb(file, file)
        is_feature = file.stem.startswith("feature-")
        crop = feature_crop_bounds(*image.size, file.stem) if is_feature else None
        if crop:
            image = image.crop(crop)
        widths = FEATURE_WIDTHS if is_feature else WIDTHS
        written = save_responsive(image, file.stem, widths, output_dir)
        manifest["photos"][file.stem] = source_record(
            f"fotograflar-ham/{file.name}",
            None,
            sha256_file(file),
            metadata,
            image,
            crop,
            written,
        )

    for key in sorted(CURATED_KEYS):
        if key in override_images:
            image, metadata, source_hash, path = override_images[key]
            source_path = f"fotograflar-ham/{path.name}"
            source_commit = SOURCE_COMMIT
        else:
            image, metadata, source_hash, member = fallback_images[key]
            source_path = f"fotograflar-ham/brewing-editorial-photos.zip#{member}"
            source_commit = None

        crop = feature_crop_bounds(*image.size, key)
        image = image.crop(crop)
        written = save_responsive(
            image, key, CURATED_WIDTHS, output_dir, include_jpeg=True
        )
        if not written:
            raise ValueError(
                "Curated photo source is too small for the minimum 640 px width: "
                + source_path
            )
        pruned = prune_stale_variants(key, written, output_dir)
        manifest["photos"][key] = source_record(
            source_path, source_commit, source_hash, metadata, image, crop, written
        )
        print(f"curated {key} from {source_path}: {image.width}x{image.height}")
        if pruned:
            print(f"removed stale variants for {key}: {', '.join(pruned)}")

    manifest_path = output_dir / "manifest.json"
    manifest_path.write_text(
        json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    print("Photo optimisation complete.")


def main():
    if not features.check("avif"):
        raise RuntimeError(
            "Pillow AVIF encoder is unavailable; install a Pillow build with AVIF support."
        )
    optimize_photos(src, out)


if __name__ == "__main__":
    main()
