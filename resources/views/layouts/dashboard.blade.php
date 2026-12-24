<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#f5f7fa">
    <title>@yield('document-title', 'Social Media Impact')</title>
    @vite('resources/css/app.css')
    @yield('page-assets')
</head>
<body class="dashboard-body">
    @php($activePage = trim($__env->yieldContent('active-page')))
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

            <nav class="sidebar-nav" aria-label="Main navigation">
                <a class="sidebar-link {{ $activePage === 'dashboard' ? 'is-active' : '' }}" href="/dashboard" @if ($activePage === 'dashboard') aria-current="page" @endif>
                    <span class="sidebar-icon" aria-hidden="true">▦</span>
                    <span class="sidebar-link-copy">Dashboard</span>
                </a>
                <a class="sidebar-link {{ $activePage === 'chatbot' ? 'is-active' : '' }}" href="/chatbot" @if ($activePage === 'chatbot') aria-current="page" @endif>
                    <span class="sidebar-icon" aria-hidden="true">◌</span>
                    <span class="sidebar-link-copy">Chatbot</span>
                </a>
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
                <p class="topbar-label">@yield('topbar-label', 'Social Media Impact Dashboard')</p>
            </header>

            <main class="dashboard-shell @yield('shell-class')">
                @yield('content')
            </main>
        </div>
    </div>
</body>
</html>
