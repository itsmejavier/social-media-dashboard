import manifest from '../social-media/manifest.json';
import '../css/dashboard.css';

const specModules = import.meta.glob('../social-media/specs/*.vl.json', { eager: true });
const filterGroups = document.getElementById('filter-groups');
const filterError = document.getElementById('filter-error');
const filterCountLabel = document.getElementById('filter-count-label');
const resetButton = document.getElementById('reset-filters');
const dashboardStatus = document.getElementById('dashboard-status');
const recordCount = document.getElementById('record-count');
const kpiGrid = document.getElementById('kpi-grid');
const chartsRoot = document.getElementById('charts-root');
const dashboardLayout = document.getElementById('dashboard-layout');
const dashboardMain = document.querySelector('.dashboard-main');
const dashboardSidebar = document.getElementById('dashboard-sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const sidebarClose = document.getElementById('sidebar-close');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
const mobileSidebarMedia = window.matchMedia('(max-width: 760px)');
const reducedMotionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
const SIDEBAR_TRANSITION_MS = 230;
const REDRAW_STAGGER_MS = 110;

const filterDefinitions = new Map();
const chartStates = [];
const activeControllers = new Set();
let generation = 0;
let refreshTimer = null;
let filtersReady = false;
let vegaEmbedPromise = null;
let layoutVersion = 0;
let resizeTimer = null;
let sidebarCollapsed = false;
let sidebarAnimationTimer = null;
let mobileSidebarCloseTimer = null;
let sidebarAnimationActive = false;
let sidebarFlipAnimations = [];
const responsiveRedrawQueue = [];
let responsiveRedrawVersion = 0;
let responsiveRedrawPromise = null;

const element = (tag, className = '', text = undefined) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const humanize = (name) => name.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const chartTitles = new Map([
    ['usage_hist', 'Daily Usage Hours Distribution'],
    ['daily_usage_gpa_relation', 'Daily Usage and Academic Performance'],
    ['daily_usage_sleep_duration_relation', 'Daily Usage and Sleep Duration'],
    ['daily_usage_mental_health_relation', 'Daily Usage and Mental Health Index'],
    ['impact_by_usage', 'Overall Impact by Daily Usage Category'],
    ['outcome_distributions_by_usage', 'Outcome Distributions by Daily Usage Category'],
    ['late_night_impact', 'Overall Impact Compared by Late-Night Usage'],
    ['late_night_numeric_outcomes', 'Outcomes Compared by Late-Night Usage'],
    ['platform_impact', 'Overall Impact by Primary Platform'],
    ['academic_and_platform_comp', 'Academic Level by Primary Platform'],
    ['stress_by_comparison', 'Perceived Stress by Social Comparison Frequency'],
    ['daily_usage_sleep_quality_relation', 'Daily Usage and Sleep Quality'],
    ['weekend_hist', 'Weekend Extra Hours Distribution'],
    ['daily_usage_to_gender_and_device', 'Mean Daily Usage by Gender and Device'],
    ['corr_chart', 'Correlation Matrix'],
]);
const titleForChart = (chart) => chartTitles.get(chart.name) ?? humanize(chart.name);
const integerFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

function numberFormat(value, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';

    return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(Number(value));
}

function setChartStatus(state, message, kind = '') {
    state.status.className = `chart-status${kind ? ` is-${kind}` : ''}`;
    state.status.textContent = message;
}

function updateActiveFilterCount() {
    const active = [...filterGroups.querySelectorAll('input:checked')].length;
    filterCountLabel.textContent = `${active} active`;
}

function syncSidebarState() {
    const mobile = mobileSidebarMedia.matches;
    const isOpen = dashboardLayout.classList.contains('is-sidebar-open');

    if (mobile) {
        dashboardSidebar.inert = !isOpen;
        if (isOpen) {
            window.clearTimeout(mobileSidebarCloseTimer);
            dashboardLayout.classList.remove('is-sidebar-closing');
            sidebarBackdrop.hidden = false;
            window.requestAnimationFrame(() => {
                if (dashboardLayout.classList.contains('is-sidebar-open')) {
                    sidebarBackdrop.classList.add('is-visible');
                }
            });
        } else {
            sidebarBackdrop.classList.remove('is-visible');
        }
        document.body.classList.toggle('navigation-open', isOpen);
        sidebarToggle.setAttribute('aria-expanded', String(isOpen));
        const label = isOpen ? 'Hide sidebar' : 'Show sidebar';
        sidebarToggle.setAttribute('aria-label', label);
        sidebarToggle.title = label;
        return;
    }

    dashboardLayout.classList.remove('is-sidebar-open');
    dashboardLayout.classList.remove('is-sidebar-closing');
    dashboardLayout.classList.toggle('is-sidebar-collapsed', sidebarCollapsed);
    dashboardSidebar.inert = false;
    window.clearTimeout(mobileSidebarCloseTimer);
    sidebarBackdrop.classList.remove('is-visible');
    sidebarBackdrop.hidden = true;
    document.body.classList.remove('navigation-open');
    sidebarToggle.setAttribute('aria-expanded', String(!sidebarCollapsed));
    const label = sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar';
    sidebarToggle.setAttribute('aria-label', label);
    sidebarToggle.title = label;
}

function closeMobileSidebar(returnFocus = false) {
    dashboardLayout.classList.remove('is-sidebar-open');
    dashboardLayout.classList.add('is-sidebar-closing');
    sidebarBackdrop.classList.remove('is-visible');
    syncSidebarState();
    window.clearTimeout(mobileSidebarCloseTimer);
    mobileSidebarCloseTimer = window.setTimeout(() => {
        if (!dashboardLayout.classList.contains('is-sidebar-open')) {
            dashboardLayout.classList.remove('is-sidebar-closing');
            sidebarBackdrop.hidden = true;
        }
    }, reducedMotionMedia.matches ? 0 : SIDEBAR_TRANSITION_MS);
    if (returnFocus) sidebarToggle.focus();
}

function cancelResponsiveRedrawQueue() {
    responsiveRedrawVersion += 1;
    responsiveRedrawQueue.length = 0;
}

function beginDesktopSidebarTransition() {
    window.clearTimeout(sidebarAnimationTimer);
    window.clearTimeout(resizeTimer);
    cancelResponsiveRedrawQueue();
    sidebarFlipAnimations.forEach((animation) => animation.cancel());
    sidebarFlipAnimations = [];
    sidebarAnimationActive = true;
    dashboardLayout.classList.add('is-sidebar-animating');
}

function finishDesktopSidebarTransition() {
    sidebarAnimationActive = false;
    dashboardLayout.classList.remove('is-sidebar-animating');
    sidebarFlipAnimations.forEach((animation) => animation.cancel());
    sidebarFlipAnimations = [];
    scheduleResponsiveRedraw(0);
}

function animateDesktopFlip(element, beforeRect, afterRect) {
    if (!beforeRect || afterRect.width <= 0) return;

    const translateX = beforeRect.left - afterRect.left;
    const translateY = beforeRect.top - afterRect.top;
    const scaleX = beforeRect.width / afterRect.width;
    const animation = element.animate([
        { transform: `translate(${translateX}px, ${translateY}px) scaleX(${scaleX})` },
        { transform: 'none' },
    ], {
        duration: SIDEBAR_TRANSITION_MS,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
        fill: 'both',
    });
    sidebarFlipAnimations.push(animation);
}

function animateDesktopSidebarLabels() {
    const hiding = sidebarCollapsed;
    for (const label of dashboardSidebar.querySelectorAll('.sidebar-brand-copy, .sidebar-link-copy, .coming-soon')) {
        const animation = label.animate([
            {
                opacity: hiding ? 1 : 0,
                transform: hiding ? 'translateX(0)' : 'translateX(-6px)',
            },
            {
                opacity: hiding ? 0 : 1,
                transform: hiding ? 'translateX(-6px)' : 'translateX(0)',
            },
        ], {
            duration: SIDEBAR_TRANSITION_MS,
            easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
            fill: 'both',
        });
        sidebarFlipAnimations.push(animation);
    }
}

sidebarToggle.addEventListener('click', () => {
    if (mobileSidebarMedia.matches) {
        const isOpen = !dashboardLayout.classList.contains('is-sidebar-open');
        if (isOpen) {
            dashboardLayout.classList.remove('is-sidebar-closing');
            dashboardLayout.classList.add('is-sidebar-open');
            syncSidebarState();
            dashboardSidebar.querySelector('.sidebar-link.is-active').focus();
        } else {
            closeMobileSidebar(true);
        }
        return;
    }

    const beforeRects = reducedMotionMedia.matches
        ? null
        : {
            sidebar: dashboardSidebar.getBoundingClientRect(),
            main: dashboardMain.getBoundingClientRect(),
        };
    beginDesktopSidebarTransition();
    sidebarCollapsed = !sidebarCollapsed;
    syncSidebarState();
    handleViewportResize();
    if (beforeRects) {
        animateDesktopFlip(dashboardSidebar, beforeRects.sidebar, dashboardSidebar.getBoundingClientRect());
        animateDesktopFlip(dashboardMain, beforeRects.main, dashboardMain.getBoundingClientRect());
        animateDesktopSidebarLabels();
    }
    sidebarAnimationTimer = window.setTimeout(
        finishDesktopSidebarTransition,
        reducedMotionMedia.matches ? 0 : SIDEBAR_TRANSITION_MS + 30,
    );
});

sidebarClose.addEventListener('click', () => closeMobileSidebar(true));
sidebarBackdrop.addEventListener('click', () => closeMobileSidebar(true));
document.addEventListener('keydown', (event) => {
    const isMobileOpen = mobileSidebarMedia.matches
        && dashboardLayout.classList.contains('is-sidebar-open');
    if (event.key === 'Escape' && isMobileOpen) {
        closeMobileSidebar(true);
        return;
    }

    if (event.key === 'Tab' && isMobileOpen) {
        const focusable = [...dashboardSidebar.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')]
            .filter((item) => !item.hidden && item.getAttribute('aria-hidden') !== 'true');
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
        }
    }
});

if (typeof mobileSidebarMedia.addEventListener === 'function') {
    mobileSidebarMedia.addEventListener('change', () => {
        syncSidebarState();
        handleViewportResize();
    });
} else {
    mobileSidebarMedia.addListener(() => {
        syncSidebarState();
        handleViewportResize();
    });
}

syncSidebarState();

function buildKpiCards() {
    const definitions = [
        ['Records', 'records', ''],
        ['Daily Usage', 'daily-usage', ''],
        ['Sleep Duration', 'sleep-duration', ''],
        ['Mental Health Index', 'mental-health', ''],
        ['Perceived Stress Score', 'stress', ''],
        ['Academic Performance (GPA)', 'gpa', ''],
        ['Overall Impact', 'impact', 'impact-card'],
    ];

    for (const [title, id, className] of definitions) {
        const card = element('article', `kpi-card ${className}`.trim());
        card.append(element('h3', '', title));

        if (id === 'impact') {
            const values = element('div', 'impact-values');
            for (const category of ['Beneficial', 'Neutral', 'Negative']) {
                const item = element('p', '', category);
                const value = element('strong');
                value.id = `kpi-${category.toLowerCase()}`;
                value.textContent = '—';
                item.append(value);
                values.append(item);
            }
            card.append(values);
        } else {
            const value = element('p', 'kpi-value', '—');
            value.id = `kpi-${id}-value`;
            const detail = element('p', 'kpi-detail');
            detail.id = `kpi-${id}-detail`;
            card.append(value, detail);
        }

        kpiGrid.append(card);
    }
}

function buildChartCards() {
    const sections = new Map();

    for (const chart of manifest.charts) {
        if (!sections.has(chart.section)) {
            const section = element('section', 'chart-section');
            section.append(element('h2', '', chart.section));
            const grid = element('div', 'chart-grid');
            section.append(grid);
            chartsRoot.append(section);
            sections.set(chart.section, grid);
        }

        const card = element('article', 'chart-card');
        const header = element('header', 'chart-card-header');
        const title = element('h3', '', titleForChart(chart));
        const subtitle = element('p', 'chart-subtitle');
        header.append(title, subtitle);
        const status = element('p', 'chart-status', 'Waiting to load chart…');
        const scroll = element('div', 'chart-scroll');
        const mount = element('div', 'chart-mount');
        scroll.append(mount);
        card.append(header, status, scroll);
        sections.get(chart.section).append(card);

        chartStates.push({
            chart,
            card,
            title,
            subtitle,
            status,
            mount,
            embed: null,
            payload: null,
            loaded: false,
            pending: false,
            pendingId: null,
            needsLayout: false,
        });
    }
}

function buildFilterControls(definitions) {
    filterGroups.replaceChildren();
    filterDefinitions.clear();

    for (const definition of definitions) {
        const fieldset = element('fieldset', 'filter-group');
        if (definition.name === 'platform') fieldset.classList.add('filter-group-platform');
        fieldset.append(element('legend', '', definition.label));
        const options = element('div', 'filter-options');

        definition.options.forEach((option, index) => {
            const label = element('label', 'filter-option');
            const checkbox = element('input');
            checkbox.type = 'checkbox';
            checkbox.id = `filter-${definition.name}-${index}`;
            checkbox.name = definition.name;
            checkbox.value = option.value;
            checkbox.addEventListener('change', scheduleFilterRefresh);
            const optionLabel = definition.name === 'late_night_usage'
                ? (option.value === 'true' ? 'Yes' : 'No')
                : option.label;
            label.append(checkbox, document.createTextNode(optionLabel));
            options.append(label);
        });

        fieldset.append(options);
        filterGroups.append(fieldset);
        filterDefinitions.set(definition.name, fieldset);
    }

    updateActiveFilterCount();
    resetButton.disabled = false;
}

function currentQuery() {
    const query = new URLSearchParams();

    for (const [name, fieldset] of filterDefinitions) {
        const selected = [...fieldset.querySelectorAll('input:checked')];
        for (const input of selected) query.append(`${name}[]`, input.value);
    }

    return query.toString();
}

function makeApiUrl(path) {
    const query = currentQuery();
    return query ? `${path}?${query}` : path;
}

function beginRequest() {
    const controller = new AbortController();
    activeControllers.add(controller);
    return controller;
}

async function fetchJson(path, controller) {
    const response = await fetch(path, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    return response.json();
}

function formatSubtitle(value) {
    return Array.isArray(value) ? value.join(' · ') : (value ?? '');
}

function updateKpis(payload) {
    const kpi = payload.kpi;
    const records = Number(kpi.records ?? 0);
    const total = Number(kpi.total_records ?? 0);
    recordCount.textContent = `${integerFormat.format(records)} of ${integerFormat.format(total)} records`;

    document.getElementById('kpi-records-value').textContent = integerFormat.format(records);
    document.getElementById('kpi-records-detail').textContent = `of ${integerFormat.format(total)} total records`;

    document.getElementById('kpi-daily-usage-value').textContent = `${numberFormat(kpi.daily_usage.mean)} hours`;
    document.getElementById('kpi-daily-usage-detail').textContent = `Median ${numberFormat(kpi.daily_usage.median)} hours · valid n ${integerFormat.format(kpi.daily_usage.n_valid)}`;

    const metricCards = [
        ['sleep-duration', kpi.sleep_duration],
        ['mental-health', kpi.mental_health],
        ['stress', kpi.stress],
        ['gpa', kpi.gpa],
    ];
    for (const [id, metric] of metricCards) {
        const unit = id === 'sleep-duration' ? ' hours' : '';
        document.getElementById(`kpi-${id}-value`).textContent = `${numberFormat(metric.mean)}${unit}`;
        document.getElementById(`kpi-${id}-detail`).textContent = `valid n ${integerFormat.format(metric.n_valid)} · missing ${integerFormat.format(metric.n_missing)}`;
    }

    for (const category of ['Beneficial', 'Neutral', 'Negative']) {
        const percentage = kpi[`${category.toLowerCase()}_pct`];
        document.getElementById(`kpi-${category.toLowerCase()}`).textContent = percentage === null ? '—' : `${numberFormat(percentage, 1)}%`;
    }
}

async function loadKpis(token) {
    const controller = beginRequest();
    recordCount.textContent = 'Loading record count…';

    try {
        const payload = await fetchJson(makeApiUrl('/api/social-media/kpi'), controller);
        if (token !== generation) return;
        updateKpis(payload);
        dashboardStatus.textContent = Number(payload.kpi.records) === 0
            ? 'No records match the selected filters.'
            : `${integerFormat.format(payload.kpi.records)} records match the selected filters.`;
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        recordCount.textContent = 'Record count unavailable';
        dashboardStatus.textContent = `Could not load KPI data: ${error.message}`;
    } finally {
        activeControllers.delete(controller);
    }
}

function specFor(chart, payload) {
    const specPath = chart.spec_files.full;
    const moduleKey = `../social-media/${specPath}`;
    const module = specModules[moduleKey];
    if (!module) throw new Error(`Spec not found (${specPath})`);

    const spec = JSON.parse(JSON.stringify(module.default ?? module));
    spec.datasets = { ...(spec.datasets ?? {}) };

    for (const [datasetName, source] of Object.entries(chart.dataset_sources ?? {})) {
        if (source === 'data.rows') {
            spec.datasets[datasetName] = payload.data.rows;
        } else if (source.startsWith('meta.datasets.')) {
            const metaName = source.slice('meta.datasets.'.length);
            const dataset = payload.meta.datasets?.[metaName];
            if (!Array.isArray(dataset)) throw new Error(`Chart metadata does not provide dataset ${metaName}`);
            spec.datasets[datasetName] = dataset;
        }
    }

    return spec;
}

function payloadRecords(payload) {
    const records = [...(payload.data.rows ?? [])];
    for (const dataset of Object.values(payload.meta.datasets ?? {})) {
        if (Array.isArray(dataset)) records.push(...dataset);
    }

    return records;
}

function shortGroupLabel(value) {
    const match = value.match(/^(.*?) \(n = ([\d,]+)\)(; SMALL n)?$/);
    if (!match) return value;

    const name = match[1].replace(/ hours$/, 'h');
    return `${name} · n=${match[2]}${match[3] ? ' · small' : ''}`;
}

function expressionForLabels(labels) {
    const cases = Object.entries(labels).map(([full, short]) =>
        `datum.label === ${JSON.stringify(full)} ? ${JSON.stringify(short)} : `
    ).join('');

    return `${cases}datum.label`;
}

function expressionForHeaderLabels(labels) {
    const cases = Object.entries(labels).map(([full, short]) =>
        `(datum.label) === ${JSON.stringify(full)} ? ${JSON.stringify(short)} : `
    ).join('');

    return `${cases}(datum.label)`;
}

function labelMapForField(field, payload) {
    if (!['Group_Label', 'Comparison_Label'].includes(field)) return {};
    const labels = {};
    for (const row of payloadRecords(payload)) {
        const value = row[field];
        if (typeof value === 'string') labels[value] = shortGroupLabel(value);
    }

    return labels;
}

function sampleAxisValues(payload, field, limit = 5) {
    const values = [...new Set(payloadRecords(payload)
        .map((row) => row[field])
        .filter((value) => value !== null && value !== undefined))]
        .sort((left, right) => Number(left) - Number(right));
    if (values.length <= limit) return values;

    return [...new Set(Array.from({ length: limit }, (_, index) =>
        values[Math.round(index * (values.length - 1) / (limit - 1))]
    ))];
}

function configureEncoding(encoding, chartName, payload, narrow) {
    if (chartName === 'daily_usage_to_gender_and_device') {
        for (const channel of ['color', 'fill', 'stroke', 'size', 'shape']) {
            const definition = encoding[channel];
            if (definition?.field === 'Device_Type') definition.legend = null;
        }
    }

    for (const channel of ['x', 'y']) {
        const definition = encoding[channel];
        if (!definition || definition.axis === null) continue;

        if (channel === 'x'
            && definition.aggregate === 'count'
            && definition.field === 'Age'
            && ['daily_usage_sleep_duration_relation', 'daily_usage_mental_health_relation'].includes(chartName)) {
            definition.type = 'quantitative';
        }

        const axis = definition.axis ?? {};
        definition.axis = axis;
        axis.labelOverlap = axis.labelOverlap ?? 'greedy';

        if (narrow) {
            axis.labelFontSize = axis.labelFontSize ?? 10;
            axis.labelLimit = channel === 'y' ? 132 : 118;
            if (definition.type === 'quantitative') {
                axis.tickCount = Math.min(Number(axis.tickCount ?? 5), 5);
            } else {
                axis.labelAngle = chartName === 'corr_chart'
                    ? (channel === 'x' ? -55 : 0)
                    : (channel === 'x' ? -38 : (axis.labelAngle ?? 0));
            }

            if (channel === 'x' && definition.aggregate === 'count'
                && ['daily_usage_sleep_duration_relation', 'daily_usage_mental_health_relation'].includes(chartName)) {
                axis.title = 'Records';
                axis.titlePadding = 12;
                axis.labelPadding = 5;
                axis.labelFontSize = 9;
            }

            if (chartName === 'daily_usage_gpa_relation'
                && channel === 'x'
                && definition.field === 'Academic_Performance_GPA') {
                axis.title = 'GPA';
                axis.titlePadding = 9;
            }
        }

        if (chartName === 'corr_chart') {
            const short = {
                Age: 'Age',
                'Daily Usage (hours)': 'Daily use',
                'Weekend Extra Hours': 'Weekend extra',
                'Sleep Duration (hours)': 'Sleep duration',
                'Sleep Quality Score': 'Sleep quality',
                'Perceived Stress Score': 'Stress',
                'Mental Health Index': 'Mental health',
                'Academic Performance (GPA)': 'GPA',
            };
            axis.labelExpr = expressionForLabels(short);
            axis.labelLimit = channel === 'y' ? 94 : 132;
            axis.labelFontSize = narrow ? 9 : 11;
            if (channel === 'x') axis.labelAngle = narrow ? -55 : -35;
        }

        const groupLabelMap = labelMapForField(definition.field, payload);
        if (narrow && Object.keys(groupLabelMap).length > 0) {
            axis.labelExpr = expressionForLabels(groupLabelMap);
        }

        if (narrow && definition.field === 'Age' && definition.type === 'nominal' && definition.aggregate !== 'count') {
            const values = sampleAxisValues(payload, 'Age', 5);
            if (values.length > 0) axis.values = values;
        }
    }

    if (encoding.row?.field === 'Outcome_Label' && narrow) {
        const abbreviations = {
            'Sleep Duration (hours)': 'Sleep duration',
            'Mental Health Index': 'Mental health',
            'Perceived Stress Score': 'Stress',
            'Academic Performance (GPA)': 'GPA',
        };
        encoding.row.header = {
            ...(encoding.row.header ?? {}),
            labelExpr: expressionForHeaderLabels(abbreviations),
            labelLimit: 100,
            labelFontSize: 9,
        };
    }

    for (const channel of ['color', 'fill', 'stroke', 'size', 'shape']) {
        const definition = encoding[channel];
        if (!definition?.field || definition.legend === null || !narrow) continue;

        const priorLegend = definition.legend && typeof definition.legend === 'object'
            ? definition.legend
            : {};
        definition.legend = {
            ...priorLegend,
            orient: 'bottom',
            direction: 'horizontal',
            columns: priorLegend.columns ?? 3,
            labelLimit: 120,
            labelFontSize: priorLegend.labelFontSize ?? 10,
        };
    }
}

function firstEncoding(node) {
    if (node.encoding) return node.encoding;
    if (Array.isArray(node.layer)) {
        for (const layer of node.layer) {
            const encoding = firstEncoding(layer);
            if (encoding) return encoding;
        }
    }
    if (node.spec) return firstEncoding(node.spec);

    return null;
}

function valuesForField(field, encoding, payload) {
    const values = new Set();
    for (const row of payloadRecords(payload)) {
        if (row[field] !== null && row[field] !== undefined) values.add(String(row[field]));
    }
    if (Array.isArray(encoding?.sort)) {
        for (const value of encoding.sort) values.add(String(value));
    }
    if (field === 'Group_Label' || field === 'Comparison_Label') {
        return [...values].map(shortGroupLabel);
    }

    return [...values];
}

function yAxisReserve(encoding, payload, narrow) {
    const definition = encoding?.y;
    if (!definition || definition.axis === null) return 0;
    if (definition.type === 'quantitative' || definition.type === 'temporal') return narrow ? 56 : 66;
    if (narrow && definition.field === 'row') return 96;

    const labels = valuesForField(definition.field, definition, payload);
    const longest = labels.reduce((max, value) => Math.max(max, value.length), 8);
    const labelWidth = longest * (narrow ? 6.0 : 7.0) + 32;

    return Math.min(narrow ? 138 : 205, Math.max(narrow ? 72 : 96, labelWidth));
}

function rowHeaderReserve(encoding, narrow) {
    const row = encoding?.row;
    if (!row) return 0;
    if (row.field === 'Outcome_Label') return narrow ? 82 : 176;
    return narrow ? 100 : 160;
}

function visibleLegendReserve(encoding, payload, narrow) {
    if (narrow) return 0;
    let reserve = 0;
    for (const channel of ['color', 'fill', 'stroke', 'size', 'shape']) {
        const definition = encoding?.[channel];
        if (!definition?.field || definition.legend === null) continue;
        const legend = definition.legend;
        if (legend?.orient === 'bottom' || legend?.orient === 'top') continue;
        const labels = valuesForField(definition.field, definition, payload);
        const longest = labels.reduce((max, value) => Math.max(max, value.length), 8);
        const estimate = definition.type === 'quantitative'
            ? 84
            : Math.min(168, Math.max(92, longest * 6.6 + 38));
        reserve = Math.max(reserve, estimate);
    }

    return reserve;
}

function responsiveWidth(node, availableWidth, chartName, payload, narrow, reduction) {
    const encoding = firstEncoding(node) ?? {};
    const left = yAxisReserve(encoding, payload, narrow) + rowHeaderReserve(encoding, narrow);
    const right = visibleLegendReserve(encoding, payload, narrow);
    const genderDeviceSafety = narrow && chartName === 'daily_usage_to_gender_and_device' ? 14 : 0;
    const outerPadding = (narrow ? 18 : 26) + genderDeviceSafety + reduction;
    const width = Math.floor(availableWidth - left - right - outerPadding);

    return Math.max(32, width);
}

function configureResponsiveSpec(spec, chart, payload, availableWidth, reduction = 0, forceCompact = false) {
    const narrow = availableWidth < 680 || forceCompact;

    function configure(node) {
        if (!node || typeof node !== 'object') return;
        if (node.encoding) configureEncoding(node.encoding, chart.name, payload, narrow);
        if (node.layer) node.layer.forEach(configure);
        if (node.vconcat) node.vconcat.forEach(configure);
        if (node.hconcat) node.hconcat.forEach(configure);
        if (node.concat) node.concat.forEach(configure);
        if (node.spec) configure(node.spec);
    }

    function resize(node, slotWidth, inLayer = false) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node.layer)) {
            if (typeof node.width === 'number') {
                node.width = responsiveWidth(node, slotWidth, chart.name, payload, narrow, reduction);
            }
            node.layer.forEach((layer) => resize(layer, slotWidth, true));
            return;
        }

        const compositions = ['vconcat', 'hconcat', 'concat'].filter((key) => Array.isArray(node[key]));
        if (compositions.length > 0) {
            if (typeof node.width === 'number') {
                node.width = responsiveWidth(node, slotWidth, chart.name, payload, narrow, reduction);
            }
            for (const key of compositions) {
                const children = node[key];
                const childWidth = key === 'hconcat'
                    ? (slotWidth - 18 * (children.length - 1)) / children.length
                    : slotWidth;
                children.forEach((child) => resize(child, childWidth));
            }
            return;
        }

        if (node.spec) {
            if (typeof node.width === 'number') {
                node.width = responsiveWidth(node, slotWidth, chart.name, payload, narrow, reduction);
            }
            resize(node.spec, slotWidth);
            return;
        }

        if (typeof node.width === 'number' || (node.mark && !inLayer)) {
            node.width = responsiveWidth(node, slotWidth, chart.name, payload, narrow, reduction);
        }
    }

    configure(spec);
    resize(spec, availableWidth);

    return spec;
}

