"""Fetch complete live leaderboards and build the static site for GitHub Pages."""
import argparse
import asyncio
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import tempfile
import urllib.request
from publication_schedule import scheduled_release_time
from power_rankings.cheat_detection import scan_leaderboards
from power_rankings.track_record_field import build_world_record_field_data

from power_rankings.power_ranking_system import (
    PowerRankingSystem,
    fetch_all_leaderboards,
    update_methodology_html,
)

ROOT = Path(__file__).resolve().parent
SCRAPE_AMOUNT = 1000
SITE_URL = "https://speedysebas.github.io/polyranked/"
DATA_NAMES = ("PLAYERS", "TRACK_WEIGHTS_DATA", "TRACK_DOMAINS", "TRACK_SUBGENRES", "TRACK_STYLES", "WORLD_RECORD_FIELD_DATA")


def iso_time(value):
    return value.isoformat(timespec="seconds").replace("+00:00", "Z")


def report_progress(message, level="notice"):
    message = iso_time(datetime.now(timezone.utc)) + " " + str(message)
    print(message, flush=True)
    if os.environ.get("GITHUB_ACTIONS") == "true":
        escaped = message.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
        print(f"::{level} title=Ranking publisher::{escaped}", flush=True)


def retain_current_snapshot(stage, now):
    """Carry the currently visible snapshot forward while the next one is staged."""
    def download(path):
        request = urllib.request.Request(SITE_URL + path, headers={"User-Agent": "PolyRanked-Updater", "Cache-Control": "no-cache"})
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read()
    manifest = json.loads(download("update.json?build=" + str(int(now.timestamp()))))
    eligible = [item for item in manifest["snapshots"] if datetime.fromisoformat(item["release_at"].replace("Z", "+00:00")) <= now]
    if not eligible:
        raise ValueError("No current snapshot is available to serve before the next release")
    current = max(eligible, key=lambda item: item["generated_at"])
    if not re.fullmatch(r"snapshots/[a-f0-9]{64}\.json", current["url"]):
        raise ValueError("Invalid previous snapshot URL")
    data = download(current["url"])
    if hashlib.sha256(data).hexdigest() != current["sha256"]:
        raise ValueError("Previous snapshot failed its integrity check")
    (stage / current["url"]).write_bytes(data)
    return current


def validate_leaderboards(expected_tracks, leaderboards, totals, amount=SCRAPE_AMOUNT):
    """Refuse missing tracks, exhausted retries, and incomplete pagination."""
    if set(leaderboards) != set(expected_tracks):
        raise ValueError("The fetched track list does not match the configured tracks")
    for name in expected_tracks:
        total = totals.get(name)
        entries = leaderboards[name]
        if not isinstance(total, int) or total <= 0:
            raise ValueError(f"{name}: missing or invalid participant count")
        expected_count = min(amount, total)
        if len(entries) != expected_count:
            raise ValueError(f"{name}: received {len(entries)} of {expected_count} expected entries")
        if any(not isinstance(entry, dict) or not entry.get("userId") or not isinstance(entry.get("frames"), int) or entry["frames"] <= 0 for entry in entries):
            raise ValueError(f"{name}: malformed leaderboard entry")
        if len({entry["userId"] for entry in entries}) != len(entries):
            raise ValueError(f"{name}: duplicate accounts across leaderboard pages; retry a fresh snapshot")


async def fetch_complete_leaderboards(tracks, attempts=3):
    """Retry inconsistent tracks without discarding valid tracks or relaxing checks."""
    pending = dict(tracks)
    leaderboards, totals = {}, {}
    for attempt in range(attempts):
        report_progress(f"Fetch attempt {attempt + 1}/{attempts}: requesting up to 1,000 entries for each of {len(pending)} tracks (4 concurrent requests, 8 requests/second).")
        fetched, counts = await fetch_all_leaderboards(
            pending, amount=SCRAPE_AMOUNT, rate_limit=8.0, max_concurrency=4
        )
        leaderboards.update(fetched)
        totals.update(counts)
        retry = {}
        for name, track_id in pending.items():
            try:
                validate_leaderboards({name: track_id}, {name: fetched[name]} if name in fetched else {}, counts)
            except ValueError as error:
                report_progress(f"Attempt {attempt + 1}/{attempts}: {error}", "warning")
                retry[name] = track_id
        if not retry:
            validate_leaderboards(tracks, leaderboards, totals)
            report_progress(f"All {len(tracks)} tracks validated; {sum(map(len, leaderboards.values())):,} entries received.")
            return leaderboards, totals
        pending = retry
        if attempt + 1 < attempts:
            report_progress(f"Waiting {5 * (attempt + 1)} seconds before retrying {len(pending)} inconsistent tracks.")
            await asyncio.sleep(5 * (attempt + 1))
    validate_leaderboards(tracks, leaderboards, totals)
    raise ValueError("Could not obtain a complete fresh snapshot")


