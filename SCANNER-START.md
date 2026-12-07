# UNFEAL Trading AI · Scanner

## Android

Unter **Live-Trading → Coin-Scanner** lädt die APK DEX-Screener-Marktdaten, solange diese Ansicht geöffnet ist. Die Watchlist speichert bis zu 10 Solana-Mint-Adressen lokal. „Für Swap übernehmen“ füllt nur das Swap-Formular aus.

## Windows / Web mit Hintergrund-Scan

1. ZIP entpacken und im entpackten Ordner PowerShell öffnen.
2. Mit Node.js 22+ `node lab-server.mjs` starten.
3. `http://127.0.0.1:8787/live.html` aufrufen.

Der Server scannt alle zwei Minuten, solange der Node.js-Prozess läuft, auch bei geschlossenem Browser. Eigene Mints für den Hintergrund-Scan lassen sich vor dem Start über `$env:UNFEAL_SCANNER_WATCH='Mint1,Mint2'` setzen. Eine Wallet ist für den Scanner nicht erforderlich.

### Optional: X-Mentions

Vor dem Serverstart `UNFEAL_SCANNER_X` auf `1` und `MEME_DESK_X_BEARER_TOKEN` auf den eigenen X-API-Bearer-Token setzen. Der Token bleibt auf dem Server. Der Scanner fragt maximal alle 30 Minuten die 24-Stunden-Trefferzahlen zur Mint-Adresse der drei bestplatzierten Kandidaten ab, wenn der X-Zugriff Recent Counts erlaubt. Die Kontingente und Kosten richten sich nach dem X-API-Konto. Die Android-APK nutzt im direkten Modus nur Marktdaten.

## Bewertung

Die fünf Schwellen stehen beim jeweiligen Coin unter „Bewertung ansehen“. Das Ranking dient zur Recherche. X-Mentions werden separat angezeigt und fließen nicht in die Punktzahl ein.
