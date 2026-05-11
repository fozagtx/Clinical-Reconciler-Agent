/**
 * afterModelCallback — strips ```json fences from model output so the agent
 * always returns raw JSON, regardless of Gemini's mood.
 *
 * Gemini 2.5 Flash sometimes wraps JSON responses in markdown fences despite
 * explicit instructions not to. This hook unwraps them post-hoc.
 */

import type { CallbackContext, LlmResponse } from '@google/adk';

const FENCE_PATTERN = /^\s*```(?:json)?\s*\n([\s\S]*?)\n\s*```\s*$/;

export function stripJsonFence({
    response,
}: {
    context: CallbackContext;
    response: LlmResponse;
}): LlmResponse | undefined {
    const parts = response.content?.parts;
    if (!parts) return undefined;

    let modified = false;
    for (const part of parts) {
        if ('text' in part && typeof part.text === 'string') {
            const match = FENCE_PATTERN.exec(part.text);
            if (match && match[1]) {
                part.text = match[1].trim();
                modified = true;
            }
        }
    }

    return modified ? response : undefined;
}
