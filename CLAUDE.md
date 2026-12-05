# bitster – P2P Music Guessing Game

## Was ist das?

bitster ist ein Multiplayer-Partyspiel: Songs werden abgespielt, Spieler ordnen sie chronologisch in ihre Timeline ein. Wer zuerst 10 Songs richtig einordnet, gewinnt. Ein Streaming-Dienst liefert die Musik (aktuell Spotify, weitere geplant), die App ist nur Steuerung + Spiellogik.

Einstieg und Quick-Start für Neulinge: `README.md`.

## Architektur: Host-Authority über WebSocket-Relay

Die Spiellogik läuft komplett client-seitig; ein **dünner WebSocket-Relay** auf dem
ohnehin vorhandenen Railway-Server (`server.js`, serviert auch den Web-Build) vermittelt
die Nachrichten. Der Server kennt keine Spielregeln — er verwaltet nur Räume und leitet
opake Messages weiter.

- **Transport:** WebSocket (`/ws` auf demselben Origin wie die App; nativ via `EXPO_PUBLIC_RELAY_URL`)
- **Auth:** Provider-spezifisch (Spotify PKCE, etc.), komplett client-seitig
- **Playback:** Provider-spezifisch (Spotify Web API Remote Control, etc.)
- **State:** Host-Peer ist Authority, broadcastet State an alle Peers (Relay = dumb pipe)
- **Plattform:** React Native (Expo) für iOS + Android, mit Web-Support

Bewusste Entscheidung gegen WebRTC/Trystero: Da der Railway-Server sowieso läuft,
spart das Relay Signaling-Dienst, TURN-Server und `react-native-webrtc` — und Joins
funktionieren in jedem Netz, in dem WSS funktioniert.

**Voraussetzung:** Alle Spieler haben einen unterstützten Streaming-Dienst (aktuell Spotify Premium) und die zugehörige App installiert.

## Tech Stack

- **App:** React Native (Expo) — iOS, Android, Web (react-native-web)
- **Multiplayer:** WebSocket-Relay auf dem Railway-Server (`server.js` + `ws`), Host-Peer als Game Authority
- **Auth:** Provider-spezifisch, client-only (Spotify PKCE via expo-auth-session)
- **Playback:** Provider-spezifisch (Spotify Web API Remote Control)
- **State:** Zustand (game / streaming / p2p / theme Stores)
- **Navigation:** Expo Router
- **Storage:** expo-secure-store bzw. localStorage (Tokens), AsyncStorage (UI-Settings,
  Spielhistorie), localStorage/AsyncStorage (Reload-Session + Host-Snapshot)
- **Styling:** StyleSheet.create + eigenes Theme-System (`src/theme/`), kein CSS-Framework
- **Tests:** Vitest (`game/{logic,modes,pot,daily,reconcile}`, `p2p/{host,peer,protocol,session}`,
  `schema/song`, `history/*`, `birb/avatar`, `spotify/randomPool`, `theme/look`,
  `theme/shader/{reaction,engine/compile}`, `logger`, dazu `feedback.test.ts` im Root)

## Projektstruktur

