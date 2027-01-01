"""Extract authentic 3D models, livery patterns, and Draco decoder files from a local PolyTrack 0.6.3 app.asar.

    python tools/extract_polytrack_assets.py <path to PolyTrack app.asar>

Copies files verbatim into site/assets/ without generating or modifying any geometry.
The models and patterns belong to Kodub.
"""
import argparse
import json
from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parent.parent
MODELS = (
    "models/car.glb",
    "models/road.glb",
    "models/road_wide.glb",
    "models/pillar.glb",
)
DRACO = (
    "lib/draco/draco_decoder.wasm",
    "lib/draco/draco_wasm_wrapper.js",
)
PATTERNS = (
    "images/pattern_stripe.svg",
    "images/pattern_stripe2.svg",
    "images/pattern_stripe3.svg",
    "images/pattern_double_stripe.svg",
    "images/pattern_edge.svg",
    "images/pattern_half.svg",
    "images/pattern_arrow.svg",
    "images/pattern_circle.svg",
    "images/pattern_horseshoe.svg",
    "images/pattern_needle.svg",
    "images/pattern_triangle.svg",
    "images/pattern_diamonds.svg",
    "images/pattern_zigzag.svg",
    "images/pattern_circles.svg",
    "images/pattern_gradient.svg",
    "images/pattern_outline.svg",
)


def read_asar_index(asar_path):
    with open(asar_path, "rb") as handle:
        _, header_size, _, json_size = struct.unpack("<IIII", handle.read(16))
        data_start = 8 + header_size
        header = json.loads(handle.read(json_size).decode("utf-8"))
    return data_start, header


def read_entry(asar_path, data_start, header, entry_path):
    node = header
    for part in entry_path.split("/"):
        node = node["files"][part]
    with open(asar_path, "rb") as handle:
        handle.seek(data_start + int(node["offset"]))
        data = handle.read(node["size"])
    if len(data) != node["size"]:
        raise IOError(f"Short read for {entry_path}")
    return data


def write_file(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("asar", type=Path, help="path to PolyTrack 0.6.3 resources/app.asar")
    parser.add_argument("--out", type=Path, default=ROOT / "site" / "assets")
    options = parser.parse_args()

    data_start, header = read_asar_index(options.asar)
    count = 0
    for entry in MODELS:
        write_file(options.out / entry, read_entry(options.asar, data_start, header, entry))
        count += 1
    for entry in DRACO:
        target = options.out / "draco" / Path(entry).name
        write_file(target, read_entry(options.asar, data_start, header, entry))
        count += 1
    for entry in PATTERNS:
        target = options.out / "patterns" / Path(entry).name
        write_file(target, read_entry(options.asar, data_start, header, entry))
        count += 1
    print(f"Extracted {count} authentic PolyTrack files into {options.out}")


if __name__ == "__main__":
    main()
