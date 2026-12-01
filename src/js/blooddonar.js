/**
 * Nexus Care — Blood Donation & Request Engine
 * v3.0 - backed by the real API (donor registry, blood requests, hospital stock).
 * Contact details of donors/requests are only available to signed-in users.
 */

class BloodDonationSystem {
    constructor() {
        this.donors = [];
        this.requests = [];
        this.stock = [];
        this.init();
    }

    get loggedIn() { return !!(window.authStore && window.authStore.isAuthenticated()); }

    async init() {
        this.setupTabs();
        this.setupDonorForm();
        this.setupRequestForm();
        await this.refresh();
        // keep the lists fresh without a page reload
        setInterval(() => { if (!document.hidden) this.refresh(); }, 60000);
        window.addEventListener('authStateChanged', () => this.refresh());
    }

    async refresh() {
        const jobs = [nexusApi('/api/blood/stock', { redirectOnAuthFail: false }).then((r) => { this.stock = r.ok ? r.data.data : []; })];
        if (this.loggedIn) {
            jobs.push(
                nexusApi('/api/blood/donors', { redirectOnAuthFail: false }).then((r) => { this.donors = r.ok ? r.data.data : []; }),
                nexusApi('/api/blood/requests', { redirectOnAuthFail: false }).then((r) => { this.requests = r.ok ? r.data.data : []; }),
            );
        } else {
            this.donors = [];
            this.requests = [];
        }
        await Promise.allSettled(jobs);
        this.updateLiveStats();
        this.renderMatchingNetwork();
    }

    // ─── TABS NAVIGATION ────────────────────────────────────
    setupTabs() {
        const btns = document.querySelectorAll('.blood-tab-btn');
        const panes = document.querySelectorAll('.blood-tab-pane');
        btns.forEach((btn) => {
            btn.addEventListener('click', () => {
                btns.forEach((b) => b.classList.remove('active'));
                panes.forEach((p) => p.classList.add('hidden'));
                btn.classList.add('active');
                document.getElementById(btn.dataset.target).classList.remove('hidden');
            });
        });
    }

    requireLogin() {
        if (this.loggedIn) return true;
        alert('Please log in to continue. Donor and request details are only shared with registered users.');
        window.location.href = 'login.html?next=blooddonar.html';
        return false;
    }

    flashButton(btn, text, from, to) {
        const orig = btn.innerHTML;
        btn.innerHTML = text;
        btn.classList.replace(from, to);
        setTimeout(() => { btn.innerHTML = orig; btn.classList.replace(to, from); }, 1500);
    }

    errorText(data) {
        return data && data.details ? data.details.map((d) => `${d.field}: ${d.message}`).join('\n') : (data && (data.message || data.error)) || 'Something went wrong';
    }

    // ─── DONOR REGISTRATION LOGIC ─────────────────────────────
    setupDonorForm() {
        const dateInput = document.getElementById('donor-last-date');
        const statusEl = document.getElementById('eligibility-status');
        const form = document.getElementById('donor-form');

        if (dateInput) {
            dateInput.addEventListener('change', (e) => {
                const ok = this.checkEligibility(e.target.value);
                statusEl.classList.remove('hidden');
                statusEl.textContent = ok ? '✅ Eligible to donate (90 days cleared)' : '❌ Not eligible yet. Needs 90 days break.';
                statusEl.className = `text-sm font-bold mt-2 ${ok ? 'text-emerald-600' : 'text-red-600'} block`;
            });
        }

        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!this.requireLogin()) return;

                const lastDate = document.getElementById('donor-last-date').value;
                if (lastDate && !this.checkEligibility(lastDate)) {
                    alert('You must wait 90 days between blood donations for your safety.');
                    return;
                }
                const payload = {
                    name: document.getElementById('donor-name').value,
                    age: Number(document.getElementById('donor-age').value),
                    gender: document.getElementById('donor-gender').value,
                    bloodGroup: document.getElementById('donor-blood').value,
                    phone: document.getElementById('donor-phone').value,
                    location: document.getElementById('donor-city').value,
                    ...(lastDate && { lastDonationDate: lastDate }),
                };

