-- How often the whole ad response missed the player's deadline.
SELECT
  DATE(event_ts) AS day,
  profile,
  platform,
  stream_type,
  break_type,
  is_simulated,
  COUNT(*) AS responses,
  SUM(CASE WHEN timed_out THEN 1 ELSE 0 END) AS timeouts,
  1.0 * SUM(CASE WHEN timed_out THEN 1 ELSE 0 END) / COUNT(*) AS timeout_rate,
  SUM(CASE WHEN ads_returned = 0 AND NOT timed_out THEN 1 ELSE 0 END) AS empty_responses,
  AVG(latency_ms) AS avg_latency_ms
FROM {{ad_events}}
WHERE event_name = 'ad_response' AND ad_format = 'video'
GROUP BY day, profile, platform, stream_type, break_type, is_simulated
