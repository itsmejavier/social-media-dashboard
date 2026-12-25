import '../css/dashboard.css';
import '../css/chatbot.css';
import './dashboard-navigation.js';
import {
    queryForFilters,
    readChatContextFilters,
    readChatHistory,
    readChatModelHistory,
    readDashboardFilters,
    sameFilters,
    writeChatContextFilters,
    writeChatHistory,
    writeChatModelHistory,
} from './chat-session.js';

const conversation = document.getElementById('chat-conversation');
const emptyState = document.getElementById('chat-empty-state');
const filterSummary = document.getElementById('chat-active-filters');
const recordCount = document.getElementById('chat-record-count');
const useAllDataButton = document.getElementById('use-all-data');
const newChatButton = document.getElementById('new-chat');
const form = document.getElementById('chat-form');
const input = document.getElementById('chat-input');
const sendButton = document.getElementById('chat-send');
const errorBox = document.getElementById('chat-error');
const errorMessage = document.getElementById('chat-error-message');
const retryButton = document.getElementById('chat-retry');
const exampleButtons = [...document.querySelectorAll('.chat-example')];
const recommendationsContainer = document.getElementById('chat-recommendations');
const recommendationList = document.getElementById('chat-recommendation-list');
const moreRecommendationsButton = document.getElementById('chat-more-recommendations');
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const recommendationQuestions = [
    { question: 'Which platform has the highest share of negative impact?', context: 'comparisons.by_primary_platform.overall_impact.share_percent.Negative' },
    { question: 'Compare average sleep and stress across platforms.', context: 'comparisons.by_primary_platform.metrics.sleep_duration,stress' },
    { question: 'Which platform has the most users?', context: 'breakdowns.primary_platform.records' },
    { question: 'How does sleep duration change across daily usage categories?', context: 'comparisons.by_daily_usage_category.metrics.sleep_duration' },
    { question: 'What share of 10+ hour users report a negative impact?', context: 'comparisons.by_daily_usage_category[10+ hours].overall_impact.share_percent.Negative' },
    { question: 'Do late-night users report higher stress?', context: 'comparisons.by_late_night_usage.metrics.stress' },
    { question: 'Compare GPA between late-night and non-late-night users.', context: 'comparisons.by_late_night_usage.metrics.gpa' },
    { question: 'What are the key findings for the current filter?', context: 'kpi,breakdowns,comparisons' },
    { question: "What can't this data tell us about cause and effect?", context: 'evidence_scope' },
];

let activeFilters = readDashboardFilters();
let filterDefinitions = [];
let savedConversation = readChatHistory();
let modelHistory = readChatModelHistory();
let isReplyPending = false;
let retryRequest = null;
let contextVersion = 0;
let shouldFollowLatest = true;
let recommendationPage = 0;

function normalizeQuestion(text) {
    return String(text ?? '')
        .normalize('NFKC')
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

function unansweredRecommendations() {
    const asked = new Set([
        ...savedConversation.filter((message) => message.speaker === 'user').map((message) => normalizeQuestion(message.text)),
        ...[...conversation.querySelectorAll('.chat-message.is-user .chat-message-body')].map((node) => normalizeQuestion(node.textContent)),
    ]);

    return recommendationQuestions.filter((item) => !asked.has(normalizeQuestion(item.question)));
}

function renderRecommendations() {
    const hasAskedQuestion = savedConversation.some((message) => message.speaker === 'user')
        || conversation.querySelector('.chat-message.is-user') !== null;
    const available = unansweredRecommendations();
    recommendationsContainer.hidden = !hasAskedQuestion || available.length === 0;
    recommendationList.replaceChildren();
    if (recommendationsContainer.hidden) return;

    const visibleCount = Math.min(3, available.length);
    const start = available.length > visibleCount ? (recommendationPage * visibleCount) % available.length : 0;
    for (let offset = 0; offset < visibleCount; offset += 1) {
        const item = available[(start + offset) % available.length];
        const button = document.createElement('button');
        button.className = 'chat-recommendation';
        button.type = 'button';
        button.textContent = item.question;
        button.title = item.question;
        button.setAttribute('aria-label', `Ask: ${item.question}`);
        button.disabled = isReplyPending;
        button.addEventListener('click', () => {
            if (!isReplyPending) void sendMessage(item.question, false, true);
        });
        recommendationList.append(button);
    }

    moreRecommendationsButton.hidden = available.length <= visibleCount;
    moreRecommendationsButton.disabled = isReplyPending;
}

function updateUseAllDataVisibility() {
    useAllDataButton.hidden = Object.keys(activeFilters).length === 0;
}

updateUseAllDataVisibility();

function scrollToLatest(force = false) {
    if (force) shouldFollowLatest = true;
    if (force || shouldFollowLatest) conversation.scrollTop = conversation.scrollHeight;
}

conversation.addEventListener('scroll', () => {
    shouldFollowLatest = conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight < 48;
}, { passive: true });

window.addEventListener('resize', () => scrollToLatest());

function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);

    return new Promise((resolve, reject) => {
        const temporaryInput = document.createElement('textarea');
        temporaryInput.value = text;
        temporaryInput.setAttribute('readonly', '');
        temporaryInput.style.position = 'fixed';
        temporaryInput.style.opacity = '0';
        document.body.append(temporaryInput);
        temporaryInput.select();
        const copied = document.execCommand('copy');
        temporaryInput.remove();
        copied ? resolve() : reject(new Error('Copy failed'));
    });
}

