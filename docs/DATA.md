# Scores and data sources

The current selectable release supports NFL, NBA, and college football. The app
reads public feeds through its server-side adapters. Missing provider data stays
unavailable: Scorebug does not make up clocks, possession, field position, or
player statistics.

| League | Reported information |
| --- | --- |
| NFL | Scores, period and clock, possession, timeouts, down and distance, field position, team/player stats, and plays when supplied |
| NBA | Scores, period and clock, timeouts, team/player stats, bonus and shot clock when reported, and plays when supplied |
| College football | ESPN-reported Division I FBS and FCS schedules, scores, football situation, available stats, and plays |

Coverage depends on what a provider returns for that event. Box scores and
play-by-play can be incomplete. A provider may update later than the client
polling interval. When all sources fail, Scorebug keeps the last confirmed data
and marks it delayed with the original timestamp.

## Providers and fallbacks

NFL scoreboard requests try ESPN's site and web API routes, ESPN's current-game
CDN response, theScore, and FOX. Details have ESPN route fallbacks and the
football core API where available. These sources are validated and reconciled
by team, date, and event identity before the result is shown.

NBA and college football use ESPN's site and web API routes. These are two
routes from the same provider, not independent data companies. Scorebug does
not claim an independent backup source for these leagues. When an upstream
response is cached, its original time is preserved and the UI marks it delayed.

College football uses ESPN's Division I group `90`, which includes FBS and FCS.
The scoreboard request uses `limit=300`; a previous validation found that a
larger requested limit could return fewer games. Favorite searches use the
provider's college team directory and search its cached results locally.

NFL fantasy points are derived from reported ESPN stats using full PPR and four
points per passing touchdown. The lineup is an alert feature, not a full fantasy
management product; custom league scoring and bonuses are not included. A play
alert appears only when the feed identifies the player and event details.

## API routes

All routes accept `GET` and `HEAD`. Active league IDs are `nfl`, `nba`, and
`cfb`; invalid or disabled leagues and mismatched event identities are rejected.
Dates use `YYYYMMDD`.

| Request | Returns |
| --- | --- |
| `/api/scoreboard?league=nfl` | Current NFL games |
| `/api/scoreboard?league=nba&date=20261208` | NBA games for a date |
| `/api/scoreboard?league=cfb` | College football games |
| `/api/game?league=nba&id=nba:401000001` | One NBA game's details |
| `/api/teams?league=nfl` | NFL teams for favorites |

Use an event ID from the scoreboard response. NFL retains provider IDs; other
leagues use league-scoped IDs such as `nba:` and `cfb:`.

## Provider references

- [ESPN NFL scoreboard](https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard)
- [ESPN NBA scoreboard](https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard)
- [ESPN Division I college football scoreboard](https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?limit=300&groups=90)
- [ESPN Division I football group](https://sports.core.api.espn.com/v2/sports/football/leagues/college-football/seasons/2026/types/2/groups/90)
- [NFL theScore public feed](https://api.thescore.com/nfl/events)
- [FOX Sports NFL scoreboard](https://api.foxsports.com/bifrost/v1/nfl/scoreboard/main)

The all-sports provider and renderer catalogs remain in the repository for
historical regression coverage. They are not active API or UI choices. Current
capabilities are defined by `public/release-capabilities.json` and enforced by
the client and server.
