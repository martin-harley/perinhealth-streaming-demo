# Clinical Streaming & HealthScribe Pipeline

A production NestJS service that turns a live clinical video call into a structured, AI-generated clinical document — automatically, without human intervention after the call ends.

Built at Perin Health as the real-time communication backbone for OB/GYN provider-patient video appointments. Extracted here as a self-contained demo that runs end-to-end without AWS credentials.

---

## What It Does

A provider joins a video appointment with a patient. From that single join event, the system:

1. Creates or reconnects to an AWS Chime SDK meeting
2. Starts a media capture pipeline that records audio to S3
3. Runs a media concatenation pipeline to produce a clean audio file
4. Submits that audio to AWS HealthScribe (medical AI transcription)
5. HealthScribe returns a structured transcript with speaker identification (Clinician/Patient) and a clinical document with sections (Chief Complaint, History of Present Illness, Assessment, Plan)
6. Each clinical section is linked back to the exact transcript segment that generated it — with timestamps
7. The Claude API analyzes the result to extract ICD-10/CPT billing codes, surface documentation gaps, and flag safety-relevant statements
8. The full result is available via REST and pushed to connected clients over WebSocket

No one schedules this. No one polls it. The pipeline runs to completion from a single API call.

---

## Architecture

```
POST /meeting/join
        │
        ▼
  AWS Chime SDK ── creates meeting + attendee
        │            ↳ WebSocket pushes meetingJoined to recipient
        ▼              (queued 5 min if not yet connected)
POST /meeting/mediacapture/start
        │
        ├──► CreateMediaCapturePipeline
        │       audio chunks → S3: notes/{patientId}/meeting/{meetingId}/
        │
        └──► CreateMediaConcatenationPipeline
                concatenates chunks → S3: notes/concatenations/patient_{id}_meeting_{id}/
                                │
                                ▼
POST /meeting/healthscribe/start
        │
        ▼
  AWS HealthScribe ── StartMedicalScribeJob
        │                input: s3://attachments-bucket/.../audio.mp4
        │                output: s3://healthscribe-bucket/{jobName}/
        │                        ├── transcript.json
        │                        └── summary.json
        ▼
  Lambda: healthScribeTranscriptionFileMover
        │  copies transcript.json + summary.json
        │  → attachments bucket: notes/{patientId}/meeting/{meetingId}/healthscribe/
        ▼
GET /meeting/healthscribe/:meetingId?patientId=X
        │
        ├── transcript.json → speaker-labelled segments with timestamps
        ├── summary.json    → clinical sections linked to transcript evidence
        └── audio presigned URL (1-hour expiry)
                │
                ▼
GET /meeting/healthscribe/analyze/:meetingId?patientId=X
        │
        ▼
  Claude API (claude-haiku-4-5-20251001)
        │
        ├── ICD-10 / CPT billing codes  (confidence level + evidence timestamp)
        ├── Documentation gaps          (missing dosages, unconfirmed education, etc.)
        └── Flagged statements          (safety warnings, incomplete orders, liability gaps)
```

---

## Key Design Decisions

### 1. Hexagonal Architecture (Ports and Adapters)

Every external dependency — AWS Chime, S3, DynamoDB, Transcribe, the Claude API, and the WebSocket transport — is injected via an interface token. `StreamingService` contains zero AWS SDK or Anthropic SDK imports. It only calls interfaces.

```
IChimeService                → ChimeService (prod)         / ChimeStubService (demo)
IChimeMediaPipelineService   → ChimeMediaPipelineService   / ChimeMediaPipelineStubService
IS3Service                   → S3Service                   / S3StubService
IDynamoDBService             → DynamoDBService             / DynamoDBStubService
ITranscribeService           → TranscribeService           / TranscribeStubService
IClinicalAnalysisService     → ClaudeAnalysisService       / ClaudeAnalysisStubService
IWebSocketSender             → WebSocketService            / (real in both modes)
```

