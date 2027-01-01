// Tests for the approval rules:  node local/src/policy.test.ts
import path from 'node:path';

const { approvalRisk, approvalText, needsApproval, rememberable, serverPattern, secretRead } = await import('./policy.ts');
const { acpTool } = await import('./acp.ts');

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };
const folder = path.resolve('C:/www/project');

// Secrets are refused to reading tools in every approval level, without a question
for (const level of ['never', 'risky', 'write'] as const) {
    const d = needsApproval(level, 'Read', { file_path: path.join(folder, '.env') }, folder);
    check(`${level}: Read .env refused`, d.deny === true && !d.ask, d);
}
check('Read .env.local refused', !!secretRead('Read', { file_path: 'C:/x/.env.local' }));
check('Read a key refused', !!secretRead('Read', { file_path: 'C:/x/server.pem' }));
check('Grep in a .env refused', !!secretRead('Grep', { pattern: 'TOKEN', path: 'C:/x/.env' }));
check('Grep with a glob on .env* refused', !!secretRead('Grep', { pattern: 'TOKEN', glob: '**/.env*' }));
check('Glob for keys refused', !!secretRead('Glob', { pattern: '**/*.pem' }));
check('templates readable (.env.sample, .env.example)', !secretRead('Read', { file_path: 'C:/x/.env.sample' }) && !secretRead('Read', { file_path: 'C:/x/relay/.env.example' }));
check('Read README free', !secretRead('Read', { file_path: 'C:/x/README.md' }) && !needsApproval('risky', 'Read', { file_path: 'C:/x/README.md' }, folder).ask);
check('Grep for the word env free', !secretRead('Grep', { pattern: '\\.env', path: folder }));
// Shell commands that print a secret are refused the same way, in every level
for (const level of ['never', 'risky', 'write'] as const) {
    const d = needsApproval(level, 'Bash', { command: 'cat .env' }, folder);
    check(`${level}: cat .env refused`, d.deny === true && !d.ask, d);
}
const shellRefused = (command: string, tool = 'PowerShell') => !!secretRead(tool, { command });
check('Get-Content, type, gc and -Path refused', shellRefused('Get-Content .env') && shellRefused('type C:\\x\\.env.local') && shellRefused('gc -Path:.env') && shellRefused('Get-Content -LiteralPath "relay/.env"'));
check('hidden behind && or a pipe refused', shellRefused('cd relay && cat .env', 'Bash') && shellRefused('cat .env | grep TOKEN', 'Bash') && shellRefused('echo "$(cat ~/.ssh/id_rsa)"', 'Bash'));
check('grep in .env, base64 of a key, input redirect refused', shellRefused('grep TOKEN .env', 'Bash') && shellRefused('base64 server.pem', 'Bash') && shellRefused('mysql db < credentials.sql', 'Bash'));
check('copying a secret somewhere refused', shellRefused('cp .env /tmp/x', 'Bash') && shellRefused('Copy-Item .env -Destination C:\\temp\\e'));
check('creating .env from the sample free', !shellRefused('cp .env.sample .env', 'Bash') && !shellRefused('Copy-Item .env.example .env'));
check('templates and scripts that read the .env themselves free', !shellRefused('cat .env.sample', 'Bash') && !shellRefused('php bin/migrate.php') && !shellRefused('npm run dev'));
check('the word env in a command free', !shellRefused('grep -r "process.env" src', 'Bash') && !shellRefused('git status') && !shellRefused('ls -la', 'Bash'));
// Printing a vault value is refused; using it is free
const vault = ['HETZNER_TOKEN', 'SMTP_PASSWORD'];
const vaultRefused = (command: string, tool = 'Bash') => needsApproval('never', tool, { command }, folder, [], vault).deny === true;
check('echo, printf, printenv of a vault variable refused', vaultRefused('echo $HETZNER_TOKEN') && vaultRefused('echo "token: ${HETZNER_TOKEN}"') && vaultRefused('printf %s "$SMTP_PASSWORD"') && vaultRefused('printenv HETZNER_TOKEN'));
check('PowerShell: $env:NAME alone, Write-Output, GetEnvironmentVariable, env: drive refused', vaultRefused('$env:HETZNER_TOKEN', 'PowerShell') && vaultRefused('Write-Output $env:SMTP_PASSWORD', 'PowerShell')
    && vaultRefused("[Environment]::GetEnvironmentVariable('HETZNER_TOKEN')", 'PowerShell') && vaultRefused('Get-ChildItem env:HETZNER_TOKEN', 'PowerShell'));
