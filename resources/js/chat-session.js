const DASHBOARD_FILTERS_KEY = 'social-dashboard-filters-v1';
const CHAT_HISTORY_KEY = 'social-chat-history-v1';
const CHAT_MODEL_HISTORY_KEY = 'social-chat-model-history-v1';
const CHAT_CONTEXT_FILTERS_KEY = 'social-chat-context-filters-v1';

const FILTER_NAMES = [
    'platform',
    'academic_level',
    'gender',
    'device_type',
    'age_group',
    'daily_usage_category',
    'late_night_usage',
];

export function normalizeFilters(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};

    return Object.fromEntries(FILTER_NAMES.flatMap((name) => {
        const values = value[name];
        if (!Array.isArray(values)) return [];
        const safeValues = [...new Set(values.filter((item) => typeof item === 'string'))];
        return safeValues.length ? [[name, safeValues]] : [];
    }));
}

export function readDashboardFilters() {
    try {
        const stored = sessionStorage.getItem(DASHBOARD_FILTERS_KEY);
        return stored ? normalizeFilters(JSON.parse(stored)) : {};
    } catch {
        return {};
    }
}

export function writeDashboardFilters(filters) {
    try {
        sessionStorage.setItem(DASHBOARD_FILTERS_KEY, JSON.stringify(normalizeFilters(filters)));
    } catch {
        // The dashboard still works when session storage is unavailable.
    }
}

export function queryForFilters(filters) {
    const query = new URLSearchParams();
    for (const [name, values] of Object.entries(normalizeFilters(filters))) {
        for (const value of values) query.append(`${name}[]`, value);
    }
    return query.toString();
}

export function readChatHistory() {
    try {
        const stored = JSON.parse(sessionStorage.getItem(CHAT_HISTORY_KEY) ?? '[]');
        if (!Array.isArray(stored)) return [];
        return stored
            .filter((message) => message
                && ['user', 'assistant', 'notice'].includes(message.speaker)
                && typeof message.text === 'string')
            .slice(-40);
    } catch {
        return [];
    }
}

export function writeChatHistory(messages) {
    try {
        sessionStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
        // The chat remains usable if storage is unavailable.
    }
}

export function readChatModelHistory() {
    try {
        const stored = JSON.parse(sessionStorage.getItem(CHAT_MODEL_HISTORY_KEY) ?? '[]');
        if (!Array.isArray(stored)) return [];
        return stored
            .filter((message) => message
                && ['user', 'assistant'].includes(message.speaker)
                && typeof message.text === 'string')
            .slice(-40);
    } catch {
        return [];
    }
}

export function writeChatModelHistory(messages) {
    try {
        sessionStorage.setItem(CHAT_MODEL_HISTORY_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
        // The chat remains usable if storage is unavailable.
    }
}

export function readChatContextFilters() {
    try {
        const stored = sessionStorage.getItem(CHAT_CONTEXT_FILTERS_KEY);
        return stored === null ? null : normalizeFilters(JSON.parse(stored));
    } catch {
        return null;
    }
}

export function writeChatContextFilters(filters) {
    try {
        sessionStorage.setItem(CHAT_CONTEXT_FILTERS_KEY, JSON.stringify(normalizeFilters(filters)));
    } catch {
        // The chat remains usable if storage is unavailable.
    }
}

export function sameFilters(left, right) {
    const stable = (filters) => {
        const normalized = normalizeFilters(filters);
        return JSON.stringify(Object.fromEntries(Object.keys(normalized).sort().map((key) => [
            key,
            [...normalized[key]].sort(),
        ])));
    };

    return stable(left) === stable(right);
}
