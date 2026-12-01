// === Data and State Management ===
// Telemedicine page state. Doctors, prescriptions and the signed-in user all come from the real backend.
const sessionUser = () => (window.authStore && window.authStore.getUser()) || null;
const guestUser = () => ({ id: null, name: 'Guest', email: '', role: 'guest' });
let state = {
    user: sessionUser() ? { ...sessionUser(), name: sessionUser().name || 'You' } : guestUser(),
    doctors: [],
    prescriptions: [],
    loadError: null,
    currentCall: null,
    paymentStatus: 'paid' // online payments are not part of this release: consultations are not gated
};

/** Maps an API doctor to the shape this page renders. */
const toTelemedDoctor = (d) => ({
    id: d.id,
    name: d.name,
    specialty: d.specialty || 'General Medicine',
    experience: `${d.experience || 0} years`,
    rating: d.rating || 0,
    image: d.image || 'https://ui-avatars.com/api/?background=0D8ABC&color=fff&name=' + encodeURIComponent(d.name || 'Dr'),
    available: d.availability !== 'unavailable',
    consultationFee: d.consultationFee || 0,
    description: d.bio || '',
    education: d.education || '',
    languages: d.languages || [],
    education_certifications: (d.education_details || []).map((e) => `${e.degree} - ${e.institution}`).concat(d.certifications || []).join(', '),
    specialties_services: (d.services || []).join(', '),
    awards_recognition: (d.awards || []).map((x) => x.title).join(', '),
    contact_phone: d.phone || '',
    office_hours: (d.office_hours || []).filter((h) => !h.closed).map((h) => `${h.day}: ${h.hours}`).join(', '),
    insurance_accepted: (d.insurance_accepted || []).join(', '),
});

async function loadTelemedicineData() {
    try {
        const res = await nexusFetch('/api/doctors?limit=100', { redirectOnAuthFail: false });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        state.doctors = ((await res.json()).doctors || []).map(toTelemedDoctor);
        state.loadError = null;
    } catch (e) {
        state.loadError = 'Could not load doctors. Please check your connection and try again.';
    }
    if (sessionUser()) {
        try {
            const res = await nexusFetch('/api/pharmacy/prescriptions', { redirectOnAuthFail: false });
            if (res.ok) {
                state.prescriptions = (await res.json()).map((p) => ({
                    id: p._id, patientName: state.user.name, doctorName: p.doctorName, status: String(p.status || 'Active').toLowerCase(),
                    diagnosis: '—', medications: p.medicines || [], instructions: p.notes || '—', date: new Date(p.date).toLocaleDateString(),
                }));
            }
        } catch (e) { /* prescriptions stay empty */ }
    }
}

// ======== Rendering functions ========
function renderHeader() {
    const headerEl = document.getElementById('header');
    headerEl.innerHTML = `
    <nav class="navbar">
        <div class="nav-container">
            <div class="nav-logo">
                <svg class="logo-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M9 12l2 2 4-4" />
                    <path d="M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 0 1-1.043 3.296 3.745 3.745 0 0 1-3.296 1.043A3.745 3.745 0 0 1 12 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 0 1-3.296-1.043 3.746 3.746 0 0 1-1.043-3.296A3.745 3.745 0 0 1 3 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 0 1 1.043-3.296 3.746 3.746 0 0 1 3.296-1.043A3.746 3.746 0 0 1 12 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 0 1 3.296 1.043 3.746 3.746 0 0 1 1.043 3.296A3.745 3.745 0 0 1 21 12z" />
                </svg>
                <a href="index.html">
                    <span class="logo-text">Nexus Care</span>
                </a>
            </div>
            <ul class="nav-menu">
                <li><a href="index.html" class="nav-link" data-i18n="nav_home">Home</a></li>
                <li><a href="doctors.html" class="nav-link" data-i18n="nav_doctors">Find a Doctor</a></li>
                <li><a href="appointment.html" class="nav-link" data-i18n="nav_appointment">Book Appointment</a></li>
                <li><a href="onlinetelemedince.html" class="nav-link active" data-i18n="nav_telemedicine">Online Telemedicine</a></li>
                <li><a href="ai-mentor.html" class="nav-link" data-i18n="nav_ai_mentor">AI Mentor</a></li>
                <li><a href="aisymtom.html" class="nav-link" data-i18n="nav_ai_symptoms">AI Symptoms</a></li>
                <li><a href="meditranslate.html" class="nav-link" data-i18n="nav_meditranslate">MediTranslate</a></li>
                <li><a href="reminder.html" class="nav-link" data-i18n="nav_reminder">Reminder</a></li>
            </ul>
            <div class="nav-actions">
                <a href="emergency.html" class="btn btn-outline" data-i18n="nav_emergency">Emergency</a>
            </div>
            <button class="mobile-menu-toggle" id="mobileMenuToggle">
                <span></span>
                <span></span>
                <span></span>
            </button>
        </div>
    </nav>
    `;
}

