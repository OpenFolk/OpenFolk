# OpenFolk: Funktionen

Was OpenFolk kann, Funktion für Funktion, geschrieben für die Menschen, die es benutzen. Jeder Abschnitt steht für
sich und lässt sich einzeln lesen, zitieren oder posten. Die englische Fassung ist [features.md](features.md), mit
denselben Abschnitten unter denselben Nummern. Installation und Betrieb beschreibt die [README](README.de.md).

## 1. Bots

Einen KI-Coding-Agenten im Terminal laufen zu lassen ist einfach. Fünf davon über mehrere Projekte, und dabei zu
wissen, welcher gerade auf dich wartet, ist es nicht. OpenFolk macht aus jedem Agenten einen Bot: einen Kollegen mit
Bild, Name, Rolle und Ton, der in einem festen Ordner arbeitet, zum Beispiel ein Bot je Repository.

Die Bots stehen in einer Liste wie die Chats eines Messengers. Du siehst auf einen Blick, wer arbeitet, woran, und
wer eine Antwort hat, die du noch nicht gelesen hast. Diese beiden Gruppen rücken in der Liste nach oben, sodass du
zuerst die Bots siehst, die dich brauchen.

Was auf dich wartet, trägt eine Sanduhr: eine Freigabe oder die Rückfrage eines Bots. Die Nachricht einer Person ist
nur als ungelesen markiert. Ein Chip mit Sanduhr oben in der Liste zählt diese Chats, auch auf dem Handy, und ein Tipp
öffnet den ältesten davon. Ein Bot, der einem anderen Bot einen Auftrag gegeben hat und auf die Antwort wartet, sagt
leise „wartet auf“ und den Namen. Die Favoriten oben zeigen unter dem Namen jedes Bots sein Aufgabenfeld.

Ein Bot arbeitet weiter, wenn du die App schließt. Ist er fertig oder braucht er eine Entscheidung, bekommst du eine
Benachrichtigung aufs Handy.

## 2. Einen Bot anlegen

Ein neuer Bot dauert eine Minute. „+“ öffnet eine kurze Seite, die nach Rolle, Name und einem Ordner oder der
Adresse eines Git-Repositorys fragt, mehr nicht. Unter der Rolle stehen fertige Vorlagen: CEO, Entwicklung, Cloud &
Hosting, Vertrieb, Support, Buchhaltung, Mail, Social Media, Website & Landingpages, Apps, Recherche, Produkt-Scout und
Community. Ein Tipp übernimmt die Rolle samt passenden Arbeitsanweisungen, die vor allem vor Versand und Veröffentlichen
nach deiner Freigabe fragen. Ein neuer Bot bekommt die Freigabestufe, die du im Setup für neue Bots eingestellt hast,
auch wenn ein anderer Bot oder eine Mission ihn anlegt. In der Desktop-App öffnet „Auswählen …“ für einen Ordner auf
diesem Computer den Ordnerdialog des Systems.

OpenFolk schlägt Vornamen vor, die zur Rolle passen, auf Wunsch weitere. Trägst du statt eines Ordners die Adresse
eines Repositorys ein, klont der Rechner es für den Bot. Ein Bot ohne eigenes Projekt, für Recherche oder
Brainstorming, lässt beide Felder leer und bekommt einen Ordner mit seinem Namen.

Nach „Anlegen“ öffnet sich der Chat des Bots, und den Rest macht er selbst: Er sieht sich seinen Ordner an, stellt
dir ein paar Fragen mit Optionen zum Antippen, schreibt Fachgebiet und Arbeitsanweisungen selbst und bietet zum
Schluss ein Profilbild an.

## 3. Das Profil eines Bots

Jeder Bot hat eine eigene Seite mit allem, was ihn ausmacht: Bild, Fachgebiet, Rolle, Ton, Modell, Freigabe-Stufe,
der Bereich der Liste, in dem er steht, die Bots, denen er Aufträge geben darf, und die Stimme, die seine Antworten
vorliest.

Für das Bild lädst du eines hoch, wählst den Agenten des Logos in Outfit und Farbe oder lässt, mit einem OpenAI- oder
Gemini-Schlüssel im Setup, das Bildmodell ein Foto machen („Mit KI erstellen“). „Vorschlag“ schlägt Name oder Rolle aus
dem vor, was der Ordner des Bots über das Projekt verrät. Ein Bot kann sein Bild auch selbst setzen oder erzeugen, wenn du ihn im Chat darum bittest.
Ohne Schlüssel eines Bildmodells zeigt „Mit KI erstellen“ auf Setup › Tresor › Tools.

Jeder Bot hat eine Akzentfarbe aus seinem Bild: Eine dünne Linie in dieser Farbe markiert seine Antworten und seine
Freigabekarten, so siehst du auf einen Blick, wer spricht. Je Gerät lässt sie sich unter Setup › Darstellung abschalten.

Die Seite ist dieselbe, egal aus welchem Chat des Bots du sie öffnest, und eine Suche oben findet beim Tippen Blöcke,
Felder, Fakten und Routinen. Sie listet auch die Skills, Commands und Konnektoren des Bots, seine Routinen und sein
Wissen; lange Listen zeigen die ersten drei und „Weitere zeigen“, das Wissen je Gruppe. Routinen, Skills, Regeln und
Fakten sind Karten derselben Art: Name und eine Zeile darunter; ein Tipp öffnet die Seite der Karte mit Details,
Aktionen und „Löschen“, dessen Tooltip sagt, was Löschen bedeutet. Die erste Antwort eines neuen Chats sagt, wie viel
Kontext die Sitzung geladen hat, welcher Anteil am Fenster das ist, und listet, was hineinging.

„Bot duplizieren“ legt eine Kopie unter neuem Namen an, mit demselben Profil, Modell, Ordner und Bild. Seine Routinen
kommen pausiert mit; Verlauf, Wissen und weitere Chats bleiben beim Original.

Ein Bot ohne eigenes Bild sieht aus wie das Logo: eine schlichte, flache Person in der Farbe des Bots, mit Hut und
Kleidung seiner Rolle.

Was du änderst, speichert sich selbst, hier und überall in der App: Das Feld zeigt einen grünen Rahmen mit Häkchen, sobald
der Rechner es bestätigt hat, oder Rot und „Nicht gespeichert“, wenn es nicht durchkam.

## 4. Freigaben im Chat

Ein Agent, der alles darf, ist ein Risiko, und ein Agent, der bei allem fragt, ist nutzlos. In OpenFolk wählst du je
Bot. In der Standard-Stufe fragt der Bot vor dem, was wehtun kann: Löschen, Pushen, Deployen, SSH, Dienste neu
starten, Schreiben außerhalb seines Ordners, Pakete installieren, Code aus dem Internet ausführen und vor jedem
Aufruf eines externen Dienstes.

Die Frage erscheint als Karte im Chat, auch auf dem Handy. Du gibst einmal frei, erlaubst es für den Rest der
Session oder lehnst mit einer Begründung ab, die der Bot liest und mit der er weiterarbeitet. Schreibst du beim
Freigeben einen Hinweis dazu, liest ihn der Bot direkt nach dem Schritt. Ohne Antwort wird nach
30 Minuten abgelehnt, und die Karte bleibt als abgelaufen im Chat stehen. Schreibst du statt einer Antwort eine neue
Nachricht, schließen sich die offenen Karten, nichts von dem Gefragten passiert, und deine Nachricht ist die nächste
Anweisung des Bots.

Eine Rückfrage mit Antworten zur Auswahl bleibt offen, bis du sie beantwortest oder verwirfst, egal was dazwischen
passiert: eine neue Nachricht, „Stopp“, ein Neustart. Stellt eine Routine eine, zieht ihr Lauf in einen eigenen Chat um;
so hat jede offene Entscheidung ihren Platz.

Eine Zeile auf der Karte sagt, welche Art Risiko es ist: „Nicht rückgängig zu machen“ (Löschen, Zurücksetzen,
Force-Push, Tabellen löschen), „Verlässt diesen Rechner“ (Push, Veröffentlichen, Deploy, SSH, ein Werkzeug eines fremden
Dienstes) oder „Ändert Anmeldung oder Sicherheit“ (Rechte, geplante Aufgaben, Geheimnis-Dateien). Selbst eine
abgelaufene Karte eines fremden Werkzeugs bietet noch „Beim nächsten Mal immer erlauben“ an, für dieses Werkzeug oder
seinen ganzen Dienst.

Manche Änderungen kommen immer als Vorschlag, egal auf welcher Freigabestufe. Will ein Bot eine Arbeitsanweisung
ersetzen, die er schon hat, zeigt er zuerst den neuen Text, mit „Übernehmen“ und „Jetzt nicht“. Ein Bot kann auch selbst
ins Setup eintragen, was er eingerichtet hat, etwa ein Relay oder einen Schlüssel; Harmloses speichert er sofort,
Freigabestufen, Anmeldungen, Engines, Ordner, Schlüssel und das Relay zeigen erst eine Karte mit „Übernehmen“ und „Jetzt
nicht“. Schlüssel kommen aus dem Tresor oder einer Datei, nie als Text im Chat.

Für Bots mit Claude schaltet „Plan“ oben in der Modellwahl einen Chat in den Planmodus: Der Bot liest und plant nur, der
Modell-Knopf zeigt „Plan“, und der Plan kommt als Karte „Diesen Plan umsetzen?“. Bestätigen beendet den Planmodus, und
der Bot legt los; Ablehnen mit Begründung lässt ihn weiter planen.

Zwei weitere Stufen decken die Ränder ab: Die eine fragt vor jeder einzelnen Änderung, die andere fragt nie. Reines Lesen fragt in keiner. Deine
geheimen Dateien und Schlüssel bekommt ein Bot in keiner Stufe zu lesen.

## 5. Rückfragen

Manchmal braucht ein Bot keine Erlaubnis, sondern eine Entscheidung: welcher von drei Wegen, welcher Name, welcher
der offenen Punkte zuerst. Er fragt mit einer Karte im Chat, die die Optionen als Knöpfe zeigt.

Ein Tipp antwortet. Passt keine der Optionen, hat die Karte ein Freitextfeld, und mit dem Mikrofon daneben sprichst
du die Antwort ein, statt sie am Handy zu tippen. Die Rückfrage kommt wie eine Freigabe
als Benachrichtigung, damit kein Bot stundenlang stillsteht wegen einer Entscheidung, die dich fünf Sekunden kostet. Im
Browser trägt die Benachrichtigung einer einzelnen Rückfrage ihre Optionen als Knöpfe: Ein Tipp öffnet OpenFolk und
antwortet sofort.

Dieselbe Karte steht für alles, was ein Bot von dir will: eine Auswahl, einen Text, den du freigibst oder änderst, bevor
er rausgeht, oder etwas, das nur du tun kannst, etwa ein Token eintragen. Sie sieht im Chat, oben im Reiter „Tasks“ und
auf dem Board gleich aus und funktioniert überall gleich; was du an einer Stelle gewählt hast, ist an den anderen gewählt.

Jede Karte hat höchstens einen Hauptknopf: „Antworten“, oder „Erledigt“ bei etwas, das du selbst tust. **Mehr Infos** unter
der Frage klappt den Hintergrund auf: warum der Bot fragt, was aus jeder Option folgt, wie sie aussähe. Alles andere steht
hinter **Mehr** neben dem Hauptknopf, jeweils mit einem Satz dazu:

- **Nachfragen** schickt deine Frage an den Bot. Er erklärt es im Chat, die Karte bleibt offen.
- **Später** legt die Rückfrage mit einem Tipp beiseite, ohne Erinnerung.
  Im Chat schrumpft sie auf eine Zeile, unter „Tasks“ wartet sie bei „Zurückgestellt“, und der Bot macht mit allem
  weiter, was nicht daran hängt.
- **Weitergeben** holt Rat von der Leitung deiner Bots oder einer Person. Du siehst den ganzen Text, bevor er rausgeht.
  Der Rat erscheint mit Begründung auf der Karte; die Entscheidung bleibt bei dir.
- **Immer so entscheiden** macht deine Antwort zur Regel für den Bot. Sie steht bei seinem Wissen, dort kannst du sie
  lesen und löschen.
- **Zur Stelle im Chat** und **In neuem Chat** gibt es unter „Tasks“: dorthin, wo der Bot gefragt hat, oder in einen
  neuen Chat, in dem nur diese Karte steht.
- **Verwerfen** schließt die Karte ohne Antwort. Wartet der Bot noch darauf, steht dort, dass er den Auftrag abbricht.

Was ein Bot empfiehlt, markiert er. „Empfehlungen übernehmen“ füllt das auf einer Karte mit mehreren Fragen aus; raus geht
nichts, bevor du auf „Antworten“ tippst, und ein Text zum Freigeben ist nie dabei. „Durchgehen“ unter „Tasks“ zeigt eine
offene Rückfrage nach der anderen, wartende Bots zuerst.

## 6. Benachrichtigungen

Dein Handy meldet sich, wenn ein Bot fertig ist, wenn eine Routine gelaufen ist, wenn ein Bot eine Freigabe braucht
oder eine Rückfrage hat, wenn ein Rechner aufgewacht ist, wenn ein Abo-Limit erreicht ist und wenn dir eine Person
schreibt. Jede Art lässt sich auf aus, leise oder an stellen, für alle deine Geräte auf einmal, geordnet danach,
wer sich meldet: Personen, Bots, Rechner und Abo. Einzelne Chats schaltest du stumm; eine Liste zeigt die stummen und hebt es
wieder auf.

