# Production Architecture

This document describes the system as it runs in production at Perin Health — the real AWS topology, the reasoning behind each design decision, and the honest limits of the current implementation.

The demo repo ships with in-memory stubs for all external services so the full pipeline can be run locally without credentials. Where the stubs differ from production behaviour, this document calls it out explicitly.

---

## Full System Topology

```
Provider's browser
        │  WebRTC audio/video (Chime SDK client)
        ▼
  AWS Chime SDK Meetings
  (managed signaling, TURN relay, media routing)
        │
        ├── POST /meeting/join
        │       → CreateMeeting (or GetMeeting if reconnecting)
        │       → CreateAttendee
        │       → StreamingWebsocketHandler queues meetingJoined for recipient
        │         (delivered immediately if connected, held 5 min if not)
        │
        ├── POST /meeting/mediacapture/start
        │       → CreateMediaCapturePipeline
        │            audio chunks → s3://attachments/notes/{patientId}/meeting/{meetingId}/
        │       → CreateMediaConcatenationPipeline
        │            merges chunks → s3://attachments/notes/concatenations/
        │                               patient_{id}_meeting_{id}/audio/{pipelineId}.mp4
        │
  [Call ends — provider triggers]
        │
        ├── POST /meeting/healthscribe/start
        │       → Looks up concatenated audio file key in S3
        │       → StartMedicalScribeJob
        │            Input:  s3://attachments/.../audio.mp4
        │            Output: s3://healthscribe/{jobName}/
        │                        ├── transcript.json
        │                        └── summary.json
        │
  [HealthScribe job completes → S3 event triggers Lambda]
        │
        ▼
  Lambda: healthScribeTranscriptionFileMover
        │  s3:ObjectCreated on healthscribe-bucket/{jobName}/transcript.json
        │  → copies transcript.json + summary.json
        │  → s3://attachments/notes/{patientId}/meeting/{meetingId}/healthscribe/
        │
        ▼
  Application read path (attachments bucket only)
        │
        ├── GET /meeting/healthscribe/:meetingId?patientId=X
        │       → S3 getFile(transcript.json) → parsed transcript segments
        │       → S3 getFile(summary.json)    → clinical sections + evidence links
        │       → S3 getSignedUrl(audio.mp4)  → 1-hour presigned URL
        │
        └── GET /meeting/healthscribe/analyze/:meetingId?patientId=X
                → calls getHealthScribeFiles() internally
                → passes { ClinicalDocument, Transcript } to IClinicalAnalysisService
                │
                ▼
          Claude API (claude-haiku-4-5-20251001)
                │
                ├── ICD-10 / CPT billing codes (confidence + evidence timestamp)
                ├── Documentation gaps (missing dosages, undocumented patient education, etc.)
                └── Flagged statements (safety warnings, incomplete orders, liability gaps)
```

---

## Why Two S3 Buckets

HealthScribe cannot write to an arbitrary bucket — it always writes to the bucket registered in your AWS account's Transcribe service settings. If the application read directly from that bucket, any credential compromise affecting the app would also expose raw HealthScribe output, including all patient audio.

The Lambda is the controlled crossing point:

```
healthscribe-bucket   → Lambda reads     (app has no access)
attachments-bucket    → Lambda writes    (app reads only)
```

The Lambda has read on `healthscribe-bucket` and write on `attachments-bucket`. The application has read-only access to `attachments-bucket` and no access to `healthscribe-bucket` at all. IAM permissions stay minimal on both sides.

A secondary benefit: re-processing is safe. Re-running the Lambda after a bad HealthScribe job simply overwrites the destination files. No cleanup logic needed in the application.

---

## Why DynamoDB for Call History (Not PostgreSQL)

The rest of the platform uses PostgreSQL via Prisma — users, providers, patients, appointments, organizations. Call history is deliberately different.

Call history is an append-only event log. Every time a provider initiates a call, a row is written. Reads only happen when a patient fetches their incoming call list, always scoped to one patient. There are no joins, no aggregations, no foreign key constraints.

