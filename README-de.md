<div align="center">

# dsh-reach

**Multikanal-IM-Entscheidungs- und Fernsteuerungsbrücke für DeepSeek Harness: Spiegelt Freigabe- und Fragekarten in den Chat zur direkten Fernantwort**

Aktuelle Version `v0.3.1` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · **Deutsch** · [Русский](README-ru.md)

</div>

> **Wartungsstatus (Frozen)**: Seit `2026-10-05` eingefroren ohne neue Features; erhält nur noch Kompatibilitäts- und Fehlerkorrekturen (auf `0.4.1-alpha.1` abgestimmt). Für neue Einsätze siehe `dsh-phone-inbox`.

<!-- automd:compat -->
> Kompatibilität: DSH `>=0.4.0-rc.1 <0.5.0-0` (abgestimmt auf `0.4.1-alpha.1` Standard-PTC-Modus) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Zuletzt geprüft `dsh-v0.4.1-alpha.1` (2026-12-29)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Kumulierte npm-Downloads: **12,927** (2026-09-03 bis 2026-12-21, offizielle npm-Zahlen)
<!-- /automd:npm-downloads -->

## Problem und Positionierung

Sobald du den Schreibtisch verlässt, hält jede DSH-Sitzung bei der nächsten Freigabe- oder Fragekarte an. `dsh-reach` beobachtet `approval/request` und `user-questions/request` über alle Workspaces hinweg, spiegelt Karten mit stabilen `#token`- und `P{n}`-IDs in WeChat iLink, Telegram, Feishu sowie den vereinheitlichten `0.3.0`-Adapter (Slack/Discord/WeCom/DingTalk) und lässt dich direkt mit `1`/`2` oder `/rp`/`/rq` antworten.

- **Workspace-übergreifende Spiegelung**: Erste Antwort gewinnt konsistent zwischen GUI und IM; unterstützt Sammelantworten (`P1=1 P2=2`, `P1=Q1=2`) sowie optionalen Entscheidungscode `authCode` (`:<code>`).
- **Fail-Closed-Kopplung & Brute-Force-Sperre**: Standardmäßig ist niemand autorisiert; bei leerer `allowFrom`-Liste erfordert der Zugriff den Einmal-Kopplungscode aus Log/Settings (`crypto.timingSafeEqual`, Sperre nach 5 Fehlversuchen für 5 Minuten).
- **Sitzungskonsole & offener Push-Dienst**: Bietet `/status`, `/silent`, `/tasks`, `/enter`, `/stop`, das Tool `reach_send`, die Registry `ctx.reachChannels` sowie eine optionale Loopback-Route `POST /reach/api/push`.

## Architektur und Datenfluss

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="dsh-reach Multikanal-IM-Entscheidungsbrücke Architektur" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **Host-Ereignisspiegelung**: Lauscht störungsfrei per `ctx.on()` (delegiert über `next()`) auf Freigaben/Fragen und formatiert Karten mit `#token` und `P{n}`.
2. **Authentifizierung & Ratenbegrenzung**: Prüft bei jeder Eingabe `allowFrom` bzw. Kopplung (samt Sperre) und optionales `authCode`; ausgehende Nachrichten werden über `maxQueue`, `sendBudget`, `windowSec` und `digestSec` gesteuert.
3. **Nativer Waterfall & Konsole**: Schreibt Antworten zurück in den nativen Pending-Waterfall, steuert Zielsitzungen über Chat-Befehle und bietet **Settings → Plugins → IM Bridge** für QR-Neu-Scan und Logout.

## 3-Minuten-Schnellstart

### 1. Plugin installieren

```bash
dsh plugin --profile web add dsh-reach
```

Starte DSH nach der Installation neu, damit `cordis.patch.yml` aktiv wird.

### 2. Kanal koppeln

Öffne **Settings → Plugins → IM Bridge**, scanne den QR-Code oder hinterlege ein Kanal-Token und sende den Einmal-Kopplungscode an den Bot.

### 3. Kartenantworten im Chat prüfen

Sobald eine Freigabe- oder Fragekarte eintrifft, antworte direkt im Chat zur Funktionsprüfung:

```text
1
P1=1 P2=2
/rp
/rq
```

## Befehle und Funktionen

| Oberfläche | Typ | Beschreibung |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | Kartenantwort | Genehmigt, lehnt ab oder beantwortet offene Karten (auch im Stapel) |
| `/rp` / `/rq` | Chat-Befehl | Lehnt alle offenen Freigabe- / Fragekarten ab |
| `/status` / `/tasks` / `/history` | Chat-Befehl | Prüft Bridge-Status, Hintergrundaufgaben und Sitzungsverlauf |
| `/silent` / `/notify` / `/enter` / `/stop` | Chat-Befehl | Schaltet Stummmodus, wechselt Sitzung oder stoppt laufende Aktion |
| `reach_send` | Tool | Sendet proaktive Textbenachrichtigungen (geprüfter `filePath` nur als Textanhang) |
| `POST /reach/api/push` | HTTP-Route | Nur bei gesetztem `pushToken` aktiv (Loopback + Bearer-Token + 64-KiB-Limit) |
| **Settings → Plugins → IM Bridge** | Web UI | Kanalstatus, Zähler, Schalter, Allowlist sowie QR-Neu-Scan/Logout |

## Konfiguration

Alle 16 Profilschlüssel werden durch Schemastery geprüft (ungültige Werte verhindern den Start):

| Schlüssel | Standard | Beschreibung |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | Hauptschalter zum Spiegeln von Karten aus allen Workspaces/Sitzungen |
| `notifyTaskEvents` | `false` | Benachrichtigungen bei Abschluss oder Fehler von Hintergrundaufgaben |
| `cardTimeoutSec` | `1800` | Soft-Timeout für Entscheidungskarten in Sekunden (`0` = unbegrenzt) |
| `approvalOnTimeout` | `delegate` | Verhalten bei Timeout: `delegate` (GUI) / `reject` / `wait` |
| `textChunkLimit` | `4000` | Maximale Zeichenzahl pro Teilnachricht bei langen Antworten |
| `silent` | `false` | Nur finale Antworten ohne Zwischen-Streaming senden |
| `cwd` | `""` | Standard-Arbeitsverzeichnis neuer IM-Sitzungen (leer = Host-cwd) |
| `baseUrl` | iLink-Standard | WeChat-iLink-Gateway-URL (zusammen mit `cdnBaseUrl` / `botType`) |
| `allowFrom` | `[]` | Absender-Allowlist (leer erzwingt Einmal-Kopplungscode) |
| `queueMode` | `queue` | Zustellung bei beschäftigter Sitzung: `queue` oder `steer` |
| `maxQueue` | `50` | Obergrenze der Ausgangswarteschlange (mit `sendBudget` / `windowSec`) |
| `denyUnauthorized` | `false` | Unbekannte Absender still ignorieren (`true`) oder hinweisen (`false`) |
| `authCode` | `""` | Optionaler Entscheidungscode mit Pflichtsuffix `:<code>` |
| `digestSec` | `300` | Sammelfenster für Digest-Nachrichten in Sekunden (`0` deaktiviert) |
| `pushToken` | `""` | Bearer-Token für `POST /reach/api/push` (leer deaktiviert HTTP-Route) |
| `telegramToken` | `""` | Bot-Token für den Telegram-Kanal |

## Sicherheitsgrenzen und lokale Prüfung

- **Gruppenidentität & Loopback-Grenze**: Bei Telegram, Feishu, QQ, DingTalk und WeCom ist `sender` die Chat-/Gruppen-ID; das Freigeben einer Gruppe gewährt allen Mitgliedern Steuer- und Freigaberechte. `POST /reach/api/push` ist standardmäßig aus und akzeptiert nur Loopback + Bearer-Token. Details in [SECURITY.md](SECURITY.md).
- **Lokale Verifikation & Lizenz**: `pnpm run check` prüft Lint, Unit-Tests und 11-sprachige README-Synchronität. Siehe [ARCHITECTURE.md](ARCHITECTURE.md) und [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md). Lizenz: [Apache-2.0](LICENSE).
