/**
 * Clinical-Note ⇄ FHIR Reconciliation agent — server entry point.
 *
 * Starts an Express server that implements the full A2A protocol:
 *
 *   GET  /.well-known/agent-card.json   Public — always open  ← KEY ENDPOINT
 *   POST /                              A2A JSON-RPC (requires X-API-Key)
 *
 * Run:
 *   npm run dev:healthcare
 *   # → Server live at http://localhost:8001
 *   # → Agent card: GET http://localhost:8001/.well-known/agent-card.json
 */

import 'dotenv/config';

import { createA2aApp } from '../shared/appFactory.js';
import { rootAgent } from './agent.js';

const PORT = Number(process.env['PORT'] ?? 8001);

const URL = process.env['HEALTHCARE_AGENT_URL'];
if (!URL) {
    throw new Error(
        'HEALTHCARE_AGENT_URL is not set. For local dev use http://localhost:8001. ' +
        'For Prompt Opinion submission use your public ngrok HTTPS URL, then restart.',
    );
}

const FHIR_EXTENSION = process.env['FHIR_EXTENSION_URI'];
if (!FHIR_EXTENSION) {
    throw new Error(
        'FHIR_EXTENSION_URI is not set. This is the metadata key Prompt Opinion uses to send ' +
        'FHIR credentials in A2A message metadata. Confirm the correct value for your workspace ' +
        'with Prompt Opinion support / Discord, then set it in .env.',
    );
}

if (URL.includes('localhost') || URL.includes('127.0.0.1')) {
    console.warn(
        'WARNING: HEALTHCARE_AGENT_URL points at localhost. ' +
        'Prompt Opinion cannot reach this. Set the public ngrok URL before connecting in the workspace.',
    );
}

const app = createA2aApp({
    agent: rootAgent,
    name: 'clinical_note_reconciliation_agent',
    description: (
        "Reconciles a patient's clinical notes against their structured FHIR record " +
        'and returns a JSON list of discrepancies.'
    ),
    url: URL,
    version: '1.0.0',
    fhirExtensionUri: FHIR_EXTENSION,
    // Toggle via REQUIRE_API_KEY env var. Prompt Opinion's connection UI
    // doesn't currently surface a key field, so default to false for
    // Connectathon testing. Re-enable before any non-ngrok deployment.
    requireApiKey: process.env['REQUIRE_API_KEY'] === 'true',
    skills: [{
        id: 'reconcile_notes',
        name: 'Reconcile clinical notes with the FHIR record',
        description:
            "Compares a patient's free-text clinical notes (FHIR DocumentReference) against " +
            "their structured FHIR record (Conditions, MedicationRequests, Observations, " +
            "CarePlans, Goals). Requires a patient in context. Returns a single JSON object " +
            "listing every discrepancy with a verbatim note quote, the FHIR evidence (or " +
            '"absent"), a severity (high/medium/low), and a suggested action.',
        tags: [
            'fhir',
            'clinical-notes',
            'reconciliation',
            'care-gap',
            'documentation',
            'chart-review',
            'gap-analysis',
        ],
        examples: [
            'Reconcile this patient.',
            'What conditions are mentioned in the notes but missing from the problem list?',
            'Find medication gaps between the notes and the prescription list.',
            'Are there vital signs or labs in the notes that were never recorded as Observations?',
            'List documentation gaps for this patient.',
        ],
        inputModes: ['text/plain'],
        outputModes: ['text/plain'],
    }],
});

app.listen(PORT, () => {
    console.info(`clinical_note_reconciliation_agent running on port ${PORT}`);
    console.info(`Agent card: GET http://localhost:${PORT}/.well-known/agent-card.json`);
    console.info(`A2A endpoint: POST http://localhost:${PORT}/  (X-API-Key required)`);
});
