# OpenFolk (Deutsch)

Eine Web-App im Stil eines Messengers (fürs Handy gedacht), über die mehrere KI-Coding-Agenten auf den eigenen
Rechnern laufen. Jeder **Bot** ist ein Kollege mit eigenem Bild, Namen, Rolle, Ton und Modell und arbeitet fest in
einem Ordner, zum Beispiel ein Bot je Repository. Bots arbeiten weiter, wenn die App zu ist, und melden sich per
Push, wenn sie fertig sind oder eine Freigabe brauchen.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="screenshots/desktop-dark.png">
  <img src="screenshots/desktop.png" alt="OpenFolk am Desktop: links die Liste der Bots, in der Mitte ein Chat mit einer Freigabe-Karte, rechts die Seite des Bots mit seinen offenen Änderungen." width="940">
</picture>

<img src="screenshots/phone-list.png" alt="Die Liste der Bots am Handy, oben die, die gerade arbeiten" width="230"> <img src="screenshots/phone-chat.png" alt="Ein Chat am Handy mit Antwort, Codeblock und Freigabe-Karte" width="230"> <img src="screenshots/phone-changes.png" alt="Offene Änderungen aller Bots am Handy" width="230"> <img src="screenshots/demo.gif" alt="Ein Bot bittet vor dem Push um Freigabe; ein Tipp erlaubt es, seine Antwort folgt" width="230">

Die Bilder zeigen die englische Oberfläche.

OpenFolk ersetzt keine IDE und baut auf keiner auf: Am Schreibtisch arbeitest du weiter in VS Code, Cursor oder im
Terminal. OpenFolk ist eine eigene Web-App, mit der du dieselben Agenten weiterführst, wenn du nicht am Rechner sitzt,
und die dir einen Chat auf Wunsch wieder an die IDE übergibt.

Standardmäßig laufen die Bots über das **Claude Agent SDK** (Claude Code). Ein Bot oder ein einzelner
Chat kann auch **OpenAI Codex** nutzen oder über das Agent Client Protocol (ACP) **Cursor**,
**GitHub Copilot**, **Google Antigravity**, **OpenCode**, **Hermes Agent**, **Qwen Code** oder **Goose** oder die Modelle eines
**Langdock**-Arbeitsbereichs über dessen API. Die Oberfläche gibt es auf **Englisch und Deutsch**; deutsche
Browser bekommen automatisch Deutsch, umstellen lässt es sich in den Einstellungen.

Neben dem Browser (als PWA installierbar) gibt es Desktop-Apps für Windows, Linux und macOS (Electron,
`desktop/`), Apps für iOS und Android (Capacitor, `mobile/`) und eine Browser-Extension für Chrome und Edge, die die
App in der Seitenleiste zeigt und einen Bot in deinem eigenen Chrome arbeiten lässt (`extension/`), alle um dieselbe
Web-App herum.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="architecture-dark.svg">
  <img src="architecture.svg" alt="Die drei Wege, OpenFolk zu betreiben: Relay und Backend auf dem eigenen PC, ein eigenes Relay auf einem Server mit dem Backend auf dem PC, oder beides auf einem Server. Geräte verbinden sich über das Relay mit dem Backend, das die KI-Engines mit deren eigener Anmeldung startet." width="940">
</picture>

Das Relay sieht keine Zugangsdaten zu den Modellen und speichert keine Nachrichten. Das Backend verbindet sich
ausgehend, am Router wird nichts geöffnet. Die Ende-zu-Ende-Verschlüsselung ist ab dem ersten Start an, das Relay
sieht also nur das Routing.
Optional schränkt Tailscale die Verbindung des Backends weiter ein (`docs/tailscale.md`, englisch).

> **Stand:** frühe Open-Source-Version. Das Backend wird unter **Windows 11** entwickelt und getestet. Die
> Steuerung der Rechner ist einstellbar: Wecken per Wake-on-LAN, Weck-Dienst oder eigenem Befehl, Herunterfahren unter
> Windows, macOS und Linux. Ein geweckter Rechner lässt seine Bots unter Windows und Linux ohne Anmeldung arbeiten;
> ein Mac braucht eine Anmeldung, und die automatische Anmeldung der Desktop-Sitzung gibt es nur unter Windows. Das
> Relay läuft überall, wo Node 22 oder Docker läuft.

**In zwei Minuten ausprobieren:** die Desktop-App installieren, auf der Startseite eine Coding-Engine verbinden (zum Beispiel das Claude-Abo), „OpenFolk neu einrichten“ wählen und „Rechner einrichten“:

