// Tests for browser steps in a mission's own accounts (#71):  node local/src/mission-accounts.test.ts
import { accountOf, accountStep, browserStep } from './mission-accounts.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`); if (!ok) failures++; };

const hosts = ['databento.com'];
const pw = (step: string) => `mcp__playwright__${step}`;

check('browser steps of both servers; code and uploads are none', browserStep(pw('browser_click')) === 'browser_click' && browserStep('mcp__chrome-devtools__fill') === 'fill'
    && !browserStep(pw('browser_evaluate')) && !browserStep(pw('browser_run_code_unsafe')) && !browserStep(pw('browser_file_upload')) && !browserStep('Bash'));
check('account: the host and its subdomains, not a look-alike', accountOf('https://app.databento.com/x', hosts) === 'databento.com' && accountOf('https://www.databento.com', hosts) === 'databento.com'
    && !accountOf('https://databento.com.evil.example/', hosts) && !accountOf('https://notdatabento.com/', hosts) && !accountOf('file:///C:/x', hosts));

check('going to the account: no card', accountStep(pw('browser_navigate'), { url: 'https://databento.com/signin' }, ['https://www.google.com/'], hosts) === 'databento.com');
check('going elsewhere: card', accountStep(pw('browser_navigate'), { url: 'https://shop.example.com/' }, [], hosts) === null);
check('going to its checkout: card', accountStep(pw('browser_navigate'), { url: 'https://databento.com/checkout?plan=pro' }, [], hosts) === null);

const onAccount = ['https://databento.com/portal/keys', 'about:blank'];
check('a click on the account: no card', accountStep(pw('browser_click'), { element: 'Create API key button', ref: 'e12' }, onAccount, hosts) === 'databento.com');
check('setting a spending limit on the billing page: no card', accountStep(pw('browser_type'), { element: 'Monthly spend limit', ref: 'e3', text: '50' }, ['https://databento.com/portal/billing'], hosts) === 'databento.com');
check('signing in with the devtools server: no card', accountStep('mcp__chrome-devtools__fill', { uid: '1_4', value: 'mission@example.com' }, onAccount, hosts) === 'databento.com');
check('"Upgrade to Pro": card', accountStep(pw('browser_click'), { element: 'Upgrade to Pro', ref: 'e7' }, onAccount, hosts) === null);
check('German purchase words: card', accountStep(pw('browser_click'), { element: 'Zahlungspflichtig bestellen', ref: 'e7' }, onAccount, hosts) === null);
check('a card number typed: card', accountStep(pw('browser_type'), { element: 'Field', ref: 'e1', text: '4242 4242 4242 4242' }, onAccount, hosts) === null);
check('a form with card data: card', accountStep(pw('browser_fill_form'), { fields: [{ name: 'Card number', type: 'textbox', ref: 'e1', value: 'x' }] }, onAccount, hosts) === null);
check('on a payment page anything: card', accountStep(pw('browser_click'), { element: 'Continue', ref: 'e2' }, ['https://databento.com/payment-method'], hosts) === null);
check('another tab outside the account: card', accountStep(pw('browser_click'), { element: 'Save', ref: 'e2' }, [...onAccount, 'https://mail.example.com/'], hosts) === null);
check('no page known (another browser): card', accountStep(pw('browser_click'), { element: 'Save', ref: 'e2' }, [], hosts) === null);
check('no accounts: card', accountStep(pw('browser_click'), { element: 'Save', ref: 'e2' }, onAccount, []) === null);
check('not a browser step: card', accountStep('Bash', { command: 'curl https://databento.com' }, onAccount, hosts) === null);

console.log(failures ? `${failures} failed` : 'all tests passed');
if (failures) process.exit(1);
