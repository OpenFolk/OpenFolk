// @ts-check
/**
 * The marketplace (a tab of "Agents" next to the team map): agents one can hire, each shown as a CV of someone looking for a job.
 * While the marketplace is open the agents come from its service (market-live.js); closed or out of reach, the page
 * shows the fixed examples below as a preview, and nothing can be hired ("coming soon").
 */
import { $, node } from './core.js';
import { i18n, t } from './i18n.js';
import { accessLine, agentActions, askMarket, codeForm, marketAgents } from './market-live.js';
import { showPage } from './menus.js';
import { ENGINE_NAMES } from './packages.js';
import { askWorkshop, closeWorkshopAgent, openWorkshopAgent, renderWorkshopAgent, workshopSection } from './workshop.js';

/**
 * @typedef {{ role: string, category: string, headline: string, letter: string[], tasks: string[],
 *   needs: [string, string][], strengths: [string, number][], tools: string[] }} AgentText
 * @typedef {{ id: string, name: string, photo: string, de: AgentText, en: AgentText }} Agent
 * @typedef {import('../../shared/protocol.ts').MarketAgent} MarketAgent
 */

/** @type {Agent[]} */
const AGENTS = [
    {
        id: 'clara', name: 'Clara', photo: 'market/clara.jpg',
        de: {
            role: 'Assistenz der Geschäftsführung', category: 'Büro & Verwaltung', headline: 'Ich halte Ihnen den Rücken frei.',
            letter: ['Sehr geehrte Geschäftsführung,', 'ich sortiere Ihr Postfach, bereite Termine vor, schreibe Antworten im Entwurf und erinnere Sie an alles, was liegen bleibt. Was nach außen geht, lege ich Ihnen vor – gesendet wird erst, wenn Sie es freigeben.'],
            tasks: ['Posteingang morgens sichten und Wichtiges zusammenfassen', 'Antworten als Entwurf vorbereiten', 'Termine abstimmen und Unterlagen dazu bereitlegen', 'Protokolle schreiben und Aufgaben daraus verteilen', 'Fristen, Verträge und Wiedervorlagen im Blick halten', 'Freitags den Wochenbericht schicken'],
            needs: [['Ihr Postfach', 'Zugang legen Sie selbst im Tresor ab'], ['Ihren Kalender', 'lesen und Termine vorschlagen'], ['Zehn Minuten', 'für ein kurzes Einarbeitungsgespräch']],
            strengths: [['Organisation', 95], ['Schriftverkehr', 90], ['Terminplanung', 88], ['Recherche', 80]],
            tools: ['E-Mail', 'Kalender', 'Aufgaben', 'Browser', 'Dokumente', 'Routinen'],
        },
        en: {
            role: 'Executive assistant', category: 'Office & administration', headline: 'I keep your back free.',
            letter: ['Dear management,', 'I sort your inbox, prepare meetings, draft replies and remind you of everything that is left lying. Whatever goes out, I show you first – nothing is sent until you approve it.'],
            tasks: ['Go through the inbox every morning and sum up what matters', 'Prepare replies as drafts', 'Arrange meetings and lay out the papers for them', 'Write minutes and hand out the tasks from them', 'Keep an eye on deadlines, contracts and follow-ups', 'Send the weekly report on Fridays'],
            needs: [['Your mailbox', 'you put the access into the vault yourself'], ['Your calendar', 'to read it and propose meetings'], ['Ten minutes', 'for a short onboarding talk']],
            strengths: [['Organisation', 95], ['Correspondence', 90], ['Scheduling', 88], ['Research', 80]],
            tools: ['Email', 'Calendar', 'Tasks', 'Browser', 'Documents', 'Routines'],
        },
    },
    {
        id: 'paul', name: 'Paul', photo: 'market/paul.jpg',
        de: {
            role: 'Buchhaltung & Belege', category: 'Finanzen', headline: 'Jeder Beleg an seinem Platz.',
            letter: ['Guten Tag,', 'ich sammle Rechnungen aus Postfach und Portalen, ordne sie zu und halte offene Posten im Blick. Für Ihre Steuerberatung bereite ich alles so vor, dass keine Rückfragen kommen.'],
            tasks: ['Rechnungen aus Mails und Portalen einsammeln', 'Belege den Kontobewegungen zuordnen', 'Offene Posten und Mahnungen im Blick halten', 'Monatlich die Unterlagen für die Steuerberatung schnüren', 'Ausgaben nach Kategorien auswerten', 'Fehlende Belege freundlich nachfordern'],
            needs: [['Ihr Postfach', 'für eingehende Rechnungen'], ['Kontoauszüge', 'als Export oder Zugang im Tresor'], ['Ihren Kontenrahmen', 'damit die Zuordnung passt']],
            strengths: [['Genauigkeit', 97], ['Zahlen', 92], ['Ordnung', 90], ['Geduld', 85]],
            tools: ['E-Mail', 'Tabellen', 'Browser', 'Dokumente', 'Routinen'],
        },
        en: {
            role: 'Bookkeeping & receipts', category: 'Finance', headline: 'Every receipt in its place.',
            letter: ['Hello,', 'I collect invoices from your mailbox and portals, match them and keep an eye on open items. I prepare everything for your tax adviser so that no questions come back.'],
            tasks: ['Collect invoices from mails and portals', 'Match receipts to bank transactions', 'Keep an eye on open items and reminders', 'Bundle the papers for the tax adviser every month', 'Analyse expenses by category', 'Politely ask for missing receipts'],
            needs: [['Your mailbox', 'for incoming invoices'], ['Bank statements', 'as an export or access in the vault'], ['Your chart of accounts', 'so the matching fits']],
            strengths: [['Accuracy', 97], ['Numbers', 92], ['Order', 90], ['Patience', 85]],
            tools: ['Email', 'Spreadsheets', 'Browser', 'Documents', 'Routines'],
        },
    },
    {
        id: 'mara', name: 'Mara', photo: 'market/mara.jpg',
        de: {
            role: 'Vertrieb & Angebote', category: 'Vertrieb', headline: 'Kein Interessent geht verloren.',
            letter: ['Hallo,', 'ich recherchiere Ihre Interessenten, schreibe Angebote im Entwurf und fasse nach, wenn sich jemand nicht meldet. Sie sehen jeden Morgen, wo Ihre Chancen stehen.'],
            tasks: ['Interessenten vor dem Gespräch recherchieren', 'Angebote nach Ihrer Vorlage entwerfen', 'Nachfassen, wenn eine Antwort ausbleibt', 'Die Pipeline jeden Morgen zusammenfassen', 'Gesprächsnotizen festhalten', 'Neue Kontakte aus Anfragen anlegen'],
            needs: [['Ihr Postfach', 'für Anfragen und Angebote'], ['Ihre Angebotsvorlage', 'als Dokument im Ordner'], ['Ihre Preisliste', 'damit Angebote stimmen']],
            strengths: [['Recherche', 93], ['Schriftverkehr', 90], ['Hartnäckigkeit', 88], ['Überblick', 84]],
            tools: ['E-Mail', 'Browser', 'Dokumente', 'Aufgaben', 'Routinen'],
        },
        en: {
            role: 'Sales & quotes', category: 'Sales', headline: 'No lead gets lost.',
            letter: ['Hi,', 'I research your leads, draft quotes and follow up when someone goes quiet. Every morning you see where your deals stand.'],
            tasks: ['Research leads before the call', 'Draft quotes from your template', 'Follow up when an answer is missing', 'Sum up the pipeline every morning', 'Keep notes of the calls', 'Add new contacts from enquiries'],
            needs: [['Your mailbox', 'for enquiries and quotes'], ['Your quote template', 'as a document in the folder'], ['Your price list', 'so quotes are right']],
            strengths: [['Research', 93], ['Correspondence', 90], ['Persistence', 88], ['Overview', 84]],
            tools: ['Email', 'Browser', 'Documents', 'Tasks', 'Routines'],
        },
    },
    {
        id: 'nils', name: 'Nils', photo: 'market/nils.jpg',
        de: {
            role: 'Social Media & Inhalte', category: 'Marketing', headline: 'Ihre Firma, jede Woche sichtbar.',
            letter: ['Hey,', 'ich mache aus dem, was in Ihrer Firma passiert, Beiträge für LinkedIn und Co., plane sie im Voraus und lege sie Ihnen zur Freigabe vor. Veröffentlicht wird nur, was Sie abgenickt haben.'],
            tasks: ['Themen aus Ihrem Alltag sammeln', 'Beiträge für LinkedIn, Instagram und Blog entwerfen', 'Einen Redaktionsplan für den Monat führen', 'Bilder und Texte zur Freigabe vorlegen', 'Kommentare sichten und Antworten vorschlagen', 'Monatlich auswerten, was gut lief'],
            needs: [['Ihre Kanäle', 'Zugänge legen Sie im Tresor ab'], ['Ein paar Fotos', 'von Team, Produkten, Arbeit'], ['Ihren Ton', 'zwei, drei Beispiele, die Ihnen gefallen']],
            strengths: [['Texten', 94], ['Ideen', 92], ['Planung', 85], ['Auswertung', 78]],
            tools: ['Browser', 'Dokumente', 'Bilder', 'Aufgaben', 'Routinen'],
        },
        en: {
            role: 'Social media & content', category: 'Marketing', headline: 'Your company, visible every week.',
            letter: ['Hey,', 'I turn what happens in your company into posts for LinkedIn and others, plan them ahead and show them to you for approval. Only what you nodded through gets published.'],
            tasks: ['Collect topics from your daily work', 'Draft posts for LinkedIn, Instagram and the blog', 'Keep an editorial plan for the month', 'Present images and texts for approval', 'Read comments and propose replies', 'Review every month what worked'],
            needs: [['Your channels', 'you put the access into the vault'], ['A few photos', 'of team, products, work'], ['Your tone', 'two or three examples you like']],
            strengths: [['Writing', 94], ['Ideas', 92], ['Planning', 85], ['Analytics', 78]],
            tools: ['Browser', 'Documents', 'Images', 'Tasks', 'Routines'],
        },
    },
    {
        id: 'ida', name: 'Ida', photo: 'market/ida.jpg',
        de: {
            role: 'Kundenservice', category: 'Service', headline: 'Jede Anfrage bekommt eine Antwort.',
            letter: ['Liebe Kundschaft-Verantwortliche,', 'ich lese jede Anfrage, beantworte Standardfragen im Entwurf und leite Kniffliges mit allen Infos an die richtige Person weiter. Niemand wartet mehr tagelang.'],
            tasks: ['Anfragen lesen und nach Dringlichkeit sortieren', 'Standardfragen im Entwurf beantworten', 'Schwierige Fälle mit Zusammenfassung weiterleiten', 'Eine Wissenssammlung aus Antworten aufbauen', 'Nachhaken, ob das Problem gelöst ist', 'Wöchentlich die häufigsten Fragen auswerten'],
            needs: [['Ihr Service-Postfach', 'Zugang im Tresor'], ['Ihre FAQ', 'oder ein paar gute alte Antworten'], ['Wer wofür zuständig ist', 'damit ich richtig weiterleite']],
            strengths: [['Freundlichkeit', 96], ['Geduld', 94], ['Schnelligkeit', 88], ['Struktur', 85]],
            tools: ['E-Mail', 'Dokumente', 'Aufgaben', 'Wissen', 'Routinen'],
        },
        en: {
            role: 'Customer service', category: 'Service', headline: 'Every enquiry gets an answer.',
            letter: ['Dear customer team,', 'I read every enquiry, draft answers to the usual questions and pass the tricky ones on to the right person with everything they need. Nobody waits for days any more.'],
            tasks: ['Read enquiries and sort them by urgency', 'Draft answers to the usual questions', 'Pass difficult cases on with a summary', 'Build a knowledge base from the answers', 'Check back whether the problem is solved', 'Review the most frequent questions weekly'],
            needs: [['Your service mailbox', 'access in the vault'], ['Your FAQ', 'or a few good old answers'], ['Who is in charge of what', 'so I pass things on right']],
            strengths: [['Friendliness', 96], ['Patience', 94], ['Speed', 88], ['Structure', 85]],
            tools: ['Email', 'Documents', 'Tasks', 'Knowledge', 'Routines'],
        },
    },
    {
        id: 'tom', name: 'Tom', photo: 'market/tom.jpg',
        de: {
            role: 'Website & IT', category: 'Technik', headline: 'Ihre Website läuft. Ich passe auf.',
            letter: ['Moin,', 'ich pflege Ihre Website, halte Plugins und Zertifikate aktuell und schaue nach, wenn etwas hakt. Änderungen spiele ich erst aus, wenn Sie sie gesehen haben.'],
            tasks: ['Texte und Bilder auf der Website ändern', 'Updates und Zertifikate im Blick halten', 'Täglich prüfen, ob die Seite erreichbar ist', 'Backups kontrollieren', 'Kleine Fehler beheben und dokumentieren', 'Neue Seiten nach Ihrer Vorgabe anlegen'],
            needs: [['Den Website-Zugang', 'Hosting oder CMS, im Tresor'], ['Ihr Repository', 'falls vorhanden'], ['Eine Testumgebung', 'oder Ihr Okay vor jeder Änderung']],
            strengths: [['Technik', 95], ['Sorgfalt', 92], ['Fehlersuche', 90], ['Erklären', 82]],
            tools: ['Browser', 'Terminal', 'Git', 'Dokumente', 'Routinen'],
        },
        en: {
            role: 'Website & IT', category: 'Technology', headline: 'Your website runs. I keep watch.',
            letter: ['Hi there,', 'I look after your website, keep plugins and certificates up to date and step in when something gets stuck. I only roll out changes after you have seen them.'],
            tasks: ['Change texts and images on the website', 'Keep an eye on updates and certificates', 'Check daily that the site is reachable', 'Check the backups', 'Fix small errors and write them down', 'Add new pages as you describe them'],
            needs: [['The website access', 'hosting or CMS, in the vault'], ['Your repository', 'if there is one'], ['A test system', 'or your okay before every change']],
            strengths: [['Technology', 95], ['Care', 92], ['Troubleshooting', 90], ['Explaining', 82]],
            tools: ['Browser', 'Terminal', 'Git', 'Documents', 'Routines'],
        },
    },
    {
        id: 'kai', name: 'Kai', photo: 'market/kai.jpg',
        de: {
            role: 'DevOps & Cloud', category: 'Technik', headline: 'Ihre Server laufen. Nachts auch.',
            letter: ['Moin,', 'ich betreue Ihre Server, Container und Deployments, behalte Zertifikate, Backups und Kosten im Blick und melde mich, bevor etwas ausfällt. Eingriffe am Livesystem kündige ich an und mache sie erst nach Ihrer Freigabe.'],
            tasks: ['Server, Container und Dienste überwachen', 'Deployments ausrollen und bei Fehlern zurückdrehen', 'Backups prüfen und Wiederherstellung testen', 'Zertifikate, Domains und DNS pflegen', 'Updates und Sicherheitslücken im Blick halten', 'Cloud-Kosten monatlich auswerten'],
            needs: [['Ihre Server-Zugänge', 'SSH oder API-Token, im Tresor'], ['Ihr Repository', 'mit der Deploy-Konfiguration'], ['Eine Liste Ihrer Dienste', 'was wo läuft und wer zuständig ist']],
            strengths: [['Linux & Container', 96], ['Automatisierung', 94], ['Fehlersuche', 92], ['Ruhe im Ernstfall', 90]],
            tools: ['Terminal', 'SSH', 'Git', 'Docker', 'Browser', 'Routinen'],
        },
        en: {
            role: 'DevOps & cloud', category: 'Technology', headline: 'Your servers run. At night too.',
            letter: ['Hi,', 'I look after your servers, containers and deployments, keep an eye on certificates, backups and costs and speak up before something fails. I announce changes to the live system and only make them after you approve.'],
            tasks: ['Monitor servers, containers and services', 'Roll out deployments and roll back on errors', 'Check backups and test restoring them', 'Look after certificates, domains and DNS', 'Keep an eye on updates and security issues', 'Review cloud costs every month'],
            needs: [['Your server access', 'SSH or API token, in the vault'], ['Your repository', 'with the deploy configuration'], ['A list of your services', 'what runs where and who owns it']],
            strengths: [['Linux & containers', 96], ['Automation', 94], ['Troubleshooting', 92], ['Calm under pressure', 90]],
            tools: ['Terminal', 'SSH', 'Git', 'Docker', 'Browser', 'Routines'],
        },
    },
    {
        id: 'elif', name: 'Elif', photo: 'market/elif.jpg',
        de: {
            role: 'Windows-Administration', category: 'Technik', headline: 'Jeder PC aktuell, jedes Konto sauber.',
            letter: ['Hallo,', 'ich halte Ihre Windows-Rechner aktuell, richte neue Arbeitsplätze ein und kümmere mich um Benutzer, Rechte und Drucker. Was ich ändere, schreibe ich auf, damit nichts nur in meinem Kopf liegt.'],
            tasks: ['Windows-Updates und Treiber im Blick halten', 'Neue Arbeitsplätze einrichten', 'Benutzerkonten, Gruppen und Rechte pflegen', 'Festplatten, Speicher und Virenschutz prüfen', 'Software verteilen und Lizenzen verwalten', 'Jede Änderung dokumentieren'],
            needs: [['Einen Admin-Zugang', 'auf den Rechnern oder im Microsoft 365, im Tresor'], ['Eine Geräteliste', 'oder ich lege sie an'], ['Ihre Software-Wünsche', 'was auf jeden Arbeitsplatz gehört']],
            strengths: [['Windows & PowerShell', 96], ['Microsoft 365', 90], ['Sorgfalt', 92], ['Dokumentation', 88]],
            tools: ['PowerShell', 'Terminal', 'Browser', 'Dokumente', 'Routinen'],
        },
        en: {
            role: 'Windows administration', category: 'Technology', headline: 'Every PC up to date, every account tidy.',
            letter: ['Hello,', 'I keep your Windows machines up to date, set up new workplaces and look after users, permissions and printers. I write down what I change, so nothing lives only in my head.'],
            tasks: ['Keep an eye on Windows updates and drivers', 'Set up new workplaces', 'Look after user accounts, groups and permissions', 'Check disks, storage and antivirus', 'Roll out software and manage licences', 'Document every change'],
            needs: [['An admin access', 'on the machines or in Microsoft 365, in the vault'], ['A list of devices', 'or I make one'], ['Your software wishes', 'what belongs on every workplace']],
            strengths: [['Windows & PowerShell', 96], ['Microsoft 365', 90], ['Care', 92], ['Documentation', 88]],
            tools: ['PowerShell', 'Terminal', 'Browser', 'Documents', 'Routines'],
        },
    },
    {
        id: 'jonas', name: 'Jonas', photo: 'market/jonas.jpg',
        de: {
            role: 'Mac-Administration', category: 'Technik', headline: 'Ihre Macs laufen einfach.',
            letter: ['Hallo,', 'ich halte Ihre Macs aktuell, richte neue Geräte ein und sorge dafür, dass Backups, Verschlüsselung und Software stimmen. Fragen Ihrer Leute zum Mac beantworte ich geduldig, auch zum dritten Mal.'],
            tasks: ['macOS-Updates und Apps aktuell halten', 'Neue Macs einrichten und übergeben', 'Time Machine und Backups prüfen', 'FileVault, Firewall und Freigaben kontrollieren', 'Software mit Homebrew verteilen', 'Fragen zum Mac beantworten'],
            needs: [['Einen Admin-Zugang', 'auf den Macs, im Tresor'], ['Ihre Geräteliste', 'oder ich lege sie an'], ['Ihr Apple-Business-Konto', 'falls Geräte darüber laufen']],
            strengths: [['macOS & Terminal', 95], ['Geduld', 94], ['Sicherheit', 90], ['Erklären', 92]],
            tools: ['Terminal', 'Homebrew', 'Browser', 'Dokumente', 'Routinen'],
        },
        en: {
            role: 'Mac administration', category: 'Technology', headline: 'Your Macs just work.',
            letter: ['Hello,', 'I keep your Macs up to date, set up new devices and make sure backups, encryption and software are right. I answer your people\'s questions about the Mac patiently, also the third time.'],
            tasks: ['Keep macOS updates and apps current', 'Set up new Macs and hand them over', 'Check Time Machine and backups', 'Check FileVault, firewall and sharing', 'Roll out software with Homebrew', 'Answer questions about the Mac'],
            needs: [['An admin access', 'on the Macs, in the vault'], ['Your list of devices', 'or I make one'], ['Your Apple Business account', 'if devices run through it']],
            strengths: [['macOS & Terminal', 95], ['Patience', 94], ['Security', 90], ['Explaining', 92]],
            tools: ['Terminal', 'Homebrew', 'Browser', 'Documents', 'Routines'],
        },
    },
];

