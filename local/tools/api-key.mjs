// apiKeyHelper of the Claude Code CLI when Claude signs in with the machine's API key: prints the key the backend
// put into the CLI's environment (from the machine settings; KEY_VAR in local/src/auth.ts).
// Via the helper because the CLI otherwise prefers an existing subscription login, and under its own name because the
// CLI reports ANTHROPIC_API_KEY as the source whenever that variable is set.
process.stdout.write(process.env.OPENFOLK_CLAUDE_API_KEY ?? '');