function renderDoctorList() {
    if (state.loadError || state.doctors.length === 0) {
        return `<div class="max-w-3xl mx-auto text-center py-24 text-gray-500">${escapeHtml(state.loadError || 'No doctors are available yet. Please check back soon.')}</div>`;
    }
    const specialties = [...new Set(state.doctors.map(d => d.specialty))];

    const doctorsHtml = state.doctors.map(doctor => `
        <div class="bg-white rounded-2xl shadow-lg overflow-hidden transition-all duration-300 transform hover:-translate-y-1 doctor-card-horizontal">
            <div class="relative">
                <img src="${escapeHtml(doctor.image)}" alt="${escapeHtml(doctor.name)}" class="w-full h-64 object-cover" />
                <div class="absolute top-4 right-4">
                    <span class="px-3 py-1 rounded-full text-sm font-medium ${doctor.available ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                        ${doctor.available ? 'Available' : 'Busy'}
                    </span>
                </div>
            </div>
            <div class="p-6">
                <div class="flex items-center justify-between mb-3">
                    <h3 class="text-xl font-bold text-gray-900">${escapeHtml(doctor.name)}</h3>
                    <div class="flex items-center space-x-1">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-star text-yellow-400 fill-current"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                        <span class="text-sm font-medium text-gray-700">${escapeHtml(doctor.rating)}</span>
                    </div>
                </div>
                <div class="space-y-2 mb-4">
                    <div class="flex items-center text-gray-600">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-map-pin mr-2"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                        <span class="text-sm">${escapeHtml(doctor.specialty)}</span>
                    </div>
                    <div class="flex items-center text-gray-600">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-clock mr-2"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                        <span class="text-sm">${escapeHtml(doctor.experience)} experience</span>
                    </div>
                    <div class="flex items-center text-gray-600">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-dollar-sign mr-2"><line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                        <span class="text-sm">$${escapeHtml(doctor.consultationFee)} consultation</span>
                    </div>
                </div>
                <p class="text-gray-600 text-sm mb-6 line-clamp-2">
                    ${escapeHtml(doctor.description)}
                </p>
                <a href="#" onclick="navigate('/doctor/${escapeHtml(doctor.id)}')" class="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 px-6 rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all duration-200 text-center block">
                    View Profile
                </a>
            </div>
        </div>
    `).join('');

    return `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div class="text-center mb-12">
                <h1 class="text-4xl font-bold text-gray-900 mb-4">Find Your Perfect Doctor</h1>
                <p class="text-xl text-gray-600 max-w-2xl mx-auto">Connect with experienced healthcare professionals for online consultations</p>
            </div>
            <div class="bg-white rounded-2xl shadow-lg p-6 mb-8">
                <div class="flex flex-col md:flex-row gap-4">
                    <div class="flex-1">
                        <div class="relative">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-search absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                            <input type="text" placeholder="Search doctors by name or specialty..." class="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
                        </div>
                    </div>
                    <div class="flex gap-4">
                        <select class="px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent">
                            <option value="">All Specialties</option>
                            ${specialties.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')}
                        </select>
                        <label class="flex items-center space-x-2 bg-gray-50 px-4 py-3 rounded-xl">
                            <input type="checkbox" class="text-blue-600 focus:ring-blue-500" />
                            <span class="text-sm font-medium text-gray-700">Available Only</span>
                        </label>
                    </div>
                </div>
            </div>
            <div class="container-horizontal-scroll">
                ${doctorsHtml}
            </div>
        </div>
    `;
}