Solange du an einem Computer arbeitest, bleibt das Handy still: Antworten und Routine-Ergebnisse brummen nicht in der
Tasche, während du ohnehin draufschaust. Freigaben und Rückfragen kommen erst nach drei Minuten durch, wenn bis dahin
niemand den Chat geöffnet oder geantwortet hat. Ein Schalter auf dem Handy stellt das ab, wenn du dort jede
Benachrichtigung willst.

Du bestimmst, wie viel eine Benachrichtigung der Mobile-Apps zeigt: den Namen des Bots oder nichts als „OpenFolk“.

Was auf deine Entscheidung wartet, steht oben im Reiter „Tasks“ im Block „Freigaben“: die Freigaben deiner Missionen
und der Bots, die in ihrem Chat warten, jede mit „Erlauben“ und „Ablehnen“ direkt dort, und Repos, die ein Rechner nicht
einfach aktualisieren konnte. Ein Tipp führt zur Mission oder zum Chat. Die Freigaben einer Mission stehen auch in ihrem
Chat, als Karten der Leitung. Das Abzeichen auf „Tasks“ zählt sie zusammen mit
deinen offenen Aufgaben; „Setup“ trägt kein Abzeichen.

Alle Aufgaben stehen an einem Ort: in der tasks.md im Ordner des Bots. Was ein Bot von dir braucht, etwa einen
Schlüssel oder eine Prüfung, ist dort ebenfalls eine Aufgabe, markiert mit „@du“ (auf Englisch „@you“). Du beantwortest
sie auf ihrer Karte oder hakst sie einfach ab, und der Bot macht weiter.
Hat ein Bot viel zu entscheiden, legt er es auf eine Karte: je ein Text, den du freigibst, änderst oder verwirfst, oder
eine Auswahl aus Optionen. Du entscheidest einzeln, kannst mittendrin aufhören und auf einem anderen Gerät weitermachen
und schickst alles auf einmal ab. Ein Text ohne deine Entscheidung ist nicht freigegeben, auch wenn du die ganze Karte
abhakst. Was sich inzwischen erledigt hat, nimmt der Bot wieder von der Karte; deine übrigen Entscheidungen bleiben.
Eine abgehakte Aufgabe bekommt den Tag („✅ 2026-12-06“); nach 14 Tagen verschiebt OpenFolk sie in eine tasks-done.md
daneben, nach Monaten, damit die tasks.md kurz bleibt und der Bot keine Geschichte mitliest. „Archiv einbeziehen“ auf
dem Board zeigt diese Aufgaben unter Erledigt und in der Suche.

Das Listen-Icon im Kopf eines Chats öffnet die Tasks des Bots: die tasks.md seines Ordners, wenn es eine gibt, in den Blöcken der Datei: nach Priorität oder wie
die Datei sonst gegliedert ist. Ein Tipp öffnet eine Aufgabe, das Kästchen links hakt sie ab. Abhaken verschiebt die Aufgabe sofort oben in den Erledigt-Block, Zurücknehmen oben in ihren alten Block, ohne den Bot. Eine neue Aufgabe, das Löschen (nach Rückfrage) oder das Verschieben in
einen anderen Block geht an den Bot, der es so in die Datei schreibt, wie sie es vorsieht, samt Nummern und
Übersicht. Ohne Datei legt der Bot auf Wunsch eine an.
Der Knopf hinter einer offenen Aufgabe übergibt sie dem Bot zur Umsetzung: in einem neuen Chat, mit dem
vollen Text der Aufgabe. Endet dieser Chat ohne offene Punkte für dich, wird die Aufgabe von selbst abgehakt. Ist eine
Prüfung wichtig, weil etwas nach außen geht oder der Bot es nicht selbst prüfen konnte, fragt er dich vorher, und die
Aufgabe wartet auf deine Antwort. Solange dieser Chat besteht, führt der Knopf dorthin.

Der Tab „Tasks“ zeigt die Aufgaben aller Bots auf einem Board: Offen, In Arbeit, Prüfen und Erledigt. Du schiebst keine
Karten, um es aktuell zu halten; sie wandern mit der Arbeit von selbst. Eine Karte zeigt Nummer, Priorität und
Fälligkeit der Aufgabe. Sortiere das Board nach Priorität oder Fälligkeit, oder eine Spalte für sich, und filtere es
auf einen Bot. Über dem Board stehen deine Ziele: je Ziel Soll und Ist für Jahr und Quartal, ein Balken und der Tag des
Stands. Sie kommen aus einer goals.md im Ordner eines Bots, die deine Bots aktuell halten. Ordne eine Karte einem Ziel zu
und tippe das Ziel an, dann siehst du nur seine Karten; „Ohne Ziel“ zeigt offene Arbeit, die auf keines einzahlt.
Die Ansicht „Matrix“ ordnet die offenen Karten nach den Eisenhower-Quadranten, wichtig und dringend. Zieh eine Karte hinein
oder wähle den Quadranten in der Karte; was noch keinen hat, steht für sich.
Eine Karte lässt sich einer Person zuordnen, dir selbst, einem Mitarbeiter oder einem Kunden, den du als Konto angelegt
hast: Ihr Avatar steht auf der Karte, und der Filter zeigt die Karten einer Person über alle Bots. Was in Prüfen wartet,
gehört dir, solange nichts anderes dasteht.
Noch unsicher? „Evaluieren“ öffnet den Chat der Aufgabe, in dem der Bot erklärt, was sie bedeutet, wie er vorgehen würde
und was sie kostet, ohne etwas zu ändern; dort kannst du alles nachfragen. „Umsetzen“ startet die Arbeit dann in diesem
Chat. Ziehen einer Karte übergibt die Aufgabe, hakt sie ab oder holt sie zurück. Auf dem Handy sind die
Spalten Reiter, und vorn steht die, in der etwas auf dich wartet. Dieselben Aufgaben gibt es auch als schlichte Liste.
Was auf dich wartet, steht in Prüfen.

Wird eine Aufgabe fertig, während du hinsiehst, leuchtet ihre Karte kurz auf, und ein leer gewordenes Prüfen sagt es
dir. Endet eine Mission erfolgreich, zeigt ein Panel ganz oben ihr Ergebnis. Unter Setup › App schaltest du das ab.

Jeder Bot hat auf seiner Seite einen Lebenslauf, der mit fertiger Arbeit wächst: seine Stufe von „Neu im Team“ bis
„Urgestein“, was er geschafft hat und seine Meilensteine. Ab der zweiten Stufe trägt sein Bild überall einen Rahmen:
Bronze, Silber, Gold. Ein Kalender zeigt, an welchen Tagen der letzten neun Wochen er etwas geschafft hat. „Rückblick“ in der Team-Karte fasst eine Woche, einen Monat
oder ein Jahr zu einem Bild zusammen, das du teilen kannst; Aufgaben stehen nicht darauf.

## 7. Nachrichten während der Arbeit

Du musst nicht warten, bis ein Bot fertig ist, um ihm etwas zu sagen. Eine Nachricht, die du schickst, während er
arbeitet, getippt oder gesprochen, geht in den laufenden Auftrag: Der Bot liest sie beim nächsten Schritt und nimmt
sie in seinen Plan auf, so wie im Terminal. Der Chat sagt dir, dass das passiert ist.

Ist die Nachricht für später gedacht, stellt „Danach“ neben dem Eingabefeld sie hinter den laufenden Auftrag. Das
gilt für Bots mit Claude; bei den anderen KI-Anbietern wartet jede Nachricht, bis der Auftrag fertig ist.

Hat ein Bot mit Claude dir geantwortet, steht im leeren Eingabefeld oft grau ein Vorschlag für deine nächste
Nachricht, wie bei Claude Code in VS Code. Tab auf der Tastatur oder der Pfeil im Feld übernimmt ihn ins Feld, wo du
ihn vor dem Senden noch ändern kannst; tippst du etwas anderes, verschwindet er.

Ein Auftrag, den ein Neustart von OpenFolk abbricht, geht danach von selbst weiter. Der Bot prüft zuerst, welche seiner
letzten Schritte angekommen sind, und eine Zeile im Chat sagt, dass er unterbrochen wurde.

## 8. Aktivität

Der Chat eines Bots zeigt, was der Bot tut, nicht nur, was er sagt. Jeder Schritt, eine Datei, die er liest, ein
Befehl, den er ausführt, eine Suche, erscheint als Zeile, die du aufklappst, um Ergebnis und Dauer zu sehen. Die
Liste zeigt in einer Zeile, woran jeder Bot gerade arbeitet.

Lange Aufgaben, die ein Bot im Hintergrund startet, ein Testlauf, ein Build, ein Hilfsagent, stehen in der
Statuszeile über dem Eingabefeld. Laufen nur noch sie, beendet „Stopp“ sie nach einer Rückfrage auf dem Rechner
des Bots. Was sie bis dahin getan haben, bleibt. Eine auf „Läuft noch: …“ gekürzte Aufgabe zeigt beim Überfahren
ihren ganzen Text, oder mit einem Tipp auf die Statuszeile.

Ein Hilfsagent eines Claude-Bots sagt etwa alle 30 Sekunden in einer Zeile, was er gerade tut („Vergleicht die README
mit dem Code“): in seiner Zeile, solange der Bot auf ihn wartet, in der Statuszeile, solange er im Hintergrund läuft.

„Dateien auf Stand davor“ im Menü einer deiner Nachrichten im Chat eines Claude-Bots setzt die Dateien, die der Bot
seitdem geändert hat, auf den Stand vor dieser Nachricht zurück, nachdem es gezeigt hat, welche Dateien und wie viele
Zeilen. Das gilt für alles, was der Bot mit seinen Bearbeitungs-Werkzeugen geschrieben hat, nicht für Änderungen durch
Shell-Befehle; der Chat selbst bleibt.

Plant Claude oder Codex einen längeren Auftrag in Schritten, steht seine Checkliste unter der laufenden Antwort: offene Schritte,
der aktuelle und die erledigten mit Haken. Ein Tipp klappt sie zu, und die fertige Antwort behält sie eingeklappt. Die
anderen Engines zeigen noch keine Checkliste.

## 9. Weitere Chats und Entwürfe

Ein Bot, mehrere Themen. Neben seinem Hauptchat kann ein Bot weitere Chats haben, jeder eine frische Session
im selben Ordner: eine für das Refactoring, eine für den Fehler des Tages, eine fürs Brainstorming. Sie stehen als
Tabs direkt unter dem Namen des Bots. Ein Tipp wechselt, „+“ beginnt einen neuen, und ein Punkt markiert einen Tab,
der arbeitet, auf dich wartet oder etwas Ungelesenes hat. Ein Tipp auf den Bot in der Liste öffnet seinen Hauptchat,
solange dort etwas los ist; ist der Hauptchat ruhig, öffnet er den weiteren Chat, der gerade fertig wurde und noch
ungelesen ist, sonst den, in dem gearbeitet wird. Das Menü des Tabs (Rechtsklick oder langes Drücken) markiert
ihn als gelesen oder ungelesen, schließt oder löscht den Chat, und ein Doppelklick benennt ihn um. Die Tabs ziehst du
in die Reihenfolge, die du magst; sie bleibt beim Bot und ist auf jedem Gerät dieselbe. Der Tab „Chats“ in der Spalte
neben dem Chat zeigt alle Chats des Bots auf einen Blick, auch die geschlossenen: Ein Tipp öffnet einen, ein
geschlossener kommt damit zurück, „Neuer Chat“ unten beginnt einen neuen.

Auf einem breiten Bildschirm passen zwei Chats nebeneinander, wie in VS Code: „Rechts teilen“ im Menü eines Tabs stellt
den Chat in eine zweite Spalte neben die erste, jede mit eigener Tab-Reihe. „Auf die andere Seite“ und „Teilung
schließen“ stehen im selben Menü. Ein schmaleres Fenster zeigt die aktive Spalte, das Handy teilt nicht, und nach einem
Neuladen ist die Teilung wieder da.

Text, den du getippt und nicht abgeschickt hast, bleibt bei seinem Chat. Schau in einen anderen Chat und komm
zurück, und der Text ist wieder da, auch nach einem Neuladen. Die Liste zeigt für so einen Chat „Entwurf: …“, damit
du die halb geschriebene Nachricht nicht vergisst.

Einen Chat zu schließen, der noch arbeitet oder auf deine Antwort wartet, fragt vorher nach. Chats, in denen seit zwei
Wochen nichts passiert ist, sagen das in der Liste der Chats des Bots, „Am längsten still“ stellt sie nach vorn, und ein
Knopf schließt sie nach Rückfrage alle; markierte, ungelesene und arbeitende bleiben. Unter Setup › Bots ›
Mehr lassen sie sich auch nach 7, 14 oder 30 Tagen von selbst schließen; das ist aus, bis du es wählst.

## 10. Gruppenchats

Mehrere Bots in einem Chat („Neuer Gruppenchat“), wie eine WhatsApp-Gruppe: Teilnehmer ankreuzen, nach Bereichen sortiert (ein Häkchen nimmt einen ganzen Bereich), Name und Bild dazu, hochgeladen oder vom Bildmodell gemacht („Mit KI erstellen“). Einen Bot sprichst du mit @ und seinem Namen an, alle mit @all, und
jeder antwortet aus seinem Ordner mit seinem Wissen: der Entwickler zum Code, der Infrastruktur-Bot zum Server.

Bots können sich im Gruppenchat per @ weiterreichen, bis zu viermal je Nachricht. Eine Frage zu einem gescheiterten
Deploy geht vom Entwickler zum Infrastruktur-Bot und zurück, ohne dass du Nachrichten zwischen zwei Chats hin- und
herträgst.

## 11. Bereiche

