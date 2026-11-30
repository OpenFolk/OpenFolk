def rep(p, a, b):
    s = open(p, encoding='utf-8', newline='').read()
    assert a in s, (p, a[:70])
    open(p, 'w', encoding='utf-8', newline='').write(s.replace(a, b, 1))

P = 'shared/protocol.ts'
rep(P, """    /** Missions whose whole team may use the entry, set in the vault or in a mission's settings; missing = none */
    missions?: string[];
    createdAt: string;
    updatedAt: string;
}""", """    /** Missions whose whole team may use the entry, set in the vault or in a mission's settings; missing = none */
    missions?: string[];
    /** The bot that put it there with vault_add; missing = the user in the app */
    by?: string;
    /** Where that bot took the value from (a .env file and key, a file), never the value; missing = typed in */
    source?: string;
    createdAt: string;
    updatedAt: string;
}""")

V = 'local/src/vault.ts'
rep(V, """/** Creates or changes an entry; throws a VaultError with the reason when the input is not acceptable. */
export function saveVaultEntry(input: VaultEntryInput): VaultEntry {""", """/**
 * Creates or changes an entry; throws a VaultError with the reason when the input is not acceptable. `origin`: the bot
 * and source of vault_add, set by the backend only; otherwise an entry keeps the origin it has.
 */
export function saveVaultEntry(input: VaultEntryInput, origin?: { by: string; source?: string }): VaultEntry {""")
rep(V, """        id: at < 0 ? randomUUID().slice(0, 12) : entries[at].id, name, note, bots, ...(missions.length ? { missions } : {}), value,""",
    """        id: at < 0 ? randomUUID().slice(0, 12) : entries[at].id, name, note, bots, ...(missions.length ? { missions } : {}),
        ...originOf(origin ?? (at < 0 ? undefined : entries[at])),
        value,""")
rep(V, """/** Deletes an entry; a tombstone""", """/** The origin fields of an entry, without empty ones. */
function originOf(o: { by?: string; source?: string } | undefined): Pick<VaultEntry, 'by' | 'source'> {
    return { ...(o?.by ? { by: o.by } : {}), ...(o?.source ? { source: o.source.slice(0, 200) } : {}) };
}

/** Deletes an entry; a tombstone""")

B = 'local/src/bot-tools.ts'
rep(B, """    missionTool(s: BotSession, name: string, args: Record<string, unknown>): ToolText;""",
    """    missionTool(s: BotSession, name: string, args: Record<string, unknown>): ToolText;
    vaultAdd(s: BotSession, args: VaultAdd): ToolText;""")
rep(B, """        // Every bot can obtain a credential for a mission; without any mission the tools would only confuse""", """        tool(
            'vault_add',
            'Puts a credential into the vault of the account (Settings > Vault): an API token, a password of a service. It is yours from your next turn on as the '
            + 'environment variable of that name; the user decides in the app which other bots may use it. Take the value from a .env file or a file in your folder '
            + '(from_env, from_file) instead of reading it yourself: then it never appears in the chat. Give value only if you have it anyway. You replace only '
            + 'entries you added yourself. Names of the engines (ANTHROPIC_, OPENAI_, GH_TOKEN ...) are refused.',
            {
                name: z.string().min(2).max(64).describe('Name of the environment variable, e.g. ALLINKL_KAS_PASSWORD'),
                note: z.string().max(200).optional().describe('What it is for and where it came from, without the value'),
                from_env: z.object({ file: z.string().max(500).describe('Path of the .env file, relative to your folder or absolute inside it'), key: z.string().max(100) }).optional()
                    .describe('Read the value from this key of a .env file in your folder'),
                from_file: z.string().max(500).optional().describe('Read the value as the whole content of this file in your folder (a key file, say)'),
                value: z.string().min(6).max(4000).optional().describe('The value itself, only when you have it anyway'),
            },
            async (args) => host.vaultAdd(s, args),
        ),
        // Every bot can obtain a credential for a mission; without any mission the tools would only confuse""")
s = open(B, encoding='utf-8', newline='').read()
i = s.index("export interface ToolHost")
s = s[:i] + """/** vault_add: the value from exactly one of from_env, from_file or value. */
export interface VaultAdd {
    name: string;
    note?: string;
    from_env?: { file: string; key: string };
    from_file?: string;
    value?: string;
}

""" + s[i:]
open(B, 'w', encoding='utf-8', newline='').write(s)

S = 'local/src/session.ts'
rep(S, """        case 'mcp__openfolk__vault_store':
            return shorten(s('name'));""", """        case 'mcp__openfolk__vault_store':
            return shorten(s('name'));
        case 'mcp__openfolk__vault_add': {
            const env = i.from_env as { file?: string; key?: string } | undefined;
            return shorten(`${s('name')}${env ? ` ← ${env.file ?? ''} ${env.key ?? ''}` : s('from_file') ? ` ← ${s('from_file')}` : ''}`);
        }""")

