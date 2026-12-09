-- Revenue per stream, with video and display side by side.
SELECT
  DATE(event_ts) AS day,
  profile,
  platform,
  stream_type,
  is_simulated,
  -- Counting starts, not distinct sessions: a stream that crosses midnight is one stream.
  SUM(CASE WHEN event_name = 'stream_start' THEN 1 ELSE 0 END) AS streams,
  SUM(CASE WHEN ad_format = 'video' THEN revenue_usd ELSE 0 END) AS video_revenue,
  SUM(CASE WHEN ad_format = 'display' THEN revenue_usd ELSE 0 END) AS display_revenue,
  SUM(CASE WHEN ad_format = 'video' THEN 1 ELSE 0 END) AS video_impressions,
  SUM(CASE WHEN ad_format = 'display' THEN 1 ELSE 0 END) AS display_impressions,
  SUM(CASE WHEN ad_format = 'video' THEN ad_duration_s ELSE 0 END) AS video_ad_seconds
FROM {{ad_events}}
WHERE event_name IN ('stream_start', 'impression')
GROUP BY day, profile, platform, stream_type, is_simulated