Bei zehn oder zwanzig Bots braucht die Liste Ordnung. „+“ → „Neuer Bereich“ legt eine eigene Überschrift in der Liste
an (kein Ordner auf der Platte; das ist der Arbeitsordner des Bots); Bots und Gruppenchats kommen über ihr Menü hinein
oder indem du sie auf die Überschrift des Bereichs ziehst. Ein Tipp auf die Überschrift klappt den Bereich zu, und
Bereiche lassen sich umbenennen, verschieben und löschen. Der Name eines Bereichs steht so da, wie du ihn getippt hast.
Ein zugeklappter Bereich zeigt neben seiner Zahl als einen Punkt, was darin los ist: ein Chat wartet auf dich, ein Bot
arbeitet oder etwas ist ungelesen. „Ohne Bereich“ klappt wie die anderen zu, ebenso „Läuft gerade“,
„Fertig, ungelesen“ und „Markiert“; der Knopf im Kopf der Liste klappt alles auf einmal zu oder auf. „Neuer Bot hier“ im Menü einer
Überschrift legt einen Bot an, der gleich in diesem Bereich landet.

Chats mit Personen sortieren sich selbst: Solange du einen nicht woanders ablegst, steht er unter „Personen“, in deinem
eigenen Bereich dieses Namens, wenn du einen hast. Ganz ohne Bereiche bleibt es bei einer Liste.

Bots, die arbeiten oder eine ungelesene Antwort haben, rücken in der Liste nach oben, egal in welchem Bereich sie
stehen. Für einen Bereich, bei dem du das nicht willst, gibt es „Bots bleiben im Bereich“.

Zwei Pfeile im Kopf eines offenen Chats führen zum nächsten und zum vorigen Chat der Liste, ohne den Umweg über sie. Sie
folgen der Liste, wie sie eingestellt ist; mit dem Filter „Ungelesen“ oder „Markiert“ nur durch diese Chats.

Du kannst auch einfach einen Bot bitten aufzuräumen: Er sortiert Bots und Gruppenchats in Bereiche, legt neue an und sagt
in seinem Chat, was er verschoben hat. Die Bereiche sind auf allen deinen Geräten gleich.

Der Tab „Agenten“ unten zeigt unter „Team“ dieselben Bots als Organigramm: du oben, darunter der Bot, der alle Bots leitet
(Setup › Bots), und daneben jede laufende Mission mit ihrer eigenen Leitung und ihrem Team; die Bereiche hängen
unter der Leitung aller Bots, jeder mit seiner Leitung über seinen Bots („Leitung …“ im Menü des Bereichs oder ein Tipp
auf seinen Namen in der Karte). Ein Ring ums Bild zeigt, wer gerade arbeitet oder auf eine Freigabe wartet. Ein Tipp
öffnet den Chat, langes Drücken das Menü des Bots, wo „Verschieben nach …“ ihn in einen anderen Bereich bringt (mit der
Maus: auf den Bereich ziehen); zoomen mit zwei Fingern, Strg + Mausrad oder den Knöpfen. Der Kasten einer Mission ist als
Mission beschriftet; ein Tipp auf ihren Namen öffnet sie in Mission Control.

In der Karte baust du das Team auch: „Neuer Bot“ in einem Bereich legt dort einen Bot an, „Neuer Bereich“ einen
Bereich, und der gestrichelte Platz oben in einem Bereich legt seine Leitung fest. Langes Drücken oder Rechtsklick auf
den Kasten eines Bereichs öffnet sein Menü zum Umbenennen und Löschen; seine Bots bleiben. Ein Bereich kann in
einem anderen liegen („Übergeordneter Bereich …“, „Neuer Unterbereich“), auf so vielen Ebenen, wie deine Firma hat: die
Holding, ihre Stabsstellen und Tochterfirmen, deren Teams. Die Bots kennen ihren Platz: In ihren
Anweisungen steht, wen sie leiten, wer sie leitet und wer alle Bots leitet, und das ändert sich, sobald du die Karte
änderst.

## 12. Bot an Bot

Ein Bot kann einem anderen Bot einen Auftrag geben, auf demselben Rechner oder auf einem anderen. Der Produkt-Bot
bittet den Entwickler, etwas zu bauen, der Entwickler bittet den Infrastruktur-Bot, den Server zu prüfen. Ein Bot
kann auch einem eigenen Chat einen Auftrag geben, etwa vom Brainstorming zum Coden.

Der auftraggebende Bot wartet nicht blockiert. Das Ergebnis kommt von selbst in den Chat zurück, der den
Auftrag gegeben hat, egal wie lange es dauert; der Bot macht dort damit weiter, und du bekommst eine
Benachrichtigung. Eine Leiste über dem Eingabefeld zeigt, auf wen der Chat seit wann wartet, mit „Nicht mehr warten“
und „Auftrag abbrechen“; mehrere Aufträge stehen in einer Zeile, die aufklappt; die Liste sagt „wartet auf“ und den Namen des anderen Bots.
Aufträge und Antworten zwischen Bots stehen in beiden Chats als je eine farbige Zeile; ein Tipp zeigt den Text.

Arbeitet ein Bot an einem Auftrag, stehen seine Freigaben und Rückfragen in seinem eigenen Chat und unter „Tasks“. Mit
„Freigaben und Rückfragen aus seinen Aufträgen hier zeigen“ in den Einstellungen des Auftraggebers erscheinen sie auch in
dessen Chat: So hat ein Projektbot alles beisammen, was sein Projekt von dir braucht. Entscheiden musst immer du.

Offene Aufträge überstehen einen Neustart. Ein Auftrag für einen schlafenden Rechner geht hinaus, sobald er
aufwacht. Schleifen werden abgelehnt, und in den Einstellungen jedes Bots legst du fest, wem er Aufträge geben darf:
allen, ausgewählten Bots oder keinem.

Ist der andere Bot beschäftigt, öffnet der Auftrag anfangs eine neue Unterhaltung von ihm. Mit „Aufträge an einen
beschäftigten Bot in seinem Hauptchat warten lassen“ im Setup wartet der Auftrag stattdessen dort und läuft, sobald
der Bot frei ist, mit dem, was er schon weiß.

Ein Bot kann auch die Einstellungen eines Bots ändern: seine eigenen oder die eines Bots, dem er Aufträge geben darf.
Name, Modell, Denkaufwand, Stimme und Ähnliches gelten sofort; die Freigabestufe, dauerhaft erlaubte Werkzeuge, wem er
Aufträge geben darf und sein Ordner warten auf „Übernehmen“ auf einer Karte.

## 13. Missionen

Eine Mission gibt einem Team aus Bots ein langfristiges Ziel, das es selbstständig verfolgt. Du beschreibst das Ziel
in eigenen Worten, und der Builder macht daraus einen Vorschlag: Erfolgs- und Abbruchkriterien, ein Team mit einem
Supervisor, Meilensteine, Risiken, ein Budget, Leitplanken und einen Zeitplan. Du bearbeitest alles, bevor etwas
angelegt wird.

Der Supervisor führt die Mission dann in Zyklen. Er plant Aufgaben, gibt sie ans Team, prüft die Ergebnisse und
protokolliert seine Entscheidungen mit dem Grund. Vier Autonomiestufen legen fest, was er dich vorher fragen muss,
von jeder Delegation bis nur noch zu Änderungen an Grenzen. Budget, Autonomie, Regeln und Leitplanken änderst nur du
in der App, nie ein Bot.

Die Missionsseite zeigt Ziel, Fortschritt, das Team bei der Arbeit, die Aufgaben, die Entscheidungen, die auf dich
warten, das Protokoll und die Zahlen des Projekts als Kacheln, Kurven und Tabellen. Der Notaus stoppt alles, bis du
fortsetzt.

Karte und Seite einer Mission zeigen, wann der nächste Zyklus läuft, in der Zeit deines Geräts, und daneben Zeit und
Zeitzone des Rechners, wo sie abweichen. Der Zeitplan steht in Worten da: Er läuft in der Ortszeit des Rechners der
Mission.

## 14. Routinen

Eine Routine ist ein Auftrag nach Zeitplan: täglich, werktags, wöchentlich, stündlich oder in jedem anderen Abstand.
„Prüf jeden Morgen um 8 die offenen Pull Requests“, „schreib freitags den Wochenbericht“.

Auf der Seite des Bots hat jede Routine eine Zeile, die in Worten sagt, wann sie läuft, wann der nächste Lauf ist,
und einen Schalter zum Pausieren. Aufgeklappt zeigt sie ihre Anweisung, „Jetzt ausführen“ und die letzten 20 Läufe
mit Beginn, Dauer, Status und, bei einem Fehlschlag, dem Grund, dazu Modell, Tokens und Kosten jedes Laufs, wie die
Engine sie meldet. „Im Chat zeigen“ springt zur Antwort.

Eine Routine kann mit einem eigenen Modell laufen, etwa Sonnet oder Haiku für einen kurzen Tagesbericht, während der
Bot selbst mit Opus arbeitet. Zur Wahl stehen nur Modelle der Engine des Bots, so bleibt die Routine in seiner
Sitzung; die nächste Nachricht an den Bot läuft wieder mit seinem Modell, auch in dem Chat, in dem ein Lauf nach einer
Rückfrage weitergeht; „Nach dem Lauf zurück zum Modell des Bots“ im Editor schaltet das ab. Mit API-Schlüssel spart das Geld, im Abo
schont es das Kontingent.

Jede Routine läuft jedes Mal in einer eigenen, leeren Sitzung, ohne den Verlauf des Hauptchats; eine tägliche
Prüfung schleppt so kein langes Gespräch mit. Ihre Nachrichten erscheinen trotzdem im Hauptchat oder, mit „Berichtet
in“, in einem Chat mit dem Namen der Routine oder in einem bestehenden Chat des Bots. Antwortest du dort, macht der Bot
beim letzten Lauf weiter; ein bestehender Chat behält sein Gedächtnis und bekommt den letzten Bericht mit deiner nächsten
Nachricht.

Ein Lauf, der nichts ergibt, was du wissen musst, endet still: Der Bot entscheidet das selbst, im Chat steht eine kleine
Zeile, und dein Handy bleibt ruhig. Verlangt die Anweisung jedes Mal einen Bericht, kommt er weiterhin.

„Routinen der Nacht gesammelt melden“ unter Setup › Benachrichtigungen sammelt, was zwischen zwei Uhrzeiten fertig wird,
anfangs 22:00 und 7:00 Uhr. Am Ende kommt eine Benachrichtigung, und ein Panel oben in der App listet, was scheiterte,
verpasst wurde und lief; ein Tipp öffnet den Bericht. Rückfragen und Freigaben kommen weiter sofort.

OpenFolk schlägt das auch vor, wechselt aber nie von selbst. Waren die letzten fünf Läufe einer Routine kurz und ohne
Fehler, zeigt die Routine „Sonnet würde wahrscheinlich reichen“ mit „Auf Sonnet umstellen“ und „Nicht mehr
vorschlagen“. Dasselbe gilt für einen Bot, dessen Antworten diesen Monat meist kurz und ohne Werkzeuge waren
(mindestens 20 Turns, vier von fünf davon): in der Nutzung im Setup und auf seiner Seite. Vorgeschlagen
wird immer eine Stufe kleiner (Fable oder Opus zu Sonnet, Sonnet zu Haiku, Codex zu seinem „mini“); die anderen
Engines bekommen keinen Vorschlag, ihre Modelllisten sagen nichts über die Größe.

Du kannst auch den Bot im Chat bitten: Er legt seine eigenen Routinen an und ändert sie, nie die eines anderen Bots.
Eine Routine kann ihren Rechner für den Lauf wecken und danach wieder herunterfahren.

Die Routinen der Bots eines Ordners stehen auch in einer Datei, der `routines.md` in diesem Ordner: Name, Bot,
Zeitplan, Auslöser, Modell, Vorprüfung und Anweisung, lesbar und änderbar wie jeder Text und in beide Richtungen
abgeglichen. Eine Routine oder Vorprüfung, die neu in der Datei steht, läuft erst, wenn du sie freigibst: Eine Karte im
Chat des Bots zeigt Zeitplan, Befehl und Anweisung im Wortlaut, meldet sich per Push und bleibt, bis du antwortest. Den
Knopf gibt es auch auf der Seite der Routine.

Nicht jede Routine braucht KI. Eine Vorprüfung ist ein Befehl, der vor dem Lauf ohne Modell läuft: Findet er nichts
zu tun, fällt der Lauf aus und kostet nichts. Er bekommt dieselben Zugangsdaten wie die Läufe des Bots, aus dem
Tresor und der .env seines Ordners, oder nur die, die du für ihn auswählst; gibt er einen Wert aus, wird er geschwärzt. Mit „Nur den Befehl ausführen, ohne Bot“ ist der Befehl die ganze
Routine: ein Backup, ein Abgleich, ein Bericht, den ein Skript erstellt, schnell, günstig und jedes Mal gleich. Erst
wenn er fehlschlägt, übernimmt der Bot mit dem Auftrag und dem, was der Befehl ausgegeben hat, und sucht die Ursache;
ohne Auftrag sagt nur der Chat, dass er fehlgeschlagen ist.

War der Rechner aus, als eine Routine fällig war, steht in ihren letzten Läufen „verpasst“. Mit „Verpassten Lauf
nachholen“ läuft sie einmal, sobald der Rechner wieder da ist, am selben Tag. Lass es aus für alles, was an seine Uhrzeit
gebunden ist, etwa das Herunterfahren des Rechners. „Nach einem Fehler noch einmal versuchen“ gibt einem
fehlgeschlagenen Lauf nach fünf Minuten einen zweiten Versuch.

Eine Routine kann auch starten, wenn das Abo von Claude oder Codex sein Limit erreicht oder das Limit zurückgesetzt
ist, etwa um Arbeit fortzusetzen, die das Limit gestoppt hat.

