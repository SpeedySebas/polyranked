"""Pack PolyTrack's own track maps into one picture for the website.

Run by hand when the track list changes:

    python tools/make_track_maps.py <folder with the game's main.bundle.js>

Writes site/assets/maps.png and site/assets/track-maps.js. The game itself is
not part of this repository. The maps belong to Kodub and each track's author.
"""
import argparse
import json
from pathlib import Path
import re
import sys

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from power_rankings.power_ranking_system import TrackRegistry  # noqa: E402

ATLAS_WIDTH = 640
GAP = 2


def find_track(bundle, name, track_id):
    """Read one track's map path, author and environment from the game code."""
    start = bundle.find(f'id:"{track_id}"')
    if start < 0:
        raise ValueError(f"{name}: not in this copy of the game")
    end = bundle.find('id:"', start + 5)
    entry = bundle[start:end if end > 0 else start + 1500]
    thumbnail = re.search(r'thumbnail:"([^"]+)"', entry)
    author = re.search(r'author:"([^"]+)"', entry)
    environment = re.search(r"\.(Summer|Winter|Desert)\b", entry)
    if not (thumbnail and author and environment):
        raise ValueError(f"{name}: map, author or environment is missing")
    return thumbnail[1], author[1], environment[1]


def pack(images):
    """Place maps in rows, tallest first. Returns the picture and each position."""
    places, x, y, row_height = {}, 0, 0, 0
    for name, image in sorted(images.items(), key=lambda item: (-item[1].height, item[0])):
        if x + image.width > ATLAS_WIDTH:
            x, y, row_height = 0, y + row_height + GAP, 0
        places[name] = (x, y, image.width, image.height)
        x += image.width + GAP
        row_height = max(row_height, image.height)
    atlas = Image.new("RGBA", (ATLAS_WIDTH, y + row_height), (0, 0, 0, 0))
    for name, (left, top, _, _) in places.items():
        atlas.paste(images[name], (left, top))
    return atlas, places


def save_small(atlas, path):
    """The maps use six flat colors, so a palette keeps the file tiny."""
    colors = sorted(color for _, color in atlas.getcolors(1 << 20) if color[3] == 255)
    if len(colors) > 255 or any(color[3] not in (0, 255) for _, color in atlas.getcolors(1 << 20)):
        raise ValueError("The maps no longer use a few flat colors; review this script")
    lookup = {color: index + 1 for index, color in enumerate(colors)}
    small = Image.new("P", atlas.size, 0)
    small.putpalette([0, 0, 0] + [channel for color in colors for channel in color[:3]])
    pixels = atlas.tobytes()
    small.putdata([lookup.get(tuple(pixels[i:i + 4]), 0) for i in range(0, len(pixels), 4)])
    small.save(path, optimize=True, transparency=0)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("game", type=Path, help="folder with the game's main.bundle.js")
    parser.add_argument("--out", type=Path, default=ROOT / "site" / "assets")
    options = parser.parse_args()

    bundle = (options.game / "main.bundle.js").read_text(encoding="utf-8", errors="ignore")
    images, details = {}, {}
    for name, track_id in TrackRegistry().all_tracks.items():
        thumbnail, author, environment = find_track(bundle, name, track_id)
        images[name] = Image.open(options.game / thumbnail).convert("RGBA")
        details[name] = (environment, author)

    atlas, places = pack(images)
    options.out.mkdir(parents=True, exist_ok=True)
    save_small(atlas, options.out / "maps.png")
    maps = {name: [*places[name], *details[name]] for name in images}
    (options.out / "track-maps.js").write_text(
        "// Made by tools/make_track_maps.py. Each track: x, y, width, height, environment, author.\n"
        f"const TRACK_MAPS_SIZE = {json.dumps(atlas.size)};\n"
        f"const TRACK_MAPS = {json.dumps(maps, ensure_ascii=False, separators=(',', ':'))};\n",
        encoding="utf-8", newline="\n",
    )
    size = (options.out / "maps.png").stat().st_size
    print(f"{len(images)} maps, {atlas.width}x{atlas.height}, {size / 1024:.1f} KB")


if __name__ == "__main__":
    main()
