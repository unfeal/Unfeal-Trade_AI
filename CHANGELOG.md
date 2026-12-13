# Update-Log

Veröffentlichte Versionen von UNFEAL Trading AI, neueste zuerst.

## [v1.10.1](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.10.1) · 2026-12-13

- Der Paper-Tab verlinkt zur gespeicherten Marktdaten-Sitzung im Agenten-Labor. Dort steht, welche Sitzung den lokalen Server braucht und welche bei geöffneter Ansicht läuft.
- Der Server fragt nur fehlende abgeschlossene Stundenkerzen ab, holt sie nach einer Pause nach und zeigt fehlende Daten, den letzten Kerzenstand und die Abrufzeit an.

## [v1.10.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.10.0) · 2026-12-13

- Neue Updates lassen sich über den Update-Dialog starten. Android lädt kompatible App-Inhalte aus einer geprüften, signierten APK und öffnet die neue Ansicht direkt.
- Die portable Windows-App prüft die heruntergeladene EXE per SHA-256, tauscht sie aus und startet den lokalen Server neu. Der Handelsplan bleibt gespeichert.

## [v1.9.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.9.0) · 2026-12-12

- Im Handelsplan kannst du dein SOL-Guthaben aus Phantom, den geplanten Einsatz und den Zielwert des Einsatzes eintragen. Die App speichert den Plan auf dem Gerät und übernimmt den Einsatz ins Swap-Formular.
- Die App prüft den Verkaufsbetrag bei der Raydium-Vorschau und vor dem Öffnen von Phantom gegen den Einsatz. Den Swap bestätigst du in Phantom.
- Für Windows x64 gibt es eine portable EXE mit eigener Node.js-Laufzeit. Sie öffnet dieselbe Live-Trading-Ansicht wie die Android-App im Standardbrowser.

## [v1.8.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.8.0) · 2026-12-12

- Live-Trading bietet eine Raydium-Swap-Vorschau mit erwartetem Erhalt, Mindestbetrag, Preiswirkung und Pool-Gebühren.
- Das Angebot verfällt nach 30 Sekunden und wird bei einer Änderung von Betrag oder Tokenpaar ausgeblendet.

## [v1.7.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.7.0) · 2026-12-12

- Live-Trading vergleicht vier Strategien für SOL, BTC und ETH anhand abgeschlossener Hyperliquid-Stundenkerzen. Der Kursstand ist sichtbar. Veraltete Daten liefern kein Richtungssignal.
- Die lokale Web-App zeigt mit eingerichtetem X-Zugang die jüngste Stimmung und verlinkt die zugrunde liegenden Posts direkt vor dem Swap.

## [v1.6.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.6.0) · 2026-12-12

- Paper-Trading läuft im Node.js-Server weiter, wenn der Browser geschlossen ist. Aktive Sitzungen werden nach einem Serverneustart fortgesetzt.
- Die Agenten-Übersicht zeigt Strategie, Scanner, X, Audit und Risiko mit Datenstand und abweichenden Signalen.

## [v1.5.2](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.5.2) · 2026-12-09

- Update-Popups zeigen die wichtigsten Änderungen der angebotenen Version direkt über dem Download.

## [v1.5.1](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.5.1) · 2026-12-07

- Die Android-App prüft GitHub direkt und startet nach Wiederherstellung der Internetverbindung einen neuen Versuch.
- Installierte Version und Button zur Update-Suche stehen oben in der Live-Trading-Ansicht.

## [v1.5.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.5.0) · 2026-12-07

- Live-Trading öffnet sich beim Start der Android-App und ist der erste Tab.
- Das Swap-Formular wurde neu gestaltet. Der Phantom-Button steht über dem Coin-Scanner, und die Swap-Richtung lässt sich umkehren.

## [v1.4.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.4.0) · 2026-12-07

- Das Agenten-Labor für BTC, ETH und SOL vergleicht Strategien mit getrennten Trainings-, Validierungs- und Testzeiträumen auf Hyperliquid-Daten.
- Audit und Risikoanalyse prüfen Hinweise auf Look-ahead-Bias und Overfitting sowie Drawdown, Hebel, Gebühren, Slippage und Funding.
- X-Signale lassen sich mit Kursbewegungen vergleichen. Dazu kamen tägliche UTC-Berichte und gespeicherte Paper-Sitzungen.

## [v1.3.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.3.0) · 2026-12-07

- Der neue Solana-Coin-Scanner bewertet unter anderem Liquidität, Volumen und Kursbewegung. Er enthält eine Watchlist und übernimmt gewählte Coins ins Swap-Formular.
- Der Server kann im Hintergrund scannen und optional X-Erwähnungen ergänzen.
- Live-Trading übergibt das ausgewählte Solana-Tokenpaar zur Prüfung und Bestätigung an Phantom.

## [v1.1.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.1.0) · 2026-12-07

- Memecoin Desk wurde zu UNFEAL Trading AI. Die Oberfläche erhielt ein violett-schwarzes Design, ein neues App-Icon und eine gemeinsame Navigation.
- Animierte Tabwechsel und Bedienfeedback kamen hinzu. Die App berücksichtigt die Systemeinstellung für reduzierte Bewegung.

## [v1.0.1](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.0.1) · 2026-12-07

- Die Web-App erhielt einen manuellen Update-Check und einen direkten Download-Link im Update-Popup.

## [v1.0.0](https://github.com/unfeal/Unfeal-Trade_AI/releases/tag/v1.0.0) · 2026-12-07

- Erster GitHub-Release von Memecoin Desk mit Web-ZIP und Update-Prüfung.
- Die signierte Android-APK mit Paper-Demo wurde dem Release als Download hinzugefügt.