Eine Routine kann auch von außen starten, wenn etwas passiert: ein neues Issue auf GitHub, ein Push auf Forgejo, ein
Formular in n8n. Schalte im Editor „Webhook“ ein, dann bekommt sie eine Adresse zum Kopieren; was dorthin ein POST
schickt, startet die Routine, zusätzlich zum Zeitplan oder statt seiner. Standardmäßig erfährt der Bot nur, dass die
Adresse aufgerufen wurde, und sieht selbst nach, was los ist; so geht nichts vom Ereignis über das Relay. Mit „Inhalt
weitergeben“ bekommt er das Ereignis selbst, etwa welches Issue eröffnet wurde; GitHub, Forgejo, Gitea und GitLab
können ihre Aufrufe mit dem Schlüssel der Routine signieren, und „Nur signierte Aufrufe“ weist den Rest ab. Zehn
Ereignisse hintereinander starten einen Lauf, nicht zehn. Der Bot kann das auch selbst einrichten: Bitte ihn,
„neue Issues zu beantworten“, und er legt die Routine an und trägt, mit Zugang zum Repository, die Adresse bei GitHub ein.
„In den Tresor legen“ bringt Adresse und Schlüssel direkt in einen Tresoreintrag, für die Bots, die du dabei anhakst.
Ein Bot kann dich auch per Karte darum bitten: Ein Tipp speichert, und er sieht die Werte nie.

Der Weg zurück: Unter „Ergebnis senden an“ bekommt eine Routine eine Adresse, und jeder fertige Lauf geht als JSON
dorthin, mit seinem Status und der Antwort des Bots oder der Ausgabe des Befehls. So nutzen n8n, Make oder ein eigenes
Skript einen Bot als einen Schritt ihres Ablaufs: Webhook aufrufen, Antwort zurückbekommen. Dein Rechner schickt sie
direkt, nicht über das Relay, signiert mit dem Schlüssel des Webhooks; ein Aufruf kann mit `?callback=…` eine eigene
Adresse nennen (der „Wait“-Knoten von n8n liefert eine), solange sie auf demselben Server liegt wie die Adresse der
Routine.

Der Reiter „Routinen“ unter „Agenten“ zeigt die Routinen aller Bots in einem Plan: am PC ein Stundenplan der Woche mit dem
Bild des Bots an jedem Lauf und der Farbe seines letzten Ergebnisses, am Handy eine Agenda der nächsten sieben Tage. Auf
der Team-Karte zählt eine kleine Uhr am Bot seine Routinen.

## 15. Slash-Commands

Wer Claude Code im Terminal nutzt, hat Commands und Skills, auf die er sich verlässt. In OpenFolk sind sie auch da:
„/“ am Anfang einer Nachricht listet die Commands für den Ordner des Bots, deine eigenen, die des Projekts, die von
Plugins und einige eingebaute.

Sie laufen genau wie im Terminal, auch in Gruppenchats und in Routinen. So startet eine Routine einen Command, den
du schon geschrieben hast, statt einen langen Auftrag zu wiederholen.

Die Seite des Bots listet seine Skills und Commands als Karten, jeweils mit ihrer Herkunft: Ordner des Bots, ein Ordner
darüber, deine eigenen Skills der Engine oder ein Plugin. Die Seite einer Karte führt ihn in einem neuen Chat mit dem
Bot aus oder löscht ihn nach Rückfrage (nicht den eines Plugins; bei einem geteilten mit dem Hinweis, dass er auch den
anderen Bots fehlt). Bei einem Claude-Bot hat jede Karte einen Schalter: Aus nimmt den Skill aus der Liste dieses
Bots, ohne ihn zu löschen, auch den eines Plugins, und die anderen Bots behalten ihn. Die Karte nennt außerdem, wie
viele Tokens ihre Zeile kostet, so wie Claude sie beim letzten Sitzungsstart des Bots gezählt hat; Setup › Verbrauch
zeigt die Skill-Liste als Teil der Grundlast mit den größten Skills. Skills von Codex stehen dort ebenfalls, und sein Play-Knopf bittet Codex in einem Satz um
den Skill.

„Skill hinzufügen“ unter der Liste richtet mit einem Knopf einen geprüften Skill ein, für alle Bots des Rechners mit
Claude oder Codex. Der erste ist für PDFs: lesen, Text und Tabellen herausholen, zusammenfügen und teilen, Formulare
ausfüllen, neue erstellen. Er bringt eine eigene Python-Umgebung mit und lässt deine in Ruhe; was ein weiteres Programm
zusätzlich könnte, steht auf der Karte. OpenFolk hat jede Datei in der Version geprüft, die installiert wird, und bietet
eine neuere erst an, wenn auch sie geprüft ist. Einen gleichnamigen Skill, den du schon hast, oder einen, den du geändert
hast, überschreibt und löscht es nie. Dieselben Karten stehen im Katalog unter „Aus Paket installieren …“. Für Admins.

Die „/“-Liste im Chat gibt es für Bots mit Claude und für Cursor und die anderen Agenten, die ihre Befehle für die laufende Sitzung melden.

## 16. Dateien, Bilder und Videos

Dateien anhängen, einfügen oder in den Chat ziehen. Bilder und PDFs gehen direkt ans Modell, ein Screenshot des
Fehlers ist deshalb oft die schnellste Fehlermeldung. Bots schicken Dateien zurück: den fertigen Export, das
erzeugte Bild, den Plan.

Bilder stehen im Chat und öffnen sich mit einem Tipp groß, Videos und Audiodateien wie MP3 laufen in der App, und Markdown-Dateien wie ein
Plan, den ein Bot geschrieben hat, öffnen sich formatiert zum Lesen, mit „Speichern“ für die Datei.

Das Ordner-Icon im Kopf eines Bots öffnet seinen Arbeitsordner als Baum: Ordner klappen auf, eine Datei öffnet sich
als Tab neben den Chats des Bots, mehrere bleiben offen. Text wird direkt dort bearbeitet und speichert sich selbst; Markdown zeigt sich zuerst formatiert,
„Bearbeiten“ schaltet auf den Text. Bilder werden angezeigt, andere Dateien heruntergeladen. Neue Datei, neuer
Ordner, Hochladen, Umbenennen und Löschen stehen in der Werkzeugleiste und im Zeilenmenü. Der Baum verbirgt `.git`,
`node_modules` und geheime Dateien, und eine Datei, die der Bot seit dem Öffnen geändert hat, wird nicht ungefragt
überschrieben.

Eine große Datei zeigt, wie weit sie ist: Ein Panel oben nennt sie, mit dem Anteil in Prozent und den bisherigen
Megabytes, für Downloads, Videos und Bilder gleichermaßen.

Dateien reisen Ende-zu-Ende-verschlüsselt, bis 20 MB je Datei. Geheime Dateien und Schlüssel werden nie
herausgegeben, egal wer fragt.

Bitte einen Bot um ein Bild, und er erzeugt es im Chat, quadratisch, quer oder hochkant, mit deinem eigenen Schlüssel für
Gemini oder OpenAI. „Neu laden“ im Kopf einer offenen Textdatei zeigt sie, wie sie jetzt auf dem Rechner steht.

Ein **Dokumentenordner** je Rechner (Setup › Rechner) gibt Bots Zugriff auf Unterlagen, die dein eigener Cloud-Dienst dort
abgleicht. OpenFolk kennt weder Dienst noch Passwort. Jeder Bot hat sein eigenes Recht in seinen Einstellungen: keinen
Zugriff, das ist der Anfang, nur lesen oder lesen und schreiben. Löschen fragt dort immer nach.

## 17. Wissen

Bots merken sich Dinge. Ein Bot behält einzelne Fakten, etwa wie du Commits geschrieben haben willst oder welcher
Server das Staging-System ist, und hat sie in jedem späteren Chat parat. Ein Fakt gehört einem Bot, einem
Ordner, einem Gruppenchat oder allen. Was die Bots eines Ordners wissen, liegt im Ordner selbst, als einfache
Markdown-Dateien in `knowledge/`, und die `AGENTS.md` des Ordners verweist darauf: Claude, Codex, Cursor oder jedes andere Werkzeug liest sie, auch außerhalb
von OpenFolk, und Git nimmt sie zu deinen anderen Rechnern mit. Nennst du in den Einstellungen eines Rechners
einen Ordner für das Wissen aller Bots, etwa den Ordner über all deinen Projekten, liegt auch das, was alle wissen,
dort als Markdown; deine Rechner gleichen es weiter ab, kein Bot verliert etwas.

Der Block „Wissen“ auf der Seite des Bots, unter seinen Routinen, zeigt alles, was ein Bot weiß, in einer Liste,
gruppiert danach, wer es sieht: „Nur dieser Bot“, „Alle Bots in diesem Ordner“, ein Gruppenchat, „Alle Bots“. Ein neuer
Fakt fragt, wer ihn sehen soll. Die Liste ist durchsuchbar und sortiert danach, wann ein Fakt zuletzt geändert oder
gebraucht wurde oder wie oft. Fakten verweisen mit `[[name]]` aufeinander, wie in
Obsidian, und die Seite jedes Fakts zeigt, worauf er verweist, welche Fakten ihn erwähnen und welcher Bot ihn wann
gelesen hat. So siehst du, was deine Bots wirklich nutzen und welche Fakten seit Wochen niemand gebraucht hat.

Ein Bot nimmt nicht alles in jede Sitzung mit. Sein Start nennt höchstens 25 Fakten je Bereich: deine Vorlieben und
Arbeitsweisen immer, die übrigen danach, wie oft und wie zuletzt die Bots sie gelesen haben, frisch geänderte zuerst.
Der Rest ist einen Blick entfernt, so macht wachsendes Wissen nicht jede Nachricht teurer.

Deine eigenen Regeln, etwa was als personenbezogen gilt, was das Haus nie verlässt und wofür es deine Freigabe
braucht, stehen in einer Datei `RULES.md`. OpenFolk liest sie aus dem Ordner eines Bots und aus jedem Ordner darüber
und gibt sie dem Bot vollständig mit, auf jeder Engine: Eine Datei ganz oben über deinen Projekten gilt für alle Bots
darunter, ein Projekt ergänzt seine eigene. Die Seite des Bots zeigt unter „Arbeitsweise“, welche Dateien für ihn gelten. Ohne Datei gilt
ein kurzer Satz Grundregeln. „Regeln anlegen“ auf der Seite des Bots schreibt eine erste `RULES.md` aus Vorlagen
(Sicherheit, Datenschutz, Außenwirkung, KI-Kennzeichnung), in den Ordner des Bots oder, für Admins, in einen Ordner
darüber; danach ist es deine Datei. Eine `RULES.md` ändert ein Bot nur mit deiner Freigabe, egal auf welcher
Freigabestufe.

Neben deinen eigenen Regeln geben „Empfohlene Regeln von OpenFolk“ unter Setup › Bots › Mehr jedem Bot bewährte
Arbeitsweisen mit: Erledigtes auch in anderen Aufgaben abhaken, vor dem Bauen nachsehen, ob es etwas schon gibt, auf
andere Chats im selben Ordner achten und Aufwand für die Arbeit mit KI schätzen. Jede hat einen eigenen Schalter, alle
sind anfangs an, und deine `RULES.md` und Anweisungen gehen vor.

Was nicht passieren darf, steht im Kopf der Datei, und OpenFolk setzt es durch, statt den Bot darum zu bitten:

```markdown
---
deny_paths: [kunden/vertraulich, "**/*.sqlite"]
always_ask: [git push, deploy, "mcp__gmail__send*"]
allowed_hosts: [github.com, api.stripe.com]
---
```

Einen gesperrten Pfad liest und schreibt ein Bot nie, ein Befehl oder Werkzeug auf der Liste fragt dich immer vorher,
und ein Download oder Upload zu einem anderen Ziel fragt ebenfalls, auf jeder Freigabestufe. Ein Ordner weiter unten
kann die Regeln darüber verschärfen, nie lockern. Codex führt harmlose Lesebefehle wie `cat` ohne Rückfrage aus;
dort gilt ein gesperrter Pfad für die Datei-Werkzeuge und alle anderen Befehle, und die Seite des Bots sagt das.

Umgekehrt lässt sich ein Bot in seinem Ordner halten: „Nur im eigenen Ordner“ in seinen Einstellungen lehnt jedes
Lesen, Suchen und Schreiben außerhalb ab, auch einen Pfad in einem Shell-Befehl, egal auf welcher Freigabestufe. Das
passt für einen Bot in einem Obsidian-Vault auf einem Rechner mit anderen privaten Dateien. Einschalten darf ein Bot
das selbst, Ausschalten fragt dich. Es ist kein harter Schutz: Ein Programm, das der Bot selbst schreibt, kommt daran
vorbei, ebenso Codex bei Lesebefehlen, die es ohne Rückfrage ausführt.

Bots durchsuchen außerdem die früheren Nachrichten aller Chats auf ihrem Rechner. „Was haben wir zum Deploy
entschieden?“ wird aus dem Chat beantwortet, in dem es entschieden wurde, auch wenn das vor Wochen der Chat
eines anderen Bots war.

Wissen von außen, ein Wiki, Notion oder Confluence, kommt über die Dienste herein, die du an deine Bots anbindest.

## 18. Gefällt mir

„Gefällt mir“ im Menü einer Bot-Antwort setzt ein Herz daran. Der Bot antwortet nicht darauf. Er erfährt es mit
deiner nächsten Nachricht und kann sich merken, was dir an seiner Arbeitsweise gefallen hat.

Es ist die leise Art, Rückmeldung zu geben: keine Nachricht „gut gemacht, mehr davon“, nur ein Tipp, und der Bot
lernt mit der Zeit, wie eine gute Antwort für dich aussieht. In Chats mit Personen funktioniert das Herz wie in
jedem Messenger: Ihr seht es beide.

