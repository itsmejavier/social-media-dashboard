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
                <path d="M0 265c40-42 73-43 112-15 37 26 76 20 140-24v74H0z" fill="#343657" opacity=".8"></path>
                <path d="M0 280c48-35 83-30 121-8 39 23 82 8 131-26v54H0z" fill="#282a4d"></path>
                <path d="M-8 295c38-42 59-87 78-147" fill="none" stroke="#a4a0ba" stroke-linecap="round" stroke-width="2" opacity=".58"></path>
                <path d="M34 222C8 214-2 193 3 171c21 2 39 18 31 42m9-30c-3-27 11-48 33-56 7 25-4 47-25 61m-18 57c-27 1-46-13-53-36 24-4 47 8 55 29m14-48c3-24 18-40 41-42 0 23-13 42-36 49" fill="#a4a0ba" opacity=".48"></path>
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
