#!/usr/bin/env node
// After order.mjs: waits for SSH and for Coolify, sets Coolify's own address, switches registration off and the API on,
// makes an API token (into a file, printed nowhere) and a strong admin password (into a file). Over SSH with the key
// order.mjs made; the commands go to ssh on stdin, so Windows does not mangle quotes.
//   node setup-coolify.mjs --name srv-1 --ip 203.0.113.9 [--domain coolify.example.com] [--email admin@example.com]
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: { name: { type: 'string' }, ip: { type: 'string' }, domain: { type: 'string' }, email: { type: 'string' } } });
if (!a.name || !a.ip) { console.error('usage: setup-coolify.mjs --name <name> --ip <ip> [--domain <fqdn>]'); process.exit(2); }
const dir = path.resolve('.openfolk-hosting', a.name);
const keyFile = path.join(dir, 'id_ed25519');
if (!fs.existsSync(keyFile)) { console.error(`no key ${keyFile}: run order.mjs first`); process.exit(2); }
const sslip = `coolify.${a.ip.replace(/\./g, '-')}.sslip.io`;
const fqdn = a.domain ?? sslip;
const email = a.email ?? `admin@${fqdn}`;

const sshBase = ['-i', keyFile, '-o', 'StrictHostKeyChecking=accept-new', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', `root@${a.ip}`];
/** Runs a script on the server over stdin; returns stdout, throws with stderr. */
function ssh(script, timeout = 120_000) {
    const r = spawnSync('ssh', [...sshBase, 'bash', '-s'], { input: script, encoding: 'utf8', timeout, windowsHide: true });
    if (r.status !== 0) throw new Error((r.stderr || r.stdout || `ssh exit ${r.status}`).trim().slice(-800));
    return r.stdout;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// a new address with an old host key (a server made anew): forget the old one first
try { execFileSync('ssh-keygen', ['-R', a.ip], { stdio: 'ignore' }); } catch { /* none known */ }

// 1. SSH: every 10 s, at most 4 minutes
let up = false;
for (let i = 0; i < 24 && !up; i++) {
    try { ssh('echo ok', 15_000); up = true; } catch { await sleep(10_000); }
}
if (!up) { console.error(`SSH on ${a.ip} does not answer after 4 minutes`); process.exit(1); }
console.error('ssh: up');

// 2. cloud-init done and Coolify healthy: 3 to 8 minutes
let healthy = false;
for (let i = 0; i < 60 && !healthy; i++) {
    try {
        const out = ssh('test -f /root/.openfolk-cloud-init-done && docker inspect -f "{{.State.Health.Status}}" coolify 2>/dev/null || echo waiting', 30_000);
        healthy = out.includes('healthy');
    } catch { /* docker not there yet */ }
    if (!healthy) await sleep(10_000);
}
if (!healthy) { console.error('Coolify is not healthy after 10 minutes; see /root/coolify-install.log on the server'); process.exit(1); }
console.error('coolify: healthy');

// 3. harden what the installer leaves open, set the instance address, registration off, API on, admin and token
const password = randomBytes(18).toString('base64url');
const tokenMarker = `OPENFOLK_TOKEN_${randomBytes(4).toString('hex')}`;
const script = `set -e
chmod 600 /data/coolify/source/.env
cd /data/coolify/source
# first admin (the installer may have made none yet) and settings, through Coolify's own PHP
docker exec coolify php artisan tinker --execute '
$u = App\\Models\\User::first();
if (!$u) { $u = App\\Models\\User::create(["name" => "Admin", "email" => ${JSON.stringify(email)}, "password" => bcrypt(${JSON.stringify(password)}), "email_verified_at" => now()]); $u->teams()->attach(0, ["role" => "owner"]); }
else { $u->forceFill(["password" => bcrypt(${JSON.stringify(password)})])->save(); }
$s = App\\Models\\InstanceSettings::get();
$s->update(["fqdn" => ${JSON.stringify(`https://${fqdn}`)}, "is_registration_enabled" => false, "is_api_enabled" => true]);
$t = $u->createToken("openfolk", ["*"]);
echo "${tokenMarker}" . $t->plainTextToken . "${tokenMarker}";
'
# Coolify's dashboard through its own proxy on 80/443 (8000 stays closed)
mkdir -p /data/coolify/proxy/dynamic
cat > /data/coolify/proxy/dynamic/coolify.yaml <<'EOF'
http:
  routers:
    coolify-http:
      rule: Host(\`${fqdn}\`)
      entryPoints: [http]
      middlewares: [redirect-to-https]
      service: coolify
    coolify-https:
      rule: Host(\`${fqdn}\`)
      entryPoints: [https]
      service: coolify
      tls:
        certresolver: letsencrypt
    coolify-realtime-wss:
      rule: Host(\`${fqdn}\`) && PathPrefix(\`/app\`)
      entryPoints: [https]
      service: coolify-realtime
      tls:
        certresolver: letsencrypt
    coolify-terminal-wss:
      rule: Host(\`${fqdn}\`) && PathPrefix(\`/terminal/ws\`)
      entryPoints: [https]
      service: coolify-terminal
      tls:
        certresolver: letsencrypt
  services:
    coolify:
      loadBalancer:
        servers:
          - url: http://coolify:8080
    coolify-realtime:
      loadBalancer:
        servers:
          - url: http://coolify-realtime:6001
    coolify-terminal:
      loadBalancer:
        servers:
          - url: http://coolify-realtime:6002
  middlewares:
    redirect-to-https:
      redirectscheme:
        scheme: https
EOF
grep -q '^APP_URL=' .env && sed -i 's#^APP_URL=.*#APP_URL=https://${fqdn}#' .env || echo 'APP_URL=https://${fqdn}' >> .env
docker exec coolify php artisan config:clear >/dev/null 2>&1 || true
`;
const out = ssh(script, 180_000);
const m = new RegExp(`${tokenMarker}(.+?)${tokenMarker}`, 's').exec(out);
if (!m) { console.error('no API token came back from Coolify; its internals may have changed'); process.exit(1); }
const mode = os.platform() === 'win32' ? undefined : 0o600;
fs.writeFileSync(path.join(dir, 'coolify-token'), m[1].trim(), { mode });
fs.writeFileSync(path.join(dir, 'admin-password'), password, { mode });
const rel = (f) => path.relative(process.cwd(), path.join(dir, f)).split(path.sep).join('/');
console.log(JSON.stringify({ url: `https://${fqdn}`, apiUrl: `https://${fqdn}/api/v1`, email, tokenFile: rel('coolify-token'), passwordFile: rel('admin-password'), note: 'register the Coolify with hosting_target_add (token_from_file), put the password into the vault with vault_add (from_file), then delete both files' }));
