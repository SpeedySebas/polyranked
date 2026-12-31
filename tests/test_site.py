import json
import math
import re
import tempfile
import unittest
from pathlib import Path

from build_site import ROOT, SCRAPE_AMOUNT, write_page
from power_rankings import power_ranking_system as engine

SITE = ROOT / "site"


def read(path):
    return (SITE / path).read_text(encoding="utf-8")


class PageShellTests(unittest.TestCase):
    def setUp(self):
        self.shell = read("template.html")

    def test_the_engine_can_find_every_data_line(self):
        lines = [
            "    const TRACK_DOMAINS = {};\n",
            "    const TRACK_SUBGENRES = {};\n",
            "    const TRACK_STYLES = {};\n",
            "    const TRACK_WEIGHTS_DATA = [];\n",
            "    // Embedded Player Dataset (0 Players)\n    const PLAYERS = [];\n",
        ]
        for line in lines:
            self.assertEqual(self.shell.count(line), 1, line)
        self.assertEqual(len(re.findall(r"^    const WORLD_RECORD_FIELD_DATA = \{.*\};$", self.shell, re.M)), 1)

    def test_live_updates_have_what_they_need(self):
        for name in ("footer-last-updated", "update-countdown", "loading-state"):
            self.assertEqual(self.shell.count(f'id="{name}"'), 1, name)
        self.assertRegex(self.shell, r"<body [^>]*data-live-loading")
        scripts = re.findall(r'<script src="([^"?]+)', self.shell)
        self.assertEqual(scripts[-1], "live-updates.js")
        self.assertIn("function applyRankingSnapshot(snapshot)", read("assets/site.js"))

    def test_old_links_still_open_a_page(self):
        pages = re.search(r"const PAGES = \{(.*?)\};", read("assets/site.js"), re.S).group(1)
        for name in ("rankings", "wr-vs-field", "track-difficulty", "methodology"):
            self.assertRegex(pages, rf"(^|[ ,'\"]){name}['\"]?:", name)

    def test_both_roads_are_there_to_switch_between(self):
        chosen = re.search(r"^const ROAD = '([\w-]+)';$", read("assets/site.js"), re.M).group(1)
        for name in (chosen, "road3d", "road-flat"):
            self.assertIn("export async function createRoad(", read(f"assets/{name}.js"))

    def test_flat_cars_get_the_same_daylight_as_3d_cars(self):
        lights = read("assets/car3d.js")
        sky = re.search(r"SKY = '#(\w{6})'", lights).group(1)
        strength, sun = (float(re.search(rf"{name} = ([\d.]+)", lights).group(1)) for name in ("STRENGTH", "SUN_HEIGHT"))
        flat = json.loads(re.search(r"DAYLIGHT = (\[[^\]]+\])", read("assets/rules.js")).group(1))
        for channel, light in enumerate(flat):
            real = (int(sky[channel * 2:channel * 2 + 2], 16) / 255 + sun) * strength / math.pi
            self.assertAlmostEqual(light, real, delta=0.01)

    def test_every_number_in_the_text_has_a_source(self):
        numbers = re.search(r"const numbers = \{(.*?)\n    \};", read("assets/how.js"), re.S).group(1)
        names = set(re.findall(r'data-n="(\w+)"', self.shell))
        self.assertGreater(len(names), 20)
        for name in names:
            self.assertRegex(numbers, rf"(^|[\s,]){name}[:,]", name)

    def test_built_page_has_every_file_it_asks_for(self):
        with tempfile.TemporaryDirectory() as folder:
            stage = Path(folder)
            index = write_page(stage)
            page = index.read_text(encoding="utf-8")
            self.assertEqual((stage / "methodology.html").read_bytes(), index.read_bytes())
            wanted = re.findall(r'(?:src|href)="((?:assets/|live-updates)[^"?#]+)', page)
            wanted += [f"assets/{path}" for path in re.findall(r"url\(([^)?]+)", (stage / "assets/site.css").read_text(encoding="utf-8"))]
            wanted += [path.split("/polyranked/")[1] for path in re.findall(r'content="(https://[^"]+\.png)"', page)]
            for script in (stage / "assets").glob("*.js"):
                if script.name != "three.module.min.js":
                    imports = re.findall(r"""(?:from|import\()\s*['"`]\./([^?'"`$]+)""", script.read_text(encoding="utf-8"))
                    wanted += [f"assets/{path}" for path in imports]
            self.assertGreater(len(wanted), 16)
            for path in wanted:
                self.assertTrue((stage / path).is_file(), path)
            for path in stage.rglob("*"):
                if path.suffix in (".html", ".css", ".js"):
                    self.assertNotRegex(path.read_text(encoding="utf-8"), "ASSET_VERSION|LIVE_CLIENT_VERSION", path.name)


