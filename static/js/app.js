// State Management
let state = {
    notes: [],         // Raw notes from the API
    cachedAt: null,    // Timestamp of cache
    searchQuery: '',   // Search query string
    activeView: 'timeline', // 'timeline' or 'grid'
    filters: {
        quickView: 'all',  // 'all', 'bookmarked', 'unread'
        types: new Set(),  // Set of selected types
        startDate: '',
        endDate: ''
    },
    bookmarks: new Set(JSON.parse(localStorage.getItem('bq_bookmarks') || '[]')),
    readNotes: new Set(JSON.parse(localStorage.getItem('bq_read_notes') || '[]')),
    selectedNote: null  // Note currently displayed in detail drawer
};

// DOM Elements
const elements = {
    themeSwitch: document.getElementById('theme-switch'),
    searchInput: document.getElementById('search-input'),
    clearSearch: document.getElementById('clear-search'),
    streamContainer: document.getElementById('stream-container'),
    statusUpdateTime: document.getElementById('status-update-time'),
    refreshBtn: document.getElementById('refresh-btn'),
    exportBtn: document.getElementById('export-btn'),
    exportJsonBtn: document.getElementById('export-json'),
    exportCsvBtn: document.getElementById('export-csv'),
    viewTimeline: document.getElementById('view-timeline'),
    viewGrid: document.getElementById('view-grid'),
    alertBanner: document.getElementById('alert-banner'),
    alertCloseBtn: document.getElementById('alert-close-btn'),
    activeFiltersBar: document.getElementById('active-filters-bar'),
    activeFiltersTags: document.getElementById('active-filters-tags'),
    clearAllFiltersBtn: document.getElementById('clear-all-filters'),
    
    // Quick View counts
    countAll: document.getElementById('count-all'),
    countBookmarks: document.getElementById('count-bookmarks'),
    countUnread: document.getElementById('count-unread'),
    
    // Date inputs
    startDateInput: document.getElementById('start-date'),
    endDateInput: document.getElementById('end-date'),
    resetDatesBtn: document.getElementById('reset-dates'),
    
    // Stats
    statTotalReleases: document.getElementById('stat-total-releases'),
    statFeatures: document.getElementById('stat-features'),
    statBreaking: document.getElementById('stat-breaking'),
    statIssues: document.getElementById('stat-issues'),
    typeBarChart: document.getElementById('type-bar-chart'),
    typeFiltersContainer: document.getElementById('type-filters-container'),
    
    // Drawer
    detailDrawer: document.getElementById('detail-drawer'),
    drawerContentArea: document.getElementById('drawer-content-area'),
    drawerCloseBtn: document.getElementById('drawer-close-btn'),
    drawerBackdrop: document.getElementById('drawer-backdrop'),
    drawerBookmarkBtn: document.getElementById('drawer-bookmark-btn'),
    drawerReadBtn: document.getElementById('drawer-read-btn'),
    drawerShareBtn: document.getElementById('drawer-share-btn'),
    drawerTweetBtn: document.getElementById('drawer-tweet-btn'),
    
    // Toast
    toast: document.getElementById('toast')
};

// Colors mapping for category bars
const typeColors = {
    'Feature': 'var(--color-feature)',
    'Announcement': 'var(--color-announcement)',
    'Change': 'var(--color-change)',
    'Breaking': 'var(--color-breaking)',
    'Issue': 'var(--color-issue)',
    'General': 'var(--color-general)'
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    setupEventListeners();
    fetchReleaseNotes();
});

// Theme Management
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    elements.themeSwitch.checked = (savedTheme === 'dark');
}

function toggleTheme() {
    const isDark = elements.themeSwitch.checked;
    const theme = isDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    showToast(`Switched to ${theme} theme`);
}