## 19. Sprachnachrichten und Diktieren

Mikrofon halten und sagen, was du willst; der Bot bekommt es als Text. Die Aufnahme wird auf dem Rechner in Text
umgewandelt, auf dem der Bot läuft, nicht von einem Cloud-Dienst. Die Einstellungen des Rechners richten das mit
einem Knopf ein. Ist ein anderer Rechner deines Kontos wach, dessen Spracherkennung auf einer Grafikkarte läuft,
gibt der Rechner des Bots die Aufnahme dorthin, was viel schneller geht; schläft er oder klappt es nicht, wandelt
der Rechner des Bots selbst um. Ein Schalter in den Einstellungen des Rechners hält die Aufnahmen auf diesem Rechner.

Eine Aufnahme, die vor dem Senden endet, weil der Chat zuging, ein Anruf kam oder die App neu lud, ist nicht
verloren: Sie bleibt auf deinem Gerät und wartet in ihrem Chat, wo du sie anhörst, sendest oder verwirfst.

Willst du den Text lieber sehen, bevor er rausgeht, stellst du das Mikrofon für dieses Gerät auf Diktieren: Das
Eingabefeld bleibt beim Sprechen nutzbar, der Haken schreibt den Text an die Cursorstelle, und du schickst ihn als
normale Nachricht. Damit Projektbegriffe besser erkannt werden, bekommt die Umwandlung Name, Ordner und Repository
des Bots als Hinweise.

Welches Mikrofon aufnimmt, bestimmst du je Gerät: „Mikrofon“ unter Setup › Stimme. Ist es nicht angeschlossen, springt das
Standardmikrofon des Systems ein.

In der Desktop-App unter Windows hält „Musik pausieren, während ich spreche“ an derselben Stelle an, was auf dem Rechner
läuft, solange du aufnimmst, und lässt es danach weiterlaufen.

Während eine Sprachnachricht aufnimmt, schickt Enter sie ab und Escape verwirft sie; beim Diktat setzt Enter den Text ins Feld.
Der Bildschirm bleibt an, solange du aufnimmst.

## 20. Antworten vorlesen

Jede Antwort lässt sich vorlesen, über das Menü der Nachricht oder von selbst, wenn du mit einer Sprachnachricht
gefragt hast. So ist ein Bot auch beim Kochen, Autofahren oder Spazierengehen nutzbar.

Du wählst, woher die Stimme kommt. Der Rechner des Bots liest kostenlos und offline vor, mit einer männlichen und
einer weiblichen Stimme je Sprache. Mit einem Schlüssel von Gemini, ElevenLabs oder Inworld klingen die
Stimmen natürlicher; der Text geht dann an diesen Anbieter. „Automatisch“ nimmt sie in dieser Reihenfolge. Jeder Bot kann eine eigene Stimme haben, mit „Anhören“ für eine
Hörprobe.

## 21. Sprachdialog

Der Knopf neben dem Mikrofon öffnet eine Seite, auf der du freihändig mit einem Bot sprichst. Du redest, und nach
einer Sprechpause geht die Aufnahme von selbst raus. Du siehst, was verstanden wurde und was der Bot tut, und die
Antwort wird Satz für Satz vorgelesen, während der Bot noch schreibt. Danach geht das Mikrofon wieder auf.

Damit sich das wie ein Gespräch anfühlt, läuft der Dialog auf einem schnellen Modell, und der Bot wird gebeten, kurz
und in gesprochener Sprache zu antworten. Schwere Arbeit, Code, längere Recherchen, „denk gründlich nach“, geht an
den Hauptchat des Bots auf seinem eigenen Modell, und was gesagt wurde, kommt dort ebenfalls an.

Versteht dich ein Bot nicht, halte am Handy das Mikrofon gedrückt und öffne den Mikrofontest: Er zeigt, wie laut du bist und
was von einem Satz verstanden wurde, ohne dass etwas an einen Bot geht.

Mit einem OpenAI-Schlüssel kann der Dialog stattdessen wie der Sprachmodus von ChatGPT laufen: Er erkennt das Ende
deines Satzes und lässt sich unterbrechen. Deine Stimme geht dann an OpenAI und kostet einige Cent pro Minute.
Jeder Bot kann dafür eine der Stimmen von OpenAI haben.

Du kannst auch im Sprachmodus von Claude oder ChatGPT mit deinen Bots reden. Setup › App › „OpenFolk als MCP-Server“ legt eine
Adresse an, die du dort als eigenen Konnektor einträgst. Der Assistent gibt der Leitung deiner Bots Aufträge, sagt, was es
Neues gibt und wer arbeitet, und gibt deine Antworten auf Rückfragen und Freigaben weiter; „Freigaben per Stimme“ schaltest
du je Assistent ab. Das ist aus, bis du es einschaltest, und braucht ein Relay auf einem Server. Anders als deine Chats gehen
diese Aufrufe unverschlüsselt durch dein Relay, und der Assistent sieht, was er dir vorliest.

## 22. Weiterleiten

„Weiterleiten“ im Menü einer Nachricht gibt sie an einen anderen Bot, einen Chat, einen Gruppenchat oder eine
Person. Der gewählte Chat öffnet sich mit der Nachricht über dem Eingabefeld; du ergänzt ein paar Worte oder keine
und schickst sie ab.

Der Bot bekommt die ganze Nachricht und ihre Herkunft. Eine Antwort des Recherche-Bots wird so zum Auftrag des
Entwicklers, ohne Kopieren und Einfügen. Im Chat zeigt die Weiterleitung ein paar Zeilen, ein Tipp klappt den ganzen
Text auf, und die Zeile darunter führt zurück in den Chat, aus dem sie kam.

## 23. Favoriten, fixierte Nachrichten und Gelesen-Stand

Markiere die Bots, die du am meisten nutzt, als Favoriten, und fixiere die Nachrichten, zu denen du immer wieder
zurückkommst, etwa die Entscheidung, den Befehl oder den Link. Eine fixierte Nachricht ist oben in ihrem Chat einen
Tipp entfernt.

Am PC führen Marken am linken Rand des Chats zurück zu deinen eigenen Nachrichten: je ein kurzer Strich, dunkel für
das, was gerade zu sehen ist. Darüberfahren zeigt die Nachricht und den Anfang der Antwort, ein Klick springt hin.

„Markieren“ im Menü eines Chats in der Liste oder eines Reiters setzt ein Fähnchen wie im Mailprogramm: eine rote Fahne
in seiner Zeile, und der Chat steht im Block „Markiert“ der Liste, unter den laufenden und ungelesenen, bis du die
Markierung entfernst. Lesen lässt sie stehen. Ein markierter Chat bleibt sichtbar, wenn sein Bereich oder die
Chats seines Bots zugeklappt sind.

Einzelne Antworten bekommen ein eigenes Fähnchen: Das Fähnchen in der Zeitzeile einer Antwort markiert sie als offen,
ein zweiter Tipp als erledigt, ein dritter nimmt die Markierung weg (auch im Menü der Nachricht). Offene Antworten
markieren ihren Chat, mit ihrer Zahl neben dem Fähnchen in der Liste und im Kopf des Chats; ein Tipp dort listet sie
auf und springt zur gewählten. „Markierung entfernen“ am Chat setzt alle auf erledigt. Die Markierungen sind nur für
dich: Der Bot sieht sie nie, anders als einen Daumen, den er als Lob versteht. Unter Setup › App › Darstellung kann
jedes Gerät die Markierungen abschalten oder jede neue Antwort als offen starten lassen.

All das, und was du gelesen hast, ist auf jedem Gerät gleich. Liest du eine Antwort auf dem Handy, ist sie am
Desktop gelesen; fixierst du eine Nachricht am Schreibtisch, ist sie auf dem Handy fixiert.

Eine eigene Nachricht löschst du über ihr Menü mit „Nachricht löschen“ endgültig, auf allen Geräten und Rechnern, im Chat mit
einer Person auch auf deren Seite. Was ein Bot schon gelesen hat, bleibt in seiner Sitzung.

Ein langer Chat öffnet mit seinen letzten Nachrichten; die älteren kommen dazu, wenn du nach oben scrollst.

## 24. Eine Spalte neben dem Chat

Am Computer öffnen sich die Seite des Bots, sein Ordnerbaum, seine Tasks und seine offenen Änderungen als Panel über dem
Chat, ein Klick daneben schließt es wieder. Heftest du es mit der Stecknadel oben an, wird es eine eigene Spalte neben
dem Chat: Sie bleibt, während du schreibst, folgt dem Chat, den du öffnest, und die Reiter oder die Symbole im Kopf
des Chats schalten zwischen ihnen um. So sind Einstellungen, Dateien und offene Punkte des Bots immer einen
Blick entfernt. Der erste Reiter, „Bot“ mit der Agent-Figur, öffnet die Seite des Bots. „Chats“ daneben zeigt Hauptchat
und weitere Chats des Bots, auch die geschlossenen: Ein Tipp öffnet einen, „Übernehmen“ holt einen geschlossenen zurück.
„Setup“, der letzte, öffnet das Setup im Panel, mit seiner Suche oben.
Das Panel „Tasks“ hat eine Suche, die die Tasks beim Tippen filtert.

Ein zweiter Tipp auf das Symbol im Kopf des Chats klappt die angeheftete Spalte ein, wenn du den Platz brauchst; ein Tipp holt sie zurück.
Anheften und Wahl merkt sich die App auf dem Gerät. Auf dem Tablet öffnen sich die drei als Panel über dem Chat, auf
dem Handy als Seite.

Der Reiter „Werkzeuge“ enthält Terminal und Browser, dazu das Dashboard eines Bots, der eins hat; eine Zeile unter den Reitern schaltet um; er öffnet sich mit dem
zuletzt benutzten. „Terminal“ gibt einem Admin eine Kommandozeile im Ordner des Bots auf seinem Rechner, für ein schnelles
`git status` oder `npm test`, ohne den Bot zu fragen. Die Ausgabe läuft mit, „Stopp“ beendet einen langen Befehl, und
ein `cd` gilt für den nächsten. Befehle, die du oft brauchst, speicherst du mit einem Tipp; sie stehen als Chips über
dem Feld, auf jedem Gerät, und jeder Bot hat seine eigenen, passend zu seinem Ordner.

„Browser“ zeigt den Browser des Bots, live von seinem Rechner. Hängt ein Bot an einer Anmeldung, einem
Zwei-Faktor-Code oder einem Captcha, öffnest du den Reiter, tippst in die Seite und schreibst, auch am Handy: Ein Feld
unter dem Bild nimmt die Handy-Tastatur, Enter schickt es ab. Adresszeile, Zurück und die offenen Tabs sind auch da.
Der Browser behält sein Profil, eine Anmeldung bleibt also, und das Playwright-Werkzeug eines
Claude-Bots arbeitet im selben Browser: Du meldest dich an, der Bot macht weiter. Suchen musst du den Reiter nicht:
Braucht dich ein Bot dort, schreibt er „Browser öffnen“ in seine Antwort, und ein Tipp bringt dich auf seine Seite;
eine Freigabe-Karte seines Browser-Werkzeugs hat dazu „Browser ansehen“. Ein leerer Browser zeigt, was der Ordner
des Bots baut: einen daraus gestarteten Dev-Server, sonst den Apache-vHost dazu, sonst eine gebaute Seite mit `index.html`, oder die Adresse, die
du in den Einstellungen des Bots unter „Website im Browser“ einträgst; der Knopf „Website“ in der Adresszeile holt sie
zurück. Du siehst also genau die Seite, an der der Bot arbeitet, und seine Tests laufen in diesem Browser. Mit
„Browser der Bots ohne Fenster starten“ in den Rechner-Einstellungen läuft er ganz im Hintergrund, auch unter
Windows und macOS: Kein Fenster springt auf dem Desktop auf, du siehst ihn nur hier im Reiter. Alle Bots eines
Rechners teilen sich einen Browser, jeder in eigenen Tabs, in einem Fenster statt eines je Bot: Jeder Bot sieht und steuert nur seine
eigenen Tabs, der Tab vorn wechselt nur, wenn du den Browser eines Bots öffnest, und die Bots teilen sich die
Anmeldungen; ein Bot mit „Behält einen eigenen Browser“ bleibt für sich.

„Dashboard“ erscheint als dritter Teil bei einem Bot, der eins hat: eine Seite im Netz, etwa das Cockpit, das ein Bot
für einen Kunden baut, direkt in der App. Es ist die echte Seite, kein Bild, geladen direkt von ihrem Server; sie
scrollt und tippt sich wie gewohnt, auch am Handy. Angemeldet bist du ohne Passwort: Der Rechner des Bots signiert die
Adresse für einen Aufruf mit einem Geheimnis aus dem Tresor des Ordners (`AUTH_SSO_SECRET`, dieselbe Zeile, die das
Dashboard liest). „Neu laden“ lädt es frisch, „Im Browser öffnen“ öffnet es im Browser deines Geräts, ebenfalls
angemeldet. Die Adresse steht in den Einstellungen des Bots unter „Dashboard“ (nur https), oder der Bot trägt sie
selbst ein, sobald sein Dashboard online ist. Nur für Admins.

## 25. Befehlspalette und Tastenkürzel

Strg+K (Cmd+K am Mac) öffnet eine Palette über alles: Bots, Gruppenchats, Personen, Chats, Routinen, die
Abschnitte des Setups und Aktionen wie „Neuer Bot“ oder das Wecken eines ausgeschalteten Rechners. Sie findet
auch Nachrichten und angehängte Dateien, und ein Treffer öffnet den Chat an dieser Nachricht.

