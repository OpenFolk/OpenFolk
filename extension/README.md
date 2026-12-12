# OpenFolk-Browser-Extension

OpenFolk in der Seitenleiste von Chrome und Edge (Plan `.claude/plans/2026-12-12-browser-extension.md`).

- **Ganze Web-App in der Seitenleiste:** dieselbe Web-App wie im Browser, am Desktop und am Handy, mitgeliefert wie bei
  den Handy-Apps (`webapp/js/platform.js`: `platformKind === 'extension'`, `bundled`). Anmeldung wie bei den Apps:
  Relay-Adresse, dann QR, Link oder Passwort. Das Relay lässt Seiten mit der Herkunft `chrome-extension://<id>` zu
  (`relay/src/auth.ts originAllowed`).
- **An OpenFolk senden:** Rechtsklick auf eine Seite, eine Auswahl, einen Link oder ein Bild. Das Geschickte landet im
  Eingabefeld des offenen Chats (`background.js` → `chrome.storage.session` → `webapp/js/extension.js`); gesendet wird
  von Hand. Der Knopf „Diese Seite anhängen“ neben dem Eingabefeld hängt den aktiven Tab an.
- **Bot im eigenen Chrome:** Ein Bot mit „Darf in meinem eigenen Chrome arbeiten“ (Bot-Seite › Arbeitsweise) bekommt
  den Werkzeug-Server `user-chrome` (Chrome DevTools MCP mit `--autoConnect`). Gesteuert wird nicht über die
  Extension, sondern vom Backend auf demselben Rechner über Chromes Debugging-Schnittstelle
  (`local/src/user-chrome.ts`). Dafür muss in Chrome `chrome://inspect/#remote-debugging` eingeschaltet sein; die
  Seitenleiste zeigt den Stand und öffnet die Seite mit einem Knopf. Nachrichten aus der Seitenleiste nennen dem Bot
  den aktiven Tab.
- **Mit Tresor anmelden:** Passt der aktive Tab genau (Herkunft) zur Website eines Tresor-Eintrags, bietet die
  Seitenleiste „Mit Tresor anmelden“. Das Backend tippt Benutzername und Passwort selbst ins Formular; der Wert geht
  nicht durch Extension, Web-App oder Relay. Bots haben dasselbe als Werkzeug `vault_login`.

## Berechtigungen

`sidePanel`, `activeTab`, `contextMenus`, `storage`, `scripting`. Keine Host-Berechtigungen, kein `debugger`: Die
Installation warnt nicht vor dem Lesen von Website-Daten. `scripting` wirkt nur auf den Tab, für den `activeTab` gilt
(Klick auf das Symbol, Tastenkürzel Alt+Shift+O oder Kontextmenü auf diesem Tab).

## Sicherheit des Debugging-Schalters

Solange der Schalter in Chrome an ist, kann jedes Programm unter dem Benutzerkonto dieses Chrome samt Anmeldungen
steuern. Chrome hat das am normalen Profil mit Version 136 gegen Datendiebe gesperrt; der Schalter hebt das auf. Die
Funktion ist freiwillig, der Hinweis im Bot-Editor sagt es. Auf OpenFolks Seite: Andocken nur bei einem Auftrag (nach
fünf Minuten ohne Werkzeug löst sich der Server), Zahlungs- und Bankseiten gesperrt, jede Website außerhalb der Liste
des Bots fragt (`local/src/policy.ts userChromeCheck`), alle übrigen Schritte folgen der Freigabestufe des Bots.

## Bauen und laden

```
node extension/scripts/build.mjs          # kopiert webapp/ nach extension/app/
```

Dann in `chrome://extensions` den Entwicklermodus einschalten, „Entpackte Erweiterung laden“ und den Ordner
`extension/` wählen. Nach jeder Änderung an `webapp/` das Skript erneut ausführen und die Extension neu laden.

```
node extension/scripts/build.mjs --zip    # dist/openfolk-extension-<version>.zip für den Store
```

## Veröffentlichen

Chrome Web Store (Entwicklerkonto der Flowdesk GmbH) und Edge-Add-ons. Texte und Datenschutzangaben stehen in
`extension/store/`. Hochladen und Einreichen nur nach Freigabe des Nutzers.
