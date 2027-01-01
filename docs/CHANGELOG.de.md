# Changelog

Alle wichtigen Änderungen an OpenFolk. Die englische Fassung ist `CHANGELOG.md`; Versionen und Daten sind
dieselben.

## [Unreleased]

## [1.8.0] - 2027-01-02

### Neu
- Eine eigene Nachricht endgültig löschen, auch eine, die der Bot schon gelesen hat: im Menü der Nachricht „Nachricht löschen“. Text,
  Anhänge, ihr Zitat in Antworten und ihre Anheftung verschwinden auf allen deinen Geräten und Rechnern, im Chat mit einer Person auch
  auf deren Seite (GitHub #137). Was ein Bot gelesen hat, bleibt in seiner Sitzung. Braucht ein Backend dieser Version, auch bei der anderen Person.
- Präsentationsmodus für Bildschirmaufnahmen (GitHub #121), je Gerät: Setup › App › „Präsentation“ blendet ausgewählte Bereiche, einzelne
  Bots und Gruppenchats sowie die Personen überall in der App aus. Ist etwas ausgewählt, schaltet ihn das Menü hinter dem Logo ein und aus.
- Ein Bot kann Name und Profilbild des Kontos ändern, in dem er arbeitet (`set_account`), auch als Anweisung einer Karte von einer
  anderen Person (`ask_person`). Vorher zeigt eine Karte beides, und dein Gerät führt die Änderung aus; nie an einem anderen
  Konto und nie am Benutzernamen. Braucht App und Backend dieser Version.
- „@“ im Eingabefeld bietet neben Bots auch Personen an, in Chats mit Personen und mit Bots; ein Bot erfährt, dass eine Person
  gemeint ist, und kann ihr mit `message_person` schreiben, wie bisher erst nach deiner Freigabe.
- Verlauf des Tresors (Setup › Tresor › „Verlauf“): Überschriebene und gelöschte Werte, ob von dir, einem Bot oder einem anderen
  Rechner, bleiben 30 Tage verschlüsselt und kommen mit einem Tipp zurück; angezeigt wird kein Wert. Einzeln oder ganz löschbar.
- Der Schlüssel des Tresors im Schlüsselspeicher des Betriebssystems (Setup › Tresor › „Schlüssel“; Windows und macOS, aus, bis du ihn
  einschaltest): Eine Kopie des Datenordners öffnet sich auf keinem anderen Computer mehr. Der dort gezeigte
  Wiederherstellungsschlüssel öffnet den Tresor nach einer Neuinstallation.
- Ein Tresor, der sich nicht öffnen lässt, ist gesperrt und sagt es; bisher galt er als leer, und die nächste Änderung überschrieb ihn.
- „Musik pausieren, während ich spreche“ (Setup › Stimme, Standard aus, je Gerät; Desktop-App unter Windows): Was auf dem
  Rechner läuft, pausiert während einer Sprachnachricht, eines Diktats oder des Sprachdialogs und läuft danach weiter.
- „Freigaben und Rückfragen aus seinen Aufträgen hier zeigen“ in den Einstellungen eines Bots (Standard aus): Die Karten der
  Bots, die an seinen Aufträgen arbeiten, erscheinen zusätzlich in seinem Chat und lassen sich dort beantworten, auch weiter
  unten in einer Kette von Aufträgen; die Benachrichtigung führt dorthin. Braucht ein Backend dieser Version (`Bot.gatherAsks`).
- Mikrofontest: Langes Drücken auf das Mikrofon bietet ihn am Handy neben dem Sprachdialog an, mit der Maus steht er unter
  Setup › Stimme. Er zeigt den Pegel live, sagt, ob du zu leise oder zu laut bist, und was die Spracherkennung verstanden hat;
  an einen Bot geht nichts.
- Skills im Katalog: „Skill hinzufügen“ auf der Bot-Seite (Block „Skills & Commands“) und die Rubrik „Skills“ unter „Aus Paket
  installieren“ richten einen geprüften Skill für alle Bots des Rechners mit Claude oder Codex ein; der erste ist für PDFs
  (github.com/anthropics/skills, Apache 2.0, angepasst). Er kommt in einem festen Stand mit Prüfsummen und mit einer eigenen
  Python-Umgebung im Datenordner; Updates nur auf geprüfte Versionen; ein gleichnamiger oder geänderter Skill bleibt, wie er ist.
- Ein Dokumentenordner je Rechner (Setup › Rechner): ein lokaler Ordner, den dein eigener Cloud-Dienst abgleicht; OpenFolk kennt
  weder Dienst noch Passwort. Jeder Bot bekommt in seinen Einstellungen ein eigenes Recht: kein Zugriff (Standard), lesen oder lesen und schreiben.
  - Ohne Recht wird jeder Zugriff auf den Ordner abgelehnt, auch eine Suche von weiter oben. Mit „schreiben“ gilt er wie der
    eigene Ordner des Bots; Löschen und Hinausverschieben fragen in jeder Freigabestufe, auch bei „nie“.
  - Ein Bot mit Recht findet den Ordner in seinem Prompt und als `$OPENFOLK_DOCUMENTS` in seinen Befehlen. Ist der Ordner nicht
    erreichbar, steht das im Setup, in den Einstellungen des Bots, und der Bot erfährt es.
- Die Bot-Seite zeigt bei Codex-Bots auch die Skills aus `~/.agents/skills`, die Codex ebenfalls liest.
- Das Dashboard eines Bots in der App: Ein Bot mit einem Dashboard im Netz (https-Adresse in seinen Einstellungen, oder vom Bot
  selbst mit `set_profile` gesetzt) bekommt im Reiter „Werkzeuge“ einen dritten Teil „Dashboard“. Die Seite lädt in einem Rahmen
  direkt von ihrem Server, nicht als Bild und nicht über das Relay.
  - Angemeldet ohne Passwort: Mit `AUTH_SSO_SECRET` im Tresor des Bot-Ordners signiert der Rechner des Bots einen Link, der einmal
    und eine Minute lang gilt (`docs/internals/dashboard.md`; die Route gehört zu `dashboard/core` 2.4).
  - „Im Browser öffnen“ öffnet es im Browser des Geräts, ebenso angemeldet. Nur für Admins.
  - Die App darf dafür Seiten über https einrahmen (`frame-src`); der Rahmen kann die App nicht wegnavigieren.
- Eine Karte für alles, was ein Bot von dir will: Seine Rückfragen, seine Punkte für dich (der Name „Für dich zu tun“
  entfällt) und die Karten von Personen sehen im Chat, unter „Tasks“ und auf dem Board gleich aus und lassen sich überall
  gleich beantworten; am Handy eine Frage nach der anderen.
  - Ein Hauptknopf je Karte; alles andere steht hinter „Mehr“ daneben, überall in derselben Reihenfolge und je mit einem Satz,
    was es tut. „Abbrechen“ und „Verwerfen“ sind jetzt ein Eintrag, „Senden“ auf einer Karte mit mehreren Punkten heißt „Antworten“.
  - „Mehr Infos“ klappt Hintergrund und Vorschauen auf, bei „Nachfragen“ erklärt der Bot, und die Karte bleibt offen.
  - „Später“ legt eine Rückfrage mit einem Tipp beiseite, ohne Erinnerung: eine Zeile im Chat, „Zurückgestellt“ unter „Tasks“; der Bot macht mit dem Rest weiter.
  - „Weitergeben“ holt Rat von der Leitung deiner Bots oder einer Person, er steht auf der Karte; entscheiden musst du.
  - Eine Antwort unter „Tasks“ schließt das Fenster der Karte und führt direkt in den Chat, in dem es weitergeht, auch in einen
    neuen; beim „Durchgehen“ kommt stattdessen die nächste Rückfrage.
  - Unter „Tasks“ steht auf jeder Karte und in jeder Zeile, an welchem Tag und um welche Uhrzeit gefragt wurde.
  - „Zur Stelle im Chat“ an einer Karte unter „Tasks“ öffnet ihren Chat genau an der Karte; „In neuem Chat“ nimmt sie in einen
    neuen Chat mit, in dem nichts anderes steht und der Bot loslegt, sobald du antwortest. Braucht ein Backend dieser Version.
  - Unter „Tasks“ führt das Bild des Bots auf einer Karte, auch im geöffneten Fenster, in den Chat des Bots.
  - „Empfehlungen übernehmen“, „Immer so entscheiden“ (ein Fakt des Bots) und „Durchgehen“ unter „Tasks“.
  - Browser: Die Benachrichtigung einer einzelnen Rückfrage hat ihre Optionen als Knöpfe; ein Tipp öffnet die App und
    antwortet.
  - `ask_user` kann auf die Antwort warten (`wait`), auch in Gruppenchats, und liefert Hintergrund (`info`) und
    Mehrfachauswahl (`multi`); `ask_person` hat `info`. Braucht ein Backend dieser Version; ein älteres zeigt die Karten
    ohne diese Werkzeuge.
- Freigaben sind aufgebaut wie die Rückfragekarten: Die Antworten stehen als Liste da, je mit ihrer Folge, der Hinweis lässt
  sich im Chat einsprechen, und unter „Tasks“ steht die ganze Karte mit dem vollen Befehl statt einer gekürzten Zeile, auf der Seite einer Mission dieselbe.
  Schritt und Warnung bleiben immer sichtbar, zurückstellen oder weitergeben lässt sich eine Freigabe nicht
  (`webapp/js/approval-card.js`).
- Das Panel über dem Chat (Chat-Menü, nicht angepinnt) lässt sich an der linken Kante breiter und schmaler ziehen wie die
  angepinnte Spalte. Es merkt sich auf dem Gerät eine eigene Breite; ein Doppelklick stellt sie zurück.
- Ziele über dem Board unter „Tasks“: Eine `goals.md` im Ordner eines Bots nennt Soll und Ist je Jahr und Quartal; Aufgaben
  zahlen mit `🎯 Kürzel` auf ein Ziel ein, ein Tipp filtert das Board, „Ohne Ziel“ zeigt den Rest. Braucht ein Backend
  dieser Version.
- Die Eisenhower-Matrix als Ansicht neben Board und Liste unter „Tasks“: `🧭 A` bis `🧭 D` in einer Aufgabe, durch Ziehen oder in
  ihrem Fenster; Karten ohne stehen unter „Nicht eingeordnet“. Ein Quadrant geht der Priorität vor. Braucht ein Backend
  dieser Version.
- 1Password in den Browsern der Bots: `vault_login` und „Mit Tresor anmelden“ tippen auch den aktuellen Einmalcode (2FA),
  wenn die Seite danach fragt und der Eintrag auf ein Login in 1Password oder KeePassXC verweist, das ihn hat. Die Ansicht
  des Bot-Browsers bietet „Mit Tresor anmelden“ über der Anmeldeseite eines Tresor-Eintrags an. Setup › Tresor › Tools ›
  1Password, „Logins übernehmen“, macht aus den Logins in 1Password Tresor-Einträge: Website, Benutzername und Verweis auf
  das Passwort; kein Bot darf sie nutzen, bis du einen wählst. Verweise in Einträgen, die kein Bot nutzen darf, werden
  nicht mehr vorab geholt (1Password begrenzt die Abrufe pro Tag).
- Der Tresor hält Einmalpasswörter (2FA) selbst: „Einmalpasswort (2FA) hinzufügen“ in einem Eintrag nimmt den
  Einrichtungsschlüssel oder die `otpauth://`-Adresse, das Backend berechnet die Codes für `vault_login` und „Mit Tresor
  anmelden“ (`local/src/otp.ts`); die Bots bekommen den Schlüssel nicht. „Logins übernehmen“ kopiert Passwort und
  Einmalpasswort aus 1Password in den Tresor oder verweist wie bisher darauf, macht aus Verweisen Kopien und hat „Alle
  auswählen“.
- Vorbereitung für den Marktplatz.
- Nach der Anmeldung beim KI-Anbieter fragt eine neue Installation nach dem, was die Bots noch brauchen: Node.js mit npm,
  Sprachnachrichten und die Browser-Automatisierung (Playwright), je mit dem Nutzen, „Einrichten“ und „Später“. Fehlen
  Node.js oder Python, kommen sie unter Windows mit winget und auf dem Mac mit Homebrew (`local/src/system-packages.ts`).
  Auch die Einstellungen des Rechners haben eine Zeile für Node.js, und die Browser-Automatisierung bringt es mit.
- Wer auf die erste Frage der Leitung nach der Erfahrung mit KI „neu“ antwortet, bekommt den Erklärmodus eingeschaltet:
  Jeder Bot sagt in Alltagssprache, was er ändert und warum. Abschalten lässt er sich unter Setup › Bots.
- Sprich im Sprachmodus von Claude oder ChatGPT mit deinen Bots: Setup › App › „OpenFolk als MCP-Server“ legt eine
  Adresse an, die du dort als eigenen Konnektor einträgst. Der Assistent gibt der Leitung deiner Bots Aufträge, holt
  Neues ab und sagt, wer arbeitet; er stoppt auch einen Bot und gibt deine Antworten auf Freigaben (nur für diesen einen
  Schritt), Rückfragen und Punkte für dich weiter. „Freigaben per Stimme“ schaltet Freigaben je Assistent ab. Das
  Gespräch steht in einem eigenen Chat der Leitung. Von Anfang an aus; die Aufrufe gehen unverschlüsselt durch dein
  Relay, darum braucht es ein Relay auf einem Server in dieser Version (`docs/internals/remote-mcp.md`). Der Server
  nennt sich mit Titel und Logo von OpenFolk und jedes Werkzeug mit einem Titel, für Assistenten, die das anzeigen.
  Er sagt auch, auf welchen KI-Anbieter und welches Modell jeder Bot eingestellt ist und je Chat, welches zuletzt wirklich
  geantwortet hat, auch ein Ausweichmodell; was keine Sitzung gemeldet hat, heißt „unbekannt“. Ein Bot sieht dasselbe mit `get_settings`.
- Stille Chats können sich von selbst schließen: Setup › Bots › Mehr, „Stille Chats von selbst schließen“, nach 7, 14
  oder 30 Tagen ohne Nachricht; von Anfang an aus. Der Hauptchat bleibt offen, ebenso Chats, die markiert oder ungelesen
  sind, arbeiten oder auf dich warten. Geschlossene stehen unter „Geschlossene Chats“ (`SharedSettings.closeQuietDays`,
  `local/src/quiet-chats.ts`).
- Das Menü hinter dem Logo bietet alles, was „+ Neu“ bietet: Chat, Bot, Gruppenchat, Bereich, Sessions am Rechner und
  „Person hinzufügen“ mit dem Feld für eine Adresse oder einen Kontaktlink und dem eigenen Kontaktlink zum Kopieren.
- Während eine Sprachnachricht aufnimmt, schickt Enter sie ab und Escape verwirft sie; beim Diktat setzt Enter den Text ins
  Feld.
- Im Pro-Plan von Anthropic, der Fable nicht enthält, ist Fable überall in der Modellauswahl grau, mit dem Grund dazu.
  Bots und Claude-Einstellungen, die auf Fable stehen, laufen dort auf Opus; Claudes eigene Einstellungen bleiben, wie sie
  sind. Nach einem Upgrade wird es von selbst frei (`ModelInfo.locked`).
- Chats mit anderen Personen ohne eigenes Relay: „+“ → „Person“ bietet einen kostenlosen Benutzernamen (`@lisa`) an, wo
  OpenFolk nur auf diesem Computer läuft. Das neue Postfach `chat.openfolk.app` reicht die verschlüsselten Nachrichten
  weiter und speichert keine; unter Setup › App › „Chats mit anderen Relays“ stehen der Schalter und der
  Wiederherstellungscode für einen neuen Rechner. Relays aus dem Abo bekommen die kurze Adresse auch. „Person“ steht jetzt
  immer im Menü und sagt, was fehlt (`relay/src/mailbox.ts`, `MAILBOX_HOST`).
- Anmelden bei einem MCP-Server aus der `.mcp.json` im Ordner eines Bots, ohne Terminal: auf der Seite des Bots unter
  „Konnektoren“ den Server antippen. Dort steht, ob du angemeldet bist, mit „Anmelden“ und „Abmelden“, auch vom Handy
  (`mcp_servers` mit `botId`).
- Die Überschriften „Läuft gerade“, „Fertig, ungelesen“, „Markiert“ und „Alle“ der Chatliste klappen zu wie die Bereiche, und
  der Knopf im Kopf der Liste klappt alle Überschriften zu und auf, nicht nur die weiteren Chats der Bots.
- Eine Routine kann in einem bestehenden Chat ihres Bots berichten: „Berichtet in“ im Routine-Editor bietet den Hauptchat,
  einen eigenen Chat und die weiteren Chats des Bots an, ein Link öffnet den gewählten; auch die Seite der Routine nennt ihn.
  Der Chat behält sein Gedächtnis, und deine nächste Nachricht dort bringt den letzten Bericht mit. Auch in der
  `routines.md` („Eigener Chat: <Chat-ID>“) und mit `set_routine` (`chat`). Braucht ein Backend dieser Version.
- „In den Tresor legen“ am Webhook einer Routine: Der Rechner kopiert Adresse und Signaturschlüssel selbst in einen
  Tresoreintrag, vorbei an Chat und Zwischenablage. Felder, die ein Bot dort vorbereitet hat, werden gefüllt, du siehst und
  wählst die Bots, die ihn nutzen dürfen, und die Seite sagt, ob gespeichert wurde (`routine_hook_vault`). Braucht ein
  Backend dieser Version.
- Ein Bot kann dasselbe per Karte anfragen (`webhook_to_vault`, für seine eigenen Routinen): Sie zeigt Eintrag, Variablen und die Bots,
  die sie nutzen dürfen, und ein Tipp speichert. Sie fragt unabhängig von der Freigabestufe des Bots, und er sieht die Werte nie.

### Geändert
- Eine Routine mit kleinerem Modell gibt ihren Chat an das Modell des Bots zurück: Hatte ein Lauf dich etwas gefragt, blieb der Chat, in
  dem es weiterging, dauerhaft beim Modell der Routine. Jetzt nutzt es nur noch der Lauf selbst. „Nach dem Lauf zurück zum Modell des
  Bots“ im Routinen-Editor (standardmäßig an) schaltet das ab; auch in der `routines.md` („Modell behalten“) und mit `set_routine` (`keep_model`).
- Setup › App › „Benachrichtigungen“ ist kürzer und danach geordnet, wer sich meldet: Personen, Bots, Rechner und Abo. Drei Stufen (Aus,
  Leise, An) statt vier, eine Zeile für alles, wofür ein Bot dich braucht, und eine Liste der stummen Chats, auch mit Personen, zum Aufheben.
- Ein Chat mit einer Person trägt keine Sanduhr mehr, bis du antwortest, und zählt nicht mehr im Chip „Chats warten auf dich“:
  Ungelesenes hat seinen Punkt, die Sanduhr steht für Freigaben und Rückfragen der Bots.
- Chats mit Personen stehen in der Chatliste unter „Personen“, solange du sie in keinen anderen Bereich legst: in deinem eigenen
  Bereich dieses Namens oder, wenn du andere Bereiche hast, unter einer eingebauten Überschrift.
- Freigaben fragen seltener, wo nichts passieren kann: Befehle, die nur lesen (`git log`, `ls`, `docker ps`, auch über `wsl`),
  fragen auf „bei jeder Änderung“ nicht mehr, und „deploy“ und Ähnliches zählen auf „riskant“ nur, wo etwas läuft, nicht in
  einer Commit-Nachricht, einem Pfad oder hinter `bash -n`. Ein Pfeil in einer Commit-Nachricht (`-> /pfad`) und Schreiben
  innerhalb von WSL oder einem Container gelten nicht mehr als Schreiben außerhalb des Ordners.
- Der Chat einer Zweitmeinung schließt sich von selbst, sobald das Ergebnis in deinem Chat ist, außer du hast darin geschrieben;
  er bleibt unter „Geschlossene Chats“ lesbar.
- Das Relay komprimiert die Web-App selbst (brotli oder gzip, einmal je Datei): Rund 4 MB Text schrumpfen auf etwa ein Viertel, wo
  kein Proxy davor es tat, also beim Relay im Backend und bei einem schlicht gehosteten.
- Das Relay schreibt seine Geräteliste seltener: Ein Neuverbinden schreibt die Datei nicht mehr jedes Mal neu, nur bei geänderter
  Adresse oder wenn das gespeicherte „zuletzt gesehen“ fünf Minuten zurückliegt. Ein Frame für mehrere Geräte oder Rechner wird einmal verpackt.
- Desktop-App: Die Skripte der Web-App bleiben zwischen den Starts kompiliert (V8-Code-Cache für `openfolk://`).
- Die Chatliste behält eine Zeile mit Profilbild, wenn sie neu gezeichnet wird; bisher wurde jede solche Zeile bei jedem Zeichnen
  ersetzt. Die Vorschauen aller Chats nach dem Verbinden werden als eine Liste gezeichnet, nicht einmal je Chat.
- Die App startet mit rund 580 KB weniger: Die Notizen aller Releases werden geladen, wenn jemand sie öffnet, nicht bei jedem Start.
- Ein Chat öffnet mit seinen letzten 60 Nachrichten statt 200 und lädt die älteren nach, wenn du an ihren Anfang scrollst, in Stufen
  bis 5000: Ein langer Chat öffnet auf dem Handy deutlich schneller, und Nachrichten vor den letzten 200 erreichst du jetzt überhaupt
  durch Scrollen. Die Stelle auf dem Bildschirm bleibt beim Nachladen stehen.
- Eine laufende Antwort wird in Stücken gezeichnet: Mit jedem Textstück wird nur der Teil nach dem letzten fertigen Block neu
  gezeichnet, nicht die ganze Antwort. Lange Antworten halten mit ihrem Strom mit, und eine Markierung im fertigen Teil bleibt.
- Tippen in einem langen Chat rechnet nicht mehr bei jeder Taste den ganzen Chat durch: Das Eingabefeld wächst per CSS
  (`field-sizing`), und Nachrichten außerhalb des Bildes werden übersprungen, bis sie in die Nähe kommen.
- Ein Entwurf wird nach einer kurzen Tipp-Pause aufs Gerät geschrieben (sofort, wenn die Seite verborgen wird), nicht zweimal je Taste.
- Backend: Eine Markierung an einer neueren Nachricht (gelesen, Like, gelöscht) und die Ausgabe eines Werkzeugs einer neueren Antwort
  lesen und schreiben nicht mehr die ganze Verlaufsdatei des Chats, nur ihr Ende. Sind zwei Rechner wach, wird ein Eintrag des anderen
  angehängt, statt den Chat zu sortieren und neu zu schreiben, und löst nicht mehr den ganzen Abgleich des Kontos aus.
- Backend: Solange keine App verbunden ist, werden Frames für alle Apps (jedes Stück einer Antwort, die Bot-Liste mit ihren Bildern)
  gar nicht erst gebaut, verschlüsselt und ans Relay geschickt.

### Behoben
- Webadressen in deinen eigenen Nachrichten an einen Bot sind Links, auch in Sprachnachrichten; bisher standen sie dort als reiner Text.
- „Tasks“ scrollt auf Tablet und Computer wieder, wenn Rückfragekarten, Freigaben oder Ziele über dem Board den Bildschirm füllen;
  bisher war das Board darunter nicht zu erreichen.
- Eine Antwort zwischen Bots mit breiter Tabelle läuft nicht mehr aus ihrer Blase und über den Bildschirmrand; die Tabelle scrollt in sich.
- Das Setup scrollt nicht mehr von allein: Bei mehr als vier Rechnern rutschte die Seite mit jeder Meldung eines Rechners ein Stück
  nach unten, vor allem auf iPhone und iPad.
- Ohne offenen Chat steht der Hinweis neben der Chatliste wieder in der Mitte; er war nach links verschoben.
- Ändert ein Kontakt auf einem anderen Relay Namen oder Bild, siehst du es, sobald du die App öffnest oder er dir schreibt; bisher erst
  nach einer Nachricht von dir und höchstens einmal pro Stunde.
- Die Rechnerauswahl des zuvor geöffneten Bots bleibt nicht mehr im Eingabefeld eines Chats mit einer Person stehen.
- Der Bereich eines Chats mit einer Person kommt auch auf deinen anderen Rechnern an; der Abgleich ließ ihn aus.
- Auf „riskant“ liefen diese Befehle ohne Karte und fragen jetzt: Löschen in WSL oder einem Container (`wsl rm -rf …`,
  `docker exec … rm`; frei im Bot-Ordner und in `/tmp`), `docker compose down -v`, `docker volume prune`, `dropdb`,
  `wsl --unregister`, `sed -i` an einer Datei außerhalb des Bot-Ordners und alles Riskante in `bash -c "…"`. Eine geheime Datei
  über `wsl`, `docker exec` oder `bash -c` zu lesen, wird auf jeder Stufe abgelehnt.
- iPhone und iPad: „QR-Code scannen“ öffnet jetzt die Kamera; der Knopf tat bisher nichts. Ist die Kamera nicht erlaubt oder
  scheitert der Scanner, sagt die App das jetzt.
- Eine MP3 oder andere Audiodatei, die ein Bot schickt, spielt in der App mit einem Tipp ab, wie ein Video; bisher gab es sie nur
  als Download, der auf iPhone und iPad zu keinem Player führte. Auf einer Ergebniskarte fehlte so eine Datei ganz.
- Wer die eigene Antwort auf eine Rückfrage spricht, sieht die Aufnahme über das ganze Eingabefeld, so groß wie eine
  Sprachnachricht, und kann sie anhalten.
- Der Sprachdialog hört auch leise Mikrofone: Was als Sprache zählt, richtet sich nach dem Grundrauschen statt nach einem festen
  Pegel, unter dem er endlos weiter zuhörte. Kommt nichts an, sagt die Seite das, und ein Tipp auf das Bild sendet trotzdem.
- „Committen & pushen“ scheitert nicht mehr, wenn inzwischen ein anderer Rechner in dasselbe Repository gepusht hat, wie es bei
  „Alle committen & pushen“ mit einem Repository auf zwei Rechnern geschah: Die neuen Commits werden zusammengeführt, dann
  wird erneut gepusht. Haben beide dieselbe Stelle geändert, bleibt alles, wie es ist, und die Meldung nennt die Dateien.
- Der Modell-Knopf nennt das Modell, das wirklich läuft, auch wenn Claudes Einstellungen es als `ANTHROPIC_MODEL` unter
  `env` festlegen: Er zeigte Opus, während Fable lief. Was eine laufende Sitzung selbst meldet, geht jetzt vor, und ein im
  Setup gewähltes Standardmodell wirkt auch in diesem Fall.
- Der Bildschirm bleibt an, während du eine Sprachnachricht aufnimmst oder diktierst; vorher schaltete das Handy ihn nach
  der üblichen Zeit ab und die Aufnahme brach ab. Die Mobile-Apps machen das jetzt selbst, auch beim Sprachgespräch, und die
  Desktop-App lässt es zu; im Browser braucht es die Screen Wake Lock API (auf dem iPhone als App auf dem Home-Bildschirm ab
  iOS 18.4). Ist die Aufnahme angehalten, darf er ausgehen.
- Ein Chat, der für den Auftrag eines anderen Bots entstanden ist, schließt sich, sobald der letzte Auftrag darin fertig
  ist. Kam ein weiterer dazu, bevor der erste fertig war, blieb er für immer offen. Einer, den du wieder geöffnet hast,
  bleibt offen.
- Die Reihe der Chat-Tabs zeigt immer den offenen Tab, egal wie du dorthin kommst: Aus der Liste, über eine Mitteilung
  oder zurück aus einem anderen Chat stand sie oft ganz links und der offene Tab war außer Sicht. Schiebst du sie selbst,
  bleibt sie dort.
- Die Desktop- und Mobile-Builds nutzen `tar` 8.2.3 (#144, #145).
- Die Bauwerkzeuge der Desktop- und Mobile-Apps ziehen keine Pakete mit bekannten Lücken mehr mit (`minimatch`,
  `domutils`, `css-what`, `uuid`).
- Relay und Backend nutzen `ws` 8.23.4, das mehrere Wege schließt, einen WebSocket-Server von außen zu überlasten oder
  abstürzen zu lassen (#148).
- Die Desktop-App nutzt `js-yaml` 4.3.3 (#149), der Mobile-Build `glob` 15 und `rimraf` 6.1.7 (#147).

## [1.7.0] - 2026-12-29

### Neu
- Die Vorprüfung einer Routine bekommt nur die Zugangsdaten, die du auswählst: „Zugangsdaten für die Vorprüfung“ im
  Routine-Editor oder die Zeile `Vorprüfung-Tresor:` in der `routines.md`. Ohne Auswahl bekommt sie wie bisher alle des
  Bots; mehr davon aus der Datei warten auf deine Freigabe (`Routine.checkVault`).
- Jedes Feld, das sich selbst speichert, zeigt das direkt an Ort und Stelle, überall in der App: ein grüner Rahmen mit
  Häkchen, sobald der Rechner es bestätigt hat, beim Bearbeiten von Bots, Routinen und Gruppenchats ebenso wie im Setup,
  im Tresor, bei Missionen, Aufgaben und jedem einzelnen Schalter. Abgelehnt oder ohne Verbindung dasselbe in Rot mit
  „Nicht gespeichert“ (`webapp/js/field-saved.js`).
- Karten für Personen: Ein Bot schickt jemandem, mit dem du chattest, auf deinem oder einem anderen Relay, eine Karte mit
  bis zu sechs Optionen (Werkzeug `ask_person`), nachdem du sie ganz freigegeben hast. Die Person wählt oder lehnt ab.
  Eine Option kann eine Anweisung für einen ihrer Bots tragen: Sie liest sie vollständig, wählt den Bot und gibt frei; der
  Bot arbeitet nach ihren Regeln. Du und dein Bot erfahrt die Auswahl sofort, das Ergebnis nur, wenn sie es sendet. Beide
  Seiten brauchen diese Version; eine ältere App zeigt die Karte als Text. `message_person` erreicht auch Kontakte auf
  anderen Relays.
- „Neuerungen ausprobieren“ in den Release-Notes: Ein großer Knopf unten gibt die Notes der gezeigten Version an die
  Leitung aller Bots, die die Neuerungen in ihrem Chat einzeln durchgeht, erklärt und nach einem Okay einrichtet. Am Ende
  bietet sie an, die Erfahrung weiterzugeben: ein Entwurf für Social Media (von einem Bot für Social Media, wenn es einen
  gibt), ein Post für die Community oder ein Ablauf für ein kurzes Video. Ist ein Relay auf dem eigenen
  Server älter als die Neuerungen, kommt es zuerst: Die Leitung fragt, ob es aktualisiert werden soll, und gibt das an den
  Cloud-Agenten oder einen Bot mit Zugang. Da mit gewählter Leitung (Setup › Bots) und für
  Admins; das Backend der Leitung braucht diese Version (`release_tour`).
- Ein Browser für alle Bots eines Rechners statt eines Fensters je Bot (Rechner-Einstellungen, „Ein Browser für alle
  Bots, jeder in eigenen Tabs“; von Anfang an an): ein einziges Fenster, in dem jeder Bot in eigenen Tabs arbeitet und nur
  diese sieht und steuert. Der Tab vorn wechselt nur, wenn du den Browser eines Bots öffnest, nicht wenn ein Bot eine
  Seite öffnet. Die Bots teilen sich die Anmeldungen dieses Browsers; ein Bot mit „Behält einen eigenen Browser“ bleibt
  mit seinem eigenen für sich. Anmeldungen der bisherigen Browser der Bots werden nicht übernommen:
  nach dem Update einmal neu anmelden, oder den Schalter ausschalten, dann sind sie wieder da
  (`local/src/browser-tabs.ts`).
- Ein einzelner weiterer Chat eines Bots kann auf einem anderen Rechner laufen, ein Bot arbeitet also auf zwei Rechnern
  zugleich: Der Rechner-Knopf am Eingabefeld fragt „Nur dieser Chat“ oder „Ganzer Bot“. Sitzung, Dateien, Terminal,
  Änderungen und Browser des Chats sind dann die jenes Rechners; Hauptchat, Routinen und Aufgaben bleiben beim Bot. Der
  Ordner des Bots muss ein Git-Repository mit origin sein; nicht committete Änderungen bleiben zurück, die App fragt
  vorher. Jeder beteiligte Rechner braucht diese Version (`chat_move`, `local/src/chat-homes.ts`).
- Eine Karte für viele Entscheidungen: Ein Bot kann bis zu 40 Vorgänge auf einen Punkt „für dich zu tun“ legen (`ask_user`,
  neu `items`), je ein Text zum Freigeben, Ändern oder Verwerfen oder eine Auswahl aus Optionen. Die Karte öffnet sich auf
  dem Handy als Seite, jede Entscheidung bleibt sofort gespeichert, und „Abschicken“ gibt dem Bot jeden Vorgang mit
  Entscheidung und genauem Text. Was nicht entschieden ist, gilt nie als freigegeben, auch nicht, wenn die ganze Karte
  abgehakt wird. Erledigte Vorgänge kann der Bot zurückziehen (`ask_user_withdraw`) oder die Karte ersetzen (`replaces`);
  Entscheidungen zu unveränderten Vorgängen bleiben. Backend und App brauchen diese Version (`local/src/todo-items.ts`).
- Die `.env`-Dateien gleicher Projekte bleiben auf mehreren Rechnern gleich (Setup › Tresor › „Abgleich zwischen Rechnern“),
  verschlüsselt von Rechner zu Rechner, anfangs aus und mit Vorschau: Eine Änderung geht von selbst hinüber, ein auf zwei
  Rechnern geänderter Wert wartet auf eine Wahl, Überschriebenes lässt sich 30 Tage zurückholen. Ein in einem Ordner
  ersetztes Geheimnis lässt sich überall ersetzen, wo sein alter Wert steht. Jeder beteiligte Rechner braucht diese Version
  (`local/src/env-sync.ts`).
- Eine Routine kann den Rechner herunterfahren, sobald der letzte Bot fertig ist (`local/src/request-shutdown.ts`,
  `docs/running.md`).
- Claude-Bots bekommen die Connectoren des claude.ai-Kontos (Gmail, Drive, Spotify …) einzeln: je ein Schalter auf der
  Seite des Bots unter „Konnektoren“, anfangs alle aus, oder `set_bot_settings` (`connectors`, ein weiterer auf einer
  Karte). Der Schalter in den Einstellungen des Rechners bleibt darüber. **War er an, schalte je Bot die nötigen ein: Bis
  dahin hat er keine.**
- Ein Recht je Konto, „Darf Bots anlegen und verwalten“ (Setup › App › Konten › „Bearbeiten“, standardmäßig an). Ist es aus,
  lehnt das Backend Anlegen, Duplizieren, Ändern, Umziehen und Löschen von Bots ab, auch über die Werkzeuge der Bots
  (`create_bot`, `set_bot_settings`, `set_profile`), Pakete und Missionen, und die App bietet es nicht mehr an. Relay und
  Backend brauchen diese Version.
- „Offene Änderungen“ zeigt, was ein Push mitnimmt: Unter jedem Repo listet „Wird gepusht“ die Commits, ein Tipp zeigt die
  Dateien eines Commits, einer auf eine Datei ihre Änderung. Die Rückfrage vor dem Pushen nennt die Commits.
- Chats mit Personen auf anderen Relays: Jedes Konto hat eine Adresse (`name@relay`) und einen Kontaktlink; „+“ → „Person“
  nimmt beides. Die erste Nachricht eines Fremden ist eine Kontaktanfrage zum Annehmen, Ablehnen oder Blockieren. Die Chats
  sind zwischen den Rechnern verschlüsselt, die Relays heben nichts auf, und eine Nachricht wartet beim Absender, bis
  ein Rechner des Empfängers an ist. Das Panel des Chats hat eine Sicherheitsnummer zum Vergleichen; unter Setup › App ›
  „Chats mit anderen Relays“ steht, wer schreiben darf, für Admins dazu der Schalter, gesperrte Relays und eine eigene
  Domain. An, sobald sich ein Admin über https angemeldet hat (`RELAY_PUBLIC_HOST`, `FEDERATION=off`). Beide Relays
  brauchen diese Version.
- Ein Benutzername für jedes Konto, eindeutig auf seinem Relay, zum Anmelden und als vorderer Teil der Adresse; der
  angezeigte Name bleibt, wie er war. Ändern unter Setup › App › Konten › „Bearbeiten“.
- Bereiche in Bereichen, beliebig viele Ebenen: „Übergeordneter Bereich …“ und „Neuer Unterbereich“ im Menü eines
  Bereichs, in der Chatliste und in der Team-Karte. Die Karte zeichnet die Ebenen, die Liste rückt sie ein und klappt sie
  zusammen, und jeder Bot erfährt die nächste Leitung über ihm und wer unter ihm steht. Bots machen das auf Wunsch mit
  `set_folder` (neu: `parent`) (#139).
- „Offene Änderungen“ sagt, welcher Chat welche Datei geändert hat: Die Dateien stehen unter ihren Chats, gemeinsame und
  nicht zugeordnete am Ende; der Name eines Chats öffnet ihn. „Alle committen & pushen“ lässt Repos aus, in denen gerade
  ein Bot arbeitet, und nennt sie. Will ein Claude-Bot eine Datei ändern, die ein anderer Chat offen gelassen hat, erfährt
  er einmal, wem sie gehört und was sonst noch offen ist (Teil der abschaltbaren Arbeitsweise zur parallelen Arbeit).
- Eine Werkstatt für Agenten unter Agenten › Marktplatz: Ein freigegebener Ordner mit einer `workshop.json` zeigt jeden
  Agenten, der dort gebaut wird, mit Stand und Schritten. Du testest ihn als Bot aus einer Kopie, gibst ihn für genau die
  gesehenen Dateien frei oder gibst ihn mit einer Notiz zurück. Nur der Besitzer des Rechners sieht sie.
- Ein Routinelauf ohne Neuigkeiten endet still: Der Bot ruft `nothing_new` auf, im Chat steht eine Zeile statt Nachricht
  und Antwort, und es kommt keine Benachrichtigung.
- Braucht eine Routine eine Entscheidung, stellt sie sie als Karte, statt sie als Text im Bericht zu lassen: Das bekommt
  jeder Lauf gesagt. Die Karte bleibt in einem eigenen Chat offen, bis du antwortest.
- „In einem eigenen Chat berichten“ für Routinen: Die Läufe erscheinen in einem Chat mit dem Namen der Routine, und eine
  Antwort dort macht beim letzten Lauf weiter. Auch in der `routines.md` („Eigener Chat“) und mit `set_routine` (`own_chat`).
- „Routinen der Nacht gesammelt melden“ unter Setup › Benachrichtigungen: Routinen, die zwischen zwei Uhrzeiten fertig
  werden, melden sich nicht einzeln; am Ende sagen eine Benachrichtigung und ein Panel oben in der App, was lief,
  scheiterte oder verpasst wurde. Standardmäßig aus.
- MCP-Server in der App: Setup › KI › Claude › Ändern zeigt die Server von Claude Code auf dem Rechner mit ihrem Stand,
  fügt einen mit Name und https-Adresse hinzu, meldet dort an und ab und entfernt ihn. Die Anmeldung öffnet die Seite des
  Dienstes; auf einem anderen Gerät fügst du die Adresse ihrer letzten Seite ein. Die weiterer
  Konten verwaltet der Besitzer des Rechners im Dialog des Kontos. Nur für Admins; Server, die einen
  Schlüssel brauchen, bleiben in `.mcp.json` (#122).
- Ordner je Konto: Im Dialog eines Kontos wählst du je Rechner alle freigegebenen Ordner oder nur bestimmte. Seine Bots
  laufen dann nur dort, Dateien, Suchen und Befehle außerhalb werden abgelehnt (nach bestem Bemühen: Ein Programm, das ein
  Bot startet, läuft als Benutzer des Rechners). Der Rechner merkt sich die Wahl selbst, in `account-folders.json` (#132).
- Die Checkliste eines Bots im Chat: Plant Claude oder Codex einen längeren Auftrag in Schritten, steht die Liste unter
  der laufenden Antwort und hakt sich von selbst ab; die fertige Antwort behält sie eingeklappt.
- „Eigener Endpunkt“ unter Setup › KI: eine OpenAI-kompatible API deiner Wahl (Ollama, LM Studio, vLLM, LiteLLM, DeepSeek,
  Qwen, OpenRouter …) mit Adresse, Schlüssel nach Bedarf und Modellen, ausgeführt von OpenCode. Der Schlüssel geht nie an
  einen anderen Server als den, für den er hinterlegt wurde.
- Qwen Code und Goose als Engines, mit Anbieter, Modell und Schlüssel aus ihrer eigenen Einrichtung auf dem Rechner.
  Beide fragen, bevor sie handeln, egal was in ihren eigenen Einstellungen steht.
- „Diesen Chat in Claude Desktop öffnen“ neben IDE und Terminal: Die App führt dieselbe Session im Reiter „Code“ weiter,
  und die nächste Nachricht in OpenFolk macht dort weiter. Angeboten, wo die App installiert ist; ein Schalter in den
  Einstellungen des Rechners stellt es ab.
- Ein Bot erzeugt Bilder im Chat (`make_image`), quadratisch, quer oder hochkant, mit dem Bildmodell der gemeinsamen
  Einstellungen (Gemini oder OpenAI, eigener Schlüssel, etwa 6 Cent je Bild); höchstens vier je Antwort.
- Einen Chat zu schließen, der noch arbeitet oder auf deine Antwort wartet, fragt vorher nach, denn dabei wird er abgebrochen.
- Zwei Pfeile im Kopf eines offenen Chats führen zum nächsten und zum vorigen Chat der Liste, so wie sie eingestellt ist:
  nach Bereichen oder nach letzter Aktion, mit dem Filter „Ungelesen“ oder „Markiert“ nur durch diese Chats.
- Chats, in denen seit zwei Wochen nichts passiert ist, sagen das auf der Bot-Seite, „Am längsten still“ stellt sie nach
  vorn, und ein Knopf schließt sie nach Rückfrage alle. Markierte, ungelesene und arbeitende Chats bleiben.
- „Neu laden“ im Kopf einer offenen Textdatei: die Datei, wie sie jetzt auf dem Rechner steht.
- Die Routinen aller Bots in einem Plan: ein neuer Reiter „Routinen“ unter „Agenten“, neben der Team-Karte. Am PC ein
  Stundenplan der Woche mit dem Bild des Bots an jedem Lauf und der Farbe seines letzten Ergebnisses, am Handy eine
  Agenda der nächsten sieben Tage; Routinen, die oft am Tag laufen, stehen einmal unter „Über den Tag“, Webhooks und
  Auslöser unter „Auf Abruf“. Ein Tipp öffnet die Routine. Auf der Team-Karte zählt eine kleine Uhr am Bot seine
  Routinen und öffnet sie im Plan. Die Zeiten gehen davon aus, dass dein Gerät in der Zeitzone des Rechners des Bots ist.
- Ein Bot kann ein Konto anlegen (`create_account`) und einen freigegebenen Ordner seines Rechners eintragen oder
  entfernen (`set_settings`, `allowed_folders`), jeweils erst nach „Übernehmen“ auf einer Karte. Das Konto legt dein
  eigenes Gerät mit seinem Admin-Recht an, nie als Admin; der Ordner steht in `ALLOWED_ROOTS` der `.env` und gilt ohne Neustart.
- Erfolgs-Momente: Eine erledigte Aufgabe leuchtet auf dem Board kurz auf, „Prüfen“ sagt es, wenn es leer geworden ist,
  und eine beendete Mission zeigt ihr Ergebnis in einem Panel ganz oben. Jeder Effekt läuft einmal und achtet auf
  „Bewegung reduzieren“; „Zeigen, wenn etwas geschafft ist“ unter Setup › App schaltet sie für alle Geräte ab.
- Das Backend zählt, was jeder Bot schafft (Aufgaben, Routinen-Läufe, Missionen, Fakten, Aufträge für andere Bots,
  Arbeitszeit), in `activity.json`: nur Zahlen und Tage, keine Titel, abgeglichen zwischen deinen Rechnern.
- Lebenslauf als erster Block der Bot-Seite: Stufe (Neu im Team, Eingearbeitet, Erfahren, Senior, Urgestein), was der Bot geschafft
  hat und seine Meilensteine. Ab der zweiten Stufe trägt das Bild eines Bots überall einen Rahmen: Bronze, Silber, Gold,
  auf der letzten Stufe breiter und mit Glanz. Ein Kalender zeigt die letzten neun Wochen, je kräftiger ein Tag, desto
  mehr wurde geschafft; ein Tipp sagt, was. Die Team-Karte zeigt die Stufe als fünf Punkte; ein Meilenstein oder eine neue Stufe
  zeigt eine Karte. Es zählt nur fertige Arbeit, Chatten nicht.
- „Rückblick“ in der Team-Karte: was das Team in einer Woche, einem Monat oder einem Jahr geschafft hat, als Bild zum
  Teilen. Darauf stehen nur Zahlen sowie Namen und Bilder der Bots.
- Setup zeigt in der letzten Woche, wann die Claude-Anmeldung eines Rechners endet, mit „Neu anmelden“ daneben, und 7, 3
  und 1 Tag vorher kommt ein Push (neues Feld `setup_status.claudeExpires`). Bisher war das erste Zeichen eine
  gescheiterte Nachricht (#131).
- „Mikrofon“ unter Setup › Stimme: welches Mikrofon auf diesem Gerät aufnimmt, für Sprachnachrichten, Diktat und
  Sprachdialog. Ist es nicht angeschlossen, nimmt das Standardmikrofon des Systems auf (#129).
- Ein Bot kann eine Unterhaltung, die er für dich öffnet, offen lassen (`message_bot` mit `keep`); andere, die für
  einen Auftrag entstehen, schließen sich weiter von selbst, und der Bot weiß das jetzt. `list_conversations` nennt die
  zuletzt geschlossenen (#128).
- Routinen und ein Rechner, der aus war: „Verpassten Lauf nachholen“ im Routinen-Editor lässt eine verpasste Routine
  einmal laufen, sobald der Rechner wieder da ist, am selben Tag und nur, wenn ihr nächster Lauf weiter weg ist.
  Standardmäßig aus, damit eine Routine, die den Rechner herunterfährt, das nicht gleich nach dem Start tut. Ohne den
  Schalter zeigen die letzten Läufe „verpasst“ und wie viele es in Folge waren.
- „Nach einem Fehler noch einmal versuchen“ gibt einem fehlgeschlagenen Lauf nach 5 Minuten einen zweiten Versuch; der
  Bot erfährt, was schiefging. Nicht nach „Stopp“. Beides auch in der `routines.md` („Nachholen“, „Wiederholen“) und mit
  `set_routine` (`catch_up`, `retry`).
- Sprungmarken am linken Rand des Chats, am PC: ein kurzer Strich je eigene Nachricht, dunkel für das, was gerade zu
  sehen ist. Darüberfahren zeigt die Nachricht und den Anfang der Antwort, ein Klick springt hin.

### Geändert
- Bots ohne eigenes Bild sehen aus wie das Logo: dessen schlichte, flache Person in der Farbe des Bots mit hellerem Kopf,
  Hut und Kleidung der Rolle in einem dunkleren Ton, auf einem hellen Kreis im hellen wie im dunklen Modus. Brille,
  Hauttöne und Haarfarben entfallen, „Avatar wählen“ fragt deshalb nicht mehr nach dem Hautton. Schon gewählte oder
  hochgeladene Bilder bleiben.
- Das Setup ist kürzer: Die Auswahl des Bildmodells ist weg (der hinterlegte Schlüssel entscheidet, Google vor OpenAI),
  ebenso die zwei Zeiten nach dem Wecken in den Rechner-Einstellungen; früher gesetzte Werte gelten weiter, ein Bot kann
  sie noch ändern. Die empfohlenen Regeln, das Abhaken von Aufgaben und je Rechner Grafikkarte und Vorladen der
  Spracherkennung sind unter „Mehr“ eingeklappt. Das Registrierungsprofil steht in der Karte der Missionen, der
  Datenschutz unter „Über“.
- Rechner, Session, Nachrichten und Monatsverbrauch eines Bots stehen am Ende seines Lebenslaufs, je eine Zeile statt einer
  gemeinsamen, die am Handy zerfiel. Token-Summen ab einer Million sind kurz („3,6 Mrd.“ statt „3604101.7k“).
- Ein Auftrag von dir, den ein Neustart oder Absturz des Backends abbricht, geht nach dem Start von selbst weiter: Im Chat
  steht eine Zeile dazu, und der Bot prüft zuerst, welche seiner letzten Schritte angekommen sind. Einmal je Auftrag; beim
  zweiten Abbruch, nach mehr als einem Tag und bei Slash-Befehlen steht nur im Chat, dass er unterbrochen wurde.
- Einen Punkt „Für dich zu tun“ zu verwerfen verlangt keinen Grund mehr; eine kurze Antwort bleibt möglich. Ohne sie
  startet kein Lauf des Bots mehr, außer ein Auftrag wartet darauf: Im Chat steht eine Zeile, und der Bot erfährt es mit
  deiner nächsten Nachricht.
- „Chats“ ist wieder ein eigener Reiter der Spalte neben dem Chat, direkt neben „Bot“, statt eines Blocks der Bot-Seite.
  Terminal und Browser teilen sich den Reiter „Werkzeuge“ mit einer Zeile zum Umschalten; er öffnet sich mit dem zuletzt
  benutzten.
- Ein Backend aus einem Checkout startet von selbst neu, wenn ein Pull neuen Backend-Code gebracht hat, sobald kein Bot
  arbeitet und nie mit Gewalt. Nicht bei Code, der auf dem Rechner selbst bearbeitet oder committet wurde, nicht, wenn der
  neue Code andere Pakete braucht (erst `npm install`), und nur dort, wo die Windows-Aufgabe oder systemd es wieder
  startet (`local/src/pull-restart.ts`).
- Von der Antwort eines anderen Bots geht es nur noch über den Knopf „Chat öffnen“ in dessen Chat. Ein Tipp auf den Kopf
  klappt die Nachricht zu, einer auf das Zitat tut nichts; beides öffnete bisher versehentlich den anderen Chat.
- Ein Chat mit mehreren Bots heißt überall „Gruppenchat“, nicht mehr „Gruppe“.
- Bilder über OpenAI kommen von `gpt-image-2.6-flare`: OpenAI schaltet `gpt-image-2` am 2027-02-10 ab, und ältere
  Versionen machen ab dann keine Bilder über OpenAI mehr. Die Einstellung bleibt, wie sie ist; Standard ist weiter Gemini.
- Vorlesen läuft nicht mehr über OpenAI, das seine Modelle dafür am 2027-01-06 abschaltet. Die Wahl „OpenAI“ zählt als
  „Automatisch“. Wer nur einen OpenAI-Schlüssel hat, hört den Rechner des Bots, wenn dort Sprachnachrichten eingerichtet
  sind, sonst die Stimme des Geräts; ein Schlüssel von Gemini, ElevenLabs oder Inworld bringt eine Cloud-Stimme zurück.
  Eine ältere App meldet dann eventuell je Nachricht, dass die Cloud-Stimme nicht liest, und liest mit der des Geräts
  weiter. Der Sprachdialog über OpenAI bleibt, und die Stimme je Bot dafür hat ein eigenes Feld.
- Das Log des Backends sagt, wenn das Backend selbst stillstand: wie lange, wie viel davon Rechenzeit war und an welcher
  Stelle im Code. Das Log des Relays nennt, warum es einen Rechner getrennt hat, und den Close-Code.
- Zieht ein Bot auf einen anderen Rechner um, steht das sofort im Chat („Von OFFICE auf LAPTOP umgezogen.“), im Hauptchat
  und in dem Chat, aus dem du ihn umgezogen hast; vorher nur, wenn sein Kontext mitkam, und der wartet auf den alten Rechner.
- Aufträge zwischen Bots und ihre Ergebnisse stehen im Chat als je eine Zeile: wer, wie es beginnt, wann. Ein Tipp zeigt
  die Nachricht; die Zeile „hat den Auftrag nach … beantwortet“ steht jetzt darin (#124). Im Chat des beauftragten Bots
  ist auch seine Antwort so eine Zeile, „Antwort an …“; ältere Antworten bleiben, wie sie sind. Auch die Anweisung einer
  Routine ist eine Zeile.
- Der Tooltip von „Gefällt mir“ sagt, was passiert: Der Bot antwortet nicht, erfährt es mit deiner nächsten Nachricht
  und kann sich merken, was dir gefallen hat; eine Person sieht den Daumen ohne Benachrichtigung.
- Was eine Mission von dir entschieden haben will, etwa eine Änderung an Ziel oder Budget, steht jetzt auch als
  Freigabekarte der Leitung im Chat der Mission, mit Freigeben, Ablehnen und Hinweis; der Chat gilt als wartend.
- Eine Routine, die dich etwas fragt, läuft in einem eigenen Chat weiter, benannt nach Routine und Tag; dort wartet die
  Frage mit allem, was der Lauf wusste. Im Hauptchat bleibt eine Zeile, die dorthin führt.
- Eine Rückfrage bleibt offen, bis du sie beantwortest oder abbrichst: Eine neue Nachricht, „Stopp“, ein Neustart oder
  30 Tage schließen sie nicht mehr. Ein Chat mit offener Frage schließt sich nicht selbst, seine Aufgabe wird nicht abgehakt.
- Die Panels neben dem Chat zeigen ihre Suche erst nach einem Klick auf die Lupe, jetzt oben rechts in ihrem Kopf; ein
  zweiter Klick oder Escape klappt sie wieder ein.
- „Alle Chats schließen“ steht nur noch im Menü des Hauptchat-Tabs, nicht mehr in dem jedes weiteren Chats.
- Ein neues Konto beginnt ohne angehakten Rechner, Zugriff gibst du also bewusst (#133). Ein Konto, das auf keinem
  Rechner läuft, wird mit einem Einrichtungslink für den eigenen Computer der Person eingeladen.
- Der Dialog eines Kontos speichert sofort, wen die Person anschreiben kann und an wen die Bots übergeben. „Bots
  speichern“ gehört nur noch zu den Bots und zeigt sich erst, wenn es einen gibt (#134).
- Der Listenfilter „Ungelesen“ lässt einen Chat aus, der auf einen anderen Bot wartet, bis die Antwort da ist. Eine
  offene Frage oder Freigabe zählt weiter als ungelesen. Auch die Liste, die Zahl am Reiter „Bots“ und die
  Favoriten oben zeigen so einen Chat nicht als ungelesen.
- Ein Bot oben in der Liste (läuft, ungelesen, markiert) nennt hinter dem Namen seinen Bereich (#125).
- Wartet ein Chat auf mehrere Aufträge an andere Bots, stehen sie in einer Zeile, die aufklappt; auf dem Handy verdecken
  sie den Chat nicht mehr.
- Freigabestufe „riskant“: Befehle, die nur lesen (`git log --format`, `ls deploy`, `rg ssh`), fragen nicht mehr wegen
  eines Wortes in einem Pfad oder Suchbegriff.
- Eine Routine läuft wie ein Skill direkt von ihrer Seite auf der Bot-Seite: „Jetzt ausführen“ (oder „Freigeben“,
  solange sie wartet) und „In neuem Chat ausführen“ eines Skills stehen in der Buttonleiste unten. Diese Leiste bleibt
  am unteren Rand, während ein Dialog scrollt, in jedem Dialog gleich, auf dem Handy unten am Bildschirm.

### Behoben
- Demo-Konten für die Prüfer der App-Stores funktionieren wieder allein mit Name und Passwort: Ein Backend mit `DEMO_BOT`
  spricht mit ihnen, und nur mit ihnen, ohne den Ende-zu-Ende-Schlüssel, den sie nicht haben können
  (`local/src/demo-limits.ts`).
- Ein Gerät eines anderen Kontos als des Hauptkontos erfährt beim Senden, dass sein Schlüssel fehlt oder nicht passt; die
  Antwort ging am Relay verloren.
- `/compact` und andere Slash-Befehle kommen bei Claude auch dann als Befehl an, wenn OpenFolk einen Hinweis für den Bot
  hat, etwa geänderte Anweisungen oder den Erklärmodus; der Hinweis davor machte daraus normalen Text (#143).
- Die Arbeitsanweisungen eines Bots dürfen 12.000 statt 4.000 Zeichen lang sein, wenn ein Bot, ein Paket, ein Setup oder
  eine Mission sie setzt; das Feld der App hat keine Grenze und zeigt jetzt die Länge (#142).
- Eine neue Installation der Desktop-App öffnet beim ersten Start nicht mehr die Neuigkeiten; nach einem Update schon.
- Eine neue Installation startet in der Sprache des Rechners, auch der erste Bot. Bisher schrieb das Speichern dieses
  Bots als Leitung Englisch fest, bevor die App ihre Sprache melden konnte. Auf einem Server ohne eigene Sprache
  entscheidet das erste Gerät.
- Codex: Das Wochenlimit erscheint bei jedem ChatGPT-Abo. Meldete ein Abo nur eine Woche, stand sie als „5 h“ da, eine
  Aktualisierung ohne die Woche entfernte sie, und das eigene Limit eines Modells konnte das des Abos verdrängen.
- `Format-Table`, `Format-List` und Ähnliches in PowerShell gelten bei Freigaben nicht mehr als Formatieren eines
  Laufwerks.
- Windows: Ein Befehl in Git Bash, der nach `/tmp` schreibt, fragt nicht mehr wegen „schreibt außerhalb des
  Bot-Ordners“; `/tmp` ist dort der Temp-Ordner. Den ganzen Temp-Ordner zu löschen fragt jetzt auf jedem System.
- Ein Auftrag an einen Bot landet nicht mehr in einem seiner Chats, der ein anderes Thema hat: `message_bot` nimmt einen
  Chat nur nach einem früheren Auftrag zwischen beiden Chats oder mit `same_topic`, sonst den Hauptchat oder einen neuen.
- iPhone und iPad: Das Setup verschiebt sich nicht mehr von selbst, wenn ein Rechner kommt oder geht; was du gerade
  ansiehst, bleibt stehen.
- Eine Routine, die auf Freigabe wartet (neu in der `routines.md` oder mit neuer Vorprüfung), fragt jetzt mit einer Karte im
  Chat ihres Bots und einem Push, statt nur mit einem Knopf auf ihrer Seite: Zeitplan, Befehl und Anweisung im Wortlaut,
  „Freigeben“ und „Ablehnen“. Die Karte bleibt bis zur Antwort, auch über einen Neustart; ändert sich die Routine, verfällt
  sie und eine neue kommt. Abgelehnt bleibt die Routine stehen, ohne zu laufen (`local/src/routine-cards.ts`).
- „Alle committen & pushen“ bleibt nicht mehr auf halber Strecke stehen, wenn dabei das Backend oder das Relay neu startet:
  Das Repo, dessen Antwort verloren ging, ist noch einmal dran, der Rest folgt. „Jetzt neu starten“ wartet vorher einen
  laufenden Commit samt Push ab.
- Die Antwort auf die Frage eines Bots hängt nicht mehr bei „Wird gesendet …“, während das Backend nach Repos sucht: Das tut
  es bei jedem Verbinden einer App, und bei ausgelasteter Festplatte wartete alles andere bis zu einer halben Minute.
- Mit vielen Bots lasten die offenen Änderungen den Rechner nicht mehr aus: Nach einem Werkzeug werden nur die Repos
  abgefragt, in denen der Bot gearbeitet hat, nicht mehr alle Repos aller Bots. Alle folgen alle zwei Minuten und beim
  Öffnen der App.
- „Browser öffnen“ in der Desktop-App öffnet kein leeres Fenster mehr, das gleich wieder zugeht: Das Fenster, das die
  Desktop-App für ein Backend ohne Desktop startet, wird als solches erkannt, und zwar sofort statt nach zehn Sekunden.
- Eine Seite, die ein Bot für dich offen lässt, bleibt nach seiner Antwort 15 Minuten offen, vorher konnte sie früher weg
  sein. Wurde der Browser inzwischen beendet, auch durch einen Neustart, zeigt er beim Öffnen innerhalb eines Tages die
  letzten Seiten wieder.
- Nachrichten hängen nicht mehr bei „Wird gesendet …“ hinter den Profilbildern der Bots fest: Diese gingen bei jeder
  kleinen Änderung vollständig raus, jetzt einmal je Verbindung und wenn sich eines ändert, und andere Rechner bekommen nur
  geänderte Bots. Verbindet sich eine App, liest das Backend nur noch das Ende jedes Chats statt alles, und ein Abgleich öffnet nur geänderte Wissens-Dateien.
- Ein Rechner verliert die Verbindung zum Relay nicht mehr, wenn seine Bots alle Kerne auslasten: Das Backend läuft mit
  normaler Priorität, die Agenten und was sie starten darunter. Die Testläufer dieses Repos teilen sich ein Limit je Rechner.
- Eine Sprachnachricht geht nicht mehr verloren, wenn ihr Chat zugeht, ein Anruf das Mikrofon nimmt oder die App neu
  lädt: Sie wird schon beim Sprechen auf dem Gerät gesichert und wartet in ihrem Chat zum Anhören, Senden oder
  Verwerfen, höchstens eine Woche. Wischen schließt den Chat während einer Aufnahme nicht mehr, und eine Aufnahme, der
  das System das Mikrofon nimmt, steht sichtbar auf Pause. Ein Diktat, dessen Text nicht kam, lässt sich wiederholen.
- Ein Hinweis auf der Freigabekarte erreicht den Bot auch beim Freigeben, nicht nur beim Ablehnen (#140). Claude liest
  ihn direkt nach dem Schritt, andere Agenten als nächste Nachricht; die Zeile im Chat nennt ihn, und die Karte sagt,
  dass der Schritt selbst wie gezeigt läuft.
- Ein Bereich lässt sich auch in der Team-Karte umbenennen und löschen, auch ein leerer: Langes Drücken oder Rechtsklick
  auf seinen Kasten öffnet dasselbe Menü wie seine Überschrift in der Chatliste. Bisher gab es das nur dort (#138).
- Ein Rechner an einer langsamen Leitung steht nicht mehr immer wieder auf „schläft“: Nach dem Verbinden vergleichen zwei
  Rechner ihre Chats, und nur was fehlt, geht hinüber, ein Teil nach dem anderen. Vorher ging bei jeder Verbindung der
  ganze Verlauf hinüber, staute sich im Relay und konnte dessen Speicher füllen, sodass alle Rechner für Sekunden weg
  waren. Das Relay trennt keinen Rechner mehr, der noch Daten annimmt, und begrenzt, was für einen warten darf (#141).
- Eine Antwort auf eine Rückfrage oder Freigabe hängt nicht mehr in einer ausgegrauten Karte, wenn die Verbindung
  unbemerkt tot war: Die Karte zeigt „Wird gesendet …“, die App verbindet sich neu und schickt die Antwort noch einmal;
  kommt sie nicht durch, sagt die Karte das, mit „Erneut senden“.
- Waren zwei Rechner wach, konnte sich das Fenster eines Chats, den ein Bot gerade für einen Auftrag angelegt hatte,
  von selbst schließen: Die Liste des noch nicht abgeglichenen Rechners galt als die neueste. Eine ältere Liste ersetzt
  jetzt keine neuere mehr.
- Die Karte zur KI-Anmeldung blitzt beim Start nicht mehr auf, wenn sich ein Rechner ohne Anmeldung vor den anderen
  meldet. Sind Bots in der Liste, erscheinen die ersten Schritte nie; eine verlorene Anmeldung steht wie bisher auf der
  Statusseite.
- Die Ansicht eines Bot-Browsers pausiert nicht mehr, sobald du die App verlässt, etwa für einen Code: Sie bleibt eine
  Minute bestehen, und nach längerer Abwesenheit oder einem Verbindungsabbruch kommt sie von selbst zurück, auf
  demselben Tab. Nach zehn Minuten Ruhe genügt ein Tippen auf das Bild.
- Das eigene Profilbild steht gleich nach dem Start oben im Team-Überblick (und in Aufgaben und Missionen). Bisher
  holte die App es erst, wenn das Setup geöffnet wurde, und verlor es bei jeder Neuverbindung.
- Als offen oder erledigt markierte Antworten und das Fähnchen eines Chats bleiben, wenn ein anderes Gerät den Chat
  öffnet. Ein gerade gestartetes Gerät meldete den Chat als gelesen, ohne die Markierungen schon zu kennen, und das
  löschte sie überall (#136).
- „Neues Konto“ im Konto-Menü: Der Knopf heißt „Konto anlegen“. Er versprach einen Einladungslink, den dieser Weg
  nicht zeigt, weil das Gerät gleich im neuen Konto angemeldet ist (#130).
- Zurück in einem Chat, den du hochgescrollt verlassen hast, stehst du wieder bei derselben Nachricht; am Ende
  verlassen, öffnet er am Ende (#123).
- Kein Ladebalken mehr, wenn ein Chat schon aus dem Speicher gezeigt wird; er wird still aufgefrischt (#127).
- Ein Bot mit „Ausgewählte Bots“ erreicht den Bot, den er anlegt, und kann ihm Aufträge geben (#126).
- Linux und macOS: Nach einem Rechtsklick in der Chatliste steht die Liste nicht mehr bis zu fünf Sekunden still.
- macOS: Die Desktop-App steht nach dem Start nicht mehr rund 35 Sekunden still. Der Rechner schlug währenddessen zu
  jeder offenen Verbindung den Hostnamen nach, für einen Bericht, den er dort nicht braucht.
- `hono`, das mit dem Claude Agent SDK kommt, ist 4.13.28 (Sicherheitskorrekturen, #135).

## [1.6.0] - 2026-12-22

### Sicherheit
- Die Großansicht eines Bildes nimmt als Quelle nur die eigenen Daten eines Bildes oder eine Objekt-URL
  (Code-Scanning). `semver` der Desktop-App ist durchgehend 7.8.6, per Override für die Pakete, die 7.7 festhalten
  (ReDoS beim Lesen von Versionsbereichen).

### Neu
- Claude-Anmeldung auf einem Server, ohne ein Terminal zu öffnen: Die ersten Schritte und die Einstellungen haben ein
  eigenes kleines Terminal (neues Frame `claude_terminal`, `setup_status.claudeTerminalLogin`). Es ruft im Container
  `claude auth login` von Anthropic auf, zeigt die Ausgabe mit antippbarem Link und gibt den eingefügten Code an die
  CLI weiter; der Code reist wie jedes Frame Ende-zu-Ende-verschlüsselt und wird weder geloggt noch gespeichert. Die
  Schritte für das Terminal des Containers (`openfolk-login`) bleiben, eingeklappt darunter.
- Eine HTML-Seite zeigt sich als Seite in der App: ein Anhang (auch einer, den ein Bot mit `send_file` schickt,
  als Ersatz für Claudes Artefakte, die es in Bot-Sitzungen nicht gibt), ein Datei-Link in einer Antwort und ein Klick
  im Dateibaum öffnen sie in der Ansicht über dem Chat, am PC breit, am Handy als Seite mit Zurück. Sie läuft in
  `webapp/html-frame.html`, per Sandbox ohne `allow-same-origin`, unter einer eigenen Policy, die ihre Inline-Skripte
  und -Styles laufen lässt (ein `blob:`-Rahmen erbte die der App); Relay, Desktop-App und das Manifest der Erweiterung
  liefern die Seite so aus, und die App darf eigene Dateien einrahmen; die Seite nennt die Policy auch selbst, für die Handy-Apps, die die
  Web-App ohne Header ausliefern. Eine Seite aus einem Bot-Ordner geht weiter in
  den Browser des Bots (Admins; neues Frame `browser_open_file`, Antwort `browser_file_opened`), vom statischen Server
  des Ordners ausgeliefert, sodass ihre eigenen Dateien laden; das Zeilenmenü im Baum hat dazu „Quelltext öffnen“.
  Startet der Browser des Bots als Fenster neu, behält er seine offenen Seiten.
- Ein PDF-Anhang öffnet sich in der App wie eine Markdown-Datei, im PDF-Viewer des Browsers (Androids WebView hat
  keinen: dort bietet die Ansicht das Teilen an). Über jeder groß gezeigten Datei (Bild, Video, Markdown, PDF) öffnet
  „In Dateien öffnen“ sie auf der Dateiseite ihres Bots, wenn sie in einem Bot-Ordner liegt; diese Seite zeigt jetzt
  auch PDFs, Videos und Aufnahmen. Die Content Security Policy der Web-App erlaubt dafür Frames von `blob:`, die
  Desktop-App schaltet den PDF-Viewer von Chromium ein.
- Ein Container tritt ohne Terminal bei: `JOIN_LINK=<Link aus „Rechner hinzufügen“>` in die `.env` von
  `docker-compose.local.yml`, und der erste Start löst den Link in `join.env` im Datenvolume ein; spätere Starts
  behalten das. Ein Link, der sich nicht einlösen lässt, stoppt den Container mit dem Grund (`docs/running.md`).
- `create_bot` ohne Ordner: Ein Bot, den ein Bot für Koordination oder Gespräche anlegt, bekommt einen eigenen Ordner
  mit seinem Namen im Ordner für Bots, wie der Editor ihn bei leerem Ordnerfeld anlegt.
- Einzelne Antworten als offen oder erledigt markieren (#117): Das Fähnchen in der Zeitzeile einer Antwort markiert
  sie als offen, dann als erledigt, dann nimmt es die Markierung weg; das Menü der Nachricht kann dasselbe. Offene
  Antworten markieren ihren Chat, mit ihrer Zahl neben dem Fähnchen in der Liste und im Kopf des Chats, wo ein Tipp
  sie auflistet und dorthin springt; „Markierung entfernen“ setzt sie auf erledigt. Die Markierungen gehen mit dem
  Lesestand auf jedes Gerät und nie an den Bot. Je Gerät lassen sie sich abschalten, oder jede neue Antwort startet
  als offen (Setup › App › Darstellung).
- README: „Was es dir abnimmt“ mit Alltagsbeispielen, wie technisch man sein muss und was OpenFolk unterscheidet.
- Das Ergebnis einer Routine zurück an den Aufrufer: Unter „Ergebnis senden an“ bekommt eine Routine eine Adresse, und
  jeder fertige Lauf geht als JSON dorthin (Status, Antwort des Bots oder Ausgabe des Befehls), signiert mit dem
  Schlüssel des Webhooks. So nutzen n8n oder ein Skript einen Bot als einen Schritt ihres Ablaufs. Das Backend schickt
  es selbst, nicht über das Relay; ein Webhook-Aufruf kann mit `?callback=…` eine eigene Adresse derselben Herkunft
  nennen (die Resume-URL von n8n). Auch in der `routines.md` („Ergebnis an“) und für `set_routine` der Bots
  (`result_url`).
- Routinen ohne KI: „Nur den Befehl ausführen, ohne Bot“ macht den Befehl einer Routine zum ganzen Lauf, ohne Modell
  und ohne Tokens. Erst wenn er fehlschlägt, übernimmt der Bot mit dem Auftrag und dem, was der Befehl ausgegeben hat;
  ohne Auftrag schlägt der Lauf fehl, und der Chat sagt es. Auch in der `routines.md` („Nur Befehl“) und für
  `set_routine` (`command_only`).
- Skills lassen sich je Bot ausschalten statt nur löschen: Jede Skill- und Command-Karte auf der Seite eines
  Claude-Bots hat einen Schalter (Admins), auch die Skills von Plugins. Aus nimmt ihn aus der Liste, die die Sitzungen
  des Bots bekommen (Option `skills` des Agent SDK, `Bot.skillsOff`); die Datei bleibt, andere Bots behalten ihn. Bots
  setzen ihn mit `set_bot_settings` (`skills_off`). Mit „Alle Skills von Claude laden“ ist der Schalter ausgegraut,
  weil er dann nicht gilt.
- Was jeder Skill kostet: Beim Start einer neuen Claude-Sitzung fragt OpenFolk Claude nach den Tokens jeder Zeile der
  Skill-Liste (`getContextUsage`, ohne zusätzlichen API-Aufruf) und hält sie bei der Messung der Grundlast fest. Die
  Karte des Skills nennt sie, Setup › Verbrauch zeigt die Skill-Liste als Teil der Grundlast mit den fünf größten
  Skills.
- „Neuer Bot hier“ im Menü einer Bereichsüberschrift der Chatliste (#90): Die Seite für einen neuen Bot öffnet mit
  diesem Bereich und nennt ihn in einer Zeile; der neue Bot landet darin. Das „+“ eines Bereichs im Organigramm tut
  dasselbe.
- Rechner-Einstellungen › Browser: „Browser der Bots ohne Fenster starten“ (#120). Der Browser der Bots läuft
  unsichtbar weiter, auch unter Windows und macOS: Die Bots behalten Playwright und Chrome DevTools, auf dem Desktop
  geht kein Fenster auf, der Tab „Browser“ zeigt die Seite stattdessen in OpenFolk. Ungenutzte Browser wechseln
  sofort, ein gerade genutzter beim nächsten Start.
- Der Hinweis auf einen langen Chat nach einer Pause steht am Ende des Chats wie die Zeile einer neuen Session,
  scrollt mit den Nachrichten statt fest über dem Eingabefeld zu stehen, hat einen kürzeren Text und nur noch
  „Komprimieren“ und „Leeren“; Weiterschreiben lässt ihn verschwinden. Das Menü am Kontext-Ring sagt dasselbe, solange
  die Bedingungen gelten (Cache abgelaufen, großer Kontext), auch wenn der Hinweis beantwortet oder unter Setup › Bots
  abgeschaltet ist, mit den Zahlen als Tooltip.
- Mehrere eigene ChatGPT-Anmeldungen für Codex (Setup › KI › ChatGPT-Anmeldungen): neben der eigenen Anmeldung des
  Kontos weitere Pläne derselben Person, jede über die Geräte-Anmeldung von Codex in einem eigenen Ordner, der
  Threads, Skills und Einstellungen mitnutzt. Mit „Am Limit auf meine nächste freie Anmeldung wechseln“ läuft ein
  Codex-Auftrag am Limit auf der nächsten freien Anmeldung im selben Thread noch einmal, und der Chat sagt es; der Tab
  „Status“ nennt die Anmeldung, deren Balken er zeigt.
- README: lokale Modelle mit Ollama über OpenCode (OpenCodes eigene Anbieter-Konfiguration, mit der OpenFolks
  Freigaberegeln zusammengeführt werden), mit dem Pfad im Container und dem, was ein Modell für einen Agenten braucht
  (Werkzeugaufrufe, Kontextlänge).

### Geändert
- Fenster einer Aufgabe: „Bewerten“ steht in der Reihe der anderen Knöpfe, seine Notiz nicht mehr als eigenes Feld
  darunter. Der erste Klick klappt die Notiz auf, der zweite (oder Enter) bewertet, mit oder ohne Notiz.
- Setup › KI: Die Claude- und ChatGPT-Anmeldungen stehen nicht mehr als eigene Blöcke unter den Coding-Agenten, sondern
  im Dialog „Ändern“ von Claude und Codex; die Zeile des Agenten zählt sie, sobald es mehrere sind.
- Geteilte Ansicht mit zu wenigen Tabs: „Rechts teilen“ beim einzigen Chat eines Bots lässt ihn links und öffnet die
  rechte Seite leer, mit der Tab-Leiste des Bots („+“) und Platz, einen Tab dorthin zu ziehen; „Teilung schließen“ auf
  dieser Seite beendet sie. Auch das Menü eines Datei-Tabs hat „Rechts teilen“ / „Auf die andere Seite“ und „Teilung
  schließen“, die Datei steht dann auf der anderen Seite (in einer leeren, wenn es keine gab). Ein Chat, der auf einer
  Seite geöffnet wird, lässt eine Datei auf der anderen stehen.
- Personen-Chats zeigen Markdown auf beiden Seiten (fett, Listen, Links, Code) wie Bot-Antworten: Texte dort stammen
  oft von einem Bot und zeigten ihre Sternchen.
- Die Listenfilter „Ungelesen“ und „Markiert“ gelten nur einzeln: Ein Tipp auf den anderen wechselt zu ihm, ein Tipp
  auf den aktiven schaltet ihn aus. „Ungelesen“ zeigt einen markierten, schon gelesenen Chat nicht mehr.
- Das Menü eines Chat-Tabs hat kein „Endgültig löschen“ mehr; ein geschlossener Chat wird weiterhin im Block „Chats“
  der Bot-Seite gelöscht.
- Der Listenfilter „Ungelesen“ lässt Chats weg, die noch arbeiten: Ein Chat kommt erst hinein, wenn er fertig und
  ungelesen ist. Eine offene Frage oder Freigabe zählt als ungelesen, auch während der Bot arbeitet.
- Ein Bereich mit „Bots bleiben im Bereich“ (und „Kein Bereich“ mit dieser Einstellung) hält seine Bots auch aus dem
  Listenfilter „Ungelesen“ heraus, so wie schon aus „Fertig, ungelesen“.
- Ein groß gezeigtes Bild oder Video nutzt das Fenster: so breit oder so hoch, wie es unter die Knopfleiste passt,
  auch auf einem großen Monitor, statt höchstens 1200 px breit (#108). Kopieren und Herunterladen kamen mit der
  Knopfleiste in 1.5.0.

### Behoben
- Die Vorprüfung einer Routine (und eine Routine, die nur ihren Befehl ausführt) bekommt dieselbe Umgebung wie die
  Läufe des Bots: die ihm freigegebenen Tresorwerte und die `.env` seines Ordners, ohne die Geheimnisse des Backends.
  Bisher fand eine Vorprüfung, die eine Schnittstelle abfragt, ihren Schlüssel nicht. Ausgabe und Fehler gehen durch
  die Schwärzung, bevor sie in die Notiz des Laufs, den Chat oder den Auftrag kommen.
- Aufgaben-Board: Eine Beschreibung, die in der Zeile der Aufgabe hinter dem Titel steht (`**Titel** — Text`, auch mit mehreren Ankern davor), erscheint beim Aufklappen; bisher zählten nur eingerückte Zeilen darunter, und die Karte wirkte leer. Wer sie ändert, lässt den Bot auch diesen Text ersetzen.
- Das Fenster der App hielt mehr als einen Prozessorkern beschäftigt, wenn viele Chats arbeiteten (bei neun
  gleichzeitig rund 1,4 Kerne für den Renderer). Die Zustandsmeldungen arbeitender Bots zeichnen die Chatliste
  höchstens alle 250 ms statt bei jeder Meldung, und nur geänderte Zeilen werden ersetzt; eine unveränderte
  Reiterleiste bleibt stehen, statt neu gebaut und vermessen zu werden; Datumsformate entstehen einmal; der Stern der
  Arbeitszeile ist ein Streifen, den CSS bewegt, statt Text, der achtmal je Sekunde neu geschrieben wird, und Wort und
  Zeit werden nur geschrieben, wenn sie sich ändern. `scripts/perf-busy-chats.mjs` misst es.
- Die Grundlast eines Claude-Bots zählt seine Anleitungsdateien so, wie Claude Code sie lädt: Die erste Anfrage
  einer neuen Sitzung hält jede Datei mit ihren Tokens fest (`getContextUsage` memoryFiles, `measured.memoryFiles` in
  `base-load.json`), und Setup › Nutzung zeigt sie gezählt mit jeder Datei, statt Zeichen zu schätzen, die auch
  Einbindungen enthielten, die Claude Code auslässt (eine @-Datei außerhalb des Arbeitsordners). Ohne Messung zählt
  MEMORY.md nicht mehr doppelt, in den Anleitungen und als eigener Teil.
- Ohne Verbindung zum Relay lädt die leere Chatliste nicht mehr endlos: Nach 12 Sekunden ohne die Maschinenliste des
  Relays sagt sie „Keine Verbindung zum Server“, nennt das Relay, bietet „Erneut verbinden“ und sagt, dass sie es von
  selbst weiter versucht. Google Play hatte die Android-App als eingefroren abgelehnt, weil ein Prüfer nur „Chats
  werden geladen …“ sah.
- Keine aufblitzenden Einrichtungskarten beim Start: Während die Desktop-App ihr Backend startet, zeigt sie einen
  Ladebalken statt der Einrichtungsschritte, und die Web-App hält die Anmeldekarte zurück, bis die Bots und die
  Engine-Prüfung da sind (die Liste zeigt so lange ihren Ladebalken).
- Deutlich weniger Git-Prozesse: Während ein Bot arbeitete und die App seine offenen Änderungen zeigte, fragten sich
  die Liste und die Übersicht der offenen Repos gegenseitig an, rund 300 Git-Starts pro Minute auf einem Rechner mit
  vielen Repos (jeder davon zusätzlich vom Virenscanner geprüft). Die Liste stößt keine Übersicht mehr an, die
  Übersicht läuft höchstens alle 10 Sekunden und nur, solange eine App angesehen wird, Hauptzweig und Personen darauf
  bleiben 10 Minuten gemerkt, die viertelstündliche Pull-Runde lässt ein Repo aus, das in den letzten 5 Minuten
  geholt wurde, und holt zwei Repos gleichzeitig statt sechs.
- Personen-Chats über mehrere Rechner verlieren keine Nachricht mehr an einen einschlafenden Rechner: Das Relay meldete
  sie als zugestellt, sobald es sie an die Verbindung des Rechners gab, die ein schlafender Mac schon tot zurückgelassen
  hatte, bevor das Relay es merkte. Der empfangende Rechner quittiert jetzt jede Nachricht (`person_ack`, die das Relay
  mit dem neuen `all` an jeden wachen Rechner des Absenders gibt), und eine Nachricht bleibt im Ausgang, bis die
  Quittung kommt; sie geht erneut raus, wann immer Rechner kommen oder gehen. Rechner mit älterer Version quittieren
  nie; für sie zählt wie bisher die Antwort des Relays.
- Rückfrage-Karte eines Bots ohne Text davor: Bots schrieben die Erklärung immer wieder in ihr Denken, das der Chat
  nicht zeigt, und stellten die Frage nach der Ablehnung als Text, mit der Behauptung, die Karte lasse sich nicht
  öffnen. Ein kurzes Denken direkt vor der Frage steht jetzt stattdessen im Chat über der Karte; ohne eines geht die
  Frage zweimal zurück (beim zweiten Mal mit dem Hinweis, dass das Denken nicht zu sehen ist), erst die dritte geht
  durch.
- Eine weitergeleitete Nachricht steht in ihrem Zitat gerendert (fett, Listen, Code), über dem Eingabefeld und im Chat,
  auch bei der Person, an die sie ging, statt mit ihren Markdown-Zeichen.
- Noch nicht gesendete Anhänge im Eingabefeld bleiben bei ihrem Chat: Ein anderer Chat öffnet ohne sie, und beim
  Zurückkehren sind sie wieder da, wie der getippte Text (#94). Ein Gespräch, das nur einen Anhang enthält, wird beim
  Verlassen nicht mehr als leer gelöscht. Ein eingefügtes Bild öffnet in der Großansicht ganz statt als
  zugeschnittenes Quadrat.
- Die Anhänge einer Chat-Nachricht sind auf 20 Stück und 30 MB zusammen begrenzt. Was nicht passt, bleibt gleich
  weg, mit einer Meldung, wie viele Dateien und wie viele MB zu viel sind; der Rest geht in einer weiteren Nachricht.
  Vorher lehnte das Relay eine Nachricht mit vielen Dateien (z. B. 61 Aufnahmen) als Frame über 64 MB ab, sie wurde
  immer wieder gesendet und nach drei Minuten als „Nicht angekommen“ markiert, ohne je anzukommen.
- Passwort-Manager auf macOS und Linux: Die Kommandozeilen `op`, `bws` und `keepassxc-cli` werden auch in
  `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin` und `/snap/bin` gefunden, die einer aus dem Dock gestarteten
  App im PATH fehlen; 1Password aus Homebrew stand deshalb als nicht verbunden da. Wird eine Kommandozeile nicht
  gefunden, sagt Setup › Tresor, wo gesucht wurde.
- Beim Öffnen der App zeigt die Chatliste aus dem Cache des Geräts für ein Bild, das noch unterwegs ist, den Kreis
  mit den Buchstaben, bis das richtige Bild kommt, statt der gezeichneten Figur eines Bots ohne Bild oder eines leeren
  Flecks, solange ein Bild lädt.

## [1.5.0] - 2026-12-18

### Neu
- Mehrere eigene Claude-Anmeldungen (Setup › KI › Claude-Anmeldungen): neben der eigenen Anmeldung des Kontos
  weitere Pläne derselben Person über ein Token von `claude setup-token`, in einer privaten Datei des Kontos abgelegt
  und nie zurückgeschickt. Mit „Am Limit auf meine nächste freie Anmeldung wechseln“ (standardmäßig aus) machen die Bots
  über die nächste freie weiter, der gestoppte Auftrag läuft in derselben Sitzung noch einmal, und der Chat sagt,
  welche Anmeldung läuft und warum, auch beim Rückwechsel nach dem Reset; eine Anmeldung, die mit bezahltem
  Nutzungsguthaben weitermachen würde, macht zuerst einer freien Platz. Limits, Balken und das Protokoll der
  5-Stunden-Fenster zählen je Anmeldung. Nie die Anmeldung eines anderen Kontos (local/src/claude-signins.ts; README,
  „Mehrere Claude-Anmeldungen“).
- Der Schlüssel-Ausweich für jedes Konto: Ein Konto, das nicht dem Eigentümer des Rechners gehört, bekommt einen
  eigenen Anthropic-Schlüssel mit eigener Regel und Tages- und Monatsgrenze; den Schlüssel des Rechners nutzt es nie,
  der Eigentümer behält den aus den Rechner-Einstellungen.
- Mehrere Claude-Anmeldungen (z. B. Team-Sitze, einer je Person und Konto): Das Nutzungsguthaben einer Anmeldung
  („extra usage“) wird aus Claudes Limit-Meldungen gelesen (`Usage.overage`). Die Statusseite zeigt, wenn die Bots
  darüber laufen, mit der Summe dieses Monats zu API-Preisen, und warum es nicht weiterging (aufgebraucht, für den Sitz
  nicht freigegeben); die Benachrichtigung am Limit sagt es auch, und `get_usage` berichtet es. Je Konto
  (local/src/overage.ts).
- Eine Monatsgrenze für Claude über Abo und Schlüssel (`claudeKeyBudgetMonthUsd`, etwa das monatliche API-Guthaben
  eines Team-Plans) neben der Tagesgrenze; die Zeile im Setup nennt heute und diesen Monat.
- Die höchste Füllung jedes 5-Stunden-Fensters und jedes Limit, das die Bots angehalten hat (5 Stunden oder Woche),
  werden je Konto protokolliert; `get_usage` zeigt, wie viele Fenster 25, 50, 62,5, 75 und 100 % erreichten, etwa um
  zu sehen, wie oft das 5-Stunden-Limit eines kleineren Plans gegriffen hätte (local/src/limit-log.ts).
- Ein Chat mit einer Person hat ein eigenes Panel in der Spalte neben dem Chat (Tab „Person“, der Menüknopf im Kopf):
  ein Kurzprofil wie auf der Bot-Seite (Bild, Name, Rolle), eine Übersicht (Rolle, Status, Chat seit, letzte
  Nachricht), die Aktionen des Chats (als ungelesen markieren, markieren, Favorit, stummschalten, Bereich) und, abgesetzt
  am Ende, Blockieren und Löschen. Für Admins folgen die Kontoeinstellungen aus Setup › Konten (Name, Bild, Admin, wen
  das Konto erreicht, Rechner) mit „Ganzes Setup öffnen“. Bisher öffnete der Knopf nur das Menü des Chats.
- Chats mit Personen haben Lesebestätigungen: Öffnet die andere Person den Chat, werden die Haken deiner Nachrichten
  als gelesen markiert, wie bei WhatsApp (`person_read` über die Personen-Route, zwischen Konten desselben Rechners
  direkt). Sprachnachrichten an eine Person werden ebenfalls mit Whisper umgewandelt, jede Seite ihre eigene Kopie
  gleich nach dem Senden bzw. Eintreffen (Frame `transcript`); bisher blieben sie „(nicht umgewandelt)“.
- Bot-Seite mit weniger Blöcken: Rechner, Sitzung, Nachrichten und der Verbrauch des Monats stehen als kleine Zeile unter
  dem Kopf (kein Block „Übersicht“ mehr), wem der Bot Aufträge geben darf, steht in „Arbeitsweise“, die Stimme im „Profil“;
  Seltenes in „Arbeitsweise“ (Website, Browser-Werkzeuge, alle Skills von Claude, eigener Chrome, Git-Branches) klappt
  hinter „Mehr“ ein, die Suche der Seite öffnet es.
- Bot-Seite und Personen-Panel: Der Block „Aktionen“ steht ganz unten und enthält das Löschen (und das Blockieren einer
  Person) in seiner Karte, unter den übrigen Einträgen durch eine Linie abgesetzt; vorher stand es für sich unter dem Block.
- Bot-Seite, Block „Chats“: Kein Knopf „Neuer Chat“ mehr darunter; einen neuen Chat startet das „+“ neben den Tabs des Chats.
- Bot-Seite, Block „Chats“: Jeder Abschnitt (offen, geschlossen, auf dem Rechner) zeigt drei Chats und „N weitere
  anzeigen“, wie die anderen Listen der Seite; der offene Chat und eine Karte mit aufgeklappter Vorschau klappen nie
  ein, eine Suche zeigt alle Treffer.
- Bot-Seite: Der Block „Arbeitsanweisungen“ (die eigenen Anweisungen des Bots und die RULES.md-Dateien) steht direkt
  unter „Skills & Commands“, als eigener Block mit eigenem Tab in der Leiste; vorher lag er weiter unten in „Arbeitsweise“.
- Tab-Leisten, die seitlich scrollen (die des Chat-Menüs, die Tabs zu den Blöcken eines Panels, Setup, Status), folgen
  der Maus: Das Mausrad schiebt sie seitwärts, mit gedrückter Maustaste lassen sie sich ziehen; das Loslassen nach dem
  Ziehen öffnet keinen Tab. Die Block-Tabs eines Panels springen nicht mehr bei jedem Neuzeichnen zum markierten zurück.
- Bot-Seite, Block „Skills & Commands“: Jede Karte, die sich löschen lässt, hat einen eigenen Papierkorb (mit Maus beim
  Darüberfahren), ein Skill oder Command geht also, ohne erst seine Seite zu öffnen; vorher kommt die Rückfrage wie beim
  Löschen auf der Seite.
- Scheitert eine Nachricht, weil die Claude-Anmeldung auf dem Rechner abgelaufen ist, steht direkt unter dem Fehler
  „Neu anmelden“: Die Anmeldung von Anthropic öffnet sich dort wie in den ersten Schritten (das Ergebnis kommt als
  Hinweis), auf einem Server im Container zeigt der Chat die Schritte für dessen Terminal (`HistoryEntry.signIn`). Bis
  zu einer Anmeldung oder einer Nachricht, die wieder klappt, meldet der Rechner Claude als abgemeldet
  (`setup_status.claudeExpired`): Die Einstellungen zeigen in der Zeile von Claude „Anmeldung abgelaufen“, mit „Neu
  anmelden“ dort und im Dialog der Engine. Bisher stand dort „bereit“, weil die gespeicherte Anmeldung gültig aussah.
- Ein groß gezeigtes Bild oder Video hat oben eine Knopfleiste wie der Kopf der Dateiseite: seinen Namen, Kopieren (ein
  Bild als PNG), Teilen (wo das Gerät ein Teilen-Menü hat), Herunterladen und Schließen. Die Ansicht eines
  Markdown-Anhangs hat Kopieren, Teilen und Herunterladen als dieselben runden Knöpfe statt des Knopfs „Speichern“.
- Dateiseite: Der Name der Datei steht groß im Kopf, ihr Ordner klein darunter. Neue Knöpfe neben „Herunterladen“:
  den Inhalt kopieren, die Datei teilen (wo das Gerät ein Teilen-Menü hat) und sie im Explorer oder Finder ihres
  Rechners zeigen (Linux: ihren Ordner im Dateimanager). Das Menü des Tabs einer Datei bietet dasselbe.
- README: drei neue Abschnitte. „Kostenkontrolle“ sammelt, was den Verbrauch der Bots begrenzt und zeigt (Abo-Fenster,
  Tagesdeckel für den API-Schlüssel, Budgets der Missionen, Nutzung je Bot, Modellvorschläge). „Für Agenturen: ein
  abgeschlossener Bereich je Kunde“ nennt die drei Wege, Kunden auseinanderzuhalten (ein Konto, ein Relay, der eigene
  Computer des Kunden). „Kurz gefragt“ unter Lizenz beantwortet die üblichen Fragen zur AGPL.
- Gruppen wie in WhatsApp: Aus „Teamchat“ wird überall wieder „Gruppe“ („Neue Gruppe“, „Gruppenname“, „Teilnehmer“).
  Die Teilnehmer stehen nach den Bereichen der Chatliste, mit Avatar, Name und Fachgebiet. Das Häkchen eines Bereichs
  wählt alle seine Bots und zeigt einen Strich, solange nur ein Teil gewählt ist, wie der Agentenfilter der Tasks. Die
  Reihenfolge des Ankreuzens bleibt, der erste ist mit „antwortet ohne @“ markiert. „Mit KI erstellen“ macht ein
  Gruppenbild mit dem Bildmodell: ein Symbolbild aus Gruppenname und Fachgebieten der Teilnehmer, ohne Personen
  (`SuggestionRequest.group`, optional; ältere Backends machen ein Porträt).
- Claude mit Abo auf einem Server, auch vom Handy oder iPad aus: Die ersten Schritte und Setup › KI-Anbieter zeigen drei
  Schritte für ein Terminal des Containers (Terminal in Coolify, `docker compose exec`) statt des Knopfs, der den
  Browser des Servers öffnete, den die Prüfung von claude.ai abweist. Der neue Befehl `openfolk-login` im Image
  (`local/src/claude-login-cli.ts`) startet `claude auth login` als Benutzer `node` und sagt in der Sprache der App, was
  zu tun ist; man meldet sich bei Anthropic an und kopiert den Code zurück in die CLI, OpenFolk sieht ihn nie
  (`setup_status.claudeLogin`).
- Ein Bot ohne eigenes Bild ist jetzt eine Person statt des Agenten aus dem Logo: Frau oder Mann nach dem Vornamen,
  einer von fünf Hauttönen und braune oder blonde Haare, fest je Bot; Hut und Kleidung seiner Rolle in der Bot-Farbe,
  in einem Kreis in zartem Ton dieser Farbe, immer mit Brille. „Avatar wählen“ hat die Hauttöne unter den Farben und
  jedes Outfit als Frau und als Mann (32); ein gewählter wird als PNG gespeichert.
- Setup › KI-Anbieter › Claude Code zeigt das Konto, mit dem das Abo angemeldet ist (`setup_status.claudeEmail`), und
  „Mit anderem Konto anmelden“, die Anmeldung von Anthropic auf diesem Rechner (`claude_sign_in`); ohne Browser oder
  Terminal dort den Befehl `claude auth login`.
- „Nur im eigenen Ordner“ in den Einstellungen eines Bots (`Bot.ownFolderOnly`, `local/src/folder-only.ts`): Lesen,
  Suchen, Schreiben und Pfade in Shell-Befehlen außerhalb seines Ordners werden auf jeder Freigabestufe abgelehnt, etwa
  für einen Bot in einem Obsidian-Vault. Der Projektordner des Bots bei Claude Code (sein Gedächtnis) bleibt
  erreichbar. `set_bot_settings` schaltet es sofort ein und nur mit Karte aus. Kein harter Schutz: Ein eigenes Programm
  des Bots und Lesebefehle von Codex, die niemanden fragen, kommen daran vorbei.
- Verschieben zwischen den beiden Tresoren im Reiter „Tresor“ neben einem Chat: Eine Variable der Ordner-.env wird
  ein Eintrag im globalen Tresor für die Bots dieses Ordners, ein globaler Eintrag wandert mit allen Feldern in die .env
  (`vault_move`); vorher eine Rückfrage, der Wert geht auf dem Rechner von der Datei in den Tresor, nie durch die App.
  Abgelehnt bei reservierten Namen, einem Namen, den die .env schon hat, und Einträgen aus einem Passwortmanager.
- Passwortmanager hinter dem Tresor (Setup › Tresor › Passwortmanager): Ein Feld eines Tresoreintrags kann statt seines
  Werts einen Verweis halten, `op://Tresor/Eintrag/Feld` (1Password), `bws://<ID des Secrets>` (Bitwarden Secrets
  Manager) oder `keepass://Gruppe/Eintrag/Attribut` (KeePassXC). Der Wert liegt dann nur im Passwortmanager; jeder
  Rechner holt ihn mit dessen Befehlszeile und seinem eigenen Zugang, wenn ein Bot startet oder sich mit `vault_login`
  anmeldet, hält ihn nur im Arbeitsspeicher und schwärzt ihn in den Chats wie einen eingetippten Wert. Der Block zeigt
  je Rechner, ob die Befehlszeile installiert ist und der Zugang funktioniert; die Seite eines Passwortmanagers nennt
  die Schritte, nimmt den Zugang nur zum Schreiben an (ein Token in der Umgebung des Backends zählt auch) und lässt die
  Leitung aller Bots die Einrichtung im Chat übernehmen. Die Liste des Tresors sagt, welche Einträge aus einem
  Passwortmanager kommen. Live geprüft mit 1Password; Bitwarden und KeePassXC gegen einen Ersatz ihrer Befehlszeilen.
- Rechner lassen sich benennen: Der Name steht als erster Punkt in „Einstellungen dieses Rechners“, und die App zeigt ihn
  überall, wo sie den Rechnernamen in Großbuchstaben zeigte, auf allen Geräten des Kontos (gemeinsame Einstellung
  `machineLabels`). Er ist nur ein Anzeigename: Am Relay, bei Bots, Chats und beim Wecken behält der Rechner seinen
  Namen. Ein leeres Feld kehrt zum Rechnernamen zurück.

### Geändert
- Ein Computer, der sich unter dem Namen eines schon verbundenen Rechners anmeldet (eine mit `MACHINE_NAME` kopierte
  `.env`), sieht nicht mehr nur schlafend aus: Das Backend schickt seinen eigenen Computernamen mit (`X-Host`), das Relay
  nennt ihn der App (`agents.clashes`), und Setup › Rechner sowie die Statusseite sagen, welcher Computer es ist und welche
  Zeile weg muss; die Push-Warnung sagt es auch, jetzt auch hinter demselben Router. Sein eigenes Log sagt dasselbe.
- Fehlt das Claude Code von OpenFolk auf einem Rechner (npm hat das optionale Paket weggelassen), heißt es „Auf … fehlt
  Claude Code“ mit dem Befehl (`npm install --include=optional`, in der Desktop-App: neu installieren) statt „Neu
  anmelden“, dessen Knopf nicht helfen konnte; das Backend merkt die Installation von selbst.
- Der aus dem Computernamen genommene Name eines Rechners steht im Datenordner (`machine-name.json`), nicht mehr in der
  `.env`, und reist mit einer kopierten `.env` nicht mehr mit; ein Name, den das Backend in die `.env` geschrieben hatte,
  zieht beim nächsten Start dorthin um.
- Links in Nachrichten zeigen beim Darüberfahren ihre volle Adresse, der Browser-Link nennt, wessen Browser er öffnet
  (#114). Ein Rechtsklick auf einen Link bietet „Link kopieren“ für genau diesen, darunter „Links kopieren“ für alle
  (#119).
- Die Zeit einer Nachricht sagt „heute 09:05“ für heute und sonst das Datum, mit Jahr, wenn es ein anderes ist; ihr
  Tooltip nennt Wochentag und volles Datum (#116).
- Ein hoher Dialog über den Einstellungen behält beim Scrollen Titel und X oben, am PC (#110).
- „Ohne Bereich“ in der Chatliste hat ein Menü: Es kann seine Bots wie jeder Bereich an ihrem Platz halten,
  gespeichert in den Einstellungen des Kontos (`SharedSettings.restStay`) (#113).
- Die Agenten-Ansicht lässt einen Bereich weg, dessen Bots alle in einer laufenden Mission sind, statt eines leeren
  Kastens (#107).
- „Neu anmelden“ / „Claude anmelden“ auf einem Rechner ohne eigenen Desktop (Backend in Sitzung 0): Das Terminal, das
  sich öffnet, startet gleich die Anmeldung beim Abo (`claude auth login --claudeai`), und der Browser öffnet sich; kein
  `/login` mehr in Claude Code.
- Frage eines Bots: Enter im Feld einer eigenen Antwort geht zur nächsten Frage weiter und schickt nach der letzten
  die Antworten ab, wie „Antworten“.
- Desktop-App: OpenCode steckt nicht mehr im Installer (etwa 80 MB weniger Download, 200 MB weniger auf der Platte).
  Es wird geladen, wenn es gebraucht wird, wie Codex und Copilot: im Einrichtungsfenster durch „Kostenlose Modelle,
  weiter“ mit Fortschritt, sonst vom Backend, sobald OpenCode eingeschaltet oder ein Langdock-Schlüssel hinterlegt
  ist; das Setup zeigt bis dahin „wird auf den Rechner geladen …“.
- Setup hat sieben Reiter statt fünfzehn: KI (Agenten, Schlüssel, Verbrauch), Stimme, Bots (für alle Bots, Git,
  Missionen, Registrierungsprofil, Hosting), Zugänge (Tresor, Geräte, Konten), Rechner, App (Darstellung,
  Tastenkürzel, Benachrichtigungen, Datenschutz) und Über. Jede Gruppe hat eine eigene Überschrift; Suche und Palette
  finden Gruppen und Blöcke. Alles zur Stimme steht jetzt an einer Stelle (Vorlesen, Diktat, Sprachdialog, Sprache,
  Fachbegriffe, ein Knopf zur Spracherkennung je Rechner), die Push-Vorschau bei den Benachrichtigungen, Auto-Pull und
  Webhook in einem Block „Git“. Selten Geändertes ist unter „Mehr“ eingeklappt: Job-Warteschlange und Pausen-Hinweis,
  in den Einstellungen eines Rechners die Connectoren von claude.ai und die Übergabe an IDE oder Terminal; die Zeiten
  fürs Herunterfahren unter „Zeiten“.
- Die Git-Anmeldung für Pushes kommt aus dem Tresor: `GIT_PUSH_HOST`, `GIT_PUSH_USER` und `GIT_PUSH_TOKEN` (ein
  Eintrag oder drei) richten für die Bots, die sie bekommen, die Anmeldung von git ein, bei jeder Engine, und auch das
  Klonen eines neuen Bot-Repos nutzt sie; „Offene Änderungen“ warnt nicht mehr für einen Host, den der Tresor des Bots
  abdeckt. Die Felder „Pushen mit git“ sind aus den Einstellungen des Rechners raus; eine dort früher gespeicherte
  Anmeldung gilt weiter, wird dort genannt und lässt sich entfernen.
- Chatliste: Die Zeile eines weiteren Chats hat beim Mouseover keine Knöpfe mehr (schließen, gelesen/ungelesen); ihr
  Menü per Rechtsklick oder langem Drücken hat sie, jetzt auch mit „Als gelesen/ungelesen markieren“. Wischen nach
  rechts setzt auf Touch-Geräten die Markierung oder nimmt sie weg statt gelesen/ungelesen; nach links schließt
  weiterhin einen weiteren Chat.
- Die Fehlermeldung einer abgelaufenen Claude-Anmeldung sagt es in einfachen Worten, ohne Befehle: „Neu anmelden“
  direkt darunter erledigt den Rest.
- Bot-Seite, Block „Routinen“: eine Sortierung (nächster Lauf, zuletzt gelaufen, Name; auf dem Gerät gemerkt) und eine
  Lupe mit Suche über Name, Anweisung und Zeitplan im Blockkopf, wie beim Wissen, ab zwei Routinen. Eine, die auf
  Freigabe wartet, bleibt oben.
- Die Chats eines Bots stehen wieder auf seiner Seite, als Block „Chats“ im Stil des Wissens: Sortierung (zuletzt
  aktiv, Name, zuletzt angelegt) und Lupe mit Suche im Blockkopf, jeder Chat eine Karte mit Chips für seinen Zustand
  (läuft, wartet, ungelesen, markiert, geschlossen), darunter „Neuer Chat“. Der Reiter „Chats“ der Seitenleiste
  entfällt; „Alle“ in der Schnellauswahl öffnet den Block.
- Chatliste: neben „Ungelesen“ ein Filter „Markiert“, beide als zweiteiliger Schalter wie „Bereiche | Chats“; höchstens
  einer ist an, ein zweiter Tipp zeigt wieder alle Chats.
- Der Tooltip des Kontext-Rings sagt, wie lange Claudes Prompt-Cache des Chats noch hält: die verbleibenden Minuten und
  bis wann, oder seit wann er abgelaufen ist (im Abo eine Stunde, mit API-Schlüssel fünf Minuten), beim Zeigen neu
  berechnet.
- Offene Änderungen folgen sofort: Ein Befehl oder Schreibzugriff eines Bots lässt seinen Rechner die Repos binnen
  Sekunden neu ansehen (höchstens alle paar Sekunden, solange er arbeitet), nicht erst nach seiner Antwort oder alle zwei
  Minuten; eine offene Liste der Änderungen eines Bots lädt neu, wenn sie sich geändert haben.
- Geteilte Ansicht: Sie zeigt nur die Chats eines Bots, und jeder Tab steht entweder in der linken oder in der rechten
  Leiste, nie in beiden. Eine neue Teilung beginnt mit allen Tabs links und dem abgetrennten rechts; ein in die andere
  Leiste gezogener Tab (auch der Hauptchat) wandert dorthin und öffnet sich. Wird der letzte Tab einer Seite
  hinübergezogen, endet die Teilung; ein Chat eines anderen Bots, eine Gruppe oder eine Person aus der Liste beendet sie
  ebenfalls.
- Bot-Seite: Die Konnektoren (MCP-Server) haben einen eigenen Block „Konnektoren“, je eine Karte mit ihrer Herkunft
  (OpenFolk, der Browser des Bots, die .mcp.json des Ordners, Claude Code für diesen Ordner oder für alle, das
  claude.ai-Konto); ein Tippen erklärt die Herkunft. Der Block darüber heißt jetzt „Skills & Commands“. Ein Server des
  Ordners verdeckt einen gleichnamigen aus der Benutzerkonfiguration von Claude Code, wie in Claude Code. Ältere
  Backends schicken nur die Namen: Karten ohne Herkunft.
- Bot-Seite, Blöcke „Wissen“, „Skills & Commands“ und „Konnektoren“: Das Suchfeld steckt hinter einer Lupe im Kopf
  des Blocks; ein Tippen zeigt es und setzt den Cursor hinein, ein zweites Tippen (oder Escape im leeren Feld) blendet es
  aus und beendet die Suche. Die Sortierung des Wissens steht klein im selben Kopf, ohne ihr Label „Sortierung“ (für
  Screenreader bleibt es). Skills und Commands werden auch über ihren Zweck gefunden.
- Claude behält den Systemprompt, den es zu Beginn eines Chats festgehalten hat (`snapshot`), bis zur Komprimierung oder
  einer neuen Session. Eine Änderung an Arbeitsanweisungen, Regeln, Einstellungen oder Wissen zwischen zwei Starts des
  Prozesses lässt nicht mehr den ganzen Verlauf neu in den Cache schreiben (gemessen: 410 statt 28.974 Tokens beim
  Fortsetzen eines Chats von 29.000). Was sich geändert hat, erfährt der Bot einmal vor seiner nächsten Nachricht: die
  neuen Absätze, neue Einträge im Wissens-Index, einen neuen Titel, den Sparmodus (`local/src/prompt-record.ts`). Die
  Zeilen zum Chat stehen zuletzt im Prompt, so teilen sich die Chats eines Bots einen längeren Anfang.
- Nutzung: Cache-Schreiben zählt doppelt statt ein Viertel mehr als Eingabe: Claude Code schreibt den Cache eines Abos
  für eine Stunde, und das kostet das Doppelte. Neue Sessions wiegen in den Anteilen und der Rangfolge dadurch mehr.
- „Leeren“ im Kontext-Menü und seine Erklärung sagen, was das kostet: Die neue Session lädt die Grundlast des Bots
  wieder; das lohnt bei einem großen Chat, nicht bei einem kleinen. Für einen neuen Chat-Tab gilt dasselbe.
- Kleinere Grundlast für Claude-Bots: Eine Session listet nur noch die eigenen Skills des Bots (sein Ordner, die Ordner
  darüber, der Nutzerordner, Plugins), nicht mehr die, die Claude Code mitbringt (code-review, loop, dataviz und
  andere), und nicht die aus dem claude.ai-Konto. Deren Liste ging in jede Anfrage mit, mehrere tausend Tokens je neuer
  Session (gemessen: 41.900 auf 35.100 in einem Ordner mit fünf Befehlen und zwei Plugins). „Alle Skills von Claude
  laden“ auf der Bot-Seite oder `all_skills` bei `set_bot_settings` holt sie für einen Bot zurück, der sie braucht.
  Außerdem bekommen Bots vier Werkzeuge von Claude Code nicht mehr, für die OpenFolk eigene Wege hat (Workflow,
  ReportFindings, ScheduleWakeup, ListAgents): rund 5.300 Tokens weniger je neuer Session; ein Bot kann keinen Workflow
  mehr starten und `/loop` nicht mehr selbst takten.
- Neues Logo: drei schlichte Personen in drei Farben statt des Agenten mit Hut auf Orange. Ohne Kachel, transparent,
  ist es das Logo in der App, Favicon, Tray-Symbol und Symbol der Desktop-App; auf weißer Kachel das PWA-Icon, Icon und Startbild der Apps für iOS und Android und die
  Store-Grafiken. Die Personen der Bots behalten Hut und Brille.
- Am Rechner ohne Touchscreen setzt ein per Klick geöffnetes Panel der Seitenleiste (Symbole im Chatkopf, seine Reiter)
  den Cursor in seine Suche, Tippen sucht sofort; am Handy und Tablet nicht.
- Auf der Bot-Seite scrollen Bild und Name mit; oben bleiben nur Reiter und Suche stehen (samt der Zeile
  „Gespeichert“). Der Block „Regeln“ heißt „Arbeitsanweisungen“ und zeigt als Karten zuerst die eigenen Anweisungen des
  Bots (das frühere Feld „Ton und Arbeitsweise“ im Profil; ein Tipp öffnet ein Feld, das sich selbst speichert und sagt,
  wofür es da ist: nur dieser Bot, immer ganz im Prompt), dann die RULES.md seines Ordners und darüber.
- Namensvorschläge für einen neuen Bot richten sich nach seinem Aufgabenfeld, wenn eines gesetzt ist, und bilden immer
  eine Alliteration (Vorname und Aufgabenfeld mit demselben Anfangsbuchstaben); sie fragen das kleinste, schnellste
  Modell (Claude: Haiku).
- Eine Rückfrage eines Bots (AskUserQuestion), die niemand in 30 Minuten beantwortet, geht nicht mehr zu: Der Bot
  hört auf zu warten und beendet seinen Lauf, die Karte bleibt aber offen und markiert, auch nach dem Neuladen oder
  einem Neustart des Backends (30 Tage lang). Eine Antwort geht dann als neue Nachricht mit Frage und Antwort an den
  Bot, und er macht dort weiter.
- Eine Datei aus dem Ordner eines Bots öffnet sich als Tab in der Tab-Leiste des Bots, nach seinen Chats: Sie steht im
  Chatbereich unter Kopf und Tabs statt der Nachrichten, ein Chat-Tab führt zurück, ihr × schließt sie; mehrere
  Dateien bleiben offen, je Bot auf diesem Gerät. Vorher legte sich eine Datei als eigene Seite über die Chats.
- Die Bot-Seite zeigt Routinen, Skills und Commands, Regeln und Wissen einheitlich als Karten: Name, darunter eine
  Zeile mit höchstens zwei Reihen; ein Tipp öffnet die Seite der Karte (am PC ein Pop-up, am Handy eine Seite mit
  Zurück) mit Details, Aktionen und „Löschen“, dessen Tooltip sagt, was Löschen bedeutet (ein Skill aus einem Ordner
  darüber fehlt dann allen Bots, die ihn von dort haben). Routinen klappen nicht mehr in der Liste auf, Skills haben
  keine Knöpfe mehr in ihrer Zeile.
- Ein Bot, der auf dich wartet, hat einen eigenen Rahmen: dicker, mit stehendem Hof, auf den Kacheln und Zeilen der
  Chatliste und in der Team-Übersicht, dort mit der Zahl offener Fragen. Vorher sah er fast aus wie der Ring eines
  arbeitenden Bots.
- Die Zeile „Neue Session: … Tokens Kontext geladen“ nennt den Anteil am Kontextfenster und listet darunter, was
  hineinging: die Teile des Prompts in Zeichen, die MCP-Server, dazu Grundprompt und Werkzeuge der Engine.
- Tasks: Eine Karte in „Prüfen“ sieht aus wie die Karten der anderen Spalten (kein blasses Bild von dir als
  vermutete Zuständigkeit, ihr Hinweis mit einem Punkt wie bei „In Arbeit“), und ihr Detail lässt dort ebenso Titel,
  Text, Priorität, Fälligkeit und Zuständigkeit ändern, auch wenn eine Frage des Bots daran hängt; Frage und Antwort
  stehen unter dem Text.
- Der Reiter „Tresor“ neben einem Chat zeigt zwei Teile: „Ordner-Tresor (.env)“ mit den Variablen des Bot-Ordners und
  „Globaler Tresor“ mit den Einträgen des Konto-Tresors, die dieser Bot nutzen darf (alle Bots, dieser Bot, eine
  Mission, in der er mitarbeitet), jeweils mit „Bearbeiten“; die Suche durchsucht beide. Jede Variable der .env ist eine
  Karte wie ein Eintrag des globalen Tresors (Name, Wert, ein geheimer als Punkte, „Bearbeiten“, Papierkorb);
  „Bearbeiten“ klappt sie auf: Wert, „Speichern“ und „Geheim“ in einer Zeile.
- Entfernt: Setup: der versteckte Schalter für den offiziellen Katalog (versteckt, seit der Weg zu seiner Seite weg ist); die
  Einstellung selbst bleibt an.
- Entfernt: Der Schalter „Jeden Lauf in eigener leerer Sitzung“ im Routinen-Editor: Jede Routine läuft jetzt in einer eigenen
  leeren Sitzung, auch die von vorher, und ihre Antwort erscheint weiter im Hauptchat des Bots. `set_routine` hat kein
  Feld `fresh` mehr, routines.md keine Zeile „Sitzung:“ (eine alte wird übergangen); `routine_save` nimmt das Feld von
  älteren Apps weiter an und übergeht es.
- Entfernt: Der Block „Was der Bot zum Start bekommt“ auf der Bot-Seite; die Grundlast zeigen die Zeile einer neuen Session und
  Setup › Nutzung.
- Entfernt: `E2E_KEY=off`: Die Ende-zu-Ende-Verschlüsselung ist immer an. Ein Backend mit dieser Zeile ignoriert sie, nimmt
  seinen eigenen Schlüssel (oder erzeugt einen) und sagt das in seinem Log; Geräte und weitere Rechner koppeln einmal
  neu. Der Tresor reist dadurch immer verschlüsselt zwischen den Rechnern mit.

### Behoben
- Ein Konto bearbeiten, das auf dem Rechner seines Besitzers eingerichtet ist: Wem es schreiben kann und die Übergabe
  werden gespeichert, auch wenn die Karte eines Bots unvollständig ist (die Bots bleiben dann, wie sie gespeichert
  sind, der Dialog sagt das), „niemand“ als Übergabe und abgewählte Kontakte bleiben beim Neuzeichnen etwa nach „Bot
  entfernen“ erhalten, und eine neue Einrichtung beginnt ohne Bots, bis einer hinzukommt; auch der letzte Bot lässt
  sich entfernen (#109).
- Container: Nach einem Neustart bleibt der Browser der Bots nicht mehr tot. Der Entrypoint räumt Sperre und Socket
  des Xvfb von vorher weg (`/tmp` übersteht einen Neustart), wartet auf den neuen und setzt `DISPLAY` erst, wenn er
  läuft, seine Fehler gehen ins Log; `tini` ist PID 1 und räumt beendete Kindprozesse ab. Ein Browser, der sich beendet,
  bevor er antwortet, scheitert sofort statt nach 20 Sekunden, unter Linux startet er dann ohne Fenster, das Log nennt
  den Grund (`browser: <bot>: could not start: …`), und das Werkzeug des Bots bekommt ihn mit einem 502 statt eines
  leeren 404 (#118).
- Browser-Werkzeuge für einen Bot gewählt, auf dem Rechner aber keine Browser-Automatisierung eingerichtet: Die
  Einstellungen des Bots sagen es und nennen den Rechner, das Log einmal je Bot; der Bot bekommt weiter nur die
  Werkzeuge, die es gibt (#115).
- Desktop-App, Einrichtungsfenster: Eine Anmeldung bei Claude, die der Browser nicht zurückmeldete, blieb unbemerkt
  (ein VPN oder eine Erweiterung schluckt die Rückleitung auf diesen Rechner, die Seite zeigt stattdessen einen
  Code). Das Fenster sieht jetzt selbst nach, ob Claude Code angemeldet ist (`claude auth status`): beim Öffnen,
  sodass ein Rechner mit schon angemeldetem Claude Code sofort als verbunden gilt, und alle paar Sekunden, während
  die Anmeldung läuft, sodass eine Anmeldung im Terminal den Schritt abschließt. Nach einer Minute ohne Antwort
  sagt das Fenster, was zu tun ist.
- Desktop-App: Die Anmeldung bei Codex oder Copilot scheiterte mit „The Codex CLI is not installed: run npm install …“,
  weil der Installer beide weglässt (etwa 600 MB), die Einrichtung sie aber anbot. Die Anmeldung lädt das gewählte
  Programm jetzt zuerst (Codex 170 MB, Copilot 100 MB): die im Lockfile festgelegte Version aus der npm-Registry,
  gegen die Prüfsumme des Lockfiles geprüft, in den Ordner des Benutzers; Einrichtungsfenster und erste Schritte
  zeigen den Fortschritt. War Codex auf dem Rechner schon angemeldet, ist danach kein Code nötig. Nach einem Update
  von OpenFolk holt das Backend die neuere festgelegte Version im Hintergrund. Dasselbe gilt für einen Checkout,
  der mit `npm install --omit=optional` installiert wurde.
- Ein Chat mit einer Person zeigt keine Arbeitszeile eines Bots mehr („Entwirrt … (0 s)“): In einem Bereich geöffnet,
  in dem gerade ein Bot arbeitete, blieb die Zeile stehen und lief weiter, weil der Kopf des Personen-Chats sie nicht
  neu zeichnete.
- Das Mausrad scrollt ein Panel des Chat-Menüs überall, wo die Maus steht: Über einem mit „…“ gekürzten Titel (dem
  Namen einer Karte) tat es nichts, weil jedes Element des Panels die Kette des Mausrads anhielt.
- Nachrichten, die in die laufende Antwort eines Claude-Bots eingehängt waren, gingen verloren, wenn diese Antwort mit
  einem Fehler endete (etwa einer abgelaufenen Anmeldung): Sie kommen jetzt in ihrer Reihenfolge vorn in die
  Warteschlange und werden danach beantwortet.
- Tooltips: Jedes Mouseover erscheint im Design der App. Auf der Team-Karte zeigten die Kreise der Bots den grauen
  Tooltip des Browsers (ein leerer Titel ihres Status-Rings verdeckte ihren eigenen), ebenso die Linien der Aufträge
  zwischen Bots (ein SVG-Titel); beide nutzen jetzt den Tooltip der App.
- `npm test` aus einer Bot-Sitzung oder einem Terminal der Desktop-App konnte die echte `.env` der Installation
  überschreiben (`RELAY_URL` auf einen Testport, Backend nach dem nächsten Neustart offline): Der Test-Runner gibt
  `OPENFOLK_ENV_FILE`, `DATA_DIR`, `RELAY_URL`, `RELAY_PORT`, `AGENT_TOKEN` und `E2E_KEY` nicht mehr weiter, und die
  Tests für Claim und eingebettetes Relay lassen ihre Werkzeuge in eigene Dateien schreiben (#106).
- Konten am Handy: Die Knöpfe einer Kontokarte brechen um, statt über den Rand zu laufen (#111).
- Beim Öffnen des Setups erscheint „Autologin konnte nicht umgeschaltet werden“ nicht mehr für Rechner ohne Autologin:
  Gefragt werden nur Rechner, die Autologin melden, ein später meldender dann, und eine Meldung gibt es nur, wenn ein
  vom Nutzer gestartetes Umschalten scheitert (#112).
- Bots schlafen nicht mehr „auf“ einem Rechner, der an ist: Mit dem eingebetteten Relay (auch „auf diesem Computer“ der
  Desktop-App) nahm das Backend bei jedem Start den Hostnamen, und ein Mac ändert ihn mit dem Netzwerk. Der Name steht
  jetzt ab dem ersten Start fest in der `.env` (`MACHINE_NAME`), und Bots dieses Rechners unter einem früheren Namen
  ziehen zu ihm um, solange kein anderer Rechner das Relay teilt (nicht mit `RELAY_LISTEN`).
- Eine von außen getauschte Claude-Anmeldung (Terminal, ein Skript, das die Anmeldedateien austauscht) ließ die
  laufenden Sitzungen beim alten Konto, und deren Token-Erneuerung konnte die alte Anmeldung zurückschreiben. Das
  Backend prüft das Konto jetzt alle 2 Minuten und startet die Sitzungen bei einem Wechsel neu.

## [1.4.0] - 2026-12-14

### Neu
- Zweige per Knopf (`Bot.branches`, Schalter „GIT Branches aktivieren“ in den Bot-Einstellungen und `set_bot_settings`
  `branches`): „Offene Änderungen“ bietet einen eigenen Zweig (`<person>/<thema>` vom frischen Hauptzweig, offene
  Änderungen kommen mit, ohne den Hauptzweig zu verfolgen), den Stand vom Hauptzweig, das Zusammenführen (Hauptzweig
  vorher aktualisiert, `--no-ff`, gepusht, Zweig hier und auf dem Server gelöscht), zurück zum Hauptzweig und
  Verwerfen; Frame `git_branch`, `git.ts branchAction`. Ein Merge, den Git nicht allein schafft, wird zurückgenommen und
  bietet dem Bot den Auftrag im Eingabekasten an; gesperrt, solange ein Bot im Ordner arbeitet. Eigene Befehle
  `git switch/checkout/merge/rebase/branch -D` eines solchen Bots fragen auf jeder Stufe (`policy.ts branchAsk`, auch
  im Claude-Hook). `GitRepo` trägt `main`, `behindMain`, `aheadMain` und `people` (Autoren auf dem Hauptzweig in zwei
  Wochen); ein Repo mit zwei Personen zeigt den Hinweis auf einen eigenen Zweig.
- Chats markieren wie im Mailprogramm: „Markieren“ / „Markierung entfernen“ im Menü der Liste und des Reiters, eine
  rote Fahne in der Zeile und ein Block „Markiert“ in der Liste unter den laufenden und ungelesenen Chats (ein Bot zählt
  als markiert, wenn einer seiner Chats es ist); ein markierter Chat bleibt sichtbar in einem zugeklappten Bereich,
  zwischen zugeklappten Unterhaltungen und beim Filter „nur ungelesene“. Die Markierung reist mit dem Gelesen-Stand (`SeenEntry.flagged`) auf
  jedes Gerät und jeden Rechner und bleibt stehen, wenn der Chat gelesen wird.
- Browser-Extension für Chrome und Edge (`extension/`, Plan `2026-12-12-browser-extension.md`): die ganze Web-App in
  der Seitenleiste (`platformKind` `extension`, mitgeliefert wie bei den Handy-Apps; das Relay nimmt Herkünfte
  `chrome-extension://` an), „An OpenFolk senden“ im Kontextmenü einer Seite, einer Auswahl, eines Links oder Bildes und
  „Diese Seite anhängen“ neben dem Eingabefeld. Berechtigungen `sidePanel`, `activeTab`, `contextMenus`, `storage`,
  `scripting`, keine Host-Berechtigungen. `node extension/scripts/build.mjs [--zip]` baut sie.
- Ein Bot darf im eigenen Chrome des Nutzers arbeiten (`Bot.userChrome`, `Bot.userChromeSites`): Der Werkzeug-Server
  `user-chrome` (Chrome DevTools MCP mit `--autoConnect`, löst sich nach fünf Minuten ohne Werkzeug) dockt an, solange
  unter `chrome://inspect/#remote-debugging` Remote-Debugging an ist; der Rechner meldet den Schalter
  (`machine_capabilities.userChrome`, Anfrage `user_chrome_check`), die Seitenleiste zeigt ihn und öffnet Chromes
  Seite. Zahlungs- und Bankseiten sind in jeder Stufe gesperrt, jede Website außerhalb der Liste des Bots fragt
  (`policy.ts userChromeCheck`). Nachrichten aus der Seitenleiste nennen den aktiven Tab (`send.tab`).
- „Mit Tresor anmelden“ (`local/src/user-chrome.ts`): Auf einer Seite mit genau der Herkunft eines Tresor-Eintrags
  tippt das Backend Benutzername und Passwort über die lokale Debugging-Verbindung ins Anmeldeformular, aus der
  Seitenleiste (Frame `vault_login`, Admins) und als Werkzeug `vault_login` der Bots (eigener Browser oder Chrome des
  Nutzers). Die Werte erreichen nie einen Frame, die Extension, das Relay oder den Bot.
- Claudes Hilfsagenten melden Fortschritt: etwa alle 30 Sekunden ein Satz, was ein Unteragent gerade tut, in der Zeile
  des Aufrufs, der ihn gestartet hat (neuer Frame `tool_progress`, `ToolCall.progress`), oder in der Statuszeile einer
  Hintergrundaufgabe (`BackgroundTask.summary`); `agentProgressSummaries` des Agent SDK, auf dem Cache des Unteragenten.
- „Dateien auf Stand davor“ im Menü einer eigenen Nachricht in einem Claude-Chat: Eine Vorschau nennt Dateien und
  Zeilen, dann gehen die Dateien, die die Bearbeitungs-Werkzeuge des Bots seitdem geändert haben, zurück
  (`enableFileCheckpointing` und `rewindFiles`; Frames `rewind_files` und `rewind_result`). Die uuid einer Nachricht an
  die CLI folgt jetzt aus Chat und Verlaufseintrag (`turnUuid`), es geht also für Nachrichten ab dieser Version; ohne
  laufenden Prozess setzt ein kurzer die Sitzung dafür fort, während der Bot arbeitet, wird es abgelehnt.
- „Details“ im Menü des Kontext-Rings (Claude): der Kontext des laufenden Prozesses nach Kategorien
  (`getContextUsage`) und seine MCP-Server mit Zustand und Gewicht; einen für diesen Chat abschalten, bis er neu
  beginnt (`toggleMcpServer`, beim nächsten Prozess des Chats wieder angewandt), oder einen fehlgeschlagenen neu
  verbinden (Frames `context_detail`, `mcp_toggle`, `mcp_reconnect`).
- Die empfohlene Regel „Aufwand für die Umsetzung mit KI schätzen“ (`aiEffort`) bringt jetzt Faustregeln mit: etwa
  30–90 Minuten Bot-Zeit für ein geplantes Feature über mehrere Module, 5–20 Minuten für ein Teilstück, was die Dauer
  bestimmt, getrennt genannt (Entscheidungen, Deploys und Reviews, Abnahme am Gerät), die klassische Schätzung zum
  Vergleich, wo es hilft.
- Bots ändern die Einstellungen eines Bots mit dem neuen Werkzeug `set_bot_settings`: ihre eigenen oder die eines Bots,
  dem sie Aufträge geben dürfen, auf demselben Rechner (nie einen Bot aus der Einrichtung eines Admins, nie in einem
  Chat mit einer Person). Name, Fachgebiet, Rolle, Website, Modell, Denkaufwand, Sparmodus, Browser-Werkzeuge, Stimme,
  Favorit und Stummschalten gelten sofort; Freigabestufe, dauerhaft erlaubte Werkzeuge (nur entfernen), wem er Aufträge
  geben darf, Übergabe-Kontakt, Ordner und Arbeitsanweisungen, die andere ersetzen, erst nach „Übernehmen“ auf einer
  Karte. Gespeichert über dieselben Frames wie aus der App. `get_settings` zeigt die eigenen Bot-Einstellungen und mit
  `bot` die eines anderen; `set_settings` nimmt auch `terminalCommandsByBot` (Karte).
- Sprachnachrichten und Diktat wandelt ein Rechner des Kontos um, dessen Spracherkennung auf einer Grafikkarte läuft,
  solange er wach ist: Der Rechner des Bots schickt ihm die Aufnahme über das Relay und bekommt den Text zurück, und
  wandelt selbst um, wenn es keinen gibt oder es nicht klappt. Standardmäßig an, je Rechner abschaltbar unter Setup ›
  Rechner › Sprachnachrichten („Auf einem Rechner mit Grafikkarte erkennen“); ein Rechner meldet sein Gerät in
  `VoiceSetup.device` und den anderen (Peer-Daten `voice_gpu`, `voice_transcribe`, `voice_text`), und das Mikrofon
  eines Bots, dessen Rechner keine Spracherkennung hat, geht, solange so ein Rechner wach ist (#96).
- Missionen: Auf der Webseite eines Kontos, das das Team selbst angelegt hat (`vault_store` mit der neuen `url` des
  Anbieters), arbeitet jedes Teammitglied in seinem OpenFolk-Browser ohne Freigabekarten: Anmelden, Einstellungen,
  Schlüssel, Limits, auch außerhalb einer Aufgabe und bei pausierter Mission, vermerkt im Protokoll der Mission und
  im Chat. Bestellen, Abos, Kassen und Kartendaten behalten die Karte, ebenso Konten, die der Nutzer angehängt hat.
- Setup › Bots › „Empfohlene Regeln von OpenFolk“: Arbeitsweisen, die jeder Bot des Kontos im Systemprompt bekommt,
  je Regel ein Schalter, Standard an: Erledigtes auch in anderen Aufgaben der tasks.md abhaken, vor dem Bauen
  nachsehen, ob es das schon gibt, auf andere Chats im selben Ordner achten, Aufwand für die Umsetzung mit KI
  schätzen. Eigene RULES.md und Arbeitsanweisungen gehen vor; Bots schalten sie mit set_settings (`rulesOff`).
- Die Leitung aller Bots richtet OpenFolk gründlicher ein: Nach der Erfahrung mit KI und KI-Agenten fragt sie, ob sie
  bei der Einrichtung helfen soll; bei Ja geht sie Ziel, Ordnerstruktur unter dem Ordner für Bots, vorhandene Bots und
  ein kleines Startteam durch. Unter Setup › Bots › Leitung aller Bots stehen „Chat öffnen“ und „Einrichtung
  starten“, das diese Einrichtung jederzeit neu anstößt (Admins).
- Mit der Maus zeigt das „+“ über dem Chat eines Bots beim Darüberfahren darunter seine zuletzt geschlossenen Chats:
  Ein Klick holt einen zurück, „Alle Chats …“ öffnet die Übersicht. Ein Klick auf „+“ selbst startet weiterhin sofort
  einen neuen Chat.
- Bot-Browser, leichter zu bedienen, vor allem auf Handy und Tablet:
  - Was im Feld unter der Seite getippt wird, geht sofort Zeichen für Zeichen in die Seite (auch ein „@“ mit Option,
    Diktat und Autofill), statt erst nach Enter; Rückwärts-Löschen und die Pfeiltasten im leeren Feld wirken auf der
    Seite. Nach einem Klick in ein Feld der Seite, das Text nimmt, ist das Feld darunter markiert (bei einem Passwort
    sagt es das). Auf iPhone und iPad öffnet ein Tipp auf ein Feld der Seite sofort die Tastatur: Der Rechner meldet
    laufend, wo die Felder der Seite liegen, so bekommt das Feld darunter den Fokus noch im Tipp selbst, wie iOS es
    verlangt; ein Tipp daneben schließt die Tastatur.
  - „Einfügen“ setzt die Zwischenablage in die Seite, „Kopieren“ legt den auf der Seite markierten Text in die
    Zwischenablage (etwa einen Code von der Seite).
  - „Fertig“ unten sagt dem Bot im Chat, aus dem der Browser kam, dass erledigt ist, worauf er gewartet hat (eine
    Anmeldung, ein Code), statt es im Chat zu schreiben.
  - Eine Prüfung, ob ein Mensch da ist (Cloudflare Turnstile, hCaptcha, reCAPTCHA), zeigt über der Seite einen
    Hinweis: Ein ferngesteuerter Browser fällt dabei vor allem auf einem Server oft durch, und was dann zu tun ist. Die
    Prüfung wird nur erkannt, nie umgangen.
  - Wie in einem eigenen Browser: Doppel- und Dreifachklick (oder -tipp) markieren ein Wort oder eine Zeile; der
    Mauszeiger nimmt die Form der Seite an (Hand über Links, Textcursor); das Bild wird schärfer, solange die
    Verbindung mithält, und gröber, wenn sie nachhinkt.
  - Ein Datei-Feld der Seite fragt hier nach der Datei: „Datei wählen“ nimmt sie von diesem Gerät (bis 20 MB, mehrere,
    wo die Seite mehrere nimmt) und setzt sie auf dem Rechner des Bots in das Feld.
  - Downloads des Bot-Browsers landen in seinem Profilordner (`downloads`, ab dem nächsten Start des Browsers) und
    erscheinen, solange die Ansicht offen ist, als Knöpfe unter der Seite, die die Datei auf dieses Gerät laden.
  Neue Eingabe `copy`, Frames `browser_view_focus` und `browser_view_copied`, optional `challenge` in
  `browser_view_state`; Mauseingabe mit `clicks`, Eingabe `files`, Frames `browser_view_fields`,
  `browser_view_cursor`, `browser_view_chooser` und `browser_view_download`.
- Werkzeug `message_person` für jede Engine: Ein Bot schreibt einer anderen Person des Kontos (etwa einem Kollegen, der
  mit denselben Bots arbeitet) in den Chat des Nutzers mit ihr, gekennzeichnet mit dem Namen des Bots, z. B. einen
  Projektstand statt einer Mail. Den vollen Text gibt der Nutzer vorher auf einer Karte frei, unabhängig von der
  Freigabestufe; die Antwort geht an den Nutzer, nicht an den Bot. Ohne Person listet das Werkzeug, wer erreichbar ist;
  es gibt es nur, wenn das Konto jemanden hat.
- Die anonyme Zählung der Desktop-App unterscheidet neue von wiederkehrenden Installationen: Die erste gezählte
  Update-Prüfung eines Profils sendet `X-OpenFolk-New: 1`, jede gezählte Prüfung die Woche dieser ersten Zählung
  (`X-OpenFolk-Since`). So zeigt openfolk.app neue Installationen pro Tag und wie viele einer Woche noch genutzt werden.
  Weiterhin nur Tagessummen, keine Kennung; „Datenschutz“ in den Einstellungen schaltet es wie bisher ab.

### Sicherheit
- Ein Bot bekommt die eigenen Geheimnisse des Rechners nicht mehr: Seine Engine, die Befehle, die er ausführt, das
  Terminal und die Übergabe an die IDE starten ohne die Anmeldung des Backends am Relay, das Passwort und den zweiten
  Faktor des Relays, den Ende-zu-Ende-Schlüssel, Einmal-Codes und den Push-Schlüssel. Wer sie las, konnte sich als der
  Rechner anmelden oder jeden Chat lesen. Der Tresor des Bots und die `.env` seines Ordners erreichen ihn wie bisher;
  ein Bot, der im OpenFolk-Ordner selbst arbeitet, bekommt diese Geheimnisse auch nicht mehr aus dessen `.env`, die
  zugleich die des Backends ist.
- Der Name einer Routine in `routines.md` behält keine Kommentarzeichen mehr: Verschachtelte `<!--` in ihrer
  Überschrift fallen ebenfalls weg (Code-Scanning).

### Geändert
- Panel „Chats“: Ein aufgeklappter geschlossener Chat oder eine Sitzung am Rechner hat unten „Weitermachen“ mit
  Beschriftung, direkt vor „Endgültig löschen“; es tut dasselbe wie das Symbol „Übernehmen“ in der Zeile.
- Lange Listen auf der Bot-Seite verkürzt wie im Setup: Routinen und Skills zeigen ab fünf Einträgen die ersten drei
  und „Weitere zeigen“; das Wissen verkürzt jede Gruppe (eigenes, Ordner, alle Bots) für sich, der Knopf am Ende der
  Gruppe. Eine Suche zeigt alle Treffer, eine geöffnete Routine (etwa eine, die auf Freigabe wartet) wird nie
  eingeklappt, die Seite eines anderen Bots beginnt wieder verkürzt.
- Freigaben im Reiter „Tasks“ statt Abzeichen und Benachrichtigungen: Ein Block „Freigaben“ oben im Reiter zeigt die
  Freigaben der Missionen und der Bots, die in ihrem Chat warten, jede mit „Erlauben“ und „Ablehnen“ direkt dort, und
  die Repos, die ein Rechner nicht aktualisieren konnte; alles zählt ins Abzeichen von „Tasks“. Das Abzeichen auf
  „Setup“ und der Block „Benachrichtigungen“ auf der Status-Seite sind weg; Missions-Freigabe, Rechner wach und Abo-Limit
  legen keinen Eintrag in `notifications.json` mehr an (der Push bleibt), nur ein hängendes Repo.
- Setup › KI-Dienste zeigt jeden Coding-Agenten und jeden Anbieter für Bilder und Stimme mit seinem Logo, wie der
  Tresor bei seinen Logins; der Tresor steht jetzt direkt hinter den KI-Diensten.
- „Für dich zu tun“ begrenzt die offenen Punkte nicht mehr: Ein Bot kann so viele auf die Liste setzen, wie er braucht
  (bisher höchstens 10 je Bot und 50 je Konto).
- Die Chatliste zeigt den Kontextanteil eines Bots schon ab 60 %, in Gelb, und ab 80 % wie bisher in Rot, mit den
  Zahlen im Tooltip; kein Ring um den Avatar, die Liste bleibt ruhig (#91).

### Behoben
- Der Kontext-Ring sinkt gleich nach dem Zusammenfassen (`/compact` oder automatisch), nicht erst mit der nächsten Antwort.
- Das Linux-AppImage startet ohne `libfuse2`, das Ubuntu ab 22.04 nicht mehr mitinstalliert: Es wird mit der
  statischen AppImage-Laufzeit gebaut. Bisher startete es dort gar nicht, ohne jede Meldung. CI startet jetzt das
  AppImage und das .deb-Paket selbst auf einem normalen Ubuntu, nicht nur den entpackten Ordner.
- Bot-Browser: Ein Zeichen, das mit Option (Mac, iPad-Tastatur) oder AltGr (Windows, Linux) getippt wird, etwa „@“ auf
  deutscher Tastatur, kommt wieder auf der Seite an. Es ging als Taste mit Alt hinaus, die die Seite für ein Kürzel hielt;
  so ließ sich bei der Claude-Anmeldung kein „@“ eingeben.

## [1.3.0] - 2026-12-10

### Neu
- Aufträge zwischen Bots, geprüft: Ein Auftrag an einen beschäftigten Bot auf einem anderen Rechner landet jetzt auch
  dort in einem eigenen Chat (sein Rechner entscheidet beim Eintreffen), nicht immer in der Warteschlange des
  Hauptchats; ein zweiter Auftrag, während der Hauptchat gerade startet (erst pullt), gilt nicht mehr als frei; ein
  Chat für einen Auftrag übernimmt Sparmodus und Denkaufwand des Hauptchats und wird nach dem Ergebnis von selbst
  archiviert, außer der Nutzer hat darin geschrieben.
- Mit einem Abo (Claude, Codex) zeigt die Nutzung den Anteil am Wochenkontingent statt Dollar zu API-Preisen: auf
  Ergebnis-Karten, bei Routinenläufen, bei den teuersten Aufträgen, je Bot in der Nutzungsübersicht („Diese Woche rund
  12 % des Claude-Wochenkontingents“), in `get_usage` und im Wochenbericht. Die Engines melden nur, wie voll das
  Fenster ist; das Backend verteilt den Stand nach Gewicht auf die Aufträge dieses Rechners, sodass die Anteile der
  Bots zusammen den gemeldeten Stand ergeben; Arbeit im Terminal zählt mit hinein. Mit API-Schlüssel bleiben Dollar.
- Commands auf der Seite des Bots: „Skills, Commands & Konnektoren“ listet neben den Skills die Slash-Commands von
  Claude Code (`.claude/commands` des Ordners, der Ordner darüber, des Benutzers und der Plugins). Ein Play-Knopf führt
  einen Skill oder Command in einem neuen Chat mit dem Bot aus (Claude bekommt `/name`, Codex einen Satz mit dem
  Skill); der Papierkorb löscht auch Commands.
- Sparmodus je Chat, für alle Engines: ein Knopf neben „Plan“ in der Modellwahl. Eingeschaltet bekommt der Bot Regeln,
  die Tokens sparen (Dateien gezielt lesen, breite Suchen an einen Unteragenten mit kleinem Modell geben, Ausgaben von
  Befehlen begrenzen, nichts zweimal lesen, knapp berichten, bei einem neuen Thema einen neuen Chat vorschlagen), und
  läuft mit niedrigem Denkaufwand, wenn im Chat keiner gewählt ist. Eine neue Sitzung hat die Regeln im Systemprompt;
  ein Umschalten mittendrin erreicht den Bot einmal mit der nächsten Nachricht. Der Modell-Knopf sagt „Sparmodus“.
- Werkzeug `get_usage` für alle Engines: Ein Bot liest seinen eigenen Token-Verbrauch eines Monats (Summen, Auslöser,
  Routinen, Chats, Modelle, Grundlast, teuerste Turns, Fenster des Claude-Abos) und mit `week`, was in den letzten 7
  Tagen gegenüber den 4 Wochen davor auffällt. Alle Bots nur, wenn sein Nutzer Admin ist. Zahlen und Namen, keine
  Chat-Inhalte.
- Wochenbericht zum Token-Verbrauch: „Wochenbericht einrichten“ in der Nutzungsübersicht öffnet den Routinen-Editor
  ausgefüllt für den gewählten Bot (montags 8 Uhr, leere Sitzung, kleines Modell). Seine eingebaute Vorprüfung
  `openfolk:usage-week` startet in einer ruhigen Woche kein Modell; sonst bekommt der Bot die Befunde und nennt
  höchstens fünf Punkte mit je einem Vorschlag.
- Kleinere Grundlast bei Claude: Die Werkzeuge, die ein Bot selten braucht (Einstellungen, Routinen, Tresor, eigene
  Einrichtung, 20 Stück), reisen nicht mehr mit jeder Anfrage mit; Claude lädt ihre Beschreibung bei Bedarf über
  seine Werkzeugsuche nach. Gemessen an einer frischen Session: rund 7.800 Tokens weniger je Anfrage. Die täglichen
  Werkzeuge (Aufträge, Dateien, Wissen, Verlauf, Ergebnis-Karte) und die der Missionen sind wie bisher sofort da; die
  anderen Engines bleiben unverändert.
- Eine neue Session zeigt, wie viel Kontext sie geladen hat: nach ihrer ersten Anfrage eine kleine Zeile im Chat,
  „Neue Session: 24.500 Tokens Kontext geladen“ (Systemprompt, Werkzeuge, CLAUDE.md, Wissen und die erste Nachricht),
  mit „Kontext optimieren“, das die Grundlast des Bots unter Setup › Nutzung mit offener Aufschlüsselung öffnet.
  Nicht für den eigenen Lauf einer Routine und nicht in Gruppen. Neues Feld `baseLoad` an einem Ereignis.
- Ein langer Chat nach einer Pause bietet das Komprimieren schon beim Öffnen an: Ist der Kontext eines Claude-Chats
  groß (ab 100k Tokens, einstellbar unter Setup › Bots, „Nie“ schaltet es ab; kein Anteil am Fenster) und sein Cache abgelaufen (im Abo nach einer Stunde, mit API-Schlüssel
  nach fünf Minuten), zeigt eine Zeile über dem Eingabefeld „Jetzt komprimieren“, „Kontext leeren“ (neue Session, mit „Rückgängig“ im Chat) oder „Nicht nötig“, bevor man
  tippt; eine währenddessen getippte Nachricht kommt danach. Senden hält nie auf: Ohne Antwort geht die Nachricht so
  raus, und die Zeile verschwindet, sobald der Chat weitergeht: getippt, gesprochen oder von einem anderen Gerät
  gesendet. Neue Konto-Einstellung `pauseHintTokens`.
- „Neue Sitzung mit Übergabe“ im Menü des Kontext-Rings, für alle Engines: Der Bot schreibt sich eine kurze Übergabe,
  die Sitzung endet, und die nächste Nachricht beginnt eine neue mit der Übergabe vorweg statt mit dem ganzen Chat.
- Denkaufwand je Chat: Ein Knopf links neben „Plan“ in der Modellwahl wählt eine Stufe des Modells des Chats (Claude niedrig bis
  maximal, Codex so, wie seine Modelle sie nennen). „Standard“ nennt die Stufe, die wirklich läuft: aus Claudes
  Einstellungen (`/effort` im Terminal, `effortLevel`, `modelSettings`, begrenzt durch `maxEffortLevel`) oder aus
  `model_reasoning_effort` von Codex, sonst die des Modells, wie die Engine sie gemeldet hat. Eine gewählte Stufe
  steht am Modell-Knopf.
- Routinen in eigener leerer Sitzung: Jeder Lauf einer neuen Routine beginnt ohne den Verlauf des Hauptchats, eine
  tägliche Prüfung schleppt so kein langes Gespräch mehr mit; ihre Nachrichten erscheinen weiter im Hauptchat.
  Schalter im Routinen-Editor, `fresh` bei `set_routine` und „Sitzung: leer / Hauptchat“ in `routines.md`; Routinen
  von vorher bleiben im Hauptchat.
- Standardmodell einer Engine im Setup: Die Einstellungen von Claude und Codex unter „Coding Agents“ haben
  „Standardmodell“; die Wahl steht danach in den Einstellungen der Engine selbst (`settings.json` von Claude,
  `config.toml` von Codex), sodass neue Chats auf „Standard“ und eine Terminal-Sitzung auf dem Rechner damit starten.
  Eine Änderung von Hand dort zeigt die App nach spätestens 30 Sekunden. Claude bietet nur Namen ohne Version an
  (Opus, Sonnet …), die nach einem Update das neueste Modell nehmen; steht keins in den Einstellungen, zeigt das Feld
  das Modell, das Claude Code nimmt. Codex behält „Wie Codex (jetzt …)“. Daneben „Standard-Denkaufwand“
  (`effortLevel` in Claudes Einstellungen, `model_reasoning_effort` in Codex' config.toml); der erste Eintrag nennt
  die Stufe, die ohne Angabe läuft, etwa „Wie Claude Code (mittel)“.
- Aufträge können auf einen beschäftigten Bot warten: Mit „Aufträge an einen beschäftigten Bot in seinem Hauptchat
  warten lassen“ im Setup (anfangs aus) wartet ein Auftrag von Bot zu Bot im Hauptchat des Ziel-Bots und läuft dort
  mit seinem Vorwissen, statt in einem neuen Chat ohne Vorwissen zu beginnen.
- Release Notes, die man gern liest: die Highlights einer Version als kurze Karten, die vollständigen Notes darunter
  eingeklappt, und der Aufruf, in die Community zu kommen, OpenFolk weiterzuempfehlen oder auf GitHub einen Stern zu
  geben, samt Autor, der unten im Pop-up stehen bleibt. Eine unauffällige Auswahl neben dem Titel holt eine frühere Version und
  zeigt deren Notes stattdessen; der Abschnitt mit den früheren Versionen darunter entfällt. Die Desktop-App zeigt sie
  beim ersten Start nach einem Update von selbst, einmal je Version.
- Nutzung aufgeschlüsselt: Die Nutzung im Setup hat eine Monatswahl und je Bot eine aufklappbare Aufschlüsselung
  nach Auslöser (Nachrichten im Chat, Routinen, Aufträge anderer Bots, Missionen, Weiter nach dem Limit), je
  Routine und je Chat, die Eingabe getrennt nach neu, aus dem Cache und in den Cache geschrieben. Darunter die
  teuersten Aufträge des Monats über alle Bots; Tippen öffnet die Antwort im Chat. Gezählt von den Backends ab
  jetzt, so wie die Engines es melden.
- Grundlast je Bot: Die Aufschlüsselung der Nutzung zeigt, was ein Bot in jeden Auftrag mitnimmt, bevor er etwas
  tut, gemessen als Kontext der ersten Anfrage eines neuen Chats (Claude und Codex), und die Teile seines
  Systemprompts in Zeichen (OpenFolk, Hausregeln, Arbeitsanweisungen, Wissens-Index, CLAUDE.md und Regeln des
  Ordners, Claudes MEMORY.md) mit seinen MCP-Servern.
- Leichterer Wissens-Index: Der Systemprompt nennt höchstens 25 Fakten je Bereich (bisher 60), Vorlieben und
  Arbeitsweisen des Nutzers immer, die übrigen danach, wie oft und wie zuletzt die Bots sie gelesen haben, in den
  letzten 14 Tagen geänderte zuerst; Beschreibungen werden bei 140 Zeichen gekürzt. Der Rest ist einen
  `read_knowledge`-Aufruf entfernt.
- Browser-Werkzeuge je Bot: Auf der Seite des Bots gibt „Browser-Werkzeuge“ ihm die seines Rechners, nur Playwright
  oder keine (sein Browser in der App bleibt). Die Nutzung zählt die Aufrufe je MCP-Server und schlägt vor, sie
  abzuschalten, wenn ein Bot im Monat keines benutzt hat, oder nur Playwright zu behalten.
- Routinen als Datei: Die Routinen der Bots eines Ordners stehen auch in der `routines.md` dieses Ordners und
  werden in beide Richtungen abgeglichen (Name, Bot, Zeitplan, Auslöser, Modell, aktiv, Wecken, Webhook,
  Vorprüfung, Anweisung; Läufe und Webhook-Schlüssel bleiben im Backend). Eine neue Routine oder eine neue
  Vorprüfung aus der Datei läuft erst nach „Freigeben“ auf der Seite des Bots.
- Das Abo-Limit als Auslöser: Ein Chat, dessen Auftrag am Claude- oder Codex-Limit abbrach, macht nach dem Reset von
  selbst weiter („Nicht weitermachen“ an der Zeile im Chat), und Routinen können starten, wenn das Limit erreicht
  oder zurückgesetzt ist (Routinen-Editor, `set_routine`, `routines.md`).
- Die Favoriten oben in der Chatliste zeigen unter dem Namen das Aufgabenfeld des Bots (gekürzt, ganz beim Überfahren).
- „Gespeichert“ direkt am Feld: Nach einer Änderung in den Einstellungen oder den Einstellungen eines Bots zeigt
  ein grüner Haken mit „Gespeichert“ zwei Sekunden lang neben der Beschriftung des Felds, dass sie gespeichert ist
  (eine Meldung unten nur noch, wo kein Feld geändert wurde).
- Die Bot-Seite zeigt neben den Skills seine Konnektoren: die von OpenFolk, den Browser, die seines Ordners und der
  Benutzer-Einstellungen von Claude Code und, wenn eingeschaltet, die claude.ai-Konnektoren.
- Skills auf der Bot-Seite je eine Zeile wie die Routinen, mit ihrer Herkunft: Ordner des Bots, ein Überordner (mit
  Namen), die Benutzer-Skills der Engine (Claude oder Codex) oder ein Plugin.
- Das Wissen auf der Bot-Seite ist eine Liste, gruppiert danach, wer es sieht („Nur dieser Bot“, „Alle Bots in diesem
  Ordner“, Teamchat, „Alle Bots“), ohne die Reiter und Art-Chips; ein neuer Fakt fragt, wer ihn sehen soll. Ein neuer,
  zugeklappter Block „Was der Bot zum Start bekommt“ zeigt die Texte eines Sitzungsstarts: den Teil von OpenFolk (Rolle,
  Hausregeln, Arbeitsanweisungen, Wissensliste), die CLAUDE.md-Dateien und Regeln, bei Claude dazu MEMORY.md (neuer
  Frame `bot_prompt`).
  Ein Papierkorb an der Zeile löscht einen Skill nach Rückfrage (Admins; nicht bei Plugins; bei einem geteilten mit dem
  Hinweis, dass er auch den anderen Bots fehlt).
- Die aufklappbare „CLAUDE.md des Ordners“ ist von der Bot-Seite verschwunden.
- Eine auf „Läuft noch: …“ gekürzte Hintergrundaufgabe zeigt beim Überfahren ihren ganzen Text (Liste, Chat-Kopf,
  Statuszeile); ein Tipp auf die Statuszeile zeigt ihn dort, ein zweiter kürzt wieder.
- Das Bild eines Bots kommt auf drei Wegen: „Bild hochladen“, „Avatar wählen“ (der Agent des Logos in jedem Outfit und
  jeder Bot-Farbe, vorn „Automatisch“) und „Mit KI erstellen“ (ein Foto vom Bildmodell). Die gezeichneten Porträts und
  der Zeichen-Baukasten sind weg; ohne Schlüssel eines Bildmodells zeigt „Mit KI erstellen“ (und `make_avatar`) auf Setup
  › KI-Dienste, statt zu zeichnen.
- Eine Suche oben auf der Bot-Seite (findet Blöcke, Felder, Angaben und Routinen wie die Suche im Setup) und im Panel
  „Tasks“ (filtert die Tasks beim Tippen). Setup im Chat-Menü hat denselben Kopf und dasselbe Suchfeld wie die anderen
  Panels.
- „Neu“ in der Chatliste ist nicht mehr unten festgehalten, es kommt erst nach dem letzten Chat.
- „Einstellungen“ heißt jetzt „Setup“ (Knopf unten und Seite, Symbol Zahnrad) und öffnet sich auch als Reiter im
  Chat-Menü rechts neben „Bot“, dort ganz im Panel mit der Suche fest oben. Die Suche im Setup ist wie im Chat hinter
  einer Lupe. Unterseiten öffnen als Pop-up aus einer Zeile mit Zusammenfassung: Coding-Agenten (wie die anderen
  KI-Dienste), Einstellungen eines Rechners, Zwei-Faktor, Relay übernehmen, Tastenkürzel, Registrierungsprofil und das
  eigene Profil einer Mission. Mehr Tooltips statt Hilfstext: ein ⓘ an den Überschriften und vielen Feldern des Setups,
  die Rechner-Einstellungen ganz ohne offenen Hilfstext (Statuszeilen wie „Nicht eingerichtet“ kurz, die Erklärung im ⓘ). Lange Listen im Setup (Rechner, Coding-Agenten,
  API-Schlüssel, Geräte, Verbrauch, Hosting, Tresor, Konten) zeigen ab fünf Einträgen die ersten drei und „Weitere
  zeigen“. Das ⓘ gibt es jetzt auch auf Handy und Tablet: Tippen zeigt die Erklärung, das nächste Tippen schließt sie;
  mit der Maus bleibt es beim Darüberfahren. Auch im Bot-Editor und bei Routinen sind die letzten offenen Erklärtexte
  ins ⓘ gewandert. Die Info-Spalte neben dem Setup ist weg; ihre Erklärungen der Blöcke stehen jetzt im ⓘ der
  Überschriften.
- Teilen wie in VS Code: „Rechts teilen“ im Menü eines Chat-Tabs stellt den Chat in eine zweite Spalte daneben, jede
  mit eigener Tab-Reihe; „Auf die andere Seite“ und „Teilung schließen“ im selben Menü, dazu ein X links neben der
  Suche im Kopf jeder Spalte. „Zum Hauptchat“ ist aus dem Tab-Menü entfallen.
- Claude-Bots wissen, womit sie angemeldet sind (Abo des Rechners samt Ordner, API-Schlüssel, Langdock oder eigene
  Anmeldung des Kontos): Nach einer Abmeldung gefragt, sagen sie, dass sie niemanden abmelden, und verweisen auf
  Setup › KI-Anbieter, statt Ursachen zu raten.
- Die gespeicherten Befehle im Terminal gelten jetzt je Bot: jeder Bot (und damit sein Ordner) hat eigene Chips. Die
  bisher für alle Bots gespeicherten sind die Startliste eines Bots, bis er selbst einen speichert oder entfernt.
- Desktop-App: „Neues Fenster“ öffnet ein weiteres vollständiges OpenFolk-Fenster, angemeldet wie das erste. Im Menü
  „Datei“ (Strg+Alt+N, am Mac im Menü „Fenster“), im Tray-Menü, per Rechtsklick auf das App-Symbol in der Taskleiste
  (Windows) oder im Dock (macOS) und im Menü des Logos oben links. Dort steht unter einem Strich auch das Update der
  App: „Nach Updates suchen“ oder, sobald eine Version geladen ist, „Neu starten und auf <Version> aktualisieren“.
- Einen Chat wieder mit einem Klick in die IDE: „Diesen Chat in <IDE> öffnen“ im Menü des Chat-Tabs und im Menü
  der Liste. Nur wo am Rechner des Chats eine IDE eingerichtet ist und der Chat mit Claude läuft; mit Rückfrage wie bisher.
- Die Reihenfolge der Chat-Tabs eines Bots ist auf jedem Gerät dieselbe: Auf einem Gerät gezogen, merkt sie sich der
  Bot auf seinem Rechner (neuer Frame `tab_order`, optionales Feld `tabOrder` eines Bots), und sie kommt mit in den
  Browser, die Desktop-App und aufs Handy. Eine vorher auf einem Gerät gezogene Reihenfolge bleibt bis zum ersten Ziehen.
- Ein Chat-Tab wird in seinem Menü (Rechtsklick, langes Drücken) als gelesen oder ungelesen markiert statt über einen
  Punkt, der beim Überfahren erschien; der Punkt am Tab sagt nur noch „arbeitet“, „wartet“ oder „ungelesen“. Ein
  Doppelklick auf den Tab einer Unterhaltung benennt sie direkt dort um, jetzt auch im Browser mit der Maus, nicht nur
  in der Desktop-App.
- Langdock als Engine: die Modelle eines Langdock-Arbeitsbereichs über dessen API, mit einem Schlüssel in den
  Einstellungen des Rechners (KI-Anbieter, Langdock), den der Rechner vor dem Speichern bei Langdock prüft.
  Claude-Modelle laufen auf Claude Code mit Langdocks Adresse, die anderen (GPT, Gemini …) auf OpenCode mit Langdock als
  einzigem Anbieter; über das Model Gateway, wo der Arbeitsbereich es hat, sonst über die klassische API (dann nur die
  Modelle von Anthropic und OpenAI). EU-Region.
- Ein Bot kann selbst in die Einstellungen eintragen, was er eingerichtet hat: `set_settings` nimmt jetzt jede
  Einstellung des Kontos, des Rechners, auf dem er läuft, und das Relay (übernehmen mit dem Setup-Code, verlassen,
  buchen), `get_settings` zeigt sie. Harmloses speichert er sofort; Freigabestufen, Push-Vorschau, Git-Abgleich,
  Anmeldungen, Engines, Herunterfahren, Ordner, Schlüssel und das Relay zeigen erst eine Karte mit „Übernehmen“ und
  „Nicht jetzt“. Schlüssel kommen aus dem Tresor des Bots oder einer Datei in seinem Ordner, nie als Wert.
- In der Desktop-App öffnet „Auswählen …“ für einen Ordner auf dem Computer, auf dem die App läuft (Ordner eines Bots,
  Ordner für Bots, Wissensordner), den Ordnerdialog des Systems, beginnend beim bisher gesetzten Ordner. Der eigene
  Ordnerwähler der App bleibt für den Browser, das Handy und Ordner auf einem anderen Rechner.
- Eine Suche oben im Setup: Sie findet die Blöcke, Felder, Schalter und Rechner-Abschnitte der Seite, auch
  über die Wörter ihrer Hinweise, nennt zu jedem Treffer den Block, und ein Tipp (oder Enter) scrollt dorthin, klappt
  einen zugeklappten Abschnitt unterwegs auf und hebt die Stelle kurz hervor.
- Planmodus je Chat für Bots mit Claude: ein Knopf oben in der Modellwahl; solange er an ist, sagt der Knopf am
  Eingabefeld „Opus · Plan“, der Bot liest und plant nur, und sein Plan kommt als Karte „Diesen Plan umsetzen?“,
  unabhängig von seiner Freigabestufe. Bestätigen beendet den Planmodus und der Bot setzt den Plan um; Ablehnen mit
  Begründung lässt ihn weiter planen (neuer Frame `plan_mode`, optionales Feld `plan` eines Bots und einer
  Unterhaltung). Andere Engines haben keinen Planmodus.
- Aufgeräumtere Seiten mit der Maus: Erklärende Hinweise unter Überschriften und Feldern klappen in ein kleines „i“
  dahinter, dessen Tooltip den Hinweistext zeigt; Symbolknöpfe ohne Text zeigen ihre Beschriftung als Tooltip. Handys
  und Tablets behalten die Hinweise als Text. Statuszeilen und Warnungen bleiben überall sichtbar.
- Große Downloads zeigen, wie weit sie sind: Eine Datei vom Rechner kommt in Stücken zu 1 MiB (optionales Feld `parts`
  von `file_get`, neuer Frame `file_part`), und ein Panel oben zeigt Namen, Anteil in Prozent und die bisherigen
  Megabytes, für jede Datei, die die App holt (Download, Video, Bild). Ältere Backends und Apps schicken und nehmen
  die Datei weiter in einem Frame.
- Die Chatliste zeigt, was wartet: Eine unbeantwortete Nachricht einer Person bekommt die Sanduhr und die Farbe von
  „wartet auf dich“; ein Chat, dessen Bot einem anderen Bot einen Auftrag gegeben hat und auf die Antwort wartet,
  sagt leise „wartet auf <Name>“. Ein Chip mit Sanduhr im Kopf der Liste zählt die Chats, die auf dich warten
  (Freigaben, Fragen, unbeantwortete Personen), auch auf dem Handy, und öffnet den ältesten davon.
- Freigabekarten warnen in einer Zeile vor der Art des Risikos: „Nicht rückgängig zu machen“ (Löschen, Zurücksetzen,
  Force-Push, Tabellen löschen), „Verlässt diesen Rechner“ (Push, Veröffentlichen, Deploy, ssh, fremdes MCP-Werkzeug)
  oder „Ändert Anmeldung oder Sicherheit“ (Rechte, geplante Aufgaben, Geheimnis-Dateien) (`approvalRisk` in
  `local/src/policy.ts`, optionales Feld `risk` einer Freigabe). Eine abgelaufene Karte eines fremden MCP-Werkzeugs
  behält „Beim nächsten Mal immer erlauben“ für das Werkzeug oder seinen ganzen Server.
- Will ein Bot eine schon vorhandene Arbeitsanweisung ersetzen (`set_profile` mit `tone`), zeigt er zuerst eine
  Vorschlagskarte mit dem neuen Text, „Jetzt nicht“ oder „Übernehmen“, unabhängig von seiner Freigabestufe; die erste
  Einrichtung und die übrigen Felder speichern wie bisher sofort. OpenFolks eigene Karten bieten kein „Immer erlauben“ mehr.
- Akzentfarbe je Bot: eine Linie in seiner Farbe an seinen Antworten und Freigabekarten, aus seinem Bild oder der Farbe
  seiner Figur; je Gerät unter Setup › Darstellung, standardmäßig an (`webapp/js/bot-accent.js`).
- Mission Control: Karte und Seite einer Mission zeigen den nächsten geplanten Zyklus in der Zeit dieses Geräts,
  daneben Zeit und Zeitzone des Rechners, wo sie abweichen („Di. 10:00 (09:00 UTC)“); die Seite nennt den Zeitplan in
  Worten neben dem Cron-Text und sagt, dass er in der Ortszeit des Rechners der Mission läuft, mit dessen Zeitzone,
  ebenso der Hinweis im Formular. Zeitzone und nächsten Zyklus schickt nur der Rechner der Mission (neue optionale
  Felder `timeZone` und `nextCycle` in `Mission`, nie gespeichert), die Liste eines anderen Rechners behält sie (#97).

### Geändert
- Denkaufwand ohne „Standard“: Die Auswahl im Chat und der Standard-Denkaufwand in den KI-Coding-Einstellungen
  markieren die Stufe, die wirklich läuft (aus den Einstellungen der Engine oder vom Modell). Ein Tipp auf diese Stufe
  im Chat nimmt seine eigene wieder weg; „Standard“ bleibt nur, wo der Rechner die Stufe nicht kennt.
- Die Einstellungen des Bots zeigen die Regeln (RULES.md) im Block „Arbeitsweise“ statt in einem eigenen Block.
- Die Seite des Bots hat kein „In eigenen Chat verschieben“ mehr; das Menü der Bot-Zeile in der Chatliste behält es.
- Die Seite eines Bots ist dieselbe, egal aus welchem seiner Chats man sie öffnet: dieselben Einträge wie aus dem
  Hauptchat. „Chat löschen“ für einen weiteren Chat steht jetzt im Menü seines Tabs (Rechtsklick oder langes Drücken),
  neben „Chat schließen“.
- Von einem Bot (`create_bot`), einer Mission oder bei der Einrichtung angelegte Bots bekommen die Freigabestufe für
  neue Bots, auch „nie fragen“; bisher bekamen sie dann „bei riskanten Aktionen“. Selbst wählen kann ein Bot „nie
  fragen“ weiterhin nicht.
- „Als Paket schreiben“ ist aus den Menüs der Bot-Zeile und der Bot-Seite verschwunden. Die Einstellungen des Bots
  zeigen an seiner Stelle „Im Agent-Marktplatz anbieten“, ausgegraut und als „Demnächst“ markiert; auf Zuruf schreibt
  sich ein Bot weiterhin selbst als Paket.
- Das Menü einer Bot-Zeile in der Chatliste hat kein „Bot bearbeiten“ mehr: „Info, Routinen“ öffnet dieselbe Seite
  samt Einstellungen.
- Das Wissen eines Ordners steht jetzt immer in AGENTS.md: Der erste Fakt legt eine AGENTS.md an, wenn der Ordner
  keine hat, und seine CLAUDE.md verweist darauf (eine neue mit `@AGENTS.md`, eine eigene bekommt einen markierten
  Block, sofern sie AGENTS.md nicht schon nennt). Ein bisheriger Verweis in CLAUDE.md zieht um; mit dem letzten Fakt
  geht nur wieder heraus, was OpenFolk geschrieben hat.
- Das Wissen ist wieder ein Block der Bot-Seite, unter den Routinen; das
  Chat-Menü hat keinen Tab „Wissen“ mehr. Der Tab „Bot“ und der Knopf im Chat-Kopf zeigen statt des Zahnrads die
  Agent-Figur.
- Rollenvorschläge für einen neuen Bot überarbeitet: zuerst CEO (statt Chief of Staff), dann Entwicklung, Cloud &
  Hosting, Vertrieb, Support, Buchhaltung, Mail, Social Media, Website & Landingpages, Apps, Recherche, Produkt-Scout und
  Community, jede mit Arbeitsanweisungen, die vor allem Versand und Veröffentlichen nach Freigabe fragen.
- Vorlesen: „Automatisch“ nimmt Gemini, ElevenLabs und Inworld vor OpenAI, dessen Vorlesemodelle am 2027-01-06 ohne
  Nachfolger für einzelne Audiodateien enden; ab dem Tag liest OpenAI nichts mehr und die Wahl „OpenAI“ zählt als
  „Automatisch“ (`OPENAI_SPEECH_END`). Die Auswahl nennt, bis wann es geht.
- Der Reiter „Tasks“ in der Reiterleiste zeigt einen Haken statt der Spalten eines Boards.
- Die Einstellungsseite eines Bots ohne die übrigen Erklärtexte: Die Zeilen zum Ordner, zum aus dem Ordner gelesenen
  Repository (jetzt Mouse-over des Felds) und zur Gerätestimme fallen weg; ein neuer Bot behält sie, und was eine
  Ordnerprüfung findet (Klonen, kein Push-Zugang), steht weiter da.
- Setup am PC: Was daraus aufgeht (KI-Schlüssel, Person, Rechner, Tresor-Eintrag, Hosting hinzufügen, die
  Versionshinweise …), ist wieder ein Dialog darüber mit X, schließt mit Escape oder einem Klick daneben, statt einer
  zweiten Spalte daneben. Auf dem Handy bleibt es eine Seite mit „Zurück“.
- Chatliste: Ein zugeklappter Bereich zeigt neben seiner Zahl, was darin los ist, als einen Punkt, den stärksten
  zuerst (ein Chat wartet auf dich, ein Bot arbeitet, etwas ist ungelesen; vor allem in Bereichen, die ihre Bots
  festhalten). „Ohne Bereich“ klappt wie die anderen Bereiche zu und bleibt eine feste Überschrift, die sich nicht
  ziehen lässt. Der Tooltip von „Neu“ nennt das
  Tastenkürzel für einen neuen Bot (Strg+N oder das eingestellte) (#91).

### Behoben
- Neue Bots eines Missionsteams bekamen seit dem Wegfall der gezeichneten Porträts kein Bild; sie bekommen jetzt das
  automatische Avatar.
- Die Favoritenleiste springt nach dem Seitwärtsscrollen nicht mehr kurz darauf an den Anfang zurück.
- Zwei eingefügte Bilder mit demselben Namen (beide „image.png“) überschreiben sich nicht mehr: Jeder Anhang behält
  seine eigene Datei (#100).
- „Neue Mission“: Die Häkchen für den Tresor und das Registrierungsprofil zeigen wieder ihre Beschriftung (#101).
- Ein Modell, das der Rechner ablehnt (für den Bot nicht gültig), bleibt nicht mehr in der Auswahl stehen: Das alte
  kommt zurück, und der Chat sagt, warum (#103).
- Konto löschen: Seine Zeile zeigt „wird gelöscht …“, bis das Relay es bestätigt; dann verschwinden sie und die
  Anmeldung auf diesem Gerät sofort. „Bearbeiten“ bei einem Konto, das das Relay nicht mehr kennt, bietet das
  Entfernen der Anmeldung an, statt nichts zu tun (#105).
- Der Modell-Knopf nannte ein anderes Modell als das, das lief: Ein Chat auf dem Standard startet ohne Modell, und
  Claude Code nimmt dann das Modell seiner Einstellungen (`/model` in einem Terminal, `ANTHROPIC_MODEL`, die
  `.claude/settings.json` eines Ordners) vor seinem eingebauten Standard, während die App den eingebauten zeigte.
  Der Standard nennt jetzt das Modell dieser Einstellungen, je Rechner und je Bot-Ordner; eine Änderung dort wird
  binnen 30 Sekunden bemerkt, und die Chats auf dem Standard laufen ab ihrer nächsten Nachricht darauf.
- Panels im Chat-Menü: Die Suche steht überall zuerst, wo es eine gibt (bei Dateien und Tresor stand der Pfad darüber),
  und der Inhalt rückt näher an die Tabs.
- Der Cloud-Agent findet seine Hosting-Skills wieder, wenn sein Ordner umgezogen ist oder er auf einem anderen Rechner
  läuft: Jeder Sitzungsstart legt die fehlenden in seinen Ordner (geänderte bleiben), statt dass der Prompt Skills nennt,
  die es dort nicht gibt.
- Rechtsklick-Menü (und langes Drücken) auch bei Chats und Agenten, die die Suche der Chatliste gefunden hat.
- Das Speichern eines Bots in seinem Editor schaltet den Planmodus des Hauptchats nicht mehr ab.
- Mission Control am PC: Übersicht, eine Mission und der Baukasten hatten keinen Pfeil zurück, aus einer Mission ging es
  nicht zurück in die Einstellungen; der Pfeil führt jetzt zur Übersicht und von dort in die Einstellungen, wie auf dem
  Handy.
- `npm run desktop:install` wartete endlos bei „[3/4] Quitting the running app“, solange eine App mit eigenem Profil
  lief (`npm run desktop:fresh`): Ihr `--quit` erreichte nur die App mit dem üblichen Profil. Jetzt geht eines je
  Profil der laufenden Apps hinaus.
- Cursor und die anderen Engines über ACP: Der Kontextring und sein Menü mit „Kontext leeren“ erscheinen auch, wenn
  die Engine keine Token-Zahl meldet (ein leerer Ring mit Strich), und „/“ im Eingabekasten schlägt die Befehle vor,
  die der Agent für seine laufende Sitzung gemeldet hat; ein Befehl als erste Nachricht einer neuen Sitzung bleibt
  vorn, die Anweisungen des Bots folgen ihm (#92).
- Claude: Nach einer neuen Anmeldung starten die Sitzungen der Bots ihren Prozess neu (eine arbeitende nach ihrem
  Auftrag), so sind die Connectors des claude.ai-Kontos ohne Neustart des Backends wieder da. Das geschieht nach einer
  Anmeldung aus der App, wenn der Rechner von „Anmelden“ auf bereit wechselt, und in einer Sitzung, deren Auftrag an
  der abgelaufenen Anmeldung scheiterte (#95).
- Einen Rechner mit einer Einladung oder einem Einrichtungslink anschließen (`npm run join`, die Desktop-App)
  verbraucht den Link nicht mehr auf einem Rechner, der das Ergebnis nicht speichern kann: Das Werkzeug prüft zuerst,
  ob es die `.env` und den Datenordner schreiben kann, und hört sonst vor dem Einlösen auf, mit Hinweis auf
  `OPENFOLK_ENV_FILE` (im Container ist die `.env` oft schreibgeschützt eingebunden). Scheitert das Schreiben, nachdem
  das Relay den Link angenommen hat, landen die Werte in `join.env` im Datenordner, statt verloren zu gehen. Die
  Desktop-App sagt beides in eigenen Worten; `docs/running.md` beschreibt den Container-Fall (#102).
- Ein zum Lesen hochgescrollter Chat springt nicht mehr ans Ende, wenn etwas ankommt: die Antwort eines anderen Bots
  auf einen Auftrag (ein Bot, der Aufträge verteilt, bekommt mehrere hintereinander), eine Nachricht, die der Bot gerade
  gelesen hat und die die Warteschlange verlässt, oder der vom Rechner neu gezeichnete Verlauf (danach fragt eine neue
  Verbindung). Nur die eigene Nachricht und der Pfeil nach unten führen ans Ende; am Ende läuft der Chat wie bisher mit
  (#104).

### Sicherheit
- Anmeldung, Feld „Einladungslink“ und der Scanner auf der Startseite: Ein Link eines anderen Relays öffnet dessen
  Seite neu zusammengesetzt aus der geprüften Adresse und dem Hash, nicht mehr den eingegebenen Text. Ein Text wie
  `javascript:0//#pair=x%0a…` bestand die Prüfung als „https://javascript:0“ und lief als Skript in der Seite des
  Relays (Code-Scanning).
- tasks.md: Titel und Schritte eines Punkts „@du“ verlieren Kommentarzeichen, bis keine mehr übrig sind, auch `--!>`;
  das Entfernen eines Zeichens konnte ein neues zusammensetzen (`<<!--!--`) und den versteckten Teil der Zeile
  zerstören (Code-Scanning).

## [1.2.0] - 2026-12-08

### Neu
- Wissen als Second Brain, nach dem Vorbild von Obsidian: Ein Fakt verweist mit `[[name]]` im Text auf einen anderen
  (nicht in Code), und jeder Fakt weiß, welche Fakten ihn erwähnen (`local/src/knowledge-links.ts`). `read_knowledge`
  nennt sie („Mentioned in“), `remember_fact` sagt dem Bot, wenn ein Verweis ins Leere geht, Umbenennen in der App
  zieht die Verweise mit, und der Systemprompt bittet die Bots, Verweise zu setzen. Das Backend zählt, welcher Bot
  welchen Fakt wann in welchem Chat gelesen hat (`local/src/knowledge-use.ts`, `knowledge-use.json` je Konto, je
  Rechner und nicht abgeglichen, wie die Kosten): `read_knowledge` mit Namen auf jeder Engine, bei Claude auch ein
  `Read` auf die Datei eines Fakts in `knowledge/`; der Index im Prompt zählt nicht. Die Bot-Info trägt beides als
  optionale Felder der Fakten (`links`, `backlinks`, `use`). Das Wissen zieht von der Seite des Bots in einen Reiter
  „Wissen“ im Chat-Menü (`webapp/js/knowledge.js`): Suche über alle Bereiche, die Bereiche als Reiter, die Arten als
  Chips, sortiert nach zuletzt geändert, zuletzt gebraucht, am häufigsten oder nur nie gebraucht; die Seite eines
  Fakts zeigt seine Verweise (ein fehlender öffnet einen neuen Fakt dieses Namens), die Fakten, die ihn erwähnen, und
  wer ihn wann gelesen hat. Auf der Seite des Bots bleibt eine Zeile mit der Anzahl, die den Reiter öffnet.
- Eigene Regeln für jeden Bot, als Dateien deiner Repos: OpenFolk liest `RULES.md` aus dem Ordner eines Bots und aus
  jedem Ordner darüber und setzt sie vollständig in den Systemprompt, die äußerste zuerst und vor die eigenen
  Anweisungen des Bots, für jede Engine (`local/src/rules.ts`; höchstens 8.000 Zeichen je Datei, eine längere wird
  abgeschnitten und der Bot liest den Rest selbst). Gilt keine Datei, steht ein kurzer Block Grundregeln im Prompt
  (Geheimnisse, Senden nach außen, Löschen, unbekannte Skripte). Die Seite des Bots nennt die Dateien, die für ihn
  gelten (`BotInfo.rules`, optional). Die Regeln erreichen eine Session bei ihrem Start. „Regeln anlegen“ auf der
  Seite des Bots schreibt eine erste `RULES.md` aus Vorlagen (Sicherheit, Datenschutz, Außenwirkung,
  KI-Kennzeichnung) in den Ordner des Bots oder, nur für Admins, in einen Ordner darüber (neuer Frame `rules_create`,
  `BotInfo.rulesPlaces`; überschreibt nie); die offenen Sessions darunter starten neu. Ändert, verschiebt oder löscht
  ein Bot eine `RULES.md` (Datei-Werkzeuge und Shell), fragt das auf jeder Freigabestufe nach, auch auf „nie“;
  Claude-Sessions prüfen es zusätzlich im PreToolUse-Hook.
  Den Kopf einer `RULES.md` (Front Matter) setzt OpenFolk durch (`local/src/rules-hard.ts`): `deny_paths` (relativ zur
  Datei oder absolut, `*` und `**`) werden Datei-Werkzeugen, Suchen, die hindurchlaufen, und Shell-Befehlen, die sie
  nennen, auf jeder Stufe verweigert; `always_ask` (Befehlswörter, `/regex/` oder Werkzeugnamen mit `*`) und
  `allowed_hosts` (WebFetch und Download-Werkzeuge: curl, wget, Invoke-WebRequest, scp, ssh …; ein nicht lesbares Ziel
  fragt auch) fragen auf jeder Stufe, auch „nur lesen“. Die Köpfe addieren sich von der äußersten Datei an; die Ziele
  bilden die Schnittmenge, ein Ordner weiter unten verschärft also nur. Claude-Sessions prüfen es in einem
  PreToolUse-Hook, weil Lesezugriffe canUseTool überspringen. Die Seite des Bots zeigt, was gilt
  (`BotInfo.rulesHard`, optional), und bei Codex, dass harmlose Lesebefehle dort ohne Rückfrage laufen.
- Das Wissen aller Bots als Markdown in einem Repo: Die neue Rechner-Einstellung „Ordner für das Wissen aller Bots“
  (`MachineSettings.knowledgeFolder`, nur Hauptkonto, ein vorhandener Ordner innerhalb der erlaubten) legt den
  Bereich „alle“ in das `knowledge/` dieses Ordners samt `INDEX.md`. Er ist eins mit dem eigenen Wissen dieses
  Ordners: Die Bots, die direkt dort arbeiten, sehen ihn einmal, und ein Löschen über einen der beiden Bereiche
  hinterlässt den Grabstein für den Abgleich. Die Backends gleichen ihn weiter ab, Bots außerhalb des Ordners und
  Rechner ohne ihn verlieren nichts. Setzen zieht die Fakten aus dem Datenordner um (der neuere Stand gewinnt),
  Leeren kopiert sie zurück und lässt die Dateien im Repo; jeder Start holt Fakten nach, die inzwischen im
  Datenordner gelandet sind.
- Claude-Anmeldung mit Abo auf einem Server, vom Handy aus: Auf einem Rechner ohne Desktop, der einen Bildschirm hat,
  den niemand sieht (das Backend-Image bringt jetzt Chromium und Xvfb mit, `--build-arg BROWSER=0` lässt sie weg),
  führt „Bei Claude anmelden“ in den ersten Schritten `claude auth login` mit einem Öffner in `BROWSER` aus, der den
  Link an einen eigenen Browser mit Wegwerf-Profil gibt. Die App zeigt ihn als Browser-Ansicht (`claude_sign_in`
  antwortet mit dem neuen Wert `via: 'view'`, `browser_view_open` nimmt die botId `@claude-sign-in`, nur der
  Eigentümer); die Seite von Anthropic meldet an, die CLI nimmt die Weiterleitung auf localhost selbst entgegen, und
  OpenFolk sieht nie einen Code oder ein Token. Browser und Profil enden mit der Anmeldung. Im Container läuft Chrome mit
  `--no-sandbox` und `--disable-dev-shm-usage`.
- Relay buchen: Solange ein Rechner das Relay selbst betreibt, bietet Einstellungen › Geräte und Sicherheit „Relay buchen“ an (9 €
  im Monat inkl. USt. bei openfolk.app, ein bezahltes Angebot der Flowdesk GmbH, nur mit Rechnungsanschrift in der EU),
  mit Links zu Bedingungen, Widerrufsbelehrung und Datenschutz. Die Bezahlseite öffnet sich im Browser, die App wartet, und nach der Zahlung
  richtet der Rechner das Relay selbst ein und zieht um; die Seite folgt mit dem Kopplungslink. Eine unbezahlte
  Bestellung lässt sich abbrechen, das schließt auch ihre Bezahlseite. Neue Frames `relay_order` (`start`, `cancel`) und die
  Felder `relayShop`, `relayShopUrl` und `relayOrder` von `setup_status`. Bei einem dort gebuchten Relay bietet dieselbe
  Stelle „Abo verwalten“ (Kundenportal des Zahlungsanbieters) und „Kündigen“ (Kündigungsformular des Shops, ohne
  Anmeldung), `relayAccount` in `setup_status`; eine Bestellung, die der Shop ablehnt, endet mit seiner Begründung. Das Backend bestellt beim Relay-Shop (`RELAY_SHOP_URL`,
  Standard `https://relay.openfolk.app`, `off` schaltet ab), hält die Bestellung über Neustarts im Datenordner, holt
  nach bezahltem Checkout Adresse und Einrichtungscode mit einem Geheimnis ab, das nur es kennt, und übernimmt das
  Relay; jeder Browser des Hauptkontos bekommt den Kopplungslink dort. Der Einrichtungscode erreicht nie einen Client.
- Nach dem Rückweg von einem gebuchten Relay läuft sein Abo weiter: „Abo verwalten“ und „Vertrag kündigen“ bleiben unter
  Einstellungen › Geräte und Sicherheit, bis „Ausblenden“ (`relayAccountKept` in `setup_status`, `relay_order` mit `forget`).
- Der Browser der Bots als Fenster auf dem Desktop: Ein Backend ohne Desktop (Windows-Aufgabe in Sitzung 0) lässt ihn
  von der Desktop-App in der Sitzung des Nutzers starten (Übergabe-Auftrag, `launchOnDesktop`); die Desktop-App meldet
  sich mit `~/.openfolk/handover/desktop-app.alive`. In der Desktop-App am Rechner des Bots holt „Browser öffnen“ dieses
  Fenster nach vorn (`browser_show`, Antwort `browser_shown`) statt der Ansicht im Chat-Menü, die für alle anderen
  Geräte bleibt. Ein solches Fenster bleibt offen, wenn das Backend endet, und wird nicht als unbenutzt beendet, solange
  es nicht minimiert ist.
- Der Rückweg von einem aus der App übernommenen Relay: „Zurück zum eingebauten Relay“ unter Einstellungen › Geräte und Sicherheit,
  nach einer Rückfrage, die sagt, welche Geräte die Verbindung verlieren; `relay_leave` startet das eingebaute Relay wieder, antwortet
  mit `relay_left` und einem Kopplungslink dort und zieht das Backend zurück (`relayLeave` in `setup_status`). Nur für
  ein aus der App übernommenes Relay (`RELAY_CLAIMED` in der .env, schreibt der Claim), nie für einen Rechner, der dem
  Relay eines anderen beigetreten ist.
- Tresor: Braucht ein Bot einen Zugang, den nur du hast, bereitet er den Eintrag selbst vor (`vault_add` ohne Wert: Name,
  Titel, Bezeichnung, Webseite). Der Tresor zeigt ihn mit „Wert fehlt“, und beim Öffnen ist nur noch der Wert einzutragen;
  der Bot bekommt die Variable, sobald sie einen Wert hat. Bots bitten nicht mehr darum, einen Namen von Hand anzulegen, und fragen nie im Chat nach einem Wert.
- Angefangene, nicht fertige Aufgaben: `- [/]` in der tasks.md (gelesen wird auch `- [~]`) stellt eine Aufgabe im Board unter „In Arbeit“, ohne dass „Umsetzen“ einen Chat gestartet hat. Eine Karte nach „In Arbeit“ ziehen markiert sie so, statt einen Chat zu starten, zurück nach Offen nimmt die Markierung weg, Abhaken macht `- [x]` daraus; das Fenster einer offenen Karte hat „Angefangen“. Bots mit einer tasks.md im Ordner lernen die Markierungen in ihrem Systemprompt.
- Browser-Automatisierung je Rechner: Unter Einstellungen › Rechner › Browser richtet ein Knopf „Browser-Automatisierung
  einrichten“ Playwright MCP und Chrome DevTools MCP per npm im Datenordner ein (kein Eintrag in den Claude-Einstellungen
  mehr nötig). Jeder Bot auf dem Rechner bekommt beide, mit jeder Engine (Claude, Codex, OpenCode, Hermes …), am eigenen
  Browser des Bots, den der Tab „Browser“ zeigt. Die Snapshots von Playwright landen im Datenordner, nicht im Repo des
  Bots. „Aktualisieren“ holt die neuesten Versionen.
- Der Tab „Team“ unten heißt jetzt „Agenten“, mit einer Personengruppe als Symbol, und hat zwei eigene Tabs: „Team“ (die
  Karte wie bisher) und „Marktplatz“. Der Marktplatz, gekennzeichnet mit „Demnächst“: fertige Agenten, dargestellt als Lebenslauf von
  jemandem, der eine Stelle sucht (Foto, Persönliches, Stärken, Werkzeuge, Anschreiben, was er übernimmt und zum Start
  braucht). Eine Vorschau zum Ansehen mit neun Beispiel-Agenten; „Einstellen“ und „Vorstellungsgespräch“ sind noch
  nicht aktiv.
- Die Rechner in den Einstellungen lassen sich am Griff per Ziehen sortieren, mit Maus oder Finger, oder mit den Pfeiltasten auf dem Griff. Die Reihenfolge ist eine gemeinsame Einstellung des Kontos (`machineOrder`) und gilt für jede Liste von Rechnern: Statusseite, Rechnerwahl im Bot-Editor und im Chat, Wecken, Pakete, VS Code und die Meldungen zu Backends.
- Desktop-App: Läuft sie auf einem anderen Rechner als der Bot des offenen Chats, nennt ein Hinweis über dem
  Eingabekasten beide und bietet „Nach <diesem Rechner> holen“ an (oder „Nicht mehr fragen“, je Bot und Rechner). Nur
  ein Hinweis, nie ein Umzug von selbst: zwei offene Apps auf zwei Rechnern würden einen Bot sonst hin- und herschieben.
- Reiter „Browser“ in der Spalte neben dem Chat (nur Admins): der Browser des Bots live von seinem Rechner, zum
  Klicken und Tippen, für eine Anmeldung, einen Zwei-Faktor-Code oder ein Captcha, die der Bot nicht kann, auch vom
  Handy mit einem Feld für dessen Tastatur. Jeder Bot bekommt einen eigenen Browser (Chrome, Edge oder Chromium,
  `BROWSER_PATH`) mit eigenem Profil, gestartet bei Bedarf und beendet, wenn ihn niemand nutzt; das Playwright-MCP
  eines Claude-Bots hängt sich daran (`PLAYWRIGHT_MCP_CDP_ENDPOINT`), der Bot macht also dort weiter, wo der Nutzer
  sich angemeldet hat. Die Bilder laufen wie alles andere als Frames über das Relay, eines nach dem anderen, so schnell
  die App sie nimmt. Ein Schalter in den Einstellungen des Rechners schaltet es ab. Braucht ein Claude-Bot den Nutzer
  dort, schreibt er den Link „Browser öffnen“ (`#browser`), der den Reiter auf seinem Browser öffnet; Freigabe-Karten
  des Browser-Werkzeugs haben „Browser ansehen“. Ein leerer Browser zeigt die Website des Bot-Ordners: das eigene
  Feld „Website im Browser“ (eine Adresse oder ein Ordner bzw. eine HTML-Datei des Ordners; der Bot setzt es auch
  selbst mit `set_profile`), sonst einen aus dem Ordner gestarteten Dev-Server, sonst einen
  vHost des Apache auf dem Rechner, der den Ordner ausliefert, sonst eine gebaute Seite (`dist/`,
  `build/`, `out/`, `public/` … mit `index.html`) auf einem eigenen statischen Server auf 127.0.0.1. Eine geöffnete
  Seite bleibt stehen; der Knopf „Website“ in der Adresszeile holt sie zurück. Neu optional `Bot.website`, `home` in
  „browser_view_state“ und die Navigation `home`.
- Webhooks für Routinen: Eine Routine kann über ihre Adresse `<relay>/hook/<token>` von außen starten (ein POST von
  GitHub, Forgejo, n8n, einem Skript), mit oder ohne Zeitplan. Das Relay kennt nur den Hash des Tokens und gibt nur
  weiter, dass der Webhook aufgerufen wurde; mit „Inhalt weitergeben“ bekommt der Bot den Aufruf (Methode,
  Ereignis-Header, Inhalt bis 64 KB) als Daten von außen, die das Relay dann sieht. Aufrufe lassen sich nur signiert
  annehmen (GitHub, Forgejo, Gitea, GitLab); eine falsche Signatur ist ein fehlgeschlagener Lauf mit Grund. Aufrufe
  während eines Laufs oder innerhalb einer Minute nach dem letzten starten zusammen einen Lauf. Ein ausgeschalteter
  Rechner wird für eine Routine mit „Wecken“ geweckt, und der Aufruf wird übergeben, sobald sein Backend verbunden
  ist. `set_routine` schaltet den Webhook ein und nennt Adresse und Schlüssel, `list_routines` zeigt sie.
- ElevenLabs und Inworld als Stimmen zum Vorlesen: Ihr API-Schlüssel kommt wie der von OpenAI und Gemini in die
  KI-Dienste der Einstellungen, und beide lassen sich als Stimme wählen („Automatisch“ nimmt sie nach OpenAI und
  Gemini). Ein Bot kann bei beiden eine eigene Stimme haben: die 19 „Infinity“-Stimmen von ElevenLabs (seine
  Standardstimmen gibt es nach dem 31.12.2026 nicht mehr), die jede Sprache lesen, und die deutschen und englischen
  Stimmen von Inworld passend zur Sprache der Einstellungen. ElevenLabs liest mit `eleven_multilingual_v2`, Inworld mit
  `inworld-tts-2`; Texte über Inworlds 2000 Zeichen gehen in Stücken.
- Hermes Agent (Nous Research) als fünfte Engine über ACP: Ein Bot oder ein Chat kann mit „Hermes“ oder einem der
  Modelle seines Anbieters laufen. Hermes wird auf dem Rechner installiert (`uv tool install "hermes-agent[acp,mcp]"`)
  und dort mit `hermes setup` eingerichtet (OpenRouter, OpenAI, Gemini, ChatGPT-Abo, Nous Portal …); Schlüssel gibt
  OpenFolk ihm nie. Er bekommt die Werkzeuge der App, setzt seine Sitzungen fort, und seine Freigaben landen immer bei
  den Freigaberegeln des Bots (OpenFolk stellt sie auf „manuell“): Datei-Änderungen und Befehle, die Hermes für
  gefährlich hält, fragen nach, harmlose Befehle laufen. Sein Gedächtnis und die Skills, die er selbst anlegt, bleiben
  in `~/.hermes` auf dem Rechner. Auf Rechnern, die ihre Engine-Auswahl schon gespeichert haben, ist Hermes zunächst aus.
- Tab „Tasks“ anstelle der Glocke: die tasks.md aller Bots als Board mit den Spalten Offen, In Arbeit, Prüfen und
  Erledigt oder als Liste wie im Panel. Eine Karte zeigt die Nummer der Aufgabe, ihre Priorität (aus ihrem Block,
  Kritisch bis Niedrig) und ihre Fälligkeit als Badges. Das Board sortiert nach Priorität, nach Fälligkeit oder wie die
  Datei, jede Spalte kann eigens sortieren; ein Filter zeigt einen einzelnen Bot. Wo eine Karte steht, ergibt sich aus
  ihrem Chat: „Umsetzen“ schiebt sie nach In Arbeit, ein Punkt, den der Bot von dir braucht, oder eine Freigabe nach
  Prüfen. Ziehen einer Karte tut, was ihre Spalte bedeutet (umsetzen, abhaken, wieder öffnen, zurück nach Offen); auf
  dem Handy sind die Spalten Reiter, Prüfen vorn, wenn dort etwas wartet. Oben im Tab stehen die Punkte, die die Bots
  von dir brauchen, sein Badge zählt, was auf dich wartet.
- Aufgaben werden von selbst abgehakt, wenn der Chat, der an ihnen arbeitet, ohne Fehler und ohne offene Punkte für dich
  endet. Ist eine Prüfung wichtig (alles mit Außenwirkung, Änderungen, die der Bot nicht selbst prüfen konnte, eine
  Entscheidung, die er für dich getroffen hat), verlangt der Bot sie mit einem Punkt „Prüfen: …“, und die Aufgabe wartet
  in Prüfen, bis du antwortest. Einstellungen → „Aufgabe abhaken, wenn ihr Chat ohne offene Punkte für dich endet“
  schaltet das ab.
- Fälligkeit in der tasks.md: „📅 2026-12-20“ am Ende der ersten Zeile einer Aufgabe (gelesen werden auch „fällig bis
  20.12.2026“ und „due 2026-12-20“); gesetzt auf der Karte, eingetragen vom Bot. Ein eigenes „!1“ bis „!4“ oder „P1“
  bis „P4“ einer Aufgabe geht vor die Priorität ihres Blocks. Der Bot schreibt in der in OpenFolk eingestellten Sprache
  in die Datei, oder in der Sprache der Datei.
- Die Pläne im Ordner eines Bots (`.claude/plans/`) stehen im Reiter „Tasks“ unter „Pläne“: als fünfte Spalte auf
  dem Board, als Abschnitt in der Liste, die neuesten zuerst. Ein Plan gilt als offen, bis eine „Status:“-Zeile oben
  ihn als erledigt ausweist; „Erledigt“ auf seiner Karte schreibt diese Zeile, „Archiv einbeziehen“ zeigt auch die
  erledigten, ein Tipp öffnet die Datei.
- Eine in der App gelöschte Aufgabe kam zurück: Ihre Zeile in der Übersicht der Datei blieb stehen, und der Bot hielt
  die Aufgabe für verloren und holte sie aus Git zurück. Löschen nimmt jetzt die Übersichtszeile mit, und die Bots
  wissen, dass eine gegenüber Git fehlende Aufgabe absichtlich entfernt wurde.
- „Umsetzen“ auf einer Karte springt direkt in den neuen Chat der Aufgabe, wie „Evaluieren“; das Board behält seine
  Stelle für die Rückkehr.
- Die Auswahl des Boards heißt „Alle Agenten und Personen“ und ist wie die Chatliste gegliedert: jeder Bereich mit
  seinen Agenten und Personen, dann die ohne Bereich, dann du und die übrigen Personen.
- Die Auswahl des Boards nimmt mehrere auf einmal: Ein Kästchen vor jedem Agenten und jeder Person nimmt sie dazu, das
  Kästchen eines Bereichs wählt alle seine Agenten und Personen; ein Tipp auf die Zeile zeigt weiter nur diese.
- Die Aufgaben im Panel eines Bots enden mit einem Block „Pläne“: die offenen Pläne seines Ordners, die neuesten oben;
  ein Tipp öffnet den Plan.
- „Evaluieren“ auch auf Karten in Arbeit und in Prüfung: Der Chat, der die Aufgabe umsetzt, sagt, wo sie steht, was
  fehlt und wie er weitermachen würde, ohne etwas zu ändern; das Ende dieser Antwort hakt die Aufgabe nicht ab.
- Die Ergebnis-Karte zeigt die ganze Antwort des Bots gleich darunter, ohne „Ganze Antwort“ aufzuklappen.
- Breiter als ein Handy bleibt das Board stehen, und jede Spalte scrollt für sich; beim Neuzeichnen bleibt jede Spalte
  an ihrer Stelle.
- „Evaluieren“ nimmt eine optionale Nachricht mit („Vor allem die Kosten“), damit der Bot gezielt bewertet, was du
  wissen willst; Enter im Feld startet die Bewertung.
- Auf dem Handy schließt ein Wisch nach rechts die Seite einer Aufgabe, und das Board behält Spalte und Stelle, wenn du
  aus der Aufgabe oder aus einem Chat zurückkommst.
- Erledigte Aufgaben ziehen aus: Eine abgehakte Aufgabe bekommt den Tag („✅ 2026-12-06“), und nach 14 Tagen
  verschiebt das Backend sie samt ihren Zeilen in eine tasks-done.md neben der tasks.md, ein Block je Monat, der neueste
  oben, damit die tasks.md kurz bleibt und ein Bot beim Lesen keine Geschichte mitliest. „Archiv einbeziehen“ auf dem
  Board nimmt diese Aufgaben unter Erledigt und in die Suche auf, nur zum Lesen. Eine erledigte Karte zeigt den Tag, an
  dem sie abgehakt wurde. Auf jeder Karte steht der Bot jetzt unten mit Avatar, Name und Rolle.
- Karten lassen sich Personen zuordnen: „👤 Sven“ (oder „👤 Sven, Anna“) am Ende der ersten Zeile einer Aufgabe,
  gewählt unter „Zuständig“ im Fenster der Karte aus dir und den Personen des Kontos; der Bot schreibt es ein. Die Karte
  zeigt ihre Avatare; eine Karte in Prüfen ohne Zuordnung zeigt blass deinen, ohne ihn einzutragen. Der Agenten-Filter
  führt die Personen unter den Agenten und zeigt die Karten einer Person über alle Agenten; die Suche findet sie beim
  Namen. Die Personen selbst sehen davon noch nichts.
- „Evaluieren“ neben „Umsetzen“: Der Chat der Aufgabe öffnet sich, und der Bot erklärt und bewertet sie (Vorgehen,
  Aufwand, Risiken, offene Fragen), ohne etwas zu ändern; dort kannst du nachfragen. Die Karte bleibt in Offen, bis
  „Umsetzen“ die Arbeit im selben Chat startet, mit dem, was dort besprochen wurde.
- Das Board folgt der tasks.md sofort, auch wenn sie sich außerhalb von OpenFolk ändert (von Hand bearbeitet, git pull):
  Der Rechner des Bots beobachtet den Ordner, solange eine App dessen Aufgaben ansieht.

### Geändert
- Git-Pull, öfter und nützlicher: Ein Repo wird auch über offene Änderungen hinweg vorgespult, solange die neuen Commits andere Dateien betreffen (bisher blockierte jede offene Änderung); vor einem Auftrag eines Bots wird sein Repo aktualisiert (höchstens alle drei Minuten, der Chat sagt, wenn Commits kamen); ein Repo, das sich nicht vorspulen lässt (eigene Commits oder offene Änderungen an den eingehenden Dateien), erscheint einmal als Meldung im Tab „Status“, deren Knopf „Bot soll es zusammenführen“ den Auftrag in den Chat des Bots legt, abschicken tust du ihn; und „Webhook für Pushes“ in den Einstellungen gibt eine Adresse für GitHub, Forgejo oder GitLab, deren Aufruf die Rechner sofort holen lässt statt binnen 15 Minuten.
- Die Tasks im Chat-Menü eines Bots sind jetzt schlichte Zeilen ohne Checkbox und ohne die Knöpfe „Umsetzen“ und „Löschen“: Ein Tipp öffnet dasselbe Fenster wie die Karte der Aufgabe im Board (Beschreibung, Umsetzen, Bewerten, Erledigt, Priorität, Fälligkeit, Löschen), eine Aufgabe „@du“ mit ihren Schritten und der Antwort. Die Listenansicht des Boards macht es genauso.
- Claude-Bots folgen jetzt auch der `AGENTS.md` eines Ordners: Bevor eine Claude-Sitzung startet, bekommt ein Ordner mit `AGENTS.md` und ohne `CLAUDE.md` (auch ohne `.claude/CLAUDE.md`) eine `CLAUDE.md`, die nur `@AGENTS.md` enthält; Claude Code bindet sie darüber ein. Eine eigene `CLAUDE.md` des Ordners bleibt unberührt; die Brücke verschwindet wieder, wenn die `AGENTS.md` weg ist. Ein frischer Ordner bleibt leer.
- Das Wissen eines Ordners (scope „folder“) liegt in `knowledge/` im Ordner, eine Markdown-Datei je Fakt mit einer `INDEX.md`, statt im versteckten `.openfolk/knowledge/`. Die `AGENTS.md` des Ordners (sonst die `CLAUDE.md`, sonst eine neue `AGENTS.md`) bekommt einen kurzen markierten Block mit dem Verweis auf den Index, so finden ihn Claude Code, Codex, Cursor und andere auch außerhalb von OpenFolk; mit dem letzten Fakt verschwindet er wieder. Fakten am alten Ort ziehen von selbst um; ist `knowledge/` ein eigener Ordner des Projekts, bleiben sie am alten Ort.
- Desktop-App, „Freigegebene Ordner …“: kein Knopf „Speichern“ mehr; Hinzufügen oder Entfernen eines Ordners speichert sich selbst (schnell aufeinanderfolgende Änderungen einmal), und das Backend startet wie bisher neu, sobald kein Bot mehr arbeitet.
- Einrichtung der Desktop-App in drei festen Schritten. Schritt 1, immer zuerst: „Coding-Engine verbinden“, Claude (Abo) ganz oben und vorgewählt, danach Claude (API-Schlüssel), Codex, GitHub Copilot und die kostenlosen Modelle ohne Konto. Die Anmeldung braucht noch kein Backend; die App merkt sich die Wahl (einen API-Schlüssel nur geprüft, im Speicher) und schaltet sie ein, sobald das Backend läuft, das dafür einmal neu startet. Eine schon früher auf dem Rechner verbundene Engine zählt als erledigt. Schritt 2 erscheint erst danach und ist die Weiche „Was möchtest du tun?“ mit zwei großen Knöpfen, „OpenFolk neu einrichten“ (Bots und Chat auf diesem Rechner) oder „OpenFolk auf diesen Rechner holen“ (dann die Frage, wie: „Einladungslink“, „QR-Code vom Handy“, „Eigener Relay-Server“, bisher „URL und Passwort“); jeder Weg sagt, ob sich nur dieses Fenster anmeldet oder hier auch Bots laufen. Schritt 3 folgt daraus: „Ordner für die Bots“ mit „Rechner einrichten“, oder die Felder des Wegs und nach der Anmeldung die Ordner. Die Ordner haben kein „(optional)“ mehr, das Adressfeld heißt „Adresse“, der Knopf beim API-Schlüssel „Prüfen und weiter“ statt „Speichern“, und die Texte sagen durchgehend „Rechner“ statt „Computer“.
- Der Chef: Eine neue eigene Installation (Relay auf demselben Rechner) bekommt als ersten Bot „Chef“, die Leitung aller Bots (`settings.lead`), direkt im Ordner für Bots (dem Wurzelordner über den Ordnern der anderen Bots). Sobald eine Engine bereit ist, richtet er OpenFolk mit dem Nutzer ein: Er sieht sich an, was die Einrichtung angelegt hat (Bots für Repos, Ordner), fragt nach Erfahrung mit KI-Agenten und Ziel, hält beides als Wissen für alle Bots fest, schlägt ein kleines Team vor und legt die Bots an, denen der Nutzer zustimmt (`local/src/setup-bots.ts`, `chief-setup.json`). Rechner, die einem Relay beitreten, bekommen keinen Chef.
- Einrichtung der Desktop-App, Schritt 4 „Bots für deine Projekte“: Liegen in den Ordnern aus Schritt 3 Git-Repos (Unterordner bis zwei Ebenen tief und der Ordner selbst; ein gewählter Ordner, der selbst ein Repo ist und Repos enthält, etwa ein Arbeitsordner, steht zuerst und ohne Haken), gibt es je Repo ein Kästchen, alle angehakt, und „Alle“; jedes angehakte bekommt beim Start des Backends einen Bot mit dem Namen seines Ordners (`setup-bots.json`, `local/src/setup-bots.ts`), Ordner mit einem Bot werden übersprungen. Schritt 3 hat ein Feld für den Ordner zum Tippen oder Einfügen und „Auswählen …“ für den Ordnerdialog des Systems, statt einer Liste mit „Hinzufügen“ und „Entfernen“; das Fenster „Freigegebene Ordner …“ behält seine Liste, sein Knopf heißt „Anderen Ordner wählen …“, solange der Standard gilt, und „Weiteren Ordner hinzufügen …“, sobald einer gewählt ist. Neue Installationen bekommen den Standardordner `openfolk` im Benutzerordner, kleingeschrieben; ein schon vorhandenes `OpenFolk` bleibt.
- Einrichtung der Desktop-App, Schritt 1: Hermes als Engine („Hermes (eigener Anbieter)“): Die Seite zeigt die zwei Befehle fürs Terminal (`uv tool install "hermes-agent[acp,mcp]"`, `hermes setup`), prüft alle paar Sekunden und mit „Erneut prüfen“, ob Hermes installiert ist und ein Modell hat (`ai-setup.mjs hermes`), und geht dann zu Schritt 2 weiter.
- Anmeldeseite der Web-App und der Handy-Apps mit den Wörtern der Desktop-Einrichtung: Die Liste fragt „Wie kommst du hinein?“ statt „Setupmethode wählen“, der Weg „URL und Passwort“ heißt „Eigener Relay-Server“, sein Feld „Adresse“ statt „URL“.
- Einrichtung der Desktop-App: Läuft auf dem Rechner schon ein Backend (die Aufgabe „openfolk local“ einer Arbeitskopie oder ein Node-Prozess des Backends), sagt Schritt 3 das und bietet zuerst „Nur als Fenster nutzen“ an: Das Fenster meldet sich als Gerät an diesem Relay an, ohne zweites Backend unter demselben Namen. „Rechner einrichten“ bleibt darunter.
- Einrichtung der Desktop-App: Nachdem das Handy den QR-Code freigegeben hat (oder nach Einladung bzw. Passwort), sagt Schritt 1, dass er erledigt ist, statt seinen Knopf und seine Felder erneut zu zeigen, was wie ein Neuanfang aussah; Schritt 2 folgt wie bisher darunter.
- Ein Chat mit über 80 % Kontext zeigt in seiner Zeile der Liste den Anteil als kleine rote Zahl (etwa „85 %“) statt eines roten Punkts, der neben dem Ungelesen-Punkt wie ein zweiter gleicher aussah.
- Sprachnachrichten werden je Rechner eingerichtet, daher hat die Zeile des Rechners auf der Status-Seite jetzt „Sprachnachrichten einrichten“, solange sie dort fehlen (nach einem Fehlschlag „erneut einrichten“), und die Zeile darunter sagt, wie weit die Einrichtung ist. Sprachmodell und „Läuft auf“ bleiben in den Einstellungen des Rechners.
- „Neuer Chat“ öffnet sofort: Die App wählt die ID des Chats und öffnet ihn leer, sein Rechner legt ihn derweil unter dieser ID an (kein Warte-Tab „Neuer Chat …“ mehr); die Session startet wie bisher erst mit der ersten Nachricht. Ein älteres Backend mit eigener ID geht weiter, der geöffnete Chat weicht dann dessen Chat.
- Ein Chat rutscht in der Liste nach oben, sobald darin etwas getippt wird, wie bei einer neuen Nachricht, und seine Zeile zeigt „Entwurf: …“, jetzt auch, solange der Chat offen ist. Leert man das Feld, kehrt er an seinen Platz zurück; die Reihenfolge bleibt nach einem Neuladen (auf diesem Gerät).
- Die Bot-Seite ist neu geordnet: erst Übersicht, Routinen, Wissen und Skills, dann die Einstellungen (Arbeitsweise, Zusammenarbeit, Stimme), das Profil zuletzt, danach die Aktionen.
- Ganz unten in der Chatliste setzt „Alle als gelesen markieren“ jeden Chat mit Ungelesenem auf einmal auf gelesen; der Button erscheint nur, solange etwas ungelesen ist.
- Die Tabs oben im Chat lassen sich auch auf Handy und Tablet mit dem Finger verschieben: Tab gedrückt halten, dann ziehen; ohne Bewegung loslassen öffnet weiter das Menü.
- Was ein Bot von dir braucht (ask_user), ist jetzt eine Aufgabe seiner tasks.md, markiert mit „@du“ (auf Englisch
  „@you“) und einem versteckten Kommentar, über den die App die Antwort zustellt; auf dem Board steht sie in Prüfen, in
  der Liste in ihrem Block, mit ihren Schritten und dem Antwortfeld. Abhaken oder Löschen beantwortet sie, der Bot
  erfährt es also immer. Die eigene Liste (todos.json) entfällt: ihre offenen Punkte ziehen einmalig in die tasks.md
  ihrer Bots um, auf dem Rechner, auf dem der Bot läuft; die alte Datei bleibt als todos.migrated.json liegen. Punkte
  werden nicht mehr zwischen Rechnern abgeglichen; die Datei reist mit dem Repository.
- Die Meldungen sind jetzt ein Block oben im Tab „Status“, ihre Zahl in dessen Badge; der Tab mit der Glocke entfällt.
- Desktop-Einrichtung: Jeder der drei Schritte hat neben seiner Überschrift ein „i“, das darunter eine kurze Erklärung
  aufklappt (welche Setupmethode passt, was die freigegebenen Ordner bewirken, wie sich die KI-Anbieter unterscheiden),
  und eine Zeile unter der gewählten Option sagt, was sie bedeutet. Der Slogan spricht nicht mehr vom Coden.
- Chatliste: Ist ein Rechner bereit und gibt es noch keinen Bot, erklärt eine Karte „Dein erster Bot“ in einfachen
  Worten, was ein Bot ist, und öffnet den Editor für einen neuen.
- „Kontext leeren“ im Menü des Kontextkreises fragt nicht mehr nach, sondern leert sofort. Im Chat steht dann „Kontext
  geleert, neue Session gestartet“ mit „Rückgängig“ direkt daneben (keine Meldung mehr über dem Eingabefeld), solange
  nichts danach kam: Der Rechner des Bots setzt dann die alte Session mit ihrer Kontextgröße wieder ein, solange noch
  keine neue Session begonnen hat.
- Chatliste: Der Knopf „Alle Chats ein-/ausklappen“ steht jetzt oben rechts in der Leiste mit „Bereiche | Chats“ und
  „Ungelesen“, nicht mehr unten neben „Neu“.
- Chatliste: Ist ein Bot zugeklappt und ein verborgener Chat von ihm fertig geworden (oder wartet auf eine Freigabe),
  öffnet ein Tipp auf den Bot diesen Chat statt des ruhenden Hauptchats.
- Chat-Tabs: Ein Klick auf einen Tab ging manchmal verloren und brauchte einen zweiten, wenn während des Klicks eine
  Statusmeldung die Tabs neu zeichnete oder die Maus beim Klick leicht zuckte (dann begann ein Verschieben). Beides
  zählt jetzt als Klick.
- Chat-Tabs: Der Punkt für Ungelesenes oder Arbeitendes steht mittig auf der Höhe des Namens, wie das X.
- Große Bildansicht: Das Mausrad zoomt zur Mausposition hin hinein und heraus (bis 8-fach); vergrößert lässt sich das
  Bild mit gedrückter Maus verschieben. Ein einfacher Klick schließt die Ansicht wie bisher. Auf dem Handy wie in der
  Foto-App: mit zwei Fingern zoomen, vergrößert mit einem Finger verschieben, Doppeltippen zoomt hinein und wieder
  heraus; einmal Tippen schließt. Mehrere Bilder einer Nachricht lassen sich dort durchblättern: auf dem Handy per
  Wischen, am Rechner mit den Pfeilen neben dem Bild oder den Pfeiltasten, unten steht „2 / 3“.
- Zu tun: Das Löschen einer Aufgabe aus der tasks.md erledigt der Rechner des Bots jetzt selbst und sofort, wie das
  Abhaken; es geht kein Auftrag mehr an den Bot. Eine Übersicht oder Zähler an anderer Stelle der Datei bleiben dabei
  unberührt.
- Rechner: Beim Beitritt zu einem Relay steht der Name des Rechners jetzt immer fest in der `.env` (`MACHINE_NAME`), und ein
  schon verbundener Rechner ohne festen Namen schreibt ihn beim nächsten Start hinein. Ein Mac wechselt seinen
  Hostnamen mit dem Netz; das Relay, das den Token an den Namen bindet, lehnte danach jede Anmeldung ab.
- Chatliste: Ein Konto, das nur auf dem eigenen Rechner läuft (Setup-Link), sieht bei abwesendem Rechner „Dein Rechner
  ist nicht verbunden“ statt des Hinweises auf den Einladenden. In der Desktop-App steht dazu „Diesen Rechner
  einrichten“, das den Rechner auch dann neu beitreten lässt, wenn sein Backend schon läuft, aber abgelehnt wird.
- Desktop-App: Fehlte bei der Anmeldung der Schlüssel und kommt er später (eingegeben), bietet die App das Einrichten
  dieses Rechners noch einmal an, statt es für die Sitzung zu lassen.
- Chat-Tabs: Seitlich verschobene Tabs springen nicht mehr zum offenen Tab zurück, wenn eine Statusmeldung sie neu
  zeichnet; nur das Öffnen eines anderen Tabs bringt ihn in Sicht.
- Chat-Tabs: Langes Drücken auf einen Tab öffnet auf dem Handy ein kleines Menü direkt am Tab statt einer eigenen Seite.
- Status: oben eine Tab-Leiste wie in den Einstellungen, ein Tab je Block (Meldungen, Rechner, Kontingent, Offene
  Änderungen); ein Tipp springt zum Block, beim Scrollen ist der Block oben markiert.
- Oberfläche: Alle Kopfleisten (Chatliste, Chat, Status, Einstellungen, Missionen) sind gleich hoch, und die zweite
  Zeile darunter (Filter der Liste, Chat-Tabs, Tabs von Status und Einstellungen) ebenso, mit demselben Hintergrund;
  die Linien laufen nebeneinander durch. Die Suchzeile der Liste gehört mit zum Kopf.

### Behoben
- Codex-Bots können Werkzeuge von MCP-Servern nutzen, die vorher fragen (etwa Zernio): Die Rückfrage von Codex zu einem MCP-Aufruf, wie jede andere Frage eines MCP-Servers, ist jetzt eine Freigabekarte des Bots nach seiner Freigabestufe; bisher wurde sie ungesehen abgelehnt und der Aufruf scheiterte mit „user rejected MCP tool call“. Ein Formular wird mit seinen Vorgaben beantwortet; eines mit Pflichtfeldern ohne Vorgabe oder ein zu öffnender Link wird weiter abgelehnt.
- Der graue Punkt eines gelesenen Chats in der Chatliste erscheint nur noch, solange die Maus über der Zeile ist; sein Platz bleibt, nichts verrutscht. Auf dem Handy fällt er ganz weg (Ungelesen-Markieren bleibt beim Wischen).
- Die Chat-Tabs oben werden beim Überfahren mit der Maus nicht mehr breiter: Das x und der Punkt für gelesen/ungelesen liegen jetzt über dem Ende des Namens statt daneben.
- Eigene Nachrichten zeigen den Kopieren-Knopf nicht mehr in der Zeitzeile; Kopieren bleibt im Menü der Nachricht.
- Cursor-Modelle, deren Kennung Parameter trägt (`cursor:grok-4.7[context=256k,reasoning_effort=high]`), lassen sich für einen Chat und eine Routine wählen; sie wurden als „Ungültiges Modell“ abgelehnt (#88).
- Chat-Menü: Scrollen in einer Spalte bleibt dort und läuft am Ende einer Liste nicht mehr im Chat weiter. Die
  Abschnitts-Überschriften in „Chats“ und auf der Bot-Seite sehen gleich aus (kleine Großbuchstaben, wie gedacht; eine
  allgemeine Regel machte sie 15 px groß). Auf dem Handy sind die Suchen in „Chats“ und „Dateien“ eingeklappt, bis man
  die Spalte oben herunterzieht; „Änderungen“ hat eine eigene Suche nach Pfad oder Repository.
- Handy: Die Reihe der Chat-Tabs nach rechts zu schieben schließt den Chat nicht mehr. Zurückwischen geht überall sonst
  wie bisher; Reihen, die sich seitlich scrollen lassen, behalten die Geste für sich.
- Aufgaben-Board: „Zum Chat des Bots“ im Fenster einer Aufgabe (und „Umsetzen“ bei einer schon laufenden) ließ das
  Fenster über dem Chat offen, die App wirkte eingefroren. Das Fenster schließt jetzt.
- Das eigene Profilbild steht überall, wo man selbst vorkommt, wie der Avatar eines Bots: oben in der Team-Karte (statt
  des Personen-Zeichens), an den Aufgaben, die man in einer Mission angelegt hat, und auf den Karten des Aufgaben-Boards,
  die für einen selbst sind (bisher nur Initialen). Ein neues oder entferntes Bild erscheint dort sofort.
- Die Warteschlange über dem Eingabefeld zeigt nach dem Umzug eines Bots auf einen anderen Rechner keine längst erledigten Nachrichten mehr als wartend: Ein Chat eines Bots lädt seinen Verlauf vom Rechner, auf dem der Bot läuft, und der Abgleich übernimmt die Markierungen gelesen, verschoben, gelöscht und verworfen von den anderen Rechnern (bisher nur neue Einträge und Likes).
- Das Relay-Image hat `curl`: Coolifys Healthcheck ruft es im Container auf und hielt einen neuen Container ohne es sofort für gesund, ein Deploy schaltete den Verkehr also um, bevor das Relay lauschte. Der eigene `HEALTHCHECK` des Images nutzt es auch, mit Anlaufzeit.
- Ein Bot-Umzug mit Arbeitsstand legt die Änderungen anderer Bots nicht mehr in den `git stash`: Arbeitet ein Bot, der
  auf dem bisherigen Rechner bleibt, im selben Repo, wird der Arbeitsstand kopiert statt weggelegt, und der Chat des
  umgezogenen Bots sagt das. Bisher nahm ein Umzug die offene Arbeit aller Chats in dieser Arbeitskopie mit in den Stash.
- Eine Datei, die ein Bot schickt (`send_file`, Screenshot einer Ergebnis-Karte), wird sofort in die Uploads des Chats kopiert und öffnet sich auch dann noch, wenn der Bot seine temporäre Datei löscht; fehlt eine Datei beim Herunterladen, steht das in Worten da statt `ENOENT … stat`.
- Die Desktop-App für macOS sucht wieder nach Updates: Sie las den Bericht der Signaturprüfung (`codesign -dv`) aus
  dem falschen Kanal, hielt sich für unsigniert und prüfte nie, aktualisierte sich also nicht selbst und zählte nicht
  als aktiv. Installationen bis 1.1.0 brauchen diese Version einmal von Hand.
- Chat-Tabs: Ein Tab bleibt an seinem Platz. Die Tabs sortieren sich nicht mehr nach Arbeiten, Ungelesen oder der
  neuesten Nachricht, sondern stehen in der Reihenfolge, in der die Chats entstanden sind (oder in die man sie gezogen
  hat); ein Tipp, der einen Chat liest, verschiebt ihn nicht mehr. Die Chatliste sortiert weiter nach Aktivität.
- Gefällt mir: ein Daumen hoch statt des Herzens, grau umrandet und nach dem Like in der Akzentfarbe gefüllt, auch als
  Zeichen an der Nachricht im Chat mit einer Person.
- Nachrichten: „Kopieren“ steht als Knopf auch direkt in der Zeile unter der Nachricht (neben Vorlesen und Gefällt mir)
  und meldet „Kopiert“; „Gefällt mir“ ist wieder zusätzlich im Menü der Nachricht.

### Sicherheit
- Abhängigkeiten wegen bekannter Lücken aktualisiert: `ws` 8.23.1 (Relay und Backend, Speicher läuft über Pongs voll),
  DOMPurify 3.5.1 (Web-App), `cross-spawn` 7.1.2 (Befehle einschleusen unter Windows), und für die Desktop- und
  Mobile-Builds `tar` 8.1.3 (erzwungen, da electron-builder und Capacitor noch 7 verlangen), `minimatch` und `glob`.

## [1.1.0] - 2026-12-03

### Neu
- Desktop-App: Ein Bot-Ordner außerhalb der freigegebenen Ordner bekommt im Bot-Editor einen Button „Diesen Ordner
  freigeben“ statt des Textes über `ALLOWED_ROOTS` und die `.env`. Die App fragt in einem eigenen Dialog nach, legt
  den Ordner an, falls er fehlt, trägt ihn in ihre Liste ein und startet das Backend neu (sobald kein Bot mehr
  arbeitet); danach speichert der Editor von selbst.
- Aus dem Quellcode: Eine neue Installation ohne `ALLOWED_ROOTS` setzt den Standardordner für neue Bots auf `OpenFolk`
  im Benutzerordner, wie die Desktop-App, damit ein Bot ohne eigenen Ordner nicht mehr direkt im Benutzerordner landet.
  Bestehende Installationen behalten ihren.
- Vorschlag für die nächste Nachricht, wie in den Claude-Code-Plugins: Nach einer Runde, die du angestoßen hast, sagt
  ein Bot mit Claude deine nächste Nachricht voraus, und das leere Eingabefeld zeigt sie grau; Tab oder der Pfeil im
  Feld übernimmt sie, zum Ändern oder Senden. Nicht für Routinen, Aufträge anderer Bots, Teamchats und die anderen
  Engines. Neuer Frame `suggestion` und das optionale Feld `suggestion` von `history`.
- Katalog geprüfter Agenten in der App: „Aus Paket installieren“ listet die Agenten des Katalogs über dem Adressfeld;
  ein Tipp zeigt die Vorschau genau der geprüften Version, markiert „Geprüft“, ein Paket über eine eigene Adresse
  „Nicht geprüft“. Der offizielle Katalog auf openfolk.app ist standardmäßig an (`CATALOG_URL` nennt einen anderen,
  `off` keinen) und lässt sich unter Einstellungen › Bots für alle Rechner des Kontos abschalten (neue gemeinsame
  Einstellung `catalog`).
- Katalog geprüfter Agenten, Teil im Backend: `CATALOG_URL` nennt eine `catalog.json` (Schema 1: Id, Repository, Tag
  und Commit, Name, Rolle, Kurztext, Herausgeber, Lizenz, Engines); der Frame `catalog` listet ihre Agenten, und
  `package_preview` mit `catalogId` installiert genau den geprüften Commit und lehnt einen Tag ab, der inzwischen woanders
  hinzeigt. Die Vorschau eines solchen Pakets trägt `curated`.
- Tastenkürzel frei belegbar: Einstellungen › Tastenkürzel listet jeden Befehl, ein Tipp auf die Taste nimmt eine neue
  Kombination auf (Esc bricht ab, Rücktaste entfernt sie), eine schon vergebene wandert mit Hinweis um, Strg+C/V/Z,
  Zoom und Schließen bleiben dem System. Gilt pro Gerät; die bisherigen Kürzel bleiben vorbelegt. Neu und zunächst
  ohne Taste: Mikrofon (an, beim zweiten Druck senden oder Diktat einfügen), Aufnahme verwerfen, Sprachdialog, Datei
  anhängen, Später senden, Bot anhalten, letzte Antwort vorlesen, automatisch vorlesen, neuer Chat, Chat schließen,
  ungelesen, ans Ende, Status, Meldungen und die Tabs des Chat-Menüs. Die Übersicht (Strg+/) zeigt die eigene
  Belegung und führt mit „Ändern“ in die Einstellungen, das Menü „Gehe zu“ der Desktop-App ebenso.
- Die Version des Relays auf der Status-Seite neben seiner Adresse und in Einstellungen › Über. Ist das Relay älter als
  die App oder ein verbundenes Backend (nur Major.Minor), sagt es eine Zeile auf der Status-Seite, und der Status-Tab
  bekommt ein „!“. Das Relay nennt sie in `relay_hello` (neues optionales Feld `version`), die Backends reichen sie als
  `relayVersion` in `backend_status` weiter; ein Relay vor 1.1.0 nennt keine und erscheint als „unbekannt (älter als
  1.1.0)“ (#76 von @SvenvanB, behebt #69).
- Desktop-App: Das Update zeigt, was es tut. „Jetzt neu starten“ öffnet ein kleines Fenster „OpenFolk {version} wird
  installiert …“, solange das Backend endet, und der Windows-Installer läuft danach mit eigenem Fortschrittsfenster
  statt still. Der Fortschritt des Downloads steht in Einstellungen › Über, auf der Taskleistenschaltfläche (unter
  macOS im Dock) und im Dialog von „Nach Updates suchen“ (#77 von @SvenvanB, behebt #68).

### Geändert
- Demo-Konten der Store-Prüfer (`DEMO_ACCOUNTS`) nutzen für Claude den API-Schlüssel des Hauptkontos des Backends,
  sobald dieses Claude auf den Schlüssel gestellt hat. Der Demo-Bot hängt damit nicht mehr an einem ablaufenden
  Claude-Login, und die Karte „Bei einem KI-Anbieter anmelden“ verschwindet für die Prüfer. Alle anderen Konten nutzen
  die Schlüssel des Eigentümers weiterhin nie. Damit die Prüfer diesen Schlüssel nicht leeren, läuft ein Demo-Konto
  immer auf Haiku, egal worauf seine Bots stehen, und startet höchstens `DEMO_DAILY_MESSAGES` Durchgänge am Tag
  (Vorgabe 50, `0` = keine Grenze); danach sagt sein Chat „Demo-Limit für heute erreicht“, statt einen zu starten.
- `npm run desktop:fresh` startet die installierte Windows-App mit leerem Profil, um die Einrichtung wie nach einer
  Neuinstallation zu testen; das geht auch aus dem Terminal-Tab von OpenFolk, die echte App und ihr Profil bleiben
  unberührt.
- Desktop-App unter Windows und Linux: „Später“ im Dialog „Update bereit“ heißt: nicht jetzt. Beim Beenden wird das
  Update nicht mehr installiert, es kommt also keine überraschende Administrator-Abfrage; die App fragt beim nächsten
  Start erneut. Das ändert #58. Unter macOS installiert sich das Update weiter beim Beenden, das braucht Squirrel.Mac
  für „Jetzt neu starten“ (ohne Abfrage). Der Dialog kommt nach vorn, sagt unter Windows, dass die Administrator-Abfrage
  hinter anderen Fenstern erscheinen kann, und das Warten auf einen arbeitenden Bot nach „Jetzt neu starten“ lässt sich
  abbrechen (#77 von @SvenvanB, behebt #68).
- Einstellungen eines Bots auf seiner Seite: „Gespeichert“ steht jetzt im Kopf der Seite, der beim Scrollen sichtbar
  bleibt, grün mit Häkchen neben dem Namen des Bots und nach zwei Sekunden wieder weg. Eine Speicherung, die nicht
  geklappt hat, zeigt dort „Nicht gespeichert“ in Rot mit dem Grund unter dem Kopf, bis die nächste klappt; vorher
  standen beide am Ende der Einstellungen, außer Sicht. Neuer Bot und Umzugsdialog behalten beides über ihren Knöpfen
  (#78 von @SvenvanB).

### Behoben
- Einstellungen eines Bots: Das Feld „Repository“ eines Bots, dessen Ordner schon ein Repository ist, zeigt nur noch
  den origin des Ordners, mit dem Hinweis, dass die Adresse aus dem Ordner gelesen und dort geändert wird. Es sah
  bearbeitbar aus, aber Leeren und Speichern bewirkte nichts, und beim nächsten Öffnen stand die Adresse wieder da.
  Bearbeitbar bleibt es, wo die Adresse gebraucht wird: neuer Bot, Umzug, ein anderer Ordner oder Rechner als der des
  Bots, ein Ordner ohne Repository (#79 von @SvenvanB).
- Einstellungen eines Bots: Solange eine Speicherung noch ihr Repository klont, steht nicht vorzeitig „Gespeichert“ da.
- Missionen: Ein Bot, den ein Teammitglied bei der Arbeit für die Mission mit `create_bot` anlegt, kommt ins Team, so
  wie `mission_add_member` einen anlegt: in den Ordner und den Listenbereich der Mission, erreicht nur das Team und wird
  von ihm erreicht, nur durch den Supervisor und bis Stufe 2 erst nach Freigabe. Bisher landete er außerhalb der
  Mission, der Supervisor erreichte ihn nicht, und er durfte allen Bots des Kontos Aufträge geben. In einer Runde für
  die Mission erreicht ein Mitglied nur das Team, auch eines, das der Nutzer mit „alle Bots“ hinzugefügt hat; in seinen
  eigenen Chats behält es seine Liste (#81).
- Missionen: Ein Projektordner, der nur als Name ohne Pfad angegeben ist, entsteht im Ordner für neue Bots (sonst im
  ersten erlaubten Ordner), wie es der Hinweis sagt, statt im Arbeitsverzeichnis des Backends; im Container lehnte
  „Als Entwurf speichern“ deshalb mit „Ordner existiert nicht: /app/…“ ab (#80).
- Ein „Gefällt mir“ auf eine Bot-Antwort, das sofort zurückgenommen wird, bleibt nicht mehr stehen: Kamen beide in
  derselben Millisekunde an, ging das Zurücknehmen verloren, und der Bot erfuhr trotzdem davon.

## [1.0.0] - 2026-11-30

### Lizenz

- **OpenFolk wechselt mit dieser Version die Lizenz von MIT zur GNU Affero General Public License, Version 3
  (AGPL-3.0-only).** Jede Version bis einschließlich 0.8.x bleibt dauerhaft unter der MIT-Lizenz. Was erlaubt bleibt:
  OpenFolk selbst betreiben, in der Firma und für Kunden, es für andere einrichten und hosten, es ändern und
  weitergeben, auch gegen Geld. Was neu ist: Wer eine geänderte Fassung weitergibt oder als Dienst für andere betreibt,
  bietet ihnen den Quelltext dieser Fassung unter derselben Lizenz an; Hosting für andere bleibt erlaubt, auch
  geändert. [LICENSING.md](https://github.com/OpenFolk/OpenFolk/blob/main/LICENSING.md) sagt, wie wir die Lizenz
  lesen: Eigenständige Werke, die nur die Schnittstellen von OpenFolk nutzen (Agenten-Pakete, Skills, MCP-Server,
  Programme, die von außen damit sprechen), und alles, was deine Bots erzeugen, sehen wir nicht als erfasst an; eine
  zusätzliche Erlaubnis gestattet das Verbinden mit dem Claude Agent SDK und der GitHub Copilot CLI. Andere
  Lizenzbedingungen gibt es auf Anfrage. Name und Logo „OpenFolk“ sind Kennzeichen der Flowdesk GmbH und nicht
  mitlizenziert.
- **Das Format der Agenten-Pakete steht unter Apache-2.0** in einem eigenen Repository (Spezifikation, JSON-Schema,
  Prüfprogramm), unabhängig von der Lizenz von OpenFolk: Jeder darf Pakete bauen, prüfen und veröffentlichen,
  kostenlos oder kostenpflichtig, unter der Lizenz seiner Wahl.
- **Beiträge kommen über eine Beitragsvereinbarung** ([CLA.md](https://github.com/OpenFolk/OpenFolk/blob/main/CLA.md)): Du behältst dein Urheberrecht und
  erlaubst der Flowdesk GmbH, deinen Beitrag auch unter anderen Bedingungen zu lizenzieren; Flowdesk sagt zu, ihn mit
  Quelltext öffentlich verfügbar zu halten. Ein Check an jedem Pull Request fragt einmal danach. Frühere Beiträge
  unter MIT sind in [NOTICE](https://github.com/OpenFolk/OpenFolk/blob/main/NOTICE) genannt und bleiben unter MIT verfügbar.

### Neu
- **Der Tresor eines Ordners ist seine `.env`.** Ein Tab „Tresor“ in der Spalte neben dem Chat (nur Admins) und
  Einstellungen › Tresor, das jeden Bot-Ordner listet, zeigen die
  Variablen der `.env` so, wie der Rechner sie gerade liest, und schreiben jede Änderung sofort in die Datei, sodass
  beides nie voneinander abweicht. Die erste Variable legt die Datei an (in einem Git-Repository erst nach dem Eintrag
  von `.env` in die `.gitignore`). Die Bots im Ordner bekommen die Variablen als Umgebungsvariablen, die geheimen
  werden aus den Chats geschwärzt, und `vault_add` schreibt mit `place: "folder"` dorthin. Ein Geheimnis ist in der App
  nur schreibbar, ein Host bleibt lesbar; was was ist, folgt dem Namen und lässt sich umschalten. Neue Frames
  `vault_folder`, `vault_folder_save`, `vault_folder_delete`.
- Der Ordnerbaum zeigt eine `.env` oder Schlüsseldatei mit ihrem Namen, markiert als „Zugangsdaten“; ein Tipp öffnet
  sie nicht. Die `.env` des Bot-Ordners öffnet den Tresor des Ordners, jede andere verweist auf Einstellungen › Tresor.
  Der Inhalt einer Schlüsseldatei verlässt den Rechner nie (neues optionales Feld `FileEntry.secret`).
- Die eigene Antwort auf eine Rückfrage eines Bots lässt sich einsprechen: Ein Mikrofon neben dem Feld nimmt auf wie
  das im Eingabefeld, ein zweiter Tipp beendet, und der Text vom Rechner kommt ins Feld.
- Ein Tab „Chats“ zuerst in der Spalte neben dem Chat: Hauptchat und weitere Chats des Bots (mit den Punkten für
  läuft und ungelesen), darunter die geschlossenen mit Datum; ein Tipp öffnet einen oder holt einen geschlossenen
  zurück, ein × schließt einen, „Neuer Chat“ unten beginnt einen. Er ersetzt den Eintrag „Frühere Unterhaltungen“ samt
  seiner Seite auf der Seite des Bots.
- „Jetzt neu starten“: Solange ein angeforderter Neustart des Backends wartet, nennt der Hinweis, worauf (arbeitende
  Bots, offene Freigaben), und der Knopf startet nach einer Rückfrage sofort neu und bricht ab, was läuft. Neue
  optionale Felder `backend_restart.now` und `backend_status.blockers`.
- Terminal in der Spalte neben dem Chat, sein Tab zwischen „Offen“ und „Bot“: Befehle im Ordner des Bots auf seinem
  Rechner ausführen (PowerShell unter Windows, sonst die Shell), Ausgabe läuft farbig mit, Stopp, ein `cd` gilt für den
  nächsten Befehl, Pfeil nach oben holt die letzten zurück. Befehle lassen sich speichern und stehen als Chips über
  dem Feld, auf allen Geräten des Kontos. Nur für Admins; Werte aus dem Tresor sind in der Ausgabe geschwärzt.
- Agenten-Pakete: ein Bot als Git-Repository mit `openfolk-agent.json` (Profil, Herausgeber, Autor, Bild, Link,
  Lizenz, Engines, vorgeschlagene Freigabestufe, Wissen, Routinen, Namen der Zugangsdaten, MCP-Server, angegebene
  Rechte, Einrichtung; Version = Git-Tag). „Aus Paket installieren …“ auf der Seite für einen neuen Bot holt es, ohne
  etwas auszuführen (keine Hook-Vorlagen, kein Hooks-Pfad, keine Submodule, kein LFS, nur https, ein Token für ein
  privates Repository bleibt auf dem Rechner), zeigt, was es mitbringt und darf, und installiert es: Routinen pausiert,
  Zugangsdaten in den Tresor nur für diesen Bot, MCP-Server nur die angehakten, `.claude/settings.json`, `.mcp.json` und
  die Konfiguration der anderen Engines als `*.package-disabled` beiseitegelegt, Freigabestufe nie lockerer als die des
  Pakets und `write` für eine Quelle, aus der das Konto keinen Bot hat. „Als Paket schreiben“ auf der Seite des Bots und
  das Bot-Werkzeug `package_export` schreiben eines, nach einer Suche nach Tresorwerten und Schlüsseln. Ein neuerer Tag
  zeigt sich am Bot mit dem, was er ändert, und wird nur als Fast-Forward eines sauberen Ordners übernommen;
  Paket-Bots sind vom automatischen Pull ausgenommen. Alle Engines außer Claude bekommen die Skills des Pakets mit dem
  Pfad ihrer `SKILL.md` im System-Prompt, Claude einen Hinweis auf `AGENTS.md`. Eine anonyme Messung (installiert,
  genutzt in Woche 1–8, dazugekommene Personen) wird nur mit Zustimmung geführt, ist standardmäßig aus und sendet noch
  nichts. Neue Frames `package_preview`, `package_install`, `package_cancel`, `package_export`, `package_update`,
  `package_telemetry` und ihre Antworten, neues optionales Feld `Bot.package`.
- `set_settings`: Ein Bot setzt auf Wunsch das Registrierungsprofil des Kontos (Einstellungen › Registrierung; Felder
  werden ergänzt, "" leert eines) und die Wörter für Sprachnachrichten, gespeichert wie eine Änderung in der App (neues
  `updatedAt`, an alle Browser und Rechner) mit einer Zeile im Chat des Bots. Nur diese beiden; API-Schlüssel,
  Freigabestufen und die übrigen Einstellungen lehnt das Werkzeug ab, ein Wert aus dem Tresor wird vorher geschwärzt.
- Meldungen: Eine Glocke in der Tab-Leiste („Meldungen“, zwischen Bots und Status) öffnet die Seite „Meldungen“,
  aufgebaut wie die Statusseite. Sie zeigt die ungelesenen Meldungen, eine für jeden Push des Backends, ob ein Gerät
  ihn bekam, ein benutzter Desktop ihn zurückhielt oder gar kein Gerät angemeldet ist (eine Art auf „aus“ erzeugt
  keine, ein stummer Chat auch nicht); ihre Zahl ist das Badge der Glocke. Tasks stehen dort nicht: Der Push eines
  Tasks ist eine Meldung wie jede andere und führt zu seinem Chat. Das Listen-Icon ist aus dem Kopf der Chatliste
  raus; im Chat-Kopf zählt und öffnet es nur die offenen Tasks des Bots dieses Chats (Teamchat: seiner Mitglieder),
  in Personen-Chats gibt es keins. Ein Tipp führt zum Chat und zur Nachricht, einen Chat öffnen liest seine
  Meldungen, „Alle gelesen“ leert die Liste; die Seite öffnen liest nichts. Je Konto in
  `notifications.json`, höchstens 200, eine Woche lang, synchronisiert (`notifications`, das neuere Lesen gewinnt).
  Neue Frames `notifications` und `notification_read`.
- Hosting: Einstellungen › „Hosting“ hält die Ziele, an die Bots etwas stellen dürfen (Hetzner Cloud, Coolify, GitHub,
  Forgejo, Hetzner DNS, Cloudflare, All-Inkl, andere), mit ihren Grenzen (kostenpflichtige Bestellungen nie / fragen /
  frei bis zu einem Monatsbudget, vor dem Löschen fragen). Der Token ist ein Tresor-Eintrag nur für die Schleuse;
  Bots erreichen den Anbieter über die Schleuse auf ihrem Rechner (`OPENFOLK_HOSTING_<NAME>_URL`), die jede Anfrage
  einordnet, Hetzner-Preise ausrechnet, auf einer Karte im Chat des laufenden Auftrags fragt und protokolliert, was
  sie bestellt hat, sodass das Budget nur Bestellungen über OpenFolk zählt; „Verbindung prüfen“ je Ziel. Ein Bot ist
  der Cloud-Agent des Kontos (`Bot.cloudAgent`, unter Einstellungen › Hosting gewählt oder angelegt); er bekommt die
  Hosting-Skills `hetzner-server-coolify`, `coolify-app-from-git`, `dns-record` und `health-check` in seinen Ordner,
  die Werkzeuge `hosting_targets` und `hosting_target_add`, und die anderen Bots geben ihm Aufträge. Neue Frames
  `hosting`, `hosting_save`, `hosting_delete`, `hosting_check`, `hosting_agent`; synchronisiert `hosting` und
  `hostingOrders`.
- Einstellungen › Bots: „Erklärmodus“, für alle Rechner des Kontos, Standard aus. Eingeschaltet sagt jeder Bot vor
  einer Änderung in zwei, drei Sätzen in Alltagssprache, was er vorhat und warum, danach, was anders ist und wie man es
  prüft, und erklärt Fachbegriffe beim ersten Mal; er arbeitet weiter selbstständig, ohne mehr Rückfragen.
  Ausgeschaltet ist der Systemprompt genau wie bisher. Claude und Codex übernehmen ihn mit der nächsten Nachricht (der
  Kontext bleibt), die ACP-Engines mit der nächsten neuen Session. Neues Feld `explain` der gemeinsamen Einstellungen.
  Die Erklärungen stehen getrennt vom Chat: Die Bots schicken sie mit dem neuen Werkzeug `explain` (nur bei
  eingeschaltetem Modus), im Chat steht je eine kleine Zeile, und ein Knopf „Information“ im Chat-Kopf (nur in einem Chat mit
  Erklärungen) öffnet sie, markiert mit „Vorher“ und „Nachher“, ein „Vorher“ und sein „Nachher“ auf einer Seite, die jüngste vorn als Seite 1, eine Leiste unten blättert zu den früheren („2 / 5“): auf breiten Bildschirmen als fünfter Teil der Spalte
  neben dem Chat, auf dem Tablet als Panel, auf dem Handy als Seite. Neues Feld `explain` eines Verlaufseintrags;
  ältere Apps zeigen die Erklärung als normale Zeile.
- Dateien: Ein Ordner-Icon im Kopf eines Bot-Chats öffnet seinen Arbeitsordner als Baum, auf dem Handy als Seite,
  auf dem Tablet als Panel über dem Chat, auf breiten Bildschirmen als eigene Spalte (im Wechsel mit der Seite des
  Bots). Ordner laden beim Aufklappen, eine Datei füllt den Hauptbereich: Text in einem Feld, das sich selbst
  speichert, Markdown zuerst formatiert mit „Bearbeiten“, Bilder angezeigt, der Rest zum Herunterladen. Werkzeugleiste
  und Zeilenmenü (langes Drücken, Rechtsklick, ⋯) legen an, benennen um, löschen und laden hoch; eine Datei, die der
  Bot inzwischen geändert hat, wird nicht ungefragt überschrieben. `.git`, `node_modules` und geheime Dateien bleiben
  verborgen und unerreichbar. Neue Frames `files_list`, `file_read`, `file_write`, `file_create`, `file_rename`,
  `file_delete`, `file_upload` und ihre Antworten `files_listed`, `file_content`, `file_written`.
- Chat-Kopf: Wie voll der Kontext ist, als dünner Balken mit Prozent neben der Zahl, grün bis 40 %, gelb bis 80 %
  (gelber als die Akzentfarbe), darüber rot; die genauen Zahlen („588.000 von 1.000.000 Tokens (59 %)“) im Tooltip und
  auf der Seite des Bots, ab 80 % ein roter Punkt in der Chatliste. Die Engines melden das Kontextfenster des Modells
  (Claude: `modelUsage` des Ergebnisses, Codex: `modelContextWindow`, ACP: `usage_update.size`); `context.json` hält es
  neben den Tokens, die Frames tragen es als optionales `max` und `contextMax`. Ohne gemeldetes Fenster bleibt die
  Zahl wie bisher. (#72)
- „Für dich zu tun“: Ein Bot setzt mit dem neuen Werkzeug `ask_user` auf die Liste des Menschen, was nur dieser tun
  kann (Titel, Schritte, Link, „der Auftrag wartet darauf“). Es erscheint als Karte über dem Chat des Bots; ein
  Listen-Icon mit der Zahl seiner offenen Punkte im Chat-Kopf öffnet sie als Panel (auf
  dem Handy eine Seite, auf dem Tablet ein Panel über dem Chat, auf breiten Bildschirmen eine eigene Spalte, im Wechsel
  mit der Seite des Bots und dem Ordnerbaum), mit Push wie eine Freigabe. Erledigt mit kurzer
  Antwort oder verworfen mit Grund, schreibt es in den Chat des Bots und weckt ihn (ein wartender Auftrag geht weiter);
  ein Bot, der den Auftrag gab, erfährt es auch. Je Konto, synchronisiert (`todos`), beantwortete Punkte gehen nach
  einer Woche, höchstens 10 offene je Bot; eine Klartextzeile im Chat für ältere Apps. Neue Frames `todos` und
  `todo_resolve`.
- Das Backend zählt Tokens und Kosten jedes Turns selbst, wie die Engines sie melden (Claude: Tokens und Kosten;
  Codex: Tokens; ACP-Engines: Kosten, wenn sie welche schicken), nie geschätzt: je Monat und Bot in `usage.json`,
  angezeigt auf der Ergebnis-Karte, auf der Seite des Bots („Diesen Monat“) und unter Einstellungen › „Nutzung diesen
  Monat“, über die wachen Rechner addiert (neuer Frame `usage_summary`). Mit dem Claude-Abo sind die Kosten als
  API-Preise gekennzeichnet. `send_result` nennt den Weg zum Screenshot auf dem Rechner (Edge headless unter Windows,
  im Container ohne Browser keiner).
- Ergebnis-Karte: Ein Bot schließt einen geprüften Auftrag mit dem neuen Werkzeug `send_result` ab (eine Zeile
  Ergebnis, Links, ein Screenshot, die ausgeführten Prüfungen). Die App zeigt eine Karte mit dem Beleg jeder Prüfung,
  Kosten und Dauer des Auftrags und der ganzen Antwort zum Aufklappen; eine Prüfung, deren Befehl im Auftrag wirklich
  lief, trägt dessen Ausgabe, die übrigen heißen „nur angegeben“. Der Text des Eintrags ist ein Klartext-Fallback mit
  allem, für ältere Apps, Push, Suche, die Synchronisation und Ergebnisse an andere Bots (neues optionales `result`).
- Wörter für Sprachnachrichten (Einstellungen): Die lokale Whisper-Erkennung schreibt die Namen der Bots und eine
  kurze Begriffsliste des Kontos so, wie sie dort stehen (Start: OpenFolk, Claude Code, Codex, Cursor, Copilot, GitHub,
  Coolify, Whisper), bei Sprachnachrichten, Diktat und Sprachdialog; synchronisiert wie die
  übrigen Einstellungen (neues optionales `speechTerms`).
- Bots legen Zugangsdaten mit dem neuen Werkzeug `vault_add` im Tresor des Kontos ab: Der Wert kommt aus einem
  Schlüssel einer `.env` oder einer Datei im Ordner des Bots, gelesen vom Backend, und läuft so nie durch das Modell
  oder den Chat (oder als `value`). Der Eintrag gilt nur für diesen Bot, bis ein Admin ihn unter Einstellungen › Tresor
  freigibt; dort steht, wer ihn wo abgelegt hat. Ein Bot ersetzt nur eigene Einträge. Neue optionale Felder `by` und
  `source` am Tresoreintrag.
- Die Store-Apps fragen einmal nach den Nutzungsbedingungen, bevor die erste Nachricht an eine Person geht (Apples Regeln
  für Inhalte anderer Personen); Browser und Desktop-Apps fragen nicht.
- Einstellungen › Über verlinkt die Datenschutzerklärung und die Seite zum Löschen des Kontos auf openfolk.app.
- Modellvorschläge: Eine Routine, deren letzte 5 Läufe kurz (unter 1500 Ausgabe-Tokens) und fehlerfrei waren, und ein
  Bot, dessen Turns diesen Monat überwiegend leicht waren (20 oder mehr auf seinem Modell, 80 % ohne Werkzeuge, unter 800
  Ausgabe-Tokens und ohne Fehler), zeigen „<kleineres> würde wohl reichen“ mit „Wechseln zu …“ und „Nicht mehr
  vorschlagen“: an der Routine, auf der Seite des Bots und im Verbrauch der Einstellungen, für Admins. Nie ein Wechsel von
  selbst. Nur eine Stufe kleiner (Fable/Opus → Sonnet → Haiku, Codex zu seinem „-mini“), keiner für die ACP-Engines. Mit
  API-Schlüssel nennt der Hinweis, was die Arbeit bisher gekostet hat, mit Abo, dass er die Limits des Plans schont.
  Neue optionale Felder `Bot.modelHintOff`, `Routine.modelHintOff`, `UsageMonth…models` und der Frame `model_hint_off`.
- Eine Routine kann auf einem eigenen Modell laufen (Routinen-Editor › „Modell“, oder der Bot mit `set_routine`), nur
  von der Engine ihres Bots: Die Session wechselt vor der Nachricht des Laufs und für den nächsten Turn zurück. Jeder
  Lauf behält Modell, Tokens, Kosten und Zahl der Werkzeugaufrufe, die Seite der Routine zeigt sie. Neue optionale
  Felder `Routine.model`, `RoutineRun.model/usage/subscription/tools` und `TurnSpec.model`.
- Ein Neustart (Web-App, Desktop-App, Handy-App) zeichnet die Chatliste sofort aus dem, was das Gerät zuletzt gesehen
  hat: Bots, Teamchats, Bereiche, die letzte Nachricht jedes Chats und die Kontingente im Kopf, je Relay und Konto; die
  Antworten der Rechner ersetzen sie dann. Große Bilder bleiben aus dem Zwischenspeicher, ein auf dem Gerät vergessenes
  Konto nimmt seine Liste mit.
- Ein „+“ im Kopf eines Bot-Chats beginnt einen neuen Chat mit diesem Bot (ausgegraut, solange sein Rechner schläft).
- Der Kopf der Seitenleiste behält die Pläne im Blick: zwei Limits als dünne Balken mit ihrem Anteil, standardmäßig
  nach dem Abo (Pro: 5 Stunden und die Woche; Max und größer: die Woche und die eigene Woche eines Modells wie Fable),
  je Gerät per Häkchen unter Einstellungen › Aussehen; ein Tipp öffnet die Statusseite. Platz macht der Kontowechsel,
  den es nicht mehr gibt: Das Konto steht hinter dem Namen („OpenFolk · Alex“), ein Tipp auf Logo oder Namen öffnet die
  Konten.
- Einstellungen: eine Reihe Tabs unter dem Kopf, einer je Block (Aussehen, KI-Dienste, Bots, Rechner …), gestaltet wie
  die Chat-Tabs eines Bots. Ein Tab springt zu seinem Block, der sichtbare Block ist markiert, ein auf diesem Gerät
  ausgeblendeter Block hat keinen Tab.

### Geändert
- Desktop-App: „Einrichtung ändern …“ steht nicht mehr im Tray-Menü; es bleibt unter Datei (auf dem Mac im App-Menü).
- Desktop-App: „Installation anonym mitzählen“ steht nicht mehr in den Menüs, sondern im Block „Datenschutz“ am Ende
  der Einstellungen.
- Das Menü eines Chats in der Liste (lange drücken, Rechtsklick) hat kein „Offene Änderungen“ und kein „Im Chat
  suchen“ mehr: beides sind Knöpfe im Kopf des Chats.
- Der Windows-Installer ist kleiner (etwa 320 statt 405 MB, installiert 600 statt 950 MB): Von OpenCode kommt nur
  noch die Fassung mit, die das Backend startet, nicht auch die für ältere Prozessoren und eine dritte Kopie.
  `npm run desktop:install` wartet vor dem Installieren, solange ein Bot arbeitet (bisher gab es nach drei Minuten
  auf), `--now` beendet die App sofort. Ist dieselbe Version schon installiert, baut es nur den App-Ordner und
  kopiert die geänderten Dateien über die Installation, etwa eine halbe statt vier Minuten (`--installer` nimmt den
  vollen Installer); es behält die Abhängigkeiten des letzten Builds, wenn sich nichts geändert
  hat, und löscht Installer früherer Builds. Es nummeriert seine Schritte mit der bisherigen Zeit, und ein Schritt,
  der still bleibt, meldet alle 15 Sekunden, dass er noch läuft; die Hinweise auf die fehlende Signatur eines lokalen Builds kommen als eine Zeile. Im
  Terminal-Tab von OpenFolk oder von einem Bot aus läuft es nicht (Windows-Sitzung 0, dort erreicht es weder das
  App-Fenster noch die Admin-Abfrage).
- Wortwahl: Aus „Unterhaltung“ wird überall in der App „Chat“ („Neuer Chat“, „Chat schließen“, weitere Chats eines
  Bots); „Session“ bleibt das Wort für den Kontext des Agenten. Interne Namen (`conversation_new` …) bleiben.
- Ein Chat zur Zeit. Auf breiten Bildschirmen (ab etwa 1320 px, in der Desktop-App wie im Browser) öffnen sich die
  Seite des Bots, sein Ordnerbaum, seine Tasks und seine offenen Änderungen als Panel über dem Chat, das ein Klick daneben
  schließt; die Stecknadel oben heftet es als Spalte neben dem Chat an, die bleibt, dem Chat folgt, der sich öffnet,
  und über Reiter oben oder die Symbole im Kopf des Chats umschaltet. Ein zweiter Tipp auf das Symbol klappt sie ein (die drei Panels haben kein × mehr), bis ein Symbol sie wieder
  öffnet; Anheften, Teil und Einklappen merkt sich das Gerät. Die Chats nebeneinander sind weg: kein Strg-Klick und
  keine mittlere Maustaste mehr für eine eigene Spalte, kein „+“-Streifen, kein Ziehen eines Chats auf eine Spalte,
  kein Strg+Enter in der Palette. Das Tablet behält das Panel über dem Chat, das Handy die Seite.
- Eine Unterhaltung schließt das x an ihrem Reiter oder ihrer Zeile in der Liste (mit der Maus beim Darüberfahren);
  geschlossene sind die „Früheren Unterhaltungen“ des Bots (vorher: Archiv), ein Tipp öffnet eine wieder. Die Seite des Bots bietet kein „Schließen“ mehr an. In der
  Desktop-App macht ein Doppelklick auf den Reiter einer Unterhaltung ihren Namen direkt dort änderbar: Enter speichert,
  Escape behält ihn. Die Reiter über dem Chat eines Bots sind immer da, auch mit dem Hauptchat allein, ihr „+“ ist also
  immer zu sehen; das „+“ im Kopf des Chats entfällt.
- Das Mikrofon bleibt, wenn schon Text im Feld steht: Gesprochenes kommt dann an die Stelle des Cursors (oder ans
  Ende), statt eine Sprachnachricht zu werden; ein leeres Feld nimmt weiter eine Sprachnachricht auf.
- „Als ungelesen markieren“ im Menü einer Nachricht und im Menü der Liste macht einen Chat wieder ungelesen: Er rückt
  nach oben und behält seinen Punkt, bis er gelesen ist, auch der offene. Ein Tipp auf den Punkt in der Liste setzt den
  Chat auf gelesen, ohne ihn zu öffnen.
- Der Tab der Chatliste heißt „Chats“ statt „Bots“: In der Liste stehen auch Personen.
- „Für dich zu tun“ heißt überall „Tasks“ (Seite der Glocke, Panel, Zahlen). Die Symbole im Kopf eines Chats stehen
  in der Reihenfolge der Reiter der Spalte: Bot, Dateien, Tasks, offene Änderungen; jeder Reiter trägt das Symbol
  seines Knopfs. Das Git-Symbol steht bei jedem Bot wie die anderen, die Zahl der Repos mit offenen Änderungen als
  Badge. Die Seite des Bots hat keine Modellwahl mehr (der Chip im Eingabefeld hat sie), und die offenen Änderungen in
  der Spalte beginnen mit den Repos, ohne die Zählzeile darüber. Mit mehr als einem Rechner steht der Rechner des Bots im Eingabebereich rechts neben dem
  Modell und zieht den Bot von dort um; die Seite des Bots zeigt ihn nur noch an.
- Die App nutzt auch im Browser die ganze Breite (sie endete bei 1500 px), ebenso Chat, Status, Meldungen, Missionen
  und Einstellungen: kein Block endet mehr bei 640 oder 760 px. Solange eine dieser Seiten offen ist, macht die Spalte
  neben dem Chat Platz; mit dem Chat kommt sie zurück.
- Wissen des Bereichs „Ordner“ liegt im Arbeitsordner selbst, je Fakt eine Markdown-Datei unter `.openfolk/knowledge/`
  samt `INDEX.md`, sodass jede Engine und jedes Werkzeug es lesen kann und Git es zwischen den Rechnern trägt; die
  Backends gleichen es nicht mehr ab. Vorhandene Ordner-Fakten ziehen beim nächsten Start dorthin um (Ordner, die nicht
  auf dem Rechner oder außerhalb der freigegebenen Ordner liegen, bleiben, wie sie sind). Engines ohne eigenes
  Gedächtnis werden angehalten, Korrekturen und Vorlieben des Nutzers mit `remember_fact` festzuhalten.
- Das Eingabefeld ist ein abgerundeter Kasten wie in den Chat-Apps: oben der Text, darunter „+“ für Anhänge, das Modell
  des Bots (ein Tipp öffnet die Auswahl über dem Kasten), dann Mikrofon, Sprachdialog und Senden. Das Modell-Abzeichen im
  Chat-Kopf ist weg. Modell im Eingabefeld, seine Auswahl und das Modell einer Routine nennen die Version, die der
  Rechner meldet („Opus 5.5“, „Sol 6.1“); die Chatliste behält den kurzen Familiennamen. Die Auswahl bietet keine Engine
  mehr für sich allein an („OpenCode“, „Cursor“): Sie folgte nur dem Standard der Engine, ein so eingestellter Bot
  zeigt das Modell dahinter als aktiv. Die freien Modelle von OpenCode stehen stärkstes zuerst, nach einer Rangliste in
  der Web-App (ihre Liste nennt keine Größe).
- Einen Bot oder einen Teamchat zu löschen verlangt nicht mehr, seinen Namen zu tippen: Die Warnung mit dem, was geht,
  und der rote Knopf bestätigen es, wie bei einem Chat.
- Die Seite der Glocke sieht aus wie die Statusseite (schlichter Kopf mit Titel, gleiche Ränder und Überschriften) und
  gleitet nicht mehr herein oder schließt per Wischen; die eigenen Punkte eines Chats behalten das Aussehen der
  Bot-Seite.
- Claude Agent SDK 0.3.332: „Fable“ läuft jetzt auf Fable 5.2 (vorher Fable 5.1 mit dem mitgelieferten Claude Code).
- Ein Chat, in dem kein Wort steht, wird auf seinem Rechner gelöscht, sodass keine leere Zeile in der Liste bleibt; einer
  mit Nachricht, Entwurf, unterwegs befindlicher Nachricht oder laufendem Auftrag bleibt.
- Der Knopf, der die Chats aller Bots ein- oder ausklappt, ist aus dem Kopf der Chatliste gewandert: ein kleines Quadrat
  neben „Neuer Bot, Teamchat oder Chat“ am Ende der Liste.
- Chat-Kopf: Ist das Fenster des Modells bekannt, zeigt sich der Kontext nur als Balken mit Anteil; die Token-Zahlen
  stehen im Tooltip.
- Handy: Die Seiten der Tab-Leiste (Status, Übersicht der Missionen, Einstellungen, Meldungen) sind eigene Tabs wie die
  Chats: kein Pfeil zurück, die Tab-Leiste immer darunter. Die Glocke schließt die Seiten der anderen Tabs. Eine
  Mission, die Repos eines Bots, eine Datei und ein Chat behalten ihren Weg zurück.
- Committen & Pushen: Das Feld für die Nachricht mit ihrem Vorschlag nimmt nicht mehr den Fokus, die Tastatur des
  Handys bleibt zu, bis man hineintippt.
- Chat-Kopf: Das Rechner-Abzeichen ist weg; ein Bot zieht auf seiner Seite auf einen anderen Rechner um (Rechner-Chips
  und Einstellungen).
- Das „+“ ist aus dem Kopf der Chatliste gewandert: „Neuer Bot, Teamchat oder Chat“ ist der letzte Eintrag der Liste,
  sein Menü öffnet sich darüber (darunter, solange die Liste kurz ist).
- Chat-Kopf: Die Zeile unter dem Namen nennt nicht mehr den Ordner (oder in einem weiteren Chat den Bot); der Balken des
  Kontexts steht am Anfang, danach die Zahl.
- Die Einstellungen eines Bots sind Teil seiner Seite: Name, Rolle, Modell, Freigaben, Stimme, Anweisungen und der Rest
  stehen unter den Angaben und speichern sich selbst, am Computer in der Seitenspalte, am Handy als Seite. Ein eigenes
  „Bot bearbeiten“ gibt es nicht mehr; dieser Eintrag im Menü des Chats öffnet die Seite bei den Einstellungen. Ein
  neuer Bot und der Umzug eines Bots behalten ihren Dialog.
- Einstellungen: „KI-Dienste“ ist der erste Block und beginnt mit den Coding-Agenten jedes wachen Rechners (welche
  Engines laufen, Abo oder Schlüssel), sodass sofort sichtbar ist, was eingerichtet ist; sie sind aus den eingeklappten
  Einstellungen des Rechners gewandert.
- Handy: Das Zahnrad im Kopf eines Chats ist weg, sein Name bekommt den Platz; ein Tipp auf den Titel öffnet dieselbe
  Seite.
- Statusseite: Die Kontingente der Pläne stehen direkt nach den Rechnern, über den offenen Änderungen, die lang werden
  können.
- Die „Ordner“ der Chatliste heißen jetzt Bereiche und Gruppen Teamchats: „Neuer Bereich“, „In welchen Bereich?“,
  „Kein Bereich“, „Bereich umbenennen“, „Bots bleiben im Bereich“, „Neuer Teamchat“, „Teamchat bearbeiten“ usw., in
  beiden Sprachen (englisch „Section“ und „Team chat“); der Arbeitsordner eines Bots, die Ordnerwahl und der
  Wissens-Tab „Ordner“ behalten ihr Wort, sodass die drei Dinge nicht mehr eines teilen. Die Werkzeuge der Bots
  behalten ihre Namen (`set_folder`, `list_folders`, `folder_of_list`) und beschreiben jetzt einen Bereich der Liste;
  am Protokoll ändert sich nichts (`category` bleibt). Der Name eines Bereichs steht so da, wie er getippt wurde, nicht
  mehr in Großbuchstaben; die eingebauten Überschriften („Läuft gerade“, „Favoriten“, „Alle“) behalten sie. (#70)
- Der Knopf für hell/dunkel ist aus der Kopfzeile der Chatliste verschwunden; das Aussehen wird nur noch in den
  Einstellungen gewählt.
- Nirgends mehr ein Speichern-Knopf: Bearbeiten einer Gruppe, einer Routine, eines Wissenseintrags, eines Tresor-Eintrags
  und Umbenennen (Unterhaltung, Ordner, Relay) speichern jede Änderung selbst, Getipptes nach einer kurzen Pause, eine
  Auswahl sofort, eine noch wartende Änderung beim Schließen; eine Zeile sagt „Gespeichert“, aus „Abbrechen“ wurde
  „Schließen“. Etwas Neues anzulegen behält seinen Knopf, jetzt „Anlegen“ (`webapp/js/autosave.js`).
- Die Einstellungen einer Mission speichern jede Änderung selbst, ohne Speichern-Knopf: Getipptes nach einer kurzen
  Pause, eine Auswahl oder ein neues Teammitglied sofort, eine noch wartende Änderung beim Verlassen; eine Zeile darunter
  sagt „Gespeichert“. Eine neue Mission behält „Als Entwurf anlegen“ und „Mission starten“.
- Der Tresor funktioniert wie ein Passwortmanager: Ein Eintrag ist ein Login mit Titel, Webseite (das Backend holt
  das Logo der Seite, apple-touch-icon oder Favicon, und die Liste zeigt es), Notiz und Feldern wie Benutzername und
  Passwort, weitere mit „Feld hinzufügen“; jedes Feld ist eine Umgebungsvariable der Bots, ihr Name aus Titel und
  Bezeichnung vorgeschlagen. Ein geheimes Feld bleibt nur schreibbar und geschwärzt, ein Benutzername ist in der App
  und in der Ausgabe der Bots lesbar. `vault_add` nimmt `title`, `url`, `label` und `secret`, damit die Werte eines
  Logins ein Eintrag werden. Einträge von früher bleiben je ein Geheimnis; eine ältere App ändert das Feld des Namens,
  den sie schickt. Neue optionale Felder `title`, `url`, `icon` und `fields` von `VaultEntryView` und
  `VaultEntryInput`; das Haupt-Geheimnis bleibt in `name`/`value`.
- „Melden“ ohne weiteren Admin auf dem Relay bleibt in der App: Das Backend schickt die Meldung über den Push-Dienst von
  openfolk.app an das OpenFolk-Team (`POST /report`, dort in `reports.jsonl` abgelegt; Grund, Notiz, die Nachricht,
  Modell und Version, nichts, was dich, einen Bot oder einen Chat nennt). Die Mail an die Support-Adresse bleibt der
  zweite Weg.
- Die Daten eines gelöschten Kontos werden nach 30 Tagen endgültig aus `deleted-accounts/` entfernt; bis dahin lässt
  sich ein Versehen dort noch rückgängig machen.
- Die Store-Apps verlinken in den ersten Schritten nicht mehr die Claude Console und erwähnen ihr Guthaben nicht (Apples
  Regeln zu Käufen außerhalb der App); der API-Schlüssel funktioniert genauso.
- Android: Der QR-Scanner nutzt ZXing statt ML Kit, das Nutzungsdaten an Google senden kann, und die App ist vom
  Google-Backup ausgenommen, das die Anmeldung des Geräts auf ein anderes Handy tragen würde.
- iOS: Das Privacy Manifest gibt das Gerätetoken für Push und den Inhalt einer Meldung an das OpenFolk-Team an (beides
  nicht mit dir verknüpft, kein Tracking).
- Die Android-App braucht Android 8.0 (API 26) oder neuer: Der QR-Scanner verlangt es, mit dem bisherigen Minimum
  Android 7.0 schlug der Build fehl.
- Der Windows-Installer heißt in der Abfrage der Administratorrechte nur noch „OpenFolk“ statt der ganzen
  Beschreibung der App.

### Behoben
- Missionen: Ein Feld, das du nach dem Anlegen einer Mission unter Einstellungen › Registrierung nachträgst (etwa das
  Telefon), erreicht jetzt ihr Team; die Mission hält nur die Felder, die du für sie gesetzt hast, leere zeigen und
  nutzen das Profil des Kontos. Neu im Profil ist das Feld „Bundesland / Region“, nach dem manche Dienste fragen.
- Aufträge zwischen Unterhaltungen: Jeder Chat weiß vom Start an, welcher er ist (eine Zeile im Systemprompt:
  Hauptchat oder Name und Id der Unterhaltung; eine Umbenennung erreicht den Bot mit der nächsten Nachricht), sodass
  eine Unterhaltung ihren Namen nicht mehr aus dem Verlauf rät. Ein Auftrag nennt den Chat, der ihn gab („Bot ›
  Unterhaltung“, „Hauptchat von …“, die Gruppe), und das Ergebnis den Chat, der geantwortet hat, im Prompt des Bots,
  in der Ereigniszeile und im Push gleichermaßen. Im Chat heißt das Ergebnis „Antwort von {Bot} › {Unterhaltung}“
  statt „Auftrag von {Bot}“, zitiert die erste Zeile des Auftrags, und ein Tipp auf Kopf oder Zitat öffnet die
  antwortende Unterhaltung beim Auftrag. Neues optionales Feld `fromChat` am Verlaufseintrag, wird mit ihm
  synchronisiert; der Eintrag des Auftrags im antwortenden Chat trägt die Id des Auftrags. (#71)
- Eine archivierte Unterhaltung taucht nicht mehr kurz wieder auf: Eine Bot-Liste, die vor dem Archivieren vom Rechner
  geschickt wurde, übernimmt das Archivieren der App, bis eine Liste es bestätigt.
- Ein Rechner, dessen Name auf 32 Zeichen gekürzt direkt hinter einem Bindestrich oder Punkt endet (lange
  macOS-Hostnamen), tritt einem Relay wieder bei: Der Beitritt meldete den Namen mit dem Bindestrich am Ende an, das
  Backend meldete sich ohne ihn an, und das Relay lehnte jede Anmeldung ab.
- Desktop-App: Das Fenster öffnet nicht mehr unsichtbar auf einem Bildschirm, den es nicht mehr gibt (ein
  abgezogener zweiter Bildschirm); es kommt mittig auf den Hauptbildschirm, verkleinert, wenn es größer ist. Geht ein
  Bildschirm im Betrieb weg oder ändert sich seine Auflösung, zieht das Fenster mit (#73).
- Eine abgelaufene Claude-Anmeldung auf einem Rechner zeigt eine Meldung statt vier: welcher Rechner, und dass dort
  `claude` mit /login neu anmeldet. Der Text der CLI („Failed to authenticate …“) erscheint nicht mehr als Antwort des
  Bots; ein abgelehnter API-Schlüssel ebenso (#74).
- Das Mikrofon eines Bots, dessen Rechner keine Sprachnachrichten eingerichtet hat, ist ausgegraut und sagt das vor
  der Aufnahme; ein Tippen öffnet die Einstellungen des Rechners bei „Sprachnachrichten einrichten“. Ohne die
  Einstellungen des Rechners (älteres Backend, anderes Konto) bleibt es wie bisher (#75).
- Die Kosten eines Claude-Turns: Die CLI meldet je Session eine laufende Summe, die als Kosten des Turns genommen wurde.
  Eine Routine in einem langen Chat (deren Prozess nach 15 Minuten Ruhe endet, sodass jeder Lauf fortsetzt) buchte so
  jeden Tag die Kosten des ganzen Chats, und Monatsverbrauch, Budget einer Mission und Ausgaben über einen API-Schlüssel
  zählten sie erneut. Ein Turn kostet jetzt die Differenz zur zuletzt gesehenen Summe seiner Session
  (`session-costs.json` des Rechners); nach einem Fortsetzen ohne sie hat der Turn keine Kosten statt falscher. Schon
  erfasste Zahlen bleiben, wie sie sind.
- Homescreen-App am iPhone: kein heller Streifen mehr über dem grauen Kopf der Einstellungen und der Meldungen.
- Der Pegel einer Sprachaufnahme füllt das Eingabefeld auch am Tablet und am PC: so viele Balken, wie passen, statt
  fester 40, die nach einem Drittel der Breite endeten.

## [0.8.0] - 2026-11-26

### Neu
- Ein Listenordner kann seine Bots an ihrem Platz halten: „Bots bleiben im Ordner“ im Menü des Ordners (langes Drücken
  oder Rechtsklick auf seine Überschrift) lässt sie dort, während sie arbeiten oder Ungelesenes haben, statt nach oben zu
  „Läuft gerade“ und „Fertig, ungelesen“; „Laufende und fertige Bots nach oben holen“ stellt es zurück. Neues optionales
  Feld `stay` von `Category`.
- Hintergrundaufgaben eines Bots (ein langer Testlauf, ein Build, ein Unteragent) lassen sich aus der App stoppen: Solange
  nur sie laufen, hat die Statuszeile über der Eingabe „Stopp“, das nachfragt und sie auf ihrem Rechner beendet; was
  sie bis dahin getan haben, bleibt. Neuer Frame `task_stop` (`stopTask` der CLI).
- Mission Control: Missionen, langfristige Ziele, die ein Team aus Bots selbstständig verfolgt, in einem eigenen Tab.
  Ein Builder macht aus einem Ziel in eigenen Worten einen bearbeitbaren Vorschlag (Kriterien, Team mit Porträts und
  Supervisor, Meilensteine, Risiken, Autonomie, Freigaberegeln, Budget, Leitplanken, Zeitplan); der Supervisor führt die
  Mission in Zyklen von je einem Durchlauf, gibt Aufgaben als Aufträge ans Team und protokolliert seine Entscheidungen;
  Ergebnisse, Freigaben, Meldungen des Teams und der Zeitplan starten den nächsten Zyklus. Vier Autonomiestufen,
  gespeicherte Freigabe-Anfragen mit Push, ein Budget je Mission (Kosten und Durchläufe), ein Notaus und Zyklen, die
  einen Neustart überstehen. Das Projekt einer Mission liest seine Grenzen aus `.openfolk/mission.json`, die Bots nicht
  ändern dürfen, und meldet Zahlen in `.openfolk/metrics.json` für die Missionsseite. Neue Frames `missions`,
  `mission_open`, `mission_propose`, `mission_save`, `mission_control`, `mission_approval_reply`, `mission_task_save`,
  `mission_delete` und die Antworten `missions`, `mission_detail`, `mission_proposal`, `mission_saved`; neue Werkzeuge
  `mission_*` für die Bots im Team einer Mission; Missionen reisen im Abgleich mit. Tresor-Einträge lassen sich an eine
  Mission hängen (ihr Team bekommt sie als Umgebungsvariablen), und ein Team-Bot legt besorgte Zugangsdaten mit
  `vault_store` in den Tresor der Mission, ohne dass der Wert einen Chat berührt. Der Supervisor schlägt Änderungen
  des Rahmens (Ziel, Kriterien, Leitplanken, Budget, Zeitplan) mit `mission_propose_change` vor; „Erlauben“ übernimmt
  sie. Der neue Ordner einer Mission beginnt als Git-Repository. Das Team wächst
  und rüstet sich selbst: `mission_add_member` nimmt einen Bot ins Team, `mission_add_tool` einen MCP-Server in die
  `.mcp.json` des Projekts (Freigabearten `team` und `tools`).
- Entwürfe je Chat: Getippter, nicht gesendeter Text bleibt beim Chatwechsel an seinem Chat, der andere Chat beginnt
  mit leerem Feld (oder seinem eigenen Entwurf); zurück im Chat steht der Text wieder da, auch nach einem Neuladen (nur
  auf diesem Gerät). Die Liste zeigt „Entwurf: …“ für einen nicht offenen Chat; Senden löscht ihn.
- Markdown-Anhänge (`.md`, etwa Pläne, die ein Bot schickt) öffnen sich zum Lesen in der App, formatiert wie eine
  Bot-Antwort, mit „Speichern“ für die Datei; bisher wurden sie nur heruntergeladen.
- Demo-Konten für die Prüfer der App-Stores: `DEMO_ACCOUNTS` und `DEMO_PASSWORD` am Relay legen Konten mit festem Namen
  und Passwort an, die nach einer Löschung durch einen Prüfer unter neuer ID wiederkommen, und ein Backend mit
  `DEMO_BOT` gibt jedem davon einen Bot aus dieser Vorlage. Neues optionales Feld `demo` an Konto und Person.
- `message_bot` mit `conversation: "new"` öffnet für den Auftrag eine neue Unterhaltung: beim genannten Bot oder, ohne
  Bot, beim fragenden Bot selbst. Bisher konnte sich ein Bot einen Nebenauftrag nur in eine schon vorhandene eigene
  Unterhaltung geben.
- Der Chat eines Bots zeigt seinen Hauptchat und seine Unterhaltungen als Tabs direkt unter dem Kopf: Ein Tipp wechselt
  den Bereich, „+“ startet eine neue Unterhaltung, langes Drücken (oder Rechtsklick) auf den Tab einer Unterhaltung benennt sie um, ein Punkt markiert einen Tab, der arbeitet oder Ungelesenes hat. Nur
  bei einem Bot mit Unterhaltungen.
- Einstellungen › Bots: „Freigaben für neue Bots“, gemeinsam für alle Rechner des Kontos. Jeder neue Bot startet mit
  dieser Stufe: aus „Neuer Bot“ (die Vorlagen bringen keine eigene mehr mit), von der Kommandozeile und aus `create_bot`
  ohne Stufe; ein von einem Bot angelegter Bot bekommt nie „nie fragen“ (dann „bei riskanten Aktionen“). Neues Feld
  `botApproval` der gemeinsamen Einstellungen.
- Melden und Blockieren, für die Regeln der App-Stores zu KI-Inhalten und Inhalten anderer Personen: „Melden“ im
  ⋯-Menü einer Bot-Antwort oder der Nachricht einer Person öffnet eine Seite mit Grund und Anmerkung; das Backend
  zitiert die gespeicherte Nachricht in den Personenchat mit jedem Admin des Relays, ohne weiteren Admin geht die
  Meldung per Mail an support@openfolk.app (jetzt auch unter Einstellungen › Über). „Blockieren“ im Menü eines
  Personenchats verwirft Nachrichten und Übergaben dieser Person auf jedem Rechner und sperrt das Schreiben an sie,
  bis „Blockierung aufheben“. Neue Frames `report`, `report_sent` und `person_block`, neues optionales
  `PersonChat.blocked`.
- Nachrichten an einen arbeitenden Claude-Bot gehen in seinen laufenden Auftrag statt in die Warteschlange, wie im
  Terminal (die CLI liest sie beim nächsten Schritt; der Chat sagt das); „Danach“ neben dem Eingabefeld stellt eine
  hinter den Auftrag (neues optionales `later` an `send`). Aufträge anderer Bots, Routinen, Gruppen und andere Engines
  warten wie bisher.
- Push-Dienst für die Store-Apps: Das Relay von openfolk.app (`PUSH_SERVICE=on`, `POST /push`) stellt App-Push für
  jedes Backend an jedem Relay zu, mit der Vorschau, die das Backend nach „App-Benachrichtigungen zeigen“ gekürzt hat,
  gedrosselt je Gerätetoken und Absender, ohne etwas zu speichern; ein Backend nutzt ihn zuletzt, nach eigenen
  APNs/FCM-Zugangsdaten und seinem Relay (`PUSH_SERVICE_URL`, Standard `https://push.openfolk.app`, `off` schaltet ab).
  Die zweite Ausnahme zu „das Relay sieht keine Inhalte“ (AGENTS.md).
- Jedes Konto außer dem des Relay-Besitzers löscht sich in der App selbst: „Mein Konto löschen“ im Formular des
  eigenen Kontos, mit zweifacher Rückfrage; das Relay entfernt es samt Geräten, seine Rechner löschen seine Daten.
- Sprachdialog in der App auf einem schnellen Modell: Er läuft in der Unterhaltung „Sprachdialog“ des Bots auf Sonnet,
  jeder Dialog mit frischem Kontext; die erste Nachricht bekommt die letzten Nachrichten des Hauptchats, schwere Arbeit
  gibt der Bot mit `message_bot` an seinen Hauptchat (eigenes Modell, ganzer Kontext), und am Ende geht, was gesagt
  wurde, mit der nächsten Nachricht an den Hauptchat. Je Bot „Sprachdialog auf einem schnellen Modell“ im Editor
  (Standard an, neues optionales `talkFast`); Bots auf einer anderen Engine sprechen wie bisher in ihrem Chat. Neue
  Frames `talk_start`, `talk_end`, `talk_started`, neues optionales `talk` an einer Unterhaltung.
- Sprachdialog in der App: Die Antwort wird Satz für Satz vorgelesen, während der Bot noch schreibt, statt erst am
  Ende; was beim Vorlesen eines Satzes dazukommt, folgt in einem Zug, ein Codeblock, sobald er geschlossen ist, und die
  fertige Antwort liest nur noch den Rest.
- Der Tresor: Zugangsdaten für die Arbeit der Bots (API-Token, Passwörter von Diensten) unter Einstellungen ›
  „Tresor“, nur für Admins. Jeder Eintrag hat einen Namen wie eine Umgebungsvariable, eine Notiz, einen Wert und die
  Bots, die ihn nutzen dürfen (alle oder angehakte); ein Bot bekommt seine Einträge als Umgebungsvariablen seines
  Engine-Prozesses und jedes Befehls, den er ausführt, und sein Systemprompt nennt sie. Ein Wert ist in der App
  write-only (ersetzen oder löschen, nie anzeigen) und wird als `[vault:NAME]` aus allem geschwärzt, was ein Bot sagt,
  aus seinen Werkzeugaufrufen und -ergebnissen, Freigabekarten und dem Verlauf. Auf der Platte ist der Tresor mit
  einem Schlüssel des Rechners verschlüsselt (`vault-key` im Datenordner); zu den anderen Rechnern reist er nur in der
  verschlüsselten Synchronisation, wie die API-Schlüssel. Namen, mit denen sich die Engines anmelden (`ANTHROPIC_*`,
  `OPENAI_API_KEY`, `GH_TOKEN`, …), werden abgelehnt. In der Freigabestufe „riskant“ fragt ein Befehl, der die ganze
  Umgebung ausgibt (`printenv`, `env`, `Get-ChildItem Env:`), vorher nach. Neue Frames `vault`, `vault_save`,
  `vault_delete`.
- Bots legen auf Wunsch neue Bots an, mit dem neuen Werkzeug `create_bot` (Name, Ordner, wahlweise Fachgebiet, Rolle,
  Arbeitsanweisungen, Freigabestufe außer „nie“, Ordner der Liste), gespeichert wie „Neuer Bot“ in der App; der neue Bot
  richtet sich in seinem eigenen Chat ein.
- Chats mit Personen kommen wie Bots und Gruppen in Ordner der Chatliste: „Ordner“ in ihrem Menü, Ziehen auf die
  Überschrift eines Ordners und `set_folder` mit dem Namen der Person (neues optionales `category` am Personen-Chat).
- Ein Bot der Einrichtung eines Kontos kann das Profilbild eines eigenen Bots des Admins zeigen („Profilbild“: „Wie
  mein Bot …“ im Einrichtungsdialog, neues optionales `avatarFrom` in der Einrichtung); das Bild reist mit der
  Einrichtung, und ein neues Bild jenes Bots schickt die Einrichtung von selbst neu, sodass der Bot der Person folgt.
  SVGs werden nicht übernommen.
- Desktop-App: Die Einstellungen zeigen unter „Über“ das Update der App: ob sie aktuell ist, ob eine neue Version
  geladen wird oder bereit ist, „Nach Updates suchen“, „Jetzt neu starten“, sobald eine Version geladen ist, und den
  Schalter für die automatische Suche, wie in den Menüs der App.
- Chats mit Personen: „Gefällt mir“ im ⋯-Menü einer Nachricht der anderen Person setzt ein Herz daran, das beide Seiten
  sehen, „Gefällt mir nicht mehr“ nimmt es zurück. Braucht die neue Version auf den Backends beider Konten.
- „Gefällt mir“ an einer Bot-Antwort: ein Herz daran, und mit der nächsten Nachricht in diesem Chat erfährt der Bot,
  welche Antworten dir gefallen haben, ohne eigenen Durchlauf, und kann sich als Wissen zur Arbeitsweise merken, was
  dir wichtig ist. Nicht in Gruppenchats.

### Geändert
- Freigabestufe „bei riskanten Aktionen“: Löschen im Bot-Ordner (`rm`, `rmdir`, `del`, `Remove-Item`, `find -delete`)
  fragt nicht mehr, das ist die tägliche Arbeit des Bots. Löschen außerhalb des Ordners, des Ordners selbst oder eines
  Ziels, das die Regel nicht erkennt (eine Variable), fragt mit dem Grund „löscht außerhalb des Bot-Ordners“.
  Zerstörende Git-Befehle fragen weiterhin.
- Gezeichnete Profilbilder (ohne Schlüssel für ein Bildmodell) kommen aus einem Baukasten statt aus einer Freihandzeichnung
  des Modells: Das Modell wählt nur Hautton, Haare, Kleidung, Brille, Bart, Kopfhörer und Hintergrund aus festen
  Möglichkeiten, der Baukasten (`local/src/avatar-kit.ts`) zeichnet daraus ein ruhiges, flaches Porträt wie auf der
  Teamseite einer Firma: Business-Look (Blazer, Hemd, Rollkragen), keine Bärte und eher helle Haut, sofern die Wünsche
  nichts anderes sagen, gedeckte Farben, keine Comicgesichter. Die 24 fertigen Bilder unter „KI-Avatar“ zeichnet derselbe
  Baukasten (`npm run avatar-set`) und ändern sich mit.
- Die Unterhaltungs-Tabs über dem Chat eines Bots ordnen sich wie die Chatliste: arbeitend oder wartend zuerst, dann
  fertige mit Ungelesenem, dann der Rest, jeweils neueste Nachricht zuerst; der Hauptchat bleibt der erste Tab.
- @-Erwähnungen über den Vornamen: Die Vervollständigung setzt den Vornamen eines Bots ein (`@Hugo` statt `@hub`),
  sofern kein anderer Bot ihn als Namen oder ID hat, und findet Bots auch über den Anfang ihres Namens; das Backend
  traf Namen und IDs schon vorher, groß und klein egal.
- „Bot bearbeiten“ speichert jede Änderung selbst, ohne Speichern und Abbrechen: Getipptes nach einer kurzen Pause, eine
  Auswahl sofort, eine noch wartende Änderung beim Schließen; eine Zeile darunter sagt „Gespeichert“. Ordner, Repository
  und Rechner werden beim Verlassen des Felds geprüft, wie bisher beim Speichern. Ein neuer Bot behält „Anlegen“.
- Eine Hintergrundaufgabe eines Bots steht kurz in Liste und Kopf: „Läuft noch: …“ mit dem ersten echten Schritt eines
  Befehls (ohne `cd`, Pipes und Umleitungen, höchstens 32 Zeichen) statt des ganzen Befehls, und der Punkt der Zeile
  pulsiert, bis die Aufgabe fertig ist.
- Der Tab „Repos“ ist in „Status“ aufgegangen: Die Statusseite zeigt die offenen Änderungen aller Bots zwischen Rechnern
  und Kontingent, mit Commit und Push wie bisher; der Status-Tab trägt ihre Zahl („!“ für einen Hinweis oder eine
  verlorene Anmeldung).
- Die Grenze von 30 fehlgeschlagenen Anmeldungen pro Stunde zählt je Konto: Raten an einem Konto sperrt nicht mehr die
  Passwort-Anmeldung aller anderen, und fehlgeschlagene Joins, Claims und Einrichtungslinks sperren sie gar nicht mehr.

### Behoben
- Das leere Eingabefeld behält die Höhe einer Zeile: Gemessen, während es verborgen war (bei einer Aufnahme, in einem
  geparkten Bereich, beim Chatwechsel), wurde es zu einem schmalen Streifen mit abgeschnittenem Platzhalter.
- Eine Nachricht an einen Bot, auch mit Fotos oder als Sprachnachricht, verschwindet nicht mehr, wenn das Relay neu
  startet (ein Deploy) oder die Verbindung unterwegs abreißt: Die App behält sie mit „Wird gesendet …“ im Chat, bis der
  Rechner sie gespeichert hat, schickt sie nach dem Wiederverbinden oder 15 Sekunden ohne Antwort erneut und meldet nach
  drei Minuten „Nicht angekommen“ mit „Erneut senden“. Der Rechner speichert eine Nachricht nur einmal, anhand des neuen
  optionalen Felds `cid` von `send` (im Verlaufseintrag behalten), und beantwortet eine Kopie mit dem gespeicherten Eintrag.
- Springt man in einen Chat (Tab, Befehlspalette, Benachrichtigung, Favoriten-Kachel), scrollt die Chatliste links zu
  seiner Zeile, nur so weit wie nötig; eine Unterhaltung unter einem zugeklappten Bot zeigt die Zeile des Bots.
- iPhone und iPad (Web-App und Home-Bildschirm-App): Bei offener Tastatur springt das Fenster nicht mehr nach oben.
  iOS beachtet `interactive-widget=resizes-content` nicht und schob stattdessen die ganze Seite; die App nimmt jetzt die
  Höhe über der Tastatur (`visualViewport`), die Seitenleisten und Dialoge auch (das Feld eines Dialogs bleibt über der
  Tastatur), und das Fenster bleibt stehen. Umbenennen einer Unterhaltung per langem Drücken auf ihren Tab öffnet die
  Tastatur im Feld.
- Auf Tablet und Computer öffnen die offenen Änderungen eines Bots (Git-Symbol im Chatkopf und in der Liste) in der
  Seitenleiste, als Bot-Seite direkt bei den offenen Änderungen, wie „Bot bearbeiten“; das Handy behält die eigene Seite.
- Die Modell-Chips gehen von links das stärkste nach rechts das schwächste (Fable, Opus, Sonnet, Haiku), danach die
  anderen Engines, egal in welcher Reihenfolge der Rechner die Modelle meldet.
- Die Chatliste zeigt laufende und wartende Bots ganz oben, die fertigen mit Ungelesenem darunter (bisher umgekehrt).
- Die Suche über der Chatliste hat ihre Filter (Nachrichten, Bots, Dateien, Routinen) auf jedem Bildschirm, nicht nur
  auf dem Handy; auf dem Desktop suchte sie nur Nachrichten.
- Sprachnachrichten mit der Sprache „Automatisch erkennen“ werden nur noch unter den Sprachen der App erkannt
  (Englisch, Deutsch): Whisper hielt kurze Aufnahmen ab und zu für Französisch und schrieb sie französisch auf („Oui,
  elle est close“ für „Ja, leg los“). Braucht faster-whisper 1.0 oder neuer; mit einem älteren bleibt die Erkennung frei.
- Die Favoriten-Kacheln oben in der Liste bewegen sich wie die Liste: Ein Bot, der arbeitet oder auf dich wartet,
  springt nach vorne, fertige mit Ungelesenem folgen, dann der Rest, jeweils neueste Nachricht zuerst.
- „Kontext leeren“ ist ein Chip in der Zeile der Kontextzahl oben auf der Bot-Seite und im Menü eines Chats (kein
  Eintrag „Neue Session“ weiter unten mehr), und ein Tipp setzt die Zahl sofort zurück, im Kopf und auf der Seite; die
  offene Seite folgt auch neuen Zahlen.
- „Bot bearbeiten“ in der Seitenleiste setzt den Cursor nicht mehr ins erste Feld (keine Tastatur auf dem Tablet), und
  wo die Leiste über dem Chat liegt, schließt ein Klick daneben den Editor samt Bot-Seite.
- Sprachnachrichten mit kurzem Transkript nehmen die volle Blasenbreite ein, die Audiospur ist so lang wie bei einem
  langen (auf dem iPad war sie nur ein kurzer Stummel).
- Profilbilder: Fehlt der Schlüssel des gewählten Bildmodells, ist aber der des anderen Anbieters gespeichert (Gemini
  gewählt, nur ein OpenAI-Schlüssel), kommt das Foto von dessen Modell statt eines gezeichneten Bilds; gezeichnet wird
  nur ohne jeden Schlüssel. Fotos über OpenAI nutzen `gpt-image-2`, weil OpenAI `gpt-image-1` eingestellt hat (die
  Einstellung behält ihren Wert).


## [0.7.1] - 2026-11-20

### Behoben
- Die Desktop-Apps von 0.7.0 sind da: Ihre Builds hielten an einem Test an, der noch die Startseite vor dem
  Einrichtungs-Assistenten erwartete, so kam 0.7.0 ohne Downloads und ohne Update für installierte Apps. Die Apps sind
  dieselben, die 0.7.0 gewesen wäre.

## [0.7.0] - 2026-11-20

### Neu
- Release-Notes auch auf Deutsch: „Was ist neu?“ zeigt die Notes in der Sprache der App; die deutschen kommen aus der
  neuen `docs/CHANGELOG.de.md`, die jede Version enthält, und eine Version ohne sie zeigt die englischen mit Hinweis.
- Die Einrichtung der Desktop-App ist ein Assistent in drei Schritten (Einrichtungsweg, dieser Rechner, KI-Anbieter;
  der dritte steht direkt unter dem zweiten auf derselben Seite und ist die Wahl eines Anbieters: Claude mit dem Abo
  oder mit einem API-Schlüssel, Codex, GitHub Copilot oder keiner mit den kostenlosen Modellen von OpenCode; er
  entfällt, wenn schon eine Engine bereit ist): Nach jeder Anmeldung an einem Relay (Einladungslink, URL und Passwort,
  QR-Code) folgt „Diesen Rechner einrichten“, das nach den Ordnern fragt und das Backend auf diesem Rechner für das
  angemeldete Konto startet. Wer nur mit einem Link eingeladen wurde, landet so nicht mehr bei „kein Rechner
  erreichbar“. Dafür darf jedes Konto einen eigenen Rechner einbringen: Ein angemeldetes Gerät bittet das Relay um eine
  Einladung (neue Anfrage `machine_own`; das Hauptkonto bekommt einen Rechner des Relays, jedes andere Konto einen an
  sich gebundenen Rechner, 15 Minuten gültig). Der Einrichtungsweg
  „Auf diesem Rechner“ heißt jetzt „Ohne Einrichtung“ und springt sofort zum zweiten Schritt; die Einladung eines
  Rechners und ein Einrichtungslink fragen dort nach den Ordnern, bevor sie beitreten.
- Die Ordner der Chatliste haben eine eigene Reihenfolge: Mit der Maus ziehst du einen Ordner auf einen anderen, auf
  dem Handy hat sein Menü „Nach oben“ und „Nach unten“ (neuer Frame `category_order`, optionales `order` am Ordner,
  wird mit ihm synchronisiert). Ein Bot oder eine Gruppe, auf die Überschrift eines Ordners gezogen, kommt hinein,
  auf „In keinem Ordner“ wieder heraus.
- Die offenen Änderungen der Repos eines Bots stehen im Kopf seines Chats wie in der Liste (das Git-Symbol mit der
  Zahl der Repos); ein Tipp öffnet sie, und zurück geht es von dort in den Chat.
- Bots sortieren die Chatliste auf Wunsch in Ordner: die neuen Werkzeuge `set_folder` (Bots und Gruppen per ID oder
  Name in einen Ordner, der bei Bedarf angelegt wird; ein leerer Ordner nimmt sie heraus; ein unbekannter Name ändert
  nichts) und `list_folders`, auf jeder Engine, mit einer Zeile im Chat.
- Bilder und Videos im Chat: Ein Bild, das ein Bot mit `send_file` schickt (ohne Vorschau), lädt von seinem Rechner in
  die Nachricht, sobald es ins Bild scrollt, und öffnet sich groß ohne zweiten Abruf; Videos (MP4, WebM, MOV) laufen
  in einem Player über der Seite, statt heruntergeladen zu werden, und werden einmal pro Seite abgerufen.
- Welche IDE „Diesen Chat in der IDE öffnen“ öffnet, wählst du in den Einstellungen des Rechners: VS Code (wie
  bisher), Cursor, Windsurf, VS Code Insiders oder VSCodium (neue Rechner-Einstellung `handoverIdeApp`); der Button,
  die Rückfrage und die Zeile im Chat nennen sie. Ein eigenes `HANDOVER_IDE` in der `.env` gewinnt weiterhin und
  sperrt die Wahl mit Begründung (`offers.ideFromEnv` in `machine_settings`, `ide` in `backend_status`).
- Profilbilder für Konten: Jede Person setzt ihr eigenes unter „Bearbeiten“ in der Kontenliste, ein Admin setzt eines
  für jedes Konto in dessen Dialog „Bearbeiten“. Das Bild wird auf dem Gerät quadratisch zugeschnitten und auf 256 px
  verkleinert; das Relay speichert es beim Konto (neues optionales `avatar` in `account_update`, `RelayAccount` und
  `Person`, eine PNG-, JPEG- oder WebP-Data-URL mit höchstens 150.000 Zeichen, `null` entfernt es) und gibt es mit den
  Personen an die Backends weiter, sodass Personenchats und die Kontenliste es statt der Initialen zeigen.

### Geändert
- Ein eingeladenes Konto hat alle Personen, die es anschreiben darf, von Anfang an in der Chatliste, nicht erst nach
  einer ersten Nachricht (das Hauptkonto, das jedes Konto erreicht, listet weiter nur die, mit denen es schreibt).
- Direkt nach dem Start zeigt eine leere Rechnerliste bis zu 45 Sekunden den Ladebalken statt „Noch kein Rechner
  erreichbar“: Das eigene Backend der Desktop-App meldet sich einige Sekunden nach der Einrichtung.
- Der im dritten Schritt der Desktop-Einrichtung gewählte Anbieter ist der einzige eingeschaltete; ein von früher
  eingeschalteter startete neue Bots ohne Anmeldung („Not logged in“).
- Ist Claude auf einem Rechner ausgeschaltet, läuft ein auf Claude gestellter Chat (das Modell „Standard“ eines neuen
  Bots) mit dem ersten eingeschalteten Anbieter, statt „Not logged in · Please run /login“ zu antworten; der Editor
  wählt diesen Anbieter für einen neuen Bot vor, und der Modell-Umschalter zeigt ihn statt „Standard“.
- Die Vorschläge im Editor (Name, Rolle, Profilbild) und das eigene Bild eines Bots brauchen kein Claude mehr: Ist
  Claude auf dem Rechner ausgeschaltet, beantwortet sie ein eingeschalteter Anbieter.
- Die Anmeldung auf der Einrichtungsseite der Desktop-App (Einladungslink, URL und Passwort) zeigt nicht mehr
  zwischendurch die Web-App: Sie meldet sich unsichtbar an, die Seite geht zu Schritt 2 weiter, alle Schritte bleiben
  sichtbar.
- Eine abgelehnte Anmeldung auf der Einrichtungsseite der Desktop-App (ein verbrauchter oder abgelaufener
  Einladungslink, ein falsches Passwort) führt zurück zu Schritt 1, mit dem Grund unter dem Feld, statt zur
  Anmeldeseite der Web-App; nach einem TOTP-Code fragt weiter die Web-App.
- Schritt 2 der Desktop-Einrichtung nach einer Anmeldung hat kein „Nicht jetzt“ mehr: Der Rechner tritt dem Relay bei,
  oder Schritt 1 nimmt einen anderen Weg.
- Verliert ein Rechner mit Bots seine Anmeldung, steht das auf der Seite „Status“, mit seinen Bots und dem Weg zur
  Anmeldung, und der Tab „Status“ trägt so lange ein „!“; die Chatliste zeigt nur noch die ersten Schritte einer neuen
  Installation.
- Ein Rechner, der Bots ausführt und seine Anmeldung verloren hat (ein abgelaufener Claude-Login), steht oben in der
  Liste auf dem Handy („Auf OFFICE-PC erneut anmelden“, mit seinen Bots und dem Weg zur Anmeldung dort), auch wenn ein
  anderer Rechner angemeldet ist. Bisher kam die Karte nur, solange gar kein Rechner bereit war, und dann als erste
  Schritte.
- Menü und Seite eines Bots zeigen zuerst die Umschalter (Kontext, Modell, Rechner); „Neue Unterhaltung“ und „In eine
  Unterhaltung verschieben“ (in einer Unterhaltung „Umbenennen“) führen die Einträge darunter an, statt über den
  Umschaltern zu stehen.
- Die Anmeldung und die Einrichtungsseite der Desktop-App verzichten auf ihre Erklärungen (die Einleitungszeile, die
  Hinweise unter Passwort, QR-Code und Ordnern, die Links für Neue, die Warnung beim Passwortweg, die die Rückfrage vor
  dem Verbinden wiederholt) und behalten nur Felder, Buttons, kurze Trenner, die Rückfrage und Fehler. Die Felder
  heißen „Passwort“ und „URL“ (ohne Beispieladresse darin) statt „Relay-Passwort“ und „Server-URL“.
- Die Anmeldung (Browser, Apps) und die Einrichtungsseite der Desktop-App sind ein kleiner Assistent: zuerst
  „Einrichtungsweg wählen“, dann nur die Felder dieses Wegs. Bei der Anmeldung: Einladungslink, URL und Passwort (im
  Browser nur das Passwort), QR-Code zeigen, QR-Code scannen (wo es eine Kamera gibt) und der Geräte-Anmeldecode aus
  dem Backend-Log, solange das Hauptkonto kein Gerät hat. Auf der Einrichtungsseite: Einladungslink, URL und Passwort
  (das dort eingegebene Passwort meldet an, die Seite des Relays fragt nicht mehr danach), QR-Code (sofort gezeigt,
  wenn die URL bekannt ist; die Anmeldung der Apps macht es genauso) und auf diesem Rechner, wobei die Ordner, in
  denen die Bots arbeiten dürfen, nicht mehr eingeklappt sind und der Satz zum Standardordner fehlt (die Liste nennt
  ihn).
- Die vier ersten Schritte (Rechner, KI-Anbieter, erster Bot, Geräte) sind aus der Liste verschwunden. Übrig ist die
  Anmeldung bei einem KI-Anbieter: Solange ein Rechner verbunden und keiner seiner Anbieter bereit ist, steht sie in
  der Startansicht neben der Liste, auf dem Handy oben in der Liste. Ein neuer Bot kommt über „+“, das Handy über die
  Geräte in den Einstellungen, der Umzug auf ein Relay auf einem Server ebenfalls von dort.
- Die Einrichtungsseite der Desktop-App und ihr Ordnerfenster nutzen die Farben der Web-App: Orange statt Grün für den
  Hauptbutton, derselbe Hintergrund, dieselbe Karte und dieselben Felder, sodass das Fenster nach der Anmeldung nicht
  mehr die Farbe wechselt.
- Die Kontenauswahl nach dem Abmelden bietet kein „Neues Konto anlegen“ mehr an: Ein neues Konto kommt aus dem
  Kontomenü oder den Einstellungen eines angemeldeten Admins.
- Ein Tipp auf einen Favoriten oben in der Liste öffnet den Chat, der auf dich wartet: einen mit offener Frage, sonst
  den neuesten fertigen Chat mit Ungelesenem, das kann auch eine der Unterhaltungen des Bots sein; ansonsten den
  Hauptchat.
- Das Sprachmodell für Sprachnachrichten bleibt geladen, solange „Modell geladen halten“ (früher „Modell beim
  Backend-Start laden“, standardmäßig an) in den Einstellungen des Rechners an ist: Es wird nicht mehr nach 30
  Minuten Leerlauf beendet, sodass eine Sprachnachricht nach einer Pause nicht mehr auf den Kaltstart von Whisper
  wartet. Ausgeschaltet lädt das Modell bei Bedarf und stoppt wie bisher nach 30 Minuten Leerlauf.
- Modelle heißen überall ohne Version: im Chatkopf, in der Liste, im Modellumschalter (auch nicht im Tooltip), in der
  Chatzeile nach einem Wechsel, bei den Wochenbalken des Abos pro Modell und bei Bild- und Sprachmodellen in den
  Einstellungen („Opus“ statt „Opus 5.5“, „GPT Sol (Codex)“ statt „GPT-6.1 Sol (Codex)“). Eine in den
  Bot-Einstellungen festgelegte Modell-ID, die wie der Chip einer Familie aussähe, trägt „(fest)“.
- Ein Link für eine Person, die auf ihrem eigenen Rechner eingerichtet wird: „Einladungslink erstellen“ in der Zeile
  eines Kontos mit gespeicherter Einrichtung erzeugt dessen Einrichtungslink, angezeigt mit „Link widerrufen“ wie eine
  Einladung; „Einrichtungslink erstellen“ und „Einrichtung löschen“ sind aus dem Dialog „Bearbeiten“ des Kontos
  verschwunden. Löschen und Entfernen stehen unten in diesem Dialog; er hat kein „Schließen“ und kein „Namen speichern“
  mehr, Namen und Passwörter werden gespeichert, sobald du ihr Feld verlässt. In der Kontenliste auf dem Handy rutschen
  die Buttons einer Zeile mit zwei Buttons unter ihren Text.
- Die Einladung einer Person in ein Konto gilt 7 Tage statt 15 Minuten und übersteht einen Neustart des Relays, sodass
  die Person zuerst eine App installieren kann. Sie funktioniert weiterhin nur einmal; eine neue Einladung ersetzt die
  letzte des Kontos, und das Löschen des Kontos beendet sie. Kopplungslinks für die eigenen weiteren Geräte bleiben bei
  15 Minuten.
- Ein Weg hinein: Die Anmeldung der Web-App und die Einrichtungsseite der Desktop-App sind dieselbe Karte. Beide
  beginnen mit dem Feld „Einladungslink“, das jeden zugeschickten Link annimmt (eine Einladung in ein Konto, einen
  Kopplungslink, einen Einrichtungslink, auf dem Desktop auch die Einladung eines Rechners) und sie unterscheidet;
  darunter folgen QR-Code und Passwort. Die Desktop-App ergänzt nur „Auf diesem Rechner starten“ für alle ohne
  Einladung; ihre Wege A bis C und das Glossar sind weg. In den Apps ist das Adressfeld der Anmeldung wieder die
  Server-URL.
- Ein Admin kann per QR-Code einladen: „QR-Code scannen“ in der Zeile eines Kontos, das hier nicht angemeldet ist,
  scannt den Code auf der Anmeldung dieser Person und schickt nach einer Bestätigung mit Gerät und Konto die Einladung
  des Kontos versiegelt an dieses Gerät. Der Code auf der Einrichtungsseite der Desktop-App der Person bekommt den
  Einrichtungslink des Kontos, sodass der Rechner ohne Link eingerichtet wird; ein Konto ohne gespeicherte Einrichtung
  sagt das. Kein neuer Frame.

### Behoben
- Ein neu deployter Backend-Container war fünf Minuten weg: Das Relay lehnte seine Anmeldung ab, solange der alte
  Container noch verbunden war, und er wartete fünf Minuten auf den nächsten Versuch. Direkt nach einem Start versucht
  er es jetzt alle 20 Sekunden erneut (bis zu neunmal); war er einmal drin, bedeutet eine Ablehnung weiterhin ein
  zweites Backend und die lange Wartezeit.
- Karten und Hinweise in der Chatliste (Anmeldung, Laden, erste Schritte) übernehmen nicht mehr das Raster einer
  Chatzeile, das ihren Text in die 48 px breite Bildspalte setzte; nur die Zeilen von Chats haben es jetzt.
- Handy: Die Karte „Bei einem KI-Anbieter anmelden“ oben in der Chatliste quetschte ihren Text in eine 48 px breite
  Spalte, ein Wort pro Zeile; sie hatte das Raster einer Chatzeile übernommen. Zu sehen, wenn nur ein Rechner ohne
  Anmeldung wach war.
- Die erste Sprachnachricht nach dem Aufwachen eines Rechners wurde oft nicht transkribiert: Das Laden von Whisper
  (Python, die CUDA-Bibliotheken, 1,6 GB Modell von einer kalten Platte) dauerte länger als die erlaubten drei
  Minuten, der Start wurde aufgegeben und nicht wiederholt. Es darf jetzt zehn Minuten dauern, und mit „Modell geladen
  halten“ wird ein fehlgeschlagener Start dreimal im Abstand von 90 Sekunden wiederholt, mit dem Grund im Log des
  Backends.
- „Diesen Chat in der IDE öffnen“ öffnet wieder die Sitzung des Chats statt einer leeren: Die Erweiterung von Claude
  Code lässt von einem Programm gestartete Sitzungen aus ihrer Liste weg und startet dann eine neue, deshalb markiert
  das Backend das Transkript als anzuzeigendes, bevor es die IDE öffnet.
- Ein langer Druck auf einen Link in einer Nachricht öffnet nicht mehr die Linkvorschau des Systems, die die Zielseite
  lud und die iOS-App und die Home-Bildschirm-App zum Absturz bringen konnte (etwa ein Link eines Kartenscanners); das
  ⋯-Menü der Nachricht hat stattdessen „Link kopieren“. Die iOS-App schaltet die Vorschau ebenfalls ab
  (`allowsLinkPreview: false`).
- Ein Einrichtungslink, der dort eingefügt wurde, wo eine Einladung hingehört („Hinzufügen“ unter Konten, das
  Adressfeld der Anmeldung, der Scanner), wurde auf die Adresse des Relays gekürzt und endete beim Passwortformular.
  Die Desktop-App übernimmt ihn jetzt und fragt, ob dieser Rechner eingerichtet werden soll, ein Browser zeigt die
  Seite des Links, und ein Handy sagt, dass der Link auf den Rechner gehört.
- Das Profilbild einer Person verschwindet nicht mehr, wenn ein Backend aus der Zeit vor den Profilbildern zuletzt
  antwortet: Die App behält das Bild, das irgendein Backend des Kontos kennt, und verwirft es erst, wenn keines es
  mehr kennt.

### Sicherheit
- „Status“ eines anderen Kontos als dem des Eigentümers listet nur die Rechner, die es bedienen (seinen eigenen
  Rechner, die Rechner des Relays, auf denen es läuft), nicht mehr alle des Eigentümers, und ein solches Konto kann
  nur diese wecken: Das Wecken eines anderen Rechners wird wie bei einem unbekannten beantwortet. Das Konto des
  Eigentümers sieht und weckt wie bisher jeden Rechner.

## [0.6.0] - 2026-11-15

### Neu
- „Bei Claude anmelden“ in den ersten Schritten meldet Claude Code ohne Terminal mit dem Abo an: Das Backend führt
  `claude auth login` aus, der Browser auf diesem Rechner zeigt die Anmeldung von Anthropic, und die CLI nimmt die
  Antwort selbst entgegen, sodass OpenFolk nie einen Code oder ein Token sieht. Ein zweiter Tipp beginnt von vorn (ein
  zu früh geschlossener Tab). Ein Backend ohne Desktop (eine Windows-Aufgabe in Sitzung 0, Linux ohne Display) öffnet
  wie bisher das Terminal. Die Antwort `claude_sign_in` trägt das neue optionale Feld `via: 'browser'`.
- „Bot duplizieren“ auf der Seite eines Bots und in seinem Menü: eine Kopie unter neuem Namen auf dem Rechner des Bots
  mit Profil, Modell, Freigabestufe, Ordner und Bild sowie Kopien seiner Routinen, pausiert, damit nichts doppelt
  läuft; Verlauf, Wissen, Unterhaltungen, Favorit, Stummschaltung und die dauerhaft erlaubten Werkzeuge bleiben beim
  Original. Neue Frames `bot_duplicate` und `bot_duplicated`; Bots aus der Einrichtung eines Admins lassen sich nicht
  kopieren.
- Weniger Schritte für Neue: Eine neue Installation, deren Rechner Claude Code schon angemeldet hat, startet mit
  eingeschaltetem Claude und überspringt die Wahl der KI-Anbieter (das Backend fragt die CLI beim ersten Start,
  höchstens 20 Sekunden lang). „Ohne Anmeldung ausprobieren“ in den ersten Schritten schaltet die kostenlosen Modelle
  von OpenCode ein, die weder Abo noch Schlüssel brauchen, und sagt, dass deren Anbieter mit den Daten trainieren
  dürfen; ein neuer Bot startet dann auf OpenCode, solange Claude nicht bereit ist.
- Ein Anthropic-API-Schlüssel wird geprüft, bevor er gespeichert wird (`GET /v1/models`, keine Tokens): Einen
  Schlüssel, den Anthropic nicht kennt (401) oder dem es den Zugriff verweigert (403), speichert der Rechner nicht und
  sagt, warum; ohne klare Antwort (kein Netz, 429, 5xx) wird er wie bisher gespeichert. Die ersten Schritte verlinken
  die Console-Seite für Schlüssel und sagen, wie der Schlüssel abgerechnet wird.
- Nachrichten weiterleiten: „Weiterleiten“ im ⋯-Menü einer Nachricht öffnet eine Seite mit den anderen Chats (mit
  Suche); der gewählte Chat öffnet sich mit der Nachricht über der Eingabe, wo du eigene Worte ergänzt oder sie so
  schickst, wie sie ist. Das Zitat trägt die neuen optionalen Felder `forwarded`, `origin` und `originChat` und behält
  bis zu 20.000 Zeichen (eine Antwort 300); der Bot liest den weitergeleiteten Text ganz, mit seinen Zeilenumbrüchen.
  In einen Personenchat geht er ohne Herkunft. Im Chat zeigt eine Weiterleitung vier Zeilen; ein Tipp öffnet den
  ganzen Text an Ort und Stelle (auch in der Leiste über der Eingabe), die Zeile „von …“ öffnet den Chat, aus dem sie
  kam.
- Das Handy bleibt still, während ein Desktop benutzt wird: Die Desktop-App und Browser auf einem breiten Bildschirm
  melden, ob sie sichtbar sind und in den letzten zwei Minuten Eingaben hatten (`presence` mit den neuen optionalen
  Feldern `desktop` und `active`, jetzt an jeden wachen Rechner geschickt). Solange bekommt das Handy keine Antworten,
  Routine-Ergebnisse oder Nachrichten von Personen, und Freigaben, Fragen und Übergaben erst nach drei Minuten, sofern
  sie bis dahin nicht beantwortet wurden oder der Chat geöffnet wurde; Rechner wach und Nutzungslimits bleiben
  unverändert. Ein sichtbarer Desktop ohne Eingaben hält das Handy nicht mehr still. „Auf diesem Gerät immer
  benachrichtigen“ in den Benachrichtigungseinstellungen eines Handys nimmt es davon aus; die Einstellung reist mit
  dem Abonnement (`push_subscribe` mit den neuen optionalen Feldern `form` und `always`) und wird zwischen den
  Rechnern synchronisiert.
- Routinen auf der Seite des Bots: je eine Zeile mit der Laufzeit in Worten („werktags 8:00“, „alle 2 Stunden“), dem
  nächsten Lauf und einem Schalter aktiv/pausiert; aufgeklappt die Anweisung, „Jetzt ausführen“, „Bearbeiten“, „Im
  Chat bearbeiten“ und die letzten 20 Läufe mit Start, Dauer, Status (ok, Fehler, läuft), dem Grund eines Fehlschlags
  und einem Sprung zur Antwort im Chat. Das Backend speichert die Läufe in der Routine (neues optionales `runs`, mit
  ihr an die anderen Rechner synchronisiert) und schickt den nächsten Fälligkeitszeitpunkt aus dem Cron-Ausdruck
  (neues optionales `nextRun`, nie gespeichert); das Ergebnis eines Durchgangs nennt die aufgezeichnete Antwort
  (optionales `entryId`). „Im Chat bearbeiten“ setzt „Ändere die Routine „…“: “ in das Eingabefeld, und der Bot ändert
  oder erstellt seine eigenen Routinen mit den neuen Werkzeugen `set_routine` und `list_routines` auf jeder Engine,
  mit einer Zeile im Chat; das Wecken des Rechners bleibt beim User.
- Befehlspalette und Tastenkürzel auf dem Desktop und im Browser: Strg+K (Cmd+K auf dem Mac) durchsucht Bots,
  Gruppen, Personen, Unterhaltungen, Routinen, die Abschnitte der Einstellungen und Aktionen (neuer Bot, neue Gruppe,
  Einstellungen, Status, Rechner wecken), dazu Nachrichten der letzten vier Wochen mit „Ältere Nachrichten suchen“ und
  angehängte Dateien nach Namen; ein Treffer öffnet den Chat an der Nachricht. Kürzel: Strg+N, Strg+Umschalt+N,
  Strg+F, Strg+1 bis 9, Alt+Hoch/Runter, Strg+[ und Strg+], Strg+I, Strg+Enter, Strg+B, Strg+, und Strg+/ für eine
  Übersicht. Die Desktop-App listet sie in einem neuen Menü „Gehe zu“. Der Frame `search` nimmt die neuen optionalen
  Felder `since` und `files` (in `search_result` zurückgegeben). Auf dem Handy bekommt die Suche über der Liste
  stattdessen Chips: Nachrichten, Bots, Dateien, Routinen.
- Diktieren als Einstellung des Geräts („Mikrofon: ins Eingabefeld diktieren statt eine Sprachnachricht zu senden“,
  standardmäßig aus): Während der Aufnahme bleiben Textfeld, Anhängen und Einfügen nutzbar, X verwirft (auch Escape im
  Feld), und ein Haken daneben holt den Text vom Rechner des Bots, der dort landet, wo der Cursor war; das Mikrofon
  diktiert weiter, und die Nachricht geht mit dem Senden-Button als Text hinaus, ohne die Aufnahme und ohne dass die
  Antwort vorgelesen wird. Neue Frames `transcribe` und `transcribed`; ein älteres Backend sagt, dass es dafür zu alt
  ist. Whisper bekommt beim Diktieren Name, Ordner und Repository des Bots (in einer Gruppe die ihrer Mitglieder) als
  `initial_prompt`; Sprachnachrichten bleiben, wie sie waren (#59).
- Die Statusseite nennt die Backend-Version jedes Rechners als Erstes in der Zeile darunter; ein Backend vor 0.2.1
  schickt keine und zeigt keine (#64).
- Desktop-App für Intel-Macs: Die CI baut sie auf einem Intel-Runner, signiert und notarisiert sie wie die für Apple
  Silicon und hängt `OpenFolk-X.Y.Z-x64.dmg` und `-mac.zip` an das Release. Eine einzige `latest-mac.yml` nennt die
  Dateien beider, sodass jeder Mac mit seinem eigenen Build aktualisiert. Beide READMEs beginnen mit einer
  Download-Tabelle, die das Paket jedes Systems über openfolk.app verlinkt und über die Versionen hinweg gleich bleibt.

### Geändert
- Eine neue Nachricht im Chat eines Bots schließt seine offenen Freigabe- und Fragekarten: Der Bot erfährt, dass
  nichts von dem passiert, wonach er gefragt hat, und dass er seinen Durchgang beenden soll; die Nachricht folgt als
  nächste Anweisung. Gruppen behalten ihre Karten, da die Nachricht einem anderen Mitglied gelten kann.
- Eine Freigabe, die innerhalb von 30 Minuten niemand beantwortet, bleibt als abgelaufene Karte ohne Buttons im Chat
  („nichts passiert“), statt zu verschwinden (`approval_done` mit dem neuen optionalen Feld `expired`).
- Die Suche über der Liste auf dem Handy durchsucht wie die Palette zuerst die Nachrichten der letzten vier Wochen,
  darunter „Ältere Nachrichten suchen“; Treffer erscheinen neueste zuerst, und die Antworten mehrerer Rechner addieren
  sich, statt dass die letzte die anderen ersetzt.
- Ein Admin wählt die Rechner, auf denen ein Konto läuft: im Formular für ein neues Konto und unter „Bearbeiten“ in
  seiner Zeile, „Alle meine Rechner, auch neue“ (wie bisher) oder einzeln. Ein nicht angehakter Rechner bedient das
  Konto nicht, und dessen Geräte sehen ihn nicht; er behält die Daten des Kontos und nimmt sie wieder auf, wenn er
  angehakt wird. Ein Konto mit Einrichtungslink ist keine eigene Art mehr: Sein erster Link hakt die Rechner des Relays
  ab, und der Admin kann einige davon wieder anhaken, neben dem eigenen Rechner der Person. Das Relay speichert die
  Wahl (`machines` in `RelayAccount`, neue optionale Felder in `account_create`, `account_update` und, für einen
  Admin, die Rechner des Relays in `accounts`) und teilt sie den Backends mit `account_added` und `account_released`
  mit; die Backends brauchen keine Änderung.
- Der Modellumschalter nennt die Claude-Modelle nur nach Familie (Fable, Opus, Sonnet, Haiku), ohne Version: Jeder
  Chip ist der Alias, der immer die neueste Version ausführt, die die CLI anbietet; die Version dahinter steht im
  Tooltip. Eine im Editor festgelegte Modell-ID behält ihre Version. Kopf und Chatliste zeigen weiterhin die Version,
  die läuft.
- „Rechner hinzufügen“ zeigt zuerst den Link für die Einrichtung der Desktop-App, wobei „Link kopieren“ nur den Link
  kopiert, und darunter den Befehl `npm run join` mit „Befehl kopieren“. Die Einrichtung der Desktop-App und
  `npm run join` nehmen auch den ganzen eingefügten Befehl an, Anführungszeichen inklusive (#61).
- Die Einstellungen eines Rechners listen seine erlaubten Ordner (geändert an diesem Rechner: im Tray der Desktop-App
  oder über `ALLOWED_ROOTS`) und nennen den Ordner darunter „Standardordner für neue Bots“, gewählt mit der
  Ordnerauswahl des Bot-Editors („Auswählen …“) oder wie bisher eingetippt (#62).
- Die Seite „Neuer Bot“ fragt nur nach Rolle, Name, Ordner und Repository, die Rolle zuerst; die Vorlagen stehen als
  Chips unter der Rolle (ein Tipp übernimmt die Rolle und, unsichtbar, die Arbeitsanweisungen und die Freigabestufe
  der Vorlage, die wieder wegfallen, wenn die Rolle überschrieben wird), drei Vornamen mit demselben Anfangsbuchstaben
  wie die Rolle kommen ohne das Modell („Weitere“ für drei mehr), der Rechner erscheint nur, wenn es eine Wahl gibt,
  und der Button heißt „Erstellen“. Alles andere (Bild, Arbeitsbereich, Modell, Freigabestufe, Ton, Stimme,
  Listenordner, wem er schreiben darf) wartet in den Einstellungen des Bots, und der Bot fragt in seinem Chat, was noch
  offen ist. Die Vorlagenauswahl, „Im Chat einrichten“ und „keine Vorlage“ sind weg.
- Der Windows-Installer installiert mit einem Klick: Er fragt einmal nach Administratorrechten, installiert wie bisher
  für alle Benutzer nach `C:\Program Files\OpenFolk` und startet die App, ohne die Seiten für Sprache, Ordner und
  Abschluss. Ein Update behält den Ordner, in den eine frühere Version installiert wurde.

### Behoben
- Ein anderes Konto als das Hauptkonto sieht, solange keiner seiner Rechner wach ist (etwa direkt nach einer
  Einladung), nicht mehr die ersten Schritte einer neuen Installation mit „npm start“, sondern einen Hinweis, dass
  noch kein Rechner erreichbar ist und seine Bots und Personen erscheinen, sobald einer läuft.
- Bot-Editor, „Neuer Bot“, der Modellumschalter und das Modell im Chatkopf übernehmen die Engines und Modelle des
  Rechners des Bots (im Editor: des dort gewählten Rechners). Die `models` jedes Backends ersetzten die Liste jedes
  anderen, sodass bei zwei Rechnern Cursor des einen für dessen Bots fehlen konnte (#63).
- iPhone, Home-Bildschirm-App: iOS 27 machte den oberen Rand der Seite samt Kopf unscharf. Ein fester Streifen in der
  Farbe des Kopfs liegt jetzt ganz oben, was iOS dazu bringt, die Unschärfe wegzulassen und die Statusleiste wie den
  Kopf einzufärben; der Stil der Statusleiste ist `default` statt des veralteten `black-translucent`, sodass die Seite
  unter der Statusleiste beginnt. Die App muss vom Home-Bildschirm entfernt und neu hinzugefügt werden (#65).
- Desktop-App: Das Tray-Menü ist direkt nach der ersten Einrichtung vollständig („Erlaubte Ordner …“, „Dieses Fenster
  neu anmelden“, „Verbindung zu … trennen“, „Ohne Anmeldung ausführen“); es wurde einmal beim Start aufgebaut und war
  erst nach einem Neustart vollständig (#60).

### Sicherheit
- Die Web-App zeigt ein Profilbild nur aus einer Data-URL eines Bildes oder einer Object-URL; alles andere in
  `avatar` zeigt die Initialen (CodeQL js/xss, js/client-side-unvalidated-url-redirection).
- hono 4.13.18 und @hono/node-server 2.1.8, die der MCP-Server des Agent SDK mitbringt (CSRF, Umgehungen von
  Middleware mit `mount()` und dem RegExpRouter, `validator('form')`, ein Backslash im Pfad, ein Absturz bei
  `ECONNRESET` während eines WebSocket-Upgrades).

## [0.5.0] - 2026-11-10

### Neu
- Eine Person mit einem Link auf ihrem eigenen Rechner einrichten: Ein Admin wählt unter Einstellungen → Konten →
  „Einrichten“ die Bots eines Kontos (jeder mit einem Repository, einem eigenen Token und seiner Freigabestufe), wem
  die Person schreiben kann und an wen die Bots übergeben, und erzeugt einen Einrichtungslink (7 Tage, einmalig,
  widerrufbar). Die Person installiert die Desktop-App, meldet sich bei Claude an und öffnet den Link („In OpenFolk
  öffnen“, die App registriert `openfolk://`); die App tritt dem Relay als Rechner bei, der an dieses Konto gebunden ist
  (`/setup-invite`, `/setup`), klont jedes Repository mit seinem Token hinter einem Credential-Helper und legt die Bots
  an, die die Person weder ändern noch löschen kann (`Bot.managed`). Ein gebundener Rechner bedient nur sein Konto,
  und das Konto läuft nur auf solchen Rechnern; Personenchats und die Einrichtung wandern über die neue
  Personenroute des Relays zwischen den Rechnern (`person` mit der `id` des Absenders, `person_result`), werden in
  einem Postausgang gehalten, bis sie zugestellt sind, und vom Empfänger nur einmal übernommen (`person-seen.json`),
  egal wie oft sie erneut geschickt werden. Das Konto besitzt den Rechner (eigene Claude-Anmeldung, eigene
  Einstellungen). „Verbindung zu … trennen“ im Menü der Desktop-App ist der Weg zurück. Neue Frames `setups`,
  `setup_save`, `setup_delete`, `setup_link`; neue Peer-Daten `person_message`, `setup`, `setup_request`.
- Freigabestufe „nur lesen“ (`read`): ein Bot, der liest und antwortet und dem Schreiben, Befehle und fremde Dienste
  ohne Karte verweigert werden. Ein Support-Bot einer Einrichtung holt seinen Klon und spult ihn vor, bevor er
  antwortet, höchstens alle fünf Minuten.
- Reichweite „ausgewählte Kontakte“ (`listed`, mit `contacts` in `account_update`): Ein Konto erreicht genau die
  Konten, die es nennt.
- Ein neuer Bot richtet sich in seinem Chat selbst ein: Die Vorlage „Im Chat einrichten“ (Standard) braucht nur einen
  Namen und einen Ordner; nach dem Speichern sieht sich der Bot den Ordner an, stellt ein paar Fragen mit Optionen und
  füllt Arbeitsbereich, Rolle und Arbeitsanweisungen mit dem neuen Werkzeug `set_profile` selbst aus (auch für spätere
  Wünsche des Users), mit einer Zeile im Chat und allem editierbar in seinen Einstellungen (optionales `setup` in
  `bot_save`). Zuletzt bietet er ein Profilbild an: `make_avatar` führt den Generator des Editors für den Bot selbst aus
  (ein Foto mit 512 Pixeln mit dem Schlüssel des Bildmodells, ab Nano Banana 2; sonst das gezeichnete SVG, so wie es
  ist), mit einem Wunsch für das Bild (`wish` im Vorschlag). Jeder neue Bot macht das, auch einer aus einer anderen
  Vorlage (er überspringt, was die Vorlage gesetzt hat), und sein Chat öffnet sich direkt nach dem Speichern.
- Aufträge zwischen Bots kommen von selbst zurück: `message_bot` kehrt sofort zurück, und das Ergebnis trifft in der
  Unterhaltung, die den Auftrag gegeben hat, als neue Nachricht ein, mit der der Bot dort weitermacht, mit einer
  Benachrichtigung, egal wie lange der Auftrag dauert; `wait_for_reply=true` wartet weiterhin bis zu 20 Minuten. Eine
  Leiste über der Eingabe nennt, auf wen der Chat seit wann wartet, öffnet diesen Chat und beendet das Warten oder
  bricht den Auftrag ab. Offene Aufträge überstehen einen Neustart, ein Auftrag an einen schlafenden Rechner geht
  hinaus, sobald er aufwacht, und ein Ergebnis für einen schlafenden Rechner wartet beim Ziel, bis es bestätigt ist
  (neue Peer-Daten `job_feedback`, `job_ack`, `job_cancel`; das `job_done` eines älteren Ziels zählt ebenfalls).
  `list_conversations` und `conversation` von `message_bot` geben einer bestimmten Unterhaltung einen Auftrag, auch
  einer anderen desselben Bots; Schleifen werden an den Chats entlang der Kette erkannt (#43).
- „Rechner-Sitzungen“ im „+“-Menü (VS Code und Terminal): die Sitzungen aller Ordner auf jedem wachen Rechner, neueste
  zuerst, zum Lesen, live Mitverfolgen und Fortsetzen mit dem Bot, in dessen Ordner sie liegen. Die Liste auf der Seite
  eines Bots bleibt bei seinem Ordner. `vscode_sessions` und `vscode_open` funktionieren dafür ohne `botId`; ein
  älteres Backend antwortet mit einem Fehler, den die Liste für diesen Rechner anzeigt.
- Codex-Sitzungen aus seiner VS-Code-Erweiterung und CLI in beiden Listen, markiert mit „Codex“: lesen und live
  mitverfolgen und eine als Abzweig in einer Unterhaltung auf Codex fortsetzen (der App-Server listet, liest und forkt
  sie; optionales `engine` in `vscode_open`, `vscode_adopt` und den Listeneinträgen).
- „Offene Änderungen“ sagt, seit wann ein Repo etwas offen hat: die neueste Änderung seiner Dateien, bei einem mit nur
  ungepushten Commits der letzte Commit (`since` in `GitRepo`, optional; ältere Backends schicken keines) (#46).
- Ein Klon, den Git mangels Zugangsdaten verweigert (ein privates Repository), sagt, wohin das Git-Token gehört, mit
  einem Button zu den Einstellungen des Rechners des Bots bei „Pushen mit Git“ (`credentials` in `folder_cloned`)
  (#38).
- Beim Löschen eines Bots kann auch sein Arbeitsordner gelöscht werden: Der Löschdialog fragt zuerst den Rechner des
  Bots und bietet „Auch den Arbeitsordner löschen“ an, wenn kein anderer Bot irgendeines Kontos dort darin, darunter
  oder darum herum arbeitet, er selbst kein erlaubter Ordner und kein Ordner für Bots ist und keine Arbeit enthält, die
  nicht auf einem Git-Server liegt; sonst bleibt das Kästchen mit Begründung aus (`folder_delete_check`, `deleteFolder`
  in `bot_delete`; ein älteres Backend behält den Ordner) (#36).
- `set_avatar`: Auf Wunsch setzt ein Bot sein eigenes Profilbild aus einer PNG-, JPEG-, WebP- oder GIF-Datei seines
  Ordners (bis 300 KB, an den Bytes erkannt, kein SVG); sein Chat sagt das (#44).
- Screenshots und ein kurzes Demo-GIF in beiden READMEs, aus Demodaten erzeugt mit `npm run screenshots` (#12).
- Desktop-App unter Linux: „Ohne Anmeldung ausführen“ startet das Backend als systemd-User-Dienst `openfolk-backend`
  mit Lingering, sodass sich ein geweckter Rechner ohne Anmeldung meldet (das .deb-Paket; das AppImage kann das
  nicht). `docs/running.md` zeigt denselben Dienst für einen Checkout und warum ein Mac eine Anmeldung braucht (#11).
- Ein Weck-Agent für ein Relay auf einem Server: `WAKE_METHOD=agent` mit `WAKE_AGENT_TOKEN` und
  `wake-agent/wake-agent.mjs` auf einem kleinen Gerät im Heimnetz (ein Raspberry Pi, ein NAS), das sich selbst mit dem
  Relay verbindet und dort das Wake-on-LAN-Paket sendet, ohne dass am Router ein Port geöffnet wird. Es bekommt immer
  nur „wake <MAC>“ für die Rechner in `WAKE_MACHINES`; eine Datei, Node 22, keine npm-Pakete, Einrichtung in
  `wake-agent/README.md`. Die Compose-Dateien reichen die Weck-Einstellungen an das Relay durch (#45).

### Geändert
- Die Einstellungsseite ohne ihre Erklärtexte unter den Feldern; Hinweise zu einem Zustand bleiben (alle Rechner
  schlafen, kein Anbieter eingeschaltet, kein Herunterfahren in dieser Einrichtung, die Home-Bildschirm-App des
  iPhones). „Über“ ohne das Emoji, und seine Versionshinweise nutzen die Breite eines breiten Bildschirms.
- Das Abmelden führt zu einer Auswahl der Konten auf diesem Gerät: Ein Tipp meldet ohne Passwort wieder an, „Mit einem
  anderen Konto anmelden“ öffnet das Formular. Ein Konto, das 30 Tage nicht das aktive war, verliert seinen Schlüssel
  auf dem Gerät und fragt wieder nach seinem Passwort; das „⋮“-Menü einer Zeile vergisst das Konto. „Abmelden“ steht
  ganz unten in den Einstellungen, unter dem angemeldeten Konto. Das Kontomenü der Seitenleiste erscheint jetzt auf
  jedem Relay mit Konten; ein Admin legt ein neues Konto aus diesem Menü oder der Auswahl an, und das Gerät ist sofort
  dort angemeldet.
- Die Kontenliste sieht aus wie die Geräteliste, mit höchstens zwei Buttons rechts: „Wechseln“ oder
  „Einladungslink erstellen“ und „Einrichten“. „Einrichten“ enthält das Konto selbst (seinen Namen, jetzt von einem
  Admin änderbar, Adminrechte, „Nur Admins“, Löschen) und, bei einem Konto ohne Adminrechte, seine Bots auf dem
  eigenen Rechner der Person, jeder zugeklappt zu einer Zeile mit Repository und Stufe. „Ein Konto oder Relay
  hinzufügen“ fragt zuerst nach dem Namen der neuen Person, und das Anlegen eines Kontos öffnet nicht mehr sofort
  dessen Einladung. Dialoge nutzen mehr von einem breiten Bildschirm.
- Desktop-App: Strg und + oder - zoomt mit jedem Tastaturlayout (die +-Taste einer deutschen Tastatur tat nichts),
  auf dem Ziffernblock und mit Strg und Mausrad; Strg+0 setzt zurück. Die Stufe bleibt über Starts und Seiten hinweg.
- Das Verschieben eines Bots auf einen anderen Rechner fragt nichts mehr: Ein Tipp auf den Rechner verschiebt ihn, ein
  schlafender Rechner wird dafür geweckt, und Arbeit, die noch nicht auf dem Git-Server liegt, kommt von selbst mit
  (auf dem bisherigen Rechner mit git stash beiseitegelegt); der Toast sagt, was passiert ist. Die App schickt
  `bot_move` nicht mehr mit `dryRun`.

### Behoben
- Das Löschen eines Kontos konnte das Backend eines Rechners beenden, der es bediente: Noch unterwegs befindlicher
  Verkehr des Kontos (seine sich schließenden Browser) ließ das Backend es erneut bedienen, obwohl seine Daten weg
  waren. Solcher Verkehr findet jetzt niemanden mehr.
- Ein Testlauf der Desktop-App (`scripts/desktop-smoke.mjs`) registriert sich nicht mehr anstelle der installierten
  App für `openfolk://`-Links.
- Beim Öffnen der Web-App blieb manchmal nur eine leere Seite mit einem nackten Suchfeld: Wenn eines ihrer Module
  nicht lud (eine Netzlücke beim Aufwachen des Handys, das Relay startete während eines Deployments neu), startete
  nichts. `boot.js` lädt die Seite jetzt neu, bis zu dreimal innerhalb von zwei Minuten, und sagt es dann mit einem
  Button „Neu laden“.
- Desktop-App: Der Dialog „Update bereit“ öffnet sich einmal pro Version; die sechsstündlichen Prüfungen und „Nach
  Updates suchen“ stapeln sich nicht mehr übereinander (#58).
- Desktop-App unter Windows: Der Dialog „Update bereit“ sagt, dass die Installation nach Administratorrechten fragt,
  auch wenn sie beim Beenden läuft (#58).
- Desktop-App: Ein fehlgeschlagenes „Nach Updates suchen“ sagt in zwei kurzen Zeilen, warum jede Quelle scheiterte
  (openfolk.app und GitHub), statt der ganzen Meldung von electron-updater mit Antwort-Headern und dem Feed (#57, #58).

### Sicherheit
- Die Desktop-Apps werden mit minimatch 11 gebaut, wo electron-builder 9.x und 10.x mitbrachte (GHSA-g3hv-75wg-m249,
  ein Denial of Service durch ein präpariertes Muster); es lief immer nur beim Bauen, nicht in der App.

## [0.4.0] - 2026-11-08

### Neu
- Ordner in der Chatliste: „+“ → „Neuer Ordner“; ein Bot oder eine Gruppe kommt über ihr Menü („Ordner“) oder ihre
  Einstellungen hinein. Ein Tipp auf die Überschrift klappt den Ordner zu, ein langer Druck benennt ihn um oder löscht
  ihn. Laufende Bots und ungelesene Antworten stehen derweil oben; Ordner werden wie Bots zwischen den Rechnern
  synchronisiert.
- Ein Satz von 24 fertigen Profilbildern: „KI-Avatar“ im Bot-Editor öffnet ihn zuerst, das Bildmodell ist der letzte
  Eintrag. Gezeichnet von `npm run avatar-set` nach `webapp/avatars/`.
- `FIRST_DEVICE_CODE` für ein Backend in einem Container: Der Code für das erste Gerät des Hauptkontos lässt sich
  vorab setzen und an jemanden weitergeben, der nur mit einem Handy anfängt. Er bleibt aus dem Log; die ersten
  Schritte in einem Container beginnen jetzt mit dem API-Schlüssel und den Gerätecodes, die keinen Computer brauchen.
- Eine Leiste über Codeblöcken in Antworten mit der Sprache, „Kopieren“ und Zeilenumbruch (#55, von @SvenvanB).
- Ein Zahnrad im Chatkopf öffnet die Seite des Bots oder den Editor der Gruppe, wie ein Tipp auf den Titel (#50, von
  @SvenvanB).
- Bots ohne Projektordner: Bleiben Ordner und Repository leer, bekommt der Bot einen nach ihm benannten Ordner im
  Ordner für Bots seines Rechners (#37). Die Ordnerauswahl legt einen neuen Ordner unter dem angezeigten an (#35).
  Beides läuft über den neuen Frame `folder_create`; ein älteres Backend sagt, dass ein Ordner einzutragen ist.
- Das Backend-Image mit Sprachnachrichten: jedes Tag von `ghcr.io/openfolk/openfolk-local` auch als `-voice`, mit
  Python und faster-whisper auf der CPU (`local/Dockerfile.voice`, #41).
- `docs/running.md` sagt, in welcher Reihenfolge Relay, Backends und Apps zu aktualisieren sind und wie sich ein
  Desktop-Fenster im Modus „Relay-Adresse“ nach dem Umzug auf `openfolk://app` neu anmeldet (#40).
- Sprachunterhaltung: Der Button neben dem Mikrofon öffnet eine Seite, auf der du freihändig mit einem Bot sprichst.
  Die Aufnahme geht nach einer Pause hinaus, die Antwort wird vorgelesen (was der Bot vor einem Werkzeug sagt, sofort)
  und das Mikrofon öffnet sich wieder; ein Tipp auf das Bild schickt sofort ab oder stoppt die Stimme. Der Bot wird
  gebeten, kurz zu antworten.
- Mit „OpenAI Realtime“ in den Einstellungen und einem OpenAI-Schlüssel läuft die Sprachunterhaltung über
  `gpt-realtime-2.1` (oder mini) wie bei ChatGPT: Unterbrechen funktioniert, OpenAI spricht die Antwort des Bots. Das
  Backend öffnet die Verbindung mit dem gespeicherten Schlüssel; dafür braucht es Backends dieser Version.
- Vorlesen auf dem Rechner des Bots: „Der Rechner des Bots“ als Stimme in den Einstellungen liest mit Piper vor,
  kostenlos und offline, eine männliche und eine weibliche Stimme pro Sprache; „Automatisch“ nimmt sie, wenn kein
  Schlüssel gespeichert ist. Dafür müssen Sprachnachrichten auf dem Rechner eingerichtet sein, deren Einrichtung jetzt
  `piper-tts` installiert und die Stimmen lädt; eine eigene Umgebung braucht `pip install piper-tts`, was die Zeile des
  Rechners in den Einstellungen sagt.
- Eine eigene Stimme pro Bot: Der Editor listet die Stimmen des Anbieters, der gerade vorliest (OpenAIs 13, Geminis
  30, Pipers pro Sprache), mit „Anhören“ für eine Probe; sie wird pro Anbieter gespeichert, ein anderer Anbieter liest
  mit der Art (männlich oder weiblich). Die Sprachunterhaltung über OpenAI Realtime übernimmt sie ebenfalls, wo die
  Realtime-Modelle sie haben.
- Das Vorlesen mit der Stimme des Geräts wählt anhand der Namen der Systemstimmen eine der Art des Bots (männlich oder
  weiblich); ohne eine solche liest eine andere mit veränderter Tonhöhe, und ein Hinweis sagt, wie man eine lädt.

### Geändert
- Der Code für ein erstes Gerät funktioniert nur einmal: Nachdem ein Gerät des Hauptkontos mit dem Backend gesprochen
  hat, öffnet er nichts mehr, auch solange kein Gerät am Relay angemeldet ist.
- Fragen und Hinweise sind HTML-Dialoge der App statt `confirm()` und `alert()` des Browsers (#48, von @SvenvanB).
- Das Löschen eines Bots oder einer Gruppe fragt in einer „Gefahrenzone“, die auflistet, was geht und was bleibt,
  nach dessen Namen (#49, von @SvenvanB).
- Von der Seite des Bots aus öffnet sich der Editor im Seitenbereich anstelle der Seite, die nach dem Speichern neu
  gezeichnet wird (#56, von @SvenvanB).
- Antworten eines Bots füllen die Breite ihrer Spalte (#54, von @SvenvanB).
- Der Schalter fürs Vorlesen von Antworten steht neben der Stimme, zu der er gehört (#53, von @SvenvanB).
- Anmeldung und Kopplung benennen ihre Geheimnisse getrennt: Relay-Passwort, Schlüssel und Kopplungslink (#52, von
  @SvenvanB).

### Behoben
- Der Dialog „Schlüssel nötig“ nimmt den ganzen Kopplungslink an, wie sein Text sagt, nicht nur den Schlüssel (#47
  von @SvenvanB, behebt #42).
- Der obere Teil der Anmeldeseite bleibt in einem niedrigen Fenster erreichbar (#51, von @SvenvanB).

## [0.3.0] - 2026-11-06

### Neu
- Chats mit Personen: „+“ → „Person“ schreibt an ein anderes Konto auf demselben Relay, ein Teammitglied oder einen
  Kunden, mit Dateien, Sprachnachrichten, Benachrichtigungen, Ungelesen, Favorit, Stummschaltung und Suche. Jede Seite
  behält ihre eigene Kopie. Personenchats und Kundenkonten brauchen das Relay dieser Version; aktualisiere es
  zusammen mit den Apps.
- Kundenkonten: „Kunde: chattet nur mit den Admins“ beim Anlegen eines Kontos, oder „Nur Admins“ und „Erreicht alle“
  in der Liste, sodass ein Kunde sein Team erreicht und keinen anderen Kunden.
- Übergabe von einem Bot an eine Person: „Übergeben an“ in den Einstellungen des Bots gibt ihm das Werkzeug
  `hand_over`; die Person bekommt die Zusammenfassung des Bots und eine Benachrichtigung, der User einen Button
  „Weiter mit …“ im Chat des Bots.
- Push-Arten „Nachricht von einer Person“ und „Ein Bot übergibt dir einen Chat“.
- Slash-Befehle: „/“ am Anfang einer Nachricht im Chat eines Bots listet die Befehle von Claude Code für seinen Ordner
  (deine eigenen, die des Projekts, die von Plugins, ein paar eingebaute). Eine Nachricht, die mit `/name` beginnt,
  erreicht den Bot ohne vorangestelltes Zitat, Delegation oder Gruppenhinweis, sodass Claude Code sie ausführt, auch
  in Gruppen und Routinen.
- Desktop-App: „Diesen Rechner auch mit meinem Relay-Server verbinden“ funktioniert auch per QR-Code. Die
  Einrichtungsseite zeigt einen Code für die Adresse des Relays, ein angemeldetes Handy scannt ihn und bestätigt, und
  der Rechner tritt bei, ohne einen Link zu kopieren.
- Das Verschieben eines Bots auf einen anderen Rechner braucht keinen Ordner und kein Repository mehr: ein Tipp auf
  den Rechner und eine Bestätigung. Jeder Rechner hat in seinen Einstellungen einen „Ordner für Bots“, der Rechner
  eines Bots merkt sich, wo der Bot darunter liegt, und sein Repository, und der neue Rechner legt den Bot an
  dieselbe Stelle unter seinem eigenen Ordner für Bots, klont das Repository oder legt den Ordner an. Der Dialog mit
  beiden Feldern bleibt für den Fall, dass die Stelle dort belegt ist. Die Klone des Bot-Editors landen ebenfalls im
  Ordner für Bots.

### Behoben
- VS-Code-Sitzungen eines Bots, dessen Ordner hinter einer Junction oder einem Symlink liegt oder einen sehr langen
  Pfad hat, werden wieder gelistet und verfolgt: OpenFolk benennt den Transkriptordner so wie Claude Code (aufgelöster
  Pfad, bei 200 Zeichen gekürzt plus ein Hash, `CLAUDE_CODE_PROJECT_DIR_NAME`).

### Sicherheit
- Umzug auf ein eigenes Relay: Die Seite folgt dem Link vom Backend nur, wenn er zu dem Relay führt, das im Formular
  eingegeben wurde (http oder https), nie woandershin.

## [0.2.1] - 2026-11-04

### Neu
- Desktop-App: „Erlaubte Ordner …“ im Tray- und App-Menü wählt die Ordner, in denen Bots arbeiten dürfen
  (`ALLOWED_ROOTS` in der `.env` des Profils), auch auf der Einrichtungsseite für „auf diesem Rechner starten“; das
  Speichern startet das Backend neu, sobald kein Bot arbeitet. Eine neue Installation ohne Wahl bekommt einen eigenen
  Ordner (`<Benutzerordner>/OpenFolk`) statt des ganzen Benutzerordners; eine Installation, die schon lief, behält den
  Benutzerordner, schriftlich festgehalten, und das Fenster warnt, dass er weit gefasst ist (von @SvenvanB).
- Ein Bot, dessen Ordner abgelehnt wird, nennt den Ordner und die erlaubten getrennt und sagt, wie man mehr erlaubt,
  in der Desktop-App mit ihrem Menü (von @SvenvanB).
- „Über“ am Ende der Einstellungen nennt in jeder App (Browser, Desktop, Handy) die Version von OpenFolk; ein Klick
  zeigt, was darin neu ist, die früheren Versionen eingeklappt darunter. Darunter die Version der Desktop-App, die
  Protokollversion der Web-App und, pro verbundenem Backend, dessen Protokollversion und Start (von @SvenvanB).
- Die Version steht neben dem Namen oben in der Seitenleiste; ein Klick zeigt, was darin neu ist.
- Nach dem Umzug auf ein Relay auf einem Server sagt die App einmal „Umgezogen nach <relay>“, wenn sie dort angemeldet
  ist (von @SvenvanB).
- `docs/running.md` erklärt, welche Schritte die Desktop-App ohne die `npm run …`-Befehle eines Checkouts erledigt,
  die erlaubten Ordner eines Rechners (`ALLOWED_ROOTS`) und wie Git pusht, ohne dass jemand eine Abfrage beantwortet
  (ein Token in den Rechner-Einstellungen, SSH-Schlüssel aus einem Agent oder dem macOS-Schlüsselbund); die deutsche
  README hat eine Anleitung in fünf Schritten für ein eigenes Relay. Beide READMEs sagen, in welcher Reihenfolge man
  eine Person in ein neues Konto einlädt, dass der Kontoname in der Seitenleiste das aktive Konto ist und dass
  OpenFolk die IDE begleitet, nicht ersetzt.
- Desktop-App: „Automatisch nach Updates suchen“ direkt unter „Nach Updates suchen“ schaltet die automatischen
  Prüfungen und Downloads ohne Neustart aus und ein; eine Prüfung aus dem Menü funktioniert in beiden Fällen (von
  @SvenvanB).
- Die Farbe deiner eigenen Nachrichten lässt sich unter „Darstellung“ aus acht wählen, pro Gerät; Grün bleibt der
  Standard (von @SvenvanB).
- Auf einem iPhone oder iPad in einem Safari-Tab sagen die Einstellungen, dass nur die Home-Bildschirm-App
  Benachrichtigungen bekommt und dass das Gerät dort neu gekoppelt werden muss (von @SvenvanB).
- Die Statuszeilen sagen, ob die Verbindung lokal ist oder über welches Relay sie läuft (von @SvenvanB).
- Ein Stift im Kopf der Seite eines Bots öffnet seinen Editor (von @SvenvanB).

### Geändert
- Eine zweite Backend-Anmeldung unter einem verbundenen Namen von derselben Adresse ist ein Neustart (ein Container,
  der neu deployt wird, das zweimal gestartete Backend): weiterhin abgelehnt, aber nicht mehr als Sicherheitshinweis
  gepusht; der Hinweis für eine andere Adresse nennt die Adresse als Grund.
- Die Einrichtungsseite des Desktops beschriftet ihre drei Wege mit A bis C (auf diesem Rechner starten, diesen
  Rechner auch mit meinem Relay-Server verbinden, nur anzeigen), erklärt Bot, Backend und Relay-Server und fragt vor
  „nur anzeigen“ nach, weil die App dann keine Bots auf diesem Rechner ausführt (von @SvenvanB).
- Die Desktop-Apps laufen auf Electron 44.10.2 (vorher 44.7.0).
- Der Kopf der Seite eines Bots bleibt sichtbar, während die Seite scrollt (von @SvenvanB).
- „Neue Unterhaltung“ sagt, wofür sie da ist: eine frische Sitzung desselben Bots ohne den Verlauf der anderen Chats,
  im „+“-Menü, in ihrem Tooltip und in der leeren Unterhaltung (von @SvenvanB).
- Der Bot-Editor markiert seine Pflichtfelder: Name und einen Ordner oder ein Repository (von @SvenvanB).
- Der Kontoname neben dem Titel in der Seitenleiste sagt in seinem Tooltip, dass er das aktive Konto ist, und wechselt
  auf Tipp; die Liste eines Geräts mit mehreren Konten war ohne ihn schwer zu lesen.
- „Sprachnachrichten einrichten“ lädt das Sprachmodell als eigenen Schritt, mit seiner Größe, sodass die erste
  Sprachnachricht nicht mehr auf einen Download von bis zu 1,6 GB wartet; es installiert die CUDA-Bibliotheken auch,
  wo `nvidia-smi` nicht im PATH liegt, und ein Python des Rechners, das faster-whisper schon hat, wird so genutzt, wie
  es ist.
- Das Log eines Containers nennt den Code für ein erstes Gerät nur, bis sich ein Gerät des Hauptkontos verbunden hat,
  und eine Engine, die bloß nicht angemeldet ist (Copilot auf einem Rechner, der es nicht nutzt), schreibt nicht mehr
  bei jedem Start eine Zeile ins Log.
- „Über“ in den Einstellungen nennt die Version von OpenFolk, die jedes verbundene Backend ausführt (`version` in
  `backend_status`, optional; ältere Backends zeigen wie bisher ihre Protokollversion).
- Ein abgelehnter Bot-Ordner kommt mit dem Ordner und den erlaubten als Felder der Antwort (`refused` in
  `folder_checked` und `folder_cloned`), sodass die App sie nicht mehr aus einer englischen oder deutschen Meldung
  herauslesen muss.

### Behoben
- Desktop-App: Das Schließen von „Einrichtung ändern“ ohne Wahl brachte beim nächsten Klick auf das Tray- oder
  Dock-Symbol die Einrichtungsseite statt des Chats zurück (von @SvenvanB).
- Desktop-App: Nach dem Update auf 0.2.0 zeigte das Fenster die Anmeldeseite statt des Chats, weil der Speicher der
  Web-App mit ihrer neuen Adresse umgezogen war; „auf diesem Rechner“ bemerkt jetzt die fehlende Anmeldung und koppelt
  das Fenster neu. Ein Relay vor 0.2.0 lehnt die neue Adresse der App ganz ab: Mit einem solchen Relay zeigt das
  Fenster wie bisher die Web-App, die das Relay ausliefert, angemeldet wie bisher, bis das Relay aktualisiert ist.
  „Dieses Fenster neu anmelden“ tat nichts, solange das Fenster die App zeigte.
- Claude Code, angemeldet mit `CLAUDE_CODE_OAUTH_TOKEN` (aus `claude setup-token`), gilt als angemeldet; die ersten
  Schritte fragten nach einer Anmeldung.
- Eine Sprachnachricht auf einem Rechner ohne eingerichtete Sprachnachrichten sagt das sofort, statt nach drei
  Minuten mit „Whisper startet nicht“ zu enden; ein noch herunterzuladendes Sprachmodell bekommt eine halbe Stunde,
  und wenn die CUDA-Bibliotheken fehlen, läuft „automatisch“ auf der CPU, statt zu scheitern.
- Der Git-Host unter „Pushen mit Git“ nimmt eine Adresse (`https://git.example.com/…`) an und behält ihren Hostnamen;
  sie wurde mit „Invalid string“ abgelehnt. Geänderte Git-Zugangsdaten erreichen die laufenden Sitzungen der Bots bei
  ihrem nächsten Durchgang statt erst nach einem Neustart des Backends.
- Das Speichern eines Bots mit einem Repository und einem Ordner, der existiert, aber keinen Klon davon enthält (leer
  nach einem fehlgeschlagenen Klon), klont in den Ordner oder sagt, warum es nicht geht, statt den Bot ohne sein
  Repository zu speichern.
- Ein falscher `E2E_KEY` nennt das erwartete Format und das, was er bekommen hat; eine Byte-Order-Mark,
  Anführungszeichen oder unsichtbare Zeichen um einen kopierten Schlüssel zählen nicht mehr mit.
- Die Log-Zeile über eine fehlende Claude-Anmeldung eines anderen Kontos nennt das Konto und seinen Befehl.

## [0.2.0] - 2026-11-04

### Neu
- `docker-compose.coolify.yml` betreibt Relay und Backend in Coolify aus den fertigen Images, ohne Host-Port und mit
  einem Einrichtungscode, den Coolify erzeugt; `docker-compose.server.yml` baute dort beide Images auf dem Server.
- „Immer für diesen Bot“ auf der Freigabekarte eines externen MCP-Werkzeugs: Das Werkzeug fragt für diesen Bot nicht
  mehr nach, auf jedem Rechner. Der Bot-Editor listet diese Werkzeuge; entfernst du den Haken bei einem, fragt es
  wieder.
- In den Desktop-Apps lässt sich der rechte Rand der Chatliste ziehen, um ihre Breite zu ändern (260 bis 640 px); die
  Breite bleibt gespeichert, ein Doppelklick stellt sie zurück.

### Geändert
- Das Stummschalten eines Bots oder einer Gruppe ist aus den Push-Einstellungen auf seine Seite und ins Menü der
  Liste gewandert („Stummschalten“, neben dem Favoriten).
- Ein Block „Konten“ in den Einstellungen für alles, was eine Anmeldung ist: eine nach Relay gruppierte Liste mit den
  Konten dieses Geräts (wechseln, entfernen) und, für einen Admin, allen anderen auf dem Relay (Einladung, Admin,
  löschen); ein einziges „Hinzufügen“ nimmt eine Einladung, einen Kopplungslink eines anderen Relays, eine Adresse
  oder, für einen Admin, eine neue Person; der Schalter für die gemeinsame Liste steht darunter. Die Blöcke „Relays“
  und „Alle Konten“ sowie „Bei einem anderen Konto anmelden“ im Menü der Seitenleiste sind weg; das Hauptkonto hat
  nichts Eigenes mehr zu bearbeiten; das Abmelden bleibt unter „Geräte und Sicherheit“. Die Einstellungen sind eine
  Seite wie die Repo-Seite (ein Kopf mit dem Titel, der Inhalt über die ganze Breite), ohne Symbole in den
  Überschriften; die Zurück-Pfeile der Seiten erscheinen nur auf dem Handy. Etwas dort hinzuzufügen (einen
  KI-Schlüssel, eine Person oder einen Link, einen Rechner, ein Gerät) öffnet einen kleinen Dialog wie der Bot-Editor
  statt eines Formulars innerhalb der Seite.
- Die Desktop-Apps holen ihren Update-Feed von openfolk.app, direkt von GitHub, wenn das nicht antwortet. Die erste
  Prüfung eines Tages zählt die Installation anonym (Tagessummen pro System und Version, keine IP, keine Kennung,
  öffentlich unter `openfolk.app/update/stats.json`); „Diese Installation anonym zählen“ im Menü schaltet das ab.
- Das Verschieben eines Bots auf einen schlafenden Rechner fragt, bevor dieser geweckt wird; abgelehnt, wird nichts
  geweckt und das Verschieben nicht gestartet.
- Die Konto-Einstellungen erklären sich selbst: Die Anmeldung dieses Geräts bei einem anderen Konto hat einen eigenen
  Abschnitt, die Liste und das Formular für neue Konten sagen, was ein Einladungslink und das Adminrecht bewirken, und
  die Buttons nennen, was sie erzeugen.

### Behoben
- „Rechner hinzufügen“ und der zweite Faktor in den Einstellungen blieben leer, sobald das Gerät den
  Ende-zu-Ende-Schlüssel hatte: Die Web-App verwarf die eigenen Antworten des Relays als unverschlüsselt (#17).
- Die Zeile eines Bots in der Chatliste wächst nicht mehr, wenn sie offene Git-Änderungen, weitere Unterhaltungen,
  eine Warteschlange oder ein Stumm-Zeichen zeigt; diese Markierungen teilen sich eine Zeile.

### Sicherheit
- Die Konnektoren des claude.ai-Kontos, mit dem Claude Code angemeldet ist (Gmail, Google Drive und andere),
  erreichen die Sitzungen der Bots nicht mehr. Sie kamen mit dem Login, sodass ein Bot, der eine präparierte Seite oder
  Datei las, dazu hätte gebracht werden können, Mails oder die Variablen eines Servers zu lesen. „Konnektoren“ in den
  Einstellungen eines Rechners lässt sie wieder zu.
- In *riskant* fragt jeder Aufruf eines externen MCP-Werkzeugs nach, auch solche namens get, list, search oder read:
  Der Name sagt nichts darüber, was zurückkommt. Die MCP-Ressourcen-Werkzeuge (`ListMcpResourcesTool`,
  `ReadMcpResourceTool`) und Allow-Regeln in den Claude-Code-Einstellungen des Users überspringen die Freigabe nicht
  mehr.
- `docs/running.md` erklärt, dass ein Container die Ports des Hosts über das Docker-Gateway erreicht, an der Firewall
  des Hosting-Anbieters vorbei.

## [0.1.2] - 2026-10-20

### Behoben
- Das Beenden der Desktop-App fragt nicht mehr, ob auf arbeitende Bots gewartet werden soll, während ein untätiges
  Backend noch herunterfährt.

### Sicherheit
- Das Relay speichert Passwörter (`USER_PASSWORD`, das beim Beanspruchen gesetzte Passwort, die Passwörter weiterer
  Konten) als gesalzene scrypt-Hashes statt SHA-256. Ein Relay, das `USER_PASSWORD` aus seiner Umgebung bekommt,
  braucht nichts. Ein mit `npm run claim` beanspruchtes Relay bleibt beansprucht und behält seine Backends, aber sein
  altes Passwort meldet nicht mehr an: Geräte per Link koppeln (`npm run pair`), oder `USER_PASSWORD` und
  `AGENT_TOKEN` setzen, oder `owner.json` löschen und es neu beanspruchen; das Start-Log des Relays sagt das. Ein Admin
  setzt das Passwort eines weiteren Kontos neu.
- Die Web-App lässt eine Chat- oder Rechner-ID wie `__proto__` aus einem Frame nicht mehr bis zu `Object.prototype`
  durch, und Antworten auf Namensvorschläge rufen nur die Vorschlags-Buttons auf, die sie kennt.

## [0.1.1] - 2026-10-20

### Behoben
- macOS: Die Desktop-App ist signiert und notarisiert; 0.1.0 erschien ohne Mac-Paket. electron-builder 26.17.0
  entsperrt seinen temporären Schlüsselbund mit dem richtigen Passwort, und die Lizenz ist in die Ressourcen der App
  gewandert.
- Ein Rechner, dessen Hostname länger als 32 Zeichen ist (auf Macs häufig), wurde vom Relay abgelehnt und verband sich
  nie; der Name wird passend gekürzt.
- Windows: Ein Bot, dessen Ordner hinter einem kurzen (8.3-)Namen, einer Junction oder einem Link liegt, wurde nicht
  als in seinem Repo arbeitend erkannt, sodass das Pullen aller Repos unter ihm pullen konnte.
- Die Einstellungen eines Rechners schlossen sich wieder, wenn direkt nach dem Öffnen eine Nachricht vom Backend
  eintraf.

## [0.1.0] - 2026-10-20

Erste öffentliche Version. Das Backend wird unter Windows 11 entwickelt und getestet; das Relay läuft überall, wo
Node 22 oder Docker läuft.

### Neu
- Web-App im Messenger-Stil (Handy zuerst, als PWA installierbar) für Bots, jeder mit Bild, Name, Rolle, Ton, Modell,
  Freigabestufe und einem Arbeitsordner auf einem Rechner. Englisch und Deutsch.
- Engines: standardmäßig Claude Code (Claude Agent SDK), OpenAI Codex sowie Cursor, GitHub Copilot, Google
  Antigravity und OpenCode über das Agent Client Protocol. „KI-Anbieter“ in den Einstellungen eines Rechners schaltet
  jede Engine ein oder aus und wählt Abo oder API-Schlüssel. Claude kann auf „Abo und API-Schlüssel, nach Regeln“
  laufen: Meldet das Abo sein Limit, laufen die Sitzungen mit dem Schlüssel weiter, bis es zurückgesetzt wird, bis zu
  einer Tagesobergrenze in US-Dollar.
- Die ersten Schritte enthalten die Anmeldung bei einem KI-Anbieter: Jeder Rechner meldet, welche Engines bereit sind,
  die Web-App zeigt den Befehl für Claude Code und startet die Gerätecode-Anmeldung von Codex und Copilot, sodass ein
  Backend in einem Container dafür kein Terminal braucht.
- Freigaben und Multiple-Choice-Fragen als Karten im Chat, Push-Benachrichtigungen an Browser (Web Push) und die Apps
  (APNs, FCM), Auslastung der Abo-Zeitfenster.
- Gruppenchats, Aufträge von Bot zu Bot mit `message_bot` (pro Bot: „Kann Aufträge geben an“ alle Bots, ausgewählte
  Bots oder keine), Routinen mit optionalem Wecken und Herunterfahren des Rechners, Wissen für einen Bot, einen Ordner,
  eine Gruppe oder alle, Dateien in beide Richtungen, Sprachnachrichten, die auf dem Rechner transkribiert werden
  („Sprachnachrichten einrichten“ installiert faster-whisper).
- Bots durchsuchen mit `search_history` den Verlauf aller Chats auf ihrem Rechner und lesen einen Treffer mit
  `read_history` im Zusammenhang; die Suche der Web-App findet Einträge mit allen Wörtern einer Anfrage.
- Der Bot-Editor hat ein Ordner- und ein Repository-Feld; jedes füllt das andere, und das Speichern klont das
  Repository in den Ordner. Ein auf einen anderen Rechner verschobener Bot nimmt seine Sitzungen mit. „Offene
  Änderungen“ warnt, wenn einem Rechner die Zugangsdaten fehlen, um in eines der Repositories seiner Bots zu pushen.
- Mehrere Chats nebeneinander auf breiten Bildschirmen, jeder in einer eigenen Spalte; die Einstellungen öffnen sich
  als Bereich daneben.
- „Diesen Chat in der IDE öffnen“ und „… in einem Terminal“ auf dem Rechner (standardmäßig VS Code mit Claude Code
  für VS Code und `claude --resume`).
- `npm start` ganz ohne `.env`: Das Backend betreibt das Relay in seinem eigenen Prozess auf 127.0.0.1, erzeugt beim
  ersten Start jeden Schlüssel und öffnet die Web-App mit einem Kopplungslink. `npm run pair` erzeugt einen Link für
  ein weiteres Gerät, `npm run env` schreibt die erzeugten Werte für weitere Rechner in die `.env`.
- Ein eigenes Relay: Ohne Tokens gestartet, wartet es auf seinen Eigentümer und schreibt einen Einrichtungscode in
  sein Log; `npm run claim` (oder `RELAY_SETUP_CODE` in der Umgebung des Backends) beansprucht es. Fertiges Image
  `ghcr.io/openfolk/openfolk` für amd64 und arm64 und eine Vorlage für Unraid (`deploy/unraid/openfolk-relay.xml`).
- Das Backend als Linux-Container: das Image `ghcr.io/openfolk/openfolk-local` mit `docker-compose.local.yml` und
  `docker-compose.server.yml` für Relay und Backend auf einem Server, automatisch beansprucht. Die Ordner der Bots
  liegen in einem Ordner des Hosts (`WORK_DIR`), sodass sie sich über SSH oder mit VS Code Remote öffnen lassen.
- Weitere Rechner treten per Einladung bei: „Rechner hinzufügen“ in den Einstellungen, dann
  `npm run join -- "<link>"`; jeder bekommt ein eigenes Agent-Token, und „Abmelden“ trennt ihn wieder.
- Desktop-Apps für Windows, macOS und Linux (AppImage, .deb), die die Bots „auf diesem Rechner“ ausführen oder sich
  mit einem Relay verbinden und sich aus den GitHub-Releases aktualisieren, nachdem die Bots fertig sind. Apps für iOS
  und Android (Capacitor) um dieselbe Web-App.
- Anmeldung per QR-Code: Ein angemeldetes Gerät scannt den Code auf der Anmeldeseite eines neuen; die mobilen Apps,
  der Browser und die Desktop-App scannen mit der Kamera des Geräts.
- Releases enthalten die Desktop-Pakete, ihre Update-Feeds und eine `SHA256SUMS`, gebaut und per Smoke-Test geprüft
  von der CI auf jedem System.
- `npm install --omit=optional` lässt Codex und Copilot weg (etwa 600 MB).
- `PROTOCOL_VERSION`: Web-App und Backends melden, was sie sprechen, und sagen, welche Seite ein Update braucht.
- Der Anmeldeschritt der ersten Schritte öffnet ein Terminal mit Claude Code auf dem Rechner (die Desktop-Apps bringen
  Claude Code ohne ein `claude` im PATH mit) und nimmt statt eines Abos einen Anthropic-API-Schlüssel an.
- Umzug auf ein Relay auf einem Server aus der App heraus: Die ersten Schritte und die Einstellungen beanspruchen es
  mit dem Einrichtungscode aus seinem Log; das Backend zieht ohne Neustart um, und die Seite folgt, dort angemeldet.
- Desktop-App: „Diesen Rechner mit meinem Server verbinden“ auf der Einrichtungsseite lässt den Rechner mit dem Link
  aus „Rechner hinzufügen“ beitreten; unter Windows startet „Ohne Anmeldung ausführen“ das Backend ab Systemstart über
  eine geplante Aufgabe.
- Ein Backend in einem Container schreibt einen Code für das erste Gerät des Hauptkontos in sein Log; die Anmeldeseite
  nimmt ihn an („Code aus dem Server-Log“), solange es kein Gerät gibt, sodass das erste Gerät kein `docker exec`
  braucht.

### Geändert
- Eine neue Installation startet ohne eingeschalteten KI-Anbieter: Die ersten Schritte fragen, welche du nutzt, und
  nur diese starten. Bestehende Rechner behalten alle. Ein Rechner darf jetzt alle Anbieter ausgeschaltet haben.
- Benachrichtigungen, Geräte und Sicherheit sowie Konten sind Blöcke der Einstellungsseite statt eigener Seiten.
- Das Handy über Tailscale Serve ohne Server zu erreichen, wird nicht mehr angeboten; das Handy braucht ein Relay auf
  einem Server. Tailscale hält weiterhin die Verbindung des Backends zu einem solchen Relay aus dem Internet heraus
  (`docs/tailscale.md`).

### Sicherheit
- Das Relay speichert keine Nachrichten und hält keine Zugangsdaten für Modelle. Ende-zu-Ende-Verschlüsselung zwischen
  Geräten und Backends ist standardmäßig an (der Schlüssel wird beim ersten Start erzeugt, `E2E_KEY=off` schaltet sie
  ab); jeder verschlüsselte Frame trägt einen Zähler und seine Sendezeit, und doppelt zugestellte oder mehr als zehn
  Minuten abweichende Frames werden verworfen. Mit dem Schlüssel auf einem Gerät ignoriert die Web-App
  unverschlüsselte Frames von Backends.
- Das Relay speichert Passwort und Agent-Token nur als SHA-256-Hashes, beim Beanspruchen mindestens 16 Zeichen lang.
  Kopplungslinks, TOTP als zweiter Faktor (in der App eingerichtet, jeder Code nur einmal akzeptiert), Geräteschlüssel,
  die nach 90 Tagen ohne Nutzung ablaufen, optionale Beschränkung auf Tailscale. Der Kopplungslink mit dem
  Ende-zu-Ende-Schlüssel geht nur an ein interaktives Terminal, nie in eine Logdatei.
- Grenzen des Relays: 16 KB vor der Anmeldung, zehn nicht angemeldete Verbindungen pro Adresse, ein Client, der nicht
  mehr liest, wird getrennt, sobald 96 MB auf ihn warten. `/ws/client` lehnt fremde Webseiten ab (Origin).
  `X-Forwarded-For` zählt nur von einem Proxy an einer privaten oder Loopback-Adresse, sofern `TRUST_PROXY` nichts
  anderes sagt.
- Dateien gehen nur aus den Ordnern der Bots und den Uploads an die App, nie aus den Punktordnern unter Home; Links
  und Junctions werden vor jeder Prüfung aufgelöst, und der Ordner eines Bots wird vor jedem Auftrag gegen die
  `ALLOWED_ROOTS` des Rechners geprüft.
- Lesende Werkzeuge werden für `.env`-Dateien, Schlüssel und Zugangsdaten in jeder Freigabestufe verweigert; Vorlagen
  wie `.env.sample` bleiben lesbar. In „riskant“ wird ein Shell-Befehl in die Befehle zerlegt, die er ausführt, und
  jeder fragt nach, wenn er außerhalb des Bot-Ordners schreibt, ein Geheimnis liest, Code aus dem Internet ausführt,
  Pakete installiert oder mit erhöhten Rechten läuft. ACP-Aufrufe unbekannter Art fragen nach, statt durchzugehen.
- Peer-Daten zwischen Backends werden vor der Nutzung gegen ein Schema geprüft; Bot-Text wird ohne Klassen, IDs,
  Styles und `data-`-Attribute bereinigt; nur die mitgelieferte Einrichtungsseite der Desktop-App kann ihre
  Relay-Adresse ändern; die mobilen Apps lehnen eine einfache `http://`-Relay-Adresse ab.
- Dateien im Datenordner des Backends werden mit Modus 0600 geschrieben (Linux und macOS). Rekursives Löschen läuft
  über `removeTree`, weil `fs.rmSync` unter Windows mit Node 24 Verzeichnis-Junctions folgt.

[Unreleased]: https://github.com/OpenFolk/OpenFolk/compare/v1.8.0...HEAD
[1.8.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/OpenFolk/OpenFolk/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.8.0...v1.0.0
[0.8.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/OpenFolk/OpenFolk/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/OpenFolk/OpenFolk/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/OpenFolk/OpenFolk/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/OpenFolk/OpenFolk/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/OpenFolk/OpenFolk/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/OpenFolk/OpenFolk/releases/tag/v0.1.0
