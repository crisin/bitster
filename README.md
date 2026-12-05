# bitster

Multiplayer-Partyspiel um Musik und Jahreszahlen: Ein Song läuft, der Spieler am
Zug ordnet ihn chronologisch in seine Timeline ein. Die App ist eine
Expo/React-Native-Anwendung (iOS, Android, Web); die Musik kommt von einem
Streaming-Dienst (aktuell nur Spotify), die App steuert nur das Playback und
enthält die Spiellogik.

Diese Datei ist der Einstieg. Die verbindliche technische Referenz ist
[CLAUDE.md](CLAUDE.md).

## Das Spiel

Eine Runde läuft so ab (Phasen wie im Code, `src/game/types.ts`):

1. **Home** – Namen eingeben, Raum erstellen oder mit 6-Zeichen-Code beitreten.
2. **Lobby** – Der Host wählt die Songquelle und den Spielmodus, alle verbinden
   ihren Streaming-Account und wählen ein Abspielgerät. Songquellen:
   Playlist-Link, "Surprise Me" (Zufalls-Pool aus den eigenen Playlists des
   Hosts), Playlist-Topf (jeder Spieler wirft eigene Playlists in einen
   gemeinsamen Pool) oder – ohne Link – ein stilles Demo-Spiel mit Mock-Songs.
3. **Playing** – Der Song läuft auf den Geräten aller Spieler. Der aktive Spieler
   legt ihn in eine Lücke seiner Timeline. Optional kann er vorher einmal raten
   (Titel/Artist, Jahr, je nach Einstellung auch Länge und Album) oder den Song
   gegen Tokens (★) neu würfeln.
4. **bitster-window** – Die anderen Spieler dürfen für einen Token "bitstern"
   (buzzen) und die Karte an die ihrer Meinung nach richtige Stelle legen, oder
   passen. Die Phase entfällt, wenn der Modus das Buzzen abschaltet oder der
   aktive Spieler noch keine Karte hat.
5. **Reveal** – Jahr und Song-Details werden aufgedeckt. Lag die Karte richtig,
   bleibt sie in der Timeline; sonst ist sie weg (oder geht an den erfolgreichen
   Buzzer).
6. **Finished** – Wer zuerst die Zielpunktzahl erreicht (Standard 10 Karten),
   gewinnt. Danach: Scoreboard, Awards, Runden-Log, Rematch.

Darüber hinaus gibt es:

- **Spielmodi** als Presets über einem gemeinsamen Regelraum (Classic, Blitz,
  Party, Connoisseur, Marathon, Speedrun, No bitster; eigene Einstellungen =
  "Custom"), siehe `src/game/modes.ts`.
- **Pass-and-Play**: Der Host kann lokale Spieler anlegen, die an seinem Gerät
  mitspielen. Ab zwei lokalen Spielern schaltet das Host-Gerät in den
  **Tischmodus** (eine Zone pro Spieler auf einem Bildschirm).
- **Sabotage/Einsätze** (optional, standardmäßig aus): Zuschauer können Tokens
  ausgeben, um dem aktiven Spieler einen Timer aufzudrücken oder einen Reroll
  zu erzwingen.
- **Daily Dive**: Solo-Modus, ein Durchgang pro Kalendertag mit zehn Songs aus
  der eigenen Bibliothek (ohne Spotify: Demo-Songs), optional mit
  Genre-Bonusfrage.
- **Statistik** (lokal gespeicherte Spielhistorie) und ein öffentliches
  **Feedback-Board** (Bugs/Ideen mit Votes).

Ausführlich: Abschnitt "Spielablauf" in [CLAUDE.md](CLAUDE.md).

## Architektur

```
Host-Gerät  <-- WSS /ws -->  Relay-Server (server.js)  <-- WSS /ws -->  Peers
(Spiel-Authority)            (Räume + Weiterleitung,                    (senden Actions,
                              keine Spiellogik)                          rendern State)
```

- **Client** (`app/`, `src/`): Expo + Expo Router, State in Zustand-Stores.
  Die komplette Spiellogik läuft auf den Geräten.
- **Host-Authority**: Das Gerät, das den Raum erstellt, hält den vollständigen
  Spielzustand (`HostSession` in `src/p2p/host.ts`), validiert jede Action und
  broadcastet den (maskierten) `GameState`. Peers senden nur Actions.
  "P2P" bedeutet hier also Host-Peer als Authority, nicht WebRTC – die
  Nachrichten laufen immer über den Relay.
- **Relay-Server** (`server.js`, Node + `ws`): verwaltet Räume
  (create/join/rejoin/leave), leitet opake Nachrichten weiter und liefert im
  selben Prozess den Web-Build aus `dist/` aus. Er kennt keine Spielregeln.
  Zusätzlich hängt daran die Feedback-Board-API (`feedback.js`, Routen unter
  `/api/feedback`, Speicherung in einer JSON-Datei).
- **Streaming-Provider** (`src/streaming/`): Abstraktion mit Interface
  `StreamingProvider` (Auth, Player, Library). Implementiert ist nur Spotify
  (`src/streaming/providers/spotify/`): Login per PKCE komplett im Client,
  Playback per Web-API-Fernsteuerung der Spotify-App. Der Server sieht nie
  Tokens.
