# AdPod Lab

A test bench for connected TV and OTT video ads. The goal is a place to serve
pre-roll and mid-roll ad pods into real players, break them on purpose, and
measure what happens to fill rate, timeouts and revenue.

Planned pieces:

- VAST and VMAP library (build, parse, explain error codes)
- Mock ad server that behaves like a Google Ad Manager test network
- Web and Android TV players on the Google IMA SDK
- Live HLS stream with dynamic ad insertion
- Event log in BigQuery and a dashboard on top