Für alles, was du oft tust, gibt es eine Taste: neuer Bot, im Chat suchen, zum n-ten Chat springen, zurück und vor
durch die geöffneten Chats, senden von überall. Strg+/ zeigt alle. Im Setup kannst du jedem Befehl eine
eigene Taste geben, auch dem Mikrofon, dem Anhalten eines Bots oder dem Vorlesen einer Antwort; eine schon vergebene
Taste wandert mit Hinweis um.

Die Suche über der Liste leistet auf jedem Bildschirm dasselbe: ein Feld findet Agenten, Nachrichten, Dateien und
Routinen auf einmal, nach Art gruppiert, die Agenten zuerst.

Das Setup, hinter dem Zahnrad unten, hat eine eigene Suche hinter der Lupe: Sie findet Blöcke, Felder, Schalter und
Rechner, auch über die Wörter ihrer Hinweise, nennt zu jedem Treffer den Block, und ein Tipp scrollt dorthin, klappt
Zugeklapptes auf und hebt die Stelle kurz hervor. Mit der Maus stecken Erklärungen in einem kleinen „i“ neben
Überschriften und Feldern und erscheinen als Tooltip; Handys und Tablets behalten sie als Text.

## 26. Offene Änderungen

Der Tab „Repos“ zeigt, was deine Bots in Git hinterlassen haben: nicht committete Dateien und Commits, die noch
nicht gepusht oder noch nicht geholt sind, für jedes Repository im Ordner eines Bots. Ein Zähler zeigt, wie viele es
sind.

Je Repository committest und pushst du, oder holst den neuen Stand, mit einem Tipp, auch vom Handy. Der letzte
Schritt eines Auftrags wartet so nicht mehr, bis du wieder am Schreibtisch sitzt.

„Wird gepusht“ listet die Commits, die auf einen Push warten, auch die, die deine Bots selbst gemacht haben. Ein Tipp auf
einen Commit zeigt seine Dateien, einer auf eine Datei, was sich darin geändert hat. Die Rückfrage vor dem Pushen nennt
die Commits noch einmal.

Arbeiten mehrere Chats im selben Ordner, zeigt die Liste, welcher Chat welche Datei geändert hat, und „Alle committen &
pushen“ lässt die Repositorys aus, in denen gerade ein Bot arbeitet. Will ein Claude-Bot eine Datei anfassen, die ein
anderer Chat offen gelassen hat, erfährt er das vorher. Hat inzwischen ein anderer Rechner in dasselbe Repository
gepusht, werden dessen Commits erst zusammengeführt und dann wird erneut gepusht; nur wenn beide dieselbe Stelle geändert
haben, bricht es ab und nennt dir die Dateien.

Arbeitest du mit jemandem am selben Projekt? Schalte in den Einstellungen des Bots „GIT Branches aktivieren“ ein.
„Eigener Zweig“ legt dann einen Git-Zweig vom aktuellen Hauptzweig an, deine offenen Änderungen kommen mit. Die
Liste zeigt, wie weit der Hauptzweig inzwischen ist, holt seinen Stand mit einem Tipp und führt den Zweig zurück,
wenn er fertig ist, pusht und räumt ihn weg. Habt ihr beide dieselben Zeilen geändert, wird nichts halb
zusammengeführt: Der Knopf gibt dem Bot den Auftrag, in seinen Eingabekasten, und du schickst ihn ab. Der Bot selbst
wechselt oder führt nie einen Zweig zusammen; so ein Befehl fragt dich. Sieht OpenFolk eine zweite Person, die in ein
Repository committet, schlägt es einen eigenen Zweig vor, es zwingt ihn nicht auf.

## 27. Repos bleiben aktuell

Nichts ist ärgerlicher als ein Bot, der auf dem Code von gestern aufbaut. OpenFolk holt die Repositorys seiner Bots
beim Start, nach dem Aufwachen eines Rechners, jede Viertelstunde, wenn ein anderer deiner Rechner aus der App
pusht, und kurz bevor ein Bot einen Auftrag beginnt. Ein Repository rückt auch mit offenen Änderungen auf den neuesten
Stand vor, solange die neuen Commits andere Dateien betreffen. Trägst du die Adresse unter „Webhook für Pushes“ aus dem
Setup bei GitHub, Forgejo oder GitLab ein, ziehen deine Rechner sofort nach, wenn jemand pusht.

Dabei ist es vorsichtig: Es macht nie einen Merge, Rebase oder Reset, und es lässt ein Repository in Ruhe, solange
ein Bot darin arbeitet. Was es nicht übernehmen konnte, steht mit dem Grund unter „Offene Änderungen“ und einmal als
Meldung im Tab „Status“, mit einem Knopf, über den der Bot das Repository auf Stand bringt. Ein Schalter im Setup
schaltet es ab.

## 28. VS Code und Terminal

OpenFolk ersetzt deinen Editor nicht. Am Schreibtisch arbeitest du weiter in VS Code, Cursor oder im Terminal, und
OpenFolk listet die Sessions, die du dort hattest. Du kannst sie live mitlesen und eine davon als Chat mit
einem Bot fortsetzen, mit ihrem ganzen Kontext. Du fängst am Schreibtisch an und machst vom Sofa aus weiter.

Andersherum geht es auch: „Diesen Chat in der IDE öffnen“, „im Terminal öffnen“ oder „in Claude Desktop öffnen“ übergibt die Session eines Chats
an seinen Rechner, und du machst dort mit der Tastatur weiter. Für einen Chat mit Claude, an dessen Rechner eine IDE
eingerichtet ist, bieten das Menü des Chat-Tabs und das seiner Zeile in der Liste das mit einem Klick an, mit dem Namen
der IDE und einer Rückfrage.

## 29. Mehrere Rechner

Der PC im Büro, der Laptop, ein Server. OpenFolk läuft auf jedem davon, und du siehst alle ihre Bots in einer Liste.
Jeder Bot wohnt auf einem Rechner und arbeitet dort in einem Ordner.

Schläft ein Rechner, schlafen seine Bots, und die App bietet an, ihn zu wecken. Der Tab „Status“ zeigt jeden Rechner
mit seinen Bots und dem, was dort läuft. Ein weiterer Rechner kommt mit einem Link oder QR-Code aus dem Setup dazu.

## 30. Einen Bot umziehen

Ein Bot zieht mit einem Tipp auf seiner Seite auf einen anderen Rechner. Das Repository wird dort geklont, falls es
fehlt, ein schlafender Rechner wird für den Umzug geweckt, und die Chats kommen mit ihrem ganzen Kontext
mit. Der Bot macht dort weiter, wo er aufgehört hat.

Arbeit, die noch nicht auf dem Git-Server liegt, kommt von selbst mit: nicht committete Änderungen, neue Dateien,
Commits, die nie gepusht wurden. Sie reist verschlüsselt, ohne Push dazwischen. So schickst du einen Bot vom Büro-PC
auf den Laptop, bevor du gehst, mitten in der Aufgabe.

Auch ein einzelner Chat kann allein umziehen. Der Bot arbeitet dann auf beiden Rechnern gleichzeitig: Ein Chat richtet
den Laptop ein, der Hauptchat macht auf dem Büro-PC mit Routinen und Aufgaben weiter. Der Ordner des Bots muss dafür
ein Git-Repository sein.

## 31. Rechner wecken und herunterfahren

Ein Rechner muss nicht den ganzen Tag laufen, damit seine Bots erreichbar sind. OpenFolk weckt einen schlafenden
oder ausgeschalteten Rechner, wenn du ihn brauchst, aus der App oder für eine Routine, und kann ihn danach wieder
herunterfahren. Ein so geweckter Rechner lässt seine Bots unter Windows und Linux laufen, ohne dass sich jemand
anmeldet.

So läuft die nächtliche Routine auf dem starken PC zu Hause, der den Rest der Zeit aus ist. Das Wecken braucht ein
Relay auf einem Server, denn irgendetwas muss wach sein, um zu wecken.

Eine Routine kann den Rechner auch abends herunterfahren, sobald der letzte Bot fertig ist.

## 32. Status und Kontingent

Der Tab „Status“ ist die Übersicht über dein Setup: die Rechner mit ihren Bots, welche KI-Anbieter auf jedem bereit
sind, und Knöpfe zum Wecken oder Herunterfahren eines Rechners.

Er zeigt auch, wie viel von deinem Abo verbraucht ist, das 5-Stunden- und das Wochenfenster, und wann jedes
zurückgesetzt wird. So weißt du vor einem langen Auftrag, ob noch Platz dafür ist. Eine Benachrichtigung meldet,
wenn ein Limit erreicht ist.

Die Nutzung im Setup (Admins) zeigt Tokens und Kosten je Bot und Monat, zusammengezählt über die wachen Rechner, mit
einer Auswahl für frühere Monate. Jeder Bot klappt auf in das, was seine Aufträge ausgelöst hat (Nachrichten im Chat,
Routinen, Aufträge anderer Bots, Missionen, Weiter nach dem Limit), seine Routinen und seine größten Chats, die Eingabe getrennt nach neu, aus dem Cache und in den
Cache geschrieben. Darunter stehen die teuersten Aufträge des Monats; Tippen öffnet die Antwort im Chat. Nur Zahlen,
wie die Engines sie melden, nie geschätzt.
Die Aufschlüsselung zeigt auch die Grundlast des Bots: was jeder Auftrag mitnimmt, bevor der Bot etwas tut,
gemessen beim ersten Auftrag eines neuen Chats (Claude und Codex), aufgeteilt in die Teile seines Systemprompts in
Zeichen, mit den MCP-Servern, deren Werkzeuge ebenfalls zählen. Bei einem Claude-Bot stehen CLAUDE.md-Dateien,
Regeln und MEMORY.md gezählt da, jede Datei so, wie Claude Code sie geladen hat. So sieht man, wo ein Bot leichter wird: ein langer
Wissens-Index, eine große CLAUDE.md.
Ein Bot, der keine Webseiten bedient, kommt ohne die Browser-Werkzeuge aus (Bot-Seite, „Browser-Werkzeuge“); die
Nutzung schlägt es vor, wenn ein Bot im Monat keines benutzt hat.
Ein Claude-Bot listet nur seine eigenen Skills (sein Ordner, die Ordner darüber, dein Nutzerordner, Plugins), nicht die,
die Claude Code mitbringt, und nicht die deines claude.ai-Kontos; „Alle Skills von Claude laden“ auf der Bot-Seite holt
sie zurück.

Jede Nachricht trägt den bisherigen Chat mit; die Engine hält ihn eine Weile im Cache (Claude: im Abo eine Stunde,
mit API-Schlüssel fünf Minuten), danach wird er zum vollen Preis neu eingelesen. Öffnest du nach so einer Pause einen
langen Claude-Chat, bietet eine Zeile über dem Eingabefeld „Komprimieren“ und „Leeren“ an, bevor du tippst. Das
Menü des Kontext-Rings hat Knöpfe mit je einem Wort: „Komprimieren“ (Claude), „Übergabe“, „Leeren“ und zuletzt
„Details“. „Übergabe“ gibt es für alle Engines: Der Bot schreibt sich eine kurze
Übergabe (Ziel, Stand, offene Punkte, Dateien), und deine nächste Nachricht beginnt damit eine neue Sitzung statt mit
dem ganzen Chat. Der Verlauf bleibt sichtbar. „Details“ erklärt, was die vier Knöpfe tun und wann welcher passt; bei
Claude zeigt die Seite dazu, was den Kontext füllt, nach Systemprompt,
Werkzeugen, MCP-Servern, Gedächtnisdateien und Nachrichten, und listet die MCP-Server mit dem Gewicht ihrer
Werkzeuge: einen für diesen Chat abschalten, bis er neu beginnt, oder einen fehlgeschlagenen neu verbinden, ohne den
Chat neu zu starten.

Der Tooltip des Kontext-Rings sagt, wie lange der Cache eines Claude-Chats noch hält: die verbleibenden Minuten und bis
wann.

„Sparmodus“ neben „Plan“ in der Modellwahl schaltet einen Chat auf Sparen, mit jeder Engine: Der Bot liest Dateien
gezielt, hält Ausgaben kurz, berichtet knapp, schlägt bei einem neuen Thema einen neuen Chat vor und denkt auf
niedriger Stufe, wenn du keine gewählt hast. Der Modell-Knopf zeigt es, solange er an ist.

Jeder Bot kann seinen eigenen Verbrauch mit dem Werkzeug `get_usage` lesen (die Bots eines Admins den aller Bots),
nur Zahlen und Namen. „Wochenbericht einrichten“ in der Nutzungsübersicht legt für einen Bot deiner Wahl eine Routine
an: Jeden Montag um 8 Uhr nennt er in einer leeren Sitzung mit kleinem Modell höchstens fünf Auffälligkeiten der Woche,
jede mit einem Vorschlag. In einer ruhigen Woche fällt der Lauf nach einer Prüfung ohne KI aus und kostet nichts.
Umstellen bleibt bei dir.

Arbeitet eine Routine oder ein Bot dauerhaft leicht auf einem großen Modell, schlägt die App das nächstkleinere vor
(„Sonnet würde wohl reichen“), mit dem, was es spart. Sie wechselt nie von selbst: Du entscheidest oder sagst, dass
sie es nicht mehr vorschlagen soll. Läuft das Backend mit altem Code, bietet die Statusseite einen Neustart an, der
wartet, bis kein Bot mehr arbeitet; sie nennt, worauf er wartet, und „Jetzt neu starten“ startet nach einer
Rückfrage sofort. Neben der Adresse des Relays steht seine Version; ist das Relay älter als die App oder ein
Backend, sagt es die Statusseite.

## 33. KI-Anbieter

