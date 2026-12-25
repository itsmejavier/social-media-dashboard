@extends('layouts.dashboard')

@section('document-title', 'Impact of Social Media on Life')
@section('active-page', 'dashboard')
@section('topbar-label', 'Social Media Impact Dashboard')

@section('page-assets')
    @vite('resources/js/dashboard.js')
@endsection

@section('content')
    <header class="page-header">
        <p class="eyebrow">Social Media Survey</p>
        <h1>Impact of Social Media on Life</h1>
        <p class="page-intro">Explore descriptive relationships between social media use and selected life outcomes. Observed relationships do not establish cause and effect.</p>
        <svg class="page-header-art" viewBox="0 0 360 200" aria-hidden="true" focusable="false">
            <path d="M0 151c47-36 89-46 137-17 46 28 92 34 223-40v106H0z" fill="var(--color-coral-soft)" opacity=".78"></path>
            <path d="M0 174c62-32 106-30 155-8 48 22 105-1 205-45v79H0z" fill="var(--color-coral)" opacity=".18"></path>
            <path d="M242 165c22-31 33-67 31-108m0 38c-20-4-32-17-33-37 20 1 34 13 33 37m1 1c20-13 39-12 54 3-14 17-32 18-54-3m-1 19c-18-12-23-29-15-47 18 8 25 23 15 47m1-24c16-18 34-22 52-10-10 20-28 25-52 10" fill="none" stroke="var(--color-accent)" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" opacity=".48"></path>
        </svg>
    </header>

    <section class="controls-panel" aria-label="Filters and record count">
        <div class="filter-toolbar">
            <details id="filters-panel">
                <summary>
                    <svg class="filter-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                        <path d="M4 6h16M7 12h10m-7 6h4"></path>
                        <circle cx="8" cy="6" r="1.5"></circle>
                        <circle cx="15" cy="12" r="1.5"></circle>
                        <circle cx="12" cy="18" r="1.5"></circle>
                    </svg>
                    <span>Filters</span>
                    <span class="active-filter-count" id="filter-count-label" aria-live="polite">0 active</span>
                </summary>
                <div class="filter-panel-content">
                    <p class="filter-help">Select one or more values. A group with no selection does not limit the data.</p>
                    <div id="filter-groups" class="filter-groups" aria-live="polite"></div>
                    <div class="filter-actions">
                        <button id="reset-filters" class="button button-secondary" type="button" disabled>Reset filters</button>
                        <p id="filter-error" class="inline-error" role="alert"></p>
                    </div>
                </div>
            </details>
            <div id="active-filter-chips" class="active-filter-chips" role="list" aria-label="Active filters"></div>
            <p id="record-count" class="record-count" role="status" aria-live="polite">Loading record count…</p>
        </div>
        <p id="dashboard-status" class="dashboard-status" role="status" aria-live="polite">Loading dashboard…</p>
    </section>

    <section class="kpi-section" aria-labelledby="kpi-heading">
        <div class="section-heading">
            <div>
                <p class="section-kicker">At a glance</p>
                <h2 id="kpi-heading">Summary</h2>
            </div>
        </div>
        <div id="kpi-grid" class="kpi-grid"></div>
    </section>

    <div id="charts-root" class="charts-root" aria-live="polite"></div>
    <noscript>This dashboard needs JavaScript to load filters and charts.</noscript>
@endsection
