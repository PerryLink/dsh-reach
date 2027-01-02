<div align="center">

# dsh-reach

**Ponte multicanal IM de decisões e controle remoto para DeepSeek Harness: espelha cartões de aprovação e perguntas no chat para resposta remota**

Versão atual `v0.3.2` · `Frozen` · `DSH >=0.2.0-0 <0.5.0-0` · `Node ^22.19.0 || ^24.22.3 || >=26.13.1` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · **Português** · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

> **Status de manutenção (Frozen)**: Congelado desde `2026-10-05` sem novos recursos; recebe apenas correções de compatibilidade e falhas reais (alinhado com `0.4.1-alpha.1`). Para novas implantações, consulte o `dsh-phone-inbox`.

<!-- automd:compat -->
> Compatibilidade: DSH `>=0.4.0-rc.1 <0.5.0-0` (alinhado ao modo PTC padrão `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · `Apache-2.0` · Última verificação `dsh-v0.4.1-alpha.1` (2026-12-29)
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> Downloads acumulados no npm: **12,927** (2026-09-03 a 2026-12-21, dados oficiais do npm)
<!-- /automd:npm-downloads -->

## Problema e posicionamento

Ao sair da frente do computador, qualquer sessão DSH para assim que um cartão de aprovação ou pergunta aguarda resposta. O `dsh-reach` observa `approval/request` e `user-questions/request` em qualquer workspace, espelha cartões com IDs estáveis `#token` e `P{n}` para WeChat iLink, Telegram, Feishu e o adaptador unificado `0.3.0` (Slack/Discord/WeCom/DingTalk), permitindo responder `1`/`2` ou `/rp`/`/rq` pelo chat.

- **Espelhamento entre sessões**: A primeira resposta vence entre GUI e IM; suporta respostas em lote (`P1=1 P2=2`, `P1=Q1=2`) e código opcional `authCode` (`:<code>`).
- **Pareamento Fail-Closed e bloqueio anti-força bruta**: Ninguém é autorizado por padrão; com `allowFrom` vazio, a propriedade exige enviar o código único exibido nos logs/Settings (`crypto.timingSafeEqual` com bloqueio de 5 tentativas / 5 minutos).
- **Console de sessão e serviço push aberto**: Oferece comandos `/status`, `/silent`, `/tasks`, `/enter`, `/stop`, ferramenta `reach_send`, registro `ctx.reachChannels` e rota local opcional `POST /reach/api/push`.

## Arquitetura e fluxo de dados

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-reach-flow-v5-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-reach-flow-v5-light.svg">
  <img alt="Arquitetura da ponte multicanal IM dsh-reach" src="docs/assets/dsh-reach-flow-v5-light.svg" width="100%">
</picture>

1. **Espelhamento de eventos do host**: Observa `approval/request` e `user-questions/request` via `ctx.on()` sem interferência (delegando via `next()`) e formata cartões com `#token` e `P{n}`.
2. **Autenticação e controle de taxa**: Verifica `allowFrom` ou pareamento (com bloqueio) e `authCode` em cada entrada, controlando saídas com `maxQueue`, `sendBudget`, `windowSec` e `digestSec`.
3. **Waterfall nativo e console**: Escreve respostas no pending waterfall nativo, roteia comandos de chat para a sessão alvo e expõe **Settings → Plugins → IM Bridge** para QR e logout.

## Início rápido em 3 minutos

### 1. Instalar o plugin

```bash
dsh plugin --profile web add dsh-reach
```

Reinicie o DSH após a instalação para aplicar `cordis.patch.yml`.

### 2. Parear o canal

Abra **Settings → Plugins → IM Bridge**, leia o QR ou configure o token do canal e envie o código único de pareamento ao bot para vincular sua conta.

### 3. Verificar respostas no chat

Quando um cartão de aprovação ou pergunta chegar, responda diretamente no chat para confirmar a sincronização:

```text
1
P1=1 P2=2
/rp
/rq
```

## Comandos e capacidades

| Superfície | Tipo | Descrição |
| :--- | :--- | :--- |
| `1` / `2` / `P1=1` | Resposta de cartão | Aprova, rejeita ou responde cartões pendentes (suporta lotes) |
| `/rp` / `/rq` | Comando de chat | Rejeita todos os cartões de aprovação / perguntas pendentes |
| `/status` / `/tasks` / `/history` | Comando de chat | Verifica status da ponte, tarefas em segundo plano e histórico |
| `/silent` / `/notify` / `/enter` / `/stop` | Comando de chat | Alterna modo silencioso, entra em uma sessão ou interrompe a execução |
| `reach_send` | Ferramenta | Envia notificações proativas de texto (`filePath` validado apenas como texto) |
| `POST /reach/api/push` | Rota HTTP | Ativa somente com `pushToken`; apenas loopback + Bearer token + limite 64 KiB |
| **Settings → Plugins → IM Bridge** | Web UI | Status dos canais, contadores pendentes, chaves, lista de permissão e QR |

## Configuração

Todas as 16 chaves de perfil são validadas pelo Schemastery (valores inválidos falham no carregamento):

| Chave | Padrão | Descrição |
| :--- | :--- | :--- |
| `crossSessionNotify` | `true` | Chave geral para enviar cartões de qualquer workspace/sessão |
| `notifyTaskEvents` | `false` | Notificar conclusão ou falha de tarefas em segundo plano |
| `cardTimeoutSec` | `1800` | Tempo limite suave dos cartões em segundos (`0` = espera infinita) |
| `approvalOnTimeout` | `delegate` | Política ao expirar: `delegate` (GUI) / `reject` / `wait` |
| `textChunkLimit` | `4000` | Limite máximo de caracteres por bloco em respostas longas |
| `silent` | `false` | Enviar apenas respostas finais sem streaming passo a passo |
| `cwd` | `""` | Diretório de trabalho padrão para novas sessões IM (vazio = cwd do host) |
| `baseUrl` | Padrão iLink | URL do gateway WeChat iLink (usado com `cdnBaseUrl` e `botType`) |
| `allowFrom` | `[]` | Lista de remetentes permitidos (vazia exige código de pareamento) |
| `queueMode` | `queue` | Entrega com sessão ocupada: `queue` ou `steer` |
| `maxQueue` | `50` | Limite da fila de saída (com `sendBudget` e `windowSec`) |
| `denyUnauthorized` | `false` | Ignorar silenciosamente (`true`) ou avisar (`false`) desconhecidos |
| `authCode` | `""` | Código de decisão opcional exigindo sufixo `:<code>` em cada resposta |
| `digestSec` | `300` | Janela de resumo em segundos (`0` desativa o resumo) |
| `pushToken` | `""` | Token Bearer para `POST /reach/api/push` (vazio desativa a rota HTTP) |
| `telegramToken` | `""` | Token do bot para o canal Telegram |

## Segurança e validação local

- **Identidade de grupos e loopback**: No Telegram, Feishu, QQ, DingTalk e WeCom, `sender` é o ID do chat/grupo; liberar um grupo concede controle e aprovação a todos os membros. `POST /reach/api/push` fica desativada por padrão e aceita apenas loopback + Bearer token. Consulte [SECURITY.md](SECURITY.md).
- **Verificação local e licença**: Execute `pnpm run check` para lint, testes unitários e sincronização dos 11 READMEs. Veja [ARCHITECTURE.md](ARCHITECTURE.md) e [docs/LIVE-VERIFICATION.md](docs/LIVE-VERIFICATION.md). Licenciado sob [Apache-2.0](LICENSE).