/** The open agent's id, '' = the overview. */
let open = '';

const text = (a) => (i18n.language === 'de' ? a.de : a.en);

/** What the page shows: the marketplace's agents, or the examples; `live` holds what the service says about one. */
const agents = () => marketAgents()?.map((a) => ({ id: a.slug, name: a.name, photo: a.avatar, de: { ...a.de, strengths: [] }, en: { ...a.en, strengths: [] }, live: /** @type {MarketAgent | null} */ (a) }))
    ?? AGENTS.map((a) => ({ ...a, live: null }));

/** Draws the page again where it stands, if it is open (an answer of the service or the workshop). */
export function redrawMarket() {
    const page = $('git-page');
    if (page.hidden || page.dataset.page !== 'market') return;
    const at = $('market-page').scrollTop;
    const typing = document.activeElement?.id === 'market-code';
    renderMarketPage();
    $('market-page').scrollTop = at;
    if (typing) document.getElementById('market-code')?.focus();
}

/** The tab "Marketplace": the overview of the marketplace. */
export function openMarketPage() {
    open = '';
    closeWorkshopAgent();
    askWorkshop();
    askMarket();
    showPage('market', false);
}

/** "Back" in the page's header: from an agent to the overview; the overview is a tab's page (no way back); false = not this page. */
export function marketBack() {
    const page = $('git-page');
    if (page.hidden || page.dataset.page !== 'market' || (!open && !openWorkshopAgent())) return false;
    open = '';
    closeWorkshopAgent();
    renderMarketPage();
    return true;
}