check('cmd: echo %NAME% and behind a pipe refused', vaultRefused('echo %HETZNER_TOKEN%', 'PowerShell') && vaultRefused('echo $HETZNER_TOKEN | base64'));
check('using the value is free', !vaultRefused('curl -H "Authorization: Bearer $HETZNER_TOKEN" https://api.hetzner.cloud/v1/servers') && !vaultRefused('Invoke-RestMethod -Headers @{ Authorization = "Bearer $env:HETZNER_TOKEN" } https://x', 'PowerShell'));
check('printing into a file is free', !vaultRefused('echo "TOKEN=$HETZNER_TOKEN" >> .env'));
check('other variables and names alone are free', !vaultRefused('echo $HOME') && !vaultRefused('echo HETZNER_TOKEN is set') && !vaultRefused('echo $HETZNER_TOKENS_DIR') && !needsApproval('never', 'Bash', { command: 'echo $HETZNER_TOKEN' }, folder).deny);
// Second opinion: reads only, looking shell commands run, everything else is refused without a card
{
    const { reviewApproval } = await import('./policy.ts');
    const free = (tool: string, input: Record<string, unknown>) => { const d = reviewApproval(tool, input, folder, vault); return !d.ask && !d.deny; };
    const refused = (tool: string, input: Record<string, unknown>) => reviewApproval(tool, input, folder, vault).deny === true;
    check('review: reading tools free', free('Read', { file_path: path.join(folder, 'a.ts') }) && free('Grep', { pattern: 'x', path: folder }));
    check('review: git diff, status, log, cat, rg run', free('Bash', { command: 'git diff' }) && free('PowerShell', { command: 'git status --short' }) && free('Bash', { command: 'git -C sub log --oneline -5' })
        && free('Bash', { command: 'cat src/a.ts | head -50' }) && free('PowerShell', { command: 'Get-Content src\\a.ts | Select-Object -First 20' }) && free('Bash', { command: 'rg -n foo src 2>/dev/null' }));
    check('review: changing commands refused', refused('Bash', { command: 'git commit -am x' }) && refused('Bash', { command: 'git branch -D old' }) && refused('Bash', { command: 'npm install' })
        && refused('Bash', { command: 'cat a > b' }) && refused('Bash', { command: 'find . -delete' }) && refused('PowerShell', { command: 'Remove-Item x' }) && refused('Bash', { command: 'echo $(rm x)' }));
    check('review: writes and edits refused', refused('Write', { file_path: path.join(folder, 'a.ts') }) && refused('Edit', { file_path: path.join(folder, 'a.ts') }));
    check('review: secrets stay refused', refused('Bash', { command: 'cat .env' }) && refused('Bash', { command: 'echo $HETZNER_TOKEN' }));
}
check('Write .env asks, not refused', needsApproval('risky', 'Write', { file_path: path.join(folder, '.env') }, folder).ask
    && !needsApproval('risky', 'Write', { file_path: path.join(folder, '.env') }, folder).deny);

// Existing rules stay
check('risky: rm -rf outside the folder asks', needsApproval('risky', 'Bash', { command: 'rm -rf ../build' }, folder).ask);
check('risky: rm -rf inside the folder is free', !needsApproval('risky', 'Bash', { command: 'rm -rf build' }, folder).ask);
check('risky: git status free', !needsApproval('risky', 'Bash', { command: 'git status' }, folder).ask);
check('risky: write outside the folder asks', needsApproval('risky', 'Write', { file_path: path.join(folder, '..', 'other', 'a.ts') }, folder).ask);
for (const c of ['ls', 'git log --oneline', 'git diff', 'cat src/a.ts | head', 'grep -rn deploy src', 'wsl -d Debian -- ls -la', 'docker ps', 'docker compose logs app'])
    check(`write: only looks, free: ${c}`, !needsApproval('write', 'Bash', { command: c }, folder).ask);
