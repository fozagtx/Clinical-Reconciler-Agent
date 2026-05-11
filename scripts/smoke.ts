/**
 * Local smoke test — verifies the agent's HTTP surface end-to-end without
 * needing Prompt Opinion or a real FHIR server.
 *
 * Pre-req: `npm run dev` is running in another terminal.
 *
 * Tests:
 *   1. GET /.well-known/agent-card.json   → 200, name matches
 *   2. POST /  (no key)                   → 401
 *   3. POST /  (wrong key)                → 403
 *   4. POST /  (valid key, no FHIR ctx)   → 200, JSON-RPC response present
 *
 * Test 4 hits the Gemini API (consumes a small amount of free-tier quota).
 * It does NOT verify reconciliation — that requires a FHIR server. It verifies
 * that the LLM responded and the agent gracefully handles missing FHIR context.
 *
 * Run:  npm run smoke
 */

import 'dotenv/config';
import { randomUUID } from 'node:crypto';

const BASE = process.env['SMOKE_BASE_URL'] ?? process.env['HEALTHCARE_AGENT_URL'] ?? 'http://localhost:8001';
const KEY = process.env['API_KEY_PRIMARY'];

if (!KEY) {
    console.error('API_KEY_PRIMARY is not set. Run `npm run check` first.');
    process.exit(1);
}

let failures = 0;

function pass(name: string, detail = ''): void {
    console.log(`  ✓ ${name}${detail ? '  ' + detail : ''}`);
}

function fail(name: string, detail: string): void {
    failures += 1;
    console.log(`  ✗ ${name}  ${detail}`);
}

async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
    const start = Date.now();
    const value = await fn();
    return [value, Date.now() - start];
}

console.log('');
console.log(`  smoke test  base=${BASE}`);
console.log('  ──────────');

// ── 1. agent card is public ───────────────────────────────────────────────────
try {
    const [res, ms] = await timed(() => fetch(`${BASE}/.well-known/agent-card.json`));
    if (res.status !== 200) {
        fail('agent card', `status ${res.status}`);
    } else {
        const card = await res.json() as Record<string, unknown>;
        if (card['name'] !== 'clinical_note_reconciliation_agent') {
            fail('agent card name', `got "${card['name']}"`);
        } else {
            pass('agent card', `200 in ${ms}ms — name ok, url=${card['url']}`);
        }
    }
} catch (err) {
    fail('agent card', `network error: ${String(err)} — is the server running? (npm run dev)`);
    console.log('');
    process.exit(1);
}

// ── 2. POST / without key → 401 ───────────────────────────────────────────────
{
    const res = await fetch(`${BASE}/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
    });
    if (res.status === 401) pass('POST / no key', '→ 401');
    else fail('POST / no key', `expected 401, got ${res.status}`);
}

// ── 3. POST / with wrong key → 403 ────────────────────────────────────────────
{
    const res = await fetch(`${BASE}/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': 'definitely-wrong-key' },
        body: '{}',
    });
    if (res.status === 403) pass('POST / wrong key', '→ 403');
    else fail('POST / wrong key', `expected 403, got ${res.status}`);
}

// ── 4. POST / with valid key, full A2A JSON-RPC, no FHIR context ──────────────
{
    const payload = {
        jsonrpc: '2.0',
        id: 1,
        method: 'message/send',
        params: {
            message: {
                messageId: randomUUID(),
                role: 'user',
                parts: [{ kind: 'text', text: 'Reconcile this patient.' }],
            },
        },
    };

    try {
        const [res, ms] = await timed(() => fetch(`${BASE}/`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': KEY },
            body: JSON.stringify(payload),
        }));

        if (res.status !== 200) {
            fail('POST / valid A2A', `status ${res.status}`);
        } else {
            const body = await res.json() as Record<string, unknown>;
            if (body['error']) {
                fail('POST / valid A2A', `JSON-RPC error: ${JSON.stringify(body['error'])}`);
            } else if (!body['result']) {
                fail('POST / valid A2A', `no result field: ${JSON.stringify(body).slice(0, 200)}`);
            } else {
                pass('POST / valid A2A', `→ 200 in ${ms}ms (LLM responded)`);
                const result = body['result'] as Record<string, unknown>;
                const parts = (result['parts'] as Array<Record<string, unknown>> | undefined) ?? [];
                const text = parts.map((p) => p['text']).filter(Boolean).join('').slice(0, 200);
                if (text) console.log(`    sample: ${text}${text.length >= 200 ? '…' : ''}`);
            }
        }
    } catch (err) {
        fail('POST / valid A2A', `error: ${String(err)}`);
    }
}

// ── Summary ───────────────────────────────────────────────────────────────────
console.log('');
if (failures === 0) {
    console.log('  all smoke checks passed. plumbing is wired correctly.');
    console.log('  NOTE: full reconciliation behavior requires a FHIR server — test via Prompt Opinion after ngrok.');
    process.exit(0);
} else {
    console.log(`  ${failures} failure(s).`);
    process.exit(1);
}
