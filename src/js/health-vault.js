/**
 * Nexus Care — Health Vault
 * v3.0 - private medical records stored per account (/api/vault), validated file attachments
 * and a real AI plain-language summary. No sample data is shown.
 */

const THEMES = { 'Lab Report': ['indigo', '🩸'], Prescription: ['blue', '🩺'], Scan: ['emerald', '🦷'], Vaccination: ['sky', '💉'], 'Discharge Summary': ['amber', '🏥'], Other: ['slate', '📄'] };
const themeOf = (type) => THEMES[type] || THEMES.Other;
const MAX_FILE = 5 * 1024 * 1024;

class HealthVault {
    constructor() {
        this.records = [];
        this.listEl = document.getElementById('recordsList');
        this.filterTypeEl = document.getElementById('filterType');
        this.filterDateEl = document.getElementById('filterDate');
        this.modal = document.getElementById('recordModal');
        this.modalContent = document.getElementById('recordModalContent');
        this.closeModalBtn = document.getElementById('closeModalBtn');
        this.current = null;
        this.init();
    }

    get loggedIn() { return !!(window.authStore && window.authStore.isAuthenticated()); }

    async init() {
        this.setupFilters();
        this.setupModal();
        this.setupQR();
        this.setupDragDrop();
        this.setupForm();
        await this.load();
        window.addEventListener('authStateChanged', () => this.load());
    }

    async load() {
        if (!this.loggedIn) { this.records = []; this.renderRecords(); return; }
        const { ok, data } = await nexusApi('/api/vault', { redirectOnAuthFail: false });
        this.records = ok ? data : [];
        this.filterData();
    }

    setupFilters() {
        this.filterTypeEl.addEventListener('change', () => this.filterData());
        this.filterDateEl.addEventListener('change', () => this.filterData());
    }

    filterData() {
        const type = this.filterTypeEl.value;
        const sort = this.filterDateEl.value;
        let filtered = type !== 'All' ? this.records.filter((r) => r.type === type) : [...this.records];
        filtered.sort((a, b) => (sort === 'newest' ? new Date(b.date) - new Date(a.date) : new Date(a.date) - new Date(b.date)));
        this.renderRecords(filtered);
    }

