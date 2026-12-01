"""Regression coverage for identical overlaps in live API pagination."""
import asyncio
import unittest
from unittest.mock import AsyncMock, MagicMock, patch
from urllib.parse import parse_qs, urlparse

from build_site import validate_leaderboards
from power_rankings.power_ranking_system import fetch_leaderboard_page


class PaginationTests(unittest.IsolatedAsyncioTestCase):
    async def fetch(self, pages, amount=1000):
        responses = []
        for page in pages:
            response = MagicMock(status=200)
            response.json = AsyncMock(return_value={'entries': page, 'total': 5000})
            context = MagicMock()
            context.__aenter__ = AsyncMock(return_value=response)
            responses.append(context)
        session = MagicMock()
        session.get.side_effect = responses
        context = MagicMock()
        context.__aenter__ = AsyncMock(return_value=session)
        with patch('power_rankings.power_ranking_system.aiohttp.ClientSession', return_value=context):
            _, entries, total = await fetch_leaderboard_page(
                'A', 'track', amount, MagicMock(acquire=AsyncMock()), asyncio.Semaphore(1))
        queries = [parse_qs(urlparse(call.args[0]).query) for call in session.get.call_args_list]
        return entries, total, queries

    def entries(self, start, stop):
        return [{'userId': str(i), 'id': i, 'frames': 100 + i} for i in range(start, stop)]

    async def test_overlap_is_refilled_to_complete_unique_top_thousand(self):
        entries, total, queries = await self.fetch([
            self.entries(0, 500), self.entries(499, 999), self.entries(999, 1000)])
        self.assertEqual(entries, self.entries(0, 1000))
        self.assertEqual([(q['skip'][0], q['amount'][0]) for q in queries],
                         [('0', '500'), ('500', '500'), ('1000', '1')])
        validate_leaderboards({'A': 'track'}, {'A': entries}, {'A': total})

    async def test_normal_pagination_needs_no_refill(self):
        entries, _, queries = await self.fetch([self.entries(0, 500), self.entries(500, 1000)])
        self.assertEqual(entries, self.entries(0, 1000))
        self.assertEqual(len(queries), 2)

    async def test_conflicting_duplicate_still_rejected(self):
        changed = dict(self.entries(499, 500)[0], frames=9999)
        entries, total, _ = await self.fetch([self.entries(0, 500), [changed] + self.entries(500, 999)])
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            validate_leaderboards({'A': 'track'}, {'A': entries}, {'A': total})

    async def test_repeated_entire_page_stops_and_fails_completeness(self):
        entries, total, queries = await self.fetch([self.entries(0, 500)] * 2)
        self.assertEqual(len(queries), 2)
        with self.assertRaisesRegex(ValueError, '500 of 1000'):
            validate_leaderboards({'A': 'track'}, {'A': entries}, {'A': total})

    async def test_short_refill_still_rejected(self):
        entries, total, _ = await self.fetch([
            self.entries(0, 500), self.entries(499, 999), []])
        with self.assertRaisesRegex(ValueError, '999 of 1000'):
            validate_leaderboards({'A': 'track'}, {'A': entries}, {'A': total})
