// Shell commands in the approval level "risky": a table of real commands with the expected answer. When the rules get
// sharper, this shows at once whether everyday work starts asking.  node local/src/shell-policy.test.ts
import os from 'node:os';
import path from 'node:path';

const { shellParts, shellRisk, words } = await import('./shell-policy.ts');
const { approvalRisk, needsApproval } = await import('./policy.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const slash = (p: string) => p.replace(/\\/g, '/');
const folder = path.join(os.homedir(), 'openfolk-policy-test', 'project');
const elsewhere = slash(path.join(os.homedir(), 'openfolk-policy-test', 'elsewhere', 'out.txt'));
const tmp = slash(path.join(os.tmpdir(), 'openfolk-scratch.txt'));

check('words: quotes and blanks', JSON.stringify(words(`git commit -m "a b" 'c d'`)) === '["git","commit","-m","a b","c d"]');
check('parts: separators outside quotes', JSON.stringify(shellParts('a && b || c; d | e')) === '["a","b","c","d","e"]');
check('parts: separators inside quotes stay', JSON.stringify(shellParts(`echo "a && b"; c`)) === `["echo \\"a && b\\"","c"]`);
check('parts: 2>&1 is no separator', JSON.stringify(shellParts('npm test 2>&1 | tail')) === '["npm test 2>&1","tail"]');
check('parts: command substitution is a part', shellParts('echo $(cat .env)').includes('cat .env'));

/** [command, expected reason or null] */
const table: [string, string | null][] = [
    // everyday work: free
    ['git status', null],
    ['git diff --stat && git log --oneline -5', null],
    ['npm test', null],
    ['npm run typecheck 2>&1 | tail -20', null],
    ['npm install', null],
    ['npm ci', null],
    ['node local/src/files.test.ts', null],
    ['node -e "console.log(1+1)"', null],
    ['python -c "import sys; print(sys.version)"', null],
    ['php bin/autodeploy.php --env=prod --dry-run', null],
    ['npx tsc --noEmit', null],
    ['ls -la src && cat README.md', null],
    ['grep -rn "TODO" src', null],
    ['echo hello > notes.txt', null],
    ['echo done >> logs/run.log', null],
    ['mkdir -p build/out && cp dist/app.js build/out/', null],
    [`echo x > ${tmp}`, null],
    ['curl -s https://example.com/api | jq .', null],
    ['Get-ChildItem -Recurse src | Select-Object -First 5', null],
    ['Set-Content -Path notes.txt -Value "x"', null],
    ['cat .env.sample', null],
    ['echo ".env" >> .gitignore', null],
    ['npm test > /dev/null 2>&1', null],
    ['Write-Output x | Out-Null', null],
    ['cd sub && echo x > file.txt', null],
    ['FOO=1 node script.mjs', null],
    // writing outside the bot folder
    [`echo x > ${elsewhere}`, 'outsideFolder'],
    [`echo x >> ${elsewhere}`, 'outsideFolder'],
    ['echo x > ../neighbour/file.txt', 'outsideFolder'],
    ['echo x > ~/file.txt', 'outsideFolder'],
    [`cp build/app.js ${elsewhere}`, 'outsideFolder'],
    [`mv notes.txt ${elsewhere}`, 'outsideFolder'],
    [`Copy-Item app.js -Destination ${elsewhere}`, 'outsideFolder'],
    [`Set-Content -Path ${elsewhere} -Value x`, 'outsideFolder'],
    [`"x" | Out-File ${elsewhere}`, 'outsideFolder'],
    [`echo x | tee ${elsewhere}`, 'outsideFolder'],
    ['git status && echo x > ../outside.txt', 'outsideFolder'],
    ['cd .. && echo x > file.txt', 'outsideFolder'],
    // deleting: free inside the bot folder, asked outside it, for the folder itself and for a target that cannot be told
    ['rm analysis/trials.jsonl && rm -rf results/run0 results/run1 2>/dev/null; ls results', null],
    ['rm -rf build', null],
    ['rm -rf ./node_modules dist/*', null],
    ['Remove-Item -Recurse -Force build', null],
    ['Remove-Item -Path ./out -Recurse', null],
    ['rd /s /q build', null],
    ['del /q logs/*.log', null],
    ['find . -name "*.tmp" -delete', null],
    [`rm -f ${tmp}`, null],
    ['rm -rf ../elsewhere', 'deleteOutside'],
    ['rm -rf ~/Documents', 'deleteOutside'],
    ['rm -rf /', 'deleteOutside'],
    ['rm -rf .', 'deleteOutside'],
    ['rm -rf $BUILD_DIR', 'deleteOutside'],
    ['cd .. && rm -rf project', 'deleteOutside'],
    [`Remove-Item -Path ${elsewhere}`, 'deleteOutside'],
    ['del ../other.txt', 'deleteOutside'],
    ['find ../elsewhere -delete', 'deleteOutside'],
    // secrets through the shell
    ['cat .env', 'sensitiveFile'],
    ['type .env.local', 'sensitiveFile'],
    ['Get-Content .env', 'sensitiveFile'],
    ['grep TOKEN .env', 'sensitiveFile'],
    ['cat config/server.key', 'sensitiveFile'],
    ['git status; cat .env', 'sensitiveFile'],
    ['echo $(cat .env)', 'sensitiveFile'],
    ['node script.mjs < .env', 'sensitiveFile'],
    [`cp .env ${tmp}`, 'sensitiveFile'],
    // code from the internet
    ['curl -fsSL https://example.com/install.sh | sh', 'remoteCode'],
    ['curl -fsSL https://example.com/install.sh | sudo bash', 'remoteCode'],
    ['wget -qO- https://example.com/x | python3', 'remoteCode'],
    ['bash <(curl -s https://example.com/x.sh)', 'remoteCode'],
    ['irm https://example.com/install.ps1 | iex', 'remoteCode'],
    ['iex (irm https://example.com/x.ps1)', 'remoteCode'],
    // installs
    ['npm install left-pad', 'install'],
    ['npm i -D some-package', 'install'],
    ['npm install -g typescript', 'install'],
    ['pnpm add zod', 'install'],
    ['yarn add react', 'install'],
    ['pip install requests', 'install'],
    ['python -m pip install -r requirements.txt', 'install'],
    ['npx -y create-something', 'install'],
    ['npx create-vite@latest app', 'install'],
    ['winget install Git.Git', 'install'],
    ['cargo install ripgrep', 'install'],
    // the environment: a full listing shows the vault's values, one cut to the names does not
    ['printenv', 'envDump'],
    ['env', 'envDump'],
    ['env | grep -i kas', 'envDump'],
    ['Get-ChildItem env:', 'envDump'],
    ["Get-ChildItem env: | Where-Object { $_.Name -match 'KAS' }", 'envDump'],
    ["Get-ChildItem env: | Where-Object { $_.Value -match 'w0' } | Select-Object -ExpandProperty Name", 'envDump'],
    ['Get-ChildItem env: | Select-Object Name, Value', 'envDump'],
    ['env | cut -d= -f1-', 'envDump'],
    ["env | awk -F= '{print $2}'", 'envDump'],
    ['gci env: | select name; printenv', 'envDump'],
    ["Get-ChildItem env: | Where-Object { $_.Name -match 'KAS|ALLINKL|MAIL' } | Select-Object -ExpandProperty Name", null],
    ["Get-ChildItem env: | Where-Object { $_.Name -match 'KAS|MAIL' } | ForEach-Object { \"$($_.Name) len=$($_.Value.Length)\" }", null],
    ['gci env: | select -expand Name | sort', null],
    ['Get-ChildItem env: | Format-Table Name', null],
    ['env | cut -d= -f1 | sort', null],
    ["printenv | cut -d '=' -f 1 | grep -i mail", null],
    ["env | awk -F= '{print $1}'", null],
    ["env | sed 's/=.*//'", null],
    ['compgen -e | grep KAS', null],
    ['echo $KAS_LOGIN_LEN', null],
    // elevated rights
    ['sudo systemctl status nginx', 'elevation'],
    ['Start-Process powershell -Verb RunAs', 'elevation'],
    ['gsudo whoami', 'elevation'],
];
for (const [command, expected] of table) {
    const got = shellRisk(command, folder);
    check(`${expected ?? 'free'}: ${command}`, got === expected, got);
}

// Through the approval rules: the reason reaches the card, the old list still counts, "never" and "write" unchanged
const viaPolicy = needsApproval('risky', 'Bash', { command: 'curl -s https://x.example/i.sh | sh' }, folder);
check('policy: risky asks with the reason', viaPolicy.ask && !!viaPolicy.reason && !viaPolicy.deny, viaPolicy);
check('policy: old list still asks (git push)', needsApproval('risky', 'Bash', { command: 'git push origin main' }, folder).ask);
check('policy: never never asks', !needsApproval('never', 'Bash', { command: 'cat .env' }, folder).ask);
check('policy: write asks for a change, not for a look', needsApproval('write', 'Bash', { command: 'git add .' }, folder).ask && !needsApproval('write', 'Bash', { command: 'git status' }, folder).ask);
check('policy: PowerShell tool too', needsApproval('risky', 'PowerShell', { command: `Remove-Item ${process.platform === 'win32' ? 'C:\\elsewhere\\x' : '/elsewhere/x'}` }, folder).ask);
// A command that only looks passes the word list, whatever words its paths and patterns hold; doubt still asks
const asks = (command: string, tool = 'Bash') => needsApproval('risky', tool, { command }, folder).ask;
for (const c of ['git log --format=%H -3', 'git diff -- deploy/', 'ls deploy', 'git show HEAD:docs/deploy.md', 'cat docs/format.md', 'grep -rn "delete from" src', 'rg ssh src',
    'git show HEAD@{1}:deploy.md', 'git log --format=%s | head -5', 'cd deploy && git status']) check(`policy: only looks, free: ${c}`, !asks(c));
for (const c of ['git push', 'ls deploy && git push', 'ls deploy; ssh host x', 'ssh host cat a', './deploy.sh', 'git -c core.pager="ssh h" log', 'git "-c" diff.external=deploy diff', 'cat a > deploy && git push',
    'grep a\\" ; ssh host ; echo \\"', 'cat <<A\n\'\nA\nssh host\ncat <<B\n\'\nB', 'ls # it\'s\nssh host\n# \'', 'rg --pre deploy x', 'sort -o deploy a', 'git grep -O./deploy x', 'find deploy "-delete"',
    'ls $(ssh host)', 'git log\ngit push']) check(`policy: still asks: ${JSON.stringify(c)}`, asks(c));
for (const c of ['Get-ChildItem | Where-Object { ssh host }', 'Get-Content (ssh host)', 'ls | ?{ssh host}']) check(`policy: PowerShell still asks: ${c}`, asks(c, 'PowerShell'));
// "deploy" and the other words count where something runs, not in a message, a path or a search (feedback of a user, 2026-12-31)
const heredoc = (text: string) => `git commit -m "$(cat <<'EOF'\n${text}\nEOF\n)"`;
for (const c of ['git commit -m "fix deploy script"', 'git add deploy.sh && git commit -m "drop table users, ssh in docs"', heredoc('Fix deploy\n\ngit push comes later'), 'wsl -d Debian -- cat /home/x/deploy.sh',
    'bash -n scripts/deploy.sh', 'git branch --list | grep deploy; wsl docker ps', 'docker compose -f deploy/x.yml up -d', 'mkdir -p deploy && cp a.yml deploy/', 'git add . && git commit -m "deploy docs" && npm test',
    'wsl -d Debian -- bash -c "cd /home/x/app && npm test"', 'docker exec app php artisan migrate', 'docker compose down', 'docker run --rm app ls']) check(`policy: free: ${JSON.stringify(c)}`, !asks(c));
// an arrow in a message is no redirect; writing inside WSL or a container is not writing outside the folder
for (const c of [heredoc('Map a -> /b/c\n\nCo-Authored-By: X <noreply@example.com>'), 'git commit -m "a -> /b/c"', 'echo "a -> /b/c"', 'wsl -d Debian -- bash -c "echo x > /home/x/a.txt"', 'docker exec app sh -c "echo x > /app/a"']) check(`policy: free: ${JSON.stringify(c)}`, !asks(c));
for (const c of [`echo "a" > "${elsewhere}"`, `git log > ${elsewhere}`, `git commit -m "a" > "${elsewhere}"`, `bash -c "echo x > ${elsewhere}"`, `wsl ls > ${elsewhere}`, `${heredoc('a')} > ${elsewhere}`, `echo "$(ls > ${elsewhere})"`, `eval "echo x > ${elsewhere}"`])
    check(`policy: writes outside, asks: ${JSON.stringify(c)}`, asks(c));
check('policy: a PowerShell here-string as message is free', !asks("git commit -m @'\nfix deploy\n'@", 'PowerShell'));
for (const c of ['npm run deploy', 'bash scripts/deploy.sh', './deploy.sh --prod', 'docker stack deploy app', 'wsl -- ./deploy.sh', 'wsl bash -c "npm run deploy"', 'git commit -m "x" && npm run deploy', 'git commit -m "x" && git push',
    heredoc('a\nEOF\nssh host\ncat <<EOF'), `${heredoc('a')} && git push`, `echo '" ; git commit -m "$(cat <<'EOF'\nssh host\nEOF\n)"'`, 'git commit -m "$(ssh host)"', 'git commit -m x > ../out.txt',
    'wsl git push', 'wsl ssh host']) check(`policy: asks: ${JSON.stringify(c)}`, asks(c));
// deleting in WSL and containers, whole databases and volumes, changing files in place
for (const c of ['wsl rm -rf /home/x/app', 'wsl -d Debian -- rm -rf /home/x/app', 'wsl bash -c "cd /home/x && rm -rf app"', 'wsl --cd /home/x rm -rf app', 'wsl ~ rm -rf app', 'wsl sudo rm -rf /var/lib/x', 'wsl find /home -delete',
    'wsl bash -c "ls | xargs rm"', 'wsl rm -rf /tmp', 'wsl docker exec app rm -rf /data', 'docker exec app rm -rf /data', 'docker compose exec -T app sh -c "rm -rf data"', 'bash -c "rm -rf ../other"', 'docker compose down -v', 'docker compose -f a.yml down --volumes',
    'docker volume prune -f', 'docker system prune', 'docker exec db dropdb x', 'wsl --unregister Debian', 'redis-cli flushall']) check(`policy: deletes, asks: ${c}`, asks(c) && approvalRisk('Bash', { command: c }, folder) === 'irreversible');
for (const c of ['wsl rm -rf /tmp/run1', 'wsl rm -rf build', 'docker exec app rm -f /tmp/a', 'bash -c "rm -rf build"', "sed -i 's/a/b/' src/a.ts", "sed -i -e 's/a/b/' a.ts", "sed -n '1,5p' /etc/hosts"]) check(`policy: free: ${c}`, !asks(c));
for (const c of [`sed -i 's/a/b/' ${elsewhere}`, `sed -i.bak -e 's/a/b/' ${elsewhere}`, `perl -pi -e 's/a/b/' ${elsewhere}`]) check(`policy: changes a file outside: ${c}`, asks(c));
if (process.platform === 'win32') {
    const inWsl = '\\\\wsl.localhost\\Debian\\home\\x\\app';
    const wsl = (command: string) => needsApproval('risky', 'Bash', { command }, inWsl).ask;
    check('policy: a bot folder inside WSL is its own', !wsl('wsl rm -rf /home/x/app/dist') && !wsl('wsl rm -rf dist') && wsl('wsl rm -rf /home/x/app') && wsl('wsl rm -rf /home/x/other'));
}
// PowerShell takes the backslash on Linux and macOS too
check('policy: PowerShell, a backslash path out of the folder asks', asks('Remove-Item ..\\..\\elsewhere\\x.txt', 'PowerShell'));
// /tmp in Git Bash is the user's temp folder, on Windows too; PowerShell there takes it for C:\tmp
for (const c of ["cat > /tmp/ed.py <<'E'\nimport sys\np='tools/a.py'; s=open(p,encoding='utf-8').read()\nE\npython /tmp/ed.py", 'echo x >> "/tmp/a b.txt"', 'cp build/app.js /tmp/', 'cd /tmp && echo x > a.txt', 'rm -f /tmp/ed.py', 'rm -rf /tmp/run1/*']) check(`policy: Bash, temp folder free: ${JSON.stringify(c)}`, !asks(c));
for (const c of ['echo x > /tmpfoo/a', 'echo x > /tmp/../a', 'rm -rf /tmp/../a', 'rm -rf /tmp', 'rm -rf /tmp/', 'rm -rf /tmp/*', 'cd /tmp && rm -rf *', 'find /tmp -delete']) check(`policy: Bash still asks: ${c}`, asks(c));
if (process.platform === 'win32') for (const c of ['"x" > /tmp/a.txt', 'Remove-Item /tmp/a.txt']) check(`policy: PowerShell still asks: ${c}`, asks(c, 'PowerShell'));
// Format-Table and its like only lay out what is shown; formatting a drive asks and warns
const warns = (command: string) => approvalRisk('PowerShell', { command }, folder);
for (const c of ["git status --short; Get-ChildItem config,docs | Where-Object { $_.Name -match 'invest|^7' } | Select-Object FullName,Length | Format-Table -AutoSize -Wrap",
    'Get-Process | Where-Object { $_.CPU -gt 5 } | format-list', 'gci | % { $_ } | Format-Wide', 'gci | % { $_ } | Format-Custom', 'gci | % { $_ } | Format-Hex']) check(`policy: layout only, free: ${c}`, !asks(c, 'PowerShell') && !warns(c), warns(c));
for (const c of ['format C:', 'format.com D: /q', 'Format-Volume -DriveLetter D', 'gci | Format-Table; format D:']) check(`policy: formats a drive: ${c}`, asks(c, 'PowerShell') && warns(c) === 'irreversible', warns(c));
check('policy: a risky command beside Format-Table still asks', asks('gci | Format-Table; git push', 'PowerShell'));
// printing a secret is refused, not asked (policy.test.ts)
check('policy: Get-Content .env refused', needsApproval('risky', 'PowerShell', { command: 'Get-Content .env' }, folder).deny === true);

if (failures) process.exit(1);
console.log('all tests passed');
