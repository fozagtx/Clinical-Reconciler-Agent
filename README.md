# Clinical-Note ⇄ FHIR Reconciliation Agent

External A2A agent for the **Prompt Opinion Agent Assemble Connectathon** — Track 3.

Built on Google ADK + A2A protocol in TypeScript. Runs on Node.js.

---

## What it does

Given a patient in context, the agent:

1. Fetches the patient's clinical notes from FHIR (`DocumentReference` resources).
2. Calls structured FHIR tools (demographics, medications, conditions, observations, care plans, care team, goals).
3. Returns a **JSON-only** response listing discrepancies between what the notes describe and what the structured FHIR record contains — each with a verbatim note quote, FHIR evidence (or `"absent"`), severity, and a suggested action.

The agent never speculates beyond the note text. Out-of-scope: data in FHIR that isn't mentioned in the notes.

### Output schema

```json
{
  "patient_id": "string",
  "notes_reviewed": [{ "id": "string", "date": "string|null", "type": "string" }],
  "findings": [
    {
      "category": "condition|medication|observation|care_plan|goal",
      "severity": "high|medium|low",
      "finding": "string",
      "evidence_from_note": "string",
      "evidence_from_fhir": "string",
      "suggested_action": "string"
    }
  ]
}
```

---

## Architecture

```
Prompt Opinion
     │  POST /  X-API-Key  A2A JSON-RPC
     │  (FHIR creds in message.metadata)
     ▼
┌──────────────────────────────────────────────────┐
│  shared/middleware.ts  apiKeyMiddleware           │
│  · validates X-API-Key (env-loaded, no defaults) │
└──────────────┬───────────────────────────────────┘
               │
               ▼
        healthcare_agent
               │
               ▼  beforeModelCallback (shared/fhirHook.ts)
               │  moves {fhirUrl, fhirToken, patientId}
               │  from A2A metadata → session state
               ▼
        getClinicalNotes  → DocumentReference
        getActiveConditions, getActiveMedications,
        getRecentObservations, getCarePlans,
        getCareTeam, getGoals, getPatientDemographics
               │
               ▼
        FHIR R4 server
```

**Security:** FHIR credentials travel in A2A message metadata, intercepted before the LLM is called, and stored in session state. They never appear in the prompt.

---

## File layout

```
healthcare_agent/
  agent.ts            ADK LlmAgent — instruction + tools + FHIR hook
  server.ts           Express + A2A entry point on port 8001
shared/
  appFactory.ts       createA2aApp() — builds the A2A Express app
  middleware.ts       X-API-Key enforcement (refuses to start without a key)
  fhirHook.ts         extracts FHIR creds from A2A metadata → session state
  env.ts              dotenv + GOOGLE_API_KEY → GOOGLE_GENAI_API_KEY alias
  tools/
    fhir.ts           All FHIR R4 tools (incl. getClinicalNotes)
    index.ts          Barrel
```

---

## Quick start

```bash
node --version           # ≥ 20
npm install
cp .env.example .env     # then fill required values — see SUBMISSION.md §3
npm run dev              # starts on http://localhost:8001
```

Sanity check:

```bash
curl http://localhost:8001/.well-known/agent-card.json
```

---

## Submitting to the Connectathon

See **[SUBMISSION.md](SUBMISSION.md)** for the full submission flow: ngrok, FHIR extension URI, Prompt Opinion connection, test patient, and the **publish** step required before judging.

---

## Conventions

- TypeScript strict, ESM, `.js` extensions in imports (Node ESM requirement).
- Tools are `FunctionTool` from `@google/adk` with Zod schemas.
- Tool outputs are plain objects — the model formats them into the final JSON response per the agent instruction.