for (const c of ['git add .', 'git commit -m "x"', 'npm test', 'ls > a.txt', 'ls && rm a', 'wsl rm a', 'wsl ls "; rm a"', 'docker inspect app', 'docker exec app ls', 'printenv', 'echo "$(rm a)"'])
    check(`write: asks: ${c}`, needsApproval('write', 'Bash', { command: c }, folder).ask);
check('a secret behind wsl, docker exec or bash -c refused in every level', ['wsl cat .env', 'wsl -d Debian -- bash -c "cat /home/x/.env"', 'docker exec app cat .env', 'bash -c "cat .env"']
    .every((c) => needsApproval('never', 'Bash', { command: c }, folder).deny === true));
check('never: nothing asks', !needsApproval('never', 'Bash', { command: 'rm -rf /' }, folder).ask);
check('risky: reading MCP tool asks too, the name says nothing about the content', needsApproval('risky', 'mcp__github__list_issues', {}, folder).ask
    && needsApproval('risky', 'mcp__claude_ai_Gmail__search_threads', {}, folder).ask && needsApproval('risky', 'mcp__coolify__get_env_values', {}, folder).ask);
check('MCP resource tools ask in risky and write, free in never', ['ListMcpResourcesTool', 'ReadMcpResourceTool'].every((tool) =>
    needsApproval('risky', tool, { server: 'gmail' }, folder).ask && needsApproval('write', tool, {}, folder).ask && !needsApproval('never', tool, {}, folder).ask));
check('tool allowed for the bot: free in risky and write', !needsApproval('risky', 'mcp__claude_ai_Gmail__search_threads', {}, folder, ['mcp__claude_ai_Gmail__search_threads']).ask
    && !needsApproval('write', 'mcp__github__create_issue', {}, folder, ['mcp__github__create_issue']).ask);
check('allowing one tool leaves the others of the server asking', needsApproval('risky', 'mcp__github__create_issue', {}, folder, ['mcp__github__list_issues']).ask);
check('an MCP card names the step by its first text', approvalText('mcp__playwright__browser_navigate', { url: 'https://databento.com/signup' }).summary === 'playwright › browser_navigate – https://databento.com/signup'
    && approvalText('mcp__github__list_issues', {}).summary === 'github › list_issues');
check('a server pattern allows every tool of that server, no other server', !needsApproval('risky', 'mcp__playwright__browser_click', {}, folder, ['mcp__playwright__*']).ask
    && needsApproval('risky', 'mcp__github__create_issue', {}, folder, ['mcp__playwright__*']).ask && serverPattern('mcp__playwright__browser_navigate') === 'mcp__playwright__*');
check('only named MCP tools can be allowed for good', rememberable('mcp__github__list_issues') && !rememberable('mcp__acp__abc') && !rememberable('ReadMcpResourceTool')
    && !rememberable('mcp__openfolk__send_file') && !rememberable('Bash') && !rememberable('mcp__x'));
check('an ACP call stays asking even if listed', needsApproval('risky', 'mcp__acp__abc', {}, folder, ['mcp__acp__abc']).ask);
check('risky: writing MCP tool asks', needsApproval('risky', 'mcp__github__create_issue', {}, folder).ask);
check('own tools free', !needsApproval('write', 'mcp__openfolk__send_file', {}, folder).ask);

// read: a support bot reads and answers, everything else is refused without a card
const readOnly = (tool: string, input: Record<string, unknown> = {}, allowed: string[] = []) => needsApproval('read', tool, input, folder, allowed);
check('read: reading tools free', ['Read', 'Grep', 'Glob', 'WebSearch', 'TodoWrite'].every((tool) => { const d = readOnly(tool); return !d.ask && !d.deny; }));
check('read: writing, shell and foreign services refused without asking',
    ['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell', 'mcp__github__create_issue', 'ReadMcpResourceTool'].every((tool) => { const d = readOnly(tool, { command: 'git status', file_path: path.join(folder, 'a.ts') }); return d.deny && !d.ask; }));
check('read: a tool allowed for good does not open the level', readOnly('mcp__github__create_issue', {}, ['mcp__github__create_issue']).deny === true);
check('read: own tools and questions to the user stay', !readOnly('mcp__openfolk__send_file').deny && readOnly('AskUserQuestion').ask);
check('read: secrets stay unread', readOnly('Read', { file_path: path.join(folder, '.env') }).deny === true);