The consequence of this design: `APP_MODE=demo` swaps all six production adapters for in-memory stubs at the module level. `StreamingService` doesn't change a single line. This is not just a testing convenience — it proves the architecture is real. If the service had AWS SDK calls embedded in it, you couldn't do this.

### 2. DynamoDB for Call History, Not PostgreSQL

The rest of the platform uses PostgreSQL (via Prisma) for relational data — users, providers, patients, appointments, organizations. Call history is deliberately different.

Call history is a high-write, low-read event log. Every time a provider initiates a call, a row is written. Reads only happen when a patient fetches their incoming call list, always scoped to one patient. There are no joins. The access pattern maps directly to DynamoDB:

| Concern | Decision |
|---|---|
| Write throughput | DynamoDB: O(1) append, no row-level locking |
| Primary read pattern | Partition key `accountId` + sort key `meetingId` |
| Per-patient queries | GSI on `recipientId` → O(1) per-patient lookup at any scale |
| Schema evolution | Added `audioCall`, `activeForPatient` flags without migrations |
| Soft deletes | `activeForPatient = false` — records retained for audit, filtered in GSI query |

A PostgreSQL table would work but DynamoDB gives the right cost curve for append-heavy event storage. This is the same reasoning behind how Kixie likely stores call event logs vs. CRM records — different data shapes require different engines.

### 3. Two S3 Buckets (IAM Boundary)

HealthScribe cannot write to an arbitrary bucket — it writes to whatever bucket is configured for the service in your AWS account. Giving the application read access to that same bucket would mean any credential compromise affecting the app could also read raw HealthScribe output (including all patient audio).

Instead:
- `healthscribe-bucket`: HealthScribe writes here. The application has no read access.
- `attachments-bucket`: The application reads here. HealthScribe has no direct access.

A Lambda (`healthScribeTranscriptionFileMover`) is the controlled crossing point. It has read on `healthscribe-bucket` and write on `attachments-bucket`. It copies `transcript.json` and `summary.json` after each completed job. This keeps IAM permissions minimal on both sides and makes the application's read path completely predictable.

### 4. WebSocket TTL Queue (No Message Broker)

When a provider joins before the patient has opened the app, the `meetingJoined` event has nowhere to go. Rather than dropping it or requiring a message broker like Redis pub/sub, a per-recipient in-memory queue holds it for up to 5 minutes:

```
provider calls POST /meeting/join
    → StreamingWebsocketHandler.addMeetingToQueue(recipientId, meetingData)
        if recipient socket is connected → send immediately
        else → store in Map<recipientId, { data, expiresAt }>

patient opens app → WebSocket connects with ?accountId=recipientId
    → onConnection fires → flushQueue(recipientId) → sends meetingJoined → clears entry

TTL sweep (every 30s) → removes entries older than 5 minutes
```

This eliminates the race condition between "provider joined" and "patient connected" without introducing a broker. One Map, one interval, no infrastructure dependency.

**Known limit**: The queue doesn't survive process restarts and doesn't work across multiple pods. At scale, this becomes a Redis `SETEX` + pub/sub pattern — a well-understood one-service swap, not an architectural rewrite.

### 5. Claude API for Billing Code Extraction

The HealthScribe output is a structured clinical document where every AI-generated statement links back to the exact transcript segment (and timestamp) that supports it. This makes it ideal input for downstream automation.

The Claude layer (`IClinicalAnalysisService`) takes `ClinicalDocument + Transcript` and returns:
- **ICD-10 codes** for diagnoses (primary + secondary), with confidence levels
- **CPT codes** for procedures ordered during the visit
- **Documentation gaps** that could cause claim denial (missing dosage, undocumented patient education)
- **Flagged statements** requiring provider review before submission (safety warnings, incomplete prescription orders)

`claude-haiku-4-5-20251001` is used rather than Sonnet or Opus. Each visit generates ~2-4KB of input — this is schema-constrained extraction, not open-ended reasoning. Haiku handles it reliably at a fraction of the cost, which matters at the volume of a multi-provider clinical practice.