```
server.js                     # WebSocket-Relay + Static Hosting (Railway), KEINE Spiellogik
feedback.js                   # Feedback-Board-API (JSON-Store, Votes, Löschen, Status) — eigenes Modul
feedback.test.ts              # Tests der puren Teile von feedback.js
app/                          # Expo Router screens
  _layout.tsx                 # Root Layout (Fonts, Theme, Debug-Bridge __bitsterStores)
  index.tsx                   # Home – Connect Spotify, Create/Join Room, Daily Dive, HomeBirb
  game.tsx                    # Game Screen (Phase-Switch + BottomBar; Tischmodus-Weiche)
  daily.tsx                   # Daily Dive – Solo-Modus, ein Durchgang pro Tag
  about.tsx                   # Info & Licenses
  stats.tsx                   # Historie + Allzeit-Statistik (local-first)
  feedback.tsx                # Öffentliches Feedback-Board (Bugs/Ideen + Votes)
  auth/callback.tsx           # Streaming Auth Callback (Deep Link, Web + nativ)

src/
  streaming/                  # === Streaming Provider Abstraction ===
    types.ts                  # StreamingProvider Interface + Track/PlaylistMeta
    registry.ts               # Provider-Registry (registerProvider/getProvider/listProviders)
    store.ts                  # Zustand – Provider, Auth-Status, Geräte, Account, PlaybackError
    providers/spotify/
      auth.ts                 # PKCE Flow, Token-Rotation, Cross-Tab-Sync, fetchWithAuth
      player.ts               # Remote Control (play/pause/getDevices/setDevice)
      playlist.ts             # Lazy Track-Fetching (getTrackAtIndex), Playlist-Meta, Sonde,
                              #   Bulk-Fetch für den Topf, saveTrack, getArtistGenres
      songMapping.ts          # Spotify-Payload → Track, Feld-Query, Verfügbarkeits-Zähler
      randomPool.ts           # "Surprise Me": Zufalls-Pool aus den eigenen Playlists
      diagnostics.ts          # "Spotify check" (Account, Premium, Devices)
      errors.ts               # 403-Interpretation (Allowlist/Premium/Dev-Mode)
      index.ts                # SpotifyProvider (implements StreamingProvider)

  schema/                     # === Song-Feldschema (Leaf, importiert nichts) ===
    song.ts                   # SONG_FIELDS + abgeleitet: Song-Typ, Parser, Antwort-Maske

  p2p/                        # === Multiplayer Layer ===
    connection.ts             # Transport: Socket-Lifecycle, Join/Rejoin/Reconnect, resume(), dispatch()
    host.ts                   # HostSession: Authority, Action-Validierung, Timer, Runden-Log, Recap
    peer.ts                   # Peer-Seite: game-state/play-song/recap/error vom Host anwenden
    protocol.ts               # P2PAction Types + Wire-Validierung (Action/GameState/Recap/Room)
    session.ts                # Reload-Persistenz: Session (Raum/ID/Token) + Host-Room-Snapshot
    store.ts                  # Zustand – Connection Status, Peer List, Peer ID, Uhr-Offset

  feedback/                   # === Feedback-Board-Client ===
    api.ts                    # fetch/submit/vote/delete; Geräte-UUID für Vote-Dedup + Eigentum

  birb/                       # === Vogel-Avatare (kein UI) ===
    avatar.ts                 # PUR: Peer-ID → Birb (Farben, Accessoire) — kein Wire-Feld nötig
    feed.ts                   # Companion-Fütterung: pure Mathe + AsyncStorage (rein kosmetisch, lokal)

  history/                    # === Lokale Spielhistorie (local-first, kein Server) ===
    types.ts                  # StoredGame/StoredRound + Limits (50 Spiele, 400 KB)
    identity.ts               # Identität: Streaming-Account-ID, Fallback Geräte-UUID
    storage.ts                # AsyncStorage-Zugriff, Ringpuffer, Schema-Migrationsnaht
    store.ts                  # Zustand – gespeicherte Spiele, letztes Spiel, Identitäts-Merge
    aggregate.ts              # PUR: Bestenliste, Trefferquote, Jahrzehnte, Angstgegner

  game/                       # === Pure Game Logic (kein UI, kein I/O) ===
    logic.ts                  # createRoom, placeSong, resolveBuzz, evaluateGuess, buildGameState …
    modes.ts                  # Spielmodi als Presets über GameRules (modeFor/describeRules)
    pot.ts                    # Playlist-Topf: Beiträge mergen/entfernen, mixPot mit Deckeln
    daily.ts                  # Daily Dive: Tages-Seed, Shuffle, Solo-State-Machine, Genre-Frage
    reconcile.ts              # Structural Sharing an der Store-Grenze (weniger Re-Renders)
    types.ts                  # Room, Player(+stats/penalties), Song, Phase, GameSettings,
                              #   GameRules (inkl. attacks), Pot-Typen, GameState
    store.ts                  # Zustand – passiver Mirror des GameState-Broadcasts (via reconcile)

  theme/                      # === Themes + Effekte ===
    themes.ts                 # Built-in Theme-PALETTEN + ThemeEffects (Presets)
    look.ts                   # ThemeLook: pro Theme einstellbar, presetLookFor/resolveTheme
    customTheme.ts            # Helfer: Akzent-Swatches, normalizeHex, Floatie-Würfel
    effectTempo.ts            # Effekt-Geschwindigkeit: Presets, Slider-Faktor, Tap-Tempo-BPM
    store.ts                  # Zustand – themeId, looks (pro Theme!), tripMode, Global-Dials
    themedStyles.ts           # createThemedStyles/useTheme/useThemeColors
    ThemeOverlay.tsx          # Effekt-Layer (Rainbow, Swirl, Pulse, Floaties, …)
    ShaderBackdrop.tsx        # Shader als Backdrop HINTER dem Navigations-Stack
    GlitchEffect.tsx          # "Bad reception": Tear-Bars (alle Plattformen) + Jitter (Web)
    MeltEffect.tsx            # Melt Mode: SVG-Displacement auf dem App-Root (nur Web)
    PointerEffects.tsx        # Maus-Effekte: Warp-Linse, Taschenlampe, Klick-Glitch (Web)
    shader/                   # Fullscreen-Shader (Web; nativ = Stub)
      prelude.ts              # Geteiltes GLSL-Substrat (Uniforms, hash/noise/fbm)
      presets.ts              # 12 Single-Pass-Presets als GLSL-Bodies
      advanced.ts             # 8 Trip-Presets: Wormhole, Acid (RD), Mandelbulb, Ink Flow,
                              #   Spirals (Cyclic CA), Cathedral (Kaliset), SmoothLife, Lenia
      engine/                 # Multi-Pass-Engine: types + compile (PUR) + engine.web
      studio.ts               # Zustand – User-Shader (lokal, NIE über die Leitung)
      resolve.ts              # Ein Id-Raum: simple | trip | user:<id> → EffectSpec
      reaction.ts             # PUR: Spielzustand → Shader-Uniforms (Countdown, Verdikt)
      ShaderLayer.web.tsx     # Canvas, rAF, Context-Loss; treibt die Engine
      ShaderLayer.tsx         # Nativer Stub (gleiche Props)
      quality.ts              # Auflösungsstufen (der große Performance-Hebel)
    typography.ts             # Font-Optionen + Skalierung

  components/
    ui/                       # Primitive: Button, Input, Chip, Badge, Card, BottomBar,
                              # Divider, Pressable, Slider, StatusDot, DevLogButton
    game/                     # Timeline(+Card/Gap), RevealCard, NowPlaying, ScoreBoard,
                              # Awards, GuessForm, BuzzerButton, Stage, CountdownPill,
                              # AllPlayerTimelines, MiniTimeline, PlayedSongs,
                              # RoundLog (aufklappbar, Events pro Runde), TokenLedger,
                              # GuessVerdict, TurnBanner, TimerFlash, SaveTrackButton,
                              # TableMode (Tischmodus: Splitscreen-Zonen am Host-Gerät)
      phases/                 # LobbyView, PlayingView, BitsterWindowView, RevealView, FinishedView
    lobby/                    # RoomCode, GameSettings, PlayerSlot, PotPanel (Playlist-Topf)
    birb/                     # Birb (Zeichnung), HomeBirb, CompanionBirb, useBirbLife
    streaming/                # ConnectButton, DeviceSelector, ConnectionCheck
    settings/                 # SettingsMenu (Tabs Look/Trip/System), ThemeEditor,
                              # TripZone (Consent-Modal), ShaderStudio, EffectSettings, TextSettings

  hooks/                      # useHaptics, useConnectionStatus, useCurrentPlayer, useGamePulse
  utils/                      # constants.ts (Design-Tokens), roomCode.ts, logger.ts

assets/                       # fonts/ (OFL) + icon.png/favicon.png (generierte Platzhalter,
                              # zum Ersetzen einfach PNGs überschreiben)
```