def embedded_json(html, name):
    match = re.search(r"const " + re.escape(name) + r" = (.*?);\s*\n", html)
    if not match:
        raise ValueError(f"The HTML template is missing {name}")
    return json.loads(match.group(1))


def replace_embedded_json(html, name, data):
    """Replace a one-line JSON dataset in the generated HTML template."""
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    pattern = r"(const " + re.escape(name) + r" = ).*?(;\s*\n)"
    html, count = re.subn(pattern, lambda match: match.group(1) + encoded + match.group(2), html, count=1)
    if count != 1:
        raise ValueError(f"The HTML template is missing {name}")
    return html


def refresh_discipline_counts(html, totals):
    for domain in ("Fullspeed", "Technical"):
        count = totals[domain]
        html = re.sub(r"(" + domain + r"(?: Discipline)? \()\d+(\s*[Tt]racks)?\)", lambda match: f"{match[1]}{count}{match[2] or ''})", html)
        html = re.sub(r"\d+ " + domain + r"(?= \+| \()", f"{count} {domain}", html)
    return html


def validate_html(html, report, world_record_field_data=None):
    players = embedded_json(html, "PLAYERS")
    weights = embedded_json(html, "TRACK_WEIGHTS_DATA")
    if not players or len(players) != len(report["players"]):
        raise ValueError("The generated HTML does not contain the complete player dataset")
    if len(weights) != report["metadata"]["total_tracks"]:
        raise ValueError("The generated HTML does not contain all track weights")
    if report["metadata"]["generated_at"] not in html:
        raise ValueError("The generated HTML is missing the fresh update timestamp")
    if players[0]["u"] != report["players"][0]["username"]:
        raise ValueError("The generated HTML contains a stale ranking")
    embedded_field_stats = embedded_json(html, "WORLD_RECORD_FIELD_DATA")
    if world_record_field_data is not None and embedded_field_stats != world_record_field_data:
        raise ValueError("The generated HTML does not contain the fresh World Record versus field statistics")
    if len(embedded_field_stats["main_tracks"]) + len(embedded_field_stats["community_tracks"]) != report["metadata"]["total_tracks"]:
        raise ValueError("The World Record versus field statistics do not cover every configured track")
    if {item["track"] for item in embedded_field_stats["main_tracks"]} != {item["track"] for item in embedded_field_stats["main_tracks_tas"]}:
        raise ValueError("The TAS rankings do not cover every campaign track")
    if {item["track"] for item in embedded_field_stats["community_tracks"]} != {item["track"] for item in embedded_field_stats["community_tracks_tas"]}:
        raise ValueError("The TAS rankings do not cover every community track")


def save_daily_summary(source, history_dir):
    """Keep one small genuine ranking snapshot per UTC day."""
    summary = json.loads(Path(source).read_text(encoding="utf-8"))
    date = datetime.fromisoformat(summary["generated_at"].replace("Z", "+00:00")).date().isoformat()
    history_dir = Path(history_dir)
    history_dir.mkdir(parents=True, exist_ok=True)
    target = history_dir / f"{date}.json"
    if target.exists():
        return False
    target.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return True


def write_page(stage):
    """Write the page and its files. Rankings live in separate snapshots, so this needs no fetch."""
    site = ROOT / "site"
    client = (site / "live-updates.js").read_bytes()
    assets = sorted(path for path in (site / "assets").rglob("*") if path.is_file())
    version = hashlib.sha256(b"".join(path.read_bytes() for path in assets)).hexdigest()[:16]
    for path in assets:
        data = path.read_bytes()
        if path.suffix in (".css", ".js"):
            data = data.replace(b"ASSET_VERSION", version.encode())
        target = stage / path.relative_to(site)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    shell = (site / "template.html").read_text(encoding="utf-8")
    shell = shell.replace("LIVE_CLIENT_VERSION", hashlib.sha256(client).hexdigest()[:16]).replace("ASSET_VERSION", version)
    index = stage / "index.html"
    index.write_text(shell, encoding="utf-8")
    shutil.copyfile(index, stage / "methodology.html")
    (stage / "live-updates.js").write_bytes(client)
    (stage / ".nojekyll").touch()
    return index


def refresh_page():
    """Update the page in dist/ and keep the rankings already there. For local design work."""
    destination = ROOT / "dist"
    if not (destination / "update.json").exists():
        raise FileNotFoundError("dist/ has no rankings yet; run python build_site.py once first")
    write_page(destination)
    report_progress("Page files refreshed in dist/. Rankings were not fetched again.")


