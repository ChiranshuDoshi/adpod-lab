# Reading VAST errors: a short guide for publishers

A VAST error code tells you **where** an ad failed. It rarely tells you **why**.
This guide helps you get from one to the other, starting with the five causes
that explain most lost ads.

## Read the first digit first

| Code | What failed | Who usually fixes it |
|---|---|---|
| 1xx | The ad response could not be read | Ad server or SSP |
| 2xx | The wrong kind of ad was sent | Your ad operations team |
| 3xx | A redirect (wrapper) led nowhere, or took too long | Demand partner |
| 4xx | The ad was found, but its video would not play | Whoever made or hosts the creative |
| 9xx | Something else, or the player could not tell | Check the player log |

## The five most common causes

### 1. The response is too slow (301)

**You see:** 301 errors that rise at busy hours, and a pause before content starts.

**Why:** the player gives up before the last bidder or wrapper has answered. Each
wrapper is one more network round trip.

**Fix:**
1. Compare your average ad response time with your player timeout. If they are
   close, you are losing ads that had already been sold.
2. Raise the player timeout (`vastLoadTimeout` in IMA). TV devices need more time
   than desktop browsers.
3. Keep the bidder timeout well below the player timeout, so the ad server
   answers with what it has instead of not answering at all.
4. Then remove the slowest partners.

### 2. The wrapper is empty (303)

**You see:** 303 errors from the same few buyers, day after day.

**Why:** a buyer won the slot, then had no ad to show. The slot is gone, because
the runner-up was never asked.

**Fix:**
1. Turn on video fallback, so the runner-up plays when the winner is empty.
2. Limit how many wrappers you accept. Long chains are empty more often.
3. Send the buyer their own 303 rate. Few of them watch it.

> With Google IMA, an ordinary "no ad available" is **also** reported as 303.
> Before you blame a partner, check whether the response had any ads at all.

### 3. The player cannot use the file (403)

**You see:** 403 from one creative, often only on TVs.

**Why:** the ad has no H.264 MP4. It may offer only WebM, a VPAID script, or a
4K file the device cannot decode.

**Fix:**
1. Require an H.264 MP4 at 1080p or below in your creative policy.
2. Block VPAID in your ad server. It does not run on TV devices.

### 4. The file is missing or loads too slowly (400, 401, 402)

**You see:** errors that follow one CDN host or one campaign.

**Why:** the link expired, the CDN refuses your region, or the only rendition is
too heavy for the connection.

**Fix:**
1. Copy the `MediaFile` URL out of the response and open it from the same country
   as the viewer. A 403 or 404 page is your answer.
2. For 402, ask for a lower bitrate rendition beside the large one.

### 5. The response is not valid VAST (100, 101, sometimes 900)

**You see:** a sudden jump from almost zero, on all devices at once.

**Why:** usually a bare `&` in a URL, or an HTML error page sent in place of XML.

**Fix:**
1. Save the raw response and look at its first line. If it says `<html>`, the
   problem is a server or a login page, not the ad.
2. Put URLs inside `<![CDATA[ ]]>`.
3. Test the tag in Google's Video Suite Inspector.

## The code you get is not always the code you expect

We broke ads on purpose in the web player and noted what the Google IMA SDK
reported. Several problems share one code:

| What we broke | Code in the spec | What IMA reported |
|---|---|---|
| XML cut off halfway | 100 | 403 |
| HTML page instead of VAST | 101 | 900 |
| No ads in the response | none | 303 |
| Media file returns 404 | 401 | 400 |
| Media file never loads | 402 | 402 |
| Unknown media type only | 403 | 403 |
| VPAID creative only | 901 | 403 |

So treat the code as a starting point, and always look at the raw response.
SDK behavior changes between versions. You can repeat this test with the
"Break it on purpose" buttons in the player.

## A ten minute routine

1. Group errors by **code**, then by **buyer**. One buyer means a partner problem.
   All buyers means a problem on your side.
2. Compare **platforms**. An error that appears only on TV is nearly always a
   timeout or a video format.
3. Look at the error **rate**, not the count. More traffic brings more errors.
4. Change **one** setting, wait a full week, and compare the same weekdays.
5. Watch revenue as well as fill rate. Asking for fewer ads raises fill rate, even
   when you earn less.