function renderDoctorProfile(id) {
    const doctor = state.doctors.find(d => d.id === id);
    if (!doctor) return `<div class="text-center">Doctor not found.</div>`;

    // Conditional rendering based on payment status
    const buttons = state.paymentStatus === 'paid' ?
        `
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button onclick="startPhoneCall('${escapeHtml(doctor.id)}')" class="flex items-center justify-center space-x-2 py-3 px-6 rounded-xl font-semibold transition-all duration-200 ${doctor.available ? 'bg-gradient-to-r from-green-600 to-green-700 text-white hover:from-green-700 hover:to-green-800' : 'bg-gradient-to-r from-red-600 to-red-700 text-white hover:from-red-700 hover:to-red-800'}">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-phone"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                <span>Phone Call</span>
            </button>
            <button onclick="handleGoogleMeet()" class="flex items-center justify-center space-x-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-3 px-6 rounded-xl font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all duration-200">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-video"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/></svg>
                <span>Google Meet</span>
            </button>
            <button onclick="showBookingModal()" class="flex items-center justify-center space-x-2 bg-gradient-to-r from-purple-600 to-purple-700 text-white py-3 px-6 rounded-xl font-semibold hover:from-purple-700 hover:to-purple-800 transition-all duration-200">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-message-circle"><path d="M7.9 20A9.9 9.9 0 0 1 4 15.11a9.09 9.09 0 0 1 0-7.22A9.9 9.9 0 0 1 15.11 4c1.66 0 3.24.3 4.67.84a.55.55 0 0 1 .37.4c.15.52.22 1.05.22 1.62V9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7.5a.5.5 0 0 1 .5-.5c.86 0 1.69.1 2.47.33l-1.3-1.3a1 1 0 0 0-1.4 1.4Z"/></svg>
                <span>Book Consultation</span>
            </button>
        </div>` :
        `
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button onclick="simulatePayment('${escapeHtml(doctor.id)}')" class="flex items-center justify-center space-x-2 py-3 px-6 rounded-xl font-semibold bg-green-600 text-white hover:bg-green-700 transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-credit-card"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
                <span>Pay Now - $${escapeHtml(doctor.consultationFee)}</span>
            </button>
        </div>
        `

    return `
        <div class="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <a href="#" onclick="navigate('/')" class="text-blue-600 hover:text-blue-700 mb-6 flex items-center space-x-2">
                <span>← Back to Doctors</span>
            </a>
            <div class="bg-white rounded-2xl shadow-lg overflow-hidden">
                <div class="md:flex">
                    <div class="md:w-1/3">
                        <img src="${escapeHtml(doctor.image)}" alt="${escapeHtml(doctor.name)}" class="w-full h-96 md:h-full object-cover" />
                    </div>
                    <div class="md:w-2/3 p-8">
                        <div class="flex items-start justify-between mb-6">
                            <div>
                                <h1 class="text-3xl font-bold text-gray-900 mb-2">${escapeHtml(doctor.name)}</h1>
                                <p class="text-xl text-blue-600 font-semibold mb-4">${escapeHtml(doctor.specialty)}</p>
                                <div class="flex items-center space-x-4 mb-4">
                                    <div class="flex items-center space-x-1">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-star text-yellow-400 fill-current"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/><path /></svg>
                                        <span class="text-lg font-medium">${escapeHtml(doctor.rating)}</span>
                                    </div>
                                    <div class="flex items-center space-x-2 text-gray-600">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-clock"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                                        <span>${escapeHtml(doctor.experience)}</span>
                                    </div>
                                    <div class="flex items-center space-x-2 text-gray-600">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" viewBox="0 0 24 24" class="lucide lucide-dollar-sign"><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                                        <span>$${escapeHtml(doctor.consultationFee)}</span>
                                    </div>
                                </div>
                            </div>
                            <div class="text-right">
                                <span class="inline-block px-4 py-2 rounded-full text-sm font-medium ${doctor.available ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                                    ${doctor.available ? 'Available Now' : 'Currently Busy'}
                                </span>
                            </div>
                        </div>
                        <div class="mb-8">
                            <h3 class="text-lg font-semibold text-gray-900 mb-3">About</h3>
                            <p class="text-gray-600 leading-relaxed">${escapeHtml(doctor.description)}</p>
                        </div>

                        ${doctor.education_certifications ? `
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8 pt-8 border-t border-gray-100">
                            <div>
                                <h3 class="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                                    <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" class="mr-2 text-blue-600"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>
                                    Education & Certifications
                                </h3>
                                <p class="text-gray-600 text-sm leading-relaxed">${escapeHtml(doctor.education_certifications)}</p>
                            </div>
                            <div>
                                <h3 class="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                                    <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" class="mr-2 text-blue-600"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
                                    Specialties & Services
                                </h3>
                                <p class="text-gray-600 text-sm leading-relaxed">${escapeHtml(doctor.specialties_services)}</p>
                            </div>
                            <div>
                                <h3 class="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                                    <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" class="mr-2 text-blue-600"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>
                                    Awards & Recognition
                                </h3>
                                <p class="text-gray-600 text-sm leading-relaxed">${escapeHtml(doctor.awards_recognition)}</p>
                            </div>
                            <div>
                                <h3 class="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                                    <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" class="mr-2 text-blue-600"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                                    Contact & Hours
                                </h3>
                                <div class="space-y-2">
                                    <p class="text-gray-600 text-sm"><strong>Phone:</strong> ${escapeHtml(doctor.contact_phone)}</p>
                                    <p class="text-gray-600 text-sm"><strong>Office Hours:</strong> ${escapeHtml(doctor.office_hours)}</p>
                                </div>
                            </div>
                            <div class="md:col-span-2">
                                <h3 class="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                                    <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" class="mr-2 text-blue-600"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                                    Insurance Accepted
                                </h3>
                                <p class="text-gray-600 text-sm">${escapeHtml(doctor.insurance_accepted)}</p>
                            </div>
                        </div>
                        ` : ''}
                        
                        ${escapeHtml(buttons)}

                        ${!doctor.available && state.paymentStatus === 'paid' ? `<div class="mt-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg"><p class="text-sm text-yellow-800"><strong>Doctor is currently unavailable.</strong> You can call 818484488 for immediate assistance or book a consultation for later.</p></div>` : ''}
                    </div>
                </div>
            </div>
            <div id="booking-modal" class="hidden fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
                <div class="bg-white rounded-2xl p-8 max-w-md w-full max-h-[90vh] overflow-y-auto">
                    <h3 class="text-xl font-bold mb-4">Book Consultation</h3>
                    
                    <form id="booking-form" class="space-y-4">
                        <input type="hidden" id="booking-doctor-id" value="${escapeHtml(doctor.id)}">
                        
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Consultation Mode</label>
                            <select id="consultation-mode" class="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" onchange="toggleConsultationFields()">
                                <option value="audio">Normal Audio Call</option>
                                <option value="meet">Google Meet</option>
                                <option value="skype">Skype</option>
                            </select>
                        </div>

                        <div id="mode-audio-info" class="p-3 bg-blue-50 text-blue-800 rounded-lg text-sm">
                            Phone consultation will be initiated at scheduled time.
                        </div>

                        <div id="mode-meet-field" class="hidden">
                            <label class="block text-sm font-medium text-gray-700 mb-1">Google Meet Link</label>
                            <input type="url" id="meet-link" placeholder="https://meet.google.com/..." class="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
                        </div>

                        <div id="mode-skype-field" class="hidden">
                            <label class="block text-sm font-medium text-gray-700 mb-1">Skype ID</label>
                            <input type="text" id="skype-id" placeholder="live:.cid.xxxx" class="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Date & Time</label>
                            <input type="datetime-local" id="booking-time" required class="w-full p-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500">
                        </div>

                        <div class="flex space-x-3 pt-4">
                            <button type="button" onclick="submitBooking()" class="flex-1 bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors font-bold">Confirm Booking</button>
                            <button type="button" onclick="hideBookingModal()" class="flex-1 bg-gray-200 text-gray-800 py-2 px-4 rounded-lg hover:bg-gray-300 transition-colors">Close</button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    `;
}