The system prompt instructs Claude to return **only a JSON object** with a defined schema. The service strips any accidental markdown code fences before parsing, making the pipeline resilient to minor prompt drift.

---

## Running It

### Demo Mode (No Credentials Required)

```bash
cp .env.example .env   # APP_MODE=demo is already the default
npm install
npm run start:dev
```

All AWS services and the Claude API are backed by in-memory stubs. The full 6-step pipeline runs end-to-end — including billing code extraction — with realistic fixture data from a pre-loaded OB/GYN prenatal visit.

Server: `http://localhost:3000`
Swagger: `http://localhost:3000/docs`
WebSocket: `ws://localhost:3000?accountId=<id>`

### Production Mode

```bash
cp .env.example .env
# Set APP_MODE=dev (or prod)
# Fill in AWS credentials, bucket names, and ANTHROPIC_API_KEY
npm install && npm run build && node dist/main
```

---

## Running Tests

```bash
npm test
```

**3 test suites, 34 tests — all pass without AWS or Anthropic credentials.**

| Suite | What it covers |
|---|---|
| `StreamingService` | Join meeting (new + existing), media capture orchestration, HealthScribe file parsing, call history sorting, billing code analysis |
| `StreamingController` | All 14 endpoints — correct HTTP status codes (201 for new meeting, 200 for existing), response shapes |
| `CallHistoryDynamoRepository` | DynamoDB query patterns, GSI usage, conditional updates, soft deletes |

All mocks operate at the interface boundary — not a single test imports an AWS SDK client or the Anthropic SDK directly. This is the strongest evidence the hexagonal architecture is real, not cosmetic.

---

## End-to-End API Flow

```bash
# 1. Provider joins — creates Chime meeting + attendee, queues WebSocket notification for patient
POST /meeting/join
{
  "title": "Appointment - Dr. Martinez",
  "senderId": 101,
  "senderName": "Dr. Martinez",
  "recipientId": 202,
  "audioOnly": false
}
# → 201 Created: { meeting: { MeetingId, MeetingArn }, attendee: { JoinToken }, ... }

# 2. Start recording — creates media capture and concatenation pipelines
POST /meeting/mediacapture/start
{
  "meetingArn": "<MeetingArn from step 1>",
  "meetingId": "<MeetingId from step 1>",
  "patientId": 202
}
# → 200 OK: { mediaPipeline: { MediaPipelineArn }, concatenation: { ... } }

# 3. Call ends — submit audio to HealthScribe
POST /meeting/healthscribe/start
{
  "meetingId": "<MeetingId>",
  "mediaPipelineId": "<MediaPipelineArn from step 2>",
  "patientId": 202
}
# → 200 OK: { MedicalScribeJobStatus: "IN_PROGRESS", ... }

# 4. Poll job status
GET /meeting/healthscribe/job/<meetingId>?patientId=202
# → 200 OK: { MedicalScribeJobStatus: "COMPLETED", ... }

# 5. Retrieve structured clinical document
GET /meeting/healthscribe/<meetingId>?patientId=202
# → 200 OK:
# {
#   "Transcript": [
#     { "time": "0:12", "speaker": "Patient", "text": "I have been having lower back pain..." },
#     { "time": "1:20", "speaker": "Clinician", "text": "At thirty-two weeks that is very common..." }
#   ],
#   "ClinicalDocument": [
#     {
#       "SectionName": "PLAN",
#       "Summaries": [{
#         "summary": "Prescribe low-dose magnesium supplement. Follow up in 2 weeks.",
#         "linkedSegments": [{ "content": "At thirty-two weeks...", "time": "1:20" }]
#       }]
#     }
#   ],
#   "Audio": "https://s3-presigned-url.../audio.mp4?X-Amz-Expires=3600"
# }

# 6. Run Claude analysis — billing codes and documentation gaps
GET /meeting/healthscribe/analyze/<meetingId>?patientId=202
# → 200 OK:
# {
#   "BillingCodes": [
#     { "code": "99214", "type": "CPT", "description": "Office visit, moderate complexity", "confidence": "high" },
#     { "code": "Z34.32", "type": "ICD-10", "description": "Supervision of normal pregnancy, third trimester", "evidenceTime": "1:20" },
#     { "code": "O12.03", "type": "ICD-10", "description": "Gestational edema, third trimester", "evidenceTime": "0:12" }
#   ],
#   "DocumentationGaps": [
#     "Magnesium supplement dosage and frequency not specified",
#     "Patient education provided but understanding not documented"
#   ],
#   "FlaggedStatements": [
#     { "statement": "Watch for sudden severe headache...", "time": "2:17", "severity": "warning",
#       "flag": "Preeclampsia warning signs communicated — ensure written instructions documented" }
#   ]
# }
```