function resizeComposer() {
    input.style.height = 'auto';
    const maxHeight = Number.parseFloat(getComputedStyle(input).maxHeight) || 144;
    const nextHeight = Math.min(Math.max(input.scrollHeight, 44), maxHeight);
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
}

function appendInlineMarkdown(parent, text) {
    const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+\*)/g;
    let cursor = 0;

    for (const match of text.matchAll(pattern)) {
        const index = match.index ?? 0;
        if (index > cursor) parent.append(document.createTextNode(text.slice(cursor, index)));

        const token = match[0];
        if (token.startsWith('**') || token.startsWith('__')) {
            const strong = document.createElement('strong');
            strong.textContent = token.slice(2, -2);
            parent.append(strong);
        } else if (token.startsWith('`')) {
            const code = document.createElement('code');
            code.textContent = token.slice(1, -1);
            parent.append(code);
        } else {
            const emphasis = document.createElement('em');
            emphasis.textContent = token.slice(1, -1);
            parent.append(emphasis);
        }
        cursor = index + token.length;
    }

    if (cursor < text.length) parent.append(document.createTextNode(text.slice(cursor)));
}

function isListLine(line) {
    return /^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(line);
}

function listKind(line) {
    return /^\s*\d+[.)]\s+/.test(line) ? 'ol' : 'ul';
}

function listText(line) {
    return line.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '');
}

