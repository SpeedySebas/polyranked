# PolyRanked

PolyTrack player rankings, refreshed automatically on GitHub's servers and hosted on GitHub Pages.

- Website: https://speedysebas.github.io/polyranked/
- Update status and manual runs: https://github.com/SpeedySebas/polyranked/actions
- Machine-readable freshness: https://speedysebas.github.io/polyranked/status.json

The main publisher fetches fresh rankings **every five minutes**, at **:02, :07, :12, …, :57 (UTC)**. It prepares snapshots three minutes ahead of the website's **:00, :05, :10, …, :55** display updates. A freshness check skips duplicate builds when that release is already prepared or published. Source changes to `main` publish immediately. Manual and external workflow dispatches use the same preparation window and freshness checks as scheduled runs. GitHub can delay or skip scheduled runs; these are target times, not an exact-time guarantee. The external cron-job.org trigger uses a repository-scoped token with Actions write permission, stored only in that service. No personal computer, paid runner, or paid hosting plan is needed for ongoing operation. Keep this repository public to use the free public-repository runner and Pages plans.

## How it works

`build_site.py` fetches the top 1,000 raw entries from each of the 87 configured tracks and applies the existing ranking engine. It publishes a small HTML interface, an update manifest, and complete versioned ranking snapshots in `dist/`. Both `/` and `/methodology.html` serve the rankings. It does not publish Python source or internal files as website assets, and it does not commit generated datasets.

Scheduled builds carry forward the current released snapshot alongside the prepared next snapshot. Browsers download, verify, and parse the next data in the background, then update the display when the live countdown reaches zero. There is no reload or network request on that transition: searches, filters, pagination, and open player details are preserved. New visitors receive the most recent released snapshot. The last-updated label includes the data-generation date and time to the minute in UTC. Until the next data is downloaded, the timer labels its deadline as scheduled. If the next build is late or unavailable, the page keeps the existing data, displays the elapsed delay, and checks again every fifteen seconds. It applies late data automatically and never resets the timer as if an update succeeded. Connection failures are labeled as reconnecting.

All tracks and pages must be present, the ranking tests must pass, and the generated page must contain a complete fresh dataset before deployment. A failed run leaves the previous successful deployment online. API requests are limited to four concurrent requests and eight requests per second, with the engine's existing retry/backoff behavior. Public leaderboard reads do not require a PolyTrack account token.

When the upstream API repeats identical records across a page boundary, the fetcher removes the overlap and requests the remaining entries. Refill requests are bounded; incomplete results and conflicting duplicate accounts still stop publication.

After a successful deployment, the workflow commits one small ranking snapshot per UTC day in `history/`. This provides ranking history and ongoing repository activity for GitHub's 60-day scheduled-workflow inactivity rule. The workflow uses its automatically supplied `GITHUB_TOKEN`, which GitHub rotates per job; it does not depend on the setup token.

## Update the site

Public pages do not display diagnostic logs. Inspect cloud progress and failures in GitHub Actions.

- Ranking rules, alternate accounts, and bans: `power_rankings/power_ranking_system.py`.
- Track metadata: the two CSV files in `power_rankings/`.
- Website layout and client-side behavior: `site/template.html`.
- Countdown, prefetching, and release logic: `site/live-updates.js`.
- Update schedule: `.github/workflows/update_leaderboard.yml`.

Develop changes on `development` (or a feature branch), never directly on `main`. Build and test locally, then serve `dist/` on localhost for preview. Development branches do not deploy to Pages; the publication job only runs on `main`. After verification, merge the tested changes into `main` and push to publish. The public site continues its scheduled updates from the stable `main` branch while development is in progress. Development source branches are public, but the local preview is not a public website. To run on demand, open **Actions → Update and publish rankings → Run workflow**. GitHub Pages' publishing source must remain **GitHub Actions**.

## Run locally

Use Python 3.11, then run from this repository's directory:

```sh
python -m pip install -r requirements.txt
python -m unittest discover -s power_rankings -p 'test_*.py'
python -m unittest discover -s tests -p 'test_*.py'
node --test tests/live_updates.test.cjs
python build_site.py
python -m http.server 8000 --directory dist
```

Open http://localhost:8000. `site/template.html` has empty datasets by design; build and serve the entire `dist/` directory before viewing. The browser fetches `update.json` and the appropriate immutable snapshot; opening the HTML directly from disk is not supported.

The original standalone script is also included. The scheduled site uses the stricter build entry point above, without cache fallback or large research exports. See `power_rankings/METHODOLOGY.md` for the ranking methodology.

## Free-plan limits

GitHub Pages has a 1 GB site limit and a 100 GB/month soft bandwidth limit. Pages deployment artifacts are retained for only one day. If a run fails, inspect its Actions log; the public `status.json` records the last successful site's generation time and source revision.

## Automatic copy detection

Each build scans the raw top 30 on all 87 tracks before calculating rankings or
World Record versus field statistics. The statistics use the same cleaned top 30
entries as the leaderboard rankings, after manual and automatic exclusions,
[TAS] filtering, and alternate-account consolidation.
Ghost inputs are Base64/zlib decoded into exact button-toggle frames. Two runs
match when every control state is identical from frame zero through
`ceil(max(finish_frames_a, finish_frames_b) / 2)`, inclusive, or when a run demonstrates
high-confidence copy characteristics (at least 80% matching first-half toggles or at
least 75% overall matching toggles combined with a contiguous identical sequence of at
least 10 toggles in a single control channel). This covers exact prefix copies where
cheaters only alter the end of the run, as well as slightly modified copies that inject
micro-taps, tap jitter, or minor timing shifts (such as FlamBys17). A longer run whose
midpoint exceeds the shorter run's finish is not comparable. Finish frames come from the
API, not the last input change. Isolated tap spam cannot cause false positives because
high-similarity detection requires a significant contiguous block of identical inputs.

The API's exact UTC `time` determines the earlier original among directly matching
runs. Rank, recording ID, and local first-seen time are never used as chronology.
Equal or missing timestamps are reported without a new ban; known alts of the
same player are not treated as different authors. This identifies the earliest
available matching upload, not independent proof of who originally drove it.

A detected account is excluded by `userId` from **every track and all overall
rankings**, including the standalone ranking engine. The durable evidence ledger
is `history/automatic_blacklist.json`, committed after successful publication.
To override an automatic exclusion, add its user ID to `exempt_user_ids` in that
file; manual bans still apply. No changes are made to the game's leaderboard.

Previously scanned ghosts are cached in `cache/cheat_detection.json`
and restored in Actions. Missing ghosts are fetched in batches of up to ten,
at one request per second with a shared cooldown for rate-limit responses.
They remain references after leaving the current top 30; cache
eviction loses those references but does not remove durable bans. Detection
details, unresolved pairs, and unavailable recordings appear in
`cache/cheat_detection_report.json` and the Actions `copy-detection-report`
artifact, not the website. Failed fetches/decodes never create bans; existing
bans remain active. An unreadable durable ledger stops publication.

## Automatic recovery

Each trigger first runs an independent recovery job outside the Pages environment and publishing concurrency group. It force-cancels active main-branch runs of this workflow older than 20 minutes, rechecking their state first. Normal builds retain their 15-minute timeout. Only publishing is serialized. Recovery needs GitHub runners and a working trigger; it cannot repair a GitHub-wide outage. Recovery actions appear in the workflow logs.
