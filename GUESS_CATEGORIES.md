# Ratbare Kategorien — Stand & Konzept

Stand: 04.12.2026. Ergebnis des Spieler-Feedbacks „mehr ratbare Fakten,
Stadt-Land-Fluss-mäßig als konfigurierbare Kategorien".

## Was gebaut ist

Der Bonus-Guess (bisher Titel/Artist + Jahr) ist jetzt ein Satz **konfigurierbarer
Kategorien** in `rules.guess` (`src/game/types.ts`), jede in der Lobby pro Spiel
an-/abschaltbar (Fine-tuning in `GameSettings.tsx`). Jede richtige Kategorie
zahlt +1★, immer erst beim Reveal (`applyGuessReward` in `p2p/host.ts`), damit
der Token-Broadcast nichts verrät.

| Kategorie  | Regel                                | Bewertung                                                        |
| ---------- | ------------------------------------ | ---------------------------------------------------------------- |
| Song       | `require` (either/title/artist/both) | Fuzzy-Match, Typo-tolerant                                        |
| Jahr       | `yearBonus` + `yearTolerance`        | ± Toleranz in Jahren                                              |
| **Länge**  | `lengthBonus` + `lengthToleranceSec` | ± Toleranz in Sekunden gegen `durationMs` (Eingabe „3:45" oder Sekunden) |
| **Album**  | `albumBonus`                         | Fuzzy wie der Titel — Editions-Suffixe („Remastered") verzeihen   |

Alle Modus-Presets lassen die neuen Kategorien aus (Default), dadurch bleiben
die Presets stabil erkennbar; einschalten ⇒ ⚙️ Custom (`modeFor` leitet ab,
`sameRules` vergleicht die neuen Felder mit).

Fehlt dem Song das Datum (`durationMs`/`albumName` sind optionale Schema-Felder,
`secret: "strip"` — sie verlassen den Host während der Raterunde nie), ist das
Verdikt `null`: nicht bewertbar, kein Münzwurf. Wire: `guess-song` trägt
optional `lengthSec`/`album`, `GuessResult` und `RoundGuess` die Verdikte —
alles additiv, ältere Gegenstellen validieren weiter (`protocol.ts` toleriert
fehlende Felder, lehnt kaputte ab).

## Warum „Label" KEINE automatische Kategorie wurde

Das Plattenlabel steht bei Spotify nur am **vollen Album-Objekt**
(`GET /albums/{id}`), nicht am vereinfachten Album, das in Playlist-Items
steckt — das war schon vor der Februar-2026-Migration so und die Migration hat
Felder nur weiter beschnitten, nie ergänzt. Ein Label-Feld hieße also **ein
zusätzlicher API-Call pro Runde** (Rate-Limit-Budget, Latenz beim Rundenstart)
für ein Feld, dessen Dev-Mode-Verfügbarkeit ungewiss ist. Nicht eingebaut;
wer Label raten will, nimmt die manuelle Kategorie (unten). Sollte es doch
automatisch werden: neues Feld ausschließlich in `src/schema/song.ts`
(`secret: "strip"`), Quelle in `songMapping.ts` (der Compiler erzwingt das),
Verfügbarkeit erst per `getFieldPresence()`-Zähler messen, dann verlassen.

## Konzept: Manuelle, Host-bewertete Kategorien (nicht umgesetzt)

Für Freitext-Kategorien, die keine API beantworten kann („wann gehört?",
„ein Wort aus den Lyrics", „in welchem Film lief das?"):

1. **Definition in der Lobby:** Host legt bis zu 3 Kategorien als Freitext an
   (`rules.guess.customCategories: { id: string; label: string }[]`, Wire-Cap
   z. B. 3 × 40 Zeichen in `parseRules`). Peers sehen sie read-only via
   `describeRules`.
2. **Eingabe:** `GuessForm` rendert pro Kategorie ein Textfeld; die Antworten
   reisen im `guess-song`-Payload als `custom: Record<id, string>` mit
   (Wire-Validierung wie `album`: String-Cap, unbekannte ids verwerfen).
3. **Bewertung beim Reveal:** `evaluateGuess` kann Freitext nicht bewerten —
   das Verdikt bleibt `null` („pending"). Im Reveal sieht NUR das Host-Gerät
   pro Kategorie die Antwort mit ✓/✗-Buttons; eine neue Action
   `judge-guess { categoryId, correct }` (nur vom Host akzeptiert, nur in
   `reveal`-Phase) setzt das Verdikt. Belohnung erst beim Urteil
   (`awardTokens` + `noteToken("guess-custom")`), nicht beim Reveal-Eintritt —
   der bestehende „Reward erst beim Reveal"-Grundsatz bleibt damit gewahrt,
   er verschiebt sich nur ans Urteil.
4. **Next Round als Deadline:** Unbewertete Kategorien verfallen beim
   `next-round` (Verdikt bleibt `null`, 0★) — das Spiel wartet nie auf den
   Host. Ins `RoundGuess`-Log wandern Label, Antwort und Verdikt
   (`custom: { id, label, answer, correct }[]`), damit Recap und Historie die
   Runde vollständig erzählen.

Offene Entscheidung dabei: ob das Urteil des Hosts anfechtbar sein soll
(Party-Realität: man einigt sich am Tisch — vermutlich reicht ✓/✗ ohne
Einspruchs-Flow).
