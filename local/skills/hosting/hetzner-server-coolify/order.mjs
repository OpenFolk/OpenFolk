#!/usr/bin/env node
// Orders a Hetzner Cloud server with Coolify through OpenFolk's hosting gate (the card for the order appears in the
// chat): an SSH key for the server, a firewall with only 80, 443 and ICMP, the server with a cloud-init that hardens
// it and installs Coolify. Every step is idempotent by name.
//   node order.mjs --name srv-1 --type cx22 --location nbg1 [--image ubuntu-24.04] [--target VAR] [--no-wait]
// Prints one JSON line with id, ip, name and the key file; the token of the target stays in the gate.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: {
    name: { type: 'string' }, type: { type: 'string' }, location: { type: 'string' }, image: { type: 'string', default: 'ubuntu-24.04' },
    target: { type: 'string' }, 'no-wait': { type: 'boolean', default: false },
} });
if (!a.name || !a.type || !a.location) { console.error('usage: order.mjs --name <name> --type <server type> --location <location>'); process.exit(2); }
if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(a.name)) { console.error('name: lower case letters, digits and hyphens'); process.exit(2); }

async function gate(provider, wanted) {
    const vars = Object.entries(process.env).filter(([k, v]) => /^OPENFOLK_HOSTING_.+_URL$/.test(k) && v);
    const hits = [];
    for (const [k, base] of vars) {
        if (wanted && k !== wanted) continue;
        const r = await fetch(`${base}/_openfolk/target`).catch(() => null);
        if (!r || !r.ok) continue;
        const meta = await r.json();
        if (meta.provider === provider) hits.push({ variable: k, base, meta });
    }
    if (!hits.length) throw new Error(`No hosting target of ${provider} for you: the user adds one under Settings > Hosting (ask_user).`);
    if (hits.length > 1 && !wanted) throw new Error(`Several ${provider} targets: name one with --target ${hits.map((h) => h.variable).join(' | ')}`);
    return hits[0];
}

async function call(base, path, init = {}) {
    const r = await fetch(base + path, { ...init, headers: { 'content-type': 'application/json' }, ...(init.body ? { body: JSON.stringify(init.body) } : {}) });
    const text = await r.text();
    let j;
    try { j = JSON.parse(text); } catch { j = { raw: text }; }
    if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${r.status} ${j.error?.message ?? text.slice(0, 300)}`);
    return j;
}

const { base } = await gate('hetzner', a.target);
const dir = path.resolve('.openfolk-hosting', a.name);
fs.mkdirSync(dir, { recursive: true });
const keyFile = path.join(dir, 'id_ed25519');
if (!fs.existsSync(keyFile)) execFileSync('ssh-keygen', ['-t', 'ed25519', '-N', '', '-C', `openfolk-${a.name}`, '-f', keyFile], { stdio: 'ignore' });
const publicKey = fs.readFileSync(`${keyFile}.pub`, 'utf8').trim();

// 1. the SSH key at Hetzner, by name
const keyName = `openfolk-${a.name}`;
let key = (await call(base, `/ssh_keys?name=${encodeURIComponent(keyName)}`)).ssh_keys?.[0];
if (!key) key = (await call(base, '/ssh_keys', { method: 'POST', body: { name: keyName, public_key: publicKey } })).ssh_key;
console.error(`ssh key ${keyName}: #${key.id}`);

// 2. the firewall: 80 and 443 TCP, 443 UDP (HTTP/3), ICMP; nothing else, Coolify's 8000/6001/6002 stay closed
const fwName = `openfolk-${a.name}`;
let fw = (await call(base, `/firewalls?name=${encodeURIComponent(fwName)}`)).firewalls?.[0];
if (!fw) {
    const any = ['0.0.0.0/0', '::/0'];
    fw = (await call(base, '/firewalls', { method: 'POST', body: { name: fwName, rules: [
        { direction: 'in', protocol: 'tcp', port: '80', source_ips: any }, { direction: 'in', protocol: 'tcp', port: '443', source_ips: any },
        { direction: 'in', protocol: 'udp', port: '443', source_ips: any }, { direction: 'in', protocol: 'icmp', source_ips: any },
        { direction: 'in', protocol: 'tcp', port: '22', source_ips: any },
    ] } })).firewall;
}
console.error(`firewall ${fwName}: #${fw.id}`);

// 3. the server, if there is none of that name; cloud-init hardens it and installs Coolify
const userData = `#cloud-config
package_update: true
package_upgrade: true
packages: [fail2ban, unattended-upgrades, curl, ca-certificates]
write_files:
  - path: /etc/ssh/sshd_config.d/90-openfolk.conf
    content: |
      PermitRootLogin prohibit-password
      PasswordAuthentication no
      MaxAuthTries 3
  - path: /etc/fail2ban/jail.d/openfolk.conf
    content: |
      [DEFAULT]
      ignoreip = 127.0.0.1/8 ::1 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16
      [sshd]
      enabled = true
  - path: /etc/cloud/cloud.cfg.d/99-openfolk-no-hotplug.cfg
    content: |
      updates:
        network:
          when: [boot]
runcmd:
  - sshd -t && systemctl reload ssh
  - systemctl enable --now fail2ban
  - dpkg-reconfigure -f noninteractive unattended-upgrades
  - curl -fsSL https://cdn.coollabs.io/coolify/install.sh -o /root/coolify-install.sh
  - nohup bash /root/coolify-install.sh > /root/coolify-install.log 2>&1 &
  - touch /root/.openfolk-cloud-init-done
`;
let server = (await call(base, `/servers?name=${encodeURIComponent(a.name)}`)).servers?.[0];
let action = null;
if (!server) {
    const made = await call(base, '/servers', { method: 'POST', body: {
        name: a.name, server_type: a.type, location: a.location, image: a.image, ssh_keys: [key.id], firewalls: [{ firewall: fw.id }],
        user_data: userData, labels: { 'openfolk': 'cloud-agent' }, start_after_create: true,
    } });
    server = made.server;
    action = made.action;
    console.error(`server ${a.name}: #${server.id}, ordered`);
} else {
    console.error(`server ${a.name}: #${server.id} exists already, nothing ordered`);
}

// 4. wait until Hetzner reports the server running
if (action && !a['no-wait']) {
    for (let i = 0; i < 60; i++) {
        const st = (await call(base, `/actions/${action.id}`)).action;
        if (st.status === 'success') break;
        if (st.status === 'error') throw new Error(`Hetzner: ${st.error?.message ?? 'the server could not be created'}`);
        await new Promise((r) => setTimeout(r, 5000));
    }
}
const ip = server.public_net?.ipv4?.ip ?? '';
fs.writeFileSync(path.join(dir, 'server.json'), JSON.stringify({ id: server.id, name: a.name, ip, type: a.type, location: a.location, orderedAt: new Date().toISOString() }, null, 2));
if (os.platform() !== 'win32') fs.chmodSync(dir, 0o700);
console.log(JSON.stringify({ id: server.id, name: a.name, ip, keyFile: path.relative(process.cwd(), keyFile).split(path.sep).join('/'), note: 'cloud-init installs Coolify now; run setup-coolify.mjs next' }));
