# AdPod Lab

A test bench for connected TV and OTT video ads. It serves pre-roll and mid-roll
ad pods to real players, breaks them on purpose, and measures what that does to
fill rate, timeouts and revenue.

- **Web player** on the Google IMA SDK, usable with a TV remote
- **Android TV app** on Media3 with the IMA extension
- **Mock ad server** with Google Ad Manager style tags, VAST, VMAP, direct deals and
  programmatic bidders. The web player also plays Google's public sample tags, or a tag
  from your own Ad Manager test network
- **Live HLS stream** with server-side ad insertion for each viewer, plus Google's
  DAI sample stream for comparison
- **Event log** in SQLite, or BigQuery with views for Looker Studio
- **[Guide to VAST errors](docs/vast-error-guide.md)** for publishers

## Run it

You need Node 22.13 or newer.

```bash
npm install
```

```bash
npm start
```

Open <http://localhost:8080>. The player loads the IMA SDK from Google, so it needs
an internet connection and no ad blocker.

To fill the dashboard at <http://localhost:8080/dashboard/>:

```bash
npm run experiment -- --db data/lab.db
```

## The experiment

Two settings profiles, compared on **simulated** traffic:

| | Baseline | Tuned |
|---|---|---|
| Video fill rate | 61.7% | 80.7% |
| Ad requests that timed out | 4.2% | 0.1% |
| Video revenue per 1,000 streams | $84.59 | $82.10 |

The demand is invented and calibrated to land near these fill rates. The useful part
is which settings matter, and that a better fill rate did not mean more revenue:
see [the experiment](docs/experiment.md).

## What is mocked

| Part | Status |
|---|---|
| IMA SDK, Google sample tags, Google DAI sample stream | Real |
| VAST, VMAP, HLS stitching, event pipeline | Real code, lab scale |
| Brands, clips, bidders, prices | Invented |
| Traffic behind the fill rate numbers | Simulated |
| BigQuery and Looker Studio | Code and instructions, you bring the project |

## Android TV

Open `apps/android-tv` in Android Studio, start the lab server, and run the app on
an Android TV emulator. For a real TV, start the server with `HOST=0.0.0.0` on a network you
trust, and build with `-PlabUrl=http://<your computer>:8080`.

## Develop

```bash
npm test
```

| Variable | Default | Use |
|---|---|---|
| `PORT` | `8080` | Server port |
| `HOST` | `127.0.0.1` | Set to `0.0.0.0` to allow other devices |
| `LAB_DB` | `data/lab.db` | SQLite file |
| `BQ_DATASET` | not set | `project.dataset` to also send events to BigQuery |

More: [architecture and decisions](docs/architecture.md),
[BigQuery and Looker Studio](docs/looker-studio.md).

The clips are drawn by `tools/media/make-media.swift`. The brands are fictional.

MIT license.