                const btn = document.getElementById('donor-submit-btn');
                btn.disabled = true;
                const { ok, data } = await nexusApi('/api/blood/donor', { method: 'POST', body: payload });
                btn.disabled = false;
                if (!ok) { alert(this.errorText(data)); return; }

                this.flashButton(btn, '✅ Registered Successfully!', 'bg-red-600', 'bg-emerald-600');
                setTimeout(async () => {
                    form.reset();
                    if (statusEl) statusEl.classList.add('hidden');
                    document.querySelector('[data-target="tab-matches"]').click();
                    await this.refresh();
                }, 1500);
            });
        }
    }

    checkEligibility(dateString) {
        if (!dateString) return true; // never donated
        return (Date.now() - new Date(dateString).getTime()) / 86400000 >= 90;
    }

    // ─── BLOOD REQUEST LOGIC ────────────────────────────────
    setupRequestForm() {
        const form = document.getElementById('request-form');
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!this.requireLogin()) return;

            const urgencyRaw = document.querySelector('input[name="req-urgency"]:checked');
            const payload = {
                patientName: document.getElementById('req-name').value,
                bloodGroup: document.getElementById('req-blood').value,
                unitsRequired: Number(document.getElementById('req-units').value),
                urgency: urgencyRaw ? urgencyRaw.value : 'Normal',
                hospitalName: document.getElementById('req-hospital').value,
                location: (document.getElementById('req-city')?.value || document.getElementById('req-hospital').value).slice(0, 100),
                contactPhone: document.getElementById('req-phone').value,
                neededBy: document.getElementById('req-date').value || undefined,
            };

            const btn = form.querySelector('button[type="submit"]');
            btn.disabled = true;
            const { ok, data } = await nexusApi('/api/blood/request', { method: 'POST', body: payload });
            btn.disabled = false;
            if (!ok) { alert(this.errorText(data)); return; }

            this.flashButton(btn, '📡 Request Posted!', 'bg-blue-600', 'bg-emerald-600');
            setTimeout(async () => {
                form.reset();
                document.querySelector('[data-target="tab-matches"]').click();
                await this.refresh();
            }, 1500);
        });
    }

    /** Looks up compatible, eligible donors for a request (server-side compatibility matrix). */
    async findDonorsFor(id) {
        const req = this.requests.find((r) => r._id === id);
        if (!req) return;
        const { ok, data } = await nexusApi(`/api/blood/match/${encodeURIComponent(req.bloodGroup)}/${encodeURIComponent(req.location)}`);
        if (!ok) { alert(this.errorText(data)); return; }
        const list = data.data;
        alert(list.length
            ? `${list.length} compatible donor(s) found near "${req.location}":\n\n` + list.slice(0, 10).map((d) => `• ${d.name} (${d.bloodGroup}) — ${d.phone}`).join('\n')
            : `No compatible donors registered near "${req.location}" yet.`);
    }

    // ─── MATCHING NETWORK RENDERER ───────────────────────────
    renderMatchingNetwork() {
        const rList = document.getElementById('requests-list');
        const dList = document.getElementById('donors-list');
        if (!rList || !dList) return;

        const emptyBox = (msg) => `<div class="text-center py-8 text-slate-400 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">${msg}</div>`;
        const loginMsg = '🔒 <a class="text-blue-600 font-bold" href="login.html?next=blooddonar.html">Log in</a> to view donors and requests.';

        if (!this.loggedIn) { rList.innerHTML = emptyBox(loginMsg); dList.innerHTML = emptyBox(loginMsg); return; }

        rList.innerHTML = this.requests.length === 0 ? emptyBox('No active requests.') : this.requests.map((req) => {
            const bgType = req.bloodGroup.includes('+') ? 'bg-blood-pos' : 'bg-blood-neg';
            return `
            <div class="match-card urgency-${escapeHtml(String(req.urgency).toLowerCase())}">
                <div class="flex items-start justify-between mb-3">
                    <div class="flex items-center gap-4">
                        <div class="blood-drop ${bgType}"><span>${escapeHtml(req.bloodGroup)}</span></div>
                        <div>
                            <h4 class="font-bold text-slate-900">${escapeHtml(req.patientName)} <span class="text-slate-400 font-normal">(${escapeHtml(req.unitsRequired)} Units)</span></h4>
                            <p class="text-xs font-semibold text-slate-500">${escapeHtml(req.hospitalName)}</p>
                        </div>
                    </div>
                    <span class="urgency-badge text-xs font-bold px-2 py-1 rounded-full uppercase">${escapeHtml(req.urgency)}</span>
                </div>
                <div class="mt-4 flex gap-2">
                    <a href="tel:${escapeHtml(req.contactPhone)}" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2 rounded-lg text-center text-sm transition transition-all duration-300">📞 Contact</a>
                    <button onclick="bloodSystem.findDonorsFor(${jsArg(req._id)})" class="flex-1 bg-red-50 hover:bg-red-100 text-red-600 font-semibold py-2 rounded-lg text-center text-sm transition">⚡ Find Donors</button>
                </div>
            </div>`;
        }).join('');

        dList.innerHTML = this.donors.length === 0 ? emptyBox('No active donors currently visible.') : this.donors.map((don) => {
            const bgType = don.bloodGroup.includes('+') ? 'bg-blood-pos' : 'bg-blood-neg';
            return `
            <div class="match-card border-emerald-500" style="border-left-width: 4px;">
                <div class="flex items-center justify-between">
                    <div class="flex items-center gap-4">
                        <div class="blood-drop ${bgType} w-10 h-10 text-sm"><span>${escapeHtml(don.bloodGroup)}</span></div>
                        <div>
                            <h4 class="font-bold text-slate-900">${escapeHtml(don.name)}</h4>
                            <p class="text-xs font-semibold text-slate-500">📍 ${escapeHtml(don.location)}</p>
                        </div>
                    </div>
                    <a href="tel:${escapeHtml(don.phone)}" class="text-emerald-600 hover:bg-emerald-50 p-2 rounded-full transition">📞</a>
                </div>
            </div>`;
        }).join('');
    }

    // ─── LIVE STATS ─────────────────────────────────────────
    updateLiveStats() {
        const critical = this.requests.filter((r) => r.urgency === 'Critical').length;
        const crit = document.getElementById('critical-count');
        if (crit) crit.textContent = this.loggedIn ? critical : '–';
        const dc = document.getElementById('donor-count');
        if (dc) dc.textContent = this.loggedIn ? this.donors.length : '–';
        this.renderBloodStock();
    }

    /** Real hospital stock reported by doctors/administrators (summed per blood group). */
    renderBloodStock() {
        const root = document.getElementById('blood-stock-live');
        if (!root) return;
        if (!this.stock.length) {
            root.innerHTML = '<p class="text-sm text-slate-400 italic">No hospital stock has been reported yet.</p>';
            return;
        }
        const totals = {};
        this.stock.forEach((s) => { totals[s.bloodGroup] = (totals[s.bloodGroup] || 0) + s.unitsAvailable; });
        const status = (n) => (n < 5 ? ['Critical', 'text-red-600 bg-red-50 ring-1 ring-red-400 animate-pulse'] : n < 15 ? ['Low', 'text-orange-600 bg-orange-50'] : ['Good', 'text-emerald-600 bg-emerald-50']);
        root.innerHTML = Object.entries(totals).sort().map(([group, units]) => {
            const [label, cls] = status(units);
            return `
            <div class="flex justify-between items-center px-4 py-2.5 rounded-xl font-bold text-sm transition ${cls}">
                <span>${escapeHtml(group)} <span class="font-normal opacity-70">(${escapeHtml(units)} units)</span></span>
                <span class="uppercase tracking-wide text-xs">${label}</span>
            </div>`;
        }).join('');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.bloodSystem = new BloodDonationSystem();
});