### Streaming Provider Interface

Jeder Streaming-Dienst implementiert das gleiche Interface.
Die App spricht nur mit dem Interface, nie direkt mit Spotify/Apple/etc.

```typescript
// src/streaming/types.ts
interface StreamingProvider {
  id: string; // 'spotify' | 'apple-music' | ...
  name: string; // 'Spotify'
  color: string; // Brand Color für UI
  auth: StreamingAuth;
  player: StreamingPlayer;
  library: StreamingLibrary;
}

interface StreamingAuth {
  login(): Promise<void>;
  logout(): Promise<void>;
  isAuthenticated(): boolean;
  refreshToken(): Promise<void>;
}

interface StreamingPlayer {
  play(trackUri: string, positionMs?: number): Promise<void>; // positionMs: Random-Startpunkt
  pause(): Promise<void>;
  getDevices(): Promise<StreamingDevice[]>;
  setDevice(deviceId: string): Promise<void>;
}

interface StreamingLibrary {
  // Lazy: EIN Track pro Runde (offset={index}&limit=1) statt ganze Playlist laden
  getTrackAtIndex(playlistId: string, index: number): Promise<Track | null>;
  parsePlaylistUrl(url: string): string | null;
  getPlaylistMeta(playlistId: string): Promise<PlaylistMeta>;
  buildPlaylistUrl(playlistId: string): string;
  // Optional (Provider darf sie weglassen, Aufrufer müssen das abfangen):
  probePlaylist?(playlistId: string): Promise<PlaylistProbe | null>; // Lobby-Sonde
  buildRandomPool?(opts: RandomPoolOptions): Promise<Track[]>; // Surprise Me, Daily Dive
  saveTrack?(trackId: string): Promise<void>; // "Save" im Reveal
  getArtistGenres?(artistId: string): Promise<string[]>; // Daily-Genre-Frage, fail-open
  fetchPlaylistTracks?(playlistId: string, max: number, signal?: AbortSignal): Promise<Track[]>; // Topf
}

// Provider-agnostischer Track — das benutzt die Game Logic (Song ist feldidentisch)
interface Track {
  id: string; // Provider-spezifische ID
  uri: string; // Provider-spezifische URI
  name: string;
  artist: string; // komma-separiert bei mehreren
  year: number;
  artistId?: string; // nur für Genre-Lookups, wird nie angezeigt
  imageUrl?: string;
  durationMs?: number;
  explicit?: boolean;
  popularity?: number; // 0-100 → Deep-Cut/Banger-Badges im Reveal
  albumName?: string;
}
```

Reale Interfaces haben zusätzlich `icon` und optionales `diagnostics` auf dem
Provider — `src/streaming/types.ts` ist die Wahrheit.

**Neue Song-Felder gehören in `src/schema/song.ts`, sonst nirgends.** Aus
`SONG_FIELDS` werden Typ (`Song` und `Track` sind derselbe abgeleitete Shape),
Wire-Parser (`buildSong`), Antwort-Maske (`maskSecrets`) und der Spotify-
`fields`-Query erzeugt. Pro Feld wird deklariert, ob es `required` ist und was
im Broadcast damit passiert, solange die Runde noch geraten wird: `keep`,
`strip` (fliegt raus) oder `zero` (wird ersetzt, z. B. `year: 0`). Wo das Feld
beim Provider herkommt, verlangt der Compiler in
`streaming/providers/spotify/songMapping.ts` — die einzige Stelle, die
menschliches Wissen braucht. Einzige nicht erzwungene Stelle bleibt
`history/storage.ts` (`toStoredGame`), und zwar bewusst: dort steht eine
Whitelist, damit ein neues Feld nicht ungefragt den Speicher aller Geräte
aufbläht.

### Store-Aufteilung

Getrennte Stores statt einem monolithischen:

| Store                | Verantwortung                                            | Zugriff                  |
| -------------------- | -------------------------------------------------------- | ------------------------ |
| `game/store.ts`      | Phase, Scores, Timelines, CurrentSong, Settings, Topf-Übersicht | Überall            |
| `streaming/store.ts` | Aktiver Provider, Auth State, Token, Gerät               | Streaming UI, Host       |
| `p2p/store.ts`       | Connection Status, Peer List, Peer ID, Uhr-Offset         | Connection UI, Host/Peer |
| `history/store.ts`   | Gespeicherte Spiele, letztes Spiel, Identität (lokal)    | Stats-UI, Host/Peer      |