Bots laufen standardmäßig mit Claude Code. Ein Bot, oder ein einzelner Chat, kann auch OpenAI Codex, Cursor,
GitHub Copilot, Google Antigravity, OpenCode, Hermes Agent, der beim Arbeiten eigene Skills anlegt, Qwen Code, Goose oder die Modelle eures Langdock-Arbeitsbereichs nutzen. Das Modell wählst du je Bot, der Infrastruktur-Bot kann
also auf etwas anderem laufen als der Entwickler.

Das Standardmodell von Claude und Codex stellst du im Setup ein, in den Einstellungen der Engine unter „Coding
Agents“. Es steht danach in den Einstellungen der Engine selbst, sodass auch ein Terminal auf dem Rechner damit
startet, und ein Bot auf „Standard“ zeigt das Modell, das wirklich läuft. Claudes Namen haben keine Version, nach
einem Update läuft also das neueste Opus oder Sonnet. Daneben stellst du den Standard-Denkaufwand für alle Chats ohne
eigene Stufe ein; der erste Eintrag nennt die Stufe, die das Modell von sich aus nimmt.

In der Modellwahl legt ein Chat auch fest, wie viel das Modell nachdenkt (Claude und Codex). Weniger ist schneller
und verbraucht weniger Tokens, mehr hilft bei schweren Aufgaben. Die Auswahl markiert die Stufe, die wirklich läuft,
aus den Einstellungen der Engine oder die des Modells, und eine gewählte Stufe steht am Modell-Knopf; ein Tipp auf die
markierte Stufe nimmt die eigene Wahl des Chats wieder weg.

Ein eigener Endpunkt bringt jede OpenAI-kompatible API: Ollama auf deinem Rechner, LiteLLM, DeepSeek, Qwen oder
OpenRouter. Trag unter Setup, KI die Adresse ein, dazu einen Schlüssel, wenn er einen verlangt, und die Modelle stehen in
der Modellauswahl.

Langdock bringt die Modelle eures Langdock-Arbeitsbereichs, mit einem Schlüssel in den Einstellungen des Rechners unter
KI-Anbieter, den der Rechner vor dem Speichern bei Langdock prüft. Claude-Modelle laufen auf Claude Code, die anderen,
etwa GPT oder Gemini, auf OpenCode, beide über Langdock in dessen EU-Region.

Jeder Anbieter meldet sich mit deinem eigenen Abo oder deinem eigenen Schlüssel an, auf deinem eigenen Rechner.
OpenFolk sieht diese Anmeldungen nie und verkauft keine Tokens. Zum Ausprobieren ganz ohne Konto brauchen die
kostenlosen Modelle von OpenCode keine Anmeldung.

Lokale Modelle mit Ollama laufen ebenfalls über OpenCode: Das Modell auf deinem eigenen Rechner ist dann selbst der
Bot, mit seinen Werkzeugen und deinen Freigaben, und nichts verlässt den Rechner.

Der Pro-Plan von Anthropic enthält Fable nicht. Dort ist Fable in der Modellauswahl grau, mit dem Grund dazu, und Bots, die
darauf stehen, laufen auf Opus. Nach einem Upgrade wird es von selbst frei.

## 34. Abo und API-Schlüssel

Claude kann über dein Abo laufen, über einen API-Schlüssel oder über beides nach Regeln. Mit beidem nutzen die Bots
das Abo, bis es sein Limit meldet, und machen dann mit dem API-Schlüssel weiter, bis das Limit zurückgesetzt wird,
höchstens bis zu einem Tagesbetrag, den du festlegst.

Der Auftrag, den das Limit gestoppt hat, läuft mit dem Schlüssel noch einmal. Eine lange Aufgabe stirbt so nicht um
drei Uhr nachts, weil das Wochenfenster voll ist.

Ein Chat, dessen Auftrag am Limit von Claude oder Codex abbrach, macht nach dem Reset von selbst weiter. Eine Zeile im
Chat sagt das, mit „Nicht weitermachen“, wenn er lieber auf dich warten soll.

Hast du mehr als einen eigenen Plan, etwa ein Einzelabo und einen Team-Sitz? Die weiteren Claude- oder
ChatGPT-Anmeldungen fügst du unter Setup › KI bei Claude oder Codex über „Ändern“ hinzu. Mit dem Schalter läuft ein Auftrag am Limit auf deiner nächsten
freien Anmeldung noch einmal, der Chat sagt, welche jetzt läuft, und nach dem Reset gehen die Bots zurück. Bei
ChatGPT meldest du dich mit einem Code auf einem beliebigen Gerät an, und der Thread läuft einfach weiter.

Das Abo funktioniert auch auf einem Server ohne Bildschirm, auch vom Handy oder iPad aus, ganz ohne Terminal:
In den ersten Schritten „Anmeldung starten“ tippen, den Link öffnen, bei Anthropic anmelden und den Code in die Zeile
darunter einfügen. OpenFolk speichert weder Code noch Token und hakt den Schritt selbst ab. Wer lieber das Terminal
des Servers nimmt, tippt dort `openfolk-login`.

In der letzten Woche, bevor die Claude-Anmeldung eines Rechners endet, sagt das Setup es, mit „Neu anmelden“ daneben, und
sieben, drei und einen Tag vorher kommt eine Benachrichtigung.

## 35. Chats mit Personen

OpenFolk ist auch ein Messenger für Menschen. „+“ → „Person“ öffnet einen Chat mit einem Teammitglied oder einem
Kunden auf demselben Relay. Texte, Dateien und Sprachnachrichten gehen hin und her, mit Benachrichtigungen, Suche
und allem, was ein Chat hat.

Ein Chat mit einer Person hat ein eigenes Panel in der Spalte neben dem Chat: ein Kurzprofil, die Aktionen wie
Blockieren und für Admins die Einstellungen dieses Kontos. Lesebestätigungen zeigen, wann die andere Person den Chat
geöffnet hat: Die Häkchen deiner Nachrichten werden zu gelesen.

Ein Bot kann an eine Person übergeben: Er schickt ihr seine Zusammenfassung, sie bekommt eine Benachrichtigung, und
du machst mit ihr direkt weiter. Bots lesen die Chats zwischen Personen nicht. „Blockieren“ hält Nachrichten in
beide Richtungen auf.

Ein Bot kann einer Person deines Kontos auch selbst schreiben, etwa einen Projektstand für eine Kollegin statt einer
Mail. Die Nachricht steht in deinem Chat mit ihr, mit dem Namen des Bots gekennzeichnet; den vollen Text gibst du
vorher auf einer Karte frei, und die Antwort geht an dich, nicht an den Bot.

Mit einer Karte geht Zusammenarbeit noch weiter: Dein Bot schickt einer Kollegin oder einem Partner eine Frage mit
Optionen, und eine Option kann eine fertige Anweisung für einen ihrer Bots enthalten. Die Person liest sie, wählt einen
ihrer Bots und gibt frei, oder sie lehnt ab. Ihr Bot arbeitet nach ihren Regeln, und du bekommst das Ergebnis, sobald
sie es freigibt.

Auch Menschen mit einem eigenen OpenFolk auf einem anderen Relay erreichst du. Jeder hat eine Adresse wie
`name@relay`: Gib sie unter „+“ → „Person“ ein oder füge einen Kontaktlink ein. Die erste Nachricht ist eine
Kontaktanfrage, die die andere Person annimmt, ablehnt oder blockiert. Der Chat ist zwischen euren Rechnern
verschlüsselt, kein Relay liest ihn oder hebt ihn auf, und eine Nachricht wartet bei dir, bis drüben ein Rechner an
ist. Du entscheidest, ob jeder anfragen darf, nur deine Kontakte schreiben dürfen oder niemand.

Ein eigenes Relay brauchst du dafür nicht. Läuft OpenFolk nur auf deinem Computer, bietet „Person“ einen kostenlosen
Benutzernamen wie `@lisa` an. Das Postfach `chat.openfolk.app` reicht die verschlüsselten Nachrichten weiter; es sieht, wer wem
wann schreibt, kann aber nichts lesen und speichert keine Nachricht. Unter Setup › App › „Chats mit anderen Relays“ stehen der
Schalter und der Wiederherstellungscode, mit dem du den Namen auf einen neuen Rechner mitnimmst.

„@“ im Eingabefeld bietet neben Bots auch Personen an. Ein Bot weiß dann, wen du meinst, und kann der Person nach deiner
Freigabe schreiben.

## 36. Konten

Eine Installation kann mehrere Menschen bedienen: dich beruflich und privat, eine Kollegin, ein Konto je Kunde.
Jedes Konto hat eigene Bots, Chats, eigenes Wissen, eigene Geräte und eigene Anmeldungen bei den KI-Anbietern, Abos
und Verbrauch bleiben also getrennt.

Du lädst jemanden mit einem Link oder QR-Code ein. Je Konto legst du fest, welche Rechner es nutzen darf, zum
Beispiel nur den Cloud-Server für einen Kollegen, und ob es allen schreiben darf oder nur den Admins. Ein Kunde
erreicht dann sein Team und keinen anderen Kunden. Außerdem legst du fest, ob es Bots anlegen und verwalten darf: Ohne
dieses Recht chattet die Person mit den vorhandenen Bots und kann keine anlegen, duplizieren, ändern oder löschen.

Ein Gerät kann in mehreren Konten gleichzeitig angemeldet sein und zeigt deren Bots in einer Liste.

Je Rechner wählst du, ob ein Konto alle freigegebenen Ordner nutzen darf oder nur bestimmte; seine Bots laufen dann nur
dort. Jedes Konto hat einen Benutzernamen zum Anmelden, der auch der vordere Teil seiner Adresse ist. Ein Bot kann ein
neues Konto für dich vorbereiten; angelegt wird es, wenn du auf „Übernehmen“ tippst.

Ein Bot kann auch Name und Bild des Kontos ändern, in dem er arbeitet, wenn du ihn darum bittest: Eine Karte zeigt beides
vorher, und dein Gerät führt die Änderung aus.

## 37. Eine Person auf ihrem eigenen Computer

Eine Mitarbeiterin oder ein Kunde kann die eigenen Bots auf dem eigenen Computer laufen lassen, mit dem eigenen Abo,
während du diese Bots von deinem OpenFolk aus einrichtest. Du bereitest das Konto vor, wählst die Bots, zum Beispiel
einen Support-Bot, der das Projekt nur liest, und einen Entwicklungs-Bot, der es ändert, und schickst einen Link.

Die Person installiert die Desktop-App, öffnet den Link und findet ihre Bots fertig vor, die Repositorys geklont.
Deine Bots, Chats und Rechner erreichen ihren Computer nie, und ihre Chats erreichen deine Rechner nicht. Du kannst
ihre Bots später ändern; die Änderung kommt an, sobald ihr Computer das nächste Mal online ist.

## 38. Mehrere Relays

Ein Relay je Kunde, eines für die Firma, eines privat. Die Desktop- und die Mobile-Apps können in mehreren Relays
gleichzeitig angemeldet sein. Jedes Relay behält seine eigenen Rechner, Konten und seinen eigenen Schlüssel.

Die Liste zeigt die Bots aller Relays zusammen, mit dem Namen des Relays als Kennzeichen. So musst du nicht zwischen
Installationen wechseln, um zu sehen, wer auf dich wartet.

## 39. Der Tresor

Bots brauchen Zugangsdaten für ihre Arbeit: das API-Token des Hosters, das Passwort eines Mail-Kontos. Die gehören
nicht in einen Chat. Sie kommen in den Tresor im Setup, der wie ein Passwortmanager funktioniert: je Dienst
ein Eintrag mit Titel, Webseite (die App zeigt das Logo der Seite daneben), Feldern wie Benutzername und Passwort, bei
Bedarf weiteren, und den Bots, die ihn nutzen dürfen.

Jedes Feld ist eine Umgebungsvariable, die ein Bot über ihren Namen verwendet, ohne den Wert je zu sehen. Ein
Benutzername bleibt lesbar; ein geheimes Feld (ein Passwort, ein Token) wird in der App nie wieder angezeigt, nur
ersetzt oder gelöscht, und er wird in allem geschwärzt, was ein Bot sagt und tut. Er kann so nicht in
einer Antwort oder im Verlauf landen. Auf der Festplatte liegt der Tresor verschlüsselt.

„Verlauf“ hält überschriebene und gelöschte Werte 30 Tage lang und holt sie mit einem Tipp zurück, auch wenn ein Bot sie
ersetzt hat. „Schlüssel“ übergibt den Schlüssel des Tresors an Windows oder den Schlüsselbund des Macs: Eine Kopie des
Datenordners nützt dann niemandem auf einem anderen Computer. Den Wiederherstellungsschlüssel bewahrst du vorher woanders
auf, etwa in deinem Passwortmanager; er öffnet den Tresor nach einer Neuinstallation wieder.

Jeder Bot-Ordner hat einen eigenen Tresor: seine `.env`. Das Setup listet jeden Ordner; seine Seite zeigt die
Variablen der Datei und schreibt jede Änderung direkt hinein, sodass die Skripte des Projekts und die Bots immer
dasselbe sehen. Gibt es noch keine `.env`, legt die erste Variable sie an und hält sie aus Git heraus.

Mit mehreren Rechnern hält Setup › Tresor › „Abgleich zwischen Rechnern“ die `.env`-Dateien gleicher Projekte gleich,
verschlüsselt von Rechner zu Rechner. Anfangs ist er aus, und auf Wunsch beginnt er mit einer Vorschau. Eine Änderung auf
einem Rechner geht von selbst zu den anderen; ein Wert, der auf zweien geändert wurde, wartet auf deine Wahl, und
Überschriebenes lässt sich 30 Tage lang zurückholen. Ordner, Pfade und OpenFolks eigene Geheimnisse bleiben auf ihrem
Rechner. Ein Backup ist das nicht.

