-- Fill rate: paid ads that started, divided by ad slots requested.
SELECT
  DATE(event_ts) AS day,
  profile,
  platform,
  stream_type,
  break_type,
  ad_format,
  is_simulated,
  SUM(CASE WHEN event_name = 'ad_request' THEN slots_requested ELSE 0 END) AS slots,
  SUM(CASE WHEN event_name = 'impression' THEN 1 ELSE 0 END) AS impressions,
  1.0 * SUM(CASE WHEN event_name = 'impression' THEN 1 ELSE 0 END)
    / NULLIF(SUM(CASE WHEN event_name = 'ad_request' THEN slots_requested ELSE 0 END), 0) AS fill_rate
FROM {{ad_events}}
WHERE event_name IN ('ad_request', 'impression')
GROUP BY day, profile, platform, stream_type, break_type, ad_format, is_simulated
