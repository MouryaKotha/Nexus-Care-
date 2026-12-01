document.addEventListener('DOMContentLoaded', () => {
    // Wait slightly to allow AuthStore to hydrate if needed
    setTimeout(() => initDashboard(), 50);
});

const esc = escapeHtml;
const STATUS_STYLES = {
    pending: 'bg-orange-100 text-orange-700', confirmed: 'bg-green-100 text-green-700',
    cancelled: 'bg-gray-100 text-gray-500', completed: 'bg-blue-100 text-blue-700', rejected: 'bg-red-100 text-red-700',
};

async function initDashboard() {
    const user = window.authStore ? window.authStore.getUser() : window.checkAuthState();
    if (!user) {
        window.location.href = 'login.html?next=dashboard.html';
        return;
    }

    document.getElementById('welcomeMessage').textContent = `Welcome back, ${user.firstName || (user.name || 'there').split(' ')[0]}`;
    document.getElementById('userInitial').textContent = (user.firstName || user.name || '?').charAt(0).toUpperCase();

    // Profile details come from the server (profile endpoint)
    try {
        const res = await nexusFetch('/api/auth/profile');
        if (res.ok) {
            const p = await res.json();
            document.getElementById('creationDate').textContent = new Date(p.createdAt).toLocaleDateString();
            document.getElementById('lastLoginDate').textContent = p.lastLogin ? new Date(p.lastLogin).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '--';
            document.getElementById('verifyBanner')?.classList.toggle('hidden', !!p.emailVerified);
            if (p.role === 'doctor' && p.doctorStatus !== 'approved') {
                const msg = document.createElement('div');
                msg.className = 'mb-6 p-4 bg-blue-50 border border-blue-200 rounded-2xl text-blue-800 text-sm font-semibold';
                msg.textContent = p.doctorStatus === 'rejected'
                    ? 'Your doctor profile was not approved. Please contact support.'
                    : 'Your doctor profile is awaiting administrator approval. You will appear in the public directory once approved.';
                document.getElementById('verifyBanner').after(msg);
            }
        }
    } catch (e) { /* offline */ }

    document.getElementById('resendVerify')?.addEventListener('click', async (e) => {
        e.target.disabled = true;
        const r = await nexusApi('/api/auth/resend-verification', { method: 'POST' });
        e.target.textContent = r.ok ? 'Sent ✓' : 'Failed';
    });

    if (user.role === 'doctor') renderDoctorDashboard(user); else renderPatientDashboard(user);
    if (user.role === 'admin') loadAdminPanel();
}

function renderPatientDashboard(user) {
    loadAppointments(user);
    fetchDashboardData(user);
    fetchUserStats(user);
    fetchUserActivity(user);
}

function renderDoctorDashboard(user) {
    const apptCard = document.querySelector('.bg-blue-500 p.text-blue-100');
    if (apptCard) apptCard.textContent = "Today's Consultations";
    const presCard = document.querySelector('.bg-teal-500 p.text-teal-100');
    if (presCard) presCard.textContent = 'Pending Requests';
    const chartTitle = document.querySelector('#activityChart').parentElement.previousElementSibling.querySelector('h3');
    if (chartTitle) chartTitle.textContent = 'Weekly Activity';
    document.getElementById('appointmentsTitle').textContent = 'Appointment Requests & Schedule';

    loadDoctorDashboard(user);
    fetchUserStats(user);
    fetchUserActivity(user);
}