// Event Listeners setup
function setupEventListeners() {
    elements.themeSwitch.addEventListener('change', toggleTheme);
    
    // Search
    elements.searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        elements.clearSearch.style.display = state.searchQuery ? 'block' : 'none';
        render();
    });
    
    elements.clearSearch.addEventListener('click', () => {
        elements.searchInput.value = '';
        state.searchQuery = '';
        elements.clearSearch.style.display = 'none';
        render();
    });
    
    // Quick Views
    document.querySelectorAll('[data-view-filter]').forEach(item => {
        item.addEventListener('click', (e) => {
            document.querySelectorAll('[data-view-filter]').forEach(li => li.classList.remove('active'));
            const li = e.target.closest('[data-view-filter]');
            li.classList.add('active');
            state.filters.quickView = li.getAttribute('data-view-filter');
            render();
        });
    });
    
    // Date Filters
    elements.startDateInput.addEventListener('change', (e) => {
        state.filters.startDate = e.target.value;
        render();
    });
    elements.endDateInput.addEventListener('change', (e) => {
        state.filters.endDate = e.target.value;
        render();
    });
    elements.resetDatesBtn.addEventListener('click', () => {
        elements.startDateInput.value = '';
        elements.endDateInput.value = '';
        state.filters.startDate = '';
        state.filters.endDate = '';
        render();
    });
    
    // Clear All Filters
    elements.clearAllFiltersBtn.addEventListener('click', clearAllFilters);
    
    // Refresh
    elements.refreshBtn.addEventListener('click', syncReleaseNotes);
    
    // Export actions
    elements.exportJsonBtn.addEventListener('click', exportAsJSON);
    elements.exportCsvBtn.addEventListener('click', exportAsCSV);
    
    // View mode switchers
    elements.viewTimeline.addEventListener('click', () => {
        elements.viewTimeline.classList.add('active');
        elements.viewGrid.classList.remove('active');
        state.activeView = 'timeline';
        render();
    });
    elements.viewGrid.addEventListener('click', () => {
        elements.viewGrid.classList.add('active');
        elements.viewTimeline.classList.remove('active');
        state.activeView = 'grid';
        render();
    });
    
    // Alert close
    elements.alertCloseBtn.addEventListener('click', () => {
        elements.alertBanner.style.display = 'none';
    });
    
    // Drawer close
    elements.drawerCloseBtn.addEventListener('click', closeDrawer);
    elements.drawerBackdrop.addEventListener('click', closeDrawer);
    
    // Drawer action buttons
    elements.drawerBookmarkBtn.addEventListener('click', toggleBookmarkSelected);
    elements.drawerReadBtn.addEventListener('click', toggleReadSelected);
    elements.drawerShareBtn.addEventListener('click', shareSelected);
    elements.drawerTweetBtn.addEventListener('click', tweetSelected);
    
    // Keyboard navigation
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeDrawer();
        }
    });
}

// Fetch notes from Flask API
async function fetchReleaseNotes() {
    setLoading(true);
    try {
        const response = await fetch('/api/release-notes');
        const data = await response.json();
        
        if (response.ok) {
            state.notes = data.notes;
            state.cachedAt = data.cached_at;
            updateStatusTime();
            
            if (data.warning) {
                elements.alertBanner.querySelector('.alert-message').textContent = data.warning;
                elements.alertBanner.style.display = 'flex';
            } else {
                elements.alertBanner.style.display = 'none';
            }
            
            // Build types set and calculate statistics
            calculateStats();
            render();
        } else {
            showErrorState(data.error || 'Failed to fetch release notes.');
        }
    } catch (err) {
        showErrorState('Network error. Check if backend server is running.');
    } finally {
        setLoading(false);
    }
}

// Sync/Force-Refresh notes
async function syncReleaseNotes() {
    const refreshSvg = elements.refreshBtn.querySelector('.refresh-icon-svg');
    refreshSvg.classList.add('spinning');
    elements.refreshBtn.disabled = true;
    showToast('Syncing with Google Cloud...');
    
    try {
        const response = await fetch('/api/refresh', { method: 'POST' });
        const data = await response.json();
        
        if (response.ok) {
            state.notes = data.notes;
            state.cachedAt = data.cached_at;
            updateStatusTime();
            elements.alertBanner.style.display = 'none';
            
            calculateStats();
            render();
            showToast('Release notes synchronized successfully!');
        } else {
            showToast(`Sync failed: ${data.error}`, 'error');
        }
    } catch (err) {
        showToast('Network error during sync.', 'error');
    } finally {
        refreshSvg.classList.remove('spinning');
        elements.refreshBtn.disabled = false;
    }
}