- **Persistenz**: nur lokal auf dem Gerät (Tokens, UI-Einstellungen,
  Spielhistorie, Reload-Session). Serverseitig wird außer den
  Feedback-Einträgen nichts gespeichert.

Details zum Relay-Protokoll, Reconnect und Anti-Cheat-Maskierung:
[P2P_ARCHITECTURE.md](P2P_ARCHITECTURE.md).

## Ordnerstruktur

```
server.js            WebSocket-Relay + statisches Hosting des Web-Builds
feedback.js          Feedback-Board-API (eigenes Modul, von server.js eingebunden)
feedback.test.ts     Tests für die puren Teile von feedback.js
Dockerfile           Web-Build + Relay als ein Image
app/                 Expo-Router-Screens
  index.tsx            Home
  game.tsx             Spiel (Lobby bis Finished, inkl. Tischmodus)
  daily.tsx            Daily Dive (Solo)
  stats.tsx            Historie + Statistik
  feedback.tsx         Feedback-Board
  about.tsx            Info & Lizenzen
  auth/callback.tsx    OAuth-Callback (Web + nativ)
src/
  game/              Pure Spiellogik (logic, modes, pot, daily, reconcile, types, store)
  p2p/               Transport, Host-Authority, Peer-Seite, Protokoll, Session
  streaming/         Provider-Abstraktion + Spotify-Implementierung
  schema/            Song-Feldschema (eine Quelle für Typ, Parser, Maskierung)
  history/           Lokale Spielhistorie + Aggregation
  feedback/          Client der Feedback-API
  birb/              Vogel-Avatare (aus der Peer-ID abgeleitet) + Fütter-Logik
  theme/             Themes, Effekte, Shader-Engine
  components/        UI (ui, game, lobby, streaming, settings, birb)
  hooks/, utils/     Hooks, Konstanten, Logger, Raumcode
assets/              Fonts, Icon, Favicon
```

Nicht im Repository (per `.gitignore`): `dist/` (Web-Build), `data/` (lokaler
Feedback-Speicher), `ios/`, `android/`, `node_modules/`.

## Status

- Aktiver Entwicklungsbranch: `p2p-mobile-app`.
- Die Web-Version ist der gelebte Pfad: `npm run build` erzeugt `dist/`,
  `server.js` liefert es aus; das Dockerfile bündelt beides.
- Laut Doku und Code-Kommentaren läuft das Deployment auf Railway. Im
  Repository liegt dafür keine eigene Konfiguration außer dem Dockerfile.
- Native Builds (iOS/Android): `app.json` enthält Bundle-ID, Package-Name und
  das Scheme `bitster`; lokale Builds gehen über `expo run:ios` /
  `expo run:android`. Eine `eas.json` existiert nicht, EAS Build ist also nicht
  eingerichtet.
