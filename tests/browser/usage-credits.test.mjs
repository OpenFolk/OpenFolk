// The usage credits of a Claude sign-in (a Team seat, 2026-12-17) on the status page under the plan's bars: on them
// right now with the month's sum, used up, not allowed for the seat; nothing for a plan without credits.
export default async function ({ start, check }) {
    const h = await start({ online: ['desk'] });
    const p = h.page;
    await p.click('[data-tab=machines]');
    const later = Math.floor(Date.now() / 1000) + 86400;
    const usage = (overage, status = 'allowed') => h.push({ type: 'usage', usage: {
        status, fiveHour: { utilization: status === 'rejected' ? 1 : 0.4, resetsAt: later }, sevenDay: { utilization: 0.5, resetsAt: later },
        ...(status === 'rejected' ? { resetsAt: later } : {}), ...(overage ? { overage } : {}), updatedAt: new Date().toISOString(),
    } });
    const line = () => p.evaluate(() => document.querySelector('#usage .usage-credits')?.textContent || '');

    await usage(undefined);
    await h.wait(100);
    check('a plan without credits: no line', (await line()) === '');
    await usage({ active: false, status: 'rejected', disabledReason: 'overage_not_provisioned' });
    await h.wait(100);
    check('credits not provisioned (a personal plan): no line either', (await line()) === '');

    await usage({ active: true, status: 'allowed', spentMonthUsd: 12.5 });
    await h.wait(100);
    check('on the credits: says so with the month\'s sum', (await line()).includes('usage credits') && (await line()).includes('12.50'), await line());
    check('… not as a limit', !(await p.evaluate(() => document.querySelector('#usage .usage-credits').classList.contains('limit'))));

    await usage({ active: false, status: 'rejected', disabledReason: 'out_of_credits', reason: 'empty', spentMonthUsd: 100 }, 'rejected');
    await h.wait(100);
    check('used up: says so, next to the limit line', (await line()) === 'Usage credits used up' && (await p.locator('#usage .limit').count()) === 2, await line());

    await usage({ active: false, status: 'rejected', disabledReason: 'member_zero_credit_limit', reason: 'off' }, 'rejected');
    await h.wait(100);
    check('not allowed for the seat: says so', (await line()) === 'Usage credits not allowed for this seat', await line());

    await usage({ active: false, status: 'allowed', spentMonthUsd: 3 });
    await h.wait(100);
    check('off them again: the month\'s sum stays visible', (await line()).includes('this month') && (await line()).includes('3.00'), await line());
    check('no errors', h.errors.length === 0, h.errors);
}
