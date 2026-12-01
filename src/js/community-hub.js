class CommunityHub {
    constructor() {
        this.posts = [];
        this.apiBase = '/api/community';
        this.init();
    }

    init() {
        this.fetchPosts();
        this.setupFilters();
        this.setupForm();
    }

    async fetchPosts() {
        try {
            const res = await nexusFetch(`${this.apiBase}/discussions`, { redirectOnAuthFail: false });
            const data = await res.json();
            this.posts = res.ok && data.success ? data.discussions.map((d) => ({
                ...d, initials: d.authorInitials, time: this.timeAgo(d.createdAt),
                title: d.status && d.status !== 'Approved' ? `${d.title} (${d.status === 'Pending' ? 'awaiting review' : d.status.toLowerCase()})` : d.title,
            })) : [];
            this.loadError = !res.ok;
        } catch (error) {
            this.posts = [];
            this.loadError = true;
        }
        this.renderPosts();
    }

    timeAgo(date) {
        const m = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
        if (m < 1) return 'just now';
        if (m < 60) return `${m} min ago`;
        if (m < 1440) return `${Math.floor(m / 60)} hours ago`;
        return `${Math.floor(m / 1440)} days ago`;
    }

    renderPosts(filter = 'all') {
        const container = document.getElementById('postsContainer');
        if (!container) return;

        const filtered = filter === 'all' ? this.posts : this.posts.filter(p => p.type === filter);
        if (filtered.length === 0) {
            container.innerHTML = `<div class="text-center p-10 text-slate-400 italic">${this.loadError ? 'Could not load discussions right now.' : 'No discussions yet — be the first to start one!'}</div>`;
            return;
        }

        container.innerHTML = filtered.map(post => `
            <div class="forum-post animate-fade-in shadow-xl shadow-rose-900/5 mb-6">
                <div class="flex justify-between items-start mb-4">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center font-bold">
                            ${escapeHtml(post.initials || '??')}
                        </div>
                        <div>
                            <h4 class="font-bold text-slate-900">${escapeHtml(post.title)}</h4>
                            <p class="text-xs text-slate-500">${escapeHtml(post.author)} • ${escapeHtml(post.time)}</p>
                        </div>
                    </div>
                    <span class="tag tag-${escapeHtml(post.type)}">${escapeHtml(post.category)}</span>
                </div>
                <p class="text-slate-600 text-sm mb-4">${escapeHtml(post.content)}</p>
                <div class="flex justify-between items-center text-slate-400 text-xs font-bold">
                    <div class="flex gap-4">
                        <span>❤️ ${escapeHtml(post.likes)}</span>
                        <span>💬 ${escapeHtml(post.comments)}</span>
                    </div>
                </div>
            </div>
        `).join('');
    }

    setupFilters() {
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active', 'bg-rose-50', 'text-rose-600'));
                btn.classList.add('active', 'bg-rose-50', 'text-rose-600');
                this.renderPosts(btn.dataset.filter);
            });
        });
    }

    setupForm() {
        const modal = document.getElementById('discussionModal');
        const openBtn = document.getElementById('startDiscussionBtn');
        const closeBtn = document.getElementById('closeDiscussion');
        const form = document.getElementById('discussionForm');

        if (openBtn) openBtn.onclick = () => modal.classList.remove('hidden');
        if (closeBtn) closeBtn.onclick = () => modal.classList.add('hidden');

        if (form) {
            form.onsubmit = async (e) => {
                e.preventDefault();
                if (!window.authStore || !window.authStore.isAuthenticated()) {
                    alert('Please log in to post in the community.');
                    window.location.href = 'login.html?next=community-hub.html';
                    return;
                }
                const select = document.getElementById('postCategory');
                const btn = form.querySelector('button[type="submit"]');
                btn.disabled = true;
                try {
                    const res = await nexusFetch(`${this.apiBase}/discussions`, {
                        method: 'POST',
                        body: JSON.stringify({
                            title: document.getElementById('postTitle').value,
                            content: document.getElementById('postContent').value,
                            type: select.value,
                            category: select.options[select.selectedIndex].text,
                        }),
                    });
                    const data = await res.json();
                    if (res.ok) {
                        alert(data.message || 'Posted!');
                        form.reset();
                        modal.classList.add('hidden');
                        this.fetchPosts();
                    } else {
                        const detail = data.details ? data.details.map((d) => d.message).join(', ') : (data.reason || data.message);
                        alert(`Could not post: ${detail}`);
                    }
                } catch (err) {
                    alert('Network error. Please try again.');
                } finally {
                    btn.disabled = false;
                }
            };
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new CommunityHub();
});
