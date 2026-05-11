/**
 * OpenAI-compatible LLM adapter for @google/adk.
 *
 * Talks to any HTTP endpoint that implements the OpenAI Chat Completions API
 * (path: POST /chat/completions). Configured via env:
 *
 *   OPENAI_BASE_URL   e.g. https://api.aisa.one/v1
 *   OPENAI_API_KEY    bearer token
 *   LLM_MODEL         model name passed through (e.g. gpt-5.5-plus)
 *
 * Register once at module load by importing for side effects:
 *   import './shared/openaiCompatibleLlm.js';
 *
 * Then in agent.ts set:
 *   model: process.env.LLM_MODEL ?? 'gpt-5.5-plus'
 *
 * Limitations:
 *   - Non-streaming only. connect() throws.
 *   - No multimodal (text + tool calls / responses only).
 *   - Tool-call IDs are synthesized; matching is by function name within a turn.
 */

import { BaseLlm, LLMRegistry } from '@google/adk';
import type { LlmRequest } from '@google/adk';
import type { LlmResponse } from '@google/adk';
import type { Content, FunctionCall, FunctionDeclaration, Part } from '@google/genai';

interface OpenAiToolCall {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
}

interface OpenAiMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content?: string | null;
    tool_calls?: OpenAiToolCall[];
    tool_call_id?: string;
    name?: string;
}

interface OpenAiTool {
    type: 'function';
    function: { name: string; description?: string; parameters?: unknown };
}

function partText(parts: Part[] | undefined): string {
    return (parts ?? []).map((p) => p.text ?? '').join('');
}

function contentToMessages(contents: Content[], systemText: string): OpenAiMessage[] {
    const msgs: OpenAiMessage[] = [];
    if (systemText) msgs.push({ role: 'system', content: systemText });

    let callCounter = 0;
    let pendingToolCalls: Array<{ id: string; name: string }> = [];

    for (const c of contents) {
        const parts = c.parts ?? [];
        const role = c.role;
        const fnCalls = parts.filter((p) => p.functionCall);
        const fnResponses = parts.filter((p) => p.functionResponse);
        const textParts = parts.filter((p) => typeof p.text === 'string');

        if (role === 'model') {
            if (fnCalls.length > 0) {
                const tool_calls: OpenAiToolCall[] = fnCalls.map((p) => {
                    const fc = p.functionCall as FunctionCall;
                    const id = `call_${++callCounter}`;
                    pendingToolCalls.push({ id, name: fc.name ?? '' });
                    return {
                        id,
                        type: 'function',
                        function: {
                            name: fc.name ?? '',
                            arguments: JSON.stringify(fc.args ?? {}),
                        },
                    };
                });
                const textContent = partText(textParts);
                msgs.push({
                    role: 'assistant',
                    content: textContent || null,
                    tool_calls,
                });
            } else if (textParts.length > 0) {
                msgs.push({ role: 'assistant', content: partText(textParts) });
            }
            continue;
        }

        // user / function role
        if (fnResponses.length > 0) {
            for (const p of fnResponses) {
                const fr = p.functionResponse!;
                const matchIdx = pendingToolCalls.findIndex((t) => t.name === fr.name);
                const match = matchIdx >= 0 ? pendingToolCalls[matchIdx] : undefined;
                if (matchIdx >= 0) pendingToolCalls.splice(matchIdx, 1);
                msgs.push({
                    role: 'tool',
                    tool_call_id: match?.id ?? `call_${++callCounter}`,
                    content: JSON.stringify(fr.response ?? {}),
                });
            }
        }
        if (textParts.length > 0) {
            msgs.push({ role: 'user', content: partText(textParts) });
        }
    }

    return msgs;
}

/** Convert Google genai Schema (uppercase 'type', etc.) to standard JSON Schema. */
function geminiSchemaToJsonSchema(s: unknown): unknown {
    if (!s || typeof s !== 'object') return s;
    if (Array.isArray(s)) return s.map(geminiSchemaToJsonSchema);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
        if (k === 'type' && typeof v === 'string') {
            out['type'] = v.toLowerCase();
        } else if (k === 'properties' && v && typeof v === 'object') {
            const props: Record<string, unknown> = {};
            for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
                props[pk] = geminiSchemaToJsonSchema(pv);
            }
            out['properties'] = props;
        } else if (k === 'items') {
            out['items'] = geminiSchemaToJsonSchema(v);
        } else {
            out[k] = v;
        }
    }
    // OpenAI requires `type: 'object'` on the root for function parameters.
    if (!out['type'] && out['properties']) out['type'] = 'object';
    return out;
}