function tableCells(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

function isTableSeparator(line) {
    const cells = tableCells(line);
    return cells.length > 1 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isBlockStart(lines, index) {
    return /^#{1,4}\s+/.test(lines[index])
        || isListLine(lines[index])
        || (lines[index].includes('|') && isTableSeparator(lines[index + 1] ?? ''));
}

function appendMarkdownTable(parent, lines, start) {
    const wrapper = document.createElement('div');
    wrapper.className = 'chat-table-scroll';
    const table = document.createElement('table');
    const header = document.createElement('thead');
    const headerRow = document.createElement('tr');
    for (const cell of tableCells(lines[start])) {
        const th = document.createElement('th');
        appendInlineMarkdown(th, cell);
        headerRow.append(th);
    }
    header.append(headerRow);
    table.append(header);

    const body = document.createElement('tbody');
    let index = start + 2;
    while (index < lines.length && lines[index].includes('|') && lines[index].trim() !== '') {
        const row = document.createElement('tr');
        for (const cell of tableCells(lines[index])) {
            const td = document.createElement('td');
            appendInlineMarkdown(td, cell);
            row.append(td);
        }
        body.append(row);
        index += 1;
    }
    table.append(body);
    wrapper.append(table);
    parent.append(wrapper);
    return index;
}

function renderSafeMarkdown(parent, markdown) {
    const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
    let index = 0;

    while (index < lines.length) {
        if (lines[index].trim() === '') {
            index += 1;
            continue;
        }

        const heading = lines[index].match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            const node = document.createElement(heading[1].length <= 2 ? 'h3' : 'h4');
            appendInlineMarkdown(node, heading[2]);
            parent.append(node);
            index += 1;
            continue;
        }

        if (lines[index].includes('|') && isTableSeparator(lines[index + 1] ?? '')) {
            index = appendMarkdownTable(parent, lines, index);
            continue;
        }

        if (isListLine(lines[index])) {
            const tagName = listKind(lines[index]);
            const list = document.createElement(tagName);
            while (index < lines.length && isListLine(lines[index]) && listKind(lines[index]) === tagName) {
                const item = document.createElement('li');
                appendInlineMarkdown(item, listText(lines[index]));
                list.append(item);
                index += 1;
            }
            parent.append(list);
            continue;
        }

        const paragraphLines = [];
        while (index < lines.length && lines[index].trim() !== '' && !isBlockStart(lines, index)) {
            paragraphLines.push(lines[index]);
            index += 1;
        }
        const paragraph = document.createElement('p');
        paragraphLines.forEach((line, lineIndex) => {
            if (lineIndex > 0) paragraph.append(document.createElement('br'));
            appendInlineMarkdown(paragraph, line);
        });
        parent.append(paragraph);
    }
}

function messageElement(message) {
    const article = document.createElement('article');
    article.className = `chat-message is-${message.speaker}`;
    const content = document.createElement('div');
    content.className = 'chat-message-content';
    const header = document.createElement('div');
    header.className = 'chat-message-header';
    const label = document.createElement('p');
    label.className = 'chat-message-speaker';
    label.textContent = message.speaker === 'assistant'
        ? 'Assistant'
        : (message.speaker === 'notice' ? 'Context update' : 'You');
    header.append(label);

    if (message.speaker === 'assistant' && message.text !== '') {
        const copyButton = document.createElement('button');
        copyButton.className = 'chat-copy-button';
        copyButton.type = 'button';
        copyButton.textContent = 'Copy';
        copyButton.setAttribute('aria-label', 'Copy answer');
        copyButton.title = 'Copy answer';
        copyButton.addEventListener('click', async () => {
            try {
                await copyText(message.text);
                copyButton.textContent = 'Copied';
                copyButton.setAttribute('aria-label', 'Answer copied');
                window.setTimeout(() => {
                    if (!copyButton.isConnected) return;
                    copyButton.textContent = 'Copy';
                    copyButton.setAttribute('aria-label', 'Copy answer');
                }, 1600);
            } catch {
                copyButton.textContent = 'Copy failed';
                copyButton.setAttribute('aria-label', 'Copy failed');
            }
        });
        header.append(copyButton);
    }

    const body = document.createElement('div');
    body.className = 'chat-message-body';
    renderSafeMarkdown(body, message.text);
    if (message.speaker === 'assistant' && message.truncated === true) {
        const warning = document.createElement('p');
        warning.className = 'chat-cutoff-warning';
        warning.textContent = 'Answer was cut off.';
        body.append(warning);
    }
    content.append(header, body);
    if (message.speaker === 'user' || message.speaker === 'assistant') {
        const avatar = document.createElement('span');
        avatar.className = `chat-message-avatar is-${message.speaker}-avatar`;
        avatar.setAttribute('aria-hidden', 'true');
        if (message.speaker === 'assistant') {
            avatar.textContent = 'SM';
        } else {
            const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            icon.setAttribute('viewBox', '0 0 24 24');
            icon.setAttribute('focusable', 'false');
            const head = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            head.setAttribute('cx', '12');
            head.setAttribute('cy', '8');
            head.setAttribute('r', '3.1');
            const shoulders = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            shoulders.setAttribute('d', 'M5.5 20c.5-4 2.8-6 6.5-6s6 2 6.5 6');
            icon.append(head, shoulders);
            avatar.append(icon);
        }
        if (message.speaker === 'user') article.append(content, avatar);
        else article.append(avatar, content);
    } else {
        article.append(content);
    }
    return article;
}

function renderConversation() {
    conversation.replaceChildren();
    if (savedConversation.length === 0) {
        conversation.append(emptyState);
        renderRecommendations();
        scrollToLatest(true);
        return;
    }

    for (const message of savedConversation) conversation.append(messageElement(message));
    renderRecommendations();
    scrollToLatest(true);
}

function appendTurnMessage(speaker, text) {
    const node = messageElement({ speaker, text });
    conversation.append(node);
    renderRecommendations();
    scrollToLatest();
    return node;
}

function appendTypingIndicator() {
    const indicator = document.createElement('div');
    indicator.className = 'chat-typing';
    indicator.setAttribute('role', 'status');
    const label = document.createElement('span');
    label.textContent = 'Assistant is replying';
    const dots = document.createElement('span');
    dots.className = 'chat-typing-dots';
    dots.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 3; index += 1) dots.append(document.createElement('span'));
    indicator.append(label, dots);
    conversation.append(indicator);
    scrollToLatest();
    return indicator;
}

