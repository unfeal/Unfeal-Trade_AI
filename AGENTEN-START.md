# Agenten-Labor

Unter **Agenten-Labor** BTC, ETH oder SOL wählen und **Markt und Regeln prüfen** starten. Die Simulation nutzt abgeschlossene Hyperliquid-Stundenkerzen und füllt modellierte Orders erst an der nächsten Eröffnung. Die Basisregel ist Long/Flat mit SMA 6/24. Momentum und Volatilität werden einzeln und zusammen verglichen.

- Der Strategie-Agent zeigt Basiszeitraum, Validierung und Schluss-Test. Die Vorauswahl beruht auf der Validierung.
- Der Audit-Agent meldet Hinweise auf instabile Ergebnisse, kleine Stichproben, fehlende Kosten und zeitliche Probleme. Drei Kürzungstests prüfen, ob spätere Kerzen bereits berechnete Fills oder Equity verändern.
- Der Risiko-Agent zeigt Drawdown, den modellierten Hebel und einen Kostenstress. Funding ist ein Szenario. Liquidationen, Maintenance Margin und Orderbuch-Fills werden nicht simuliert.
- Der Berichtsagent schreibt bei laufendem Node.js-Server stündliche Marktdaten-Auswertungen des zuletzt abgeschlossenen UTC-Tages als JSON nach `market-reports/`. Der Server prüft alle 15 Minuten, ob ein Tagesbericht fehlt.
- Der Paper-Agent verarbeitet neue vollständige Stundenkerzen bei aktiver Ansicht und holt nach dem Öffnen verfügbare Kerzen nach. Sitzungen bleiben lokal im Browser.
- In der lokalen Web-App startet **Gewählte Strategie auf dem Server starten** die Hintergrund-Sitzung. Nach einem Serverneustart wird sie aus `market-reports/paper-session.json` fortgesetzt. Bei fehlenden Kerzen bleibt der letzte vollständige Stand sichtbar. Stoppen behält den Verlauf bis zum Start einer neuen Serversitzung.
- Die **Agenten-Übersicht** zeigt Strategie, Audit, Risiko, X und Scanner mit Zeitstempeln. X-Tendenzen verwenden Posts der letzten sechs Stunden. Die Solana-Spot-Daten werden nur dem SOL-Markt zugeordnet.
- **X-Signale laden** holt bei eingerichtetem X-API-Zugang Posts und Antworten für den gewählten Markt. Der News-Agent ordnet Schlagwortsignale ein und vergleicht den Kurs bis zum Ende der nächsten vollen Stunde. Zeitliche Nähe belegt keine Ursache.

## X und Tagesberichte

Die Web-App mit `node lab-server.mjs` starten und `http://127.0.0.1:8787/agent-lab.html` öffnen. Den X-Bearer-Token serverseitig als `MEME_DESK_X_BEARER_TOKEN` setzen. Der Token bleibt auf dem Server. Mit `UNFEAL_LAB_X=1` sammelt der Server (auch bei geschlossenem Browser) alle 30 Minuten X-Posts für BTC, ETH und SOL. Dieses Polling ist standardmäßig aus. X-Zugriff kann API-Kontingent und Kosten verursachen.

Die Android-APK nutzt direkt die Marktdaten für Simulation, Auswertung und Paper-Sitzung. X und die geplante lokale Ablage der Tagesberichte nutzt du über die Web-App mit laufendem Node.js-Server.