async function getVegaEmbed() {
    if (vegaEmbedPromise === null) {
        vegaEmbedPromise = import('vega-embed').then((module) => module.default);
    }

    return vegaEmbedPromise;
}

function renderedSvgOverflow(mount, card) {
    const svg = mount.querySelector('.vega-embed svg') ?? mount.querySelector('svg');
    if (!svg) return null;

    const cardRect = card.getBoundingClientRect();
    const cardStyle = window.getComputedStyle(card);
    const contentLeft = cardRect.left + (Number.parseFloat(cardStyle.borderLeftWidth) || 0);
    const contentRight = cardRect.right - (Number.parseFloat(cardStyle.borderRightWidth) || 0);
    let actualLeft = Number.POSITIVE_INFINITY;
    let actualRight = Number.NEGATIVE_INFINITY;

    for (const node of [svg, ...svg.querySelectorAll('*')]) {
        if (typeof node.getBoundingClientRect !== 'function') continue;
        const style = window.getComputedStyle(node);
        if (style.display === 'none' || style.visibility === 'hidden') continue;

        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        actualLeft = Math.min(actualLeft, rect.left);
        actualRight = Math.max(actualRight, rect.right);
    }

    if (!Number.isFinite(actualLeft) || !Number.isFinite(actualRight)) return null;

    return {
        left: Math.max(0, contentLeft - actualLeft),
        right: Math.max(0, actualRight - contentRight),
        width: actualRight - actualLeft,
        available: contentRight - contentLeft,
    };
}

