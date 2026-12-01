/**
 * Nexus Care shared frontend utilities (load BEFORE other page scripts).
 *  - escapeHtml / safe markdown rendering (XSS protection)
 *  - nexusFetch: API base URL handling, bearer token, automatic access-token refresh
 *  - getLoggedInUser: current user + access token from the auth store
 */
(function () {
    'use strict';

    // ── Escaping ────────────────────────────────────────────────────────────
    const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
    const escapeHtml = (v) => String(v ?? '').replace(/[&<>"'`]/g, (c) => ESC[c]);

    /** Only allow http(s)/relative URLs (blocks javascript: and data: in href/src). */
    const safeUrl = (u, fallback = '') => {
        const s = String(u ?? '').trim();
        if (/^(https?:)?\/\//i.test(s) || /^[\w./-][^:]*$/.test(s)) return s;
        return fallback;
    };

    /**
     * Minimal, safe Markdown -> HTML for AI output. Input is escaped FIRST, so no model/user
     * supplied HTML can ever reach the DOM.
     */
    const mdToHtml = (text) => {
        let html = escapeHtml(text);
        html = html.replace(/^#{1,6}\s*(.+)$/gm, '<h3 style="color:#1e40af;margin:1rem 0 .5rem;font-weight:700;">$1</h3>');
        html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        html = html.replace(/^\s*[*-]\s+(.+)$/gm, '<li style="margin-left:1.5rem;list-style:disc;">$1</li>');
        return html.replace(/\n/g, '<br>');
    };

    /** Safe value for use INSIDE an inline event handler attribute, e.g. onclick="go(${jsArg(id)})". */
    const jsArg = (v) => escapeHtml(JSON.stringify(v));

    // ── API base URL ───────────────────────────────────────────────────────
    // Same-origin by default (the Express server serves both site and API).
    // Override with <meta name="nexus-api-base" content="https://api.example.com">
    // or localStorage.nexus_api_base. Opening a page via file:// falls back to localhost:5000.
    const apiBase = () => {
        const meta = document.querySelector('meta[name="nexus-api-base"]');
        let base = (meta && meta.content) || '';
        try { base = base || localStorage.getItem('nexus_api_base') || ''; } catch (e) { /* storage blocked */ }
        if (!base && location.protocol === 'file:') base = 'http://localhost:5000';
        return base.replace(/\/$/, '');
    };
    const apiUrl = (path) => (/^https?:\/\//i.test(path) ? path : apiBase() + path);

    // ── Session helpers ────────────────────────────────────────────────────
    const store = {
        get token() { try { return localStorage.getItem('nexus_token'); } catch (e) { return null; } },
        get refresh() { try { return localStorage.getItem('nexus_refresh_token'); } catch (e) { return null; } },
        save(token, refresh) {
            try {
                localStorage.setItem('nexus_token', token);
                if (refresh) localStorage.setItem('nexus_refresh_token', refresh);
            } catch (e) { /* ignore */ }
            if (window.authStore) { window.authStore.token = token; if (refresh) window.authStore.refreshToken = refresh; }
        },
        clear() {
            ['nexus_user', 'nexus_token', 'nexus_refresh_token'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } });
            if (window.authStore) { window.authStore.user = null; window.authStore.token = null; window.authStore.refreshToken = null; window.authStore.notify?.(); }
        },
    };

    const getLoggedInUser = () => {
        try {
            const user = JSON.parse(localStorage.getItem('nexus_user') || 'null');
            const token = localStorage.getItem('nexus_token');
            return user && token ? { ...user, token } : null;
        } catch (e) { return null; }
    };

    // Single-flight refresh so parallel 401s trigger only ONE rotation of the refresh token.
    let refreshing = null;
    const refreshAccessToken = () => {
        if (refreshing) return refreshing;
        const startedWith = store.token;
        refreshing = (async () => {
            const rt = store.refresh;
            if (!rt) return false;
            try {
                const res = await fetch(apiUrl('/api/auth/refresh'), {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: rt }),
                });
                if (!res.ok) {
                    // Another tab may already have rotated the tokens: use theirs if the stored token changed.
                    return store.token && store.token !== startedWith;
                }
                const data = await res.json();
                store.save(data.token, data.refreshToken);
                return true;
            } catch (e) { return false; }
        })().finally(() => { setTimeout(() => { refreshing = null; }, 0); });
        return refreshing;
    };

    /**
     * fetch() wrapper for the Nexus API.
     *  - prefixes the API base, sends JSON + bearer token
     *  - on 401 refreshes the access token once and retries
     *  - if the session cannot be restored, clears it (and redirects when opts.redirectOnAuthFail !== false)
     */
    const nexusFetch = async (path, opts = {}) => {
        const { redirectOnAuthFail = true, ...init } = opts;
        const build = () => {
            const headers = new Headers(init.headers || {});
            if (init.body && !headers.has('Content-Type') && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
            const t = store.token;
            if (t) headers.set('Authorization', `Bearer ${t}`); else headers.delete('Authorization');
            return { ...init, headers };
        };
        const hadToken = !!store.token;
        let res = await fetch(apiUrl(path), build());
        if (res.status === 401 && hadToken && !/\/api\/auth\/(login|register|refresh)/.test(path)) {
            if (await refreshAccessToken()) {
                res = await fetch(apiUrl(path), build());
            }
            if (res.status === 401) {
                store.clear();
                if (redirectOnAuthFail && !/login\.html|portal-login\.html/.test(location.pathname)) {
                    location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() + location.search);
                }
            }
        }
        return res;
    };

    /** Convenience: JSON in/out. Returns { ok, status, data }. */
    const api = async (path, { method = 'GET', body, ...rest } = {}) => {
        const res = await nexusFetch(path, { method, ...(body !== undefined && { body: JSON.stringify(body) }), ...rest });
        let data = null;
        try { data = await res.json(); } catch (e) { /* no body */ }
        return { ok: res.ok, status: res.status, data };
    };

    window.NexusUtil = { escapeHtml, safeUrl, mdToHtml, apiUrl, apiBase, refreshAccessToken };
    window.escapeHtml = escapeHtml;
    window.jsArg = jsArg;
    window.nexusFetch = nexusFetch;
    window.nexusApi = api;
    window.getLoggedInUser = window.getLoggedInUser || getLoggedInUser;
})();
