-- VAST errors by code and buyer. buyer is NULL when the whole request failed.
SELECT
  DATE(event_ts) AS day,
  profile,
  platform,
  stream_type,
  vast_error_code,
  buyer,
  is_simulated,
  COUNT(*) AS errors
FROM {{ad_events}}
WHERE event_name = 'ad_error'
GROUP BY day, profile, platform, stream_type, vast_error_code, buyer, is_simulated
