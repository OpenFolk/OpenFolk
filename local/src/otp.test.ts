// Tests for one-time passwords (otp.ts):  node local/src/otp.test.ts
// The codes against the table of RFC 6238, what is taken as a setup secret and what is not.
import { isOtp, otpAddress, otpCode, otpSecret } from './otp.ts';

let failures = 0;
const check = (name: string, ok: boolean, info?: unknown) => { console.log(`${ok ? 'ok    ' : 'FAILED'} ${name}${ok || info === undefined ? '' : ` (is ${JSON.stringify(info)})`}`); if (!ok) failures++; };

const S1 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const S256 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA';
const S512 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNA';
const url = (secret: string, algorithm: string) => `otpauth://totp/x?secret=${secret}&digits=8&algorithm=${algorithm}`;
const table: [number, string, string, string][] = [[59, '94287082', '46119246', '90693936'], [1111111109, '07081804', '68084774', '25091201'], [20000000000, '65353130', '77737706', '47863826']];
for (const [t, a, b, c] of table) {
    const got = [otpCode(url(S1, 'SHA1'), t * 1000), otpCode(url(S256, 'SHA256'), t * 1000), otpCode(url(S512, 'SHA512'), t * 1000)];
    check(`RFC 6238 at ${t}`, got.join() === [a, b, c].join(), got);
}
check('six digits, 30 seconds and SHA1 by default', otpCode(`otpauth://totp/x?secret=${S1}`, 59_000) === '287082');
check('another period', otpCode(`otpauth://totp/x?secret=${S1}&period=60`, 119_000) === otpCode(`otpauth://totp/x?secret=${S1}`, 59_000));
check('the secret as a website prints it', otpAddress(' gezd-gnbv gy3t qojq ') === 'otpauth://totp/OpenFolk?secret=GEZDGNBVGY3TQOJQ' && otpSecret(otpAddress(S1)) === S1); // gitleaks:allow (the RFC 6238 test secret)
check('an address stays as it is', otpAddress(url(S1, 'SHA1')) === url(S1, 'SHA1'));
check('no setup secret: a code, a password, a counter-based one, a broken address', ['123456', 'hunter2-secret-0189', `otpauth://hotp/x?secret=${S1}`, 'otpauth://totp/x', 'otpauth://totp/x?secret=1'].every((x) => otpAddress(x) === ''));
check('an ordinary value is none, and has no code', !isOtp(S1) && !isOtp('op://a/b/c') && otpCode('hunter2') === '');
if (failures) process.exit(1);