function renderPrescriptionManager() {
    const prescriptionHtml = state.prescriptions.map(p => `
        <div class="bg-white rounded-xl shadow-lg p-6">
            <div class="flex items-center justify-between mb-4">
                <h3 class="text-xl font-bold text-gray-900">Prescription for ${escapeHtml(p.patientName)}</h3>
                <span class="px-3 py-1 rounded-full text-xs font-medium ${p.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}">
                    ${escapeHtml(p.status)}
                </span>
            </div>
            <p class="text-sm text-gray-600 mb-2"><strong>Diagnosis:</strong> ${escapeHtml(p.diagnosis)}</p>
            <p class="text-sm text-gray-600 mb-4"><strong>Prescribed by:</strong> ${escapeHtml(p.doctorName)}</p>
            <div class="bg-gray-50 p-4 rounded-lg mb-4">
                <h4 class="font-semibold text-gray-800 mb-2">Medications:</h4>
                <ul class="space-y-2">
                    ${p.medications.map(m => `
                        <li>
                            <p class="text-sm text-gray-700"><strong>${escapeHtml(m.name)}</strong> - ${escapeHtml(m.dosage)}, ${escapeHtml(m.frequency)} for ${escapeHtml(m.duration)}</p>
                        </li>
                    `).join('')}
                </ul>
            </div>
            <p class="text-sm text-gray-600 mb-4"><strong>Instructions:</strong> ${escapeHtml(p.instructions)}</p>
            <p class="text-xs text-gray-500 text-right">Date: ${escapeHtml(p.date)}</p>
        </div>
    `).join('');

    return `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div class="text-center mb-8">
                <h1 class="text-3xl font-bold text-gray-900">Your Prescriptions</h1>
                <p class="text-gray-600">View and manage your digital prescriptions.</p>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                ${prescriptionHtml}
            </div>
            ${state.prescriptions.length === 0 ? `<p class="text-center text-gray-500">No prescriptions found.</p>` : ''}
        </div>
    `;
}

