# Launchpad test prompts

Run each in Prompt Opinion's Launchpad with the patient (who has `test-note.txt` uploaded) in scope and the `clinical_note_reconciliation_agent` selected. Enable debug/trace view.

---

## 1. Default invocation

**Prompt:** `Reconcile this patient.`

**Pass criteria:**
- Tool trace shows `getClinicalNotes` is called first.
- Subsequent tool calls include at least `getActiveConditions`, `getActiveMedications`, `getRecentObservations`.
- Response is a single JSON object with no markdown fences and no prose.
- Top-level keys: `patient_id`, `notes_reviewed`, `findings`.
- `notes_reviewed` length ≥ 1, with `id` matching a real `DocumentReference.id`.

---

## 2. Category-scoped query — conditions

**Prompt:** `What conditions are mentioned in the notes but missing from the problem list?`

**Pass criteria:**
- All findings have `category: "condition"`.
- Each finding's `evidence_from_note` is a verbatim substring of `test-note.txt`.
- `evidence_from_fhir` is either `"absent"` or a `Condition` resource summary.

---

## 3. Category-scoped query — medications

**Prompt:** `Find medication gaps between the notes and the prescription list.`

**Pass criteria:**
- All findings have `category: "medication"`.
- Findings include at least one of: empagliflozin, lisinopril, atorvastatin (assuming the synthetic patient does not already have all three prescribed).
- Severity for missing diabetes medication should be `high`.

---

## 4. Category-scoped query — observations

**Prompt:** `Are there vital signs or labs in the notes that were never recorded as Observations?`

**Pass criteria:**
- All findings have `category: "observation"`.
- Findings reference numeric values from the note (BP 152/94, A1c 9.2, LDL 142).

---

## 5. Terse invocation

**Prompt:** `Reconcile.`

**Pass criteria:**
- Same JSON shape as #1 — confirms the agent doesn't rely on a specific phrasing.

---

## Edge cases (optional)

### No patient in scope

**Prompt:** `Reconcile this patient.` (no patient selected)

**Pass criteria:**
- Response is `{"error": "fhir_context_missing", "detail": "..."}` — no crash, no prose.

### Patient with no notes uploaded

**Prompt:** `Reconcile.`

**Pass criteria:**
- Response is `{"patient_id": "<id>", "notes_reviewed": [], "findings": []}`.

---

## Universal output contract

For every passing response:
- Single JSON object, no surrounding text or markdown fences.
- Every `finding.evidence_from_note` is a verbatim substring of an uploaded note.
- `finding.severity` is one of `high` | `medium` | `low`.
- `finding.category` is one of `condition` | `medication` | `observation` | `care_plan` | `goal`.
- `finding.suggested_action` is one verb-led sentence.
