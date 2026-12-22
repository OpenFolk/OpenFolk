// Apply the chosen appearance before the first paint (no flash); without a choice the system decides.
// A file of its own instead of an inline script, so the Content Security Policy works without 'unsafe-inline'.
try {
    const t = localStorage.getItem('openfolk-theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
    // color of the own messages; an unknown name has no rule and leaves the default
    const b = localStorage.getItem('openfolk-bubble');
    if (b && /^[a-z]+$/.test(b)) document.documentElement.dataset.bubble = b;
    // the accent line per bot (bot-accent.js), on unless switched off on this device
    if (localStorage.getItem('openfolk-bot-accent') === 'off') document.documentElement.dataset.botAccent = 'off';
    // marking single answers open or done (chat-features.js), on unless switched off on this device
    if (localStorage.getItem('openfolk-message-marks') === 'off') document.documentElement.dataset.marks = 'off';
} catch { /* private mode */ }