| Concern | Decision |
|---|---|
| Write throughput | DynamoDB: O(1) append, no row-level locking |
| Primary read pattern | Partition key `accountId` + sort key `meetingId` |
| Per-patient queries | GSI on `recipientId` → O(1) per-patient lookup at any scale |
| Schema evolution | Added `audioCall`, `activeForPatient` flags without migrations |
| Audit retention | Soft delete via `activeForPatient = false` — rows never physically deleted |

**Table:** `CallHistory_{APP_MODE}` (e.g. `CallHistory_prod`)

| Attribute | Type | Role |
|---|---|---|
| `accountId` | Number | Partition key — the call initiator |
| `meetingId` | String | Sort key |
| `recipientId` | Number | GSI partition key (`recipientId-index`) |
| `senderName` | String | Display name for incoming call UI |
| `joinedByRecipient` | Boolean | Set true when patient first fetches call history |
| `audioCall` | Boolean | Video vs audio-only flag |
| `date` | ISO 8601 string | Sorted client-side for newest-first display |
| `activeForPatient` | Boolean | Soft-delete flag; GSI query filters `activeForPatient = true` |

**GSI:** `recipientId-index` partitioned on `recipientId`. The "incoming call history" endpoint does a single GSI query — not a scan — regardless of table size.

---

## WebSocket TTL Queue

**The problem:** a provider can join a meeting before the patient has opened the app and established a WebSocket connection. Pushing `meetingJoined` immediately drops the event on the floor.

**The solution:** a per-recipient in-memory queue in `StreamingWebsocketHandler`:

```
provider calls POST /meeting/join
    → addMeetingToQueue(recipientId, meetingData)
        if recipient socket connected → sendToAccount() immediately
        else → store in Map<recipientId, { data, expiresAt: now + 5min }>

patient opens app → WebSocket connects with ?accountId=recipientId
    → connection handler fires → flushQueue(recipientId)
    → sends meetingJoined → removes entry from map

TTL sweep (setInterval, 30s) → removes entries where expiresAt < now
```

This eliminates the race condition with no infrastructure dependency. One Map, one interval.

**Known limit — does not survive horizontal scaling.**
In a multi-pod deployment, the pod holding the queue entry may not be the pod the patient connects to. The fix is Redis: `SETEX` the event on join, subscribe on connection, `DEL` after delivery. That is a one-service swap — the interface (`IWebSocketSender`) and the queue logic in `StreamingWebsocketHandler` change; `StreamingService` does not.

---

## Lambda: healthScribeTranscriptionFileMover

```
Trigger:  s3:ObjectCreated on healthscribe-bucket/{jobName}/transcript.json

Handler:
  1. Parse jobName from S3 key
       format: patient_{patientId}_meeting_{meetingId}_healthscribe
  2. Copy transcript.json
       → attachments-bucket/notes/{patientId}/meeting/{meetingId}/healthscribe/transcript.json
  3. Copy summary.json
       → attachments-bucket/notes/{patientId}/meeting/{meetingId}/healthscribe/summary.json
  4. (Production extension) POST webhook to app or publish to SQS
       → app pushes jobCompleted event to provider's WebSocket
       → eliminates client polling of GET /meeting/healthscribe/job/:meetingId
```

Step 4 is not yet implemented — the client currently polls. The Lambda already fires at the right moment; closing the loop is a webhook handler away.

---

## Claude API Post-Processing Layer

`GET /meeting/healthscribe/analyze/:meetingId` is a live endpoint in this repo.

**Flow:**

```
GET /meeting/healthscribe/analyze/:meetingId?patientId=X
        │
        ▼
StreamingService.analyzeVisit(meetingId, patientId)
        │  → calls getHealthScribeFiles() to fetch transcript + clinical doc from S3
        │  → passes { ClinicalDocument, Transcript } to IClinicalAnalysisService
        ▼
IClinicalAnalysisService.analyzeVisit(input)
        │
        ├── (APP_MODE=demo) ClaudeAnalysisStubService
        │       returns pre-baked OB/GYN billing codes — no API key needed
        │
        └── (production)   ClaudeAnalysisService
                → Anthropic SDK
                → model: claude-haiku-4-5-20251001
                → system prompt: JSON schema + rules for confidence levels
                → user message: serialised ClinicalDocument + Transcript
                → strips accidental markdown fences before JSON.parse()
                │
                ▼
        ClinicalAnalysisResult {
          BillingCodes:        [{ code, type, description, confidence, evidenceTime, evidenceSummary }]
          DocumentationGaps:   string[]
          FlaggedStatements:   [{ statement, time, flag, severity }]
        }
```

