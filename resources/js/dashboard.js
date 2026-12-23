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

const filterDefinitions = new Map();
const chartStates = [];
const activeControllers = new Set();
let generation = 0;
let refreshTimer = null;
let filtersReady = false;
let vegaEmbedPromise = null;
let layoutVersion = 0;
let resizeTimer = null;

const element = (tag, className = '', text = undefined) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};

const humanize = (name) => name.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const integerFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

function numberFormat(value, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';

    return new Intl.NumberFormat('id-ID', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(Number(value));
}

function buildKpiCards() {
    const definitions = [
        ['Records', 'records', ''],
        ['Daily Usage Hours', 'daily-usage', ''],
        ['Sleep Duration', 'sleep-duration', ''],
        ['Mental Health Index', 'mental-health', ''],
        ['Perceived Stress', 'stress', ''],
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
        const title = element('h3', '', humanize(chart.name));
        const subtitle = element('p', 'chart-subtitle');
        header.append(title, subtitle);
        const status = element('p', 'chart-status', 'Menunggu area chart…');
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
            label.append(checkbox, document.createTextNode(option.label));
            options.append(label);
        });

        fieldset.append(options);
        filterGroups.append(fieldset);
        filterDefinitions.set(definition.name, fieldset);
    }

    filterCountLabel.textContent = `(${definitions.length} pilihan)`;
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
    recordCount.textContent = `${integerFormat.format(records)} dari ${integerFormat.format(total)} record`;

    document.getElementById('kpi-records-value').textContent = integerFormat.format(records);
    document.getElementById('kpi-records-detail').textContent = `dari ${integerFormat.format(total)} total record`;

    document.getElementById('kpi-daily-usage-value').textContent = `${numberFormat(kpi.daily_usage.mean)} jam`;
    document.getElementById('kpi-daily-usage-detail').textContent = `Median ${numberFormat(kpi.daily_usage.median)} jam · valid n ${integerFormat.format(kpi.daily_usage.n_valid)}`;

    const metricCards = [
        ['sleep-duration', kpi.sleep_duration],
        ['mental-health', kpi.mental_health],
        ['stress', kpi.stress],
        ['gpa', kpi.gpa],
    ];
    for (const [id, metric] of metricCards) {
        const unit = id === 'sleep-duration' ? ' jam' : '';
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
    recordCount.textContent = 'Memuat jumlah record…';

    try {
        const payload = await fetchJson(makeApiUrl('/api/social-media/kpi'), controller);
        if (token !== generation) return;
        updateKpis(payload);
        dashboardStatus.textContent = Number(payload.kpi.records) === 0
            ? 'Tidak ada data untuk kombinasi filter ini.'
            : `${integerFormat.format(payload.kpi.records)} record sesuai filter.`;
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        recordCount.textContent = 'Jumlah record gagal dimuat';
        dashboardStatus.textContent = `Gagal memuat KPI: ${error.message}`;
    } finally {
        activeControllers.delete(controller);
    }
}

function specFor(chart, payload) {
    const specPath = chart.spec_files.full;
    const moduleKey = `../social-media/${specPath}`;
    const module = specModules[moduleKey];
    if (!module) throw new Error(`Spec tidak ditemukan (${specPath})`);

    const spec = JSON.parse(JSON.stringify(module.default ?? module));
    spec.datasets = { ...(spec.datasets ?? {}) };

    for (const [datasetName, source] of Object.entries(chart.dataset_sources ?? {})) {
        if (source === 'data.rows') {
            spec.datasets[datasetName] = payload.data.rows;
        } else if (source.startsWith('meta.datasets.')) {
            const metaName = source.slice('meta.datasets.'.length);
            const dataset = payload.meta.datasets?.[metaName];
            if (!Array.isArray(dataset)) throw new Error(`Meta tidak menyediakan dataset ${metaName}`);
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

        if (narrow && definition.field === 'Age' && definition.type === 'nominal') {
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
            labelExpr: expressionForLabels(abbreviations),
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
    for (const controller of activeControllers) controller.abort();
    activeControllers.clear();

    for (const state of chartStates) {
        disposeChart(state);
        state.payload = null;
        state.loaded = false;
        state.pending = false;
        state.pendingId = null;
        state.needsLayout = false;
        state.title.textContent = humanize(state.chart.name);
        state.subtitle.textContent = '';
        state.status.classList.remove('error');
        state.status.textContent = 'Menunggu data filter…';
    }

    return generation;
}

async function loadChart(state, token) {
    if (state.loaded || state.pending || token !== generation) return;
    const requestId = Symbol('chart-request');
    state.pending = true;
    state.pendingId = requestId;
    state.status.classList.remove('error');
    state.status.textContent = 'Memuat chart…';
    const controller = beginRequest();

    try {
        const payload = await fetchJson(makeApiUrl(`/api/social-media/charts/${encodeURIComponent(state.chart.name)}`), controller);
        if (token !== generation) return;

        state.payload = payload;
        state.title.textContent = payload.meta.title ?? humanize(state.chart.name);
        state.subtitle.textContent = formatSubtitle(payload.meta.subtitle);

        if (Number(payload.meta.n_total) === 0) {
            state.status.textContent = 'Tidak ada data';
            state.loaded = true;
            return;
        }

        state.pending = false;
        state.pendingId = null;
        await renderChart(state, payload, token);
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        state.status.classList.add('error');
        state.status.textContent = `Gagal memuat chart: ${error.message}`;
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
    const renderId = Symbol('chart-render');
    state.pending = true;
    state.pendingId = renderId;
    state.status.classList.remove('error');
    state.status.textContent = 'Memuat chart…';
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
        state.status.textContent = '';
    } catch (error) {
        if (token !== generation || error.name === 'AbortError') return;
        if (renderLayoutVersion !== layoutVersion) {
            state.needsLayout = true;
            scheduleResponsiveRedraw();
            return;
        }
        state.status.classList.add('error');
        state.status.textContent = `Gagal memuat chart: ${error.message}`;
        state.loaded = true;
    } finally {
        if (state.pendingId === renderId) {
            state.pending = false;
            state.pendingId = null;
        }
        if (state.needsLayout && token === generation) scheduleResponsiveRedraw();
    }
}

function scheduleResponsiveRedraw() {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
        const token = generation;
        for (const state of chartStates) {
            if (!state.needsLayout || !state.payload || state.pending || Number(state.payload.meta.n_total) === 0) continue;
            disposeChart(state);
            state.loaded = false;
            state.needsLayout = false;
            void renderChart(state, state.payload, token);
        }
    }, 180);
}

function handleViewportResize() {
    layoutVersion += 1;
    for (const state of chartStates) {
        if (state.embed || (state.pending && state.payload)) state.needsLayout = true;
    }
    scheduleResponsiveRedraw();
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
                if (state) loadChart(state, generation);
            }
        }
    }, { rootMargin: '800px 0px' })
    : null;

function scheduleFilterRefresh() {
    const token = invalidateCharts();
    filterError.textContent = '';
    dashboardStatus.textContent = 'Memuat hasil filter…';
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
            throw new Error('Endpoint filter tidak mengembalikan tujuh kelompok.');
        }
        buildFilterControls(payload.filters);
        filtersReady = true;
        scheduleFilterRefresh();
    } catch (error) {
        filterError.textContent = `Gagal memuat pilihan filter: ${error.message}`;
        filterCountLabel.textContent = '(filter tidak tersedia)';
        dashboardStatus.textContent = 'Dashboard tidak dapat dimulai sebelum pilihan filter berhasil dimuat.';
    }
}

initialize();
