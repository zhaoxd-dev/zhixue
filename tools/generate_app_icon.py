#!/usr/bin/env python3
"""Generate Android app icons from an image file."""
import argparse
import os
from pathlib import Path
from PIL import Image

# Resolve base dir relative to this script (tools/ -> project root)
BASE_DIR = Path(__file__).parent.parent / "mobile" / "android" / "app" / "src" / "main" / "res"

# Android icon sizes: (folder, size_px)
SIZES = [
    ("mipmap-mdpi", 48),
    ("mipmap-hdpi", 72),
    ("mipmap-xhdpi", 96),
    ("mipmap-xxhdpi", 144),
    ("mipmap-xxxhdpi", 192),
]


def make_square(src: Image.Image, size: int) -> Image.Image:
    """Resize to square with center crop."""
    src = src.convert("RGBA")
    w, h = src.size
    # Center crop to 1:1
    if w != h:
        min_side = min(w, h)
        left = (w - min_side) // 2
        top = (h - min_side) // 2
        src = src.crop((left, top, left + min_side, top + min_side))
    return src.resize((size, size), Image.LANCZOS)


def make_round(src: Image.Image, size: int) -> Image.Image:
    """Create circular icon with transparent corners."""
    src = make_square(src, size)
    # Create circular mask
    mask = Image.new("L", (size, size), 0)
    from PIL import ImageDraw
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size, size), fill=255)

    result = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    result.paste(src, (0, 0), mask)
    return result


def main():
    parser = argparse.ArgumentParser(description="Generate Android app icons from an image.")
    parser.add_argument("image", nargs="?", default="sun.jpeg", help="Path to source image (default: sun.jpeg)")
    args = parser.parse_args()

    source = args.image
    if not os.path.exists(source):
        print(f"Error: '{source}' not found.")
        return

    img = Image.open(source)
    print(f"Loaded {source}: {img.size}")

    for folder, size in SIZES:
        out_dir = BASE_DIR / folder
        out_dir.mkdir(parents=True, exist_ok=True)

        # Square icon
        square = make_square(img, size)
        square_path = out_dir / "ic_launcher.png"
        square.save(square_path, "PNG")
        print(f"  -> {square_path}")

        # Round icon
        round_icon = make_round(img, size)
        round_path = out_dir / "ic_launcher_round.png"
        round_icon.save(round_path, "PNG")
        print(f"  -> {round_path}")

    print("\nDone! Icons generated. Rebuild the Android app to see changes.")
    print("  cd mobile && npm run android")


if __name__ == "__main__":
    main()
