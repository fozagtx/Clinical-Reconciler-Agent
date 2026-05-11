/**
 * Pre-flight environment check.
 *
 * Run before `npm run dev` to validate .env in one shot instead of discovering
 * problems one at a time when the server boots.
 *
 *   npm run check
 *
 * Exits 0 if everything required is set and valid, 1 otherwise.
 */

import 'dotenv/config';

type Status = 'ok' | 'warn' | 'fail';

interface CheckResult {
    name: string;
    status: Status;
    message: string;
}

const checks: CheckResult[] = [];

function record(name: string, status: Status, message: string): void {
    checks.push({ name, status, message });
}

function isHttpUrl(value: string): boolean {
    try {
        const u = new URL(value);
        return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
        return false;
    }
}

// ── GOOGLE_API_KEY (or GOOGLE_GENAI_API_KEY) ──────────────────────────────────
const googleKey = process.env['GOOGLE_API_KEY'] ?? process.env['GOOGLE_GENAI_API_KEY'];
if (!googleKey) {
    record('GOOGLE_API_KEY', 'fail', 'unset — get a free key at https://aistudio.google.com/app/apikey');
} else if (googleKey.length < 20) {
    record('GOOGLE_API_KEY', 'fail', `looks too short (${googleKey.length} chars) — verify the value from AI Studio`);
} else {
    record('GOOGLE_API_KEY', 'ok', `set (${googleKey.length} chars)`);
}

// ── API_KEY_PRIMARY ───────────────────────────────────────────────────────────
const apiKey = process.env['API_KEY_PRIMARY'];
if (!apiKey) {
    record('API_KEY_PRIMARY', 'fail', 'unset — generate one with: openssl rand -hex 32');
} else if (apiKey.length < 16) {
    record('API_KEY_PRIMARY', 'fail', `only ${apiKey.length} chars — minimum 16 required`);
} else {
    record('API_KEY_PRIMARY', 'ok', `set (${apiKey.length} chars)`);
}

// ── API_KEY_SECONDARY (optional) ──────────────────────────────────────────────
const apiKey2 = process.env['API_KEY_SECONDARY'];
if (apiKey2 && apiKey2.length < 16) {
    record('API_KEY_SECONDARY', 'warn', `set but only ${apiKey2.length} chars — will be ignored by middleware (min 16)`);
} else if (apiKey2) {
    record('API_KEY_SECONDARY', 'ok', `set (${apiKey2.length} chars) — optional rotation key`);
}

// ── HEALTHCARE_AGENT_URL ──────────────────────────────────────────────────────
const url = process.env['HEALTHCARE_AGENT_URL'];
if (!url) {
    record('HEALTHCARE_AGENT_URL', 'fail', 'unset — must be a public HTTPS URL (ngrok) before submission');
} else if (!isHttpUrl(url)) {
    record('HEALTHCARE_AGENT_URL', 'fail', `not a valid http(s) URL: ${url}`);
} else if (url.includes('localhost') || url.includes('127.0.0.1')) {
    record('HEALTHCARE_AGENT_URL', 'warn', `points at localhost — fine for local dev, but Prompt Opinion cannot reach it`);
} else if (!url.startsWith('https://')) {
    record('HEALTHCARE_AGENT_URL', 'warn', 'is HTTP — Prompt Opinion may require HTTPS');
} else {
    record('HEALTHCARE_AGENT_URL', 'ok', url);
}

// ── FHIR_EXTENSION_URI ────────────────────────────────────────────────────────
const fhirExt = process.env['FHIR_EXTENSION_URI'];
if (!fhirExt) {
    record('FHIR_EXTENSION_URI', 'fail', 'unset — confirm the value for your Prompt Opinion workspace (Discord)');
} else if (!isHttpUrl(fhirExt)) {
    record('FHIR_EXTENSION_URI', 'fail', `not a valid http(s) URL: ${fhirExt}`);
} else if (fhirExt.includes('your-workspace') || fhirExt.includes('localhost:5139')) {
    record('FHIR_EXTENSION_URI', 'fail', 'still the .env.example placeholder — replace with your workspace value');
} else {
    record('FHIR_EXTENSION_URI', 'ok', fhirExt);
}

// ── Reporting ─────────────────────────────────────────────────────────────────
const symbol: Record<Status, string> = { ok: '✓', warn: '!', fail: '✗' };
const pad = Math.max(...checks.map((c) => c.name.length));

console.log('');
console.log('  env check  '.padEnd(pad + 4, '─'));
for (const c of checks) {
    console.log(`  ${symbol[c.status]} ${c.name.padEnd(pad)}  ${c.message}`);
}

const failed = checks.filter((c) => c.status === 'fail').length;
const warned = checks.filter((c) => c.status === 'warn').length;

console.log('');
if (failed > 0) {
    console.log(`  ${failed} failure(s), ${warned} warning(s). Fix and re-run.`);
    process.exit(1);
} else if (warned > 0) {
    console.log(`  ok with ${warned} warning(s).`);
} else {
    console.log('  all checks passed.');
}