**Why Haiku, not Sonnet or Opus?**
Each visit generates roughly 2–4 KB of structured input. The task is schema-constrained extraction — not open-ended reasoning — so Haiku is the right model. At the volume of a multi-provider clinical practice (hundreds of visits per day), the cost difference between Haiku and Opus is substantial. Confidence level accuracy was validated against the OB/GYN fixture across multiple runs before committing to Haiku.

**Prompt design:**
The system prompt specifies the exact JSON shape, rules for each field, and instructs Claude to return only the JSON object — no markdown, no explanation. The service strips code fences before parsing as a defensive measure against prompt drift. Error handling wraps both the API call and the JSON parse step separately so failure messages are actionable.

**Hexagonal boundary:**
`ClaudeAnalysisService` and `ClaudeAnalysisStubService` both implement `IClinicalAnalysisService`. They are swapped at the module level by `APP_MODE`. `StreamingService` and `StreamingController` have zero Anthropic SDK imports — the same pattern used for all AWS services.

---

## Authentication in Production

The demo uses `ApiKeyGuard` — an optional static key checked in the `Authorization` header. If `DEMO_API_KEY` is not set in `.env`, all requests are allowed through (intentional — makes Swagger exploration frictionless).

In production, three guards stack on every request:

| Guard | Role |
|---|---|
| `CognitoAuthGuard` | Validates the Cognito JWT and extracts the `sub` claim |
| `UserAccessGuard` | Checks the `sub` maps to an active user record in PostgreSQL |
| `PermissionsGuard` | Role-based access — patients cannot call `POST /meeting/mediacapture/start` or `POST /meeting/healthscribe/start` |

All three are NestJS `CanActivate` implementations registered via the `APP_GUARDS` token. Replacing them for the demo required changing two lines in the controller decorators. The service layer was untouched.

---

## Demo Mode vs Production

| Concern | Demo (`APP_MODE=demo`) | Production |
|---|---|---|
| Chime meetings | In-memory Map, UUID IDs | Real AWS Chime SDK Meetings |
| Media pipelines | Returns fake ARNs | Real CreateMediaCapturePipeline |
| HealthScribe | Returns COMPLETED immediately | Real StartMedicalScribeJob (~2 min) |
| S3 files | Returns OB/GYN fixture JSON | Real S3 getObject / presigned URLs |
| DynamoDB | In-memory Map with expression parser | Real DynamoDB with GSI |
| Claude analysis | Pre-baked billing codes | Real Anthropic API call |
| Auth | Open (no key required) | Cognito JWT + RBAC guards |
| WebSocket | Real (same in both modes) | Real |

The module swap is a single conditional in `app.module.ts` and `streaming.module.ts`:

```typescript
isDemoMode ? AwsStubModule    : AwsModule
isDemoMode ? ClaudeStubModule : ClaudeModule
```

`StreamingService` is identical in both modes. This is the point of the hexagonal pattern — the business logic doesn't know or care which adapters are wired in.

---

## ETL Pipeline: Audio → Clinical Intelligence

The HealthScribe pipeline is a textbook ETL — audio captured in the browser travels through four distinct stages before it becomes structured clinical data in the application:

```
EXTRACT
  POST /meeting/mediacapture/start
    → AWS Chime SDK: CreateMediaCapturePipeline
         audio chunks → s3://healthscribe-bucket/notes/{patientId}/meeting/{meetingId}/
    → AWS Chime SDK: CreateMediaConcatenationPipeline
         merges chunks → .../concatenations/patient_{id}_meeting_{id}/audio/{pipelineId}.mp4

TRANSFORM (Stage 1: AWS HealthScribe)
  POST /meeting/healthscribe/start
    → AWS Transcribe: StartMedicalScribeJob
         Input:  s3://healthscribe-bucket/.../audio.mp4
         Output: s3://healthscribe-bucket/{jobName}/
                     ├── transcript.json  (turn-by-turn speaker attribution)
                     └── summary.json     (SOAP sections, clinical sections, evidence links)

TRANSFORM (Stage 2: Claude post-processing)
  GET /meeting/healthscribe/analyze/:meetingId
    → Fetch transcript.json + summary.json from S3
    → Pass { ClinicalDocument, Transcript } to Claude (claude-haiku-4-5-20251001)
    → Schema-constrained extraction:
         ICD-10 + CPT billing codes (confidence + evidence timestamp)
         Documentation gaps (missing dosages, undocumented education)
         Flagged statements (safety warnings, incomplete orders)

LOAD
  Lambda: healthScribeTranscriptionFileMover
    → s3:ObjectCreated triggers on healthscribe-bucket/{jobName}/transcript.json
    → Copy transcript.json + summary.json
         → s3://attachments-bucket/notes/{patientId}/meeting/{meetingId}/healthscribe/
    → (roadmap) POST webhook to app → provider WebSocket push → eliminates client polling

  Application DynamoDB (CallHistory table)
    → PutItem on meeting join: audit record with meetingId, patientId, senderName, date
    → UpdateItem on patient read: joinedByRecipient = true
```

**Two transform stages, two providers:** AWS HealthScribe is the medical transcription specialist — it does speaker diarization, clinical NLP, and SOAP structuring with HIPAA compliance built in. Claude fills the billing intelligence gap: HealthScribe produces clinical sections but does not generate ICD-10/CPT codes or flag documentation liability. The two models handle what each does best; the application orchestrates them without coupling to either SDK.

**Lambda as the boundary enforcer:** The Lambda between the two S3 buckets is not just a file mover — it's the security control point. The application bucket is read-only for the application and write-only for the Lambda. The HealthScribe bucket is inaccessible to the application entirely. Any credential compromise affecting the NestJS process cannot reach raw audio or raw HealthScribe output.

---

## Kubernetes: Production Deployment Topology

The streaming service is designed for horizontal scaling. `StreamingService`, `ChimeService`, `S3Service`, and `ClaudeAnalysisService` are all stateless — any pod can handle any request. The one exception is the WebSocket TTL queue, which is process-local in the current implementation (addressed in the Known Limits section below).

```
┌────────────────────────────────────────────────────────────────┐
│  Kubernetes Cluster (EKS)                                      │
│                                                                │
│  Ingress (ALB Ingress Controller)                              │
│    ├── /api/*       → NestJS Service (HTTP, ClusterIP)         │
│    └── /streaming/* → NestJS Service (WebSocket upgrade)       │
│                                                                │
│  Deployment: perinhealth-streaming                             │
│    replicas: 3 (HPA: min 2, max 8)                             │
│    HPA target: CPU 60% (calls are bursty at appointment times) │
│    ┌──────────────┐ ┌──────────────┐ ┌──────────────┐         │
│    │   Pod 1      │ │   Pod 2      │ │   Pod 3      │         │
│    │  NestJS :3000│ │  NestJS :3000│ │  NestJS :3000│         │
│    │  WS handler  │ │  WS handler  │ │  WS handler  │         │
│    └──────┬───────┘ └──────┬───────┘ └──────┬───────┘         │
│           └────────────────┼────────────────┘                 │
│                            │ (stateless paths)                 │
│  Shared external services  │                                   │
│    AWS Chime SDK ──────────┤                                   │
│    AWS S3 ─────────────────┤  (all pods call same endpoints)   │
│    AWS HealthScribe ───────┤                                   │
│    Anthropic API ──────────┘                                   │
│                                                                │
│  Redis (ElastiCache) ← WebSocket TTL queue (multi-pod fix)     │
│    SETEX meetingQueue:{recipientId} 300s <meetingData>         │
│    Pods subscribe on WebSocket connect, DEL after delivery     │
│                                                                │
│  ConfigMap: streaming-config                                   │
│    APP_MODE, AWS_REGION, CHIME_ROLE_ARN, S3_BUCKET, etc.       │
│                                                                │
│  Secret: streaming-secrets                                     │
│    ANTHROPIC_API_KEY, AWS_ACCESS_KEY_ID, AWS_SECRET_KEY, etc.  │
└────────────────────────────────────────────────────────────────┘
```