// ── Patient: my appointments (cancel / reschedule) ─────────────────────────
async function loadAppointments() {
    const list = document.getElementById('remindersList');
    const { ok, data } = await nexusApi('/api/appointments?limit=50');
    if (!ok || !Array.isArray(data)) { list.innerHTML = '<p class="text-red-500 text-sm">Could not load appointments.</p>'; return; }
    document.getElementById('appointmentCount').textContent = data.filter((a) => ['pending', 'confirmed'].includes(a.status)).length;
    const pending = data.filter((a) => a.status === 'pending').length;
    const badge = document.getElementById('appointmentsBadge');
    if (pending) { badge.textContent = `${pending} awaiting confirmation`; badge.classList.remove('hidden'); }

    if (!data.length) { list.innerHTML = '<p class="text-gray-400 italic">No appointments yet. <a class="text-blue-600 font-bold" href="appointment.html">Book one</a></p>'; return; }
    list.innerHTML = data.map((a) => {
        const active = ['pending', 'confirmed'].includes(a.status);
        return `
        <div class="p-4 bg-slate-50 border border-slate-100 rounded-2xl" data-id="${esc(a._id)}">
            <div class="flex justify-between items-start gap-3">
                <div>
                    <p class="font-bold text-gray-900">${esc(a.doctor)}</p>
                    <p class="text-sm text-gray-600">${esc(a.date)} · ${esc(a.time)} · ${esc(a.mode)}</p>
                </div>
                <span class="px-3 py-1 text-xs font-bold rounded-full ${STATUS_STYLES[a.status] || ''}">${esc(a.status)}</span>
            </div>
            ${active ? `<div class="flex gap-2 mt-3">
                <button class="appt-resched px-3 py-1.5 text-xs font-bold rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200">Reschedule</button>
                <button class="appt-cancel px-3 py-1.5 text-xs font-bold rounded-lg bg-red-100 text-red-700 hover:bg-red-200">Cancel</button>
            </div>` : ''}
        </div>`;
    }).join('');

    list.querySelectorAll('[data-id]').forEach((card) => {
        const id = card.dataset.id;
        card.querySelector('.appt-cancel')?.addEventListener('click', async () => {
            if (!confirm('Cancel this appointment?')) return;
            const r = await nexusApi(`/api/appointments/${id}/cancel`, { method: 'PATCH', body: {} });
            r.ok ? loadAppointments() : alert((r.data && r.data.message) || 'Could not cancel');
        });
        card.querySelector('.appt-resched')?.addEventListener('click', async () => {
            const date = prompt('New date (YYYY-MM-DD):');
            if (!date) return;
            const time = prompt('New time (e.g. 10:00 AM):');
            if (!time) return;
            const r = await nexusApi(`/api/appointments/${id}/reschedule`, { method: 'PATCH', body: { date: date.trim(), time: time.trim() } });
            r.ok ? loadAppointments() : alert((r.data && (r.data.details ? r.data.details.map((d) => d.message).join(', ') : r.data.message)) || 'Could not reschedule');
        });
    });
}

// ── Doctor: requests & schedule (confirm / reject / complete) ──────────────
async function loadDoctorDashboard() {
    const list = document.getElementById('remindersList');
    const { ok, data } = await nexusApi('/api/appointments/doctor/dashboard');
    if (!ok) { list.innerHTML = '<p class="text-red-500 text-sm">Could not load your schedule.</p>'; return; }
    document.getElementById('appointmentCount').textContent = data.today.length;
    document.getElementById('prescriptionCount').textContent = data.counts.pending || 0;
    const badge = document.getElementById('appointmentsBadge');
    if (data.pending.length) { badge.textContent = `${data.pending.length} pending`; badge.classList.remove('hidden'); }

    const row = (a, actions) => `
        <div class="p-4 bg-slate-50 border border-slate-100 rounded-2xl" data-id="${esc(a._id)}">
            <div class="flex justify-between items-start gap-3">
                <div>
                    <p class="font-bold text-gray-900">${esc(a.name)} <span class="text-xs text-gray-400 font-normal">(${esc(a.email)})</span></p>
                    <p class="text-sm text-gray-600">${esc(a.date)} · ${esc(a.time)} · ${esc(a.mode)}</p>
                    ${a.symptoms ? `<p class="text-xs text-gray-500 mt-1">“${esc(a.symptoms)}”</p>` : ''}
                </div>
                <span class="px-3 py-1 text-xs font-bold rounded-full ${STATUS_STYLES[a.status] || ''}">${esc(a.status)}</span>
            </div>
            <div class="flex gap-2 mt-3">${actions}</div>
        </div>`;
    const btn = (cls, label, color) => `<button class="${cls} px-3 py-1.5 text-xs font-bold rounded-lg ${color}">${label}</button>`;
    const parts = [];
    if (data.pending.length) parts.push('<p class="text-xs font-black uppercase tracking-widest text-gray-400">Awaiting your confirmation</p>',
        ...data.pending.map((a) => row(a, btn('d-confirm', 'Confirm', 'bg-green-100 text-green-700') + btn('d-reject', 'Decline', 'bg-red-100 text-red-700'))));
    if (data.upcoming.length) parts.push('<p class="text-xs font-black uppercase tracking-widest text-gray-400 mt-4">Confirmed</p>',
        ...data.upcoming.map((a) => row(a, btn('d-complete', 'Mark completed', 'bg-blue-100 text-blue-700') + btn('d-cancel', 'Cancel', 'bg-red-100 text-red-700'))));
    list.innerHTML = parts.join('') || '<p class="text-gray-400 italic">No appointment requests yet.</p>';

    const act = (card, sel, path, body) => card.querySelector(sel)?.addEventListener('click', async () => {
        const r = await nexusApi(`/api/appointments/${card.dataset.id}/${path}`, { method: 'PATCH', body });
        r.ok ? loadDoctorDashboard() : alert((r.data && r.data.message) || 'Action failed');
    });
    list.querySelectorAll('[data-id]').forEach((card) => {
        act(card, '.d-confirm', 'confirm', {});
        act(card, '.d-reject', 'reject', { reason: 'Declined by doctor' });
        act(card, '.d-complete', 'complete', {});
        act(card, '.d-cancel', 'cancel', { reason: 'Cancelled by doctor' });
    });
}

