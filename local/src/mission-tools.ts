// The tools of the bots in a mission's team (Mission Control). Only bots in an active mission get them; the logic is
// in mission-control.ts. What limits a mission (budget, autonomy, rules, guardrails, kill switch) has no tool on
// purpose: only the user's frames change it, so nothing a bot reads can talk it into raising a limit.

import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { ToolHost } from './bot-tools.ts';
import type { BotSession } from './session.ts';
import { TONE_MAX } from '../../shared/protocol.ts';

const mission = z.string().max(80).optional().describe('Id or name of the mission; only needed when you are in several');

/**
 * vault_store is for every bot of the account, not only a mission's team: the user may ask any bot (one with the access
 * to a hosting or mail provider, say) to obtain a credential for a mission. A bot outside the team adds new entries
 * only; a team member replaces its mission's entries too.
 */
export function vaultStoreTool(s: BotSession, host: ToolHost) {
    return tool(
        'vault_store',
        'Puts a credential obtained for a mission (an API key, a password of a mailbox or an account made for it) into the vault of that mission: from the next turn on every '
        + 'team member has it as an environment variable of that name, blacked out from every chat. Use this instead of writing a key into a file, a message or a note. '
        + 'A team member may replace a value under the same name; a bot outside the team only adds new names. Names of the engines (ANTHROPIC_, OPENAI_, GH_TOKEN …) are refused.',
        {
            mission: z.string().max(80).optional().describe('Id or name of the mission (list_missions); only needed when it is not clear from where you are'),
            name: z.string().min(2).max(64).describe('Name of the environment variable, e.g. ALPACA_API_KEY'),
            value: z.string().min(6).max(4000), note: z.string().max(200).optional().describe('What it is for and where it came from, without the value'),
            url: z.string().max(500).optional().describe('The website of the provider, e.g. https://databento.com: for an account the team made, its pages and subdomains then count as the mission\'s account, where the team\'s browser steps need no approval card (ordering and paying still do)'),
        },
        async (args) => host.missionTool(s, 'vault_store', args),
    );
}

/** The missions of the account by id, name and status, for a bot outside every team that is asked to help one. */
export function listMissionsTool(s: BotSession, host: ToolHost) {
    return tool('list_missions', 'Lists the missions of the account with id, name, status and team, e.g. to name one in vault_store.', {}, async () => host.missionTool(s, 'list_missions', {}));
}

