/**
 * AuthStore: Centralized Authentication State Manager (single implementation).
 * Requires utils.js (nexusFetch handles API base URL + automatic token refresh).
 */
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };

class AuthStore {
    constructor() {
        this.user = readJson('nexus_user');
        this.token = localStorage.getItem('nexus_token') || null;
        this.refreshToken = localStorage.getItem('nexus_refresh_token') || null;

        window.addEventListener('storage', (e) => {
            if (['nexus_user', 'nexus_token', 'nexus_refresh_token'].includes(e.key)) this.syncFromStorage();
        });

        // Auto-hydrate and validate on load
        if (this.token) this.initSession();
    }

    async initSession() {
        try {
            const res = await nexusFetch('/api/auth/profile', { redirectOnAuthFail: false });
            if (res.ok) {
                const freshUser = await res.json();
                this.setSession({ ...freshUser, token: localStorage.getItem('nexus_token'), refreshToken: localStorage.getItem('nexus_refresh_token') });
            } else if (res.status === 401) {
                // nexusFetch already tried a refresh; session is gone
                this.clearLocal();
            }
        } catch (err) {
            console.warn('Network error during session validation', err);
        }
    }

    syncFromStorage() {
        this.user = readJson('nexus_user');
        this.token = localStorage.getItem('nexus_token') || null;
        this.refreshToken = localStorage.getItem('nexus_refresh_token') || null;
        this.notify();
    }

    isAuthenticated() { return !!this.token && !!this.user; }
    getUser() { return this.user; }

    setSession(data) {
        this.user = {
            _id: data._id,
            firstName: data.firstName,
            lastName: data.lastName,
            name: `${data.firstName || ''} ${data.lastName || ''}`.trim(),
            email: data.email,
            role: data.role,
            avatar: data.avatar,
            emailVerified: data.emailVerified,
            doctorStatus: data.doctorStatus,
        };
        this.token = data.token;
        this.refreshToken = data.refreshToken;

        localStorage.setItem('nexus_user', JSON.stringify(this.user));
        localStorage.setItem('nexus_token', this.token);
        if (this.refreshToken) localStorage.setItem('nexus_refresh_token', this.refreshToken);
        this.notify();
    }

    clearLocal() {
        this.user = null;
        this.token = null;
        this.refreshToken = null;
        ['nexus_user', 'nexus_token', 'nexus_refresh_token'].forEach((k) => localStorage.removeItem(k));
        this.notify();
    }

    async logout() {
        if (this.token) {
            try { await nexusFetch('/api/auth/logout', { method: 'POST', redirectOnAuthFail: false }); } catch (err) { /* offline: still clear locally */ }
        }
        this.clearLocal();
        window.location.href = 'index.html';
    }

    notify() {
        window.dispatchEvent(new CustomEvent('authStateChanged', {
            detail: { isAuthenticated: this.isAuthenticated(), user: this.user },
        }));
    }
}

window.authStore = new AuthStore();

/** Where to go after login: ?next=<same-site page> or the dashboard. */
const afterLoginUrl = () => {
    const next = new URLSearchParams(location.search).get('next');
    return next && /^[\w-]+\.html(\?[\w=&%.-]*)?$/.test(next) ? next : 'dashboard.html';
};
window.afterLoginUrl = afterLoginUrl;

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    const errorBox = document.getElementById('authError');

    const showError = (msg) => {
        if (errorBox && !document.querySelector('.right-panel-active')) {
            errorBox.textContent = msg;
            errorBox.classList.remove('hidden');
        } else {
            alert(msg);
        }
    };
    const errorFrom = (data, fallback) => {
        if (data && Array.isArray(data.details) && data.details.length) {
            return data.details.map((d) => `${d.field ? d.field + ': ' : ''}${d.message}`).join('\n');
        }
        return (data && data.message) || fallback;
    };

    const submitWith = (form, busyText, handler) => form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errorBox) errorBox.classList.add('hidden');
        const btn = form.querySelector('button[type="submit"]');
        const originalText = btn.innerHTML;
        btn.innerHTML = busyText;
        btn.disabled = true;
        try { await handler(); } catch (err) { showError('Network error. Is the server running?'); } finally {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    });

    if (loginForm) {
        submitWith(loginForm, 'Signing in...', async () => {
            const email = document.getElementById('loginEmail').value.trim();
            const password = document.getElementById('loginPassword').value;
            const { ok, data } = await nexusApi('/api/auth/login', { method: 'POST', body: { email, password }, redirectOnAuthFail: false });
            if (ok) {
                window.authStore.setSession(data);
                window.location.href = afterLoginUrl();
            } else {
                showError(errorFrom(data, 'Login failed'));
            }
        });
    }

    if (registerForm) {
        submitWith(registerForm, 'Creating Account...', async () => {
            const val = (id) => { const el = document.getElementById(id); return el && el.value.trim() !== '' ? el.value.trim() : undefined; };
            const role = val('regRole') || 'patient';
            const payload = {
                firstName: val('regFirstName'),
                lastName: val('regLastName') || '-',
                email: val('regEmail'),
                password: document.getElementById('regPassword')?.value,
                role: role === 'doctor' ? 'doctor' : 'patient', // admin accounts can never be created from the UI
                phoneNumber: val('regPhone'),
                gender: val('regGender'),
                dateOfBirth: val('regDob'),
                bloodGroup: val('regBloodGroup'),
                specialization: val('regSpecialization'),
                hospital: val('regHospital'),
                licenseNumber: val('regLicense'),
                experienceYears: val('regExperience'),
            };
            const confirm = document.getElementById('regConfirmPassword');
            if (confirm && payload.password !== confirm.value) return showError('Passwords do not match');

            const { ok, data } = await nexusApi('/api/auth/register', { method: 'POST', body: payload, redirectOnAuthFail: false });
            if (ok) {
                window.authStore.setSession(data);
                if (data.role === 'doctor') alert('Your doctor account was created and is pending approval by an administrator. You will be listed publicly once approved.');
                window.location.href = afterLoginUrl();
            } else {
                showError(errorFrom(data, 'Registration failed'));
            }
        });
    }
});

// Backward compatibility helpers
window.checkAuthState = () => window.authStore.getUser();
window.logout = () => window.authStore.logout();