function waitForSvgLayout() {
    return new Promise((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    });
}

function disposeChart(state) {
    if (state.embed) {
        try {
            state.embed.finalize();
        } catch {
            // The view may already have been finalized after a rapid filter change.
        }
    }
    state.embed = null;
    state.mount.replaceChildren();
}

function invalidateCharts() {
    generation += 1;
    clearTimeout(resizeTimer);
    cancelResponsiveRedrawQueue();
    for (const controller of activeControllers) controller.abort();
    activeControllers.clear();

    for (const state of chartStates) {
        disposeChart(state);
        state.payload = null;
        state.loaded = false;
        state.pending = false;
        state.pendingId = null;
        state.needsLayout = false;
        state.card.classList.remove('is-layout-stale');
        state.title.textContent = titleForChart(state.chart);
        state.subtitle.textContent = '';
        setChartStatus(state, 'Loading chart…', 'loading');
    }

    return generation;
}

async function loadChart(state, token) {
    if (state.loaded || state.pending || token !== generation) return;
    const requestId = Symbol('chart-request');
    state.pending = true;
    state.pendingId = requestId;
    setChartStatus(state, 'Loading chart data…', 'loading');
    const controller = beginRequest();

    try {
        const payload = await fetchJson(makeApiUrl(`/api/social-media/charts/${encodeURIComponent(state.chart.name)}`), controller);
        if (token !== generation) return;

        state.payload = payload;
        state.title.textContent = payload.meta.title ?? titleForChart(state.chart);
        state.subtitle.textContent = formatSubtitle(payload.meta.subtitle);

        if (Number(payload.meta.n_total) === 0) {
            setChartStatus(state, 'No data for the selected filters.', 'empty');
            state.loaded = true;
            return;
        }

        state.pending = false;
        state.pendingId = null;
        await renderChart(state, payload, token);
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        setChartStatus(state, `Could not load chart data: ${error.message}`, 'error');
        state.loaded = true;
    } finally {
        if (state.pendingId === requestId) {
            state.pending = false;
            state.pendingId = null;
        }
        activeControllers.delete(controller);
    }
}