// Helper: update status time text
function updateStatusTime() {
    if (state.cachedAt) {
        const date = new Date(state.cachedAt * 1000);
        const formatOptions = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
        elements.statusUpdateTime.textContent = `Last synced: Today at ${date.toLocaleTimeString([], formatOptions)}`;
    } else {
        elements.statusUpdateTime.textContent = 'Last synced: Unknown';
    }
}

// Helper: toggle spinner
function setLoading(isLoading) {
    if (isLoading) {
        elements.streamContainer.innerHTML = `
            <div class="initial-loader">
                <div class="spinner"></div>
                <p>Fetching the latest release notes...</p>
            </div>
        `;
    }
}

// Helper: Show error panel
function showErrorState(msg) {
    elements.streamContainer.innerHTML = `
        <div class="empty-state">
            <svg class="empty-icon text-red" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                <line x1="12" y1="9" x2="12" y2="13"></line>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <h3>Service Unavailable</h3>
            <p>${msg}</p>
            <button class="btn btn-secondary" style="margin-top: 16px;" onclick="fetchReleaseNotes()">Try Again</button>
        </div>
    `;
}

// Statistics Calculations
let typeCounts = {};
function calculateStats() {
    typeCounts = {};
    let totalItems = 0;
    let featureCount = 0;
    let breakingCount = 0;
    let issueCount = 0;
    
    state.notes.forEach(entry => {
        entry.items.forEach(item => {
            totalItems++;
            const type = item.type || 'General';
            typeCounts[type] = (typeCounts[type] || 0) + 1;
            
            if (type.toLowerCase() === 'feature') featureCount++;
            else if (type.toLowerCase() === 'breaking') breakingCount++;
            else if (type.toLowerCase() === 'issue') issueCount++;
        });
    });
    
    // Update dashboard labels
    elements.statTotalReleases.textContent = totalItems;
    elements.statFeatures.textContent = featureCount;
    elements.statBreaking.textContent = breakingCount;
    elements.statIssues.textContent = issueCount;
    
    // Update quick menu badges
    elements.countAll.textContent = totalItems;
    updateUnreadBadge();
    
    // Render side-bar type filter list with dynamic counts
    renderTypeFilters();
    
    // Render category horizontal chart
    renderTypeChart(totalItems);
}

function updateUnreadBadge() {
    let unreadCount = 0;
    state.notes.forEach(entry => {
        entry.items.forEach(item => {
            if (!state.readNotes.has(item.id)) unreadCount++;
        });
    });
    elements.countUnread.textContent = unreadCount;
    elements.countBookmarks.textContent = state.bookmarks.size;
}

// Render the sidebar release types pills
function renderTypeFilters() {
    elements.typeFiltersContainer.innerHTML = '';
    
    const sortedTypes = Object.keys(typeCounts).sort((a,b) => typeCounts[b] - typeCounts[a]);
    
    sortedTypes.forEach(type => {
        const count = typeCounts[type];
        const isActive = state.filters.types.has(type);
        
        const btn = document.createElement('button');
        btn.className = `type-pill-btn type-${type.toLowerCase()} ${isActive ? 'active' : ''}`;
        btn.innerHTML = `
            <span class="type-indicator ${type.toLowerCase()}"></span>
            <span class="type-label">${type}</span>
            <span class="count">${count}</span>
        `;
        
        btn.addEventListener('click', () => {
            toggleTypeFilter(type);
        });
        
        elements.typeFiltersContainer.appendChild(btn);
    });
}

