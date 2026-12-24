const dashboardLayout = document.getElementById('dashboard-layout');
const dashboardSidebar = document.getElementById('dashboard-sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const sidebarClose = document.getElementById('sidebar-close');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
const mobileSidebarMedia = window.matchMedia('(max-width: 760px)');
const reducedMotionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
const SIDEBAR_TRANSITION_MS = 230;

let sidebarCollapsed = false;
let sidebarAnimationTimer = null;
let mobileSidebarCloseTimer = null;
let sidebarFlipAnimations = [];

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

function beginDesktopSidebarTransition() {
    window.clearTimeout(sidebarAnimationTimer);
    sidebarFlipAnimations.forEach((animation) => animation.cancel());
    sidebarFlipAnimations = [];
    dashboardLayout.classList.add('is-sidebar-animating');
    window.dispatchEvent(new Event('dashboard-sidebar-transition-start'));
}

function finishDesktopSidebarTransition() {
    dashboardLayout.classList.remove('is-sidebar-animating');
    sidebarFlipAnimations.forEach((animation) => animation.cancel());
    sidebarFlipAnimations = [];
    window.dispatchEvent(new Event('dashboard-sidebar-layout-settled'));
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
    for (const label of dashboardSidebar.querySelectorAll('.sidebar-brand-copy, .sidebar-link-copy')) {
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
            main: document.querySelector('.dashboard-main').getBoundingClientRect(),
        };
    beginDesktopSidebarTransition();
    sidebarCollapsed = !sidebarCollapsed;
    syncSidebarState();
    window.dispatchEvent(new Event('dashboard-sidebar-layout-change'));
    if (beforeRects) {
        animateDesktopFlip(dashboardSidebar, beforeRects.sidebar, dashboardSidebar.getBoundingClientRect());
        animateDesktopFlip(document.querySelector('.dashboard-main'), beforeRects.main, document.querySelector('.dashboard-main').getBoundingClientRect());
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
        window.dispatchEvent(new Event('dashboard-sidebar-layout-change'));
    });
} else {
    mobileSidebarMedia.addListener(() => {
        syncSidebarState();
        window.dispatchEvent(new Event('dashboard-sidebar-layout-change'));
    });
}

syncSidebarState();