async function renderChart(state, payload, token) {
    if (state.pending || token !== generation) return;
    if (sidebarAnimationActive) {
        state.needsLayout = true;
        state.card.classList.add('is-layout-stale');
        return;
    }
    const renderId = Symbol('chart-render');
    state.pending = true;
    state.pendingId = renderId;
    setChartStatus(state, 'Rendering chart…', 'loading');
    const renderLayoutVersion = layoutVersion;

    try {
        const measuredWidth = state.mount.getBoundingClientRect().width || state.card.getBoundingClientRect().width - 24;
        const width = Math.max(1, measuredWidth);
        const vegaEmbed = await getVegaEmbed();
        if (token !== generation) return;
        if (renderLayoutVersion !== layoutVersion) {
            state.needsLayout = true;
            scheduleResponsiveRedraw();
            return;
        }

        let reduction = 0;
        const maxFitPasses = 5;
        let acceptedEmbed = null;

        for (let pass = 0; pass < maxFitPasses; pass += 1) {
            const spec = configureResponsiveSpec(
                specFor(state.chart, payload),
                state.chart,
                payload,
                width,
                reduction,
                pass >= 2,
            );
            const embed = await vegaEmbed(state.mount, spec, {
                actions: false,
                renderer: 'svg',
            });
            await waitForSvgLayout();

            if (token !== generation || renderLayoutVersion !== layoutVersion) {
                embed.finalize();
                if (token === generation) {
                    state.needsLayout = true;
                    scheduleResponsiveRedraw();
                }
                return;
            }

            const overflow = renderedSvgOverflow(state.mount, state.card);
            if (!overflow || Math.max(overflow.left, overflow.right) <= 1) {
                acceptedEmbed = embed;
                break;
            }

            if (pass === maxFitPasses - 1) {
                acceptedEmbed = embed;
                break;
            }

            embed.finalize();
            state.mount.replaceChildren();
            reduction += Math.ceil(Math.max(overflow.left, overflow.right, overflow.width - overflow.available)) + 3;
        }

        state.embed = acceptedEmbed;
        state.loaded = true;
        state.needsLayout = false;
        state.card.classList.remove('is-layout-stale');
        setChartStatus(state, '');
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        if (renderLayoutVersion !== layoutVersion) {
            state.needsLayout = true;
            scheduleResponsiveRedraw();
            return;
        }
        setChartStatus(state, `Could not render chart: ${error.message}`, 'error');
        state.loaded = true;
        state.needsLayout = false;
        state.card.classList.remove('is-layout-stale');
    } finally {
        if (state.pendingId === renderId) {
            state.pending = false;
            state.pendingId = null;
        }
        if (state.needsLayout && token === generation) scheduleResponsiveRedraw();
    }
}

