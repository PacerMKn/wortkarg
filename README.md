# Wortkarg

Partyspiel zum Begrifferaten für 2 bis 4 Teams. Drei Runden mit denselben Begriffen: frei erklären, ein Wort, Pantomime. Alle spielen am eigenen Handy, ohne Konto und ohne Installation.

## Wer sieht was

| Rolle | Anzeige |
| --- | --- |
| Erklärt gerade | Begriff, Uhr, Richtig / Weiter, Pause |
| Rät im selben Team | Uhr, Punkte, Zahl der Treffer (nicht den Begriff) |
| Andere Teams | bereits erratene Begriffe des Zugs, Uhr, Punkte (nicht den aktuellen Begriff) |
| Nach dem Zug | alle sehen die erratenen Begriffe, die offenen nur, wer erklärt hat |

Das Verstecken des Begriffs ist eine Frage der Anzeige: Wer die Datenbank ausliest, kann schummeln.

## Kartenauswahl (optional)

Bei n Personen bekommt jede 1/n der Karten plus zwei. Jede legt zwei davon weg, der Rest bildet den Stapel in der eingestellten Größe. Die Option liegt im Spielstand (`game.pick`), daher sind keine neuen Datenbankregeln nötig.

## Einrichten

1. Auf <https://console.firebase.google.com> ein eigenes Projekt anlegen (Spark-Tarif reicht), getrennt von LernBlatt.
2. **Authentication → Sign-in method → Anonym** aktivieren.
3. **Realtime Database** anlegen, Standort Belgien (europe-west1), im gesperrten Modus.
4. Unter **Regeln** den Inhalt von `database.rules.json` einfügen und veröffentlichen.
5. Erst danach in den Projekteinstellungen eine **Web-App** registrieren und die Werte in `js/firebase-config.js` eintragen. `databaseURL` muss dabei sein.
6. Repository auf GitHub, **Settings → Pages → Deploy from a branch → main**.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `js/lists.js` | Begriffslisten; neue Liste einfach anhängen |
| `js/game.js` | Spielregeln als reine Funktion, ohne Oberfläche und Netz |
| `js/net.js` | Verbindung über Firebase, dazu eine Variante im Speicher für die Vorschau |
| `js/app.js` | Bildschirme und Bedienung |
| `js/qrcode.js` | QR-Code (MIT, Kazuhiko Arase) |
| `database.rules.json` | Zugriffsregeln der Datenbank |
| `tools/preview.mjs` | baut eine Vorschau mit vier simulierten Handys |

Kein Build-Schritt nötig. Test: `npm test`.

Räume liegen mit Vornamen und Spielstand in der Datenbank. Verlässt die letzte Person das Spiel, wird der Raum gelöscht. Liegen gebliebene Räume gelten nach 24 Stunden als abgelaufen, bleiben aber gespeichert, bis derselbe Code neu vergeben wird oder du sie in der Konsole löschst.