Dazu kommt `theme/store.ts` (UI-Settings, persistiert, unabhängig vom Spiel).
Stores sind unabhängig — kein Store importiert einen anderen. Orchestrierung
läuft über `p2p/host.ts` / `p2p/peer.ts` (lesen/schreiben die Spiel-Stores);
`p2p/connection.ts` ist reiner Transport. Die Verknüpfung von Streaming-Account
und Historien-Identität passiert in `app/_layout.tsx`, damit die beiden Stores
nichts voneinander wissen müssen.

## Arbeitsweise

Dieses Projekt wird **vollständig KI-gestützt** entwickelt. Keine manuellen Zeitschätzungen — wir iterieren Phase für Phase, so schnell wie der Output es erlaubt.

## Konventionen

- **Sprache:** Code + Kommentare auf Englisch, Docs auf Deutsch
- **TypeScript:** Strikt. Keine `any`, keine impliziten Typen
- **State:** Zustand Stores, kein Context/useReducer für globalen State
- **Styling:** StyleSheet.create über `createThemedStyles` (Theme-System), Design-Tokens aus `utils/constants.ts`
- **Naming:** camelCase für Variablen/Funktionen, PascalCase für Komponenten/Typen
- **Dateien:** Komponenten .tsx, Logic .ts, keine .jsx/.js (Ausnahme: die Server-Module
  `server.js`/`feedback.js` und die Build-Configs im Root)
- **Imports:** Absolute Imports via `@/` Alias (src/)
- **Tests:** Vitest für Logic/Modes/Pot/Daily/Reconcile/Host/Peer/Protocol/Session/Schema/
  History/Birb-Avatar/Random-Pool/Look/Shader-Reaction/Shader-Compile/Logger/Feedback-API
  (keine Component-Tests aktuell)
- **P2P Messages:** Typisierte Actions mit discriminated unions, Wire-Input IMMER durch `validateAction`
- **Design-Direktive:** ABFAHRT — Party-App, im Zweifel die verspieltere Variante (Effekte hinter `ThemeEffects`-Flags, Layer bleibt `pointerEvents="none"`)

## Themes & Effekte

**Themes sind Presets** — dieselbe Entscheidung wie bei den Spielmodi: jedes
Theme ist ein benannter Punkt in einem gemeinsamen Config-Raum (`ThemeLook`),
und JEDES Theme ist voll einstellbar (Akzent, Effekt-Toggles, Shader,
Intensitäten). Änderungen landen pro Theme in `store.looks[themeId]`; Reset =
Eintrag löschen, das Preset scheint wieder durch. Der aktive Look wird über
`resolveTheme(themeId, look)` aufgelöst — `buildCustomTheme` war nur der
Spezialfall `custom` und ist darin aufgegangen. Global (bewusst NICHT pro
Theme): Effekt-Tempo (gehört zum Song), Shader-Quality (gehört zur GPU),
Font/Textgröße (gehört dem Leser).

**Shader laufen durch EINE Multi-Pass-Engine** (`shader/engine/`):
Shadertoy-artiges Modell aus Passes mit benannten Buffern, Ping-Pong-Feedback
(`u_prev`), Iterationen pro Frame und Half-Float-Sim-Buffern (Byte-Fallback).
Die 12 einfachen Presets sind der Trivialfall (1 Pass → screen). Der pure Teil
(`compile.ts`: Validierung, GLSL-Assembly, Fehlerzeilen-Mapping) ist getestet;
`engine.web.ts` führt nur aus. Preset-Quellen sind GLSL-**Bodies** — das
Prelude (`prelude.ts`) prependet ausschließlich der Assembler, sonst
Redefinition-Fehler.

