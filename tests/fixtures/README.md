# Test fixtures for the reconciliation agent

Drop these into Prompt Opinion to validate the agent end-to-end after connecting it via A2A.

## Files

| File | Purpose |
|---|---|
| `test-note.txt` | A progress note seeded with intentional discrepancies vs. a typical structured FHIR record. Upload it as a clinical note on a synthetic patient. |
| `test-prompts.md` | Five Launchpad prompts that exercise different code paths, plus per-response checks. |

## How to use

1. In Prompt Opinion: import a synthetic patient (Patients → Import).
2. Open the patient → upload `test-note.txt` as a clinical note / document.
3. Launchpad → scope to that patient → select `clinical_note_reconciliation_agent`.
4. Run each prompt in `test-prompts.md` and verify per the checks listed.
5. Enable the debug/trace view to confirm `getClinicalNotes` fires first on every request.

## What the seeded note tests

| Discrepancy category | Note contains | What the agent should flag |
|---|---|---|
| Condition | Hyperlipidemia (newly identified) | Likely absent from problem list → `category: "condition"`, `severity: "medium"` |
| Medication | empagliflozin, lisinopril, atorvastatin | Likely missing `MedicationRequest` entries → `category: "medication"`, severity high/medium |
| Observation | BP 152/94, A1c 9.2%, LDL 142 | Likely no matching `Observation` resources for today's date → `category: "observation"` |
| Goal | A1c < 7.5, BP < 130/80 | Likely no `Goal` resources → `category: "goal"`, `severity: "low"` |

Severity assignments depend on what the synthetic patient's FHIR record actually contains. The agent's output is the source of truth — these are expectations, not guarantees.
