---
name: health-check
description: Wait until a web address answers with the expected HTTP status and report the proof. Use at the end of every job that puts something online, before send_result.
---

# Health check

`node .claude/skills/health-check/check.mjs https://app.example.com/ [--expect 200] [--timeout 600]`

Polls every 10 seconds until the status matches or the time is up; a fresh certificate can take a minute. Prints one
JSON line `{ "ok": true, "status": 200, "ms": 143, "tries": 3 }`, exit 1 on timeout with the last status or error.

Then close the job with `send_result`: the link, and the check as a line with this command and its output, so the card
shows the proof and not only a tick.