A = 'local/src/agent.ts'
rep(A, """        missionTool: (s, name, args) => {""", """        vaultAdd: (s, args) => this.vaultAdd(s, args),
        missionTool: (s, name, args) => {""")
rep(A, """    /** The vault's entries without their values; another account gets an empty list. */""", r"""    /**
     * vault_add: a bot puts a credential into the account's vault, for itself only; the admin shares it with other bots
     * in the app. The value comes from a .env key or a file in the bot's folder, read here, so it never passes the
     * model; the answer and the chat line name the entry, never the value.
     */
    private vaultAdd(s: BotSession, a: VaultAdd): ToolText {
        if (!this.mayVault()) return toolText('Only bots of an admin account put credentials into the vault.', true);
        if ([a.from_env, a.from_file, a.value].filter((x) => x !== undefined).length !== 1) return toolText('Give exactly one of from_env, from_file or value.', true);
        const inFolder = (p: string) => {
            const abs = path.resolve(s.bot.folder, p);
            if (!isUnder(abs, s.bot.folder)) throw new Error(`${p} is not inside your folder ${s.bot.folder}.`);
            return abs;
        };
        const rel = (abs: string) => path.relative(s.bot.folder, abs).split(path.sep).join('/');
        let value = a.value ?? '';
        let source = '';
        try {
            if (a.from_env) {
                const file = inFolder(a.from_env.file);
                const env = dotenv.parse(fs.readFileSync(file));
                if (!Object.hasOwn(env, a.from_env.key)) return toolText(`${a.from_env.key} is not set in ${a.from_env.file}.`, true);
                value = env[a.from_env.key];
                source = `${rel(file)} ${a.from_env.key}`;
            } else if (a.from_file) {
                const file = inFolder(a.from_file);
                value = fs.readFileSync(file, 'utf8').trim();
                source = rel(file);
            }
        } catch (e) {
            return toolText((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'That file does not exist.' : (e as Error).message, true);
        }
        const name = a.name.trim().toUpperCase();
        const existing = vaultEntries().find((e) => e.name === name);
        if (existing && existing.by !== s.bot.id) return toolText(`There is an entry ${name} already that you did not add; choose another name or ask the user.`, true);
        try {
            saveVaultEntry({ id: existing?.id ?? '', name, note: (a.note ?? existing?.note ?? '').trim().slice(0, 200), bots: existing?.bots ?? [s.bot.id], value }, { by: s.bot.id, source });
        } catch (e) {
            return toolText(e instanceof VaultError ? vaultErrorText(e) : (e as Error).message, true);
        }
        console.log(`vault: ${name} ${existing ? 'replaced' : 'added'} by ${s.bot.id}${source ? ` from ${source}` : ''}`);
        this.entry(s.currentTurn?.chatId ?? s.bot.id, { role: 'event', text: t(existing ? 'events.vaultReplaced' : 'events.vaultAdded', { bot: s.bot.name, name }), ts: new Date().toISOString() });
        this.vaultChanged();
        return toolText(`${existing ? 'Replaced' : 'Added'} ${name} in the vault. You have it as the environment variable ${name} from your next turn on; the user shares it with other bots under Settings > Vault. Do not repeat the value anywhere.`);
    }

    /** The vault's entries without their values; another account gets an empty list. */""")

I = 'local/src/i18n.ts'
rep(I, """    'events.folded': '{bot} reads this while working""", """    'events.vaultAdded': '{bot} put {name} into the vault (only for {bot} until you share it under Settings › Vault).',
    'events.vaultReplaced': '{bot} replaced the value of {name} in the vault.',
    'events.folded': '{bot} reads this while working""")
rep(I, """    'events.folded': '{bot} liest das während""", """    'events.vaultAdded': '{bot} hat {name} im Tresor abgelegt (nur für {bot}, bis du ihn unter Einstellungen › Tresor freigibst).',
    'events.vaultReplaced': '{bot} hat den Wert von {name} im Tresor ersetzt.',
    'events.folded': '{bot} liest das während""")

J = 'webapp/js/vault.js'
rep(J, """        text.append(node('strong', '', e.name), node('span', '', [e.note, botsText(e.bots), when].filter(Boolean).join(' · ')));""",
    """        // put there by a bot (vault_add): who, and where it took the value from
        const by = e.by ? t('vault.byBot', { bot: state.bots.find((b) => b.id === e.by)?.name ?? e.by }) + (e.source ? ` (${e.source})` : '') : '';
        text.append(node('strong', '', e.name), node('span', '', [e.note, botsText(e.bots), by, when].filter(Boolean).join(' · ')));""")
rep('webapp/i18n/en.js', "    'vault.noBot': 'no bot',", "    'vault.noBot': 'no bot',\n    'vault.byBot': 'added by {bot}',")
rep('webapp/i18n/de.js', "    'vault.noBot': 'kein Bot',", "    'vault.noBot': 'kein Bot',\n    'vault.byBot': 'abgelegt von {bot}',")
print('ok')