function isCardVisible(card) {
    const bounds = card.getBoundingClientRect();
    return bounds.top < window.innerHeight && bounds.bottom > 0;
}

function enqueueResponsiveRedraw(state, token = generation) {
    if (!state.needsLayout || !state.payload || state.pending || Number(state.payload.meta.n_total) === 0) return;
    if (!responsiveRedrawQueue.some((item) => item.state === state && item.token === token)) {
        responsiveRedrawQueue.push({ state, token });
    }
    drainResponsiveRedrawQueue();
}

function drainResponsiveRedrawQueue() {
    if (responsiveRedrawPromise || sidebarAnimationActive) return;
    const queueVersion = responsiveRedrawVersion;

    responsiveRedrawPromise = (async () => {
        while (responsiveRedrawQueue.length > 0
            && queueVersion === responsiveRedrawVersion
            && !sidebarAnimationActive) {
            const { state, token } = responsiveRedrawQueue.shift();
            if (token !== generation || !state.needsLayout || !state.payload || state.pending
                || Number(state.payload.meta.n_total) === 0) continue;

            disposeChart(state);
            state.loaded = false;
            await renderChart(state, state.payload, token);

            if (queueVersion !== responsiveRedrawVersion || token !== generation) break;
            if (responsiveRedrawQueue.length > 0) {
                await new Promise((resolve) => window.setTimeout(resolve, REDRAW_STAGGER_MS));
            }
        }
    })().finally(() => {
        responsiveRedrawPromise = null;
        if (responsiveRedrawQueue.length > 0 && !sidebarAnimationActive) drainResponsiveRedrawQueue();
    });
}