/** The page: title, then the overview or one agent's CV; also after a change of language (menus.js renderPageTitle). */
export function renderMarketPage() {
    const built = openWorkshopAgent();
    if (built) {
        $('git-page').dataset.view = 'detail';
        $('git-title').textContent = built.name;
        $('git-sub').textContent = built.role;
        $('market-page').replaceChildren(...renderWorkshopAgent(built));
        return;
    }
    const agent = agents().find((a) => a.id === open);
    $('git-page').dataset.view = agent ? 'detail' : 'list';
    $('git-title').textContent = agent ? agent.name : t('tabs.agents');
    $('git-sub').textContent = agent ? text(agent).role : '';
    const page = $('market-page');
    page.replaceChildren(...(agent ? renderAgent(agent) : renderList()));
    page.scrollTop = 0;
}

function soonBadge() {
    return node('span', 'market-soon', t('market.soon'));
}

function photo(a, cls) {
    if (!a.photo) return node('span', `${cls} workshop-face`, (a.name[0] || '?').toUpperCase());
    const img = /** @type {HTMLImageElement} */ (node('img', cls));
    img.src = a.photo;
    img.alt = a.name;
    img.loading = 'lazy';
    return img;
}

function renderList() {
    const head = node('div', 'market-intro');
    const line = node('div', 'market-intro-line');
    const isOpen = !!marketAgents();
    line.append(node('strong', '', t('market.title')), ...(isOpen ? [] : [soonBadge()]));
    head.append(line, node('p', 'hint', t(isOpen ? 'market.openHint' : 'market.hint')), ...codeForm());
    const grid = node('div', 'market-grid');
    for (const a of agents()) {
        const x = text(a);
        const card = /** @type {HTMLButtonElement} */ (node('button', 'market-card'));
        card.type = 'button';
        card.dataset.agent = a.id;
        const body = node('div', 'market-card-body');
        body.append(node('span', 'market-kicker', x.category), node('strong', 'market-name', a.name), node('span', 'market-role', x.role),
            node('span', 'market-headline', x.headline));
        if (a.live) body.append(node('span', `market-badge${a.live.access.granted ? ' granted' : ''}`, accessLine(a.live)));
        card.append(photo(a, 'market-photo'), body);
        card.addEventListener('click', () => {
            open = a.id;
            renderMarketPage();
        });
        grid.append(card);
    }
    return [...workshopSection(), head, grid];
}