// Render dynamic bar chart for types
function renderTypeChart(totalItems) {
    elements.typeBarChart.innerHTML = '';
    if (totalItems === 0) return;
    
    const sortedTypes = Object.keys(typeCounts).sort((a,b) => typeCounts[b] - typeCounts[a]);
    
    sortedTypes.forEach(type => {
        const count = typeCounts[type];
        const percentage = Math.round((count / totalItems) * 100);
        const color = typeColors[type] || 'var(--color-general)';
        
        const row = document.createElement('div');
        row.className = 'chart-row';
        row.innerHTML = `
            <div class="chart-row-label">
                <span>${type}</span>
                <span>${percentage}% (${count})</span>
            </div>
            <div class="chart-row-bar-bg">
                <div class="chart-row-bar-fill" style="width: ${percentage}%; background-color: ${color};"></div>
            </div>
        `;
        
        // Clicking a chart row filters by that type
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => {
            toggleTypeFilter(type);
        });
        
        elements.typeBarChart.appendChild(row);
    });
}

// Filter manipulation
function toggleTypeFilter(type) {
    if (state.filters.types.has(type)) {
        state.filters.types.delete(type);
    } else {
        state.filters.types.add(type);
    }
    renderTypeFilters();
    render();
}

function clearAllFilters() {
    state.filters.types.clear();
    state.filters.startDate = '';
    state.filters.endDate = '';
    state.searchQuery = '';
    
    elements.searchInput.value = '';
    elements.clearSearch.style.display = 'none';
    elements.startDateInput.value = '';
    elements.endDateInput.value = '';
    
    // Select "All Releases" quick view
    document.querySelectorAll('[data-view-filter]').forEach(li => {
        if (li.getAttribute('data-view-filter') === 'all') {
            li.classList.add('active');
        } else {
            li.classList.remove('active');
        }
    });
    state.filters.quickView = 'all';
    
    renderTypeFilters();
    render();
}

function removeTypeFilter(type) {
    state.filters.types.delete(type);
    renderTypeFilters();
    render();
}

// Get filtered list of release items
function getFilteredNotes() {
    let result = [];
    
    // Helper to check if a date is within selected range
    const isWithinDateRange = (itemDateStr) => {
        // itemDateStr matches ISO format starting like YYYY-MM-DD
        const itemDate = new Date(itemDateStr.substring(0, 10));
        
        if (state.filters.startDate) {
            const start = new Date(state.filters.startDate);
            if (itemDate < start) return false;
        }
        if (state.filters.endDate) {
            const end = new Date(state.filters.endDate);
            // End date selection is inclusive of that whole day
            end.setHours(23, 59, 59, 999);
            if (itemDate > end) return false;
        }
        return true;
    };
    
    state.notes.forEach(entry => {
        // Filter by date range at entry level
        if (!isWithinDateRange(entry.updated)) return;
        
        let matchedItems = [];
        
        entry.items.forEach(item => {
            // 1. Quick View Filters
            if (state.filters.quickView === 'bookmarked' && !state.bookmarks.has(item.id)) return;
            if (state.filters.quickView === 'unread' && state.readNotes.has(item.id)) return;
            
            // 2. Type Filters
            if (state.filters.types.size > 0 && !state.filters.types.has(item.type)) return;
            
            // 3. Search Filter
            if (state.searchQuery) {
                const query = state.searchQuery.toLowerCase();
                const typeMatch = item.type.toLowerCase().includes(query);
                const htmlMatch = item.html.toLowerCase().includes(query);
                const dateMatch = entry.date.toLowerCase().includes(query);
                
                if (!typeMatch && !htmlMatch && !dateMatch) return;
            }
            
            matchedItems.push(item);
        });
        
        if (matchedItems.length > 0) {
            result.push({
                ...entry,
                items: matchedItems
            });
        }
    });
    
    return result;
}