**Backdrop-Architektur:** Der Shader rendert HINTER der App (`ShaderBackdrop`
vor dem Stack), die Screens malen nur noch einen Schleier (`veilFor`: Guard an
= 0.82, aus = 0.45), Karten bleiben opak. Voraussetzung dafür: das
react-navigation-Theme in `_layout.tsx` (`NAV_THEME`) setzt `background` und
`card` auf transparent — der Screen-WRAPPER des Navigators ist sonst eine
opake Wand zwischen Schleier und Canvas, und der Backdrop ist unsichtbar,
obwohl er korrekt rendert (genau so gemerkt: „Trip-Effekte funktionieren
nicht mehr"). Verifikation von Layer-Fragen daher IMMER über die komponierte
Seite (`document.elementsFromPoint` + Background-Alphas), nie nur über
readPixels vom Canvas. Text kämpft nie gegen den Shader —
dazwischen liegt immer eine Fläche. Das ist DIE Lesbarkeits-Entscheidung; der
Tonemap-Guard ist nur noch Feinschliff obendrauf.

**Lesbarkeits-Guard:** `withGuard()` leitet den Screen-Pass in einen Buffer um
und hängt einen Reinhard-Tonemap an, der Highlights komprimiert — heller
Shader unter weißem Text war das „ich kann die Lobby nicht lesen"-Problem.
Pro Theme abschaltbar (`shaderGuard`), Default an.

**Interaktiv:** Alle Passes bekommen `u_pointer` (xy = Maus/Finger 0..1 mit
GL-y, z = Klick-Impuls 1→0, w = on-screen) — getrackt im Layer per Ref, nie
über React-State. Ein Klick spiked zusätzlich global `u_beat`, dadurch punchen
ALLE Beat-reaktiven Presets beim Tap, ohne den Pointer zu kennen. Die vier
Trip-Presets nutzen die Position direkt (Wormhole-Zentrum folgt, Acid-Klick
sät Kolonien, Mandelbulb-Kamera dreht mit, Ink-Pointer schreibt).

**Simulations-Substrat:** Die Sim-Presets (`sim: true` — Acid, Spirals,
SmoothLife, Lenia) rechnen auf FESTEN Grids (`fixedHeight`, Breite folgt dem
Aspect): die Kernel-zu-Welt-Relation IST die Spezies und darf nicht von der
Fenstergröße abhängen. Half-Float-Buffer werden LINEAR gefiltert, sobald
`OES_texture_half_float_linear` da ist — sonst dekorrelieren die spärlichen
Ring-Taps zu Salz-und-Pfeffer, das nie organisiert (genau das war „Lenia
sieht aus wie Noise"). Seeds sind GLATT (fbm statt Pixel-Grain) und mit
`u_time` gejittert, damit Reseed wirklich neu würfelt. Diskrete CAs (Spirals)
müssen im Screen-Pass zurück aufs Zustandsgitter quantisieren, sonst
interpoliert LINEAR die States zu Matsch. `u_sim` (Speed / Seed-Dichte /
Kernel-Zoom) kommt aus drei globalen Dials im Theme-Store; die Sim-Bank samt
Reseed-Knopf (`reseedSims()` → `engine.reseed()`) zeigt die TripZone bei
Sim-Presets und User-Shadern. Jeder Speed-Regler respektiert seine
Stabilitätsgrenze (Gray-Scott dt ≤ 1, Lenia ≤ 0.3, Spirals skippt ganze
Steps synchron — asynchrones Per-Pixel-Gating friert die Fronten ein).
Puffernamen, die mit Prelude-Uniforms kollidieren (`sim`, `time`, …), lehnt
der Validator ab.

**Trip-Mode** (`tripMode` im Store) schaltet die Advanced-Presets
(`advanced.ts`) und das Shader Studio frei — hinter einem Consent-Modal
(„Kommste mit aufn Trip?" → mimimi/ABFAHRT), wegen Blitz-Effekten und
GPU-Last. Trip aus = alle Trip-/User-Shader werden aus den Looks entfernt.
**User-Shader** (Studio) sind lokal, laufen nur auf dem eigenen Gerät und
gehen NIE über die Leitung — GLSL von Fremden erreicht nie fremde GPUs.
Live-Compile prüft gegen einen versteckten 1×1-Kontext; Fehlerzeilen zeigen
auf die Zeilen des Autors (Offset-Mapping in `compile.ts`).

## Spielablauf

1. **Home:** Spieler gibt Namen ein, erstellt oder joint Raum (6-Zeichen-Code).
   Von hier geht es auch zum Daily Dive (siehe unten), zu Stats, Feedback und Info.
2. **Lobby:** Der Host wählt die Songquelle (`SongSource`) — Playlist-Link, 🎲 "Surprise Me"
   (Zufalls-Pool aus seinen eigenen Playlists, größengewichtet, mit Artist- und
   Jahrzehnt-Deckel) **oder** den 🍲 **Playlist-Topf** (`game/pot.ts`, `PotPanel`):
   JEDER Spieler wirft eigene Playlists (Link oder Surprise-Me-Portion) hinein. Die
   Beiträge werden auf dem Gerät des Beitragenden aufgelöst (Spotify liefert
   Playlist-Inhalte nur noch dem Besitzer) und gehen als Track-Liste per
   `contribute-pot` an den Host; `mixPot` mischt mit Deckeln pro Artist, Jahrzehnt
   und Beitragendem. Fairness (in `p2p/host.ts`): niemand bekommt in seiner Runde
   einen selbst beigesteuerten Song (Fallback, wenn nur eigene übrig sind: Song
   kommt, aber der Guess zahlt nichts), und niemand darf den eigenen Song bitstern.
   Alle connecten Spotify via PKCE.
   Darüber liegt der **Modus-Picker** (`game/modes.ts`): Classic, Blitz, Party,
   Connoisseur, Marathon, Speedrun, No bitster — jeder Modus ist nur ein
   benannter Punkt im selben Regelraum, den "Fine-tuning" auch von Hand
   erreicht (dann zeigt der Picker ⚙️ Custom). Der aktive Modus wird aus den
   Settings **abgeleitet** (`modeFor`), nie gespeichert. Peers sehen dieselben
   Regeln als Zusammenfassung (`describeRules`), können sie aber nicht ändern.
   Settings sind NUR in der Lobby änderbar. Außerhalb der Regeln (ändert das Hören,
   nicht die Wertung, kippt den Picker also nicht auf Custom): `randomStartPoint` —
   Playback startet irgendwo im Track statt bei 0:00.
   Host kann zusätzlich **lokale Spieler** anlegen (Pass-and-Play am Host-Gerät,
   `Player.isLocal`); das Host-Gerät steuert deren Züge/Buzzes via `dispatch(action, { as: localId })`.
   Online-Peers können keine lokalen Spieler haben. Ab ZWEI lokalen Spielern schaltet
   das Host-Gerät in den Phasen playing/bitster-window/reveal in den **Tischmodus**
   (`components/game/TableMode.tsx`): eine Zone pro lokalem Spieler mit genau den
   Buttons, die für ihn in der Phase zählen. Reines Host-Geräte-Layout — Online-Peers
   behalten die normale Ansicht, jede Action läuft weiter über `dispatch(…, { as })`.
   Ohne Playlist-Link startet ein stilles Demo-Spiel (Mock-Songs, kein Playback).
3. **Playing:** Song spielt auf allen Geräten. Der aktive Spieler kann EINMAL
   raten, rerollen oder in seine Timeline platzieren. Was ein Guess wert ist,
   bestimmt `rules.guess`: `require` sagt, ob Titel, Artist, eines von beiden
   oder beide stimmen müssen (+1★), `yearBonus`/`yearTolerance` den Jahres-Bonus
   (+1★; Toleranz > 0 fängt nebenbei Remaster-Jahre ab, siehe P4). Zusätzlich
   zuschaltbar (in allen Presets aus, einschalten ⇒ Custom): `lengthBonus` +
   `lengthToleranceSec` (Songlänge) und `albumBonus` (Albumname, fuzzy) — je +1★,
   Details in GUESS_CATEGORIES.md. Die Belohnung
   fällt erst beim Reveal, damit der Token-Broadcast nichts verrät. Der Reroll
   kostet `rules.skip.cost` (0 = gratis) und kann ganz aus sein.
   ⚔️ **Sabotage/Einsätze** (`rules.attacks`, Default aus, in keinem Preset an): Wer
   nicht am Zug ist, kann für `attacks.cost` ★ den aktiven Spieler stören —
   `attack-pressure` setzt ihm einen Timer von `pressureSeconds` (abgelehnt, wenn
   schon eine engere Uhr läuft), `attack-reroll` erzwingt einen Neuwurf (läuft wie
   ein Skip, aber der Angreifer zahlt). Ein Angriff pro Angreifer und Runde.
   ⚡Blitz-Modus: Countdown (`placeDeadline`) — läuft er ab, ist der Song weg
   (failedSongs, "TOO SLOW!").
4. **bitster-window:** Wird **übersprungen**, wenn bitster in diesem Modus aus
   ist (`rules.buzz.enabled`) oder der aktive Spieler noch keine Karte hatte —
   eine Platzierung in eine leere Timeline ist per Definition
   richtig (`checkPlacement`), ein Buzz dagegen kann nicht gewinnen und würde nur
   einen Token verbrennen (`canBeChallenged`). Sonst gilt: nach dem Platzieren
   (Jahr noch maskiert) dürfen die anderen
   buzzen (−1★) und die Karte an die richtige Stelle "klauen" (Timer `buzzDeadline`),
   oder passen. Der Slot, in den der aktive Spieler gelegt hat, ist in der
   Challenge-Timeline markiert und **nicht wählbar** — dieselbe Lücke würde nach
   derselben Regel bewertet und damit garantiert verlieren. Falscher Buzz mit
   `penalty: "lose-point"` gibt eine DAUERHAFTE Strafe (`Player.penalties`,
   Score = Timeline-Länge − Penalties).
5. **Reveal:** Ergebnis + Song-Details (Cover, Album, 🅴, Deep-Cut/Banger-Badge),
   💚 Save-Button (`SaveTrackButton`, legt den Song in die eigene Bibliothek; nur
   sichtbar, wenn eingeloggt und der Provider `saveTrack` kann), nächste Runde
6. **Finished:** Gewinner, ScoreBoard, Awards, Token-Bilanz + Runden-Log (aus
   `room.rounds` via `game-recap`), Link auf die Historie, Rematch-Option.
   Jede Runde im Log lässt sich aufklappen und zeigt dann ihre Ereignisse:
   verworfene Songs (`rerolls`), Guess mit Einzel-Verdikt, Platzierung mit Zeit,
   Passes, bitster samt Ausgang — jeweils mit der Token-Bewegung, die dazu
   gehört. Was in `RoundRecord` steht, ist die Wahrheit; die Bilanz pro Spieler
   wird daraus abgeleitet (`tokenLedger`), nie doppelt gespeichert.

### Daily Dive (Solo, `app/daily.tsx` + `game/daily.ts`)

Kein Raum, kein Relay, keine Tokens: ein Durchgang pro lokalem Kalendertag
(`dailyKey`), `DAILY_SONG_COUNT` = 10 Songs nacheinander in EINE Timeline. Songs
kommen aus `buildRandomPool` des verbundenen Providers; ohne Login oder bei zu
wenigen Songs gibt es die deterministische Demo-Hand des Tages (`demoDailySongs`,
kein Playback). Optional folgt nach dem Platzieren eine Genre-Bonusfrage
(`getArtistGenres`, fail-open: kein Genre bekannt ⇒ keine Frage). Das Ergebnis
liegt lokal in AsyncStorage (`dailyDive:result:<Datum>`). `game/daily.ts` ist pur
wie `game/logic.ts`.

### Birbs

Jeder Spieler bekommt einen Vogel-Avatar, deterministisch aus der Peer-ID
abgeleitet (`birb/avatar.ts`) — dieselbe ID ergibt auf jedem Gerät denselben Birb,
es reist nichts Zusätzliches über die Leitung. Dazu ein Haustier auf dem
Home-Screen (`HomeBirb`, fütterbar via `birb/feed.ts`) und ein Begleiter im Spiel
(`CompanionBirb`). Rein kosmetisch und lokal, ohne Spielwirkung.

## Game State Sync

```
Relay-Server (server.js, /ws):
  - Verwaltet Räume (create/join/rejoin/leave), vergibt Peer-IDs + Secret-Token
  - Leitet opake Messages weiter (to: "host" | "all" | <peerId>)
  - Meldet peer-joined/peer-left/host-down/room-closed
  - 60s Grace Period wenn der Host-Socket wegbricht, 15s Heartbeat
  - rejoin verlangt das Token: Peer-IDs sind im Raum öffentlich, sonst könnte
    jeder mit dem Raumcode die Host-Rolle übernehmen
  - KEINE Spiellogik

Host (p2p/host.ts, HostSession — läuft auf dem Host-Gerät):
  - Hält den kompletten Room-State, validiert JEDE Action (Authority)
  - Broadcastet buildGameState() an alle Peers, gestempelt mit hostNow +
    stateVersion
  - Besitzt die Timer: Buzz-Lock-in, Blitz-Placement, Disconnect-Grace (60s)
    und Turn-Grace (20s)
  - Hält Rundengeheimnisse privat: pendingResult (Platzierungs-Verdikt),
    pendingGuessResult/-By (Guess + Belohnung, angewendet erst beim Reveal)
  - Schreibt das Runden-Log (room.rounds) und broadcastet am Spielende EINMAL
    ein game-recap
  - Koordiniert Playback via StreamingProvider Interface (mock: URIs = still)
  - Hält den Playlist-Topf (room.pot, volle Tracks) privat; im Broadcast steht nur
    PotSummary (Anzahl + Labels pro Spieler) — die Tracks SIND die Antworten
  - Validiert Sabotage-Actions (attack-pressure/attack-reroll): Kosten, nicht am
    eigenen Zug, einer pro Angreifer und Runde

Peers (p2p/peer.ts):
  - Senden Actions an den Host (via Relay), akzeptieren game-state NUR vom Host
  - "connected" erst nach erstem game-state vom Host
  - Verwerfen game-states mit älterer stateVersion, rechnen Deadlines über den
    aus hostNow geschätzten clockOffsetMs um
  - Steuern eigenen StreamingProvider für lokalen Playback

Transport (p2p/connection.ts):
  - Socket-Lifecycle, Join-Handshake/-Retry, Reconnect-Backoff, dispatch()
  - resume() stellt nach einem Reload Rolle, Raum, Peer-ID und (beim Host) den
    kompletten Room aus dem Snapshot wieder her
  - dispatch(action, { as: localId }) ersetzt den Sender NUR auf dem Host-Gerät
    (Pass-and-Play) — Peers können nicht impersonaten

Wichtig: buildGameState() maskiert den aktuellen Song im Broadcast, solange
geraten wird — der Payload IST die Antwort. Was maskiert wird, steht in
`src/schema/song.ts` (`secret`-Flag pro Feld); zusätzlich fliegt der Song aus
playedSongs, und `room.rounds` ist im Broadcast NIE enthalten. currentSongUri
bleibt drin (Peers brauchen sie zum Abspielen) — Maskierung schützt in-App,
nicht gegen modifizierte Clients.

Ein Socket-Abriss ist KEIN Ausscheiden: der Spieler wird `connected: false`
markiert und behält Sitz, Timeline und Tokens, bis die Grace abläuft. Nur ein
bewusstes Verlassen (Leave-Button) beendet die Mitgliedschaft sofort.
```

## Commands

```bash
# Development
node server.js 8090               # Relay-Server lokal (Port aus .env.development); = npm start -- 8090
npx expo start                    # Dev Server (Metro); = npm run dev
npx expo start --web              # Web-Version; = npm run dev:web
npx expo run:ios                  # iOS Simulator; = npm run ios
npx expo run:android              # Android Emulator; = npm run android

# Build
npx expo export --platform web    # Web-Build nach dist/ (= npm run build); server.js liefert dist/ aus
# Native Store-Builds sind NICHT eingerichtet: es gibt keine eas.json, `eas build`
# läuft also erst, nachdem EAS konfiguriert wurde.

# Tests + Typecheck (kein ESLint im Projekt)
npx vitest run                    # Unit Tests (npm test startet vitest im Watch-Modus)
npx vitest --coverage             # Coverage; = npm run test:coverage
npx tsc --noEmit                  # Type Check; = npm run typecheck
```

## Wichtige Abhängigkeiten

| Package                     | Zweck                                          |
| --------------------------- | ---------------------------------------------- |
| expo / expo-router          | App Framework + File-based Navigation          |
| expo-auth-session           | Streaming Provider OAuth (PKCE)                |
| expo-secure-store           | Token-Speicherung (nativ; Web: localStorage)   |
| @react-native-async-storage | UI-Settings-Persistenz (Theme, Effekte)        |
| expo-haptics / -clipboard / -sharing / -file-system | Haptik, Copy, Log-Export |
| @expo-google-fonts/bebas-neue + assets/fonts | Display- und UI-Fonts (lokal) |
| ws                          | WebSocket-Server für den Relay (nur server.js) |
| zustand                     | State Management                               |

## Architektur-Regeln

- **Game Logic ist provider-agnostisch.** `game/logic.ts` kennt nur `Track`/`Song`, nie `SpotifyTrack`.
  Provider-spezifische Daten werden beim Import auf `Track` gemappt.
- **Stores importieren keine anderen Stores.** Orchestrierung passiert in `p2p/host.ts` / `p2p/peer.ts`.
- **`game/logic.ts` bleibt pur.** Room→Room-Funktionen ohne I/O; Phase-Treiber, Timer und
  Rundengeheimnisse leben in `HostSession`.
- **Der Relay-Server bleibt dumm.** Keine Spiellogik in `server.js` — nur Räume + Message-Weiterleitung.
- **Neue Provider = neuer Ordner unter `streaming/providers/`.** Kein bestehender Code muss sich ändern.
  Provider registriert sich in `registry.ts`, fertig.
- **Components unter `ui/` haben keine Business-Logik.** Nur Props rein, JSX raus.
  Game/Lobby/Streaming Components dürfen Stores und Hooks nutzen.
- **Ein Hook pro Concern.** Kein God-Hook der alles kann.

## Nicht vergessen

- Jeder Streaming-Provider braucht registrierte Redirect URIs im jeweiligen Developer Dashboard
- Deep Links für Auth Callback: `bitster://auth/callback` (native) / `https://domain/auth/callback` (web) — eine Route (`app/auth/callback.tsx`) für beide
- **Spotify Development Mode:** dokumentiert sind inzwischen **5 Nutzer** (früher 25 —
  Bestands-Apps sind laut Migration-Guide möglicherweise großväterlich drin, verlassen
  sollte man sich darauf nicht). Jeder Spieler-Account muss im Spotify
  Developer Dashboard unter "User Management" eingetragen sein — sonst 403 nach dem Login!
  Es zählt die exakte Mail des Spotify-Accounts (bei Duo/Family bzw. Google/Facebook-Signup
  oft nicht die erwartete) — der "Spotify check" in der App zeigt den verbundenen Account.
- **Spotify Web-API-Migration (Feb/März 2026):** Für Development-Mode-Apps wurden Endpoints
  umbenannt/beschnitten; alte Endpoints antworten seit 09.03.2026 mit **403 und leerem Body**.
  Relevant für uns: `GET /playlists/{id}/tracks` → `GET /playlists/{id}/items` (Entry-Feld
  heißt `item` statt `track`), Playlist-Feld `tracks` → `items`, und `items` gibt es nur noch
  für eigene/kollaborative Playlists (fremde liefern nur Metadaten). `GET /me` kann trotz
  gültigem Token nackt 403en, während Player-Endpoints funktionieren — Diagnose darf daran
  nicht abbrechen. Außerdem braucht der App-Owner-Account laut Spotify aktives Premium.
  Migration Guide: developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide
- **Weitere Feld-Entfernungen aus derselben Migration (Dev Mode):** `popularity` ist vom
  Track-Objekt verschwunden — davon hängen die Deep-Cut/Banger-Badges im Reveal ab, die
  dadurch vermutlich längst nicht mehr erscheinen. Ebenso `product`/`country`/`email` vom
  User-Objekt, weshalb der "Spotify check" den Tarif nicht mehr lesen kann. Ob die Felder
  wirklich fehlen, misst `getFieldPresence()` in `songMapping.ts` im laufenden Betrieb —
  nicht raten, die Zähler nach einem Spieleabend anschauen.
- **`is_playable` ist optional und der Filter bewusst fail-open.** Fehlt das Feld, wird
  NICHT gefiltert; fail-closed würde jeden Track ablehnen und jedes Spiel sofort beenden.
  Verfügbarkeit gilt außerdem immer nur für den Account, der abgefragt hat — der Host kann
  nicht wissen, ob ein Song bei den Mitspielern läuft (`restrictions.reason: "explicit"`
  ist sogar eine reine Konto-Einstellung).
- **Spotify Redirect-URIs (seit Nov 2025):** nur HTTPS oder Loopback-IP erlaubt, `localhost`
  wird abgelehnt. Web-Dev deshalb über `http://127.0.0.1:<Port>` öffnen und
  `http://127.0.0.1:<Port>/auth/callback` im Dashboard registrieren (Login wirft sonst eine
  entsprechende Fehlermeldung). Der Port ist der von `expo start --web` — Expo-Standard
  8081 (so auch in `.claude/launch.json`), im Zweifel die Terminal-Ausgabe lesen.
- **Scope-Änderungen erzwingen Re-Login:** `SCOPES` in `spotify/auth.ts` enthält inzwischen
  `user-library-modify` (Save-Button). Tokens tragen einen Scope-Fingerprint; passt er nicht
  mehr, gilt das gespeicherte Token als veraltet.
- Nativ braucht der Client `EXPO_PUBLIC_RELAY_URL` (Web nimmt automatisch den eigenen Origin)
- Das Dockerfile kopiert `node_modules/ws` explizit ins Runtime-Image (kein npm ci dort).
  Achtung: Das gilt für JEDE Server-Datei — `server.js` und `feedback.js` werden einzeln
  kopiert, ein neues Server-Modul braucht seine eigene COPY-Zeile (sonst crasht der
  Deploy mit MODULE_NOT_FOUND)
- **Feedback-Board:** Railway-Volume mounten und `FEEDBACK_PATH` darauf zeigen,
  sonst resetten die Einträge bei jedem Redeploy (Container-FS ist flüchtig).
  Lokal landet der Store in `data/feedback.json` (gitignored). Kuratieren
  (done/declined) geht nur von außen per `POST /api/feedback/status` und nur, wenn
  `FEEDBACK_ADMIN_KEY` auf dem Server gesetzt ist — ohne die Variable ist die Route aus.
- iOS: Background Audio läuft über die jeweilige Streaming-App, nicht über die bitster-App
- Rate Limits: Streaming API Calls bündeln, nicht bei jedem State-Update
- Neuen Provider hinzufügen: `StreamingProvider` implementieren, in `registry.ts` registrieren
  (`listProviders()` existiert schon; ein ProviderPicker-UI fehlt noch — bis dahin hardcodet `app/index.tsx` Spotify)