function activeFilterEntries() {
    const labels = [];
    for (const [name, values] of Object.entries(activeFilters)) {
        const definition = filterDefinitions.find((item) => item.name === name);
        const filterName = definition?.label ?? name.replaceAll('_', ' ');
        const options = values.map((value) => {
            const option = definition?.options?.find((item) => item.value === value);
            if (name === 'late_night_usage') return value === 'true' ? 'Yes' : 'No';
            return option?.label ?? value;
        });
        labels.push(...options.map((option) => `${filterName}: ${option}`));
    }

    return labels;
}

function activeFilterText() {
    const labels = activeFilterEntries();
    return labels.length ? labels.join(' · ') : 'No filters (all data)';
}

function renderActiveFilterSummary() {
    const labels = activeFilterEntries();
    filterSummary.replaceChildren();
    filterSummary.setAttribute('aria-label', activeFilterText());
    if (labels.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'chat-no-filters';
        empty.textContent = 'No filters (all data)';
        filterSummary.append(empty);
        return;
    }

    for (const text of labels) {
        const chip = document.createElement('span');
        chip.className = 'chat-filter-chip';
        chip.textContent = text;
        chip.title = text;
        filterSummary.append(chip);
    }
}

function appendContextNotice() {
    const notice = {
        speaker: 'notice',
        text: 'The data filters changed. Earlier answers remain visible above for reference, but are not sent with the new data context.',
    };
    savedConversation = [...savedConversation, notice].slice(-40);
    writeChatHistory(savedConversation);
    if (conversation.querySelector('.chat-empty')) conversation.replaceChildren();
    conversation.append(messageElement(notice));
    renderRecommendations();
    scrollToLatest();
}

function keepQuestionsOnlyInModelHistory() {
    modelHistory = modelHistory.filter((item) => item.speaker === 'user');
    writeChatModelHistory(modelHistory);
}

function setChatFilters(filters) {
    if (sameFilters(activeFilters, filters)) {
        refreshContext();
        return;
    }

    activeFilters = filters;
    updateUseAllDataVisibility();
    // Keep questions for short follow-ups; old answers stay visible but are not sent.
    keepQuestionsOnlyInModelHistory();
    retryRequest = null;
    errorBox.hidden = true;
    writeChatContextFilters(activeFilters);
    appendContextNotice();
    refreshContext();
}

function renderFilterStatus(count = null) {
    updateUseAllDataVisibility();
    renderActiveFilterSummary();
    recordCount.textContent = Number.isFinite(count)
        ? `${numberFormat.format(count)} ${count === 1 ? 'record' : 'records'}`
        : 'Record count unavailable';
}

async function loadFilterDefinitions() {
    const response = await fetch('/api/social-media/filters', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
    });
    if (!response.ok) throw new Error('Could not load filter labels.');
    const payload = await response.json();
    filterDefinitions = Array.isArray(payload.filters) ? payload.filters : [];
}

async function refreshContext() {
    const version = ++contextVersion;
    const query = queryForFilters(activeFilters);
    const suffix = query ? `?${query}` : '';
    recordCount.textContent = 'Loading records…';
    renderActiveFilterSummary();

    try {
        const response = await fetch(`/api/social-media/kpi${suffix}`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        });
        if (!response.ok) throw new Error('Could not load the filtered record count.');
        const payload = await response.json();
        if (version !== contextVersion) return;
        renderFilterStatus(Number(payload?.kpi?.records));
    } catch {
        if (version !== contextVersion) return;
        renderFilterStatus(null);
    }
}

function setBusy(busy, typingIndicator = null) {
    isReplyPending = busy;
    input.disabled = busy;
    sendButton.disabled = busy;
    newChatButton.disabled = busy;
    useAllDataButton.disabled = busy;
    exampleButtons.forEach((button) => { button.disabled = busy; });
    recommendationList.querySelectorAll('button').forEach((button) => { button.disabled = busy; });
    moreRecommendationsButton.disabled = busy;
    if (!busy) typingIndicator?.remove();
}

async function responseError(response) {
    try {
        const payload = await response.json();
        if (typeof payload?.message === 'string' && payload.message.trim()) return payload.message;
    } catch {
        // Use a generic message if the server response is not JSON.
    }
    return response.status === 429
        ? 'The chat is rate limited. Please wait and try again.'
        : 'The request could not be completed. Please try again.';
}