// Update active filters visual bar
function updateActiveFiltersBar() {
    elements.activeFiltersTags.innerHTML = '';
    let filterCount = 0;
    
    // Quick View
    if (state.filters.quickView !== 'all') {
        filterCount++;
        const label = state.filters.quickView === 'bookmarked' ? 'Bookmarked' : 'Unread';
        createFilterTag(label, () => {
            document.querySelectorAll('[data-view-filter]').forEach(li => {
                if (li.getAttribute('data-view-filter') === 'all') li.classList.add('active');
                else li.classList.remove('active');
            });
            state.filters.quickView = 'all';
            render();
        });
    }
    
    // Types
    state.filters.types.forEach(type => {
        filterCount++;
        createFilterTag(type, () => removeTypeFilter(type));
    });
    
    // Dates
    if (state.filters.startDate || state.filters.endDate) {
        filterCount++;
        let label = '';
        if (state.filters.startDate && state.filters.endDate) {
            label = `${state.filters.startDate} to ${state.filters.endDate}`;
        } else if (state.filters.startDate) {
            label = `Since ${state.filters.startDate}`;
        } else {
            label = `Before ${state.filters.endDate}`;
        }
        
        createFilterTag(label, () => {
            elements.startDateInput.value = '';
            elements.endDateInput.value = '';
            state.filters.startDate = '';
            state.filters.endDate = '';
            render();
        });
    }
    
    // Search
    if (state.searchQuery) {
        filterCount++;
        const truncatedQuery = state.searchQuery.length > 15 ? state.searchQuery.substring(0, 12) + '...' : state.searchQuery;
        createFilterTag(`Search: "${truncatedQuery}"`, () => {
            elements.searchInput.value = '';
            state.searchQuery = '';
            elements.clearSearch.style.display = 'none';
            render();
        });
    }
    
    elements.activeFiltersBar.style.display = filterCount > 0 ? 'flex' : 'none';
}

function createFilterTag(label, removeCallback) {
    const tag = document.createElement('div');
    tag.className = 'filter-tag';
    tag.innerHTML = `
        <span>${label}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
    `;
    tag.querySelector('svg').addEventListener('click', removeCallback);
    elements.activeFiltersTags.appendChild(tag);
}

// Core Render logic
function render() {
    updateUnreadBadge();
    updateActiveFiltersBar();
    
    const filteredData = getFilteredNotes();
    
    // Clear display
    elements.streamContainer.innerHTML = '';
    
    // Check if empty
    if (filteredData.length === 0) {
        elements.streamContainer.innerHTML = `
            <div class="empty-state">
                <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                    <circle cx="11" cy="11" r="8"></circle>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <h3>No Release Notes Found</h3>
                <p>Try modifying your search keywords or clearing active filters to see more results.</p>
                <button class="btn btn-secondary" style="margin-top: 16px;" onclick="clearAllFilters()">Clear All Filters</button>
            </div>
        `;
        return;
    }
    
    if (state.activeView === 'grid') {
        renderGridView(filteredData);
    } else {
        renderTimelineView(filteredData);
    }
}

// Render Notes in Grid Card format
function renderGridView(filteredData) {
    const grid = document.createElement('div');
    grid.className = 'grid-layout';
    
    filteredData.forEach(entry => {
        entry.items.forEach(item => {
            const card = createCard(entry, item);
            grid.appendChild(card);
        });
    });
    
    elements.streamContainer.appendChild(grid);
}

// Render Notes in timeline grouping format
function renderTimelineView(filteredData) {
    const timeline = document.createElement('div');
    timeline.className = 'timeline-layout';
    
    filteredData.forEach(entry => {
        const group = document.createElement('div');
        group.className = 'timeline-group';
        
        // Date indicator
        group.innerHTML = `
            <div class="timeline-date-marker">
                <div class="timeline-node"></div>
                <div class="timeline-date-text">${entry.date}</div>
            </div>
        `;
        
        const cardContainer = document.createElement('div');
        cardContainer.className = 'timeline-cards';
        
        entry.items.forEach(item => {
            const card = createCard(entry, item);
            cardContainer.appendChild(card);
        });
        
        group.appendChild(cardContainer);
        timeline.appendChild(group);
    });
    
    elements.streamContainer.appendChild(timeline);
}

