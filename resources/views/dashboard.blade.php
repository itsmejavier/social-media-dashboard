<!doctype html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Impact of Social Media on Life</title>
    @vite(['resources/css/app.css', 'resources/js/dashboard.js'])
</head>
<body class="dashboard-body">
    <main class="dashboard-shell">
        <header class="page-header">
            <p class="eyebrow">Social Media Survey</p>
            <h1>Impact of Social Media on Life</h1>
            <p class="page-intro">Dashboard ini menampilkan hubungan deskriptif antara pola penggunaan media sosial dan beberapa hasil kehidupan. Hubungan yang terlihat tidak membuktikan sebab-akibat.</p>
        </header>

        <section class="controls-panel" aria-label="Filter dan jumlah record">
            <details id="filters-panel" open>
                <summary>Filter data <span id="filter-count-label">(memuat pilihan…)</span></summary>
                <p class="filter-help">Pilih satu atau beberapa nilai. Kelompok tanpa pilihan tidak membatasi data.</p>
                <div id="filter-groups" class="filter-groups" aria-live="polite"></div>
                <div class="filter-actions">
                    <button id="reset-filters" class="button button-secondary" type="button" disabled>Reset filter</button>
                    <p id="filter-error" class="inline-error" role="alert"></p>
                </div>
            </details>
            <p id="dashboard-status" class="dashboard-status" role="status" aria-live="polite">Memuat dashboard…</p>
        </section>

        <section class="kpi-section" aria-labelledby="kpi-heading">
            <div class="section-heading">
                <h2 id="kpi-heading">Ringkasan</h2>
                <p id="record-count">Memuat jumlah record…</p>
            </div>
            <div id="kpi-grid" class="kpi-grid"></div>
        </section>

        <div id="charts-root" class="charts-root" aria-live="polite"></div>
        <noscript>Dashboard membutuhkan JavaScript untuk memuat filter dan chart.</noscript>
    </main>
</body>
</html>
