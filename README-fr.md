<div align="center">

# dsh-reach

**Passerelle IM multicanal de décision et de contrôle à distance pour DeepSeek Harness : reflète les cartes d'approbation/question dans le chat pour y répondre à distance**

Version actuelle `v0.3.2` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · **Français** · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **Statut de maintenance (Frozen)** : Gelé depuis le `2026-10-05` sans nouvelles fonctionnalités ; ne reçoit que des correctifs de compatibilité et de bugs réels (aligné sur `0.4.1-alpha.1`). Pour un nouveau déploiement, voir `dsh-phone-inbox`.

<!-- automd:compat -->
> Compatibilité : DSH `>=0.4.0-rc.1 <0.5.0-0` (aligné sur le mode PTC par défaut `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Dernière vérification `dsh-v0.4.1-alpha.1` (2026-12-29)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Téléchargements npm cumulés : **12,927** (2026-09-03 au 2026-12-21, chiffres officiels npm)
<!-- /automd:npm-downloads -->

## Problème et positionnement

Lorsque vous quittez votre poste, une session DSH s'arrête dès qu'une carte d'approbation ou de question attend une réponse. `dsh-reach` observe `approval/request` et `user-questions/request` sur tous les espaces de travail, les reflète avec des identifiants stables `#token` et `P{n}` vers WeChat iLink, Telegram, Feishu et l'adaptateur unifié `0.3.0` (Slack/Discord/WeCom/DingTalk), et permet de répondre `1`/`2` ou `/rp`/`/rq` depuis le chat.

- **Miroir inter-sessions** : La première réponse l'emporte entre GUI et IM ; prend en charge les réponses groupées (`P1=1 P2=2`, `P1=Q1=2`) et un code optionnel `authCode` (`:<code>`).
- **Appairage Fail-Closed et verrouillage anti-force brute** : Personne n'est autorisé par défaut ; si `allowFrom` est vide, la propriété exige le code unique affiché dans les journaux/Settings (`crypto.timingSafeEqual` avec blocage 5 tentatives / 5 minutes).
- **Console de session et service push ouvert** : Commandes `/status`, `/silent`, `/tasks`, `/enter`, `/stop`, outil `reach_send`, registre `ctx.reachChannels` et route locale optionnelle `POST /reach/api/push`.

## Architecture et flux de données

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="Architecture de la passerelle IM multicanal dsh-reach" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **Miroir d'événements hôte** : Observe `approval/request` et `user-questions/request` via `ctx.on()` sans interférence (délégation `next()`) et met en forme les cartes `#token` et `P{n}`.
2. **Authentification et limitation de débit** : Vérifie `allowFrom` ou l'appairage (avec verrouillage) et `authCode` à chaque message entrant, tout en régulant les sorties via `maxQueue`, `sendBudget`, `windowSec` et `digestSec`.
3. **Waterfall natif et console** : Écrit les réponses dans le pending waterfall natif, achemine les commandes vers la session cible et offre **Settings → Plugins → IM Bridge** pour le QR et la déconnexion.

## Démarrage rapide en 3 minutes

### 1. Installer le plugin

```bash
dsh plugin --profile web add dsh-reach
```

Redémarrez DSH après l'installation afin d'appliquer `cordis.patch.yml`.

### 2. Appairer le canal

Ouvrez **Settings → Plugins → IM Bridge**, scannez le QR ou configurez le jeton du canal, puis envoyez le code d'appairage unique au bot pour lier votre compte.

### 3. Vérifier les réponses dans le chat

À la réception d'une carte d'approbation ou de question, répondez directement dans le chat pour confirmer la synchronisation :

```text
1
P1=1 P2=2
/rp
/rq
```

## Commandes et capacités

| Surface | Type | Description |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | Réponse carte | Approuve, rejette ou répond aux cartes en attente (supporte les lots) |
| `/rp` / `/rq` | Commande chat | Rejette toutes les cartes d'approbation / questions en attente |
| `/status` / `/tasks` / `/history` | Commande chat | Affiche l'état du pont, les tâches en arrière-plan et l'historique |
| `/silent` / `/notify` / `/enter` / `/stop` | Commande chat | Bascule le mode silencieux, change de session ou arrête l'exécution |
| `reach_send` | Outil | Envoie des notifications texte proactives (`filePath` vérifié en texte uniquement) |
| `POST /reach/api/push` | Route HTTP | Active uniquement avec `pushToken` ; boucle locale + Bearer + plafond 64 Kio |
| **Settings → Plugins → IM Bridge** | Web UI | État des canaux, compteurs en attente, commutateurs, liste blanche et QR |

## Configuration

Les 16 clés du profil sont validées par Schemastery (toute valeur invalide bloque le chargement) :

| Clé | Défaut | Description |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | Interrupteur principal d'envoi des cartes de tout espace de travail |
| `notifyTaskEvents` | `false` | Notifier la fin ou l'échec des tâches en arrière-plan |
| `cardTimeoutSec` | `1800` | Délai souple des cartes en secondes (`0` = attente infinie) |
| `approvalOnTimeout` | `delegate` | Politique à expiration : `delegate` (GUI) / `reject` / `wait` |
| `textChunkLimit` | `4000` | Nombre maximal de caractères par segment pour les réponses longues |
| `silent` | `false` | Envoyer uniquement les réponses finales sans diffusion étape par étape |
| `cwd` | `""` | Répertoire de travail par défaut des nouvelles sessions IM (vide = cwd hôte) |
| `baseUrl` | Défaut iLink | URL de passerelle WeChat iLink (avec `cdnBaseUrl` et `botType`) |
| `allowFrom` | `[]` | Liste blanche des expéditeurs (si vide, code d'appairage obligatoire) |
| `queueMode` | `queue` | Livraison quand la session est occupée : `queue` ou `steer` |
| `maxQueue` | `50` | Plafond de file sortante (avec `sendBudget` et `windowSec`) |
| `denyUnauthorized` | `false` | Ignorer silencieusement (`true`) ou notifier (`false`) les inconnus |
| `authCode` | `""` | Code de décision optionnel exigeant le suffixe `:<code>` |
| `digestSec` | `300` | Fenêtre d'agrégation en secondes (`0` désactive le résumé) |
| `pushToken` | `""` | Jeton Bearer pour `POST /reach/api/push` (vide désactive la route HTTP) |
| `telegramToken` | `""` | Jeton de bot pour le canal Telegram |

## Sécurité et validation locale

- **Identité de groupe et boucle locale** : Sur Telegram, Feishu, QQ, DingTalk et WeCom, `sender` est l'ID du chat/groupe ; autoriser un groupe donne le contrôle à tous ses membres. `POST /reach/api/push` est désactivée par défaut et n'accepte que la boucle locale + Bearer token. Voir [SECURITY.md](SECURITY.md).
- **Vérification locale et licence** : Lancez `pnpm run check` pour lint, tests unitaires et synchronisation des 11 README. Voir [ARCHITECTURE.md](ARCHITECTURE.md) et [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md). Licence [Apache-2.0](LICENSE).