// Helper: Create HTML element for card
function createCard(entry, item) {
    const card = document.createElement('div');
    
    const isRead = state.readNotes.has(item.id);
    const isBookmarked = state.bookmarks.has(item.id);
    const isSelected = state.selectedNote && state.selectedNote.item.id === item.id;
    
    card.className = `release-card ${isRead ? 'read-state' : ''} ${isSelected ? 'active-selected' : ''}`;
    card.setAttribute('data-id', item.id);
    
    // Highlighted body if search active
    let bodyHtml = item.html;
    if (state.searchQuery) {
        bodyHtml = highlightSearchMatches(bodyHtml, state.searchQuery);
    }
    
    card.innerHTML = `
        <div class="card-indicator-bar ${item.type.toLowerCase()}"></div>
        <div class="card-meta">
            <span class="card-type-badge ${item.type.toLowerCase()}">${item.type}</span>
            <span class="card-date">${entry.date}</span>
        </div>
        <div class="card-body">
            ${bodyHtml}
        </div>
        <div class="card-actions">
            <button class="card-action-btn bookmark-btn ${isBookmarked ? 'active' : ''}" title="Bookmark release note">
                <svg viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
            </button>
            <button class="card-action-btn read-btn ${isRead ? 'active' : ''}" title="${isRead ? 'Mark as unread' : 'Mark as read'}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    ${isRead ? '<path d="M9 12l2 2 4-4"></path>' : '<circle cx="12" cy="12" r="2" fill="currentColor"></circle>'}
                </svg>
            </button>
        </div>
    `;
    
    // Add Click listener to card (excluding action buttons)
    card.addEventListener('click', (e) => {
        if (e.target.closest('.card-action-btn')) {
            const btn = e.target.closest('.card-action-btn');
            if (btn.classList.contains('bookmark-btn')) {
                toggleBookmark(item.id);
            } else if (btn.classList.contains('read-btn')) {
                toggleRead(item.id);
            }
            e.stopPropagation();
            return;
        }
        
        openDrawer(entry, item);
    });
    
    return card;
}

// Highlight helper (replaces text matching query outside tags)
function highlightSearchMatches(html, query) {
    if (!query) return html;
    
    // Simple text replacement regex
    // To do this robustly without breaking HTML tags, we split on tags and replace inside text nodes.
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    
    const highlightNode = (node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = node.textContent;
            const regex = new RegExp(`(${escapeRegExp(query)})`, 'gi');
            if (regex.test(text)) {
                const span = document.createElement('span');
                span.innerHTML = text.replace(regex, '<mark class="highlight">$1</mark>');
                node.parentNode.replaceChild(span, node);
            }
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            // Don't modify code or anchor href attributes, but do search inside them.
            // Avoid modifying scripts or tags themselves.
            Array.from(node.childNodes).forEach(child => highlightNode(child));
        }
    };
    
    Array.from(tempDiv.childNodes).forEach(child => highlightNode(child));
    return tempDiv.innerHTML;
}

function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Bookmark Toggle
function toggleBookmark(id) {
    if (state.bookmarks.has(id)) {
        state.bookmarks.delete(id);
        showToast('Bookmark removed');
    } else {
        state.bookmarks.add(id);
        showToast('Added to bookmarks');
    }
    localStorage.setItem('bq_bookmarks', JSON.stringify(Array.from(state.bookmarks)));
    
    // If selected in drawer, update drawer state
    if (state.selectedNote && state.selectedNote.item.id === id) {
        updateDrawerButtons();
    }
    
    render();
}

function toggleBookmarkSelected() {
    if (state.selectedNote) {
        toggleBookmark(state.selectedNote.item.id);
    }
}

