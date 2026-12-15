# OFFROAD VOTE TRACKER — score data integration

## Scoring
The dashboard uses the published TBO Awards 2026 audience-vote weighting:
- Website share: 50%
- LINE TODAY share: 50%
- Combined score = (websitePercent × 0.5) + (linePercent × 0.5)

Each channel's candidate percentages must total 100% (±0.1 rounding tolerance). The dashboard ranks by the combined percentage.

## Data ingestion status
No verified public API/feed for the two voting sources has been configured in this project. The app therefore does **not** scrape undocumented endpoints or pretend to have live results. Until an official/public machine-readable feed is confirmed, an administrator must enter verified percentages through the protected endpoint below.

## Configure the protected manual fallback
Set `ADMIN_API_KEY` as a secret environment variable in the hosting service. Do not put this key in browser JavaScript or commit it to Git.

POST `/api/admin/scores` with header `Authorization: Bearer YOUR_ADMIN_API_KEY` and JSON:

```json
{
  "candidates": [
    { "name": "OFFROAD KTP", "websitePercent": 20.5, "linePercent": 25.2 },
    { "name": "Candidate B", "websitePercent": 79.5, "linePercent": 74.8 }
  ],
  "sources": {
    "website": "https://tboawardsvote.com/vote?type=Series&category=voting.series.7",
    "lineToday": "https://today.line.me/th/v3/poll/1Dz..."
  }
}
```

The example percentages above are **illustrative only** and must never be submitted as real results. Replace them with verified figures from the source pages.

## Important hosting note
The current app has no database dependency. The latest snapshot and server-side audit entries are held in process memory and will reset when the server restarts/redeploys. Browser history is stored locally per visitor. Add a persistent database before relying on long-term central history.

## Test
`npm start` then:
- `GET /api/status`
- `GET /api/scores` (should show waiting_for_source before a verified submission)
- POST a test payload to `/api/admin/scores` with a test key in a local environment only.