function renderVideoCall(call) {
    if (!call) return '';
    return `
        <div class="fixed inset-0 bg-gray-900 text-white flex flex-col p-4">
            <div class="flex-grow flex items-center justify-center relative">
                <div class="w-full max-w-4xl h-full max-h-96 rounded-xl bg-gray-800 shadow-xl overflow-hidden relative">
                    <img src="${escapeHtml(call.doctor.image)}" alt="Doctor" class="w-full h-full object-cover opacity-70" />
                    <div class="absolute bottom-4 right-4 bg-gray-900 bg-opacity-70 rounded-full px-4 py-2 flex items-center space-x-2">
                        <span class="relative flex h-3 w-3">
                            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                            <span class="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
                        </span>
                        <span class="text-sm font-medium">In Call</span>
                    </div>
                </div>
                <div class="absolute top-4 right-4 w-32 h-24 bg-gray-600 rounded-lg shadow-lg overflow-hidden border-2 border-white">
                    <img src="https://images.pexels.com/photos/3786157/pexels-photo-3786157.jpeg?auto=compress&cs=tinysrgb&w=300" alt="Patient" class="w-full h-full object-cover" />
                </div>
            </div>
            <div class="flex justify-center items-center py-6">
                <button onclick="endVideoCall()" class="bg-red-600 text-white px-6 py-3 rounded-full font-bold text-lg hover:bg-red-700 transition-colors">
                    End Call
                </button>
            </div>
        </div>
    `;
}

// ======== App functions ========

function startPhoneCall(doctorId) {
    const doctor = state.doctors.find(d => d.id === doctorId);
    const phone = doctor && String(doctor.contact_phone || '').replace(/[^+\d]/g, '');
    if (phone) {
        window.open(`tel:${phone}`, '_self');
    } else {
        alert('This doctor has not published a phone number. Please book a consultation instead.');
    }
}