function toolsFromRequest(request: LlmRequest): OpenAiTool[] {
    const decls: FunctionDeclaration[] = [];
    for (const tool of Object.values(request.toolsDict ?? {})) {
        const decl = (tool as { _getDeclaration?: () => FunctionDeclaration | undefined })._getDeclaration?.();
        if (decl) decls.push(decl);
    }
    return decls.map((d) => {
        const params = d.parameters
            ? geminiSchemaToJsonSchema(d.parameters)
            : { type: 'object', properties: {} };
        return {
            type: 'function' as const,
            function: {
                name: d.name ?? '',
                description: d.description,
                parameters: params,
            },
        };
    });
}

interface OpenAiChoice {
    message: {
        role: string;
        content?: string | null;
        tool_calls?: OpenAiToolCall[];
    };
    finish_reason?: string;
}

interface OpenAiCompletionResponse {
    choices: OpenAiChoice[];
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

function responseToLlmResponse(model: string, body: OpenAiCompletionResponse): LlmResponse {
    const choice = body.choices?.[0];
    const msg = choice?.message;
    const parts: Part[] = [];

    if (msg?.content) parts.push({ text: msg.content });

    for (const tc of msg?.tool_calls ?? []) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>; }
        catch { args = { _raw: tc.function.arguments }; }
        parts.push({
            functionCall: { name: tc.function.name, args },
        });
    }

    if (parts.length === 0) parts.push({ text: '' });

    const content: Content = { role: 'model', parts };
    const resp: LlmResponse = { content };

    if (body.usage) {
        resp.usageMetadata = {
            promptTokenCount: body.usage.prompt_tokens,
            candidatesTokenCount: body.usage.completion_tokens,
            totalTokenCount: body.usage.total_tokens,
        } as LlmResponse['usageMetadata'];
    }
    void model;
    return resp;
}

export class OpenAiCompatibleLlm extends BaseLlm {
    // Only claim non-Gemini model names so the Gemini adapter handles 'gemini-*'.
    static readonly supportedModels: Array<string | RegExp> = [
        /^gpt-.*/,
        /^o\d.*/,
        /^claude-.*/,
        /^deepseek.*/,
        /^llama.*/,
        /^qwen.*/,
        /^mixtral.*/,
        /^mistral.*/,
    ];

    constructor(params: { model: string }) {
        super(params);
    }

    async *generateContentAsync(
        llmRequest: LlmRequest,
        _stream?: boolean,
    ): AsyncGenerator<LlmResponse, void> {
        const baseUrl = process.env['OPENAI_BASE_URL'];
        const apiKey = process.env['OPENAI_API_KEY'];
        if (!baseUrl) throw new Error('OPENAI_BASE_URL is not set');
        if (!apiKey) throw new Error('OPENAI_API_KEY is not set');

        const cfg = llmRequest.config ?? {};
        const sysContent = (cfg as { systemInstruction?: Content | string }).systemInstruction;
        const systemText = typeof sysContent === 'string'
            ? sysContent
            : partText(sysContent?.parts);

        const messages = contentToMessages(llmRequest.contents, systemText);
        const tools = toolsFromRequest(llmRequest);

        const body: Record<string, unknown> = {
            model: this.model,
            messages,
        };
        if (tools.length > 0) body['tools'] = tools;
        if (typeof (cfg as { temperature?: number }).temperature === 'number') {
            body['temperature'] = (cfg as { temperature?: number }).temperature;
        }

        const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 60_000);

        try {
            const res = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
                signal: controller.signal,
            });

            if (!res.ok) {
                const errText = await res.text().catch(() => '');
                yield {
                    errorCode: String(res.status),
                    errorMessage: `Upstream ${res.status}: ${errText.slice(0, 500)}`,
                } as LlmResponse;
                return;
            }

            const json = await res.json() as OpenAiCompletionResponse;
            yield responseToLlmResponse(this.model, json);
        } catch (err) {
            yield {
                errorCode: 'NETWORK_ERROR',
                errorMessage: String(err),
            } as LlmResponse;
        } finally {
            clearTimeout(timer);
        }
    }

    async connect(): Promise<never> {
        throw new Error('OpenAiCompatibleLlm does not support live/bidi connect()');
    }
}

LLMRegistry.register(OpenAiCompatibleLlm);