// ── Admin: approve doctor registrations ─────────────────────────────────────
async function loadAdminPanel() {
    document.getElementById('adminPanel').classList.remove('hidden');
    const box = document.getElementById('pendingDoctors');
    const { ok, data } = await nexusApi('/api/admin/doctors?status=pending');
    if (!ok) { box.innerHTML = '<p class="text-red-500 text-sm">Could not load doctors.</p>'; return; }
    if (!data.length) { box.innerHTML = '<p class="text-gray-400 italic">No doctors awaiting approval.</p>'; return; }
    box.innerHTML = data.map((d) => `
        <div class="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex justify-between items-center gap-4" data-id="${esc(d._id)}">
            <div>
                <p class="font-bold text-gray-900">Dr. ${esc(d.firstName)} ${esc(d.lastName)}</p>
                <p class="text-sm text-gray-600">${esc(d.specialization)} · License ${esc(d.licenseNumber)} · ${esc(d.hospital || '—')}</p>
                <p class="text-xs text-gray-400">${esc(d.email)}</p>
            </div>
            <div class="flex gap-2">
                <button class="a-approve px-3 py-1.5 text-xs font-bold rounded-lg bg-green-100 text-green-700">Approve</button>
                <button class="a-reject px-3 py-1.5 text-xs font-bold rounded-lg bg-red-100 text-red-700">Reject</button>
            </div>
        </div>`).join('');
    box.querySelectorAll('[data-id]').forEach((card) => {
        const set = (sel, status) => card.querySelector(sel).addEventListener('click', async () => {
            const r = await nexusApi(`/api/admin/doctors/${card.dataset.id}/status`, { method: 'PATCH', body: { status } });
            r.ok ? loadAdminPanel() : alert('Action failed');
        });
        set('.a-approve', 'approved');
        set('.a-reject', 'rejected');
    });
}

// ── Counters, chart, activity ───────────────────────────────────────────────
async function fetchDashboardData(user) {
    try {
        const presRes = await nexusFetch('/api/pharmacy/prescriptions');
        if (presRes.ok) {
            const prescriptions = await presRes.json();
            if (Array.isArray(prescriptions)) document.getElementById('prescriptionCount').textContent = prescriptions.length;
        }
    } catch (err) {
        console.error('Dashboard data fetch error:', err);
    }
}

let statsChart;
async function fetchUserStats() {
    try {
        const res = await nexusFetch('/api/users/stats');
        const stats = res.ok ? await res.json() : [];
        renderStatsChart(Array.isArray(stats) ? stats : []);
    } catch (err) {
        console.error('Stats error:', err);
    }
}

function renderStatsChart(stats) {
    const ctx = document.getElementById('activityChart').getContext('2d');
    statsChart?.destroy();
    statsChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: stats.map((s) => `Week ${s.week}`),
            datasets: [{
                label: 'Activity Score',
                data: stats.map((s) => s.activityScore),
                borderColor: '#2563eb', backgroundColor: 'rgba(37, 99, 235, 0.1)',
                fill: true, tension: 0.4, borderWidth: 3, pointRadius: 4, pointBackgroundColor: '#2563eb',
            }],
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true, max: 100, ticks: { callback: (value) => value + '%' } } },
        },
    });
}

async function fetchUserActivity() {
    try {
        const res = await nexusFetch('/api/users/activity');
        const activities = res.ok ? await res.json() : [];
        const container = document.getElementById('recentActivity');
        if (Array.isArray(activities) && activities.length > 0) {
            container.innerHTML = activities.map((act) => `
                <div class="flex gap-4 group relative pb-6 last:pb-0">
                    <div class="absolute left-6 top-8 bottom-0 w-px bg-slate-100 group-last:hidden"></div>
                    <div class="w-12 h-12 bg-slate-50 rounded-xl flex items-center justify-center text-blue-600 flex-shrink-0 z-10 transition group-hover:bg-blue-600 group-hover:text-white">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                    </div>
                    <div>
                        <p class="font-bold text-gray-900">${esc(act.action)}</p>
                        <p class="text-sm text-gray-500 mb-1">${esc(act.description)}</p>
                        <p class="text-[10px] font-bold text-gray-400 uppercase tracking-widest">${new Date(act.createdAt).toLocaleDateString()}</p>
                    </div>
                </div>
            `).join('');
        }
    } catch (err) {
        console.error('Activity fetch error:', err);
    }
}