// Payments are not part of this release (consultations are not gated behind payment).
function simulatePayment() {
    alert('Online payment is not available yet.');
}

/** Doctors can switch their own "accepting patients" flag; stored on their profile. */
async function toggleAvailability(doctorId) {
    const doc = state.doctors.find(d => d.id === doctorId);
    if (!doc || state.user._id !== doctorId) return;
    const res = await nexusFetch('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ acceptingPatients: !doc.available }) });
    if (res.ok) { doc.available = !doc.available; navigate('/admin'); } else { alert('Could not update availability.'); }
}

// Roles come from the signed-in account and cannot be switched client-side.
function switchRole() {
    alert('Your role is determined by your account.');
}

// Google Meet consultations use a link supplied in the booking (no shared default meeting).
function handleGoogleMeet() {
    showBookingModal();
    const mode = document.getElementById('consultation-mode');
    if (mode) { mode.value = 'meet'; toggleConsultationFields(); }
}

function endVideoCall() {
    state.currentCall = null;
    renderApp();
}

function showBookingModal() {
    const modal = document.getElementById('booking-modal');
    if (modal) modal.classList.remove('hidden');
}

function hideBookingModal() {
    const modal = document.getElementById('booking-modal');
    if (modal) modal.classList.add('hidden');
}


const currentView = () => new URLSearchParams(window.location.search).get('view') || '/';
window.navigate = (path) => {
    window.history.pushState({}, '', path === '/' ? 'onlinetelemedince.html' : `onlinetelemedince.html?view=${encodeURIComponent(path)}`);
    renderApp();
};

function toggleConsultationFields() {
    const mode = document.getElementById('consultation-mode').value;
    const audioInfo = document.getElementById('mode-audio-info');
    const meetField = document.getElementById('mode-meet-field');
    const skypeField = document.getElementById('mode-skype-field');

    if (audioInfo) audioInfo.classList.toggle('hidden', mode !== 'audio');
    if (meetField) meetField.classList.toggle('hidden', mode !== 'meet');
    if (skypeField) skypeField.classList.toggle('hidden', mode !== 'skype');
}

async function submitBooking() {
    const doctorId = document.getElementById('booking-doctor-id').value;
    const mode = document.getElementById('consultation-mode').value;
    const time = document.getElementById('booking-time').value;
    const meetLink = document.getElementById('meet-link').value.trim();
    const skypeId = document.getElementById('skype-id').value.trim();

    if (!sessionUser()) {
        alert('Please log in to book a consultation.');
        window.location.href = 'login.html?next=onlinetelemedince.html';
        return;
    }
    if (!time) {
        alert('Please select a date and time.');
        return;
    }
    if (mode === 'meet' && !meetLink) {
        alert('Please provide a Google Meet link.');
        return;
    }
    if (mode === 'skype' && !skypeId) {
        alert('Please provide your Skype ID.');
        return;
    }

    // datetime-local value -> plain date + "hh:mm AM/PM"
    const when = new Date(time);
    if (Number.isNaN(when.getTime())) { alert('Please choose a valid date and time.'); return; }
    const date = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
    const h = when.getHours();
    const timeLabel = `${String(h % 12 || 12).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;

    try {
        const response = await nexusFetch('/api/consultation/book-consultation', {
            method: 'POST',
            body: JSON.stringify({ doctorId, mode, date, time: timeLabel, meetLink: mode === 'meet' ? meetLink : null, skypeId: mode === 'skype' ? skypeId : null })
        });
        const data = await response.json().catch(() => ({}));

        if (response.ok) {
            alert(data.message || 'Consultation requested.');
            hideBookingModal();
        } else {
            const detail = data.details ? data.details.map((d) => d.message).join(', ') : data.message;
            alert(`Failed to book: ${detail || 'please try again.'}`);
        }
    } catch (error) {
        console.error('Booking error:', error);
        alert('Connection error. Is the backend running?');
    }
}

// ======== Router & renderer ========

function renderApp() {
    renderHeader();
    const appContainer = document.getElementById('app-container');
    const path = currentView();

    if (state.currentCall) {
        appContainer.innerHTML = renderVideoCall(state.currentCall);
    } else if (path.startsWith('/doctor/')) {
        const id = path.split('/')[2];
        appContainer.innerHTML = renderDoctorProfile(id);
    } else if (path === '/admin') {
        appContainer.innerHTML = renderAdminDashboard();
    } else if (path === '/prescriptions') {
        appContainer.innerHTML = renderPrescriptionManager();
    } else {
        appContainer.innerHTML = renderDoctorList();
    }

    // Re-apply translations for dynamically rendered content
    if (window.applyTranslations) window.applyTranslations();
}

// ========== Doctor / admin console (real data) ==========
let consoleData = null;
async function loadConsoleData() {
    if (state.user.role !== 'doctor') return;
    const res = await nexusFetch('/api/appointments/doctor/dashboard', { redirectOnAuthFail: false });
    consoleData = res.ok ? await res.json() : null;
}

function renderAdminDashboard() {
    if (!['doctor', 'admin'].includes(state.user.role)) {
        return `
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-center">
                <h1 class="text-3xl font-bold text-gray-900 mb-4">Access Denied</h1>
                <p class="text-gray-600">This page is for doctors and administrators.</p>
            </div>
        `;
    }
    if (state.user.role === 'admin') {
        return `<div class="max-w-7xl mx-auto px-4 py-8 text-center">
            <h1 class="text-3xl font-bold text-gray-900 mb-4">Administrator</h1>
            <p class="text-gray-600 mb-4">Approve doctor registrations from your dashboard.</p>
            <a href="dashboard.html" class="inline-block px-6 py-3 rounded-xl bg-blue-600 text-white font-semibold">Open dashboard</a></div>`;
    }

    const c = consoleData ? consoleData.counts : {};
    const stats = consoleData ? [
        { label: 'Pending requests', value: c.pending || 0, color: 'bg-yellow-500' },
        { label: 'Confirmed', value: c.confirmed || 0, color: 'bg-green-500' },
        { label: "Today's consultations", value: consoleData.today.length, color: 'bg-blue-500' },
        { label: 'Completed', value: c.completed || 0, color: 'bg-purple-500' },
    ] : [];
    const statsHtml = stats.map(stat => `
        <div class="bg-white rounded-xl shadow-lg p-6">
            <div class="${stat.color} w-3 h-3 rounded-full mb-4"></div>
            <h3 class="text-2xl font-bold text-gray-900 mb-1">${stat.value}</h3>
            <p class="text-gray-600">${stat.label}</p>
        </div>`).join('');

    const me = state.doctors.find(d => d.id === state.user._id);
    const availability = me ? `
        <div class="bg-white rounded-xl shadow-lg p-6">
            <h3 class="text-lg font-semibold text-gray-900 mb-4">Availability Status</h3>
            <button onclick="toggleAvailability(${jsArg(me.id)})" class="px-4 py-2 rounded-lg font-medium ${me.available ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
                ${me.available ? 'Accepting patients' : 'Not accepting patients'} (click to change)
            </button>
        </div>` : `<p class="text-gray-500">Your profile becomes visible here once an administrator approves it.</p>`;

    return `
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div class="mb-8">
                <h1 class="text-3xl font-bold text-gray-900 mb-4">Doctor Dashboard</h1>
                <p class="text-gray-600">Welcome back, ${escapeHtml(state.user.name)}. <a class="text-blue-600 font-semibold" href="dashboard.html">Manage appointment requests</a></p>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">${statsHtml}</div>
            ${availability}
        </div>
    `;
}

// Initial render and popstate listener
window.onload = async () => {
    renderApp();            // shows the page shell immediately
    await Promise.all([loadTelemedicineData(), loadConsoleData()]);
    state.user = sessionUser() ? { ...sessionUser(), name: sessionUser().name || 'You' } : guestUser();
    renderApp();
};
window.addEventListener('authStateChanged', () => { state.user = sessionUser() ? { ...sessionUser(), name: sessionUser().name || 'You' } : guestUser(); });

window.onpopstate = () => {
    renderApp();
};