- Einziger Streaming-Provider ist Spotify. Die Spotify-Client-ID ist in
  `src/streaming/providers/spotify/auth.ts` fest eingetragen; die zugehörige
  Spotify-App läuft im Development Mode (begrenzte Nutzerzahl, jeder Account
  muss im Spotify Developer Dashboard eingetragen sein – siehe "Nicht
  vergessen" in CLAUDE.md).
- Kein ESLint, kein CI im Repository. Qualitätssicherung: Vitest und `tsc`.

## Quick-Start

### Voraussetzungen

- Node.js und npm. Das Dockerfile baut mit Node 22; eine `engines`-Angabe gibt
  es in `package.json` nicht.
- Für echtes Playback: Spotify Premium, die Spotify-App auf einem Gerät, und
  der eigene Account muss für die Spotify-App freigeschaltet sein (Development
  Mode). Ohne Spotify lässt sich ein Demo-Spiel ohne Musik starten (Raum
  erstellen, keinen Playlist-Link eintragen).
- Für native Builds zusätzlich Xcode bzw. Android Studio.

### Installation

```bash
npm install
```

### Umgebungsvariablen

| Variable                | Wo        | Zweck                                                                                   |
| ----------------------- | --------- | --------------------------------------------------------------------------------------- |
| `EXPO_PUBLIC_RELAY_URL` | Client    | WebSocket-Adresse des Relays. In `.env.development` (im Repo) auf `ws://localhost:8090/ws` gesetzt. Ohne die Variable nimmt die Web-Version den eigenen Origin (`/ws`); nativ ist sie Pflicht. Die Feedback-API-Adresse wird daraus abgeleitet. |
| `PORT`                  | Server    | Port von `server.js`. Reihenfolge: `PORT`, sonst erstes CLI-Argument, sonst 8080.        |
| `FEEDBACK_PATH`         | Server    | Pfad der Feedback-JSON-Datei. Standard: `data/feedback.json`.                            |
| `FEEDBACK_ADMIN_KEY`    | Server    | Optional. Schaltet die Status-Route des Feedback-Boards (`/api/feedback/status`) frei.   |

Für die lokale Entwicklung muss nichts angelegt werden; `.env.development`
reicht. Eine `.env.example` gibt es nicht.

### Relay lokal starten

Der Dev-Server von Expo enthält keinen Relay. Er muss separat laufen, auf dem
Port, der in `.env.development` steht:

```bash
npm start -- 8090        # entspricht: node server.js 8090
```

### App starten

```bash
npm run dev:web          # Web (expo start --web)
npm run dev              # Metro-Dev-Server (expo start), Plattform im Terminal wählen
npm run ios              # nativer iOS-Build + Start (expo run:ios)
npm run android          # nativer Android-Build + Start (expo run:android)
```

Hinweise:

- **Web und Spotify-Login:** Spotify akzeptiert `localhost` nicht als
  Redirect-URI. Die Seite deshalb über die Loopback-IP öffnen, also
  `http://127.0.0.1:<Port>` statt `http://localhost:<Port>`. Den Port gibt Expo
  beim Start aus (Standard 8081). Die Redirect-URI
  `http://127.0.0.1:<Port>/auth/callback` muss im Spotify Developer Dashboard
  registriert sein.
- **Nativ und Spotify-Login:** In Expo Go funktioniert der Login nicht (der
  Code bricht dort mit einer Fehlermeldung ab). Nötig ist ein Development
  Build über `npm run ios` / `npm run android`. Redirect-URI:
  `bitster://auth/callback`.
- **Nativ und Relay:** `localhost` in `EXPO_PUBLIC_RELAY_URL` zeigt auf einem
  physischen Gerät oder Emulator nicht auf den Entwicklungsrechner. Die
  Variable muss dann auf eine vom Gerät erreichbare Adresse zeigen.

### Tests und Typecheck

```bash
npm test                 # vitest (Watch-Modus)
npx vitest run           # einmaliger Lauf
npm run test:coverage    # vitest --coverage
npm run typecheck        # tsc --noEmit
```

Getestet wird pure Logik (Spiel, Protokoll, Host/Peer, Schema, Historie,
Shader-Compiler, Feedback-API). Komponententests gibt es nicht.

### Produktions-Build lokal

```bash
npm run build            # expo export --platform web  ->  dist/
npm start                # node server.js, Port 8080, liefert dist/ + Relay auf /ws
```

### Docker

```bash
docker build -t bitster .
docker run -p 8080:8080 bitster
```

Das Image baut den Web-Export und startet `node server.js` auf Port 8080
(`PORT=8080`). Ins Runtime-Image werden nur `dist/`, `server.js`,
`feedback.js`, `package.json` und `node_modules/ws` kopiert. Das
Feedback-Board schreibt in das Container-Dateisystem; damit Einträge einen
Neustart überleben, ein Volume mounten und `FEEDBACK_PATH` darauf zeigen
lassen. Eine `.dockerignore` gibt es nicht.

## Weitere Dokumentation

| Datei                                            | Inhalt                                                                                                   |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [CLAUDE.md](CLAUDE.md)                           | Technische Hauptreferenz: Architektur, Projektstruktur, Konventionen, Spielablauf, bekannte Fallstricke. |
| [ABOUT.md](ABOUT.md)                             | Kurzbeschreibung des Spiels für Spieler (englisch).                                                      |
| [GUESS_CATEGORIES.md](GUESS_CATEGORIES.md)       | Ratbare Bonus-Kategorien (Song, Jahr, Länge, Album) und ein nicht umgesetztes Konzept für manuelle Kategorien. Stand 04.12.2026. |
| [P2P_ARCHITECTURE.md](P2P_ARCHITECTURE.md)       | Multiplayer-Architektur: Relay-Protokoll, Handshake, Reconnect, Maskierung, Runden-Log. Stand Juli 2026; Playlist-Topf und Sabotage sind dort nicht beschrieben. |
| [PLAN.md](PLAN.md)                               | Arbeitspakete P0–P5 (Resilienz, Schema, Statistik) mit Begründungen; P0–P3 umgesetzt. Stand 28.07.2026.  |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Historisch: abgeschlossener Migrationsplan, nur noch als Verweis.                                        |
| [REVIEW.md](REVIEW.md)                           | Code-Review vom Juli 2026 samt damals umgesetztem Verbesserungsplan; beschreibt teils den Stand vor der Relay-Migration. |
| [TODO.md](TODO.md)                               | Offene Punkte. Stand 20.07.2026.                                                                         |

TODO.md, PLAN.md, REVIEW.md und P2P_ARCHITECTURE.md sind älter als der Code.
Seitdem dazugekommen sind unter anderem Daily Dive, Playlist-Topf, Sabotage,
Tischmodus, zusätzliche Rate-Kategorien, Vogel-Avatare und der Ausbau des
Feedback-Boards. Testzahlen und einzelne offene Punkte in diesen Dateien
stimmen daher nicht mehr (Beispiel: "Mehrere Playlists kombinieren" in TODO.md
ist durch den Playlist-Topf abgedeckt). Bei Widersprüchen gilt der Code, dann
CLAUDE.md.