    renderRecords(data = this.records) {
        if (!this.listEl) return;
        this.listEl.innerHTML = '';

        if (!this.loggedIn) {
            this.listEl.innerHTML = '<div class="text-center py-10 text-slate-400">🔒 <a class="text-indigo-600 font-bold" href="login.html?next=health-vault.html">Log in</a> to see your private health records.</div>';
            return;
        }
        if (data.length === 0) {
            this.listEl.innerHTML = '<div class="text-center py-10 text-slate-400">No records yet. Upload a report or add one using the form.</div>';
            return;
        }

        data.forEach((record) => {
            const [theme, icon] = themeOf(record.type);
            const formattedDate = new Date(record.date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
            const meta = [formattedDate, record.type, record.file ? `${record.file.mime.split('/')[1].toUpperCase()} · ${(record.file.size / 1048576).toFixed(1)} MB` : null].filter(Boolean).join(' • ');

            const block = document.createElement('div');
            block.className = `glass-card p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between border-l-4 border-${theme}-500 hover:shadow-lg transition cursor-pointer`;
            block.innerHTML = `
                <div class="flex items-center gap-4 w-full mb-3 sm:mb-0">
                    <div class="bg-${theme}-50 p-3 rounded-lg text-${theme}-600 text-xl flex-shrink-0">${icon}</div>
                    <div class="flex-1 min-w-0">
                        <h4 class="font-bold text-slate-900 truncate">${escapeHtml(record.title)}</h4>
                        <p class="text-xs font-semibold text-slate-500 mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis">${escapeHtml(meta)}</p>
                    </div>
                </div>
                <button class="view-summary-btn text-${theme}-600 font-bold text-sm bg-${theme}-50 hover:bg-${theme}-100 px-4 py-2 rounded-xl transition whitespace-nowrap">View Summary</button>
            `;
            block.addEventListener('click', () => this.openModal(record));
            this.listEl.appendChild(block);
        });
    }

    // ── Create / upload ─────────────────────────────────────────────────────
    requireLogin() {
        if (this.loggedIn) return true;
        alert('Please log in to use your Health Vault.');
        window.location.href = 'login.html?next=health-vault.html';
        return false;
    }

    async createRecord(fields, file) {
        if (!this.requireLogin()) return null;
        const created = await nexusApi('/api/vault', { method: 'POST', body: fields });
        if (!created.ok) {
            alert(created.data && created.data.details ? created.data.details.map((d) => `${d.field}: ${d.message}`).join('\n') : (created.data && created.data.message) || 'Could not save record');
            return null;
        }
        let record = created.data;
        if (file) {
            if (file.size > MAX_FILE) { alert('File is larger than 5 MB - the record was saved without the attachment.'); }
            else {
                const res = await nexusFetch(`/api/vault/${record._id}/file?name=${encodeURIComponent(file.name)}`, { method: 'PUT', body: file, headers: { 'Content-Type': 'application/octet-stream' } });
                const body = await res.json().catch(() => ({}));
                if (res.ok) record = body; else alert(`Record saved, but the file was rejected: ${body.message || 'unsupported file'}`);
            }
        }
        await this.load();
        return record;
    }

    setupForm() {
        const form = document.getElementById('recordForm');
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const val = (id) => document.getElementById(id).value.trim();
            const lines = (id) => val(id).split('\n').map((l) => l.trim()).filter(Boolean);
            const fields = {
                title: val('rf-title'), type: val('rf-type'), date: val('rf-date') || undefined,
                doctor: val('rf-doctor') || undefined, hospital: val('rf-hospital') || undefined, diagnosis: val('rf-diagnosis') || undefined,
                observations: lines('rf-observations'), prescriptions: lines('rf-prescriptions'), nextVisit: val('rf-next') || undefined,
            };
            const file = document.getElementById('rf-file').files[0];
            const rec = await this.createRecord(fields, file);
            if (rec) { form.reset(); this.openModal(rec); }
        });
    }

    setupDragDrop() {
        const dropZone = document.getElementById('dropZone');
        const fileInput = document.getElementById('fileInput');
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((ev) => dropZone.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); }, false));
        ['dragenter', 'dragover'].forEach((ev) => dropZone.addEventListener(ev, () => dropZone.classList.add('active'), false));
        ['dragleave', 'drop'].forEach((ev) => dropZone.addEventListener(ev, () => dropZone.classList.remove('active'), false));
        dropZone.addEventListener('drop', (e) => this.handleFiles(e.dataTransfer.files), false);
        fileInput.addEventListener('change', (e) => this.handleFiles(e.target.files), false);
    }

    async handleFiles(files) {
        if (!files.length) return;
        const file = files[0];
        const type = this.filterTypeEl.value !== 'All' ? this.filterTypeEl.value : 'Lab Report';
        const rec = await this.createRecord({ title: file.name.replace(/\.[^/.]+$/, '').slice(0, 150) || 'Uploaded report', type }, file);
        if (rec) this.openModal(rec);
    }

    // ── Modal ───────────────────────────────────────────────────────────────
    setupModal() {
        this.closeModalBtn.addEventListener('click', () => this.closeModal());
        this.modal.addEventListener('click', (e) => { if (e.target === this.modal) this.closeModal(); });
        document.getElementById('downloadPdfBtn')?.addEventListener('click', () => this.downloadCurrent());
    }

    async downloadCurrent() {
        const r = this.current;
        if (!r) return;
        if (!r.file) { alert('No file is attached to this record.'); return; }
        const res = await nexusFetch(`/api/vault/${r._id}/file`);
        if (!res.ok) { alert('Could not download the file.'); return; }
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url; a.download = r.file.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    openModal(record) {
        this.current = record;
        const [theme] = themeOf(record.type);
        const dash = '—';
        document.getElementById('modalTitle').textContent = record.title;
        document.getElementById('modalSubtitle').textContent = `${new Date(record.date).toLocaleDateString()} • ${record.type}`;
        document.getElementById('modalDoc').textContent = record.doctor || dash;
        document.getElementById('modalHosp').textContent = record.hospital || dash;
        document.getElementById('modalDiag').textContent = record.diagnosis || dash;
        document.getElementById('modalNextVisit').textContent = record.nextVisit || dash;
        document.getElementById('modalObs').innerHTML = (record.observations || []).map((o) => `<li>${escapeHtml(o)}</li>`).join('') || `<li>${dash}</li>`;
        document.getElementById('modalMeds').innerHTML = (record.prescriptions || []).map((p) => `<li>${escapeHtml(p)}</li>`).join('') || `<li>${dash}</li>`;
        const dl = document.getElementById('downloadPdfBtn');
        if (dl) dl.style.display = record.file ? '' : 'none';

        const header = document.getElementById('modalTitle').parentElement.parentElement;
        header.className = `p-6 text-white flex justify-between items-center bg-${theme}-600`;

        this.runSummary(record);

        this.modal.classList.remove('hidden');
        void this.modal.offsetWidth;
        this.modalContent.classList.remove('scale-95', 'opacity-0');
        this.modalContent.classList.add('scale-100', 'opacity-100');
    }

    closeModal() {
        this.modalContent.classList.remove('scale-100', 'opacity-100');
        this.modalContent.classList.add('scale-95', 'opacity-0');
        setTimeout(() => this.modal.classList.add('hidden'), 300);
    }

    /** Real AI summary of the record's entered details (server-side, rate limited). */
    async runSummary(record) {
        const $ = (id) => document.getElementById(id);
        $('analysisPlaceholder').classList.add('hidden');
        $('analysisContent').classList.add('hidden');
        $('analysisLoading').classList.remove('hidden');

        const lang = localStorage.getItem('nexus-care-lang') || 'en';
        const { ok, data } = await nexusApi(`/api/vault/${record._id}/summary`, { method: 'POST', body: { lang }, redirectOnAuthFail: false });

        $('analysisLoading').classList.add('hidden');
        $('analysisContent').classList.remove('hidden');
        if (ok) {
            $('summaryBody').innerHTML = NexusUtil.mdToHtml(data.summary);
            $('aiActionText').textContent = 'AI summaries are informational only. Please review your results with your doctor.';
        } else {
            $('summaryBody').textContent = (data && data.message) || 'The AI summary is unavailable right now.';
            $('aiActionText').textContent = 'You can still read and download your record.';
        }
    }

    // ── Emergency QR (built from the signed-in profile - nothing hard-coded) ──
    setupQR() {
        const qrBtn = document.getElementById('showQRBtn');
        const qrModal = document.getElementById('qrModal');
        const closeQR = document.getElementById('closeQR');

        qrBtn.addEventListener('click', async () => {
            if (!this.requireLogin()) return;
            const { ok, data } = await nexusApi('/api/auth/profile', { redirectOnAuthFail: false });
            const contact = localStorage.getItem('nexus_emergency_contact') || 'not set';
            const text = ok
                ? `Emergency Profile: ${data.firstName} ${data.lastName}; Blood group: ${data.bloodGroup || 'unknown'}; Emergency contact: ${contact}`
                : 'Emergency Profile unavailable';
            qrModal.classList.remove('hidden');
            document.getElementById('qrcode').innerHTML = '';
            new QRCode(document.getElementById('qrcode'), { text, width: 200, height: 200, colorDark: '#b91c1c', colorLight: '#ffffff' });
        });

        closeQR.addEventListener('click', () => qrModal.classList.add('hidden'));
        qrModal.addEventListener('click', (e) => { if (e.target === qrModal) qrModal.classList.add('hidden'); });
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.healthVault = new HealthVault();
});
