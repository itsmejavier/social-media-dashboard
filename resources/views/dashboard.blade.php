<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#f5f7fa">
    <title>Impact of Social Media on Life</title>
    @vite(['resources/css/app.css', 'resources/js/dashboard.js'])
</head>
<body class="dashboard-body">
    <div class="dashboard-layout" id="dashboard-layout">
        <aside class="dashboard-sidebar" id="dashboard-sidebar" aria-label="Primary navigation">
            <button class="sidebar-close" id="sidebar-close" type="button" aria-label="Close navigation" title="Close navigation">
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="m6 6 12 12M18 6 6 18"></path>
                </svg>
            </button>
            <a class="sidebar-brand" href="/dashboard" aria-label="Impact of Social Media on Life dashboard">
                <span class="sidebar-brand-mark" aria-hidden="true">SM</span>
                <span class="sidebar-brand-copy">Social Impact</span>
            </a>

            <nav class="sidebar-nav">
                <a class="sidebar-link is-active" href="/dashboard" aria-current="page" aria-label="Dashboard">
                    <span class="sidebar-icon" aria-hidden="true">▦</span>
                    <span class="sidebar-link-copy">Dashboard</span>
                </a>
                <span class="sidebar-link is-disabled" aria-disabled="true" aria-label="Chatbot, coming soon">
                    <span class="sidebar-icon" aria-hidden="true">◌</span>
                    <span class="sidebar-link-copy">Chatbot</span>
                    <span class="coming-soon">Coming soon</span>
                </span>
            </nav>
        </aside>

        <button class="sidebar-backdrop" id="sidebar-backdrop" type="button" aria-label="Close navigation menu" hidden></button>

        <div class="dashboard-main">
            <header class="dashboard-topbar">
                <button
                    class="sidebar-toggle"
                    id="sidebar-toggle"
                    type="button"
                    aria-controls="dashboard-sidebar"
                    aria-expanded="true"
                    aria-label="Hide sidebar"
                    title="Hide sidebar"
                >
                    <svg class="sidebar-toggle-chevron" viewBox="0 0 28 24" aria-hidden="true" focusable="false">
                        <path d="m14 5-7 7 7 7M21 5l-7 7 7 7"></path>
                    </svg>
                    <svg class="sidebar-toggle-hamburger" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                        <path d="M4 6h16M4 12h16M4 18h16"></path>
                    </svg>
                </button>
                <p class="topbar-label">Social Media Impact Dashboard</p>
            </header>

            <main class="dashboard-shell">
                <header class="page-header">
                    <p class="eyebrow">Social Media Survey</p>
                    <h1>Impact of Social Media on Life</h1>
                    <p class="page-intro">Explore descriptive relationships between social media use and selected life outcomes. Observed relationships do not establish cause and effect.</p>
                </header>

                <section class="controls-panel" aria-label="Filters and record count">
                    <details id="filters-panel">
                        <summary>
                            <span>Filters</span>
                            <span class="active-filter-count" id="filter-count-label" aria-live="polite">0 active</span>
                        </summary>
                        <p class="filter-help">Select one or more values. A group with no selection does not limit the data.</p>
                        <div id="filter-groups" class="filter-groups" aria-live="polite"></div>
                        <div class="filter-actions">
                            <button id="reset-filters" class="button button-secondary" type="button" disabled>Reset filters</button>
                            <p id="filter-error" class="inline-error" role="alert"></p>
                        </div>
                    </details>
                    <p id="dashboard-status" class="dashboard-status" role="status" aria-live="polite">Loading dashboard…</p>
                </section>

                <section class="kpi-section" aria-labelledby="kpi-heading">
                    <div class="section-heading">
                        <div>
                            <p class="section-kicker">At a glance</p>
                            <h2 id="kpi-heading">Summary</h2>
                        </div>
                        <p id="record-count" class="record-count">Loading record count…</p>
                    </div>
                    <div id="kpi-grid" class="kpi-grid"></div>
                </section>

                <div id="charts-root" class="charts-root" aria-live="polite"></div>
                <noscript>This dashboard needs JavaScript to load filters and charts.</noscript>
            </main>
        </div>
    </div>
</body>
</html>