| System | Download | Hinweis |
| --- | --- | --- |
| Windows 10 und 11 | [Installer (.exe)](https://openfolk.app/download.php?os=windows) | Signiert („Flowdesk GmbH“) |
| macOS ab 13, Apple-Chip (M1 und neuer) | [Disk-Image (.dmg)](https://openfolk.app/download.php?os=mac) | Von Apple signiert und notarisiert |
| macOS ab 13, Intel | [Disk-Image (.dmg)](https://openfolk.app/download.php?os=mac-intel) | Von Apple signiert und notarisiert |
| Linux | [AppImage](https://openfolk.app/download.php?os=linux) · [.deb](https://openfolk.app/download.php?os=linux-deb) | AppImage: `chmod +x` |

Welcher Mac es ist, steht im Apple-Menü › „Über diesen Mac“; beim falschen Image streicht macOS das Symbol der App durch und öffnet sie nicht.

Die Links führen immer zum neuesten [Release](https://github.com/OpenFolk/OpenFolk/releases); dessen `SHA256SUMS`
enthält die Prüfsumme jedes Pakets (`sha256sum -c SHA256SUMS --ignore-missing`). Installierte Apps aktualisieren sich
selbst. Oder aus dem Quelltext mit Node 22:

```sh
git clone https://github.com/OpenFolk/OpenFolk.git openfolk && cd openfolk && npm install && npm start
```

Die App öffnet sich im Browser, führt durch die Anmeldung bei Claude Code und den ersten Bot und koppelt das Handy
per QR-Code. Alles Weitere steht unter [Loslegen](#loslegen).

## Was es dir abnimmt

Ein paar Tage mit OpenFolk, so wie es genutzt wird:

- **Ein Auftrag vom Handy, erledigt am Rechner zu Hause.** Im Zug schreibst du deinem Entwickler-Bot: „Das
  Kontaktformular verschickt keine Mails, finde heraus warum und behebe es.“ Der Bot arbeitet auf deinem Mac oder PC im
  Ordner des Projekts, fragt vor dem Push nach, und du gibst mit einem Tipp frei. Antwort, Änderungen und Freigabe
  stehen im selben Chat.
- **Rückfrage und Ergebnis an einer Stelle.** Braucht ein Bot eine Entscheidung, fragt er in seinem Chat, und du
  bekommst einen Push. Du antwortest, wenn du Zeit hast; der Bot macht weiter und meldet sich im selben Chat zurück,
  nicht in einem Terminal, das du erst wiederfinden musst.
- **Eine Routine am Morgen.** Um 7 Uhr weckt ein Bot deinen Rechner, liest die Mails oder Fehlermeldungen der Nacht
  und legt eine kurze Zusammenfassung in seinen Chat. Nichts zu merken, nichts zu starten.
- **Ein Team statt eines Assistenten.** Ein Bot je Projekt oder Bereich (Website, Buchhaltung, Social Media), jeder mit
  eigenem Ordner, Bild und Anweisungen. Sie geben sich gegenseitig Aufträge, und in der Liste siehst du, wer gerade
  woran arbeitet.

**Wie technisch muss ich sein?** Für den ersten Bot reicht es, die Desktop-App zu installieren und sich mit dem
KI-Abo anzumelden; die Startseite führt durch, und ein neuer Bot erklärt sich in seinem ersten Chat selbst. Ein
Server, ein eigenes Relay oder mehrere Rechner sind optional und weiter unten beschrieben.

**Was es von anderen Bot-Apps unterscheidet:**

- **Dein Abo, deine Rechner.** Die Bots laufen auf deinen eigenen Geräten mit dem KI-Abo, das du schon hast (Claude,
  Codex, Copilot …). Kein zusätzlicher Cloud-Rechner, kein zweites Abo, und deine Dateien bleiben, wo sie sind.
- **Bots bleiben getrennt.** Jeder Bot arbeitet in seinem eigenen Ordner, auf Wunsch nur dort, mit seiner eigenen
  Freigabestufe.
- **Die Engine wählst du,** je Bot und sogar je Chat: Claude Code, Codex, Cursor, Copilot, Antigravity, OpenCode,
  Hermes, Qwen Code, Goose oder Langdock.
- **Du siehst, was es kostet.** Setup › Nutzung › „Größte Chats“ zeigt, welche Chats am meisten verbrauchen, und „Neue
  Sitzung mit Übergabe“ im Menü eines Chats beginnt nach einem erledigten Thema frisch mit einer kurzen Übergabe (ein
  Chat, ein Thema).

Wo die Bots arbeiten und wer mitliest, im Vergleich zu anderen Bot-Apps: [Schaubild](comparison/comparison.de.png).

## Funktionen

- **Bots und Vorlagen.** „Neuer Bot, Gruppenchat oder Chat“ am Ende der Chatliste öffnet eine kurze Seite: Rolle, Name, Ordner und Repository, mehr nicht. Die Vorlagen
  (Chief of Staff, Entwickler, Infrastruktur, Social Media, Landingpages, Produkt-Scout, Mail) stehen als Chips unter der
  Rolle; ein Tipp übernimmt die Rolle und, unsichtbar, Arbeitsanweisungen und Freigabe-Stufe der Vorlage. Unter dem Namen
  erscheinen drei Vornamen, die mit der Rolle alliterieren („Andere“ bringt drei weitere); der Rechner zeigt sich nur,
  wenn es eine Wahl gibt. Nach „Anlegen“ öffnet sich der Chat des Bots: Er sieht sich seinen Ordner an, stellt ein paar
  Fragen mit Optionen, füllt Fachgebiet, Rolle und Arbeitsanweisungen selbst aus (`set_profile`), lässt aus, was schon
  gesetzt ist, und bietet zuletzt ein Profilbild an. Alles Weitere steht in seinen Einstellungen (der Stift auf seiner
  Seite): Bild, Fachgebiet, Modell, Freigabe-Stufe, Ton, Bereich der Liste, wem er Aufträge geben darf, und die Stimme,
  die seine Antworten vorliest (ohne Wahl passend zum Namen): männlich oder weiblich und eine eigene Stimme des gerade
  lesenden Anbieters (30 von Gemini, 19 von ElevenLabs, Inworld und Piper je
  Sprache) mit „Anhören“; läuft der Sprachdialog über OpenAI, dazu eine von dessen 10 Stimmen dafür. Das Bild kommt auf drei Wegen: „Bild hochladen“,
  „Avatar wählen“ (die Person des Logos in jedem Outfit und jeder Bot-Farbe, vorn „Automatisch“, das Farbe und Rolle
  folgt) und „Mit KI erstellen“, ein Foto vom Bildmodell, das einen Gemini- oder OpenAI-Schlüssel unter Setup ›
  KI-Dienste braucht (ohne zeigt der Knopf dorthin). „Vorschlag“ schlägt Namen (Vorname mit Aufgabenfeld in einem
  eigenen Feld) oder eine Rolle vor.
  „Bot duplizieren“ auf seiner Seite legt eine Kopie unter neuem Namen auf demselben Rechner an: Profil, Modell,
  Freigabe-Stufe, Ordner und Bild, dazu seine Routinen pausiert; Verlauf, Wissen und weitere Chats bleiben beim
  Original. Das Feld „Ordner“ ist ein Textfeld: Der Ordner muss auf dem Rechner des Bots schon existieren und unter dessen freigegebenen Ordnern
  liegen (siehe „Freigegebene Ordner“ unter Dauerbetrieb), sonst lehnt das Backend ihn mit dem Grund ab. Statt eines
  Ordners nimmt das Feld die Adresse eines Git-Repositorys; dann klont das Backend es beim Speichern in den Ordner für
  Bots des Rechners. „Durchsuchen“ zeigt die Ordner des Rechners, auf dem der Bot wohnt, und legt dort einen neuen an.
  Ein Bot ohne eigenes Projekt (Recherche, Brainstorming) lässt beide Felder leer und bekommt einen Ordner mit seinem
  Namen im Ordner für Bots.
- **Freigaben im Chat.** Je Bot *riskant* (Standard: fragt bei Löschen, Push, Deploy, SSH, Dienst-Neustarts,
  Schreiben außerhalb des Ordners oder in Secrets, Secrets lesen per Shell, Pakete installieren, Code aus dem Internet
  ausführen, erhöhten Rechten, jedem Aufruf eines externen MCP-Dienstes, auch lesenden; jeder Teil eines
  Shell-Befehls wird einzeln geprüft), *bei jeder Änderung* oder *nie*. *Riskant* ist ein sorgfältiger Filter, keine
  Mauer: Ein Skript, das der Bot schreibt und dann ausführt, wird nicht durchleuchtet. Wer jeden Befehl bestätigen
  will, der etwas ändern kann, nimmt *bei jeder Änderung*. Befehle, die nur lesen (`git log`, `ls`, `docker ps`, auch über
  `wsl`), fragen in keiner Stufe; ein Wort wie „deploy“ zählt nur, wo etwas läuft, nicht in einer Commit-Nachricht oder
  einem Pfad. Löschen in WSL oder einem Container fragt, außer im Bot-Ordner und in `/tmp`. `.env`-Dateien und Schlüssel bekommen lesende Werkzeuge in keiner Stufe. Die Karte
  bietet Freigeben, Immer erlauben (für die Session), Immer für diesen Bot (externe MCP-Werkzeuge; die Einstellungen auf der Bot-Seite
  listen sie und nehmen sie wieder weg) und Ablehnen mit Begründung. Ohne Antwort wird nach 30 Minuten abgelehnt; die Karte bleibt als abgelaufen im Chat stehen.
  Eine neue Nachricht im Chat statt einer Antwort schließt die offenen Karten des Bots: Nichts von dem Gefragten
  passiert, die Nachricht ist seine nächste Anweisung (nicht in Gruppenchats). Anders eine Rückfrage mit Antworten zur Auswahl:
  Sie bleibt offen, bis du sie beantwortest oder abbrichst, auch über eine neue Nachricht, „Stopp“ und einen Neustart
  hinweg. Eine Routine, die eine stellt, läuft in einem eigenen Chat weiter, in dem die Frage wartet.
- **Connectoren.** Die Dienste, die im claude.ai-Konto von Claude Code verbunden sind (Gmail, Drive usw.), bleiben
  den Bots verschlossen, bis die Maschinen-Einstellungen sie zulassen („Connectoren“) und sie auf der Seite des Bots
  einzeln eingeschaltet sind. Selbst eingerichtete MCP-Server (`.mcp.json`, `claude mcp add`) betrifft das nicht. Entfernte Server lassen sich auch in der App
  hinzufügen, anmelden und entfernen: Setup › KI › Claude › Ändern › MCP-Server (nur Admins). Für ein weiteres
  Konto macht das der Besitzer des Rechners im Dialog dieses Kontos.
- **Rückfragen:** Was ein Bot von dir will, kommt auf einer Karte, im Chat, unter „Tasks“ und auf dem Board gleich und
  überall dort zu beantworten: eine Auswahl mit Knöpfen und Freitext (AskUserQuestion oder `ask_user` mit `wait`), ein
  Wortlaut zum Freigeben, etwas, das nur du tun kannst. Das Mikrofon neben dem Feld spricht die eigene Antwort ein (der
  Text kommt vom Rechner ins Feld). „Mehr Infos“ klappt den Hintergrund auf; bei „Nachfragen“ erklärt der Bot im Chat,
  und die Karte bleibt offen; „Zurückstellen“ legt sie mit einem Tipp beiseite, ohne Erinnerung (sie wartet dann unter „Tasks“ bei „Zurückgestellt“, der Bot macht mit dem Rest weiter); „Weitergeben“
  holt Rat von der Leitung deiner Bots oder einer Person, er erscheint auf der Karte, entscheiden musst du.
  „Empfehlungen übernehmen“ füllt aus, was der Bot empfiehlt, schickt nichts ab und gibt keinen Wortlaut frei; „Immer so
  entscheiden“ hält die Antwort als Fakt des Bots fest; „Durchgehen“ unter „Tasks“ zeigt eine offene Rückfrage nach der
  anderen. Im Browser lässt sich eine einzelne Auswahl direkt aus der Benachrichtigung beantworten.
- **Push-Benachrichtigungen** aus, leise oder an, für alle Geräte: Nachrichten von Personen; ein Bot braucht dich (Freigabe, Rückfrage,
  Übergabe) oder ist fertig, eine Routine ist fertig; Rechner wach und Abo-Limit. Einzelne Chats, auch mit Personen, schaltet man in ihrem Menü stumm; das Setup listet sie auf.
  Solange du einen Computer benutzt (Desktop-App oder Browser auf breitem Bildschirm, sichtbar, Eingabe in den letzten
  zwei Minuten), bleibt das Handy still: keine Antworten, Routine-Ergebnisse oder Nachrichten, und Freigaben, Rückfragen
  und Übergaben erst nach drei Minuten, wenn bis dahin niemand den Chat geöffnet oder geantwortet hat; „Rechner wach“
  und Limits kommen wie immer. „Auf diesem Gerät immer benachrichtigen“ in den Benachrichtigungen des Handys schaltet
  das für dieses Handy ab. Was auf deine Entscheidung wartet, steht oben im Reiter „Tasks“ und zählt in
  seinem Badge: die offenen Rückfragen als Karten und im Block „Freigaben“ die Freigaben der Missionen und der Bots, die in ihrem Chat warten, mit denselben Karten wie dort, und
  Repos, die ein Rechner nicht einfach aktualisieren konnte. Eine eigene Liste von Meldungen gibt es nicht mehr;
  „Rechner wach“ und Limits kommen nur als Push. Was ein
  Bot von dir braucht (ask_user), ist eine Aufgabe mit `@du` (auf Englisch `@you`) in der `tasks.md` seines Ordners,
  vom Backend mit einem versteckten Kommentar `<!-- todo:… -->` eingetragen; Abhaken oder Antworten auf ihrer Karte
  weckt den Bot mit der Antwort (ohne Kommentar verworfen nur, wenn ein Auftrag darauf wartet, sonst erfährt er es mit
  deiner nächsten Nachricht), die alte Liste `todos.json` zieht einmalig in die Dateien um. Das Listen-Icon im
  Chat-Kopf zeigt die `tasks.md` des Bots dieses Chats in ihren Blöcken; eine neue Aufgabe, eine Fälligkeit oder Verschieben geht als Auftrag an den Bot (Chat
  „Aufgaben“), der es im Format der Datei einträgt; der Knopf hinter einer Aufgabe übergibt sie dem Bot zur Umsetzung
  in einem neuen Chat, und die Aufgabe wird abgehakt, wenn dieser Chat ohne offene Punkte für dich endet
  (Einstellungen → „Aufgabe abhaken …“). Der Tab „Tasks“ zeigt die `tasks.md` aller Bots als Board (Offen, In Arbeit,
  Prüfen, Erledigt) oder als Liste, mit Nummer, Priorität und Fälligkeit (`📅 2026-12-20`) jeder Aufgabe, sortiert
  nach Priorität, Fälligkeit oder wie die Datei; was auf dich wartet, steht in Prüfen. Eine angefangene, nicht fertige
  Aufgabe steht als `- [/]` in der Datei (gelesen wird auch `- [~]`) und im Board unter In Arbeit, ohne eigenen Chat;
  eine Karte dorthin ziehen markiert sie so.
  Über dem Board stehen Ziele, sobald im Ordner eines Bots eine `goals.md` liegt: je Ziel ein Abschnitt `## Name` mit
  `- Kürzel: SaaS` (ein Wort), `- Einheit: €`, `- Soll: 100.000` und `- Soll Q1: 20.000` bis Q4, `- Ist Q1: 5.000`,
  `- Stand: 2027-01-31`, bei Bedarf `- Zählweise: Stand` (ein Bestand: das Jahr ist das letzte Quartal, nicht die
  Summe), `- Richtung: höchstens` und `- Notiz: …`; das Jahr kommt aus dem Titel (`# Ziele 2027`). Eine Aufgabe zahlt
  mit `🎯 SaaS` hinter dem Titel auf ein Ziel ein (mehrere mit Komma), gesetzt im Fenster der Aufgabe oder in der Datei;
  ein Tipp auf ein Ziel filtert das Board, „Ohne Ziel“ zeigt den Rest.
  Die Ansicht „Matrix“ zeigt die offenen Karten nach dem Eisenhower-Quadranten hinter dem Titel: `🧭 A` wichtig und
  dringend, `🧭 B` wichtig, `🧭 C` dringend, `🧭 D` weder noch; gesetzt durch Ziehen, im Fenster der Aufgabe oder in der
  Datei. Karten ohne stehen unter „Nicht eingeordnet“. Ein Quadrant geht der Priorität vor, sie ordnet dann nur noch die
  Karten innerhalb des Quadranten.
  Einen Chat öffnen liest seine Mitteilungen; eine Art auf „aus“ erzeugt keine. Browser
  bekommen Web Push (Ende-zu-Ende-verschlüsselt), die Mobile-Apps APNs bzw. FCM; dort sehen Apple und Google den
  Inhalt, deshalb zeigt eine App-Benachrichtigung standardmäßig nur den Titel (einstellbar in den Einstellungen).
- **Nachrichten während der Arbeit:** Bei Claude geht eine Nachricht (getippt oder gesprochen) in den laufenden Auftrag,
  wie im Terminal: Der Bot liest sie beim nächsten Schritt und nimmt sie in seinen Plan auf; der Chat sagt das.
  „Danach“ neben dem Eingabefeld stellt sie stattdessen hinter den Auftrag. Aufträge anderer Bots, Routinen, Gruppenchats
  und die anderen Engines warten wie bisher.
- **Routinen** nach Zeitplan (täglich, werktags, wöchentlich, stündlich oder Cron), auf Wunsch mit Wecken des Rechners.
  Auf der Seite des Bots steht je Routine eine Zeile mit „Wann“ in Worten („werktags 8:00“, „alle 2 Stunden“), nächstem
  Lauf und einem Schalter zum Pausieren; aufgeklappt die Anweisung, „Jetzt ausführen“, „Bearbeiten“ und die letzten 20
  Läufe mit Beginn, Dauer, Status und Fehlergrund, „Im Chat zeigen“ springt zur Antwort. Der Verlauf reist mit auf die
  anderen Rechner. „Im Chat ändern“ beginnt eine Bitte im Eingabefeld; der Bot ändert oder legt seine eigenen Routinen
  selbst an (`set_routine`, mit einer Zeile im Chat), nie die eines anderen Bots. War der Rechner zur fälligen Zeit aus,
  steht der Lauf als „verpasst“ da; auf Wunsch holt die Routine ihn am selben Tag nach und versucht einen
  fehlgeschlagenen noch einmal (beides standardmäßig aus).
- **Einstellungen durch einen Bot:** Richtet ein Bot etwas für dich ein (ein Relay auf einem Server, einen Schlüssel,
  Pushen aus einem Container), trägt er es selbst in die Einstellungen ein: `get_settings` zeigt sie, `set_settings`
  ändert die des Kontos, die des Rechners, auf dem er läuft, und das Relay (übernehmen mit dem Setup-Code, verlassen,
  buchen). Harmloses speichert er sofort, mit einer Zeile im Chat; Freigabestufen, Push-Vorschau, Git-Abgleich,
  Anmeldungen, Engines, Herunterfahren, Ordner, Schlüssel und das Relay zeigen erst eine Karte mit „Übernehmen“ und
  „Nicht jetzt“. Ein Schlüssel geht nie durch das Modell: Der Bot nennt einen Wert seines Tresors oder eine `.env`- oder
  Schlüsseldatei in seinem Ordner. Ebenfalls mit Karte: einen freigegebenen
  Ordner seines Rechners eintragen oder entfernen (`allowed_folders`, steht dann in `ALLOWED_ROOTS` und gilt sofort) und
  ein neues Konto (`create_account`; dein Gerät legt es beim Übernehmen an, nie als Admin) sowie Name und Bild
  des Kontos, in dem der Bot arbeitet (`set_account`; die Karte zeigt beides, dein Gerät ändert es). Benutzername,
  Personen, Geräte und andere Konten bleiben bei dir.
- **OpenFolk als MCP-Server, für Sprachassistenten:** Claude und ChatGPT können in ihrem eigenen Sprachmodus mit der
  Leitung deiner Bots sprechen: Setup › App › „OpenFolk als MCP-Server“ gibt dir eine Adresse, die du dort als eigenen
  Konnektor einträgst; bei der Anmeldung fragt OpenFolk, ob der Assistent darf. Er kann der Leitung Aufträge geben,
  Neues abholen, sagen, wer arbeitet, einen Bot stoppen und deine Antworten auf Freigaben, Rückfragen und Punkte für
  dich weitergeben. Per Stimme gilt eine Freigabe nur für diesen einen Schritt, und „Freigaben per Stimme“ schaltet sie
  je Assistent ab; Änderungen an Einstellungen und Konten bleiben in der App. Das Gespräch steht mit jeder so
  getroffenen Entscheidung in einem eigenen Chat der Leitung. Von Anfang an aus, braucht ein Relay auf einem Server; die
  Aufrufe gehen unverschlüsselt hindurch (`docs/internals/remote-mcp.md`).
- **Webhooks:** Eine Routine kann auch von außen starten: Im Editor eingeschaltet, bekommt sie eine Adresse
  `<relay>/hook/<token>` zum Kopieren, und ein POST dorthin (GitHub, Forgejo, n8n, ein Skript) startet sie, mit oder
  ohne Zeitplan. Standardmäßig erfährt der Bot nur, dass der Webhook aufgerufen wurde, und holt sich die Einzelheiten
  selbst; mit „Inhalt weitergeben“ bekommt er den Aufruf (Ereignis, Inhalt), den das Relay dann beim Durchreichen
  sieht. Aufrufe lassen sich nur signiert annehmen (GitHub, Forgejo, Gitea, GitLab, mit dem Schlüssel der Routine);
  Aufrufe während eines Laufs oder innerhalb einer Minute nach dem letzten starten zusammen einen Lauf. Von außen
  erreichbar ist die Adresse nur mit einem Relay auf einem Server.
- **Slash-Commands:** Im Chat eines Bots mit Claude listet „/“ am Anfang der Nachricht die Commands von Claude Code für
  den Ordner des Bots: eigene (`~/.claude/commands`, Skills), die des Projekts (`.claude/commands`), von Plugins und
  einige eingebaute wie `/compact` und `/context`. Claude Code führt sie aus wie im Terminal. Eine Nachricht, die mit
  `/name` beginnt, geht unverändert an den Bot, ohne Zitat oder Gruppenchat-Hinweis davor; das wirkt auch in Gruppenchats und
  Routinen. Codex und die anderen Engines bekommen keine Liste.
- **Gruppenchats:** „Neuer Bot, Gruppenchat oder Chat“ → „Neuer Gruppenchat“: mehrere Bots in einem Chat, Teilnehmer nach Bereichen angekreuzt, mit Name und Bild (hochgeladen oder „Mit KI erstellen“), mit `@id` und `@all`; Bots können sich per @
  weiterreichen.
- **Bereiche** in der Chatliste: „Neuer Bot, Gruppenchat oder Chat“ → „Neuer Bereich“ legt eine Überschrift an, die Bots und Gruppenchats in der Liste
  sortiert (kein Ordner auf der Platte; das ist der Arbeitsordner des Bots); ein Bot oder ein Gruppenchat kommt über das Menü
  („Bereich“) oder die Einstellungen hinein. Ein Tipp auf die Überschrift klappt den Bereich zu, langes Drücken benennt
  ihn um, verschiebt ihn (nach oben, nach unten) oder löscht ihn. Mit der Maus zieht man einen Bot oder einen Gruppenchat auf die
  Überschrift eines Bereichs (auf „Ohne Bereich“, um ihn herauszunehmen) und einen Bereich auf einen anderen, um seinen
  Platz zu tauschen. Laufende Bots und ungelesene Antworten stehen derweil oben, egal in welchem Bereich, außer der
  Bereich hält seine Bots („Bots bleiben im Bereich“ in seinem Menü). Der Schalter in der Zeile unter der Suche
  („Bereiche“ / „Chats“) listet stattdessen jeden Chat einzeln ohne Überschriften nach der letzten Aktion: die weiteren
  Chats eines Bots als eigene Zeilen mit seinem Bild, der Bereich hinter der Rolle; „Ungelesen“ daneben zeigt in beiden
  Ordnungen nur die Chats mit Ungelesenem. Jedes Gerät merkt sich beides. Auf Wunsch sortiert ein Bot die Liste selbst mit
  `set_folder` (Bots und Gruppenchats nach Id oder Name, ein neuer Bereich wird angelegt, auf Wunsch in einem anderen) und zeigt sie mit
  `list_folders`; sein Chat sagt, was er verschoben hat.
- **Bot an Bot** über die Werkzeuge `message_bot`, `list_bots` und `list_conversations`: Ein Bot gibt einem anderen
  Bot oder einem bestimmten Chat einen Auftrag (auch einem eigenen, etwa vom Brainstorming zum Coden), auch auf
  einem anderen Rechner. Das Ergebnis kommt von selbst in den auftraggebenden Chat zurück, egal wie lange es
  dauert; der Bot dort macht damit weiter, und du bekommst eine Benachrichtigung. Die Antwort nennt Bot und
  Chat, die geantwortet haben, und zitiert den Auftrag; „Chat öffnen“ darunter führt dorthin. Eine Leiste über dem Eingabefeld zeigt,
  auf wen der Chat seit wann wartet, mit „Nicht mehr warten“ und „Auftrag abbrechen“. Offene Aufträge überstehen einen
  Neustart, Schleifen werden abgelehnt. Welche Bots einer erreicht, steht in seinen Einstellungen unter „Kann Aufträge
  geben an“ (alle, ausgewählte oder keinen, jeweils mit allen ihren Chats).
- **Missionen:** Mission Control (Einstellungen › Missionen) gibt einem Team aus Bots ein langfristiges Ziel, das es
  selbstständig verfolgt. Der Builder macht aus einem Ziel in eigenen Worten einen Vorschlag (Erfolgs- und
  Abbruchkriterien, Team mit Porträts und einem Supervisor, Meilensteine, Risiken, Autonomie, Freigaberegeln, Budget,
  Leitplanken, Zeitplan), den du bearbeitest, bevor etwas angelegt wird. Der Supervisor führt die Mission in Zyklen, je
  ein Durchlauf in seinem Missions-Chat: Er plant Aufgaben, gibt sie als Aufträge ans Team, prüft Ergebnisse und
  protokolliert Entscheidungen mit Grund und Daten. Ein Ergebnis, deine Entscheidung, eine Meldung aus dem Team oder der
  Zeitplan startet den nächsten Zyklus. Vier Autonomiestufen legen fest, was dich vorher fragt, und ab Stufe 3 arbeiten die Bots des Teams an Missionsaufgaben
  ohne die Freigabe-Karten ihrer eigenen Stufe (Geheimnisse und die Leitplanken-Datei bleiben verwehrt); Budget, Autonomie,
  Regeln und Leitplanken ändern sich nur in der App, nie über einen Bot. Ein Zyklus je Mission zur Zeit, zwei Minuten
  Abstand, Budgetprüfung vor jedem, drei Fehlschläge blockieren, der Notaus stoppt Zyklen und Aufträge bis zum
  Fortsetzen. OpenFolk kennt kein Fachgebiet: Das Projekt liest seine Grenzen aus `.openfolk/mission.json` und meldet
  Zahlen in `.openfolk/metrics.json`, die die Missionsseite als Kacheln, Kurven und Tabellen zeigt. Tresor-Einträge
  an einer Mission bekommt jedes Teammitglied als Umgebungsvariable; was das Team selbst besorgt (Konten, Postfächer,
  API-Schlüssel), legt es mit `vault_store` in den Tresor, nie in einen Chat. Auf der Webseite eines Kontos, das das
  Team selbst angelegt hat, arbeitet jedes Teammitglied in seinem OpenFolk-Browser ohne Freigabekarten (Anmelden,
  Einstellungen, Schlüssel, Limits), auch außerhalb einer Aufgabe und bei pausierter Mission, vermerkt im Protokoll
  der Mission; Bestellen und Bezahlen fragen dort weiter, ebenso Konten, die du angehängt hast. Bei Registrierungen gibt es nur das
  Registrierungsprofil der Mission an (die geschäftliche Identität, die du unter Setup › Bots › Missionen
  einträgst oder ein Bot auf deinen Wunsch mit `set_settings` setzt); Privatdaten, Ausweis und
  Zahlung bleiben dein Schritt. Den Rahmen selbst kann das Team nicht ändern, nur vorschlagen: Ein Befund, dass ein
  Kriterium unerreichbar oder eine Grenze zu eng ist, kommt als Karte zu dir, und „Erlauben“ übernimmt die Änderung.
  Innerhalb des Rahmens wächst und rüstet sich das Team selbst: Der Supervisor nimmt Bots auf (`mission_add_member`),
  jedes Mitglied hängt MCP-Werkzeug-Server ins Projekt (`mission_add_tool`), beides bis Autonomiestufe 2 mit Rückfrage.
- **Online stellen:** Einstellungen › „Hosting“ hält die Orte, an die Bots etwas stellen dürfen: Hetzner Cloud, ein
  Coolify, GitHub oder Forgejo, Hetzner DNS oder Cloudflare, All-Inkl, mit Grenzen je Ziel: kostenpflichtige
  Bestellungen nie, jedes Mal fragen oder frei bis zu einem Monatsbudget, und ob Löschen fragt. Der Token bleibt bei
  OpenFolk; ein Bot erreicht den Anbieter nur über die Schleuse auf seinem Rechner (`OPENFOLK_HOSTING_<NAME>_URL` als
  API-Adresse, ohne Token), die den Token einsetzt, den Preis ausrechnet, dich vor allem, was kostet oder löscht, auf
  einer Karte im Chat fragt und protokolliert, was sie bestellt hat: Das Budget zählt nur Bestellungen über OpenFolk.
  Ein Bot ist der **Cloud-Agent** des Kontos (einer deiner Bots oder ein neuer von OpenFolk); er bekommt die
  Hosting-Skills (Hetzner-Server mit Coolify, App aus einem Git-Repository, DNS-Eintrag oder `sslip.io`, Health-Check)
  in seinen Ordner, die anderen Bots geben ihm Aufträge wie „stell <Repo> online“. Der erste Durchlauf dauert 15 bis
  25 Minuten und endet mit einer Ergebnis-Karte und einem Link, der 200 antwortet.
- **Chats mit Personen:** „Neuer Bot, Gruppenchat oder Chat“ → „Person“ öffnet einen Chat mit jemandem auf demselben Relay, einem Teammitglied oder
  einem Kunden, oder über eine Adresse mit jemandem auf einem anderen Relay (siehe Konten). Texte, Dateien und Sprachnachrichten gehen hin und her, mit Benachrichtigung, Ungelesen,
  Favorit, Stumm und Suche wie bei jedem Chat. „Gefällt mir“ im ⋯-Menü einer Nachricht der anderen Person setzt ein
  Herz daran, das ihr beide seht; „Gefällt mir nicht mehr“ nimmt es zurück. Ein Bot mit „Übergabe an“ in seinen Einstellungen bekommt das
  Werkzeug `hand_over`: Er schickt der Person seine Zusammenfassung, sie bekommt eine Benachrichtigung, und der User
  im Bot-Chat einen Knopf „Weiter mit …“. Bots lesen Chats zwischen Personen nicht. „Blockieren“ im Menü des Chats
  hält Nachrichten in beide Richtungen auf, bis „Blockierung aufheben“.
  Ein Bot kann einer solchen Person eine Karte mit Optionen schicken (`ask_person`), die du vorher ganz freigibst. Eine
  Option kann eine Anweisung für einen ihrer Bots tragen; sie läuft dort erst, wenn die Person Option und Bot gewählt hat.
  Die Auswahl kommt zu dir und deinem Bot zurück, das Ergebnis erst, wenn die Person es auf der Karte freigibt.
- **Gefällt mir:** „Gefällt mir“ im ⋯-Menü einer Bot-Antwort setzt ein Herz daran. Der Bot antwortet nicht darauf; er
  erfährt es mit deiner nächsten Nachricht in diesem Chat, samt einer Erinnerung an die Antwort, und kann sich als Wissen
  („workstyle“) merken, was dir an seiner Arbeitsweise gefällt. Nicht in Gruppenchats, wo die nächste Nachricht an einen
  anderen Bot gehen kann.
- **Melden:** „Melden“ im ⋯-Menü einer Bot-Antwort oder der Nachricht einer Person schickt sie mit Grund an die Admins
  des Relays, in deinen Chat mit ihnen. Gibt es außer dir keinen Admin, geht die Meldung über den Push-Dienst von
  openfolk.app an den Herausgeber der App, das OpenFolk-Team; die Mail an support@openfolk.app (auch unter
  Einstellungen › Über) ist der zweite Weg.
- **Dateien** anhängen, einfügen oder hineinziehen; Bots schicken Dateien mit `send_file` und erzeugen Bilder mit `make_image` (Bildmodell der gemeinsamen Einstellungen, eigener Schlüssel). Bilder
  stehen direkt im Chat (auch die eines Bots, vom Rechner geholt) und öffnen sich mit einem Tipp groß; Videos (MP4,
  WebM, MOV) und Audiodateien wie MP3 laufen in der App. Bis 20 MB je Datei, Ende-zu-Ende verschlüsselt über das Relay. Das
  Ordner-Icon im Kopf eines Bot-Chats zeigt seinen Arbeitsordner als Baum (auf dem Handy eine Seite, auf dem Tablet ein
  Panel, auf breiten Bildschirmen eine Spalte neben dem Chat); eine Datei öffnet sich im Hauptbereich, Text und
  Markdown werden dort bearbeitet und speichern sich selbst, das Zeilenmenü legt an, benennt um, löscht und lädt hoch.
  Hat der Bot die Datei inzwischen geändert, fragt die App, bevor sie überschreibt. Auf Wunsch setzt ein Bot
  mit `set_avatar` sein eigenes Profilbild aus einem Bild in seinem Ordner (PNG, JPEG, WebP oder GIF bis 300 KB) oder
  erzeugt eines mit `make_avatar` wie „Mit KI erstellen“ im Editor (ein Foto, nur mit dem Schlüssel des Bildmodells);
  sein Chat sagt es, der Editor setzt ein anderes zurück.
- **Wissen:** Bots sammeln Fakten mit `remember_fact` und verwandten Werkzeugen, je Bot, Ordner, Gruppenchat oder für alle.
  Die Fakten eines Ordners liegen im Ordner selbst, je eine Markdown-Datei unter `knowledge/` mit einer
  `INDEX.md`, auf die die `AGENTS.md` des Ordners verweist: Jede Engine und jedes Werkzeug kann sie lesen, und Git trägt sie zwischen Rechnern; ob sie committet
  werden, entscheidest du. Das Wissen für alle kann ebenso liegen: Mit einem „Ordner für das Wissen aller Bots“ in
  den Einstellungen des Rechners (Hauptkonto) steht es im `knowledge/` dieses Ordners, geteilt mit den Bots, die direkt
  dort arbeiten, und die Rechner gleichen es weiter ab, Bots anderswo behalten es. Fakten verweisen mit `[[name]]` aufeinander; der Block „Wissen“ auf der Seite des Bots durchsucht
  sie, zeigt die Verweise in beide Richtungen und wie oft und wann jeder Fakt gelesen wurde. „Wissen übernehmen“ dort
  holt, was ChatGPT, Claude oder ein anderer Assistent über dich weiß: dessen Prompt dort in einen Chat kopieren, die
  Antwort (eine JSON-Liste von Fakten) einfügen, und der Rechner des Bots liest die Fakten ins eigene Wissen des Bots,
  ohne Modell und ohne darin etwas auszuführen; was nach Schlüssel aussieht und vergebene Namen bleiben draußen.
  Mit `search_history` und `read_history` durchsuchen sie außerdem den Verlauf aller Chats auf ihrem Rechner (ohne
  Werkzeugausgaben) und beantworten so Fragen nach früheren Entscheidungen. Weiteres Wissen (Wiki, Notion,
  Confluence) kommt über die MCP-Server, die du anbindest.
- **Sprachnachrichten,** lokal mit faster-whisper umgewandelt. Je Gerät einstellbar diktiert das Mikrofon stattdessen
  ins Eingabefeld: Das Feld bleibt während der Aufnahme nutzbar, der Haken schreibt den Text an die Cursorstelle, und
  die Nachricht geht mit dem Senden-Button als Text hinaus. Welches Mikrofon aufnimmt, stellst du je Gerät unter
  Setup › Stimme ein. Das ist der einzige, optionale Python-Teil: Mit Python 3.9
  oder neuer auf dem Rechner richtet „Sprachnachrichten einrichten“ in seinen Einstellungen den Rest ein
  (`local/tools/requirements-voice.txt`, auch von Hand), bei einer NVIDIA-Karte mit den CUDA-Bibliotheken, und lädt
  das Modell: etwa 1,6 GB für `large-v3-turbo` (ohne Grafikkarte `small`, etwa 0,5 GB). Ein Python, das faster-whisper
  schon hat, wird so genommen. Dieselbe Umgebung liest Antworten mit Piper vor (`local/tools/speak.py`): kostenlos
  und offline, je Sprache eine männliche und eine weibliche Stimme (Deutsch: Thorsten und Kerstin), geladen von der
  Einrichtung oder beim ersten Gebrauch; etwas flacher als die Cloud-Stimmen.
- **Mikrofontest.** Am Handy zeigt langes Drücken auf das Mikrofon zwei Knöpfe: den Sprachdialog und den Mikrofontest (mit
  der Maus: Setup › Stimme). Der Test zeigt den Pegel live mit dem Strich, ab dem du als sprechend giltst, sagt, ob du zu
  leise oder zu laut bist, und zeigt, was die Spracherkennung auf dem Rechner des Bots verstanden hat, samt Aufnahme zum
  Anhören. An einen Bot oder in einen Chat geht nichts.
- **Sprachdialog.** Der Knopf neben dem Mikrofon öffnet eine Seite, auf der du freihändig mit einem Bot sprichst: Die
  Aufnahme geht nach einer Sprechpause von selbst raus, der verstandene Text und die Arbeit des Bots sind zu sehen,
  die Antwort wird Satz für Satz vorgelesen, während der Bot noch schreibt (ein Codeblock, sobald er geschlossen ist) und das Mikrofon geht wieder auf. Ein
  Tipp auf das Bild sendet sofort oder stoppt die Stimme; der Bot wird gebeten, kurz und gesprochen zu antworten.
  In der App läuft der Dialog im Chat „Sprachdialog“ des Bots auf einem schnellen Modell (Sonnet) mit
  frischem Kontext: Die erste Nachricht bekommt die letzten Nachrichten des Hauptchats, schwere Arbeit (Code, längere
  Recherchen, frühere Entscheidungen, „denk gründlich nach“) geht an den Hauptchat auf dem eigenen Modell des Bots mit
  seinem ganzen Kontext, und am Ende geht, was gesagt wurde, mit der nächsten Nachricht an den Hauptchat. „Sprachdialog
  auf einem schnellen Modell“ in den Einstellungen auf der Bot-Seite schaltet das je Bot ab; Bots auf einer anderen Engine als Claude sprechen
  wie bisher in ihrem Chat.
  Die Seite hält den Bildschirm an, wo der Browser das erlaubt; im Hintergrund pausiert sie und liest eine wartende
  Antwort, sobald du zurück bist. Nur in Bot-Chats, und Sprachnachrichten müssen auf dem Rechner des Bots
  eingerichtet sein.
  Mit „OpenAI Realtime“ in den Einstellungen (und einem OpenAI-Schlüssel) läuft der Dialog stattdessen wie in
  ChatGPT: `gpt-realtime-2.1` von OpenAI (oder das günstigere mini) hört zu, erkennt das Satzende und lässt sich
  unterbrechen; es gibt jede Bitte an den Bot weiter und spricht dessen Antwort. Deine Stimme geht dann an OpenAI und
  kostet einige Cent pro Minute; der Schlüssel bleibt auf dem Rechner, der die Verbindung öffnet.
- **Weiterleiten.** „Weiterleiten“ im ⋯-Menü einer Nachricht gibt sie an einen anderen Bot, einen Chat, einen
  Gruppenchat oder eine Person: Der gewählte Chat öffnet sich mit der Nachricht über dem Eingabefeld, du ergänzt ein paar
  Worte oder keine und schickst sie ab. Der Bot bekommt die ganze Nachricht und ihre Herkunft. Im Chat zeigt die
  Weiterleitung ein paar Zeilen; ein Tipp klappt den ganzen Text auf, die Zeile „aus …“ darunter führt in den Chat,
  aus dem sie kam.
- **Gelesen-Stand, Favoriten und fixierte Nachrichten** gelten auf allen Geräten und Rechnern.
- **Spalte neben dem Chat auf breiten Bildschirmen:** Ab etwa 1320 px öffnen sich die Seite des Bots, sein
  Ordnerbaum, seine Tasks und seine offenen Änderungen als Panel über dem Chat; ein Klick daneben schließt es. Die Stecknadel
  oben heftet es als Spalte neben dem Chat an, die bleibt, dem Chat folgt, den du öffnest, und über die Reiter oder die
  Symbole im Kopf des Chats umschaltet; ein zweiter Tipp auf das Symbol klappt sie ein. Schmaler öffnen sich die drei als Panel über dem Chat
  (Tablet) oder als Seite (Handy). Sein Reiter „Werkzeuge“ (nur Admins) enthält Terminal und Browser, dazu bei einem Bot mit Dashboard im Netz (https-Adresse in seinen Einstellungen) diese Seite in einem Rahmen, angemeldet über einen Einmal-Link vom Rechner des Bots. „Terminal“ führt Befehle im Ordner des Bots auf seinem
  Rechner aus: PowerShell unter Windows, sonst die Shell, ein Befehl nach dem anderen ohne Eingabe dorthin, die Ausgabe
  läuft mit, Tresorwerte geschwärzt; ein `cd` gilt für den nächsten Befehl. Gespeicherte Befehle stehen als Chips über
  dem Feld, auf allen Geräten des Kontos.
  „Browser“ zeigt den eigenen Browser des Bots live von seinem Rechner, zum Klicken und
  Tippen: eine Anmeldung, die der Bot nicht kann (Passwort, Code aus einer App, Captcha), auch vom Handy, mit einem
  Feld unter dem Bild für die Handy-Tastatur. Die Bots eines Rechners teilen sich dort einen Browser (Chrome, Edge oder
  Chromium), jeder in eigenen Tabs, und seine Anmeldungen bleiben; ein Bot kann einen eigenen behalten; das Playwright-Werkzeug eines Claude-Bots arbeitet im selben
  Browser. Ein Schalter in den Einstellungen des Rechners schaltet es ab. Braucht ein Claude-Bot dich dort, schreibt er
  den Link „Browser öffnen“, und eine Freigabe-Karte seines Browser-Werkzeugs hat „Browser ansehen“: Beides öffnet den
  Reiter auf seinem Browser. Ein leerer Browser zeigt die Website des Bot-Ordners (einen daraus gestarteten
  Dev-Server, eine gebaute Seite oder die Adresse unter „Website im Browser“); der Knopf „Website“ holt sie zurück.
- **Befehlspalette und Tastenkürzel:** Strg+K (Cmd+K am Mac) öffnet eine Palette über alles: Bots, Gruppenchats, Personen,
  Chats, Routinen, die Abschnitte der Einstellungen und Aktionen (neuer Bot, neuer Gruppenchat, Einstellungen,
  Status, ausgeschalteten Rechner wecken), dazu die Nachrichten der letzten vier Wochen („Ältere durchsuchen“ geht
  weiter zurück) und angehängte Dateien nach Namen; ein Treffer öffnet den Chat an der Stelle. Weitere Kürzel: Strg+N
  neuer Bot, Strg+Umschalt+N neuer Gruppenchat, Strg+F im Chat suchen, Strg+1 bis 9 der n-te Chat der Liste, Alt+↑/↓
  voriger oder nächster, Strg+[ und Strg+] zurück und vor durch die geöffneten Chats, Strg+I Eingabefeld, Strg+Enter
  senden von überall, Strg+B Liste ausblenden, Strg+, Einstellungen, Strg+/ Übersicht aller Kürzel; während eine Sprachnachricht aufnimmt, sendet Enter und verwirft Esc; unter Einstellungen › Tastenkürzel lässt sich jeder Befehl frei belegen, auch Mikrofon, Vorlesen, Bot anhalten und die Tabs des Chat-Menüs. Im Browser-Tab
  behält der Browser Strg+N, Strg+Umschalt+N und Strg+1 bis 9; die Desktop-App kennt alle und zeigt sie im Menü
  „Gehe zu“. Die Suche über der Liste leistet auf jedem Bildschirm dasselbe: ein Feld findet Agenten,
  Nachrichten, Dateien und Routinen auf einmal, nach Art gruppiert, die Agenten zuerst; Nachrichten auch dort erst aus
  den letzten vier Wochen, die neuesten zuerst.
- **Tabs** schwebend unten an der Liste: Bots, Repos (offene Änderungen aller Bots, mit Zähler), Missionen (mit der
  Zahl offener Entscheidungen), Status (die Rechner
  mit ihren Bots, Engines und Backend, Wecken und Herunterfahren, Kontingent der Abos mit 5-Stunden- und Wochenfenster, Fable getrennt, und wann jedes
  zurückgesetzt wird) und Einstellungen.
- **Offene Änderungen** der Git-Repos im Ordner eines Bots, mit Committen und Pushen oder Holen je Repo. „Wird gepusht“
  listet die Commits, die ein Push mitnimmt; ein Tipp zeigt die Dateien, einer auf eine Datei ihre Änderung. Pushen
  braucht Zugangsdaten, die das Backend ohne Terminal erreicht (siehe „Git-Zugang“ unter Dauerbetrieb). Läuft das
  Backend mit altem Code, bietet es einen Neustart an, der wartet, bis kein Bot mehr arbeitet; solange er wartet, nennt
  der Hinweis, worauf, und „Jetzt neu starten“ startet nach einer Rückfrage sofort neu und bricht laufende Aufträge ab;
  nur ein laufender Commit samt Push wird noch fertig. Was du einem Bot selbst aufgetragen hast, geht nach einem Neustart
  oder Absturz von selbst weiter, einmal: Der Bot prüft zuerst, welche seiner letzten Schritte angekommen sind.
- **Repos bleiben aktuell:** Beim Start, nach dem Aufwachen, alle 15 Minuten, nach einem Push aus der App auf
  einem anderen Rechner und vor einem Auftrag eines Bots (höchstens alle drei Minuten) holt das Backend die Repos
  seiner Bots und spult sie vor. Offene Änderungen stören nicht, solange die neuen Commits andere Dateien betreffen;
  eigene Commits oder Änderungen an denselben Dateien schon. Nie Merge, Rebase oder Reset, nicht während ein Bot darin
  arbeitet. Was nicht geht, steht mit Grund unter „Offene Änderungen“ und einmal als Meldung im Tab „Status“ mit „Bot
  soll es zusammenführen“: Das legt den Auftrag in den Chat des Bots, abschicken tust du ihn. Mit „Webhook für Pushes“
  in den Einstellungen melden GitHub, Forgejo oder GitLab einen Push sofort. Ein Schalter in den Einstellungen schaltet
  alles ab.
- **Arbeitsstand beim Rechnerwechsel:** Liegt Arbeit noch nicht auf dem Git-Server (nicht committete Änderungen, neue
  Dateien, nicht gepushte Commits), nimmt der Umzug sie mit. Sie geht verschlüsselt über das Relay,
  ohne Push; der neue Rechner spielt ein, was sauber passt, und legt den Rest unter `.git/openfolk-work/` im Repo ab.
- **VS Code und Terminal:** Sessions aus VS Code oder dem Terminal mitlesen und als Chat übernehmen; auf der
  Chat-Menü im Panel „Chats“ ganz unten die seines Ordners (mit „Alle und Übergabe“ zu ihrer Seite), über „Sessions am Rechner“ im „+“-Menü die aller Ordner jedes wachen Rechners,
  neueste zuerst („Hier weitermachen“ nimmt dort den Bot, in dessen Ordner die Session liegt). Codex-Threads aus der
  VS-Code-Erweiterung und der CLI stehen mit darin; weitergemacht wird mit Codex, und das braucht die ChatGPT-Anmeldung.
  Für Cursor, Copilot, Antigravity, OpenCode, Hermes, Qwen Code und Goose gibt es keine lesbare Liste ihrer Sessions.
  „Diesen Chat in der IDE öffnen“, „… im Terminal öffnen“ und „… in Claude Desktop öffnen“ über der Liste übergeben die Session eines Chats an seinen
  Rechner: an eine IDE mit der Claude-Code-Erweiterung (standardmäßig VS Code; Cursor, Windsurf, VS Code Insiders oder
  VSCodium in den Einstellungen des Rechners gewählt, der Knopf nennt sie dann) an ein Terminal mit `claude --resume` oder,
  wo sie installiert ist, an die App Claude Desktop (Reiter „Code“, mit Claude-Abo; dieselbe Session, keine Kopie);
  `HANDOVER_IDE` und `HANDOVER_TERMINAL` in der `.env` setzen andere Befehle und gehen der Auswahl vor, abschalten in den
  Einstellungen des Rechners. Läuft das Backend ohne Desktop (Windows-Aufgabe in Sitzung 0,
  Linux-Dienst), öffnet die Desktop-App in der angemeldeten Sitzung die Fenster für es.
- **Mehrere Rechner:** Auf jedem Rechner läuft dasselbe Backend, die Bots gibt es nur einmal. Jeder Bot wohnt auf
  einem Rechner und arbeitet dort in einem Ordner; schläft der Rechner, schläft der Bot, und die App bietet das
  Wecken an. Nichts weicht von selbst auf einen anderen Rechner aus. Rechner tauschen Arbeit wie Menschen über Git
  aus: Wird ein Projekt auf zwei Rechnern bearbeitet, hat jeder seinen Klon und seinen Bot. Jeder Rechner hat einen
  Ordner für Bots (in seinen Einstellungen, „Standardordner für neue Bots“, mit dem Ordner-Browser gewählt; ohne Wahl der erste freigegebene Ordner), und der
  Rechner eines Bots merkt sich, wo der Bot darunter liegt und welches Repository dazugehört. Ein Umzug ist ein Tipp
  auf den anderen Rechner auf der Seite des Bots, ohne Rückfrage: Der Bot kommt an dieselbe Stelle unter dem Ordner
  für Bots des neuen Rechners, das Repository wird dort geklont, falls es fehlt, ein Ordner ohne Repository wird
  angelegt, ein schlafender Rechner wird dafür geweckt, und die Sessions ziehen mit dem ganzen Kontext mit. Nur wenn die Stelle dort schon anders belegt ist oder
  der Ordner außerhalb der freigegebenen Ordner liegt, fragt die App nach Ordner und Repository. Ein weiterer Chat kann
  auch allein umziehen („Nur dieser Chat“ am Rechner-Knopf des Eingabefelds): Der Bot arbeitet dann auf zwei Rechnern
  zugleich, Hauptchat, Routinen und Aufgaben bleiben, wo sie sind. Dafür braucht der Ordner ein Repository mit origin;
  nicht committete Änderungen bleiben zurück.
- **Dokumente:** Ein Rechner kann einen Dokumentenordner haben (Setup › Rechner): einen lokalen Ordner, den dein Cloud-Dienst
  abgleicht; so geht jeder Dienst, und OpenFolk braucht keine Zugangsdaten. Ein Bot erreicht ihn nur mit eigenem Recht in seinen
  Einstellungen, „Lesen“ oder „Lesen und schreiben“; Löschen fragt immer nach. Befehle finden ihn als `$OPENFOLK_DOCUMENTS`. Was ein
  Bot liest, geht an seinen KI-Anbieter. Kein harter Schutz: Ein Programm, das der Bot selbst schreibt, läuft mit deinen Rechten.
- **Nachricht löschen:** „Nachricht löschen“ im Menü einer eigenen Nachricht entfernt Text und Anhänge endgültig, auf allen deinen Geräten
  und Rechnern und im Chat mit einer Person auch auf deren Seite. Was ein Bot gelesen hat, bleibt in seiner Sitzung; ein Passwort oder
  Token darin also trotzdem ändern.
- **Präsentationsmodus:** Für Bildschirmaufnahmen blendet Setup → App → „Präsentation“ ausgewählte Bereiche, einzelne Bots und Gruppenchats
  sowie die Personen auf diesem Gerät überall in der App aus; das Menü hinter dem Logo schaltet ihn. Andere Bots können die Namen in ihren Chats weiter nennen, und Benachrichtigungen kommen weiter an.
- **Einstellungen:** Sprache, Darstellung, Benachrichtigungen, Geräte und Sicherheit; je Gerät, ob das Mikrofon Sprachnachrichten
  sendet (Standard) oder ins Eingabefeld diktiert und ob die Antwort auf eine Sprachnachricht von selbst vorgelesen wird, sobald sie fertig ist (Standard: an). Für alle Rechner: die
  KI-Dienste (API-Schlüssel von OpenAI, Google Gemini, ElevenLabs und Inworld als Liste; die letzten beiden nur zum Vorlesen), der Tresor (Zugangsdaten für die Arbeit der Bots, siehe „Sicherheit“), das Bildmodell für Profilbilder, wie der Sprachdialog läuft (in der App oder über OpenAI Realtime), die Stimme zum
  Vorlesen von Antworten (mit einem Schlüssel von Gemini, ElevenLabs oder
  Inworld dessen Stimme, in dieser Reihenfolge, sonst der Rechner des Bots, wenn dort Sprachnachrichten eingerichtet sind, sonst die des
  Geräts; bei einer Cloud-Stimme geht der Text an diesen Anbieter), Sprache der Sprachnachrichten,
  was App-Benachrichtigungen zeigen, Repos aktuell halten und der Erklärmodus (Standard aus: eingeschaltet sagt jeder
  Bot vor einer Änderung in zwei, drei Sätzen in Alltagssprache, was er vorhat und warum, danach, was anders ist und
  wie man es prüft, und erklärt Fachbegriffe beim ersten Mal; er arbeitet weiter selbstständig; die Erklärungen stehen getrennt vom Chat
  hinter einem Knopf im Chat-Kopf) und die empfohlenen Regeln von OpenFolk (Arbeitsweisen, die jeder Bot im
  Systemprompt bekommt, je Regel ein Schalter, Standard an: Erledigtes auch in anderen Aufgaben der tasks.md abhaken,
  vor dem Bauen nachsehen, ob es das schon gibt, auf andere Chats im selben Ordner achten, Aufwand für die Umsetzung
  mit KI schätzen; eigene RULES.md und Arbeitsanweisungen gehen vor). Je Rechner (nur Hauptkonto): die KI-Anbieter, die dort laufen, jeder über sein Abo oder einen Schlüssel (als „Coding-Agenten“ zuerst im obersten Block „KI-Dienste“),
  Herunterfahren mit Countdown und Verhalten
  nach Weck-Routinen, Autologin, „In der IDE / im Terminal öffnen“, Sprachmodell. Ein Browser erfährt nur, ob ein
  Schlüssel hinterlegt ist; zu den anderen Rechnern reisen Schlüssel nur Ende-zu-Ende-verschlüsselt. Was Befehle
  ausführt oder eine Sicherheitsgrenze zieht (Skripte, Befehle, erlaubte Ordner), bleibt in der `.env`.

## Kostenkontrolle

OpenFolk verkauft keine Tokens: Jede Engine läuft mit deinem eigenen Abo oder deinem eigenen Schlüssel, auf deinem
eigenen Rechner. Dazu kommen der Blick darauf, was die Bots verbrauchen, und ein paar Grenzen, die halten, ohne dass
jemand zusieht.

- **Zuerst dein Abo.** Der Tab „Status“ zeigt, wie viel vom 5-Stunden- und vom Wochenfenster von Claude und Codex
  verbraucht ist und wann jedes zurückgesetzt wird; eine Benachrichtigung meldet, wenn ein Limit erreicht ist.
- **Ein Deckel für den API-Schlüssel.** Mit Abo und Schlüssel zusammen nutzen die Bots das Abo, bis es sein Limit
  meldet, und machen mit dem Schlüssel weiter, bis das Limit zurückgesetzt ist, höchstens bis zu einem Tages- und
  einem Monatsbetrag, den du festlegst (etwa das monatliche API-Guthaben eines Team-Plans). Der Auftrag, den das Limit gestoppt hat, läuft noch einmal; ohne Schlüssel macht der Chat nach
  dem Reset von selbst weiter.
- **Ein Budget je Mission.** Eine Mission hat ein Token-Budget, geprüft vor jedem Zyklus, und getrennt davon ein
  Budget für echtes Geld. Beide änderst nur du in der App, nie ein Bot, und der Notaus stoppt alles, bis du
  fortsetzt.
- **Nutzung je Bot.** Tokens und Kosten je Bot und Monat, aufgeteilt danach, was sie ausgelöst hat (Chat, Routinen,
  Aufträge anderer Bots, Missionen), mit den teuersten Aufträgen des Monats. Nur Zahlen, wie die Engines sie melden,
  nie geschätzt.
- **Wo ein Bot leichter wird.** Die Grundlast, die jeder Auftrag mitnimmt, bevor der Bot etwas tut, aufgeteilt in
  die Teile seines Systemprompts und seine MCP-Server.
- **Ein kleineres Modell, wo es reicht.** Eine Routine kann mit einem kleineren Modell laufen als ihr Bot. Arbeitet
  eine Routine oder ein Bot eine Weile leicht auf einem großen Modell, schlägt OpenFolk das nächstkleinere vor; es
  wechselt nie von selbst.
- **Ein Sparmodus je Chat** und ein Wochenbericht eines Bots deiner Wahl, der in einer ruhigen Woche nichts kostet.

Ein Budget je Bot und je Bereich der Liste gibt es noch nicht.

### Mehrere Claude-Anmeldungen

Jedes OpenFolk-Konto meldet sich mit seinem eigenen Plan bei Claude an, auf jedem Rechner für sich: Eine zweite
Person mit eigenem Konto lässt ihre Bots über ihren eigenen Sitz laufen, nie über deinen. Ihre Limits, die Balken im
Tab „Status“ und das Protokoll der 5-Stunden-Fenster (`get_usage`) zählen je Konto und je Anmeldung.

Hast du selbst mehr als einen Plan, etwa ein Einzelabo und einen Team-Sitz, füge die weitere Anmeldung unter Setup ›
KI › Claude-Anmeldungen hinzu: `claude setup-token` in einem Terminal ausführen, das bei diesem Plan angemeldet ist,
und einfügen, was der Befehl ausgibt. Das Token bleibt in einer privaten Datei deines Kontos auf diesem Rechner und
geht nie zurück an einen Browser. Jede Anmeldung dort muss dir selbst gehören: Einen Team-Sitz darf nur die Person
nutzen, für die er gebucht ist; die Anmeldung einer anderen Person gehört in deren eigenes Konto, und OpenFolk
wechselt nie auf die Anmeldung eines anderen Kontos.

Erreicht Claude ein Limit, geht es in dieser Reihenfolge weiter:

1. **Deine nächste freie Anmeldung**, nur mit „Am Limit auf meine nächste freie Anmeldung wechseln“ (standardmäßig
   aus). Der Auftrag, den das Limit gestoppt hat, läuft dort in derselben Sitzung noch einmal, und der Chat sagt,
   welche Anmeldung jetzt läuft und warum; ist das Limit der ersten zurückgesetzt, gehen die Bots zu ihr zurück, auch
   das steht im Chat. Eine Anmeldung, die mit bezahltem Nutzungsguthaben weitermachen würde, zählt als am Limit,
   solange eine andere deiner Anmeldungen frei ist: Das Guthaben kommt nach deinen Anmeldungen.
2. **Das Nutzungsguthaben** der Anmeldung („extra usage“ eines Team-Sitzes), wenn keine deiner Anmeldungen mehr frei
   ist: Claude macht darüber von selbst weiter, wo deine Organisation es erlaubt. Der Tab „Status“ zeigt das mit der
   Summe dieses Monats zu API-Preisen, oder warum nicht (aufgebraucht, für den Sitz nicht freigegeben); die Grenze
   setzt du bei Anthropic.
3. **Der API-Schlüssel** mit Tages- und Monatsgrenze: für den Eigentümer der Schlüssel des Rechners (Setup › Rechner ›
   Claude „Abo und API-Schlüssel, nach Regeln“), für jedes andere Konto ein eigener unter Setup › KI ›
   Claude-Anmeldungen. Ein anderes Konto nutzt nie den Schlüssel des Rechners.

Ohne all das wartet der Chat auf den Reset und macht dann von selbst weiter.

### Mehrere ChatGPT-Anmeldungen (Codex)

Codex geht genauso mit ChatGPT-Plänen. Unter Setup › KI › ChatGPT-Anmeldungen (Codex) fragt „Weitere eigene
ChatGPT-Anmeldung“ nach einem Namen und startet auf dem Rechner die Geräte-Anmeldung von Codex: den angezeigten Link
auf einem beliebigen Gerät öffnen, dort mit dem anderen ChatGPT-Konto anmelden und den Code eingeben. In OpenFolk wird
nichts eingefügt; die Anmeldung liegt in einem eigenen Ordner auf diesem Rechner, der Threads, Skills, Regeln,
Standardmodell und `AGENTS.md` deines eigenen Codex-Ordners mitnutzt. Die Liste nennt ChatGPT-Konto und Plan jeder
Anmeldung und lehnt dasselbe Konto ein zweites Mal ab. Auch hier gilt: Jede Anmeldung muss dir selbst gehören.

Mit „Am Limit auf meine nächste freie Anmeldung wechseln“ (standardmäßig aus) läuft ein Codex-Auftrag am Limit auf
deiner nächsten freien Anmeldung im selben Thread noch einmal, der Chat sagt es, und nach dem Reset gehen die Bots
zurück. Läuft Codex über den OpenAI-Schlüssel (Setup › Rechner › Codex), warten die Anmeldungen; eine Mischung aus Abo
und Schlüssel nach Regeln gibt es für Codex nicht.

## Für Agenturen: ein abgeschlossener Bereich je Kunde

Wer Bots für mehrere Kunden betreibt, hält sie auf einem von drei Wegen auseinander, von leicht bis streng:

- **Ein Konto je Kunde** auf deinem Relay: eigene Bots, Chats, eigenes Wissen, eigene Geräte und eigene Anmeldungen
  bei Claude und Codex, Abos und Verbrauch bleiben also getrennt. Du hakst an, auf welchen Rechnern das Konto läuft,
  und mit „Kunde: Chats nur mit den Admins“ erreicht ein Kunde sein Team und keinen anderen Kunden.
- **Ein Relay je Kunde:** Jedes Relay behält seine eigenen Rechner, Konten, Geräte und seinen eigenen
  Ende-zu-Ende-Schlüssel. Die Apps sind in mehreren Relays gleichzeitig angemeldet und zeigen die Bots aller in einer
  Liste, mit dem Namen des Relays als Kennzeichen.
- **Der eigene Computer des Kunden:** Du bereitest Konto und Bots vor und schickst einen Link; die Bots laufen auf
  dem Rechner des Kunden mit dessen Abo. Deine Bots, Chats und Rechner erreichen diesen Computer nie, und seine Chats
  erreichen deine nicht.

In jedem Fall reicht das Relay nur weiter, was es nicht lesen kann, und speichert keine Nachrichten, und die
Anmeldungen bei den KI-Anbietern verlassen die Rechner nie. Einzelheiten stehen unter [Konten](#konten) und
[Sicherheit](#sicherheit); dort steht auch, was sich Konten auf einem Rechner teilen.

## Voraussetzungen

- Node 22.18 oder neuer und npm (nicht für die Desktop-Apps, die ihr eigenes mitbringen).
- Claude Code CLI mit Abo angemeldet (`claude` einmal starten) oder ein Anthropic-API-Schlüssel in den
  Einstellungen des Rechners (anlegen unter platform.claude.com/settings/keys; der Rechner fragt Anthropic vor dem
  Speichern kostenlos, ob er gilt, abgerechnet wird über das Guthaben des Console-Kontos).
  Bitte die Nutzungsbedingungen von Anthropic für das Abo beachten; für automatisierten oder geteilten Einsatz ist
  der API-Key-Modus die sichere Wahl.
- Optional: Codex, Cursor, Copilot oder Antigravity mit eigenem Login (siehe englisches README). OpenCode läuft ohne
  Login mit Gratis-Modellen; deren Anbieter dürfen die Daten fürs Training nutzen. API-Keys aus der Umgebung bekommt
  OpenCode nie. Hermes Agent ist ein Python-Programm (`uv tool install "hermes-agent[acp,mcp]"`, danach `hermes setup`
  für Anbieter, Modell und Schlüssel); OpenFolk gibt ihm keine Schlüssel, stellt seine Freigaben fest auf „manuell“ und
  lässt sein Gedächtnis und die Skills, die er selbst anlegt, in `~/.hermes`. Qwen Code (`npm install -g
  @qwen-code/qwen-code`, danach `qwen` und `/auth`) und Goose (CLI von goose-docs.ai, danach `goose configure`) bringen
  Anbieter, Modell und Schlüssel ebenso selbst mit und fragen immer, bevor sie handeln, außer bei dem, was du im
  Programm selbst dauerhaft erlaubt hast.
- Optional: ein **eigener OpenAI-kompatibler Endpunkt** (Ollama, LM Studio, vLLM, LiteLLM, DeepSeek, Qwen, OpenRouter …)
  in den Einstellungen des Rechners, „Eigener Endpunkt“: die Adresse, ein Schlüssel, wenn der Server einen verlangt, und
  die Modelle, falls seine Liste fehlt oder zu lang ist. Die Modelle laufen auf OpenCode mit diesem Endpunkt als einzigem
  Anbieter. Einfaches http erreicht nur einen Server auf dem Rechner oder im eigenen Netz; zieht die Adresse auf einen
  anderen Server um, wird der hinterlegte Schlüssel entfernt.
- Optional: dasselbe mit **Ollama** über OpenCodes eigene Konfiguration, für mehrere Anbieter nebeneinander: Das Modell ist dann selbst der Bot, mit OpenCodes Werkzeugen
  und OpenFolks Freigaben, und nichts verlässt den Rechner. Ollama als Anbieter in OpenCodes eigene Konfiguration auf
  dem Rechner des Backends eintragen, `~/.config/opencode/opencode.json` (im Backend-Container
  `/home/node/.config/opencode/opencode.json`, bleibt im Home-Volume; für ein Ollama auf dem Host
  `http://host.docker.internal:11434/v1`, unter Linux dafür `extra_hosts: ["host.docker.internal:host-gateway"]` im
  Dienst und ein Ollama, das nicht nur auf localhost lauscht, `OLLAMA_HOST=0.0.0.0`), und das Backend neu starten; die Modelle erscheinen als „Ollama (local)/… (OpenCode)“. Beispiel im englischen
  README. Ein Modell nehmen, das Werkzeugaufrufe beherrscht (Qwen3, gpt-oss, Llama 3.1 oder neuer); kleine Modelle
  scheitern oft daran. Ollamas Standard-Kontext von einigen tausend Tokens reicht für den Prompt eines Agenten nicht:
  auf der Ollama-Seite mit `OLLAMA_CONTEXT_LENGTH` anheben (z. B. 32768). OpenFolks Freigaberegeln kommen zu dieser
  Konfiguration dazu, sie wird nicht ersetzt.
- Optional: Langdock mit einem persönlichen API-Schlüssel oder Model-Gateway-Schlüssel aus Langdock in den
  Einstellungen des Rechners (der Rechner fragt Langdock vor dem Speichern nach den Modellen des Arbeitsbereichs;
  EU-Region). Claude-Modelle laufen auf Claude Code mit Langdocks Adresse und dem Schlüssel, die anderen auf OpenCode
  mit Langdock als einzigem Anbieter; ohne Model Gateway nur die Modelle von Anthropic und OpenAI.
- Jeder Anbieter meldet sich entweder über sein Abo oder mit einem Schlüssel an, der in den Einstellungen des Rechners
  unter „KI-Anbieter“ hinterlegt ist (OpenAI-API-Schlüssel für Codex, Cursor-API-Schlüssel, GitHub-Token mit
  Copilot-Zugriff, Gemini-API-Schlüssel für Antigravity). Schlüssel aus der Umgebung bekommt keine Engine. Dort
  abgeschaltete Anbieter startet der Rechner nicht; eine neue Installation hat alle abgeschaltet, bis man in den ersten
  Schritten die eigenen wählt.
- Claude kann auch beides: „Abo und API-Schlüssel, nach Regeln“ nutzt das Abo, bis es sein Limit meldet (oder schon
  Anthropics Warnung davor), dann den API-Schlüssel bis zum Reset, höchstens bis zu einem Tagesbudget in US-Dollar.
  Den Zug, den das Limit abgebrochen hat, startet die Sitzung mit dem Schlüssel neu.
- Optional: ein Host für das Relay mit HTTPS, für das Handy von überall und mehrere Rechner. Ohne läuft das Relay
  im Backend. Das Relay allein passt auf den kleinsten VPS; mit einem Backend im Container daneben mindestens 2 GB
  Arbeitsspeicher und 10 GB Platte (`docs/running.md`, „Server size“).
- Optional: Node.js mit npm für die Bots und ihre Browser-Automatisierung, Python 3.9 oder neuer für die
  Spracherkennung. Eine neue Installation fragt in den ersten Schritten danach; die Einstellungen des Rechners
  installieren beides mit winget (Windows) oder Homebrew (Mac), unter Linux nimmst du deine Paketverwaltung.
- Optional: Android Studio bzw. Xcode für die Mobile-Apps
  (`mobile/README.md`, englisch, auch zur Einrichtung von APNs und FCM).

## Loslegen

Die Desktop-Apps für Windows, Linux (AppImage, .deb) und macOS bringen das Backend mit: beim ersten Start „Auf
diesem Rechner starten“ wählen, bei Claude Code anmelden, wenn die App danach fragt, fertig (`desktop/README.md`,
englisch). Sie kommen aus den [Releases](https://github.com/OpenFolk/OpenFolk/releases) und aktualisieren sich von dort
selbst. Die erste Update-Prüfung eines Tages zählt openfolk.app anonym mit (Tagessummen je System, Version und Woche der ersten
Zählung, ohne IP-Adresse und Kennung, öffentlich unter [openfolk.app/update/stats.json](https://openfolk.app/update/stats.json)); in den
Einstellungen unter „Datenschutz“ lässt sich das abschalten. Aus dem Quellcode:

```sh
git clone https://github.com/OpenFolk/OpenFolk.git openfolk
cd openfolk
npm install
npm start
```

Das ist die ganze Einrichtung auf einem Rechner. Ohne `.env` startet das Backend das Relay im eigenen Prozess auf
`http://127.0.0.1:8787`, erzeugt beim ersten Start alle Schlüssel (`local/data/`) und öffnet die Web-App im Browser
mit einem Pairing-Link, der den Browser anmeldet und ihm den Ende-zu-Ende-Schlüssel übergibt. Solange kein KI-Anbieter bereit ist,
zeigt die Startansicht neben der Liste (auf dem Handy oben in der Liste) die Anmeldung: KI-Anbieter wählen (eine neue Installation startet ohne, man hakt die
eigenen an; ist Claude Code auf dem Rechner schon angemeldet, ist Claude gleich an und die Frage entfällt) und bei
einem anmelden (Claude Code mit dem Abo im Browser, den die App auf dem Rechner öffnet, in einem Terminal dort, wenn
das Backend ohne Desktop läuft, oder mit einem Anthropic-API-Schlüssel direkt im Schritt; Codex und Copilot mit einem Gerätecode, den man auf einem beliebigen Gerät
eingibt), erster Bot, Handy koppeln. Jeder Schritt hakt sich selbst ab. Ohne Abo und Schlüssel schaltet „Ohne
Anmeldung ausprobieren“ die Gratis-Modelle von OpenCode ein, die keine Anmeldung brauchen (deren Anbieter dürfen die
Daten fürs Training nutzen); der erste Bot läuft dann mit OpenCode, Claude kommt später dazu.

```sh
npm run pair                          # Pairing-Link und QR-Code für ein weiteres Gerät (15 Minuten, einmalig)
node local/tools/e2e.mjs password     # Passwort der Web-App, nur ohne Pairing-Link nötig
```

Der Pairing-Link enthält den Ende-zu-Ende-Schlüssel. Das Backend zeigt ihn deshalb nur in einem interaktiven
Terminal, nie in einer Logdatei; als Dienst oder Container gestartet nennt es stattdessen `npm run pair`.

| Du willst | Weg |
| --- | --- |
| ausprobieren oder nur an diesem Rechner arbeiten | die Desktop-App („OpenFolk neu einrichten“) oder `npm start` |
| Handy von überall, Push, schlafende Rechner wecken | eigenes Relay auf einem Server, Backend auf dem PC |
| dasselbe ohne eigenen Server | „Relay buchen“ in der Desktop-App: ein eigenes Relay bei openfolk.app, 9 € im Monat |
| Bots, die laufen, während die PCs aus sind | Relay und Backend zusammen auf einem Server (`docker-compose.server.yml`) |

**Relay buchen** ist der einzige bezahlte Teil, ein Angebot der Flowdesk GmbH nur für Unternehmer, weltweit (9 € zzgl. USt.):
in der Desktop-App unter Einstellungen › Geräte und Sicherheit › „Relay buchen“. Die Bezahlseite öffnet sich im
Browser; nach der Zahlung übernimmt das Backend ein eigenes Relay unter `<name>.relay.openfolk.app` und zieht selbst
um, die App zeigt den QR-Code fürs Handy. Das Relay läuft mit demselben Open-Source-Image wie jedes andere und sieht
nur das Routing. „Abo verwalten“ und „Kündigen“ stehen an derselben Stelle, „Zurück zum eingebauten Relay“ geht
jederzeit. Wer OpenFolk selbst baut oder weitergibt, schaltet das Angebot mit `RELAY_SHOP_URL=off` ab oder richtet es
auf einen eigenen Shop.

Weitere Rechner brauchen ein gemeinsames Relay. Am einfachsten in der App: Einstellungen, Rechner, „Rechner
hinzufügen“, dann auf dem neuen Rechner den Link in der Desktop-App einfügen („Diesen Rechner an meinen Server
anschließen“) oder nach `npm install` den angezeigten Befehl `npm run join -- "<Link>"` ausführen. Unter Windows
und Linux startet die Desktop-App ihr Backend auf Wunsch auch ohne Anmeldung („Auch ohne Anmeldung laufen“ im
Tray-Menü; unter Linux als systemd-Benutzerdienst, mit dem .deb-Paket, nicht dem AppImage), damit ein geweckter
Rechner sich von selbst meldet. Der Rechner bekommt ein eigenes Token und lässt sich in den Einstellungen wieder abmelden; die Schlüssel
kommen verschlüsselt von den anderen Rechnern. Von Hand: `npm run env` schreibt die erzeugten Werte (`E2E_KEY`,
`AGENT_TOKEN`, Push-Schlüssel) in die `.env` des ersten Rechners, die dann auf die anderen kopiert wird.
Die Verschlüsselung lässt sich nicht abschalten; ein früheres `E2E_KEY=off` wird ignoriert. Codex und Copilot sind
optionale npm-Abhängigkeiten (etwa 600 MB); wer nur Claude nutzt, installiert mit `npm install --omit=optional`. Die Desktop-App lässt alle drei
aus ihrem Installer; fehlt eines, lädt die App es zuerst (Codex 170 MB, Copilot 100 MB, OpenCode 80 MB; die
festgelegte Version aus der npm-Registry, gegen die Prüfsumme des Lockfiles geprüft): Codex und Copilot bei der
Anmeldung, OpenCode beim Einschalten.

## Dauerbetrieb

**Desktop-App oder Quellcode?** Alle `npm`-Befehle in dieser Anleitung (`npm run claim`, `npm run pair`, `npm run join`,
`npm run restart`, `npm run env`) gelten für einen Checkout des Quellcodes und laufen im Ordner `openfolk` nach
`npm install`; in einer PowerShell ohne Checkout scheitern sie. Die Desktop-App hat keinen Checkout, bei ihr geht jeder
dieser Schritte über die Oberfläche: das Relay übernehmen unter Einstellungen → „Geräte und
Sicherheit“ → „Auf ein Relay auf einem Server umziehen“; ein Gerät koppeln unter „Weiteres Gerät koppeln“; einen weiteren
Rechner mit dem Link aus „Rechner hinzufügen“, den die Setup-Seite der App nimmt („Diesen Rechner an meinen Server
anschließen“), oder per QR-Code auf der Setup-Seite, den ein angemeldetes Handy scannt; Neustart und „Auch ohne Anmeldung laufen“ im Tray-Menü. Ihre `.env` liegt im Profilordner der App
(Windows `%APPDATA%\OpenFolk`, macOS `~/Library/Application Support/OpenFolk`, Linux `~/.config/OpenFolk`), nie in
einem Checkout.

### Eigenes Relay in fünf Schritten

Für das Handy von überall, Push, mehrere Rechner und Bots, die einen schlafenden PC wecken. Das Relay ist ein Container
mit einem Volume; es speichert keine Nachrichten und sieht keine Zugangsdaten.

1. **Container starten** auf einem Docker-Host (VPS, Coolify, Unraid, Heimserver):

   ```sh
   docker run -d --name openfolk-relay --restart unless-stopped -p 8787:8787 \
     -v openfolk-relay:/data ghcr.io/openfolk/openfolk:latest
   docker logs openfolk-relay      # der Einrichtungscode
   ```

   In Coolify stattdessen eine Ressource *Docker Image* `ghcr.io/openfolk/openfolk:latest` mit Port `8787`, Domain
   und einem Persistent Storage unter `/data`; der Code steht im Log der Anwendung.
2. **HTTPS davor:** ein Reverse-Proxy (Coolify, Traefik, Caddy, nginx) mit Zertifikat, der WebSockets durchlässt.
   `https://relay.example.com/health` muss antworten. Der Setup-Code gilt, bis das Relay einen Besitzer hat.
3. **Relay übernehmen** von dem Rechner, auf dem dein Backend schon läuft. Desktop-App: Einstellungen → „Geräte und
   Sicherheit“ → „Auf ein Relay auf einem Server umziehen“, Adresse und Code eingeben; das Backend zieht ohne Neustart
   um, die Seite folgt und ist dort angemeldet. Quellcode: `npm run claim -- https://relay.example.com <Code>` und dann
   `npm run restart`. Nicht den Weg „Eigener Relay-Server“ auf der Startseite der
   Desktop-App wählen: Das startet auf diesem Rechner kein Backend mehr, die Bots gehen offline.
4. **Handy koppeln:** Einstellungen → „Geräte und Sicherheit“ → „Weiteres Gerät koppeln“, den QR-Code mit dem Handy
   scannen (Link einmalig, 15 Minuten). Im Browser die Adresse des Relays öffnen und als App zum Home-Bildschirm
   hinzufügen, dann kommt Push an (iPhone: nur aus der installierten PWA).
5. **Optional:** weitere Rechner (Einstellungen → Rechner → „Rechner hinzufügen“), das Backend ohne Anmeldung starten
   (Windows, Tray-Menü), Wecken am Relay (`WAKE_METHOD`, siehe „Rechner-Einstellungen“), Bots rund um die Uhr in einem
   Backend-Container neben dem Relay (unten).

Alle Einzelheiten, auch Docker Compose, Unraid, eigene Tokens und Reverse-Proxy-Regeln: `docs/running.md` (englisch).

**Relay als Container:** fertiges Image `ghcr.io/openfolk/openfolk:latest` (amd64 und arm64) mit einem Volume unter
`/data` und HTTPS davor. Ohne Tokens gestartet wartet es auf seinen Besitzer und schreibt einen Einrichtungscode
ins Log. Am einfachsten übernimmt man es aus der App: Solange ein Backend das Relay selbst betreibt, fragen die ersten
Schritte und die Einstellungen („Geräte und Sicherheit“, „Auf ein Relay auf einem Server umziehen“) nach Adresse und
Code; das Backend übernimmt das Relay, zieht ohne Neustart um, und die Seite folgt, dort angemeldet. Im Terminal geht
es mit `npm run claim -- https://relay.example.com <Code>` auf dem Rechner mit dem Backend; das übergibt dem Relay
die Tokens dieses Backends, trägt `RELAY_URL` in die `.env` ein, danach `npm run restart`. Das Relay
speichert nur Hashes (`/data/owner.json`). Wer die Werte selbst wählen will, setzt `USER_PASSWORD` und `AGENT_TOKEN`
(je mindestens 16 Zeichen). Mit Docker Compose reicht `docker compose up -d` im Hauptordner (Werte aus einer `.env`
daneben, gefüllt nach `relay/.env.sample`, nicht mit der `.env` des Backends). Hinter einem Reverse-Proxy im
Docker-Netz (Coolify, Traefik, nginx) bleibt `TRUST_PROXY` leer. In Coolify eine Ressource *Docker Image* mit Port
`8787`, Domain und einem Persistent Storage unter `/data` anlegen (der Code steht im Log der Anwendung), oder das
Repo mit Build-Pack *Docker Compose* einbinden. Details in `docs/running.md` (englisch).

**Relay und Backend auf einem Server:** `docker-compose.server.yml` startet beides. In einer `.env` daneben
`APP_URL` (die öffentliche HTTPS-Adresse des Relays) und `RELAY_SETUP_CODE` (beliebige 10 oder mehr Buchstaben und
Ziffern, etwa `openssl rand -hex 8`) setzen; das Backend beansprucht das Relay damit beim ersten Verbinden selbst.
Das erste Gerät braucht kein Terminal: Das Backend schreibt bei jedem Start einen Code in sein Log
(`docker compose -f docker-compose.server.yml logs local`), und die Anmeldeseite bietet den Weg „Geräte-Anmeldecode aus dem Backend-Log“ an,
solange der Hauptzugang kein Gerät hat. Das Relay sieht den Code nie. Wer den Code vorher weitergeben will (etwa an
jemanden, der nur ein Handy hat), setzt ihn selbst als `FIRST_DEVICE_CODE` (mindestens 16 Buchstaben und Ziffern);
dann bleibt er aus dem Log. Jeder Code gilt nur für das erste Gerät. Claude meldet sich mit einem
Anthropic-API-Schlüssel direkt in der Anmeldung der Startansicht an, oder mit Abo auch vom Handy oder iPad aus: Die
ersten Schritte haben ein kleines Terminal. „Anmeldung starten“ ruft im Container `claude auth login` von Anthropic
auf; den ausgegebenen Link antippen, bei Anthropic anmelden und den Code in die Zeile darunter einfügen. Der Code geht
Ende-zu-Ende-verschlüsselt an das Backend und nur in die Eingabe der CLI; OpenFolk speichert weder Code noch Token und
merkt die Anmeldung von selbst. Dasselbe geht im Terminal des Containers (in Coolify das Terminal der Anwendung, sonst
`docker compose -f docker-compose.server.yml exec local sh`) mit `openfolk-login`. Ein Browser auf dem Server taugt dafür nicht,
die Prüfung von claude.ai weist ihn ab. `… exec -u node local npm run pair` liefert
weiterhin einen Pairing-Link. In Coolify stattdessen `docker-compose.coolify.yml` nehmen (fertige Images, kein
Host-Port, den Setup-Code erzeugt Coolify): dem Dienst `relay` die Domain mit Port 8787 geben und `APP_URL` auf
dieselbe Adresse ohne Port setzen. Mit `latest` holt Coolify ein neues Image erst beim nächsten *Redeploy*: nach
einem Release die Ressource neu bereitstellen, oder mit `OPENFOLK_RELAY_IMAGE` und `OPENFOLK_LOCAL_IMAGE` eine
feste Version setzen und sie zum Aktualisieren anheben.

**Backend als Container (Linux):** ein Rechner, der nie schläft, etwa auf dem Server neben dem Relay. Bots können
dort wohnen und arbeiten rund um die Uhr, ihre Routinen laufen, ohne einen PC zu wecken.
Fertiges Image `ghcr.io/openfolk/openfolk-local`, Start mit `docker compose -f docker-compose.local.yml up -d` im
Hauptordner (Werte aus der `.env` daneben, dazu `MACHINE_NAME` als Name in der App; `RELAY_URL` ist hier Pflicht,
das Image hat kein eigenes Relay). Für Sprachnachrichten dasselbe Tag mit `-voice` nehmen (`:latest-voice`, über
`OPENFOLK_LOCAL_IMAGE` in der `.env`): mit Python und faster-whisper, umgewandelt auf der CPU. Danach einmal
`docker compose -f docker-compose.local.yml exec -u node local claude` für die Claude-Anmeldung; Codex und Copilot
melden sich ebenso im Container an, Cursor und Antigravity werden ins Home-Volume installiert. Drei Orte halten
den Zustand: die Volumes `/home/node` (Anmeldungen) und `/data` (Bots, Verlauf, Wissen) und `/work` (die
Arbeitsordner der Bots; im Bot-Editor den Container als Rechner wählen und die Adresse des Repositorys ins Feld
„Ordner oder Repository“ eintragen; beim Speichern wird es dorthin geklont). `/work` ist ein Ordner des Servers (`WORK_DIR`, Vorgabe `./work` neben der Compose-Datei), damit man die
Ordner der Bots auch per SSH oder VS Code Remote erreicht.
Einzelheiten im englischen README.

**Freigegebene Ordner (`ALLOWED_ROOTS`):** Jeder Rechner nennt in seiner `.env` die Ordner, in denen Bots angelegt werden
dürfen, mit `;` getrennt; ohne die Variable ist es der Benutzerordner des Backends. Ein Bot-Ordner außerhalb wird
abgelehnt, auch in anderen Konten, und die App gibt Dateien nur aus diesen Ordnern heraus. Wo die Variable steht:
Quellcode in der `.env` des Checkouts, Desktop-App in der `.env` ihres Profilordners (oben), Container in der `.env`
neben der Compose-Datei; dort ist `/work` der freigegebene Ordner und `WORK_DIR` der Ordner des Servers dahinter. Das
Backend nennt die Ordner beim Start in seinem Log. Nach einer Änderung von Hand das Backend neu starten; trägt ein Bot den Ordner ein, gilt er sofort. Der **Standardordner für neue Bots**
in den Einstellungen des Rechners (dort stehen auch die freigegebenen Ordner) muss in einem freigegebenen Ordner liegen; dorthin ziehen umziehende Bots, und dorthin
klont der Bot-Editor Repositorys. Leer gelassen ist es der erste freigegebene Ordner. Eine neue Installation ohne
`ALLOWED_ROOTS` setzt ihn beim ersten Start auf `openfolk` im Benutzerordner (ein schon vorhandenes `OpenFolk` bleibt). In der Desktop-App, die das Backend selbst
startet, hat die Ablehnung im Bot-Editor einen Button „Diesen Ordner freigeben“: Die App fragt nach, trägt den Ordner
ein und startet das Backend neu, danach speichert der Editor von selbst.

**Git-Zugang:** Das Backend läuft ohne Terminal, oft als Aufgabe ohne Anmeldung oder im Container, und kann deshalb nie
nach einem Passwort fragen; git und SSH werden so gestartet, dass sie statt einer Nachfrage scheitern. Damit Bots
klonen und pushen können, braucht es Zugangsdaten, die ohne Nachfrage da sind:

- **HTTPS-Remotes** auf dem eigenen PC: einmal in einem Terminal pushen, damit der Credential Manager von Windows oder
  macOS die Anmeldung kennt; das reicht, solange das Backend in deiner angemeldeten Sitzung läuft. Als Aufgabe ohne
  Anmeldung, im Container und auf dem Linux-Server stattdessen ein Git-Token (GitHub, GitLab, Forgejo, Gitea) im
  Tresor (Setup › Zugänge): `GIT_PUSH_HOST` (etwa `git.example.com`; eine Adresse wird auf den Hostnamen gekürzt),
  `GIT_PUSH_USER` und `GIT_PUSH_TOKEN`, freigegeben für die Bots, die pushen sollen. Das Backend richtet daraus für
  deren Sessions die Git-Anmeldung ein und nutzt sie auch beim Klonen eines neuen Bot-Repos; das Token steht nur in der
  Umgebung, nie in `.git/config`. Ein früher in den Einstellungen des Rechners eingetragenes Token gilt weiter.
  „Offene Änderungen“ warnt, solange der Host eines Bot-Repos keinen Zugang hat.
- **SSH-Remotes** brauchen einen Schlüssel ohne Passphrase-Abfrage: einen SSH-Agenten, der in der Sitzung des Backends
  läuft. Auf dem Mac nimmt die Desktop-App (Backend auf diesem Rechner) den Agenten von launchd mit; ein Schlüssel
  im Schlüsselbund (`ssh-add --apple-use-keychain ~/.ssh/id_ed25519`) lädt ohne Nachfrage. Unter Windows hält der Dienst
  „OpenSSH Authentication Agent“ die mit `ssh-add` geladenen Schlüssel für deinen Benutzer bereit. Ohne angemeldete
  Sitzung (Aufgabe, Container, Server) ist meist kein Agent da: dort das Remote auf HTTPS umstellen und ein Token hinterlegen, oder
  einen Schlüssel ohne Passphrase in `~/.ssh` des Backend-Benutzers legen.
- Auf dem PC mit Desktop prüft das Backend beim Start und stündlich, ob es zu den Hosts seiner Bots pushen kann
  (nur HTTPS; SSH kann es nicht beurteilen).

Ohne Pairing-Link die Adresse des Relays öffnen und mit dem Passwort anmelden
(`node local/tools/e2e.mjs password`); die App fragt dann nach dem Schlüssel. Weitere Geräte koppelt man ohne Passwort über
einen Pairing-Link: auf einem angemeldeten Gerät in den Einstellungen unter „Geräte und Sicherheit“ „Weiteres Gerät koppeln“ wählen, den Link oder
QR-Code auf dem neuen Gerät öffnen (auf der Anmeldeseite liest „QR-Code scannen“ ihn mit der Kamera, in der App, im
Browser und in der Desktop-App; die App nimmt den Link auch im Adressfeld). Der Link gilt einmal und 15 Minuten und bringt den Ende-zu-Ende-Schlüssel mit. Umgekehrt geht es
auch: Die Anmeldeseite eines neuen Geräts zeigt selbst einen QR-Code; ein angemeldetes Gerät scannt ihn (Kamera oder
unter Geräte → „QR-Code scannen“), fragt mit Name und Adresse des neuen Geräts nach und meldet es dann an. Dauerbetrieb und mehrere Rechner beschreibt `docs/running.md` (englisch)
ausführlich.

## Rechner-Einstellungen

Wecken, Herunterfahren und automatische Anmeldung stellt man über Umgebungsvariablen ein (alle mit Kommentar in
`.env.sample` bzw. für das Wecken in `relay/.env.sample`, Übersicht in `docs/running.md` unter „Machine settings“, englisch):

- **Wecken (Relay):** `WAKE_METHOD` = `wol` (Wake-on-LAN direkt vom Relay, Rechner in `WAKE_MACHINES` als
  `name=MAC`), `command` (eigener Befehl `WAKE_COMMAND` mit `{machine}` und `{mac}`), `service` (externer
  Weck-Dienst, `WAKEUP_URL` und `WAKEUP_API_TOKEN`), `agent` (ein kleines Gerät im Heimnetz, etwa ein Raspberry Pi,
  verbindet sich von selbst mit dem Relay und schickt dort das Weckpaket, ohne Portfreigabe am Router;
  `WAKE_AGENT_TOKEN`, Anleitung in `wake-agent/README.md`) oder `none`. Vorlauf für Routinen: `WAKE_LEAD_SECONDS`.
- **Herunterfahren und Neustarten (je Rechner):** Wie, steht in der `.env`: ein Begleitskript (`SHUTDOWN_SCRIPT`),
  eigene Befehle (`SHUTDOWN_COMMAND`, `SHUTDOWN_CANCEL_COMMAND`, für „neu starten“ `SHUTDOWN_RESTART_COMMAND`) oder sonst
  der Befehl des Betriebssystems. Ob die App das darf, der Countdown und was nach Weck-Routinen passiert (herunterfahren,
  wenn niemand den Rechner nutzt, immer oder nie), stellt man in den Einstellungen des Rechners ein.
- **Automatische Anmeldung (Windows):** `AUTOLOGON_METHOD` = `script` (mit `AUTOLOGON_SCRIPT`) oder `none`.

## Konten

Ein Relay und seine Rechner können mehreren Personen oder Rollen dienen: dir bei der Arbeit und privat, einer
Kollegin, einem Konto je Kunde. Jedes Konto hat eigene Bots, Chats, Wissen, Geräte und eigene Anmeldungen bei Claude
und Codex, sodass Abos, Kontingente und Verbrauch getrennt bleiben, und von den anderen sieht es nur die Namen und die Chats mit ihnen. Wer das Relay
eingerichtet hat, besitzt das Hauptkonto; solange es kein zweites gibt, ändert sich nichts.

- **Eine Liste, ein „Hinzufügen“:** Einstellungen → Konten ist eine Liste, nach Relay gruppiert: jedes Konto, in dem
  dieses Gerät angemeldet ist (das aktive markiert, die anderen mit Wechseln und Entfernen), und für einen Admin alle
  weiteren Personen auf diesem Relay mit „Einladungslink erstellen“, Admin und Löschen. Ein Knopf „Hinzufügen“ nimmt,
  was man bekommen hat: eine Einladung in ein Konto, einen Kopplungslink eines anderen Relays oder nur die Adresse
  eines Relays (dann fragt die App nach Konto und Passwort); ein Admin legt dort auch eine neue Person an („Konto
  anlegen und Einladungslink erstellen“). Die Einladung ist ein Kopplungslink mit QR-Code, 7 Tage und einmal gültig (ein neuer ersetzt ihn); wer ihn
  öffnet, ist im neuen Konto angemeldet und kann sich danach ein eigenes Passwort setzen. Das Hauptkonto ist immer Admin.
- **Profilbilder:** „Bearbeiten“ am eigenen Konto setzt sein Bild (quadratisch zugeschnitten, auf dem Gerät
  verkleinert); ein Admin setzt es für jedes Konto unter „Bearbeiten“ in dessen Zeile. Das Relay hält es neben dem
  Namen des Kontos, Personen-Chats und Kontenliste zeigen es statt der Initialen.
- **Rechner je Konto:** Im Formular für ein neues Konto und unter „Bearbeiten“ in seiner Zeile hakt ein Admin an, auf
  welchen Rechnern des Relays das Konto läuft: „Alle meine Rechner, auch neue“ (Standard) oder einzeln, etwa nur den
  Cloud-Server für einen Kollegen und keinen für einen Kunden. Ein Rechner ohne Haken bedient das Konto nicht, und
  seine Geräte sehen ihn nicht; später abgewählt, behält der Rechner die Daten des Kontos und hat sie wieder, sobald er
  wieder angehakt ist. Auf jedem angehakten Rechner meldet sich das Konto mit einem eigenen Claude- oder Codex-Zugang
  an (siehe „KI-Anmeldungen je Konto“), nie mit deinem. Das Hauptkonto läuft auf allen Rechnern; ein per
  Einrichtungslink angebundener Computer kommt zu den Haken hinzu.
- **Reihenfolge beim Einladen:** Die Einladung meldet das Gerät der Person sofort im neuen Konto an, und dort wartet
  die Einrichtungs-Checkliste mit der Claude-Anmeldung für dieses Konto (ein Befehl für ein Terminal auf dem Rechner,
  siehe unten), auf einem Handy nicht zu erledigen. Deshalb zuerst das Konto anlegen und die Einladung auf dem eigenen
  PC öffnen (ein schon angemeldetes Gerät kommt so ins neue Konto dazu), dort die Anmeldung für jeden Rechner machen,
  dessen Bots die Person nutzen soll, und erst dann in der Liste der Konten eine neue Einladung für die Person erstellen.
  Sie öffnet den Link oder fügt ihn auf der Anmeldung (Browser, Apps, Startseite der Desktop-App) ins Feld
  „Einladungslink“ ein und sieht ein fertiges Konto. Link und QR-Code sind dieselbe Einladung und gelten einmal:
  entweder den Link öffnen oder den Code scannen, nicht beides.
- **Per QR-Code statt Link:** Die Anmeldung der Person zeigt einen QR-Code; in der Zeile ihres Kontos „QR-Code
  scannen“ und bestätigen, dann ist ihr Gerät in ihrem Konto angemeldet. Zeigt die Startseite ihrer Desktop-App den
  Code, geht so der Einrichtungslink an ihren Computer (Konto mit gespeicherter Einrichtung, siehe unten).
- **Wechseln:** Der Name neben dem Titel in der Seitenleiste zeigt das aktive Konto und wechselt zwischen den Konten
  und Relays dieses Geräts; ein Einladungslink auf einem schon angemeldeten Gerät fügt sein Konto ebenfalls hinzu.
- **Abmelden:** „Abmelden“ in diesem Menü (oder ganz unten in den Einstellungen) führt zur Auswahl der Konten dieses Geräts;
  ein Tipp meldet ohne Passwort wieder an, „Mit einem anderen Konto anmelden“ öffnet das Formular. Ein Konto, das
  30 Tage nicht als aktives benutzt wurde, verliert seinen Schlüssel auf diesem Gerät und fragt wieder nach dem
  Passwort. Das „⋮“-Menü eines Kontos vergisst es auf diesem Gerät. Ein Admin legt im selben Menü oder in der Auswahl
  ein neues Konto an („Neues Konto“), und das Gerät ist gleich darin angemeldet. Ein Gerät endgültig abmelden bleibt
  unter „Geräte und Sicherheit“.
- **Eine Liste:** Die Chatliste zeigt die Bots aller Konten, in denen das Gerät angemeldet ist, die der anderen Konten
  mit dem Kontonamen als Abzeichen (die des aktiven Kontos ohne), mit dem, was sie gerade tun, ihrer letzten Nachricht
  und was neu ist. Ein Tipp öffnet den Chat in seinem Konto; Benachrichtigungen aller Konten kommen an. „Alle Konten in einer Liste zeigen“
  unter Konten schaltet das für dieses Gerät ab, dann zeigt die Liste nur das aktive Konto.
- **Mehrere Relays (die Apps):** „Hinzufügen“ mit einem Kopplungslink eines anderen Relays meldet die App dort an,
  zum Beispiel bei einem Relay je Kunde. Jedes Relay behält seine Rechner, Konten, Geräte und seinen Schlüssel. Die
  Chatliste zeigt die Bots aller Relays mit dem Namen des Relays als Abzeichen. Im Browser gehört die Seite zu einem
  Relay; weitere Relays merkt er sich dort als Links.
- **KI-Anmeldungen je Konto:** Das Hauptkonto nutzt `~/.claude` und `~/.codex` des Rechners. Jedes andere Konto meldet
  sich je Rechner einmal in einem eigenen Ordner an: Codex mit einem Code aus der Einrichtungs-Checkliste, Claude mit
  dem Befehl, den die Checkliste zeigt (`CLAUDE_CONFIG_DIR=… claude`). Copilot, Cursor, Antigravity, OpenCode, Hermes, Qwen Code, Goose und Langdock laufen nur für
  das Hauptkonto, weil sie eine zweite Anmeldung nicht getrennt halten, und der API-Schlüssel eines Rechners gilt
  nur für das Hauptkonto.
- **Was beim Besitzer bleibt:** die Einstellungen eines Rechners, Rechner herunterfahren und neu starten, die automatische Anmeldung und die
  VS-Code-Sitzungen gehören zum Hauptkonto. Bots aller Konten arbeiten in den Ordnern unter `ALLOWED_ROOTS` des
  Rechners, auf dem sie wohnen, oder nur in einigen davon: Der Dialog des Kontos beschränkt es je Rechner („Ordner“).
  Seine Bots laufen dann nur dort, Dateien, Suchen und Befehle außerhalb werden abgelehnt, und es gibt kein Terminal. Nach
  bestem Bemühen, keine Abschottung: Ein Programm, das ein Bot startet, läuft als Benutzer des Rechners. Für Menschen,
  denen du nicht vertraust, nimm einen eigenen Rechner.
- **Löschen:** Ein Admin löscht ein Konto in derselben Liste. Seine Geräte werden sofort abgemeldet; auf jedem Rechner
  wandern seine Daten nach `local/data/deleted-accounts/`, ein Versehen lässt sich dort 30 Tage lang rückgängig machen;
  danach entfernt das Backend sie endgültig.
- **Chats zwischen Konten:** Jedes Konto kann den anderen Konten auf seinem Relay schreiben („+“ → „Person“) und Personen
  auf anderen Relays (nächster Punkt). Ein Kunde
  soll nur sein Team erreichen und keine anderen Kunden: Beim Anlegen das Häkchen „Kunde: chattet nur mit den Admins“
  setzen, oder später in der Liste „Nur Admins“ bzw. „Erreicht alle“ wählen. Admins erreichen jeden. Ein Konto, das nur
  chatten soll, braucht keine Claude-Anmeldung; solange es keine Bots hat, zeigt die App ihm statt einer leeren Liste die
  Personen, denen es schreiben kann. Die kennen die Rechner: Ist keiner davon an, sieht so ein Konto einen Hinweis darauf. Jede Seite hat ihre eigene Kopie: Wer den Chat löscht, löscht nur seine.
  Der Supportbot eines Kunden übergibt an dich, wenn in seinen Einstellungen unter „Übergabe an“ dein Konto steht.
- **Chats mit Personen auf anderen Relays:** Jedes Konto, das alle erreicht, hat eine Adresse, `name@relay`, aus seinem
  Benutzernamen (Setup → App → Konten → „Bearbeiten“) und dem öffentlichen Namen des Relays. Unter „+“ → „Person“ (oder „Person hinzufügen“ im Menü hinter dem Logo) gibst du die
  Adresse von jemandem ein oder fügst den Kontaktlink ein; deiner steht unter Setup → App → „Chats mit anderen
  Relays“. Die erste Nachricht eines Fremden ist eine Kontaktanfrage, ein kurzer Text, den die andere Person annimmt,
  ablehnt oder blockiert. Die Nachrichten sind zwischen euren Rechnern verschlüsselt, kein Relay kann sie lesen oder
  hebt sie auf; ist kein Rechner der anderen Person an, wartet deiner bis zu einer Woche, und die Nachricht zeigt eine
  kleine Uhr. Bei einem Kontakt per Link ist der Schlüssel geprüft; sonst vergleicht ihr einmal am Telefon die
  Sicherheitsnummer im Panel des Chats. Nachschlagen können andere auf deinem Relay: Benutzername, Name und Bild von Admins
  und von Konten, die alle erreichen, nicht von Kunden.
  Einstellungen: wer dir schreiben darf (jeder mit Anfrage, nur Kontakte, niemand); für Admins der Schalter für das ganze
  Relay, gesperrte Relays und eine eigene Domain für die Adressen, die eine Datei `{"relay":"<dein Relay>"}` unter
  `https://<Domain>/.well-known/openfolk` braucht. Seinen öffentlichen Namen lernt das Relay, wenn sich ein Admin über https
  anmeldet; `RELAY_PUBLIC_HOST` legt ihn fest, `FEDERATION=off` schaltet alles ab. Das Relay in der Desktop-App hat keine
  öffentliche Adresse: Dort bietet „Person“ einen kostenlosen Benutzernamen bei `chat.openfolk.app` an, etwa `@lisa`, dem
  andere schreiben können wie jeder Adresse. Er lässt sich später nicht ändern; bewahre den Wiederherstellungscode aus dem
  Setup auf, er bringt den Namen auf einem neuen Rechner zurück. `chat.openfolk.app` sieht, wer wem wann schreibt, kann
  Nachrichten aber nicht lesen und speichert keine; Dateien dürfen je Nachricht 6 MB haben. Verbunden wird erst, wenn du
  einen Namen wählst, und `MAILBOX_HOST=off` nimmt das Angebot weg.

### Eine Person auf ihrem eigenen Computer einrichten

Mitarbeiter oder Kunden können ihre Bots auf dem eigenen Computer laufen lassen, mit dem eigenen Claude-Abo, während
du diese Bots aus deinem OpenFolk einrichtest. Die Person installiert die Desktop-App (Windows oder macOS) und meldet
sich dort bei Claude an; du bereitest alles vor und schickst ihr einen Link.

1. **Vorbereiten:** Ein Konto für die Person anlegen (Einstellungen → Konten → „Hinzufügen“), dann in seiner Zeile
   „Bearbeiten“. Die Bots wählen: einen Supportbot, der nur liest (Stufe „nur lesen“: er beantwortet Fragen zum
   Projekt aus dem Code und ändert nichts), und einen Entwicklungsbot, der das Projekt ändert und pusht, jeweils mit
   der https-Adresse des Repositorys und einem eigenen Token dafür (für den Supportbot ein Lese-Token). Ankreuzen, wen
   die Person anschreiben kann (dich und weitere Teammitglieder) und an wen die Bots ein Gespräch übergeben. Speichern.
2. **Link:** „Einladungslink erstellen“ in der Zeile des Kontos liefert bei einem Konto mit gespeicherter
   Einrichtung den Einrichtungslink, 7 Tage und einmal gültig; ein neuer ersetzt ihn, „Link widerrufen“ beendet ihn.
   Er enthält den Schlüssel eurer Chats, also nur an diese Person schicken. Ihr Handy koppelt die Person danach in
   ihrer Desktop-App („Weiteres Gerät koppeln“).
3. **Die Person öffnet ihn:** Die Seite des Relays hat „In OpenFolk öffnen“, oder sie fügt ihn auf der Startseite der
   Desktop-App ins Feld „Einladungslink“ ein (statt des Links geht auch „QR-Code scannen“ in der Zeile ihres Kontos);
   die Desktop-App fragt einmal und tritt
   dann deinem Relay als Rechner bei, der an dieses Konto gebunden ist. Sie klont jedes Repository mit seinem Token in
   einen eigenen Ordner und legt die Bots an. Die Person sieht ihre Bots und die Personen, denen sie schreiben darf,
   sonst nichts.

Auch ohne Einrichtung bringt die Desktop-App einer Person ihren eigenen Rechner mit: Nach der Anmeldung mit dem
einfachen Einladungslink bindet der Schritt „Rechner einrichten“ den Computer an ihr Konto auf deinem Relay (das darf
jedes Konto für sich selbst; es bekommt dann keine Bots von dir, und deine Rechner bleiben für das Konto angehakt wie
zuvor).

Was die Bindung bedeutet: Ein Rechner, der per Einrichtungslink beitritt, bedient nur sein Konto, und der erste
Einrichtungslink nimmt deine Rechner für dieses Konto heraus (unter „Bearbeiten“ lassen sich wieder welche anhaken). Deine Bots, Chats und Rechner erreichen ihn nie, und seine Chats nicht deine Rechner:
Personen-Chats und die Einrichtung gehen über das Relay von Rechner zu Rechner, das nichts speichert (eine Nachricht
wartet auf dem sendenden Rechner, bis der andere online ist, höchstens eine Woche). Die Person kann die Bots der
Einrichtung weder ändern noch löschen; du änderst sie im selben Dialog, und die Änderung kommt auf ihrem Computer an,
sobald er online ist. Die Tokens liegen in den Kontodaten auf ihrem Computer, außerhalb der Bot-Ordner, in Dateien,
die die Werkzeuge der Bots verweigern; trotzdem liegt ein Schreib-Token auf ihrem Computer, also jeder Person ein
eigenes Token nur für dieses eine Repository geben. Der Klon des Supportbots folgt dem Repository: Vor einer Antwort
holt er den Stand und spult vor, höchstens alle fünf Minuten.

Der Rückweg: Löschst du das Konto, wird sein Computer abgemeldet, und seine Daten wandern dort wie auf jedem Rechner nach `deleted-accounts/`; die Person kann im
Menü Datei der App „Von … trennen“ wählen, danach läuft die App wieder allein auf ihrem Computer. Ein Einrichtungslink
geht nur in ein neues OpenFolk: Eines mit eigenen Bots oder eines, das schon mit einem Relay verbunden ist, lehnt ihn
mit Begründung ab.

## Sicherheit

Was der Betreiber des Relays kann und was nicht, mit Ende-zu-Ende-Verschlüsselung (Standard):

| Der Relay-Betreiber kann | Der Relay-Betreiber kann nicht |
| --- | --- |
| sehen, welche Geräte und Rechner wann und von welcher IP-Adresse verbunden sind | Chats, Dateien, Verlauf oder Wissen lesen |
| Größe und Zeitpunkt verschlüsselter Nachrichten sehen | einem Backend eigene Nachrichten schicken oder mitgeschnittene erneut zustellen |
| Nachrichten zurückhalten oder Browsern verändertes JavaScript ausliefern (den Mobile-Apps nicht) | deine Modell-Abos oder API-Schlüssel nutzen, sie verlassen deine Rechner nie |
| die Vorschau von App-Benachrichtigungen sehen, die es für Backends ohne eigene Apple- oder Google-Zugangsdaten zustellt | ein neues Gerät ohne Passwort, Pairing-Link oder (falls gesetzt) TOTP-Code anmelden |

- **Anmeldung:** Das Passwort braucht jedes Gerät einmal, danach meldet es sich mit einem eigenen Schlüssel an, von
  dem das Relay nur einen Hash kennt. Geräte lassen sich einzeln abmelden, unbenutzte verfallen nach 90 Tagen.
  Fehlversuche werden gebremst, TOTP ist optional.
- **Ende-zu-Ende-Verschlüsselung:** AES-256-GCM zwischen Browser und Backend und zwischen den Backends; jede
  Nachricht trägt Zähler und Sendezeit, das Relay kann nichts erneut zustellen. Sie ist immer an; ein früheres
  `E2E_KEY=off` wird ignoriert.
- **Der Tresor:** Zugangsdaten, die Bots für ihre Arbeit brauchen (der API-Token des Hosters, das Passwort eines
  Mailkontos), kommen unter Einstellungen › „Tresor“ hinein, nur für Admins, statt in eine `.env` oder den Chat.
  Jeder Eintrag hat einen Namen wie eine Umgebungsvariable, eine Notiz, einen Wert und die Bots, die ihn nutzen dürfen
  (alle oder angehakte). Ein Bot bekommt seine Einträge als Umgebungsvariablen seines Engine-Prozesses und jedes
  Befehls, den er ausführt, und sein Systemprompt nennt sie; er schreibt also `curl -H "Authorization: Bearer
  $HETZNER_API_TOKEN"`, ohne den Wert je zu sehen. Fehlt einem Bot ein Zugang, bereitet er den Eintrag selbst ohne Wert
  vor (`vault_add`): Der Tresor zeigt ihn mit „Wert fehlt“, du trägst nur noch den Wert ein. Ein Wert ist in der App write-only (ersetzen oder löschen, nie
  anzeigen) und wird als `[vault:NAME]` aus allem geschwärzt, was ein Bot sagt, aus seinen Werkzeugaufrufen und
  -ergebnissen, Freigabekarten und dem Verlauf. Auf der Platte ist der Tresor mit einem Schlüssel des Rechners
  verschlüsselt (`local/data/vault-key`). Setup › Tresor › „Schlüssel“ zeigt den Wiederherstellungsschlüssel und übergibt
  den Schlüssel auf Wunsch dem Betriebssystem (Windows-DPAPI, an den Rechner gebunden, oder der Schlüsselbund des Macs;
  Linux und Container behalten die Datei): Eine Kopie des Datenordners öffnet sich dann auf keinem anderen Computer. Vor
  einem Programm, das auf diesem Rechner unter deinem Benutzer läuft, schützt das nicht. Nach einer Neuinstallation oder
  einem Umzug des Ordners ist der Tresor gesperrt: Es wird nichts überschrieben, der Wiederherstellungsschlüssel oder ein
  anderer Rechner bringt ihn zurück. „Verlauf“ hält überschriebene und gelöschte Werte 30 Tage (`vault-history.json`,
  verschlüsselt, je Rechner) und holt sie zurück, ohne sie zu zeigen; so lange bleiben sie auch geschwärzt. Zu den
  anderen Rechnern reist der Tresor nur in der verschlüsselten Synchronisation,
  wie die API-Schlüssel. Namen, mit denen sich die Engines anmelden (`ANTHROPIC_*`, `OPENAI_API_KEY`, `GH_TOKEN`, …),
  werden abgelehnt, ein Eintrag kann also nie ändern, auf wessen Abo ein Bot läuft. In der Freigabestufe „riskant“
  fragt ein Befehl, der die ganze Umgebung ausgibt (`printenv`, `env`, `Get-ChildItem Env:`), vorher nach. Grenzen: Die
  eigenen Transkripte der Engines in ihren Konfigurationsordnern behalten rohe Werkzeugausgaben, und ein Wert, der
  über zwei gestreamte Stücke verteilt ankommt, steht im Live-Text, bis die fertige Antwort ihn ersetzt.
- **Der Tresor eines Ordners:** Jeder Bot-Ordner hat einen eigenen Tresor, die `.env` im Ordner. Eine Kopie davon gibt
  es nirgends: Der Tab „Tresor“ in der Spalte neben dem Chat, Einstellungen › „Tresor“ › „Ordner“ oder ein Tipp auf die
  `.env` im Ordnerbaum zeigt die Datei so,
  wie der Rechner des Ordners sie gerade liest, und eine Änderung steht sofort in der Datei, Zeile für Zeile, die
  übrigen Zeilen unberührt. Die erste Variable legt die Datei an; in einem Git-Repository kommt `.env` vorher in die
  `.gitignore`. Die Bots im Ordner bekommen die Variablen als Umgebungsvariablen (sie schlagen einen Tresor-Eintrag
  gleichen Namens; Anmeldenamen der Engines bleiben nur in der Datei), die geheimen werden geschwärzt wie die des
  Tresors. Geheim ist eine Variable nach ihrem Namen (`…TOKEN`, `…PASSWORD`, `…KEY` …), umschaltbar; Host und Port
  bleiben lesbar. Ein Bot schreibt mit `vault_add` und `place: "folder"` dorthin. Eine `.env` aus einem
  Passwort-Manager (daneben eine `.env.tpl`) ist markiert: Eine Änderung in der App kommt dort nicht an, und der
  nächste Abgleich überschreibt die Datei. Die Datei ist nicht verschlüsselt; jeder Rechner hat seine
  eigene.
- **Die `.env`-Dateien auf mehreren Rechnern:** „Abgleich zwischen Rechnern“ (Setup › „Tresor“, `local/src/env-sync.ts`)
  hält die gleicher Projekte gleich, zugeordnet über den Pfad unter einem erlaubten Ordner gleichen Namens (`C:\www\shop`
  und `D:\www\shop`). Standardmäßig aus; jeder Rechner nennt die, mit denen er abgleicht, und beide Seiten müssen es tun.
  Fingerabdrücke und auf Anfrage einzelne Werte gehen nur im verschlüsselten Kanal durch den Relay. Auf beiden Seiten
  geändert heißt Konflikt, den du entscheidest. Nie dabei: `…_DIR`, `…_PATH`, `LOCAL_IP`, `MACHINE_NAME`, die eigenen
  Geheimnisse und Einstellungen des Backends, eine `.env`, die Git verfolgt. Eine entfernte Variable wird anderswo nicht
  entfernt. Überschriebenes bleibt 30 Tage, verschlüsselt mit dem Schlüssel des Rechners. Ein Backup ist das nicht: Sind
  alle Rechner weg, sind es auch die Werte.
- **Dateien:** Die App bekommt Dateien nur aus den Bot-Ordnern und den Uploads, nie Geheimnisse (`.env`,
  Schlüssel), die Daten des Backends oder die Punktordner im Benutzerordner. Bots lesen `.env` und Schlüssel nicht.
- **Push an die Mobile-Apps** ist nicht Ende-zu-Ende-verschlüsselt: Apple und Google sehen den Titel (er nennt
  Bot, Gruppenchat oder Rechner); in den Einstellungen lässt sich das auf Titel und Text oder nur „OpenFolk“ ändern.
  Ohne eigene Apple- und Google-Zugangsdaten stellt das Relay zu, wenn es welche hat, sonst der Push-Dienst von
  openfolk.app (`PUSH_SERVICE_URL`, `off` schaltet ab): Er sieht Gerätetoken und dieselbe Vorschau, speichert nichts
  und drosselt je Gerät. Ausnahme ist eine Meldung, die du selbst abschickst: Auf einem Relay ohne weiteren Admin geht
  „Melden“ über denselben Dienst mit der Nachricht an das OpenFolk-Team.
- Sicherheitslücken bitte vertraulich an security@openfolk.app melden, nicht in öffentlichen Issues (`SECURITY.md`).

## Entwicklung

```powershell
npm run typecheck     # tsc für Backend, Relay und Web-App
npm run lint          # oxlint
npm test              # Backend-, Relay- und Browser-Tests (Playwright, ohne Modellaufrufe)
npm run check         # alles nacheinander, wie die CI
node local/src/<name>.test.ts        # ein einzelner Backend-Test
node tests/browser/run.mjs <name>    # ein einzelner Browser-Test
```

Kein Build-Schritt: Node 22.18 oder neuer führt das TypeScript selbst aus, die Web-App sind ES-Module. Wer OpenFolk
ändert, liest zuerst `AGENTS.md` (englisch). Code, Kommentare und Commit-Nachrichten sind englisch, alle Texte für
Nutzer stehen deutsch und englisch in den Wörterbüchern.

## Lizenz

Copyright (C) 2026 Flowdesk GmbH.

Ab Version 1.0.0 steht OpenFolk unter der [GNU Affero General Public License, Version 3](../LICENSE)
(AGPL-3.0-only). Nutzen, untersuchen, ändern und weitergeben ist erlaubt, für dich, deine Firma und deine Kunden,
auch gegen Geld. Wer es weitergibt oder eine selbst geänderte Fassung anderen über ein Netz zur Nutzung anbietet, gibt
ihnen den Quelltext dieser Fassung unter derselben Lizenz. Ohne jede Gewährleistung.

OpenFolk für andere zu hosten bleibt erlaubt, auch in geänderter Fassung: Dann bietest du den Nutzern dieses Dienstes
den Quelltext an. Die Einzelheiten stehen in [LICENSING.md](../LICENSING.md) (englisch): Eigenständige Werke, die nur
die Schnittstellen von OpenFolk nutzen (Agenten-Pakete, Skills, MCP-Server, Programme, die von außen damit sprechen),
sehen wir nicht als von der AGPL erfasst an; eine zusätzliche Erlaubnis gestattet das Verbinden mit dem Claude Agent
SDK und der GitHub Copilot CLI; Versionen bis 0.8.x bleiben unter der MIT-Lizenz; das Paketformat steht im eigenen
Repository unter Apache-2.0; Name und Logo „OpenFolk“ sind Kennzeichen der Flowdesk GmbH und nicht mitlizenziert;
andere Lizenzbedingungen gibt es auf Anfrage.

### Kurz gefragt

Eine Zusammenfassung von [LICENSING.md](../LICENSING.md) (englisch), die maßgeblich ist; keine Rechtsberatung.

- **Darf ich OpenFolk in meiner Firma oder für meine Kunden einsetzen, auch gegen Geld?** Ja.
- **Darf ich es für Kunden hosten?** Ja. Unverändert lässt du nur die Lizenz- und Urheberhinweise stehen. Hast du es
  geändert, bietest du den Nutzern dieses Dienstes den Quelltext deiner Fassung an.
- **Erfasst die AGPL, was meine Bots bauen, oder die Projekte in ihren Ordnern?** Nein. Code, Texte und Dateien, die
  die Bots erzeugen, gehören dir, und ein Repository, in dem ein Bot arbeitet, fällt dadurch nicht unter die AGPL.
- **Und meine eigenen Agenten-Pakete, Skills und MCP-Server?** Das sind eigenständige Werke unter der Lizenz, die du
  wählst, frei oder bezahlt, solange sie keinen Code dieses Repositorys enthalten. Das Paketformat selbst steht unter
  Apache-2.0.
- **Ich will den Code von OpenFolk in ein geschlossenes Produkt einbauen oder eine geänderte Fassung anbieten, ohne
  die Änderungen zu veröffentlichen.** Das passt nicht zur AGPL; andere Lizenzbedingungen gibt es auf Anfrage
  (<support@openfolk.app>).
- **Darf ich meine geänderte Fassung „OpenFolk“ nennen?** Nein, gib ihr einen anderen Namen und ein anderes Logo;
  „basiert auf OpenFolk“ ist in Ordnung.

**Beiträge** kommen über eine kurze [Beitragsvereinbarung](../CLA.md): Du behältst dein Urheberrecht und erlaubst
Flowdesk, deinen Beitrag auch unter anderen Bedingungen zu lizenzieren. Details in
[CONTRIBUTING.md](../CONTRIBUTING.md).