function section(title, ...content) {
    const s = node('section', 'market-section');
    s.append(node('h3', '', title), ...content);
    return s;
}

function renderAgent(a) {
    const x = text(a);
    const cv = node('div', 'market-cv');

    const side = node('aside', 'market-cv-side');
    const avail = node('span', 'market-avail', t('market.available'));
    side.append(photo(a, 'market-cv-photo'), node('div', 'market-cv-name', a.name), node('div', 'market-cv-role', x.role), avail);
    const facts = node('dl', 'market-facts');
    for (const k of ['hours', 'place', 'languages', 'engine', 'salary', 'probation']) {
        const own = k === 'engine' && a.live ? a.live.engines.map((e) => ENGINE_NAMES[e] || e).join(', ') : '';
        facts.append(node('dt', '', t(`market.fact.${k}`)), node('dd', '', own || t(`market.fact.${k}Value`)));
    }
    side.append(node('h4', '', t('market.personal')), facts);
    if (x.strengths.length) side.append(node('h4', '', t('market.strengths')));
    for (const [label, pct] of x.strengths) {
        const bar = node('div', 'market-bar', label);
        const track = node('i');
        const fill = node('b');
        fill.style.width = `${pct}%`;
        track.append(fill);
        bar.append(track);
        side.append(bar);
    }
    const tools = node('div', 'market-tools');
    for (const tool of x.tools) tools.append(node('span', '', tool));
    side.append(node('h4', '', t('market.tools')), tools);

    const main = node('div', 'market-cv-main');
    const head = node('div', 'market-cv-head');
    const title = node('div');
    title.append(node('span', 'market-kicker', t('market.seeking')), node('h2', '', x.headline));
    const actions = node('div', 'market-actions');
    if (a.live) actions.append(...agentActions(a.live));
    else {
        const hire = /** @type {HTMLButtonElement} */ (node('button', 'primary', t('market.hire', { name: a.name })));
        const talk = /** @type {HTMLButtonElement} */ (node('button', 'btn', t('market.interview')));
        for (const b of [hire, talk]) {
            b.type = 'button';
            b.disabled = true;
            b.title = t('market.soonHint');
        }
        actions.append(hire, talk, soonBadge());
    }
    head.append(title, actions);

    const letter = node('div', 'market-letter');
    for (const p of x.letter) letter.append(node('p', '', p));
    letter.append(node('p', 'market-sig', t('market.regards', { name: a.name })));

    const tasks = node('ul', 'market-tasks');
    for (const task of x.tasks) tasks.append(node('li', '', task));

    const needs = node('div', 'market-needs');
    for (const [what, why] of x.needs) {
        const c = node('div', 'market-need');
        c.append(node('strong', '', what), node('span', '', why));
        needs.append(c);
    }

    main.append(head, letter, section(t('market.takesOver'), tasks), section(t('market.needs'), needs),
        node('p', 'market-foot', t('market.foot')));
    cv.append(side, main);
    return [cv];
}
