# How the ratings work

The [How it works page](https://speedysebas.github.io/polyranked/#how-it-works) explains this with live numbers and a few things to drag around. This file has the same rules written out, for anyone reading the code in [`power_ranking_system.py`](power_ranking_system.py).

## Whose times count

Each update reads the top 1,000 times on 17 official tracks and 70 community tracks. Before anyone gets a place, `process_raw_leaderboard` does three things:

1. It drops names that start with [TAS].
2. It drops banned accounts. Those are the ones listed in `BLACKLISTED_PLAYERS`, plus any account caught uploading a copy of someone else's ghost. The [README](../README.md#automatic-copy-detection) explains how copies are found.
3. It merges the alts listed in `ALT_MAPPINGS` into one person and keeps their fastest time.

Everyone left is numbered again from 1, so a place here can be higher than the one the game shows.

## Points on one track

```
weight = 1 + 0.18 × log10(players ÷ 100,000), kept between 0.65 and 1.85
points = weight × 100 ÷ (1 + 0.6 × ln(place)), then × 1.25 for first place
```

`players` is everyone on the track's leaderboard, including the people below the top 1,000. A track with ten times as many players has 0.18 more weight.

On a track with 100,000 players the weight is exactly 1, which gives these points:

| Place | Points |
|:---|---:|
| 1st | 125.0 |
| 2nd | 70.6 |
| 3rd | 60.3 |
| 5th | 50.9 |
| 10th | 42.0 |
| 100th | 26.6 |
| 1,000th | 19.4 |

## Best 6 and Best 15

Sort your points from high to low and call them p1, p2, p3 and so on.

```
Best 6  = (p1 + 0.85 × p2 + 0.85² × p3 + … + 0.85⁵ × p6) ÷ 4.1523
Best 15 = (p1 + 0.9 × p2 + 0.9² × p3 + … + 0.9¹⁴ × p15) ÷ 7.9411
```

The number at the end is the sum of all the multipliers, which makes the result an average. It stays the same if you have fewer tracks, so empty slots count as zero. Your best track makes up 24% of Best 6, and your top two make up 45%.

## Rating

```
rating = 1,000 + 200 × (0.7 × z6 + 0.3 × z15)
```

z6 is how many standard deviations your Best 6 is above the average of players with 5 or more tracks. z15 is the same for Best 15. A rating of 1,000 is that group's average. Players with fewer tracks are rated the same way, but they don't move the average.

Fullspeed and Technical ratings repeat all of this using only their own tracks, and compare you with players who have 5 or more tracks of that kind. `TrackTypes - Sheet1.csv` says which track is which.

## Other numbers on the site

"Mostly official tracks" means at least 70% of a player's points come from official tracks. "Mostly community tracks" is the same for community tracks. Everyone else is "a mix of both".

"Biggest lead" on the Tracks page is how far a record is ahead of the average of the track's top 30 times, counted in standard deviations. That part lives in `track_record_field.py`.

## What it gets wrong

It only sees places. Winning by a thousandth of a second and winning by two seconds are worth the same.

More players doesn't always mean a harder track. Weighting tracks by the skill level of the players on them didn't work as well as counting players either, likely because track weights and ratings feed into each other and a small group of top players grinding a niche track can throw both off.

Alts nobody has reported show up as separate people. Two strangers who share a listed name count as one.

## Old names

The code still uses the names from the old version of the site. Rating is GSI, Best 6 is PQI and Best 15 is VDI.