// Read State Toggle
function toggleRead(id) {
    if (state.readNotes.has(id)) {
        state.readNotes.delete(id);
        showToast('Marked as unread');
    } else {
        state.readNotes.add(id);
        showToast('Marked as read');
    }
    localStorage.setItem('bq_read_notes', JSON.stringify(Array.from(state.readNotes)));
    
    if (state.selectedNote && state.selectedNote.item.id === id) {
        updateDrawerButtons();
    }
    
    render();
}

function toggleReadSelected() {
    if (state.selectedNote) {
        toggleRead(state.selectedNote.item.id);
    }
}

// Detail Drawer Actions
function openDrawer(entry, item) {
    state.selectedNote = { entry, item };
    
    // Automatically mark as read when opened
    if (!state.readNotes.has(item.id)) {
        state.readNotes.add(item.id);
        localStorage.setItem('bq_read_notes', JSON.stringify(Array.from(state.readNotes)));
    }
    
    // Visual indicators updates
    document.querySelectorAll('.release-card').forEach(card => {
        if (card.getAttribute('data-id') === item.id) {
            card.classList.add('active-selected');
            card.classList.add('read-state');
        } else {
            card.classList.remove('active-selected');
        }
    });
    
    // Populating drawer HTML content
    elements.drawerContentArea.innerHTML = `
        <div class="drawer-header">
            <div class="drawer-meta">
                <span class="card-type-badge ${item.type.toLowerCase()}">${item.type}</span>
            </div>
            <h1 class="drawer-title">${entry.date}</h1>
            <a href="${entry.link}" target="_blank" rel="noopener noreferrer" class="drawer-date-link">
                <span>View Official Documentation</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                </svg>
            </a>
        </div>
        <div class="drawer-html">
            ${item.html}
        </div>
    `;
    
    updateDrawerButtons();
    
    // Slide in
    elements.detailDrawer.classList.add('open');
    elements.drawerBackdrop.classList.add('open');
    
    updateUnreadBadge();
}

function closeDrawer() {
    state.selectedNote = null;
    elements.detailDrawer.classList.remove('open');
    elements.drawerBackdrop.classList.remove('open');
    
    // Clear visual selection
    document.querySelectorAll('.release-card').forEach(card => {
        card.classList.remove('active-selected');
    });
}

function updateDrawerButtons() {
    if (!state.selectedNote) return;
    const item = state.selectedNote.item;
    
    const isBookmarked = state.bookmarks.has(item.id);
    const isRead = state.readNotes.has(item.id);
    
    // Bookmark Button
    const bookmarkBtn = elements.drawerBookmarkBtn;
    bookmarkBtn.className = `btn btn-secondary ${isBookmarked ? 'active' : ''}`;
    bookmarkBtn.querySelector('.text').textContent = isBookmarked ? 'Bookmarked' : 'Bookmark';
    bookmarkBtn.querySelector('svg').setAttribute('fill', isBookmarked ? 'currentColor' : 'none');
    if (isBookmarked) {
        bookmarkBtn.style.color = '#facc15'; // Yellow
    } else {
        bookmarkBtn.style.color = '';
    }
    
    // Read Button
    const readBtn = elements.drawerReadBtn;
    readBtn.className = `btn btn-secondary ${isRead ? 'active' : ''}`;
    readBtn.querySelector('.text').textContent = isRead ? 'Read' : 'Mark Read';
    readBtn.querySelector('svg').innerHTML = isRead 
        ? '<circle cx="12" cy="12" r="10"></circle><path d="M9 12l2 2 4-4"></path>'
        : '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>';
}

// Share Release Note
function shareSelected() {
    if (!state.selectedNote) return;
    
    const entry = state.selectedNote.entry;
    const item = state.selectedNote.item;
    
    // Construct a link containing the hash of the item for deep linking
    const shareUrl = `${window.location.origin}${window.location.pathname}?id=${item.id}`;
    
    navigator.clipboard.writeText(shareUrl)
        .then(() => showToast('Deep-link copied to clipboard!'))
        .catch(() => showToast('Failed to copy share link', 'error'));
}