// ACP: unknown kinds are named after free text and ask; own tools only by name and without a concrete kind
const listing = acpTool({ toolCallId: 'a', title: 'list and delete old branches', kind: 'other' })!;
check('ACP unknown kind with a "list" title asks', listing.name.startsWith('mcp__acp__') && needsApproval('risky', listing.name, listing.input, folder).ask, listing.name);
const shell = acpTool({ toolCallId: 'b', title: 'Run send_file.sh', kind: 'execute', rawInput: { command: './send_file.sh' } }, ['send_file'])!;
check('ACP shell command mentioning an own tool stays a shell command', shell.name !== 'mcp__openfolk__send_file', shell.name);
const edit = acpTool({ toolCallId: 'c', title: 'openfolk: send_file', kind: 'edit', locations: [{ path: 'C:/www/project/a.ts' }] }, ['send_file'])!;
check('ACP edit titled like an own tool stays an edit', edit.name === 'Write', edit.name);
const mention = acpTool({ toolCallId: 'd', title: 'Tell me about send_file', kind: 'other' }, ['send_file'])!;
check('ACP title only mentioning an own tool is not one', mention.name !== 'mcp__openfolk__send_file', mention.name);
check('ACP own tool by title "openfolk: name"', acpTool({ toolCallId: 'e', title: 'openfolk: send_file', kind: 'other' }, ['send_file'])!.name === 'mcp__openfolk__send_file');
check('ACP own tool by exact name', acpTool({ toolCallId: 'f', name: 'remember_fact', title: 'Remember', kind: 'other' }, ['remember_fact'])!.name === 'mcp__openfolk__remember_fact');

// The user's RULES.md: a change asks in every level that may write, "never" too; reading it stays free
for (const level of ['never', 'risky', 'write'] as const) {
    const d = needsApproval(level, 'Edit', { file_path: path.join(folder, 'RULES.md'), old_string: 'a', new_string: 'b' }, folder);
    check(`${level}: editing RULES.md asks`, d.ask && !d.deny && /RULES\.md/.test(d.reason ?? ''), d);
}
check('read: changing RULES.md refused like every write', needsApproval('read', 'Write', { file_path: path.join(folder, 'RULES.md') }, folder).deny === true);
check('one level up, in lower case, in a Codex patch', needsApproval('never', 'Write', { file_path: 'C:/www/rules.md' }, folder).ask
    && needsApproval('never', 'Edit', { files: [path.join(folder, 'a.ts'), path.join(folder, 'RULES.md')] }, folder).ask);
const shellAsks = (command: string, tool = 'Bash') => needsApproval('never', tool, { command }, folder).ask;
check('shell: redirect, rm, Set-Content, sed -i and git checkout ask',
    shellAsks('echo x > RULES.md') && shellAsks('echo x >> ../RULES.md') && shellAsks('rm RULES.md') && shellAsks('Set-Content -Path RULES.md -Value x', 'PowerShell')
    && shellAsks('sed -i s/a/b/ RULES.md') && shellAsks('git checkout HEAD~1 -- RULES.md'));
check('shell: reading RULES.md free', !shellAsks('cat RULES.md') && !shellAsks('git diff RULES.md') && !shellAsks('Get-Content C:\\www\\RULES.md', 'PowerShell'));
check('Read RULES.md free, a file of a similar name free', !needsApproval('never', 'Read', { file_path: path.join(folder, 'RULES.md') }, folder).ask
    && !needsApproval('never', 'Write', { file_path: path.join(folder, 'MY-RULES.md.bak') }, folder).ask && !needsApproval('never', 'Write', { file_path: path.join(folder, 'BUSINESS_RULES.md') }, folder).ask);

// The warning line of a card (#58): one kind of risk per card, none for an ordinary change
const risk = (command: string, tool = 'Bash') => approvalRisk(tool, { command }, folder);
check('risk: deleting and resetting cannot be undone', risk('git reset --hard HEAD~1') === 'irreversible' && risk('rm -rf /tmp/x') === 'irreversible'
    && risk('Remove-Item -Recurse C:/data', 'PowerShell') === 'irreversible' && risk('mysql -e "DROP TABLE users"') === 'irreversible');
check('risk: push, deploy, ssh and foreign MCP leave this machine', risk('git push origin main') === 'leaves' && risk('npm run deploy') === 'leaves'
    && risk('ssh host ls') === 'leaves' && approvalRisk('mcp__zernio__post', {}, folder) === 'leaves');
