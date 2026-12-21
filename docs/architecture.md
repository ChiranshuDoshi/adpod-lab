# Architecture

```mermaid
flowchart LR
  subgraph Players
    Web[Web player<br>IMA HTML5 and IMA DAI]
    TV[Android TV<br>Media3 and IMA]
  end
  subgraph Lab server
    Ads[Ad server<br>VAST, VMAP, faults]
    Live[Live stitcher<br>HLS per viewer]
    Collect[Event collector]
  end
  Engine[Decision engine<br>pods, auction, demand]
  Sim[Simulator]
  SQLite[(SQLite)]
  BQ[(BigQuery)]
  Google[Google sample tags<br>or your own network]

  Web & TV --> Ads & Live
  Web & TV -.-> Google
  Web & TV -- events --> Collect
  Ads & Live & Sim --> Engine
  Sim --> SQLite
  Collect --> SQLite --> Dash[Local dashboard]
  Collect -- optional --> BQ --> Looker[Looker Studio]
```

## Where things live

| Path | Role |
|---|---|
| `packages/vast` | Build and parse VAST and VMAP, error code catalogue. No dependencies, runs in Node and browsers |
| `packages/decision` | Mock demand, settings profiles, pod decisions. Pure functions with seeded randomness |
| `packages/stitcher` | Live HLS playlists as a function of the clock |
| `packages/telemetry` | Event validation, SQLite store, BigQuery sink, report queries |
| `services/lab-server` | HTTP around the packages |
| `apps/web-player`, `apps/android-tv`, `apps/dashboard` | The user-facing parts |
| `warehouse` | Table schema, views and setup for BigQuery |
| `tools` | Simulator and test clip generator |

## Decisions

**Players report the events, not the ad server.** Only the player knows whether an
ad was seen, and it works the same with Google's ad server, which we cannot
instrument. The beacons inside the lab's VAST are stored separately, to compare.

**An empty break still counts.** The IMA SDK stays silent when a break has no ads.
Counting only what it reports would make fill rate look better than it is. The
players therefore count a break when the playhead reaches it. For ad servers that
do not say how many slots they tried to fill, the number of returned ads is used,
so fill rate for Google tags means little.

**One set of SQL.** The views use only what BigQuery and SQLite have in common. The
tests run the text that BigQuery gets, without a cloud account. The price is
giving up functions such as `APPROX_QUANTILES`.

**Live is a pure function of time.** There is no encoder process and no state to
restore. Each viewer's session only remembers which ads were decided per break,
which also keeps `EXT-X-DISCONTINUITY-SEQUENCE` exact.

**Two kinds of dynamic ad insertion.** The lab's own stitcher shows how it works and
can be broken on purpose. Google's DAI sample stream shows the managed version.

**The web player downloads the lab's ad response itself.** It passes the text to IMA.
That gives an exact response time and our own deadline. It is also necessary:
IMA loads tags from an https frame, which browsers do not let reach a plain http
server on localhost.

**Few dependencies.** `hls.js` for the browser and the BigQuery client, which is
loaded only when it is switched on. The rest is Node's standard library.

## Known limits

- The lab server has no login. It listens on localhost unless you change `HOST`.
- Live sessions are kept in memory, so a restart ends them.
- The test clips have no sound.
- Wrapper tracking URLs are not merged when the web player follows lab wrappers.
