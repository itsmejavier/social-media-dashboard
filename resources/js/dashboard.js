import manifest from '../social-media/manifest.json';
import '../css/dashboard.css';
import './dashboard-navigation.js';
import { readDashboardFilters, queryForFilters, writeDashboardFilters } from './chat-session.js';

const specModules = import.meta.glob('../social-media/specs/*.vl.json', { eager: true });
const filterGroups = document.getElementById('filter-groups');
const filterError = document.getElementById('filter-error');
const filterCountLabel = document.getElementById('filter-count-label');
const activeFilterChips = document.getElementById('active-filter-chips');
const resetButton = document.getElementById('reset-filters');
const dashboardStatus = document.getElementById('dashboard-status');
const recordCount = document.getElementById('record-count');
const kpiGrid = document.getElementById('kpi-grid');
const chartsRoot = document.getElementById('charts-root');
const dashboardLayout = document.getElementById('dashboard-layout');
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
    ['usage_hist', 'Daily Social Media Use Distribution'],
    ['daily_usage_gpa_relation', 'Daily Social Media Use and GPA'],
    ['daily_usage_sleep_duration_relation', 'Daily Social Media Use and Sleep Duration'],
    ['daily_usage_mental_health_relation', 'Daily Social Media Use and Mental Health'],
    ['impact_by_usage', 'Overall Impact by Daily Use Category'],
    ['outcome_distributions_by_usage', 'Outcome Distributions by Daily Use Category'],
    ['late_night_impact', 'Overall Impact by Late-Night Use'],
    ['late_night_numeric_outcomes', 'Sleep, Stress, GPA, and Mental Health by Late-Night Use'],
    ['platform_impact', 'Overall Impact by Primary Platform'],
    ['academic_and_platform_comp', 'Academic Level Across Primary Platforms'],
    ['stress_by_comparison', 'Perceived Stress by Social Comparison Frequency'],
    ['daily_usage_sleep_quality_relation', 'Sleep Quality and Daily Social Media Use'],
    ['weekend_hist', 'Extra Weekend Social Media Use Distribution'],
    ['daily_usage_to_gender_and_device', 'Mean Daily Use by Gender and Device Type'],
    ['corr_chart', 'Pairwise Correlations Across Survey Measures'],
]);
const titleForChart = (chart) => chartTitles.get(chart.name) ?? humanize(chart.name);
const integerFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const kpiIconPaths = {
    records: ['M7 3.5h7l4 4v13H7z', 'M14 3.5v4h4', 'M10 12h5m-5 3h5'],
    'daily-usage': ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z', 'M12 7v5l3.5 2'],
    'sleep-duration': ['M18.6 14.8A7.8 7.8 0 0 1 9.2 5.4a7.8 7.8 0 1 0 9.4 9.4Z', 'M17.5 5.5v3m-1.5-1.5h3'],
    'mental-health': ['M12 20s-7.5-4.4-7.5-10a4.2 4.2 0 0 1 7.5-2.6A4.2 4.2 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10Z', 'M8.5 12h2l1-2 1.5 4 1-2h1.5'],
    stress: ['M3 12h4l2-5 4 10 2-5h6'],
    gpa: ['m3 9 9-5 9 5-9 5-9-5Z', 'M6 11v5c3.5 2.5 8.5 2.5 12 0v-5', 'M21 9v6'],
    impact: ['M4 7h6m-6 5h11m-11 5h16', 'M17 5v4'],
};
const fixedCategoryStyles = {
    Academic_Level: {
        domain: ['High School', 'Undergraduate', 'Postgraduate'],
        range: ['#eb7f73', '#dc574d', '#ae1e2b'],
    },
    Device_Type: {
        domain: ['Smartphone', 'Tablet', 'Laptop/PC'],
        range: ['#eb7f73', '#dc574d', '#ae1e2b'],
    },
    Overall_Impact: {
        domain: ['Beneficial', 'Neutral', 'Negative'],
        range: ['#2171b5', '#969696', '#cb181d'],
    },
    Daily_Usage_Category: {
        domain: ['<3 hours', '3-<5 hours', '5-<7 hours', '7-<10 hours', '10+ hours'],
        range: ['#ef8a7c', '#e9695a', '#d94b3d', '#c52d2f', '#a50f15'],
    },
};
const tooltipTitleOverrides = new Map([
    ['Count of Records', 'Record count'],
    ['Number of Records', 'Record count'],
    ['Cell Count', 'Record count'],
    ['Group n', 'Group size (n)'],
    ['Valid n', 'Valid values (n)'],
    ['Pairwise Valid n', 'Pairwise valid n'],
    ['Small-n Status', 'Sample size'],
    ['Percentage', 'Share'],
]);
const countTooltipFields = new Set(['Count', 'Total', 'Group_N', 'Valid_N', 'pairwise_n', 'Cell_Count', 'Device_Count']);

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
    const activeInputs = [...filterGroups.querySelectorAll('input:checked')];
    const active = activeInputs.length;
    filterCountLabel.textContent = `${active} active`;
    activeFilterChips.replaceChildren();

    for (const input of activeInputs) {
        const fieldset = input.closest('fieldset');
        const groupName = fieldset?.querySelector('legend')?.textContent.trim() ?? humanize(input.name);
        const optionName = input.labels?.[0]?.textContent.trim() ?? input.value;
        const chip = element('span', 'filter-chip');
        const label = element('span', 'filter-chip-label', `${groupName}: ${optionName}`);
        const remove = element('button', 'filter-chip-remove', '×');
        const chipName = `${groupName}: ${optionName}`;
        chip.setAttribute('role', 'listitem');
        label.title = chipName;
        remove.type = 'button';
        remove.setAttribute('aria-label', `Remove ${chipName} filter`);
        remove.addEventListener('click', () => {
            input.checked = false;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        chip.append(label, remove);
        activeFilterChips.append(chip);
    }
}

function currentFilters() {
    return Object.fromEntries([...filterDefinitions].flatMap(([name, fieldset]) => {
        const values = [...fieldset.querySelectorAll('input:checked')].map((input) => input.value);
        return values.length ? [[name, values]] : [];
    }));
}

function isSidebarAnimating() {
    return dashboardLayout.classList.contains('is-sidebar-animating');
}

function cancelResponsiveRedrawQueue() {
    responsiveRedrawVersion += 1;
    responsiveRedrawQueue.length = 0;
}

function buildKpiCards() {
    const definitions = [
        ['Records', 'records', ''],
        ['Daily Usage', 'daily-usage', 'kpi-card-featured'],
        ['Sleep Duration', 'sleep-duration', ''],
        ['Mental Health Index', 'mental-health', ''],
        ['Perceived Stress Score', 'stress', ''],
        ['Academic Performance (GPA)', 'gpa', ''],
        ['Overall Impact', 'impact', 'impact-card'],
    ];

    for (const [title, id, className] of definitions) {
        const card = element('article', `kpi-card ${className}`.trim());
        const heading = element('h3', 'kpi-label');
        const label = element('span', '', title);
        heading.append(createKpiIcon(id), label);
        card.append(heading);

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

function createKpiIcon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('kpi-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    for (const pathData of kpiIconPaths[id] ?? []) {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathData);
        svg.append(path);
    }

    return svg;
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

    const savedFilters = readDashboardFilters();
    for (const [name, values] of Object.entries(savedFilters)) {
        const fieldset = filterDefinitions.get(name);
        if (!fieldset) continue;
        for (const checkbox of fieldset.querySelectorAll('input[type="checkbox"]')) {
            checkbox.checked = values.includes(checkbox.value);
        }
    }

    writeDashboardFilters(currentFilters());
    updateActiveFilterCount();
    resetButton.disabled = false;
}

function currentQuery() {
    return queryForFilters(currentFilters());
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
        const records = Number(payload.kpi.records ?? 0);
        const total = Number(payload.kpi.total_records ?? 0);
        dashboardStatus.classList.add('is-screen-reader-only');
        dashboardStatus.textContent = records === 0
            ? `No records match the selected filters. ${integerFormat.format(records)} of ${integerFormat.format(total)} records.`
            : `Filtered results updated. ${integerFormat.format(records)} of ${integerFormat.format(total)} records.`;
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        recordCount.textContent = 'Record count unavailable';
        dashboardStatus.classList.remove('is-screen-reader-only');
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

function conditionalDefinitions(definition) {
    if (!definition || typeof definition !== 'object') return [];
    const conditional = Array.isArray(definition.condition)
        ? definition.condition
        : (definition.condition && typeof definition.condition === 'object' ? [definition.condition] : []);

    return [definition, ...conditional].filter((candidate) => candidate && typeof candidate === 'object');
}

function configureCategoryEncodings(encoding, payload) {
    const visualChannels = ['x', 'y', 'color', 'fill', 'stroke', 'shape', 'size', 'xOffset', 'yOffset', 'row', 'column'];
    for (const channel of visualChannels) {
        for (const definition of conditionalDefinitions(encoding[channel])) {
            const style = fixedCategoryStyles[definition.field];
            if (!style) continue;

            const domain = [...style.domain];
            definition.sort = domain;
            if (!['color', 'fill', 'stroke'].includes(channel)) continue;

            const priorScale = definition.scale && typeof definition.scale === 'object'
                ? { ...definition.scale }
                : {};
            delete priorScale.scheme;
            definition.scale = { ...priorScale, domain, range: [...style.range] };

            if (definition.legend !== null) {
                const present = new Set(payloadRecords(payload)
                    .map((row) => row[definition.field])
                    .filter((value) => value !== null && value !== undefined)
                    .map(String));
                definition.legend = {
                    ...(definition.legend && typeof definition.legend === 'object' ? definition.legend : {}),
                    values: domain.filter((value) => present.has(value)),
                };
            }
        }
    }
}

function configureTooltips(encoding) {
    const tooltips = Array.isArray(encoding.tooltip)
        ? encoding.tooltip
        : (encoding.tooltip && typeof encoding.tooltip === 'object' ? [encoding.tooltip] : []);

    for (const tooltip of tooltips) {
        if (!tooltip || typeof tooltip !== 'object' || typeof tooltip.field !== 'string') continue;

        const title = tooltip.title ?? humanize(tooltip.field);
        tooltip.title = tooltipTitleOverrides.get(title) ?? title;
        const isCount = countTooltipFields.has(tooltip.field)
            || /count of records|number of records|record count|group n|valid n|pairwise valid n/i.test(title);
        const isPercentage = tooltip.field === 'Percentage' || String(tooltip.format ?? '').includes('%');

        if (isCount) {
            tooltip.format = ',d';
        } else if (isPercentage) {
            const format = String(tooltip.format ?? '.2%');
            const digits = format.match(/\.(\d+)%$/);
            tooltip.format = digits && Number(digits[1]) > 2
                ? format.replace(/\.(\d+)%$/, '.2%')
                : format;
        } else if (tooltip.type === 'quantitative' || tooltip.format || ['Age', 'Daily_Usage_Hours', 'Weekend_Extra_Hours'].includes(tooltip.field)) {
            const format = String(tooltip.format ?? ',.2f');
            const digits = format.match(/\.(\d+)f$/);
            tooltip.format = digits && Number(digits[1]) > 2
                ? format.replace(/\.(\d+)f$/, ',.2f')
                : format;
        }
    }
}

function configureEncoding(encoding, chartName, payload, narrow) {
    configureCategoryEncodings(encoding, payload);
    configureTooltips(encoding);

    if (chartName === 'daily_usage_to_gender_and_device') {
        for (const channel of ['color', 'fill', 'stroke', 'size', 'shape']) {
            const definition = encoding[channel];
            if (definition?.field === 'Device_Type') definition.legend = null;
        }
    }

    for (const channel of ['x', 'y']) {
        const definition = encoding[channel];
        if (!definition || definition.axis === null) continue;

        if (definition.aggregate === 'count') {
            definition.type = 'quantitative';
        }

        const axis = definition.axis ?? {};
        definition.axis = axis;
        axis.labelOverlap = axis.labelOverlap ?? 'greedy';
        const axisDescription = `${definition.field ?? ''} ${axis.title ?? ''}`;
        const isPercentageAxis = String(axis.format ?? '').includes('%');
        const isCountAxis = definition.aggregate === 'count'
            || /count|record|valid n|group n|pairwise/i.test(axisDescription);

        if (definition.type === 'quantitative' && (isPercentageAxis || isCountAxis)) {
            const isAgeCountPanel = channel === 'x'
                && definition.aggregate === 'count'
                && ['daily_usage_sleep_duration_relation', 'daily_usage_mental_health_relation'].includes(chartName);
            const maximumTicks = isPercentageAxis ? 4 : (isAgeCountPanel ? 4 : 5);
            axis.tickCount = Math.min(Number(axis.tickCount ?? maximumTicks), narrow ? Math.min(4, maximumTicks) : maximumTicks);
            axis.labelOverlap = 'greedy';
            if (isCountAxis && !isPercentageAxis && axis.format === undefined) axis.format = ',d';
        }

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
                'Daily Usage (hours)': 'Daily Use',
                'Weekend Extra Hours': 'Weekend Extra',
                'Sleep Duration (hours)': 'Sleep Duration',
                'Sleep Quality Score': 'Sleep Quality',
                'Perceived Stress Score': 'Stress',
                'Mental Health Index': 'Mental Health',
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
        for (const definition of conditionalDefinitions(encoding[channel])) {
            if (!definition.field || definition.legend === null || !narrow) continue;

            const priorLegend = definition.legend && typeof definition.legend === 'object'
                ? definition.legend
                : {};
            definition.legend = {
                ...priorLegend,
                orient: 'bottom',
                direction: 'horizontal',
                columns: Math.min(Number(priorLegend.columns ?? 2), 2),
                labelLimit: 104,
                labelFontSize: Math.min(Number(priorLegend.labelFontSize ?? 10), 10),
                ...(definition.type === 'quantitative' ? {
                    gradientLength: Math.min(Number(priorLegend.gradientLength ?? 140), 140),
                } : {}),
            };
        }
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
        for (const definition of conditionalDefinitions(encoding?.[channel])) {
            if (!definition.field || definition.legend === null) continue;
            const legend = definition.legend;
            if (legend?.orient === 'bottom' || legend?.orient === 'top') continue;
            const labels = valuesForField(definition.field, definition, payload);
            const longest = labels.reduce((max, value) => Math.max(max, value.length), 8);
            const estimate = definition.type === 'quantitative'
                ? 84
                : Math.min(168, Math.max(92, longest * 6.6 + 38));
            reserve = Math.max(reserve, estimate);
        }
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

function constrainGenderDeviceErrorCaps(node, chartName) {
    if (!node || typeof node !== 'object') return;
    if (chartName === 'daily_usage_to_gender_and_device' && Array.isArray(node.layer)) {
        const barLayer = node.layer.find((layer) => layer.mark?.type === 'bar' && layer.encoding?.x?.field === 'Gender');
        const errorLayer = node.layer.find((layer) => layer.mark?.type === 'errorbar');
        if (barLayer && errorLayer && typeof node.width === 'number') {
            const barMark = typeof barLayer.mark === 'object' ? barLayer.mark : {};
            const errorMark = typeof errorLayer.mark === 'object' ? errorLayer.mark : {};
            const groupSlotWidth = node.width / (4 * 3);
            const barSize = Math.max(2, Math.min(Number(barMark.size ?? 30), groupSlotWidth * 0.72));
            const priorTicks = errorMark.ticks && typeof errorMark.ticks === 'object'
                ? errorMark.ticks
                : {};
            barLayer.mark = { ...barMark, size: barSize };
            errorLayer.mark = {
                ...errorMark,
                ticks: {
                    ...priorTicks,
                    size: Math.min(Number(priorTicks.size ?? barSize * 0.6), barSize * 0.65),
                },
            };
        }
    }

    for (const key of ['layer', 'vconcat', 'hconcat', 'concat']) {
        if (Array.isArray(node[key])) node[key].forEach((child) => constrainGenderDeviceErrorCaps(child, chartName));
    }
    if (node.spec) constrainGenderDeviceErrorCaps(node.spec, chartName);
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
    constrainGenderDeviceErrorCaps(spec, chart.name);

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
        state.title.textContent = titleForChart(state.chart);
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
    if (isSidebarAnimating()) {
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
    if (responsiveRedrawPromise || isSidebarAnimating()) return;
    const queueVersion = responsiveRedrawVersion;

    responsiveRedrawPromise = (async () => {
        while (responsiveRedrawQueue.length > 0
            && queueVersion === responsiveRedrawVersion
            && !isSidebarAnimating()) {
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
        if (responsiveRedrawQueue.length > 0 && !isSidebarAnimating()) drainResponsiveRedrawQueue();
    });
}

function scheduleResponsiveRedraw(delay = 180) {
    if (isSidebarAnimating()) return;
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
        if (isSidebarAnimating()) return;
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
    if (!isSidebarAnimating()) cancelResponsiveRedrawQueue();
    for (const state of chartStates) {
        if (state.embed || (state.pending && state.payload)) {
            state.needsLayout = true;
            state.card.classList.add('is-layout-stale');
        }
    }
    if (!isSidebarAnimating()) scheduleResponsiveRedraw();
}

window.addEventListener('resize', handleViewportResize, { passive: true });
window.addEventListener('dashboard-sidebar-transition-start', () => {
    window.clearTimeout(resizeTimer);
    cancelResponsiveRedrawQueue();
});
window.addEventListener('dashboard-sidebar-layout-change', handleViewportResize);
window.addEventListener('dashboard-sidebar-layout-settled', () => scheduleResponsiveRedraw(0));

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
    writeDashboardFilters(currentFilters());
    filterError.textContent = '';
    dashboardStatus.classList.remove('is-screen-reader-only');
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
        dashboardStatus.classList.remove('is-screen-reader-only');
        dashboardStatus.textContent = 'The dashboard cannot start until filter options load.';
    }
}

initialize();
