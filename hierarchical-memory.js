// Pure helpers for optional hierarchical memory; no SillyTavern dependencies.

export function partitionMemory(entries, rawCount, primaryCount, keepLastUser) {
    const count = (value, fallback, min) => Number.isFinite(Number(value)) ? Math.max(min, Math.floor(Number(value))) : fallback;
    const raw = new Set(entries.slice(-count(rawCount, 10, 1)).map(entry => entry.index));
    if (keepLastUser) {
        const lastUser = entries.findLast(entry => entry.isUser);
        if (lastUser) raw.add(lastUser.index);
    }
    const summarized = [];
    for (const entry of entries) {
        if (raw.has(entry.index) || !entry.eligible) continue;
        if (typeof entry.summary === 'string' && entry.summary.trim()) summarized.push(entry);
        else raw.add(entry.index); // Never silently discard an eligible message without a summary.
    }
    const split = Math.max(0, summarized.length - count(primaryCount, 30, 0));
    return { raw, older: summarized.slice(0, split), primary: summarized.slice(split) };
}

export function validSecondaryCache(cache, older, configuration) {
    if (!cache || cache.version !== 1 || cache.configuration !== configuration ||
        typeof cache.memory !== 'string' || !cache.memory.trim() ||
        !Array.isArray(cache.sourceKeys) || !cache.sourceKeys.length ||
        cache.sourceKeys.length > older.length) return null;
    return cache.sourceKeys.every((key, index) => key === older[index].key) ? cache : null;
}

export function buildSecondaryMessages(prompt, previousMemory, entries) {
    return [
        { role: 'system', content: prompt },
        { role: 'user', content: JSON.stringify({
            previousMemory: previousMemory || '',
            newSummaries: entries.map(entry => ({ messageIndex: entry.index, summary: entry.summary })),
        }) },
    ];
}

export function selectSecondaryBatch({ older, cache, prompt, maxBatch, inputBudget, countTokens }) {
    const start = cache?.sourceKeys.length || 0;
    const limit = Number.isFinite(Number(maxBatch)) ? Math.max(1, Math.floor(Number(maxBatch))) : 50;
    let batch = [];
    let messages = [];
    for (const entry of older.slice(start, start + limit)) {
        const candidate = [...batch, entry];
        const candidateMessages = buildSecondaryMessages(prompt, cache?.memory, candidate);
        const tokens = candidateMessages.reduce((total, message) => total + countTokens(message.content) + 8, 0);
        if (tokens > inputBudget) break;
        batch = candidate;
        messages = candidateMessages;
    }
    return { batch, messages };
}

export function resolveSummaryLimits({preset,api,contextOverride,responseOverride,fallbackResponse}) {
    const positive = value => {
        const n = Number(value);
        return Number.isSafeInteger(n) && n > 0 ? n : undefined;
    };
    const manualContext = positive(contextOverride);
    const manualResponse = positive(responseOverride);
    const chat = api === 'openai';
    const context = manualContext ?? (chat
        ? positive(preset?.openai_max_context) ?? positive(preset?.max_length)
        : positive(preset?.max_length) ?? positive(preset?.openai_max_context));
    const response = manualResponse ?? (chat
        ? positive(preset?.openai_max_tokens) ?? positive(preset?.genamt)
        : positive(preset?.genamt) ?? positive(preset?.openai_max_tokens)) ?? positive(fallbackResponse);
    const inputBudget = context !== undefined && response !== undefined ? context - response : undefined;
    return {context,response,inputBudget,manualContext,manualResponse};
}
