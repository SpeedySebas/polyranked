import json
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

    def test_built_page_has_every_file_it_asks_for(self):
        with tempfile.TemporaryDirectory() as folder:
            stage = Path(folder)
            index = write_page(stage)
            page = index.read_text(encoding="utf-8")
            self.assertEqual((stage / "methodology.html").read_bytes(), index.read_bytes())
            wanted = re.findall(r'(?:src|href)="((?:assets/|live-updates)[^"?#]+)', page)
            wanted += [f"assets/{path}" for path in re.findall(r"url\(([^)?]+)", (stage / "assets/site.css").read_text(encoding="utf-8"))]
            wanted += [path.split("/polyranked/")[1] for path in re.findall(r'content="(https://[^"]+\.png)"', page)]
            self.assertGreater(len(wanted), 8)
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


if __name__ == "__main__":
    unittest.main()
