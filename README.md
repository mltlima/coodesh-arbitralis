# Arbitralis — Agente Iaxi (PoC)

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-green)
![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue)
![Fastify](https://img.shields.io/badge/Fastify-4.x-white)
![Vitest](https://img.shields.io/badge/Testes-58%20passando-brightgreen)
![Cobertura](https://img.shields.io/badge/Cobertura-92%25-yellow)

## Sobre o Projeto

Prova de conceito (PoC) de um **receptor de webhook não-bloqueante** para o agente de negociação **Iaxi** da Arbitralis.

O sistema recebe mensagens de WhatsApp via webhook, responde imediatamente ao remetente com status `200`, enfileira a mensagem em uma fila in-memory e processa de forma assíncrona em background. O processamento consiste em enviar o conteúdo a um simulador de LLM, obter a resposta e registrar o despacho de volta ao usuário por meio de log estruturado.

This is a challenge by [Coodesh](https://coodesh.com/).

---

## Estrutura de Diretórios

```
src/
├── app.ts                        # Configuração do Fastify, plugins e worker
├── server.ts                     # Entrypoint (dotenv + listen)
├── helpers/
│   ├── safe-parse.ts             # Parsers seguros para variáveis de ambiente
│   └── safe-parse.test.ts
├── queue/
│   ├── queue.ts                  # Fila FIFO in-memory + DLQ + singleton
│   ├── worker.ts                 # Background worker com polling + retry
│   └── queue.test.ts
├── routes/
│   ├── health.ts                 # GET /health
│   ├── health.test.ts
│   ├── webhook.ts                # POST /webhook
│   └── webhook.test.ts
├── schemas/
│   └── webhook.schema.ts         # JSON Schema (AJV) para validação do payload
└── services/
    ├── llm-simulator.service.ts  # Simulador de requisição ao LLM
    └── llm-simulator.service.test.ts
```

---

## Pré-requisitos

- **Node.js** ≥ 20
- **npm**

---

## Instalação

```bash
git clone <url-do-repositório>
cd coodesh-arbitralis
npm install
cp .env.example .env
```

---

## Variáveis de Ambiente

| Variável | Tipo | Default | Descrição |
|---|---|---|---|
| `PORT` | number | `3000` | Porta do servidor HTTP |
| `NODE_ENV` | string | `development` | Ambiente (`development`, `production`, `test`) |
| `QUEUE_POLL_INTERVAL_MS` | number | `500` | Intervalo de polling do worker (ms) |
| `LLM_MIN_DELAY_MS` | number | `500` | Latência mínima simulada do LLM (ms) |
| `LLM_MAX_DELAY_MS` | number | `3000` | Latência máxima simulada do LLM (ms) |
| `LLM_FAILURE_RATE` | number | `0.2` | Taxa de falha simulada (0.0 a 1.0) |
| `WORKER_MAX_RETRIES` | number | `3` | Máximo de retries antes de mover para DLQ |
| `WORKER_BASE_RETRY_DELAY_MS` | number | `1000` | Delay base do backoff exponencial (ms) |

---

## Como Rodar

### Desenvolvimento (hot-reload)

```bash
npm run dev
```

### Produção

```bash
npm run build
npm start
```

---

## Testes e Cobertura

```bash
npm run test             # 58 testes unitários e de integração
npm run test:coverage    # Relatório de cobertura (v8)
npm run lint             # ESLint com regras TypeScript
```

---

## Endpoints da API

### `GET /health`

Retorna o status do servidor e os contadores da fila.

```json
{
  "status": "ok",
  "timestamp": "2026-05-23T14:00:00.000Z",
  "uptime": 123.456,
  "queue": {
    "pending": 0,
    "processing": 0,
    "completed": 5,
    "failed": 0,
    "dlq": 0,
    "total": 5
  }
}
```

O campo `total` representa apenas os itens da fila principal. Mensagens movidas para DLQ são contabilizadas separadamente em `dlq`.

### `POST /webhook`

Recebe uma mensagem de WhatsApp, valida o payload e enfileira para processamento assíncrono.

**Payload:**

```json
{
  "from": "+5511999999999",
  "to": "+5511888888888",
  "body": "Quero negociar minha dívida",
  "timestamp": "2026-05-23T14:00:00.000Z",
  "messageId": "wamid.HBgNNTUxMTk5OTk5OTk5OQ=="
}
```

- `from`, `to` e `body` são **obrigatórios**.
- `timestamp` (ISO 8601) e `messageId` são opcionais.
- Campos extras são **rejeitados** (HTTP 400).

**Resposta (200):**

```json
{
  "status": "received",
  "id": "wamid.HBgNNTUxMTk5OTk5OTk5OQ=="
}
```

---

## Fluxo Arquitetural

```mermaid
sequenceDiagram
    participant WA as WhatsApp
    participant WH as POST /webhook
    participant Q as Fila In-Memory
    participant W as Background Worker
    participant LLM as LLM Simulator
    participant LOG as Log Estruturado

    WA->>WH: Mensagem recebida
    WH->>Q: enqueue(id, payload)
    WH-->>WA: 200 { status: "received" }

    loop Polling (QUEUE_POLL_INTERVAL_MS)
        W->>Q: dequeue()
        Q-->>W: item (ou null)
    end

    W->>LLM: process(body)
    alt Sucesso
        LLM-->>W: { text, latencyMs }
        W->>LOG: "Response dispatched to user"
        W->>Q: markCompleted(id)
    else Falha
        LLM-->>W: Error
        alt retryCount < maxRetries
            W->>Q: requeueForRetry(id, backoffMs)
            W->>LOG: warn "scheduling retry"
        else Retries esgotados
            W->>Q: moveToDlq(id, error)
            W->>LOG: error "moved to DLQ"
        end
    end
```

---

## Decisões Técnicas

### 1. Fila In-Memory

Para o escopo deste PoC, uma fila FIFO implementada como array em memória é suficiente e elimina dependências externas. Em produção, seria substituída por Redis, RabbitMQ ou SQS para garantir persistência e escalabilidade horizontal.

### 2. Retry com Backoff Exponencial + DLQ

Falhas temporárias do LLM (timeout, indisponibilidade) são tratadas com retry automático usando backoff exponencial (`baseDelay × 2^tentativa`). Após esgotar o número máximo de tentativas configurável, a mensagem é movida para uma Dead Letter Queue (DLQ) para análise posterior, sem bloquear o processamento das demais.

### 3. Proteção de PII

O corpo da mensagem do usuário e o texto da resposta do LLM **nunca são logados**. Os logs estruturados registram apenas metadados seguros: `bodyLength`, `responseLength`, `messageId`, `from`, `to` e `llmLatencyMs`. Isso garante conformidade com boas práticas de privacidade mesmo em ambiente de desenvolvimento.

### 4. Fastify + AJV com Validação Estrita

O Fastify utiliza AJV para validação de schemas JSON. Configuramos `additionalProperties: false` no schema do webhook e `removeAdditional: false` nas opções do AJV, garantindo que payloads com campos não mapeados sejam **rejeitados** com HTTP 400 ao invés de silenciosamente removidos.

### 5. Vitest + Provider v8

Vitest foi escolhido pela compatibilidade nativa com ESM e TypeScript sem configuração extra. O provider de cobertura `v8` é nativo do Node.js e não requer dependências externas pesadas como Istanbul. O `server.ts` é excluído da cobertura por ser o entrypoint com `dotenv.config()` e `app.listen()`.

### 6. Resposta Imediata 200

O webhook responde instantaneamente com `200 { status: "received" }` após validar e enfileirar a mensagem. Todo o processamento pesado (chamada ao LLM, retries, dispatch) acontece de forma assíncrona no background worker, garantindo que o remetente nunca fique bloqueado esperando.

---

## Scripts Disponíveis

| Script | Comando | Descrição |
|---|---|---|
| `dev` | `npm run dev` | Servidor com hot-reload (tsx watch) |
| `build` | `npm run build` | Compila TypeScript para `dist/` |
| `start` | `npm start` | Executa o build compilado |
| `lint` | `npm run lint` | ESLint com regras TypeScript |
| `format` | `npm run format` | Prettier em todos os arquivos `.ts` |
| `test` | `npm run test` | Executa todos os testes |
| `test:watch` | `npm run test:watch` | Testes em modo watch |
| `test:coverage` | `npm run test:coverage` | Testes com relatório de cobertura |