function scheduleResponsiveRedraw(delay = 180) {
    if (sidebarAnimationActive) return;
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
        if (sidebarAnimationActive) return;
        const token = generation;
        for (const state of chartStates) {
            if (!state.needsLayout || !state.payload || state.pending || Number(state.payload.meta.n_total) === 0) continue;
            if (isCardVisible(state.card)) {
                enqueueResponsiveRedraw(state, token);
            } else if (chartObserver) {
                chartObserver.unobserve(state.card);
                chartObserver.observe(state.card);
            }
        }
    }, delay);
}

function handleViewportResize() {
    layoutVersion += 1;
    if (!sidebarAnimationActive) cancelResponsiveRedrawQueue();
    for (const state of chartStates) {
        if (state.embed || (state.pending && state.payload)) {
            state.needsLayout = true;
            state.card.classList.add('is-layout-stale');
        }
    }
    if (!sidebarAnimationActive) scheduleResponsiveRedraw();
}

window.addEventListener('resize', handleViewportResize, { passive: true });

function isNearViewport(card) {
    const bounds = card.getBoundingClientRect();
    const margin = 800;
    return bounds.top < window.innerHeight + margin && bounds.bottom > -margin;
}

function loadNearCharts(token = generation) {
    if (!('IntersectionObserver' in window)) {
        chartStates.forEach((state) => loadChart(state, token));
        return;
    }

    chartStates.filter((state) => isNearViewport(state.card)).forEach((state) => loadChart(state, token));
}

const chartObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                if (!filtersReady) continue;
                const state = chartStates.find((item) => item.card === entry.target);
                if (!state) continue;
                if (state.needsLayout && state.payload) {
                    enqueueResponsiveRedraw(state, generation);
                } else {
                    loadChart(state, generation);
                }
            }
        }
    }, { rootMargin: '800px 0px' })
    : null;

function scheduleFilterRefresh() {
    const token = invalidateCharts();
    updateActiveFilterCount();
    filterError.textContent = '';
    dashboardStatus.textContent = 'Loading filtered results…';
    if (chartObserver) {
        for (const state of chartStates) {
            chartObserver.unobserve(state.card);
            chartObserver.observe(state.card);
        }
    }

    clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
        if (token !== generation) return;
        loadKpis(token);
        loadNearCharts(token);
    }, 120);
}

resetButton.addEventListener('click', () => {
    for (const checkbox of filterGroups.querySelectorAll('input:checked')) checkbox.checked = false;
    scheduleFilterRefresh();
});

async function initialize() {
    buildKpiCards();
    buildChartCards();
    if (chartObserver) chartStates.forEach((state) => chartObserver.observe(state.card));

    try {
        const controller = beginRequest();
        const payload = await fetchJson('/api/social-media/filters', controller);
        activeControllers.delete(controller);
        if (!Array.isArray(payload.filters) || payload.filters.length !== 7) {
            throw new Error('The filter endpoint did not return seven groups.');
        }
        buildFilterControls(payload.filters);
        filtersReady = true;
        scheduleFilterRefresh();
    } catch (error) {
        filterError.textContent = `Could not load filter options: ${error.message}`;
        filterCountLabel.textContent = 'Unavailable';
        dashboardStatus.textContent = 'The dashboard cannot start until filter options load.';
    }
}

initialize();
