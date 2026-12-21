# The pod and timeout experiment

**The numbers on this page come from simulated traffic.** The demand is invented,
and its bid rates and latencies were calibrated so that the baseline fills about
62% of slots and the tuned profile about 81%. Read this as a study of how the
settings interact, not as a result from real viewers.

What is real: the ad decision code. The simulator calls the same function as the
HTTP ad server and the live stitcher.

## What changed

| Setting | Baseline | Tuned |
|---|---|---|
| Player timeout | 1.5 s | 4 s |
| Bidder timeout | 250 ms | 600 ms |
| Pre-roll slots | 2 | 1 |
| Mid-roll slots | 4 | 3 |
| Live break (30 s) | 2 slots, 15 s or 30 s ads | 2 slots, 15 s ads only |
| Longest wrapper chain | 3 | 2 |
| Fallback ads per slot | 0 | 1 |
| No repeats within a pod | by category | by advertiser |

## Result

6,000 sessions per profile, seed 1, `npm run experiment`:

| | Baseline | Tuned |
|---|---|---|
| Video fill rate | 61.7% | 80.7% |
| Ad requests that timed out | 4.2% | 0.1% |
| Video revenue per 1,000 streams | $84.59 | $82.10 |
| Display revenue per 1,000 streams | $2.21 | $2.22 |

Seeds 2 and 3 give 60.7% to 80.2%, and 60.8% to 80.8%.

## Which setting did the work

`npm run experiment -- --ablation` changes one group of settings at a time:

| Settings | Fill rate | Video revenue per 1,000 streams |
|---|---|---|
| Baseline | 61.7% | $84.59 |
| Pods and separation only | 68.2% | $66.73 |
| Timeouts only | 73.9% | $103.82 |
| Fallback only | 62.0% | $85.34 |
| Pods and timeouts | 83.5% | $82.52 |
| Tuned (all, with shorter wrapper chains) | 80.7% | $82.10 |

Three things stand out:

1. **Timeouts matter most.** Waiting longer for bidders adds 12 points of fill and
   raises revenue by 23%.
2. **Fill rate can flatter you.** Smaller pods raise fill because fewer slots are
   requested. Alone, that change costs a fifth of the revenue. The tuned profile
   fills far more of its slots, shows about 5% fewer ads and earns about 3% less
   than the baseline. That may be a fair price for shorter breaks, but it is a price.
3. **Refusing long wrapper chains costs fill here.** It removes one bidder
   completely. In exchange it avoids the bidder with the most errors.

If revenue were the only goal, the simulation says to change the timeouts and
leave the pods alone.

## What the simulation leaves out

- Viewers do not leave because of long breaks, so the gain from shorter pods is
  missing from the revenue column.
- Waiting longer for ads has no cost here. On a real TV it delays the first frame.
- Buyers do not change their bids when they see different traffic.