async def build():
    started_at = datetime.now(timezone.utc)
    system = PowerRankingSystem()
    if len(system.registry.main_tracks) != 17 or len(system.registry.community_tracks) != 70:
        raise ValueError("Track metadata is missing or has changed; review the configured 87-track roster")
    report_progress(f"Build started: fetching fresh data for {len(system.registry.all_tracks)} tracks.")
    # No disk-cache fallback: failed fetches must never appear as a fresh update.
    leaderboards, totals = await fetch_complete_leaderboards(system.registry.all_tracks)
    report_progress("Checking top-30 ghost recordings for copied runs.")
    automatic_bans, detection = await scan_leaderboards(
        leaderboards, system.registry.all_tracks,
        ROOT / 'history' / 'automatic_blacklist.json',
        ROOT / 'cache' / 'cheat_detection.json',
        ROOT / 'cache' / 'cheat_detection_report.json',
        system.alt_mappings,
        progress=report_progress,
    )
    system.blacklisted_players = set(system.blacklisted_players) | automatic_bans
    report_progress(f"Copy detection: {len(automatic_bans)} excluded accounts; {detection['findings']} matches, {detection['unresolved']} unresolved pairs, {detection['unavailable']} unavailable recordings.")
    system.registry.set_track_totals(totals)
    cleaned_leaderboards = system.clean_leaderboards(leaderboards)
    world_record_field_data = build_world_record_field_data(
        cleaned_leaderboards, system.registry.main_tracks, system.registry.community_tracks
    )
    report_progress("Calculating player ratings and track weights.")
    report = system.compute_all_rankings(
        leaderboards, track_totals=totals, cleaned_leaderboards=cleaned_leaderboards
    )
    if not report["players"]:
        raise ValueError("The ranking calculation produced no players")

    with tempfile.TemporaryDirectory(prefix="polyranked-build-") as staging:
        stage = Path(staging)
        index = stage / "index.html"
        index.write_bytes((ROOT / "site" / "template.html").read_bytes())
        if not update_methodology_html(report, html_path=str(index), index_path=str(index)):
            raise ValueError("The HTML update failed; deployment cancelled")
        html = refresh_discipline_counts(index.read_text(encoding="utf-8"), report["metadata"]["discipline_totals"])
        html = replace_embedded_json(html, "WORLD_RECORD_FIELD_DATA", world_record_field_data)
        validate_html(html, report, world_record_field_data)
        report_progress(f"Rankings calculated and validated for {len(report['players']):,} players. Preparing website files.")
        generated_at = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
        release_at = scheduled_release_time(started_at) if os.environ.get("GITHUB_EVENT_NAME") in ("schedule", "workflow_dispatch") else datetime.now(timezone.utc)
        payload = {
            "generated_at": generated_at,
            "datasets": {name: embedded_json(html, name) for name in DATA_NAMES},
            "discipline_totals": report["metadata"]["discipline_totals"],
        }
        snapshot_bytes = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
        digest = hashlib.sha256(snapshot_bytes).hexdigest()
        snapshot = {"version": digest, "sha256": digest, "url": f"snapshots/{digest}.json", "generated_at": generated_at, "release_at": iso_time(release_at)}
        (stage / "snapshots").mkdir()
        (stage / snapshot["url"]).write_bytes(snapshot_bytes)
        snapshots = []
        if release_at > datetime.now(timezone.utc):
            report_progress("Downloading the currently displayed snapshot to retain it until the next release.")
            snapshots.append(retain_current_snapshot(stage, datetime.now(timezone.utc)))
        snapshots.append(snapshot)
        (stage / "update.json").write_text(json.dumps({"schema": 1, "snapshots": snapshots}, separators=(",", ":")) + "\n", encoding="utf-8")

        # Ship a small page shell; the browser chooses the correct released snapshot.
        index = write_page(stage)
        summary = {
            "generated_at": generated_at,
            "release_at": iso_time(release_at),
            "snapshot": snapshot["url"],
            "source_commit": os.environ.get("GITHUB_SHA", "local"),
            "tracks": len(leaderboards),
            "entries": sum(map(len, leaderboards.values())),
            "players": len(report["players"]),
            "index_sha256": hashlib.sha256(index.read_bytes()).hexdigest(),
            "top_20": [{"rank": player["gsi_rank"], "player": player["username"], "gsi": round(player["gsi"], 1)} for player in report["players"][:20]],
        }
        (stage / "status.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        destination = ROOT / "dist"
        destination.mkdir(exist_ok=True)
        shutil.copytree(stage, destination, dirs_exist_ok=True)
    report_progress(f"Website ready: {summary['players']:,} players, {summary['tracks']} tracks. Generated {generated_at}; release {iso_time(release_at)}. Upload and deployment follow.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--page-only", action="store_true", help="refresh the page in dist/ without fetching rankings")
    options = parser.parse_args()
    try:
        if options.page_only:
            refresh_page()
        else:
            asyncio.run(build())
    except Exception as error:
        report_progress(f"Build failed: {type(error).__name__}: {error}", "error")
        raise