export function missionTools(s: BotSession, host: ToolHost) {
    const call = (name: string) => async (args: Record<string, unknown>) => host.missionTool(s, name, args);
    return [
        tool('mission_state', 'The state of your mission: goal, success and abort criteria, autonomy and what needs approval, guardrails, budget, team, milestones, tasks with results, open requests and recent events.',
            { mission }, call('mission_state')),
        tool(
            'mission_plan',
            'Supervisor only: creates or changes milestones and tasks of the mission. A task without id is new; with id it changes that one. '
            + 'Give every task one assignee from the team and the tasks it depends on. status "cancelled" takes a task off the plan, "open" opens a failed one again.',
            {
                mission,
                milestones: z.array(z.object({
                    id: z.string().max(40).optional(), title: z.string().max(200).optional(), due: z.string().max(10).optional().describe('YYYY-MM-DD'), done: z.boolean().optional(),
                })).max(30).optional(),
                tasks: z.array(z.object({
                    id: z.string().max(40).optional(), title: z.string().max(200).optional(), detail: z.string().max(4000).optional(),
                    assignee: z.string().max(80).optional().describe('Bot id of a team member'), milestone: z.string().max(40).optional(),
                    depends_on: z.array(z.string().max(40)).max(20).optional(), status: z.enum(['open', 'cancelled']).optional(),
                })).max(30).optional(),
                progress: z.number().min(0).max(100).optional().describe('Overall progress in percent, if the milestones do not say it well'),
            },
            call('mission_plan'),
        ),
        tool(
            'mission_delegate',
            'Supervisor only: hands a task to its assignee. It gets the task in its main chat (queued while it works on something else); its result comes back by itself and starts the next cycle. '
            + 'At autonomy level 1 the user approves each delegation first.',
            { mission, task: z.string().max(40).describe('Id of the task') },
            call('mission_delegate'),
        ),
        tool(
            'mission_task_update',
            'Reports on a task of yours: running, blocked (with what blocks it), done or failed, with a note. Your final answer delivers the result anyway; use this for progress and blockers.',
            { mission, task: z.string().max(40), status: z.enum(['running', 'blocked', 'done', 'failed']).optional(), note: z.string().max(4000).optional() },
            call('mission_task_update'),
        ),
        tool(
            'mission_decide',
            'Supervisor only: records a decision in the mission\'s decision history: what was decided, why, and which data it rests on (sources, numbers, results).',
            { mission, decision: z.string().max(1000), reason: z.string().max(2000).optional(), data: z.string().max(2000).optional() },
            call('mission_decide'),
        ),
        tool('mission_result', 'Records a result of the mission for the user (a finding, a deliverable, a number), optionally with a file in the project folder.',
            { mission, result: z.string().max(4000), file: z.string().max(500).optional().describe('Path in the project folder') }, call('mission_result')),
        tool(
            'mission_event',
            'Reports something the supervisor should react to (a run finished, a limit reached, a source failed). From a team member it starts a cycle; critical marks it red for the user.',
            { mission, text: z.string().max(1000), critical: z.boolean().optional() },
            call('mission_event'),
        ),
        tool(
            'mission_request_approval',
            'Asks the user to approve an action before it is done (kind e.g. "external", "money", "limit" as the rules of the mission name them). '
            + 'The answer comes as an event into the next cycle; do nothing of it before.',
            { mission, kind: z.string().max(40), title: z.string().max(200).describe('What should happen, in one line'), detail: z.string().max(4000).optional().describe('Why, what it costs, what could go wrong') },
            call('mission_request_approval'),
        ),
        tool(
            'mission_add_member',
            'Supervisor only: adds a bot to the team for a need the work shows (a specialist the team lacks). The bot is made in the project folder with the '
            + 'role and working instructions given, reaches the team and has the mission tools; from the next cycle on it takes tasks. The team is at most eight.',
            {
                mission, name: z.string().min(1).max(60).describe('A first name, like the others of the team'), area: z.string().max(60).optional().describe('Field of work, one word'),
                role: z.string().max(200).describe('What it does in the mission, one line'), tone: z.string().max(TONE_MAX).optional().describe('Working instructions: what it does, what it never does, how it reports'),
                voice: z.enum(['female', 'male']).optional(),
            },
            call('mission_add_member'),
        ),
        tool(
            'mission_add_tool',
            'Adds an MCP tool server to the project (.mcp.json in the folder): a program to run (command, args) or an http/sse address (url). The sessions of the whole team get '
            + 'its tools as mcp__<name>__<tool> after their current turn. Secrets go into env as references to the vault like ${NAME}, never as values. '
            + 'Prefer a script in the folder where a CLI or an API call does; remove=true takes a server out.',
            {
                mission, name: z.string().min(1).max(40).describe('a-z, 0-9, _ and -'), command: z.string().max(300).optional(), args: z.array(z.string().max(500)).max(20).optional(),
                env: z.record(z.string().max(64), z.string().max(500)).optional(), url: z.string().max(500).optional(), type: z.enum(['http', 'sse']).optional(), remove: z.boolean().optional(),
            },
            call('mission_add_tool'),
        ),
        tool(
            'mission_propose_change',
            'Supervisor only: proposes a change of the mission\'s frame to the user: the goal, the success or abort criteria, a guardrail, the token budget or the '
            + 'schedule, with the findings and numbers it rests on. Use it when the team\'s own analysis shows a criterion unreachable within the guardrails, a limit '
            + 'too tight for the work, or a guardrail in the way of the goal; do not carry on toward a goal you found unreachable. Nothing changes before the user '
            + 'allows; the answer comes as an event into the next cycle.',
            {
                mission, reason: z.string().max(2000).describe('What the team found, with the numbers'),
                goal: z.string().max(4000).optional(), successCriteria: z.array(z.string().max(500)).max(10).optional(), abortCriteria: z.array(z.string().max(500)).max(10).optional(),
                guardrails: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.boolean(), z.null()])).optional().describe('Keys to set; null removes one'),
                budget: z.object({ costUsd: z.number().nonnegative().optional(), turns: z.number().int().nonnegative().optional(), turnsPerDay: z.number().int().nonnegative().optional() }).optional(),
                cadence: z.string().max(100).optional().describe('Cron for scheduled cycles, "" for none'),
            },
            call('mission_propose_change'),
        ),
        tool(
            'mission_recommend',
            'Supervisor only: recommends pausing, completing, cancelling or failing the mission, with the reason. Pausing happens at once; the others need the user\'s approval unless the autonomy allows them.',
            { mission, action: z.enum(['pause', 'complete', 'cancel', 'fail']), reason: z.string().max(2000) },
            call('mission_recommend'),
        ),
    ];
}
