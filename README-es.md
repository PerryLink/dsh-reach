<div align="center">

# dsh-reach

**Puente multicanal IM de decisiones y control remoto para DeepSeek Harness: refleja tarjetas de aprobación y preguntas en el chat para responderlas a distancia**

Versión actual `v0.3.1` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · **Español** · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **Estado de mantenimiento (Frozen)**: Congelado desde el `2026-10-05` sin nuevas funciones; recibe solo correcciones de compatibilidad y fallos reales (alineado con `0.4.1-alpha.1`). Para nuevos despliegues, consulta `dsh-phone-inbox`.

<!-- automd:compat -->
> Compatibilidad: DSH `>=0.4.0-rc.1 <0.5.0-0` (alineado con el modo PTC predeterminado `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Última verificación `dsh-v0.4.1-alpha.1` (2026-12-29)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Descargas acumuladas en npm: **12,927** (2026-09-03 a 2026-12-21, cifras oficiales de npm)
<!-- /automd:npm-downloads -->

## Problema y enfoque

Al alejarte del escritorio, cualquier sesión de DSH se detiene en cuanto aparece una tarjeta de aprobación o pregunta. `dsh-reach` observa `approval/request` y `user-questions/request` en todos los espacios de trabajo, las refleja con IDs estables `#token` y `P{n}` en WeChat iLink, Telegram, Feishu y el adaptador unificado `0.3.0` (Slack/Discord/WeCom/DingTalk), y permite responder con `1`/`2` o `/rp`/`/rq` desde el chat.

- **Espejo entre sesiones**: Gana la primera respuesta entre GUI e IM; soporta respuestas por lotes (`P1=1 P2=2`, `P1=Q1=2`) y código opcional `authCode` (`:<code>`).
- **Emparejamiento Fail-Closed y bloqueo anti-fuerza bruta**: Nadie tiene acceso por defecto; si `allowFrom` está vacío, la propiedad requiere enviar el código único mostrado en logs/Settings (verificado con `crypto.timingSafeEqual` y bloqueo de 5 intentos / 5 minutos).
- **Consola de sesión y servicio push abierto**: Incluye comandos `/status`, `/silent`, `/tasks`, `/enter`, `/stop`, herramienta `reach_send`, registro `ctx.reachChannels` y ruta local opcional `POST /reach/api/push`.

## Arquitectura y flujo de datos

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="Arquitectura del puente multicanal IM dsh-reach" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **Espejo de eventos del host**: Observa `approval/request` y `user-questions/request` con `ctx.on()` sin interferir (delegando vía `next()`) y genera tarjetas con `#token` y `P{n}`.
2. **Autenticación y control de tasa**: Valida `allowFrom` o emparejamiento (con bloqueo) y `authCode` en cada mensaje entrante, limitando envíos con `maxQueue`, `sendBudget`, `windowSec` y `digestSec`.
3. **Waterfall nativo y consola**: Escribe respuestas directamente en el pending waterfall nativo, enruta comandos a la sesión activa y expone **Settings → Plugins → IM Bridge** para QR y cierre de sesión.

## Inicio rápido en 3 minutos

### 1. Instalar el plugin

```bash
dsh plugin --profile web add dsh-reach
```

Reinicia DSH tras la instalación para aplicar `cordis.patch.yml`.

### 2. Emparejar el canal

Abre **Settings → Plugins → IM Bridge**, escanea el QR o configura el token del canal y envía el código único de emparejamiento al bot para vincular tu cuenta.

### 3. Verificar respuestas en el chat

Al recibir una tarjeta de aprobación o pregunta, responde desde el chat para verificar la sincronización:

```text
1
P1=1 P2=2
/rp
/rq
```

## Comandos y capacidades

| Superficie | Tipo | Descripción |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | Respuesta de tarjeta | Aprueba, rechaza o responde tarjetas pendientes (soporta lotes) |
| `/rp` / `/rq` | Comando de chat | Rechaza todas las tarjetas de aprobación / preguntas pendientes |
| `/status` / `/tasks` / `/history` | Comando de chat | Consulta el estado del puente, tareas en segundo plano e historial |
| `/silent` / `/notify` / `/enter` / `/stop` | Comando de chat | Alterna modo silencioso, entra en una sesión o detiene la ejecución |
| `reach_send` | Herramienta | Envía notificaciones proactivas de texto (`filePath` validado solo como texto) |
| `POST /reach/api/push` | Ruta HTTP | Activa solo con `pushToken`; solo loopback + Bearer token + límite 64 KiB |
| **Settings → Plugins → IM Bridge** | Web UI | Estado de canales, contadores pendientes, interruptores, lista blanca y QR |

## Configuración

Las 16 claves del perfil se validan mediante Schemastery (los valores inválidos fallan al cargar):

| Clave | Valor por defecto | Descripción |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | Interruptor maestro para enviar tarjetas de cualquier espacio de trabajo |
| `notifyTaskEvents` | `false` | Notificar finalización o errores de tareas en segundo plano |
| `cardTimeoutSec` | `1800` | Tiempo límite suave de tarjetas en segundos (`0` = espera indefinida) |
| `approvalOnTimeout` | `delegate` | Política al expirar: `delegate` (GUI) / `reject` / `wait` |
| `textChunkLimit` | `4000` | Límite máximo de caracteres por fragmento en respuestas largas |
| `silent` | `false` | Enviar solo respuestas finales sin transmisión paso a paso |
| `cwd` | `""` | Directorio de trabajo inicial para nuevas sesiones IM (vacío = cwd del host) |
| `baseUrl` | Por defecto iLink | URL de pasarela WeChat iLink (junto con `cdnBaseUrl` y `botType`) |
| `allowFrom` | `[]` | Lista blanca de remitentes (si está vacía exige código de emparejamiento) |
| `queueMode` | `queue` | Entrega con sesión ocupada: `queue` o `steer` |
| `maxQueue` | `50` | Límite de cola saliente (junto con `sendBudget` y `windowSec`) |
| `denyUnauthorized` | `false` | Ignorar en silencio (`true`) o avisar (`false`) a remitentes desconocidos |
| `authCode` | `""` | Código de decisión opcional exigiendo sufijo `:<code>` en cada respuesta |
| `digestSec` | `300` | Ventana de resumen agrupado en segundos (`0` desactiva resumen) |
| `pushToken` | `""` | Token Bearer para `POST /reach/api/push` (vacío desactiva la ruta HTTP) |
| `telegramToken` | `""` | Token del bot para el canal Telegram |

## Seguridad y validación local

- **Identidad de grupos y loopback**: En Telegram, Feishu, QQ, DingTalk y WeCom, `sender` es el ID del chat o grupo; autorizar un grupo otorga control y aprobación a todos sus miembros. `POST /reach/api/push` está desactivado por defecto y solo acepta loopback + Bearer token. Consulta [SECURITY.md](SECURITY.md).
- **Verificación local y licencia**: Ejecuta `pnpm run check` para lint, pruebas unitarias y sincronización de los 11 README. Ver [ARCHITECTURE.md](ARCHITECTURE.md) y [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md). Licencia [Apache-2.0](LICENSE).
