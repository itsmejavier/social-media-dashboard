<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#f8f3ea">
    <title>@yield('document-title', 'Social Media Impact')</title>
    <link rel="icon" type="image/svg+xml" href="{{ asset('favicon.svg') }}">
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
                    <span class="sidebar-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                            <path d="M4 20h16M7 17v-5m5 5V5m5 12v-8"></path>
                            <path d="m5 9 5-4 4 3 5-5"></path>
                        </svg>
                    </span>
                    <span class="sidebar-link-copy">Dashboard</span>
                </a>
                <a class="sidebar-link {{ $activePage === 'chatbot' ? 'is-active' : '' }}" href="/chatbot" @if ($activePage === 'chatbot') aria-current="page" @endif>
                    <span class="sidebar-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" focusable="false">
                            <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.7-3.4A7.5 7.5 0 1 1 20 11.5Z"></path>
                            <path d="M8.5 11.5h.01m3.49 0h.01m3.49 0h.01"></path>
                        </svg>
                    </span>
                    <span class="sidebar-link-copy">Chatbot</span>
                </a>
            </nav>
            <svg class="sidebar-ornament" viewBox="0 0 252 300" aria-hidden="true" focusable="false">
                <path d="M-8 298c38-40 57-84 78-147 11-33 28-56 52-77" fill="none" stroke="#a4a0ba" stroke-linecap="round" stroke-width="2" opacity=".5"></path>
                <path d="M29 252c-25-2-39-17-40-39 23-2 40 11 40 39m19-39c-3-27 12-49 35-57 7 25-4 48-26 62m-18 57c-27 1-46-13-53-36 24-4 47 8 55 29m20-54c4-25 19-42 43-44 1 25-14 43-39 50m-9-83c-22-12-28-31-18-53 20 9 29 28 21 52m40 21c16-20 37-25 58-13-11 23-31 29-58 17" fill="#a4a0ba" opacity=".36"></path>
                <path d="M41 229c-8-13-15-27-21-42m39 11c11-13 19-26 24-42m-21 87c13-11 25-18 41-22m-20-39c12-10 22-17 37-23m-43-21c-7-15-10-29-11-43m71 44c13-9 26-15 41-19" fill="none" stroke="#c2bdd0" stroke-linecap="round" stroke-width="1.5" opacity=".42"></path>
            </svg>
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