Braucht ein Bot einen Zugang, den nur du hast, legt er den Eintrag selbst an, mit Name, Titel und Webseite. Der Tresor
zeigt ihn als „Wert fehlt“, und dir bleibt nur, den Wert einzutragen. Ein Passwort fügst du nie in einen Chat ein.

Nutzt du schon einen Passwortmanager, fügst du ihn unter Setup › Tresor › Tools hinzu: 1Password, Bitwarden
Secrets Manager oder KeePassXC. Ein Feld im Tresor hält dann statt des Passworts einen Verweis (etwa
`op://Tresor/Eintrag/Feld`), und der Rechner holt den Wert erst, wenn ein Bot ihn braucht. Das Passwort liegt nur noch
im Passwortmanager, mit dessen Backup und Verlauf. Die Seite zeigt die Schritte, oder die Leitung deiner Bots richtet es
mit dir im Chat ein.

Bei 1Password holt „Logins übernehmen“ auf dessen Seite deine Logins in den Tresor: als Kopie mit Passwort und
Einmalpasswort, die danach ohne 1Password funktioniert, oder als Verweis. Zuerst darf sie kein Bot nutzen, wer darf,
wählst du dabei. Verweise lassen sich später auf demselben Weg in Kopien umwandeln.

Fragt eine Website nach einem Einmalcode (2FA), tippt OpenFolk den aktuellen Code selbst ein. Dafür trägst du im Eintrag
unter „Einmalpasswort (2FA) hinzufügen“ den Schlüssel ein, den die Website beim Einrichten zeigt, oder der Eintrag
verweist auf ein Login in 1Password oder KeePassXC, das ihn hat. Die Bots bekommen den Schlüssel nicht. Damit liegen beide
Faktoren an einer Stelle: Gib den Bots nur die Logins, die sie brauchen.

## 40. Ende-zu-Ende-Verschlüsselung

Alles zwischen deinen Geräten und deinen Rechnern ist Ende-zu-Ende-verschlüsselt, vom ersten Start an: Chats,
Dateien, Verlauf, der Abgleich zwischen den Rechnern. Das Relay in der Mitte reicht nur weiter, was es nicht lesen
kann, und speichert keine Nachrichten.

Die Anmeldungen deiner KI-Anbieter verlassen deine Rechner nie. Wer das Relay betreibt, auch du selbst auf einem
gemieteten Server, kann keinen Chat lesen und deine Abos nicht nutzen.

## 41. Geräte und Anmeldung

Ein neues Gerät kommt mit einem Kopplungslink oder QR-Code dazu, den ein schon angemeldetes Gerät erzeugt. Der Link
gilt einmal, 15 Minuten lang, und übergibt auch den Schlüssel. Es geht auch andersherum: Ein angemeldetes Handy
scannt den QR-Code auf der Anmeldeseite eines neuen Laptops.

Jedes Gerät hat seinen eigenen Schlüssel und lässt sich einzeln abmelden. Jede neue Anmeldung löst eine
Benachrichtigung aus, und ein zweiter Faktor (TOTP) lässt sich einschalten.

## 42. Connectoren

Die Dienste, die mit deinem Claude-Konto verbunden sind, etwa Gmail oder Drive, sind mächtig, und nicht jeder Bot
soll sie erreichen. Sie bleiben den Bots verschlossen, bis du sie zulässt: ein Schalter für den Rechner in dessen
Einstellungen, dann einer je Konnektor auf der Seite des Bots. Solange du nichts einschaltest, hat ein Bot keinen.

Die Seite des Bots listet die Konnektoren, die er hat: die von OpenFolk, den Browser, die seines Ordners und deiner
Einstellungen von Claude Code und die deines Claude-Kontos mit ihren Schaltern. Die Browser-Werkzeuge stellst du
je Bot ein: die seines Rechners, nur Playwright oder keine.

Werkzeuge, die du selbst für ein Projekt eingerichtet hast, funktionieren wie bisher. Jeder Aufruf eines externen
Dienstes fragt in der Standard-Stufe vorher nach einer Freigabe, und „Immer für diesen Bot“ merkt sich deine
Antwort.

Auch Server für weitere Werkzeuge (MCP) verwaltest du in der App: Setup › KI › Claude › „Ändern“ listet die des Rechners mit
ihrem Stand, fügt einen mit Name und Adresse hinzu und meldet dich dort an oder ab. Bei einem Server aus der `.mcp.json`
im Ordner eines Bots meldest du dich auf der Seite des Bots an: „Konnektoren“, den Server antippen, „Anmelden“. Das geht
auch vom Handy.

## 43. Melden

„Melden“ im Menü einer Bot-Antwort oder der Nachricht einer Person schickt sie mit einem Grund an die Admins deines
Relays. Gibt es keinen weiteren Admin, geht die Meldung an den Herausgeber der App.

Das zählt dort, wo sich mehrere Menschen eine Installation teilen: Etwas, das nicht hätte geschrieben werden sollen,
erreicht jemanden, der handeln kann.

## 44. Apps für jedes Gerät

Überall dieselbe App: im Browser, installierbar auf dem Startbildschirm; als Desktop-App für Windows, macOS und
Linux; und als App für iOS und Android. Was du auf dem Handy siehst, siehst du auch am Schreibtisch.

Die Desktop-App bringt alles mit. Installieren, eine Coding-Engine verbinden, „OpenFolk neu einrichten“ wählen, und sie lässt deine Bots auf diesem
Computer laufen, ohne Terminal, und aktualisiert sich selbst: Du siehst den Fortschritt des Downloads, und „Jetzt neu
starten“ zeigt die Installation, statt still zu werden. „Später“ heißt später, das Update wartet auf den nächsten
Start. Ein Bot-Ordner außerhalb der Ordner, die die App nutzen darf, bekommt einen Knopf, um ihn freizugeben. Die
Mobile-Apps bringen native Benachrichtigungen mit
und legen den Schlüssel im sicheren Speicher des Handys ab.

„Neues Fenster“ öffnet ein weiteres vollständiges OpenFolk-Fenster, angemeldet wie das erste: im Menü „Datei“
(Strg+Alt+N), im Tray, per Rechtsklick auf das App-Symbol in der Taskleiste oder im Dock oder im Menü des Logos oben
links. Dieses Menü sucht auch nach Updates oder bietet „Neu starten und aktualisieren“ an, sobald eine neue Version
geladen ist.

Nach einem Update zeigt die Desktop-App, was neu ist, einmal je Version: die Highlights als kurze Karten, die
vollständigen Notes darunter eingeklappt. Eine Auswahl neben dem Titel zeigt die Notes einer früheren Version.

Die Oberfläche gibt es auf Deutsch und Englisch.

„Neuerungen ausprobieren“ unter den Notes gibt sie an den Bot, der die anderen leitet. Er geht die Neuerungen in seinem Chat
einzeln mit dir durch und richtet ein, was du haben möchtest.

Nach der Anmeldung beim KI-Anbieter fragt eine neue Installation nach dem, was die Bots noch brauchen: Node.js, Sprachnachrichten
und die Browser-Automatisierung, je mit dem Nutzen, „Einrichten“ und „Später“. Bist du neu bei KI, sag es der Leitung auf ihre
erste Frage: Dann erklärt jeder Bot in Alltagssprache, was er ändert und warum.

Für Bildschirmaufnahmen blendet „Präsentation“ unter Setup › App ausgewählte Bereiche, einzelne Bots, Gruppenchats und Personen
auf diesem Gerät überall aus. Das Menü hinter dem Logo schaltet sie ein und aus.

## 45. Drei Wege, es zu betreiben

Auf einem Computer: Desktop-App installieren und loslegen. Mehr braucht es nicht, und alles bleibt auf diesem
Rechner.

Mit einem eigenen Relay auf einem kleinen Server: Dein Handy erreicht deine Bots von überall, Benachrichtigungen
kommen an, und schlafende Rechner lassen sich wecken. Deine Rechner verbinden sich nach außen, am Router muss also
nichts geöffnet werden.

Kein eigener Server? „Relay buchen“ in der Desktop-App gibt dir für 9 € im Monat ein eigenes Relay bei openfolk.app.
Du bezahlst im Browser, dein Rechner richtet es selbst ein und zieht um; danach scannst du den QR-Code mit dem Handy.
Kündbar jederzeit, und zurück zum eingebauten Relay geht es, wann du willst.

Ganz auf einem Server: Bots, die laufen, während alle deine Computer aus sind. Für alle drei Wege gilt dieselbe
Regel: Das Relay reicht verschlüsselte Daten weiter, und Sessions, Verlauf und Anmeldungen bleiben auf den Rechnern,
auf denen die Bots laufen.

## 46. Open Source

OpenFolk ist Open Source unter der AGPL (GNU Affero General Public License, Version 3). Du darfst es nutzen, ändern
und weitergeben, für dich und für deine Kunden; wer eine geänderte Fassung weitergibt oder anderen als Dienst
anbietet, teilt diese Änderungen unter derselben Lizenz. Was deine Bots bauen und die Agenten-Pakete, Skills und
Werkzeuge, die du ergänzt, bleiben deins und sind davon nicht berührt. Betreibst du es selbst, gibt es kein Konto bei
uns und kein Abo bei uns, und deine Chats bleiben auf deinen eigenen Rechnern.

Der Code liegt auf GitHub unter [OpenFolk/OpenFolk](https://github.com/OpenFolk/OpenFolk). Fehler, Ideen und
Beiträge sind dort willkommen.

## 47. Agenten-Pakete

Ein Bot, den du gebaut hast, kann als Paket zu jemand anderem: ein Git-Repository mit seinen Anweisungen
(`AGENTS.md`), seinen Skills, seinem Wissen, seinen Routinen und einer Datei, `openfolk-agent.json`, die
Herausgeber, Lizenz und die nötigen Zugangsdaten nennt, ohne deren Werte. Bitte den Bot, sich als Paket zu schreiben,
dann legt er diese Datei in seinen Ordner; veröffentlicht wird mit einem Commit und einem Tag wie `v1.0.0`. „Im
Agent-Marktplatz anbieten“ in den Einstellungen des Bots kommt mit dem Marktplatz.

Installieren geht andersherum: „Aus Paket installieren …“ auf der Seite für einen neuen Bot nimmt die Adresse des
Repositorys (und für ein privates einen Token). Bevor etwas installiert wird, siehst du, was das Paket mitbringt und
darf: seine Arbeitsanweisungen im Wortlaut, Routinen, Skills, Werkzeug-Server und die Dateien, die von selbst wirken
würden. Beim Holen und Installieren läuft nichts davon. Routinen kommen pausiert, Werkzeug-Server nur die, die du
anhakst, Zugangsdaten landen in deinem Tresor nur für diesen Bot, und ein Paket aus einer Quelle, die keiner deiner
Bots nutzt, fragt vor jeder Änderung.

Eine neuere Version zeigt sich am Bot mit dem, was sie ändert; übernommen wird sie nur, wenn du es sagst.

Über dem Adressfeld steht der Katalog geprüfter Agenten: Agenten von OpenFolk, jeder genau in der Version angesehen, die
installiert wird. Ein Tipp zeigt dieselbe Vorschau, markiert „Geprüft“; hat sich die Version im Repository seitdem
geändert, wird sie abgelehnt statt installiert. Ein Paket über eine eigene Adresse ist „Nicht geprüft“. Der Katalog
lässt sich im Setup abschalten.

Wer Agenten baut, bekommt unter Agenten › Marktplatz eine Werkstatt: jeden entstehenden Agenten mit Stand und Schritten, zum
Testen als Kopie, zum Freigeben für genau die gesehenen Dateien oder zum Zurückgeben mit einer Notiz.

## 48. Browser-Extension

Die OpenFolk-Extension für Chrome und Edge bringt die ganze App in die Seitenleiste des Browsers: alle Chats,
Freigaben und Einstellungen neben der Seite, auf der du gerade bist. „An OpenFolk senden“ im Kontextmenü legt eine
Seite, eine Auswahl, einen Link oder ein Bild in das Eingabefeld des offenen Chats, und „Diese Seite anhängen“ neben dem
Feld hängt den aktuellen Tab an. Gesendet wird von dir. Die Extension verlangt keinen Zugriff auf deine Websites: Sie
liest einen Tab nur, wenn du ihn anklickst.

Ein Bot darf auch in deinem eigenen Chrome arbeiten, in dem du überall angemeldet bist: „Darf in meinem eigenen Chrome
arbeiten“ auf seiner Seite. Den Browser bedient OpenFolk auf diesem Rechner, nicht die Extension, sobald du in Chrome
Remote-Debugging eingeschaltet hast; die Seitenleiste zeigt, ob es an ist, und öffnet Chromes Seite dafür mit einem
Knopf. Nachrichten aus der Seitenleiste sagen dem Bot, welchen Tab du meinst, und während er arbeitet, zeigt die Leiste
das an, mit Stopp. Zahlungs- und Bankseiten bleiben für ihn gesperrt, und jede Website außerhalb seiner Liste fragt
vorher. Solange der Schalter an ist, könnte auch jedes andere Programm unter deinem Konto auf diesem Rechner dieses
Chrome steuern; die Seite des Bots sagt das.

Auf einer Seite, die zu einem Eintrag deines Tresors gehört, bietet die Seitenleiste „Mit Tresor anmelden“: OpenFolk
tippt Benutzername und Passwort selbst ins Formular, nur auf genau dieser Website, und das Passwort geht nie durch die
Extension, die App oder das Relay. In der Ansicht des Bot-Browsers erscheint derselbe Knopf über der Anmeldeseite. Bots melden sich genauso mit `vault_login` an, ohne das Passwort je zu sehen.