async function sendMessage(text = input.value, retry = false, preserveDraft = false) {
    const question = String(text).trim();
    if (isReplyPending || question === '') return;

    const previousHistory = retry && retryRequest
        ? retryRequest.history
        : modelHistory.slice(-10);
    if (!retry) {
        retryRequest = null;
        if (conversation.querySelector('.chat-empty')) conversation.replaceChildren();
        appendTurnMessage('user', question);
    } else {
        if (!preserveDraft) input.value = question;
    }

    errorBox.hidden = true;
    if (!preserveDraft) input.value = question;
    const typingIndicator = appendTypingIndicator();
    setBusy(true, typingIndicator);

    try {
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
            },
            cache: 'no-store',
            body: JSON.stringify({
                message: question,
                history: previousHistory,
                filters: activeFilters,
            }),
        });
        if (!response.ok) throw new Error(await responseError(response));
        const payload = await response.json();
        if (typeof payload?.reply !== 'string'
            || (payload.reply.trim() === '' && payload.truncated !== true)) {
            throw new Error('The chat service returned an empty reply. Please try again.');
        }

        const completedTurn = [
            { speaker: 'user', text: question },
            { speaker: 'assistant', text: payload.reply },
        ];
        const visibleAssistantMessage = {
            ...completedTurn[1],
            ...(payload.truncated === true ? { truncated: true } : {}),
        };
        savedConversation = [
            ...savedConversation,
            completedTurn[0],
            visibleAssistantMessage,
        ].slice(-40);
        modelHistory = [...modelHistory, ...completedTurn].slice(-40);
        writeChatHistory(savedConversation);
        writeChatModelHistory(modelHistory);
        writeChatContextFilters(activeFilters);
        typingIndicator.remove();
        conversation.append(messageElement(visibleAssistantMessage));
        renderRecommendations();
        scrollToLatest();
        retryRequest = null;
        if (!preserveDraft && input.value.trim() === question) {
            input.value = '';
            resizeComposer();
        }
    } catch (error) {
        retryRequest = { text: question, history: previousHistory, preserveDraft };
        if (!preserveDraft) input.value = question;
        errorMessage.textContent = error instanceof TypeError
            ? 'Could not connect to the chat service. Check your connection and try again.'
            : error.message;
        errorBox.hidden = false;
        renderRecommendations();
    } finally {
        setBusy(false, typingIndicator);
    }
}

form.addEventListener('submit', (event) => {
    event.preventDefault();
    const retry = retryRequest && input.value.trim() === retryRequest.text;
    void sendMessage(input.value, Boolean(retry));
});

input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form.requestSubmit();
    }
});

input.addEventListener('input', resizeComposer);
resizeComposer();

retryButton.addEventListener('click', () => {
    if (retryRequest) void sendMessage(retryRequest.text, true, retryRequest.preserveDraft === true);
});

newChatButton.addEventListener('click', () => {
    if (isReplyPending) return;
    savedConversation = [];
    modelHistory = [];
    retryRequest = null;
    writeChatHistory(savedConversation);
    writeChatModelHistory(modelHistory);
    writeChatContextFilters(activeFilters);
    errorBox.hidden = true;
    renderConversation();
    input.focus();
});

useAllDataButton.addEventListener('click', () => {
    if (isReplyPending) return;
    setChatFilters({});
});

for (const button of exampleButtons) {
    button.addEventListener('click', () => {
        input.value = button.textContent.trim();
        form.requestSubmit();
    });
}

moreRecommendationsButton.addEventListener('click', () => {
    if (isReplyPending) return;
    recommendationPage += 1;
    renderRecommendations();
});

const storedContextFilters = readChatContextFilters();
const contextChanged = storedContextFilters === null || !sameFilters(storedContextFilters, activeFilters);
const hadConversation = savedConversation.length > 0 || modelHistory.length > 0;
if (contextChanged) {
    keepQuestionsOnlyInModelHistory();
    writeChatContextFilters(activeFilters);
}

renderConversation();
if (contextChanged && hadConversation) appendContextNotice();
loadFilterDefinitions()
    .then(() => refreshContext())
    .catch(() => {
        renderActiveFilterSummary();
        recordCount.textContent = 'Record count unavailable';
    });
