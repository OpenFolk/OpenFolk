---
name: dns-record
description: Point a host name at a server (A/AAAA/CNAME) through a Hetzner DNS or Cloudflare target of OpenFolk's hosting gate, or name the sslip.io address when the user has no DNS target. Use before an app gets its certificate.
---

# DNS record

`node .claude/skills/dns-record/record.mjs --name app.example.com --ip 203.0.113.9 [--type A] [--target VAR]`

- With a DNS target that holds the zone, the record is set or updated (TTL 300). Prints JSON with `host`.
- Without a DNS target, or when no zone matches, the script prints `{ "fallback": true, "host": "app.203-0-113-9.sslip.io" }`
  and exits 0: use that host as the app's domain. It needs no DNS and gets a Let's Encrypt certificate like any other
  name. Tell the user they can give the app a domain of their own later by adding a DNS target under Settings > Hosting.
- DNS must be in place before Coolify asks for the certificate, and port 80 must be open (the firewall of
  `hetzner-server-coolify` does that). Let's Encrypt allows five identical certificates a week: do not retry in a loop.