class PageDataTests(unittest.TestCase):
    def test_every_track_has_a_map(self):
        maps = json.loads(re.search(r"const TRACK_MAPS = (\{.*\});", read("assets/track-maps.js")).group(1))
        roster = {**engine.MAIN_TRACKS, **engine.load_community_tracks()}
        missing = sorted(set(roster) - set(maps))
        self.assertFalse(missing, "Run python tools/make_track_maps.py <game folder> to add the missing maps")

    def test_page_and_engine_score_the_same_way(self):
        rules = json.loads(re.search(r"const RULES = (\{.*?\});", read("assets/rules.js"), re.S).group(1))
        mostly = rules.pop("mostlyShare")
        self.assertEqual(engine.classify_player(1, 1, mostly, 1 - mostly)[0], "Main Specialist")
        self.assertEqual(engine.classify_player(1, 1, mostly - 0.001, 1.001 - mostly)[0], "All Rounder")
        self.assertEqual(rules, {
            "listLength": SCRAPE_AMOUNT,
            "normalTrackPlayers": engine.SOF_BASE_POP,
            "weightSlope": engine.SOF_LOG_SLOPE,
            "weightMin": engine.OMEGA_MIN,
            "weightMax": engine.OMEGA_MAX,
            "positionDrop": engine.RANK_LOG_COEFF,
            "recordBonus": engine.WR_CROWN_MULTIPLIER,
            "best6Slots": engine.PQI_TOP_K,
            "best6Keep": engine.PQI_GAMMA,
            "best15Slots": engine.VDI_TOP_K,
            "best15Keep": engine.VDI_GAMMA,
            "average": engine.GSI_BASE,
            "spread": engine.GSI_SCALE,
            "best6Share": engine.GSI_WEIGHT_PQI,
            "best15Share": engine.GSI_WEIGHT_VDI,
            "minTracks": engine.ACTIVE_MIN_TRACKS_DEFAULT,
        })

    def test_methodology_formulas_match_the_engine(self):
        text = (ROOT / "power_rankings/METHODOLOGY.md").read_text(encoding="utf-8")
        def average(name, slots, keep):
            last = str(slots - 1).translate(str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹"))
            total = sum(keep ** slot for slot in range(slots))
            return rf"{name} += \(p1 \+ {keep:g} × p2 \+ {keep:g}² × p3 \+ … \+ {keep:g}{last} × p{slots}\) ÷ {total:.4f}"
        formulas = [
            rf"weight = 1 \+ {engine.SOF_LOG_SLOPE} × log10\(players ÷ {engine.SOF_BASE_POP:,.0f}\), kept between {engine.OMEGA_MIN} and {engine.OMEGA_MAX}",
            rf"points = weight × 100 ÷ \(1 \+ {engine.RANK_LOG_COEFF:g} × ln\(place\)\), then × {engine.WR_CROWN_MULTIPLIER} for first place",
            average("Best 6", engine.PQI_TOP_K, engine.PQI_GAMMA),
            average("Best 15", engine.VDI_TOP_K, engine.VDI_GAMMA),
            rf"rating = {engine.GSI_BASE:,.0f} \+ {engine.GSI_SCALE:.0f} × \({engine.GSI_WEIGHT_PQI:g} × z6 \+ {engine.GSI_WEIGHT_VDI:g} × z15\)",
            rf"players with {engine.ACTIVE_MIN_TRACKS_DEFAULT} or more tracks",
        ]
        for formula in formulas:
            self.assertRegex(text, formula)
        for place, points in re.findall(r"^\| ([\d,]+)(?:st|nd|rd|th) \| ([\d.]+) \|$", text, re.M):
            score = engine.calculate_smooth_track_score(int(place.replace(",", "")), 1.0)
            self.assertEqual(f"{score:.1f}", points, place)


if __name__ == "__main__":
    unittest.main()
