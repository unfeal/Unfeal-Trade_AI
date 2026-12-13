# UNFEAL Trading AI

Mobile Web-App für Solana-Paper-Trading und regelbasierte Marktanalyse. Enthält einen separat konfigurierbaren Spot-Bot für Jupiter.

## Android

Die signierte APK steht im aktuellen GitHub-Release. Die App startet direkt im Live-Trading. Die Paper-Demo öffnet sich über den Tab **Paper**. Serverfunktionen stehen in der parallel veröffentlichten Web-Version mit laufendem Node.js-Backend zur Verfügung.

## Windows

`unfeal-trading-ai.exe` aus dem aktuellen GitHub-Release starten. Die EXE für Windows x64 enthält Node.js und öffnet Live-Trading im Standardbrowser. Der lokale Server läuft, solange das Konsolenfenster geöffnet ist. Die Daten der EXE liegen unter `%LOCALAPPDATA%\UNFEAL Trading AI`. Für ein Update das Konsolenfenster schließen und die neue EXE starten.

## Start

ZIP entpacken und im Ordner mit Node.js 22+ `node lab-server.mjs` ausführen. Die App läuft dann unter http://127.0.0.1:8787. Setup für den Spot-Bot steht in SPOT-START.txt. Paper ist der Standardmodus. Mainnet wurde nicht live getestet.

## Agenten-Labor

Für Hyperliquid-Simulation, Strategie-Audit, Risiko, Tagesberichte und X-Beobachtung siehe [Agenten-Labor starten](AGENTEN-START.md).

## Updates

Die Änderungen jeder veröffentlichten Version stehen im [Update-Log](CHANGELOG.md).

Die App prüft beim Öffnen und bei aktiver Ansicht regelmäßig den neuesten stabilen GitHub-Release. Unter **Nach Updates suchen** lässt sich die Prüfung auch manuell anstoßen. Ab v1.10.0 startet **Jetzt aktualisieren** den Update-Vorgang aus dem Dialog. Android aktualisiert kompatible Web-Inhalte aus der signierten APK, ohne das Paket neu zu installieren. Bei Änderungen an der nativen Android-Laufzeit ist ein APK-Systemupdate erforderlich. Windows tauscht die portable EXE aus und startet den lokalen Server neu. Die ZIP-Version zeigt den Download-Link. Lokale Konfiguration, Bot-Wallet und Zustandsdateien bleiben erhalten.

Das Standard-Repository lautet `unfeal/Unfeal-Trade_AI`. Beim lokalen Server lässt es sich über `MEME_DESK_GITHUB_REPO` ändern. Für ein privates Repository kann serverseitig `MEME_DESK_GITHUB_TOKEN` mit Leserecht für Repository-Inhalte gesetzt werden.

Ein Release nutzt einen stabilen Tag wie `v1.0.0` passend zu `installedVersion` in `app-release.mjs`. Bei einem Update der statischen PWA zusätzlich die Cache-Version in `sw.js` erhöhen.

Wallet-Dateien, API-Schlüssel, persönliche Konfiguration und Handelszustand gehören nicht ins Repository.

## Veröffentlichung

Für jedes App-Update die Versionsnummer in `app-release.mjs` erhöhen und die dazugehörige signierte APK unter `android/releases/v<VERSION>/unfeal-trading-ai.apk` ablegen. Außerdem im [Update-Log](CHANGELOG.md) einen Abschnitt `## [v<VERSION>](...)` mit mindestens einem Änderungspunkt ergänzen. Der Workflow erstellt auf `main` daraus einen neuen GitHub-Release mit APK, Web-ZIP und den Änderungspunkten dieser Version. Die APK-Signatur und die Versionsnummer werden vor der Veröffentlichung geprüft. Bestehende Releases bleiben erhalten.
