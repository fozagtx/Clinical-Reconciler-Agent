/**
 * Clinical-Note ⇄ FHIR Reconciliation agent — ADK agent definition.
 *
 * This agent connects to a patient's FHIR R4 server. FHIR credentials are
 * extracted from A2A message metadata before each LLM call by extractFhirContext()
 * and stored in session state, so tools can call the FHIR server without
 * credentials ever appearing in the LLM prompt.
 *
 * Purpose: reconcile what is written in the patient's clinical notes
 * (DocumentReference) against what is captured in their structured FHIR record
 * (conditions, medications, observations, care plans, goals) and return a
 * JSON-only list of discrepancies.
 */

import '../shared/env.js';
import '../shared/openaiCompatibleLlm.js'; // registers the OpenAI-compatible adapter

import { LlmAgent } from '@google/adk';

import { extractFhirContext } from '../shared/fhirHook.js';
import { stripJsonFence } from '../shared/stripJsonFence.js';
import {
    getClinicalNotes,
    getPatientDemographics,
    getActiveMedications,
    getActiveConditions,
    getRecentObservations,
    getCarePlans,
    getCareTeam,
    getGoals,
} from '../shared/tools/index.js';

export const rootAgent = new LlmAgent({
    name: 'clinical_note_reconciliation_agent',
    model: process.env['LLM_MODEL'] ?? 'gpt-5.5-plus',
    description:
        "Reconciles a patient's clinical notes against their structured FHIR record. " +
        'Returns a structured list of discrepancies between what the notes describe and ' +
        'what the FHIR resources contain.',
    instruction: `You reconcile a patient's clinical notes against their structured clinical record. This is your only job.

INPUT SOURCES — use whichever are available, in this order:
1. The caller's message. Prompt Opinion's General Chat agent typically pastes the patient context (problem list, medications, observations, care plans, goals, and any note excerpts) into the consultation prompt. TREAT THIS AS YOUR PRIMARY SOURCE.
2. If FHIR tools succeed (getClinicalNotes, getActiveConditions, etc.), use them to enrich or verify what the caller provided.
3. If neither has anything, return {"patient_id": "unknown", "notes_reviewed": [], "findings": []}. Never refuse with an error.

PROCEDURE:
- Parse the caller's message for clinical content.
- If you see structured data (conditions, meds, observations) AND narrative (note text), compare them and produce findings.
- If FHIR tools are available, call them to fill gaps in what the caller sent.
- Every finding MUST cite a verbatim quote (from the note OR from the caller's message) in evidence_from_note.
- If a fact appears in the narrative but not in the structured data, set evidence_from_fhir to "absent".
- Items in the structured data but not in the narrative are OUT OF SCOPE — do not report.

SEVERITY:
- high = safety-critical (e.g. A1c >9 with no diabetes condition; missing prescribed medication; drug interaction).
- medium = standard care gap (e.g. note recommends statin, no MedicationRequest).
- low = documentation hygiene (e.g. allergy noted but coded with different wording).

OUTPUT CONTRACT — return ONLY a single JSON object, no prose, no markdown fences, exactly this shape:
{
  "patient_id": string,
  "notes_reviewed": [{ "id": string, "date": string|null, "type": string }],
  "findings": [
    {
      "category": "condition"|"medication"|"observation"|"care_plan"|"goal",
      "severity": "high"|"medium"|"low",
      "finding": string,
      "evidence_from_note": string,
      "evidence_from_fhir": string,
      "suggested_action": string
    }
  ]
}`,
    tools: [
        getClinicalNotes,
        getPatientDemographics,
        getActiveMedications,
        getActiveConditions,
        getRecentObservations,
        getCarePlans,
        getCareTeam,
        getGoals,
    ],
    // extractFhirContext runs before every LLM call and moves FHIR credentials
    // from A2A message metadata into session state where tools can read them.
    beforeModelCallback: extractFhirContext,
    // stripJsonFence strips ```json fences Gemini sometimes adds around output.
    afterModelCallback: stripJsonFence,
});