// Tweet about selected release note
function tweetSelected() {
    if (!state.selectedNote) return;
    
    const entry = state.selectedNote.entry;
    const item = state.selectedNote.item;
    
    // Strip HTML tags to get clean description preview
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = item.html;
    let cleanText = tempDiv.textContent || tempDiv.innerText || "";
    
    // Clean up whitespace
    cleanText = cleanText.replace(/\s+/g, ' ').trim();
    
    // Truncate text to fit into 280 characters with hashtags and URL
    const maxPreviewLength = 160;
    if (cleanText.length > maxPreviewLength) {
        cleanText = cleanText.substring(0, maxPreviewLength - 3) + '...';
    }
    
    const tweetText = `BigQuery ${item.type} (${entry.date}): "${cleanText}"\n\n#GCP #BigQuery #GoogleCloud`;
    const shareUrl = `${window.location.origin}${window.location.pathname}?id=${item.id}`;
    const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(shareUrl)}`;
    
    window.open(twitterIntentUrl, '_blank', 'noopener,noreferrer');
}

// Deep Linking Check on load
function checkDeepLink() {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (id) {
        // Find the matching release note
        for (const entry of state.notes) {
            const item = entry.items.find(i => i.id === id);
            if (item) {
                openDrawer(entry, item);
                break;
            }
        }
    }
}

// Override render function slightly to handle checking deep links once loaded
const originalRender = render;
let checkedDeepLinkOnce = false;
render = function() {
    originalRender();
    if (!checkedDeepLinkOnce && state.notes.length > 0) {
        checkedDeepLinkOnce = true;
        checkDeepLink();
    }
};

// Toast Notifications
let toastTimeout;
function showToast(message, type = 'success') {
    elements.toast.textContent = message;
    
    if (type === 'error') {
        elements.toast.style.backgroundColor = 'var(--color-breaking)';
        elements.toast.style.color = '#ffffff';
    } else {
        elements.toast.style.backgroundColor = 'var(--text-primary)';
        elements.toast.style.color = 'var(--text-inverse)';
    }
    
    elements.toast.classList.add('show');
    
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        elements.toast.classList.remove('show');
    }, 3000);
}

// Export functions
function getFlatFilteredItems() {
    const filtered = getFilteredNotes();
    let flatItems = [];
    filtered.forEach(entry => {
        entry.items.forEach(item => {
            flatItems.push({
                date: entry.date,
                updated: entry.updated,
                type: item.type,
                url: entry.link,
                html: item.html,
                id: item.id
            });
        });
    });
    return flatItems;
}

function exportAsJSON() {
    const flatItems = getFlatFilteredItems();
    if (flatItems.length === 0) {
        showToast('No items to export', 'error');
        return;
    }
    
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(flatItems, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `bigquery_release_notes_${new Date().toISOString().slice(0,10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('Exported JSON successfully!');
}

function exportAsCSV() {
    const flatItems = getFlatFilteredItems();
    if (flatItems.length === 0) {
        showToast('No items to export', 'error');
        return;
    }
    
    // Helper to escape CSV cell contents
    const escapeCSV = (str) => {
        if (str === null || str === undefined) return '';
        let result = str.toString();
        // Replace double quotes with double-double quotes
        result = result.replace(/"/g, '""');
        // Wrap in double quotes if it contains comma, newline or quotes
        if (result.includes(',') || result.includes('\n') || result.includes('"')) {
            result = `"${result}"`;
        }
        return result;
    };
    
    // Header
    let csvContent = "Date,UpdatedTimestamp,Type,DocumentationURL,ContentHTML,ItemHashID\n";
    
    // Rows
    flatItems.forEach(item => {
        csvContent += `${escapeCSV(item.date)},${escapeCSV(item.updated)},${escapeCSV(item.type)},${escapeCSV(item.url)},${escapeCSV(item.html)},${escapeCSV(item.id)}\n`;
    });
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", url);
    downloadAnchor.setAttribute("download", `bigquery_release_notes_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('Exported CSV successfully!');
}
