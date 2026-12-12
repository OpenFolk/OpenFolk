# Store-Eintrag (Chrome Web Store, Edge-Add-ons)

Entwurf für die Einreichung (Etappe 5 des Plans `.claude/plans/2026-12-12-browser-extension.md`). Hochladen und
Einreichen erst nach Freigabe des Nutzers.

## Name

OpenFolk

## Kurzbeschreibung (max. 132 Zeichen)

- de: Deine OpenFolk-Bots in der Seitenleiste: chatten, die aktuelle Seite schicken, einen Bot in deinem Chrome arbeiten lassen.
- en: Your OpenFolk bots in the side panel: chat with them, send them the page you are on, let a bot work in your Chrome.

## Beschreibung (de)

OpenFolk bringt deine KI-Bots in die Seitenleiste von Chrome. Die Bots laufen auf deinen eigenen Rechnern; die
Extension ist nur ein weiterer Zugang zu deinem OpenFolk, wie die App am Handy oder am Desktop.

- Die ganze OpenFolk-App in der Seitenleiste: alle Chats, Freigaben, Aufgaben und Einstellungen.
- „An OpenFolk senden“ im Kontextmenü: eine Seite, eine Auswahl, einen Link oder ein Bild in den Chat legen.
- Einen Bot in deinem eigenen Chrome arbeiten lassen: Gesteuert wird von OpenFolk auf deinem Rechner, nicht von der
  Extension. Dafür schaltest du in Chrome einmal Remote-Debugging ein; die Extension zeigt dir, wie.
- Mit Tresor anmelden: OpenFolk füllt Anmeldeformulare aus deinem OpenFolk-Tresor aus, nur auf der eingetragenen Website.

Voraussetzung: ein eigenes OpenFolk (https://openfolk.app).

## Beschreibung (en)

OpenFolk brings your AI bots into Chrome's side panel. The bots run on your own machines; the extension is one more
way into your OpenFolk, like the app on your phone or desktop.

- The whole OpenFolk app in the side panel: every chat, approval, task and setting.
- "Send to OpenFolk" in the context menu: put a page, a selection, a link or an image into a chat.
- Let a bot work in your own Chrome: OpenFolk on your computer drives it, not the extension. You turn on remote
  debugging in Chrome once; the extension shows you how.
- Sign in with the vault: OpenFolk fills in sign-in forms from your OpenFolk vault, only on the website of the entry.

Requires your own OpenFolk (https://openfolk.app).

## Kategorie

Produktivität (Productivity › Workflow & planning)

## Begründung der Berechtigungen (Feld „Permission justification“)

- `sidePanel`: Die OpenFolk-App wird in der Seitenleiste angezeigt.
- `activeTab`: Nach einem Klick des Nutzers (Symbol, Tastenkürzel, Kontextmenü) liest die Extension Adresse, Titel
  und Text dieses einen Tabs, um ihn in einen Chat zu legen.
- `scripting`: Liest den sichtbaren Text dieses Tabs (nur unter `activeTab`).
- `contextMenus`: Menüeintrag „An OpenFolk senden“.
- `storage`: Hält das Geschickte kurz bereit, bis die Seitenleiste es übernimmt (`storage.session`, nicht dauerhaft).
- Kein Fernzugriff auf Code: Die App ist vollständig in der Extension enthalten.

## Datenschutzangaben

- Erhobene Daten: Website-Inhalte und Webverlauf nur auf Klick des Nutzers (der Tab, den er sendet); Inhalte der Chats.
- Weitergabe: nur an das eigene OpenFolk des Nutzers, Ende-zu-Ende-verschlüsselt über sein Relay. Kein Verkauf, keine
  Werbung, keine Weitergabe an Dritte, keine Analyse.
- Datenschutzerklärung: https://openfolk.app/privacy (vor der Einreichung prüfen, ob sie die Extension nennt).

## Bilder

- Symbol 128 × 128: aus `webapp/icons/icon-512.png` verkleinern.
- Screenshots 1280 × 800: Seitenleiste mit Chat, Kontextmenü „An OpenFolk senden“, Leiste „Mit Tresor anmelden“.