---

## Project Structure

```
src/
├── main.ts                          # Bootstrap: ValidationPipe, WebSocket init, Swagger
├── app.module.ts                    # Root module — swaps AWS/Claude modules based on APP_MODE
├── config/configuration.ts          # Typed config: app, aws, claude keys
├── auth/api-key.guard.ts            # Simple guard: open if no key set, header check if set
│
├── infra/
│   ├── aws/
│   │   ├── chime/                   # IChimeService + IChimeMediaPipelineService
│   │   ├── transcribe/              # ITranscribeService (HealthScribe)
│   │   ├── s3/                      # IS3Service
│   │   ├── dynamodb/                # IDynamoDBService
│   │   ├── aws.module.ts            # Production AWS adapters
│   │   └── stubs/                   # In-memory stubs for all five interfaces
│   │       └── aws-stub.module.ts   # Drop-in for AwsModule in demo mode
│   │
│   ├── claude/
│   │   ├── interfaces/              # IClinicalAnalysisService, typed result shapes
│   │   ├── claude-analysis.service.ts  # Real Anthropic SDK implementation
│   │   ├── claude.module.ts
│   │   └── stubs/                   # Pre-baked OB/GYN billing codes for demo mode
│   │
│   └── websocket/
│       ├── websocket.service.ts     # Native ws library, ping/pong heartbeat
│       └── websocket.module.ts
│
└── modules/communication/
    ├── appointment/
    │   ├── appointment-stub.service.ts  # No-op stub — avoids needing a patient DB
    │   └── appointment-stub.module.ts
    │
    └── streaming/
        ├── streaming.service.ts         # Core pipeline orchestration — no SDK imports
        ├── streaming.controller.ts      # 14 REST endpoints
        ├── dto/                         # Request/response DTOs with Swagger examples
        ├── interfaces/                  # IStreamingService
        ├── controllers/
        │   └── streaming-websocket.handler.ts  # TTL queue for meetingJoined events
        ├── repositories/
        │   ├── call-history-dynamo.repository.ts     # DynamoDB call history
        │   └── call-history-dynamo.repository.spec.ts
        ├── streaming.service.spec.ts
        └── streaming.controller.spec.ts
```

---

## What's Next

**Provider review dashboard**
The Claude output is fully typed — every billing code has a confidence level and a linked transcript timestamp. The natural UI is a review screen where the provider confirms or rejects each code with one click before the claim goes to the clearinghouse.

**Webhook-driven pipeline completion**
Currently the client polls for HealthScribe job completion. The Lambda that moves files could fire a webhook directly, which pushes to the patient's WebSocket — eliminating polling entirely.

**Multi-visit pattern detection**
Across visits, Claude can identify recurring undocumented conditions, flag patients with escalating risk profiles, and surface those at the start of the next appointment. One additional DynamoDB table away from the current architecture.

**The Kixie parallel**
Kixie takes a sales call and automatically surfaces follow-up actions — next steps, CRM updates, coaching flags. This pipeline does the same thing one layer down the stack in a clinical context: call audio → structured document → automated billing and documentation review. Same pattern, different domain. The architecture is already built to support the extension without a rewrite.
