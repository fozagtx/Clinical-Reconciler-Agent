# Agent Assemble Connectathon — Track 3 Submission

## 1. Overview

This repo submits a **Clinical-Note ⇄ FHIR Reconciliation Agent** as a Track 3 entry (external A2A agent) for the Prompt Opinion Agent Assemble Connectathon. Built on Google ADK (TypeScript), the agent connects to a patient's FHIR R4 record over A2A, reads `DocumentReference` clinical notes, cross-checks them against structured FHIR resources, and returns a JSON report of discrepancies. See `README.md` for full architecture.

## 2. What the agent does

- Fetches clinical notes for the patient in context via `DocumentReference`
- Calls structured FHIR tools: demographics, active medications, active conditions, recent observations, care plans, care team, goals
- Compares note content against structured data and emits a finding for every mismatch (missing med, condition not coded, stale vital, etc.)
- Tags each finding with severity, cites the note passage, cites the FHIR evidence, and proposes a remediation action

Output schema:

```json
{
  "patient_id": "string",
  "notes_reviewed": ["DocumentReference/id", "..."],
  "findings": [
    {
      "category": "medication | condition | observation | care_plan | care_team | goal | demographics",
      "severity": "low | medium | high",
      "finding": "short human-readable description of the discrepancy",
      "evidence_from_note": "quoted snippet + DocumentReference id",
      "evidence_from_fhir": "resource type, id, and the relevant field values",
      "suggested_action": "what a clinician should do to reconcile"
    }
  ]
}
```

## 3. Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the env template and fill in your Google AI Studio key (free, https://aistudio.google.com/app/apikey):

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set `GOOGLE_API_KEY`.

3. Choose values for `API_KEY_PRIMARY` (and optionally `API_KEY_SECONDARY`) in `.env`. Prompt Opinion will send one of these as the `X-API-Key` header on every A2A request.

4. Start the agent (listens on port 8001):

   ```bash
   npm run dev:healthcare
   ```

5. Verify the agent card:

   ```bash
   curl http://localhost:8001/.well-known/agent-card.json
   ```

   You should get a JSON document describing the agent and its skills.

## 4. Expose publicly with ngrok

Prompt Opinion needs to reach the agent from the public internet, so the agent card must advertise a public HTTPS URL.

1. Install ngrok if needed:

   ```bash
   brew install ngrok
   ```

2. Start a tunnel to port 8001 and copy the `https://...ngrok-free.app` URL it prints:

   ```bash
   ngrok http 8001
   ```

3. In `.env`, set:

   ```bash
   HEALTHCARE_AGENT_URL=https://<your-ngrok-url>
   ```

4. **Restart** the agent so the new URL is baked into the agent card at boot:

   ```bash
   npm run dev:healthcare
   ```

   The `url` field in the agent card is read once at startup — if you skip the restart, Prompt Opinion will keep dialing `localhost:8001` and fail.

5. Sanity check the public card:

   ```bash
   curl https://<your-ngrok-url>/.well-known/agent-card.json
   ```

   The `url` field in the response must be the ngrok URL.

## 5. FHIR extension URI

The agent reads FHIR credentials from A2A message metadata under the key set by `FHIR_EXTENSION_URI` in `.env`. This URI must match the value the Prompt Opinion workspace uses when it injects FHIR context — the default in `.env.example` is a placeholder. Confirm the correct URI from your workspace settings (or the Connectathon docs) before connecting, otherwise the agent will report "FHIR context must be provided in the request metadata" on every call.

## 6. Connect the agent in Prompt Opinion

1. Open `app.promptopinion.ai` and go to **Workspace Hub → Add connection → External agent (A2A)**.
2. Paste the ngrok base URL — A2A discovery handles the rest from the agent card.
3. Paste the API key. It must match `API_KEY_PRIMARY` (or `API_KEY_SECONDARY`) from `.env`.
4. Save the connection.

## 7. Set up a test patient

1. In the workspace, go to **Patients** and import a synthetic patient (or pick one from the pre-loaded list).
2. Open the patient and upload at least one clinical note as a document — ideally a progress note that mentions a medication, condition, or vital that is **not** present in the structured FHIR record, so reconciliation has something to find.

## 8. Test in the Launchpad

1. Open the **Launchpad** and set scope to **Patient → <your test patient>**.
2. Select the connected `clinical_note_reconciliation_agent`.
3. Send the prompt:

   ```text
   Reconcile.
   ```

4. Enable the debug / trace view. You should see `getClinicalNotes` fire first, followed by one or more structured-data tool calls (`getActiveMedications`, `getActiveConditions`, `getRecentObservations`, etc.).
5. The final response is the JSON findings document defined in section 2.

## 9. Publish for judging

The Connectathon quick-start requires the connection to be **published** from the workspace hub before judging starts — testing alone is not enough.

1. Go to **Workspace Hub → <your connection> → Publish**.
2. Confirm the connection is listed as published.

## 10. Submission checklist

- [ ] Agent runs locally on port 8001
- [ ] ngrok URL set in `HEALTHCARE_AGENT_URL` and the agent process restarted
- [ ] Agent card at the public URL returns that same public URL in its `url` field
- [ ] `API_KEY_PRIMARY` set in `.env` and shared with the Prompt Opinion connection config
- [ ] `FHIR_EXTENSION_URI` matches the value used by the Prompt Opinion workspace
- [ ] At least one test patient exists with at least one uploaded clinical note
- [ ] Tool-call trace verified in the Launchpad debug view
- [ ] Connection **published** in Workspace Hub