check('risk: a force push cannot be undone', risk('git push --force origin main') === 'irreversible');
check('risk: rights, tasks and secrets change security', risk('icacls C:/x /grant Everyone:F') === 'security' && risk('schtasks /create /tn x /tr y') === 'security'
    && approvalRisk('Write', { file_path: path.join(folder, '.env') }, folder) === 'security');
check('risk: none for an ordinary command or file', risk('npm test') === undefined && approvalRisk('Write', { file_path: path.join(folder, 'a.ts') }, folder) === undefined
    && approvalRisk('Write', { file_path: path.join(folder, '.env.sample') }, folder) === undefined);

// The bot's own scratch folder (#72): snapshots, screenshots and helper files there ask in no level that writes
{
    const fs = await import('node:fs');
    const os = await import('node:os');
    const { removeTree } = await import('./remove-tree.ts');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'policy-tmp-'));
    const bot = path.join(root, 'bot');
    const outside = path.join(root, 'outside');
    fs.mkdirSync(path.join(bot, '.openfolk', 'tmp'), { recursive: true });
    fs.mkdirSync(outside);
    let junction = false;
    try { fs.symlinkSync(outside, path.join(bot, '.openfolk', 'tmp', 'out'), 'junction'); junction = true; } catch { /* no links on this system */ }
    const snap = 'mcp__playwright__browser_snapshot';
    for (const level of ['risky', 'write'] as const) {
        check(`${level}: snapshot into .openfolk/tmp free`, !needsApproval(level, snap, { filename: '.openfolk/tmp/billing_snapshot.yml' }, bot).ask);
        check(`${level}: … also absolute`, !needsApproval(level, snap, { filename: path.join(bot, '.openfolk', 'tmp', 'a.yml') }, bot).ask);
        check(`${level}: snapshot without a file free`, !needsApproval(level, snap, {}, bot).ask);
        check(`${level}: DevTools screenshot into tmp free`, !needsApproval(level, 'mcp__chrome-devtools__take_screenshot', { filePath: '.openfolk/tmp/s.png' }, bot).ask);
        check(`${level}: Write into tmp free`, !needsApproval(level, 'Write', { file_path: path.join(bot, '.openfolk', 'tmp', 'helper.py') }, bot).ask);
        check(`${level}: snapshot elsewhere in the folder asks`, needsApproval(level, snap, { filename: 'report.yml' }, bot).ask);
        check(`${level}: snapshot with .. out of tmp asks`, needsApproval(level, snap, { filename: '.openfolk/tmp/../../x.yml' }, bot).ask
            && needsApproval(level, snap, { filename: '.openfolk/tmp/../tmp/x.yml' }, bot).ask);
        check(`${level}: snapshot outside the folder asks`, needsApproval(level, snap, { filename: path.join(outside, 'x.yml') }, bot).ask);
        if (junction) check(`${level}: through a junction out of tmp asks`, needsApproval(level, snap, { filename: '.openfolk/tmp/out/x.yml' }, bot).ask
            && needsApproval(level, 'Write', { file_path: path.join(bot, '.openfolk', 'tmp', 'out', 'x.py') }, bot).ask);
        check(`${level}: a click still asks`, needsApproval(level, 'mcp__playwright__browser_click', { element: 'Pay', ref: 'e1' }, bot).ask);
        check(`${level}: an address still asks`, needsApproval(level, 'mcp__playwright__browser_navigate', { url: 'https://example.com' }, bot).ask);
        check(`${level}: a foreign server's snapshot asks`, needsApproval(level, 'mcp__other__browser_snapshot', { filename: '.openfolk/tmp/x.yml' }, bot).ask);
    }
    check('write: Write elsewhere in the folder still asks', needsApproval('write', 'Write', { file_path: path.join(bot, 'a.ts') }, bot).ask);
    check('write: a .env in tmp still asks', needsApproval('write', 'Write', { file_path: path.join(bot, '.openfolk', 'tmp', '.env') }, bot).ask);
    check('read: tmp gives no right to write', needsApproval('read', 'Write', { file_path: path.join(bot, '.openfolk', 'tmp', 'a.py') }, bot).deny === true);
    removeTree(root);
}

if (failures) process.exit(1);
console.log('all tests passed');