**WebSocket affinity (interim):** Until Redis is added, WebSocket connections require pod affinity so the patient reconnects to the same pod that holds their queue entry. ALB sticky sessions via `stickiness.enabled=true` annotation handle this without application changes. Redis removes the affinity requirement entirely.

**Lambda outside the cluster:** `healthScribeTranscriptionFileMover` runs as a standalone Lambda — not in the cluster. It reacts to S3 events and does not need to scale with API traffic. Lambda's per-invocation model is the right fit: one file copy per completed HealthScribe job, triggered automatically, no running cost between jobs.

---

## Microservices: Production Decomposition Path

The demo runs as a single NestJS process. The hexagonal architecture makes every service boundary explicit — each interface token (`IChimeService`, `IS3Service`, `IClinicalAnalysisService`) is a clean extraction point. The natural split:

```
Current (monolith in demo / production v1)
  StreamingService → ChimeService → S3Service → ClaudeAnalysisService
  (same NestJS process, all interface-injected)

Target (microservices)
  ┌─────────────────────────────────────────────────────────────────┐
  │  API Gateway / NestJS Aggregation Layer                         │
  │   POST /meeting/* → Meeting Orchestration Service               │
  │   GET  /meeting/healthscribe/analyze/* → Clinical AI Service    │
  └──────────────┬────────────────────────────┬──────────────────── │
                 │                            │
  ┌──────────────▼──────────────┐  ┌──────────▼──────────────────┐
  │  Meeting Orchestration Svc  │  │  Clinical AI Service         │
  │  - Chime create/join/end    │  │  - S3 fetch transcript       │
  │  - Media capture pipelines  │  │  - Claude billing analysis   │
  │  - DynamoDB call history    │  │  - ICD-10 / CPT output       │
  │  - WebSocket delivery       │  │  - Stateless, cacheable      │
  │  Publishes to SQS: ─────── →│  Subscribes: job.completed     │
  │    meeting.started          │  └─────────────────────────────┘
  │    meeting.ended            │
  └─────────────────────────────┘
                 │
  ┌──────────────▼──────────────┐
  │  HealthScribe Worker Svc    │
  │  - StartMedicalScribeJob    │
  │  - Poll / webhook job status│
  │  - Trigger file mover Lambda│
  │  - Notify via SQS on done   │
  └─────────────────────────────┘
```

**Clinical AI as an independent service:** `ClaudeAnalysisService` is already stateless and interface-isolated. Extracting it lets you:
1. Cache analysis results — same transcript shouldn't re-invoke Claude on every request
2. Scale independently — billing analysis spikes after clinic hours, not during
3. Add competing analyzers — swap in GPT-4 or a fine-tuned medical model via the same `IClinicalAnalysisService` interface without touching the orchestration layer

**HealthScribe worker:** The polling loop (`GET /meeting/healthscribe/job/:meetingId`) is currently on the hot path. Extracting it into a worker service that subscribes to S3 events (or polls on its own timer) and publishes a `job.completed` message to SQS removes polling from the API tier entirely. The Lambda file mover + SQS publish is a one-step extension of what the Lambda already does.

**Interface tokens as the contract:** Every microservice boundary in this diagram maps to an existing interface token in the monolith. No new interfaces need to be designed — the hexagonal pattern already encoded the service boundaries.

---

## Known Limits and Next Steps

**WebSocket queue → Redis**
Single-process only. Multi-pod requires Redis `SETEX` + pub/sub. Interface is already defined — swap the adapter.

**Polling → webhook**
Client polls `GET /meeting/healthscribe/job/:meetingId` for job completion. The Lambda fires at the right moment already — add a webhook call in step 4 of the Lambda to push `jobCompleted` to the provider's WebSocket and polling disappears.

**Provider review dashboard**
The Claude output is fully typed with confidence levels and evidence timestamps. The missing piece is a UI where the provider confirms or rejects each code before the claim goes to the clearinghouse. The data model is already there.

**Multi-visit analysis**
Per-visit analysis is live. Cross-visit pattern detection — recurring undocumented conditions, escalating risk flags surfaced at appointment start — requires persisting analysis results per patient. One DynamoDB table away.
