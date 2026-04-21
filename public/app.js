document.addEventListener('DOMContentLoaded', () => {
    // State
    let prompts = [];
    let currentTab = localStorage.getItem('currentTab') || 'my-prompts'; // or 'shared-prompts'
    let selectedPromptForEdit = null;
    let selectedVersionsForCompare = [];
    let currentHistoryPromptId = null;
    let lastLoadedVersion = null;
    const historyLimit = 20;

    // DOM Elements
    const promptList = document.getElementById('prompt-list');
    const tabMyPrompts = document.getElementById('tab-my-prompts');
    const tabSharedPrompts = document.getElementById('tab-shared-prompts');
    const tabTrash = document.getElementById('tab-trash');
    const tabFavorites = document.getElementById('tab-favorites');
    const tabTitle = document.getElementById('current-tab-title');
    const btnNewPrompt = document.getElementById('btn-new-prompt');
    const btnDeleteSelected = document.getElementById('btn-delete-selected');
    const btnExportToDisk = document.getElementById('btn-export-to-disk');
    const btnImportFromDisk = document.getElementById('btn-import-from-disk');
    const importFileInput = document.getElementById('import-file');
    const btnToggleTheme = document.getElementById('btn-toggle-theme');
    const userEmailSpan = document.getElementById('user-email');
    const syncStatusDiv = document.getElementById('sync-status');
    const syncStatusText = syncStatusDiv ? syncStatusDiv.querySelector('.status-text') : null;
    const rightPanel = document.querySelector('.right-panel');

    // Editor Elements
    const editorContainer = document.getElementById('editor-container');
    const editorPlaceholder = document.getElementById('editor-placeholder');
    const btnCloseEditor = document.getElementById('btn-close-editor');
    const btnSavePrompt = document.getElementById('btn-save-prompt');
    const btnCancelEdit = document.getElementById('btn-cancel-edit');
    const promptTitleInput = document.getElementById('prompt-title');
    const promptContentInput = document.getElementById('prompt-content');
    const searchInput = document.getElementById('search-prompts');
    const panelTitle = document.getElementById('panel-title');
    const versionInfo = document.getElementById('version-info');
    const currentVersionSpan = document.getElementById('current-version');
    const btnViewHistory = document.getElementById('btn-view-history');
    const tokenCountSpan = document.getElementById('token-count');
    const btnExportJson = document.getElementById('btn-export-json');
    const btnExportMd = document.getElementById('btn-export-md');
    const btnExportCsv = document.getElementById('btn-export-csv');



    // History Modal Elements
    const historyModal = document.getElementById('history-modal');
    const historyOverlay = document.getElementById('history-overlay');
    const btnCloseHistory = document.getElementById('btn-close-history');
    const versionList = document.getElementById('version-list');
    const versionDiff = document.getElementById('version-diff');
    const btnCompare = document.getElementById('btn-compare');
    const btnRestore = document.getElementById('btn-restore');

    // Share Modal Elements
    const shareModal = document.getElementById('share-modal');
    const shareOverlay = document.getElementById('share-overlay');
    const btnCloseShare = document.getElementById('btn-close-share');
    const btnConfirmShare = document.getElementById('btn-confirm-share');
    const btnCancelShare = document.getElementById('btn-cancel-share');
    const btnUnshareAll = document.getElementById('btn-unshare-all');
    const shareEmailInput = document.getElementById('share-email');
    const sharedUsersList = document.getElementById('shared-users-list');

    const expandedEditorModal = document.getElementById('expanded-editor-modal');
    const expandedEditorOverlay = document.getElementById('expanded-editor-overlay');
    const btnCloseExpanded = document.getElementById('btn-close-expanded');
    const btnApplyExpanded = document.getElementById('btn-apply-expanded');
    const expandedPromptContent = document.getElementById('expanded-prompt-content');








    function loadTheme() {
        const theme = localStorage.getItem('theme');
        if (theme === 'light') {
            document.body.classList.add('light-mode');
            btnToggleTheme.textContent = 'Switch to Dark Mode';
        } else {
            btnToggleTheme.textContent = 'Switch to Light Mode';
        }
    }

    // Initialize
    init();

    function init() {
        loadTheme();
        setupEventListeners();
        loadUserEmail();
        loadPrompts();
        setupKeyboardNav();
        closeEditor();
        switchTab(currentTab);
    }

    function setupKeyboardNav() {
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
                e.preventDefault();
                openEditor();
            }
            if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                if (editorContainer.style.display === 'flex') {
                    e.preventDefault();
                    savePrompt();
                }
            }
            if (e.key === 'Escape') {
                closeEditor();
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
                    e.preventDefault();
                    navigateList(e.key === 'ArrowDown' ? 1 : -1);
                }
            }
            if (e.key === 'Enter') {
                if (document.activeElement.classList.contains('prompt-card')) {
                    const id = document.activeElement.getAttribute('data-id');
                    const prompt = prompts.find(p => p.id === id);
                    if (prompt) openEditor(prompt);
                }
            }
        });
    }

    function navigateList(direction) {
        const cards = document.querySelectorAll('.prompt-card');
        if (cards.length === 0) return;
        
        let currentIndex = Array.from(cards).findIndex(card => card === document.activeElement);
        
        let nextIndex = currentIndex + direction;
        if (nextIndex < 0) nextIndex = 0;
        if (nextIndex >= cards.length) nextIndex = cards.length - 1;
        
        cards[nextIndex].focus();
        cards[nextIndex].scrollIntoView({ block: 'nearest' });
    }

    function setupEventListeners() {
        tabMyPrompts.addEventListener('click', () => switchTab('my-prompts'));
        tabSharedPrompts.addEventListener('click', () => switchTab('shared-prompts'));
        tabTrash.addEventListener('click', () => switchTab('trash'));
        tabFavorites.addEventListener('click', () => switchTab('favorites'));
        
        btnToggleTheme.addEventListener('click', () => {
            document.body.classList.toggle('light-mode');
            const isLight = document.body.classList.contains('light-mode');
            localStorage.setItem('theme', isLight ? 'light' : 'dark');
            btnToggleTheme.textContent = isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode';
        });
        
        btnNewPrompt.addEventListener('click', () => openEditor());
        btnCloseEditor.addEventListener('click', closeEditor);
        btnCancelEdit.addEventListener('click', closeEditor);
        btnSavePrompt.addEventListener('click', savePrompt);
        btnExportToDisk.addEventListener('click', exportToDisk);
        
        btnImportFromDisk.addEventListener('click', () => {
            importFileInput.click();
        });
        
        importFileInput.addEventListener('change', handleImportFile);
        
        btnDeleteSelected.addEventListener('click', () => {
            const selected = document.querySelectorAll('.prompt-select:checked');
            if (selected.length === 0) return;
            
            if (!confirm(`Are you sure you want to move ${selected.length} selected prompt(s) to Trash?`)) return;
            
            const ids = Array.from(selected).map(checkbox => checkbox.closest('.prompt-card').dataset.id);
            
            fetch('/api/prompts/batch-delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids })
            })
            .then(response => response.json())
            .then(data => {
                if (data.success) {
                    updateSyncStatus('live');
                    window.location.reload();
                } else {
                    console.error('Failed to batch delete prompts.');
                    updateSyncStatus('offline');
                    alert('Failed to delete prompts. Please try again.');
                }
            })
            .catch(error => {
                console.error('Error batch deleting prompts:', error);
                updateSyncStatus('offline');
                alert('Error deleting prompts. Please check your connection.');
            });
        });



        btnViewHistory.addEventListener('click', () => openHistory(selectedPromptForEdit.id));
        btnCloseHistory.addEventListener('click', closeHistory);
        historyOverlay.addEventListener('click', closeHistory);
        btnCompare.addEventListener('click', compareVersions);
        if (btnRestore) {
            btnRestore.addEventListener('click', restoreVersion);
        }

        btnCloseShare.addEventListener('click', closeShare);
        shareOverlay.addEventListener('click', closeShare);
        btnCancelShare.addEventListener('click', closeShare);
        btnConfirmShare.addEventListener('click', confirmShare);
        btnUnshareAll.addEventListener('click', unshareAll);


        // New listeners
        promptContentInput.addEventListener('input', updateTokenCount);
        searchInput.addEventListener('input', renderPrompts);


        btnExportJson.addEventListener('click', () => exportPrompt('json'));
        btnExportMd.addEventListener('click', () => exportPrompt('md'));
        btnExportCsv.addEventListener('click', () => exportPrompt('csv'));

        promptContentInput.addEventListener('click', () => {
            expandedEditorOverlay.classList.add('active');
            expandedEditorModal.classList.add('active');
            expandedPromptContent.value = promptContentInput.value;
        });

        btnCloseExpanded.addEventListener('click', closeExpandedEditor);
        expandedEditorOverlay.addEventListener('click', closeExpandedEditor);
        btnApplyExpanded.addEventListener('click', applyExpandedContent);
    }

    function closeExpandedEditor() {
        expandedEditorOverlay.classList.remove('active');
        expandedEditorModal.classList.remove('active');
    }

    function applyExpandedContent() {
        promptContentInput.value = expandedPromptContent.value;
        updateTokenCount();
        closeExpandedEditor();
    }

    function updateSyncStatus(status) {
        if (!syncStatusDiv) return;
        syncStatusDiv.classList.remove('live', 'offline', 'syncing');
        syncStatusDiv.classList.add(status);
        
        if (syncStatusText) {
            if (status === 'live') syncStatusText.textContent = 'Live';
            if (status === 'offline') syncStatusText.textContent = 'Offline';
            if (status === 'syncing') syncStatusText.textContent = 'Syncing...';
        }
    }

    async function loadUserEmail() {
        try {
            const response = await fetch('/api/user');
            const data = await response.json();
            userEmailSpan.textContent = data.email || 'user@example.com';
        } catch (error) {
            console.error('Failed to load user email', error);
            userEmailSpan.textContent = 'user@example.com';
        }
    }

    async function loadPrompts() {
        promptList.innerHTML = '<div class="loading">Loading prompts...</div>';
        
        try {
            const response = await fetch('/api/prompts');
            if (response.ok) {
                updateSyncStatus('live');
                prompts = await response.json();
                renderPrompts();
            } else {
                console.error('Failed to load prompts from server.');
                updateSyncStatus('offline');
                promptList.innerHTML = '<div class="error">Failed to load prompts. Please try again later.</div>';
            }
        } catch (error) {
            console.error('Error loading prompts:', error);
            updateSyncStatus('offline');
            promptList.innerHTML = '<div class="error">Error loading prompts. Please check your connection.</div>';
        }
    }





    function renderPrompts() {
        promptList.innerHTML = '';
        
        const filteredPrompts = prompts.filter(p => {
            if (currentTab === 'trash') return p.deleted;
            if (p.deleted) return false;
            if (currentTab === 'my-prompts') {
                return p.isOwner;
            }
            if (currentTab === 'shared-prompts') {
                return !p.isOwner;
            }
            if (currentTab === 'favorites') return (p.useCount || 0) > 0 && p.isOwner;
            return false;
        });

        let displayPrompts = [...filteredPrompts];
        
        const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
        if (query) {
            displayPrompts = displayPrompts.filter(p => 
                p.title.toLowerCase().includes(query) || 
                p.content.toLowerCase().includes(query) ||
                (p.owner && p.owner.toLowerCase().includes(query))
            );
        }

        if (currentTab === 'favorites') {
            displayPrompts.sort((a, b) => (b.useCount || 0) - (a.useCount || 0));
        }

        if (displayPrompts.length === 0) {
            promptList.innerHTML = '<div class="empty-state">No prompts found in this section.</div>';
            return;
        }

        displayPrompts.forEach(prompt => {
            const words = prompt.content.trim().split(/\s+/);
            const shortContent = words.slice(0, 10).join(' ') + (words.length > 10 ? '...' : '');
            
            const shortTitle = prompt.title.length > 20 ? prompt.title.substring(0, 20) + '...' : prompt.title;
            
            const card = document.createElement('div');
            card.className = 'prompt-card';
            card.setAttribute('tabindex', '0');
            card.setAttribute('data-id', prompt.id);
            card.innerHTML = `
                <div class="card-content">
                    <div class="card-header">
                        <div style="display: flex; align-items: center; gap: 0.5rem;">
                            <input type="checkbox" data-id="${prompt.id}" class="prompt-select" style="flex-shrink: 0;">
                            <h3 title="${escapeHtml(prompt.title)}">${escapeHtml(shortTitle)}</h3>
                        </div>

                    </div>
                    <p>${escapeHtml(shortContent)}</p>
                    <div class="card-meta">
                    </div>
                </div>
                <div class="card-footer">
                    <button class="btn btn-primary btn-copy" data-id="${prompt.id}">📋 Copy</button>
                    <div class="action-icons">
                        ${prompt.isOwner ? `<button class="icon-btn btn-edit" title="Edit">✏️</button>` : ''}
                        ${prompt.isOwner ? `<button class="icon-btn btn-share" title="Share">🔗</button>` : ''}
                        ${prompt.isOwner ? `
                            ${prompt.deleted ? `
                                <button class="icon-btn btn-restore" title="Restore">🔄</button>
                                <button class="icon-btn btn-delete" title="Delete Permanently">🗑️</button>
                            ` : `<button class="icon-btn btn-delete" title="Delete">🗑️</button>`}
                        ` : ''}
                    </div>
                </div>
            `;

            // Card click opens editor
            card.addEventListener('click', (e) => {
                if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
                openEditor(prompt);
            });

            const editBtn = card.querySelector('.btn-edit');
            if (editBtn) {
                editBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openEditor(prompt);
                });
            }

            // Action buttons
            const copyBtn = card.querySelector('.btn-copy');
            if (copyBtn) {
                copyBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    navigator.clipboard.writeText(prompt.content).then(() => {
                        // Track usage
                        prompt.useCount = (prompt.useCount || 0) + 1;
                        prompt.lastUsed = Date.now();
                        
                        const url = `/api/prompts/${prompt.id}`;
                        const body = { useCount: prompt.useCount, lastUsed: prompt.lastUsed };
                        fetch(url, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(body)
                        }).catch(error => console.error('Error updating usage:', error));

                        const originalText = copyBtn.textContent;
                        copyBtn.textContent = 'Copied!';
                        copyBtn.style.backgroundColor = 'var(--pastel-green)';
                        copyBtn.style.color = '#137333';
                        setTimeout(() => {
                            copyBtn.textContent = originalText;
                            copyBtn.style.backgroundColor = '';
                            copyBtn.style.color = '';
                        }, 1500);
                    }).catch(err => {
                        console.error('Failed to copy: ', err);
                        alert('Failed to copy prompt.');
                    });
                });
            }

            const shareBtn = card.querySelector('.btn-share');
            if (shareBtn) {
                shareBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openShare(prompt);
                });
            }

            const deleteBtn = card.querySelector('.btn-delete');
            if (deleteBtn) {
                deleteBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    deletePrompt(prompt.id);
                });
            }

            const restoreBtn = card.querySelector('.btn-restore');
            if (restoreBtn) {
                restoreBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    restorePrompt(prompt.id);
                });
            }

            const checkbox = card.querySelector('.prompt-select');
            checkbox.addEventListener('change', updateDeleteSelectedButton);

            promptList.appendChild(card);
        });
    }

    function switchTab(tab) {
        currentTab = tab;
        localStorage.setItem('currentTab', tab);
        tabMyPrompts.classList.toggle('active', tab === 'my-prompts');
        tabSharedPrompts.classList.toggle('active', tab === 'shared-prompts');
        tabTrash.classList.toggle('active', tab === 'trash');
        tabFavorites.classList.toggle('active', tab === 'favorites');
        
        if (btnExportToDisk) {
            btnExportToDisk.style.display = (tab === 'trash') ? 'none' : '';
        }
        
        if (tab === 'my-prompts') tabTitle.textContent = 'Your Prompt Collection';
        else if (tab === 'shared-prompts') tabTitle.textContent = 'Shared with Me';
        else if (tab === 'trash') tabTitle.textContent = 'Trash bin';
        else if (tab === 'favorites') tabTitle.textContent = 'Most used';
        
        btnDeleteSelected.style.display = 'none';
        
        renderPrompts();
    }

    function openEditor(prompt = null) {
        selectedPromptForEdit = prompt;
        if (prompt) {
            panelTitle.textContent = 'Edit Prompt';
            
            promptTitleInput.value = prompt.title;
            promptContentInput.value = prompt.content;
            
            currentVersionSpan.textContent = prompt.version;
            versionInfo.style.display = 'flex';
            

            
            // Disable edit if not owner
            if (!prompt.isOwner) {
                promptTitleInput.disabled = true;
                promptContentInput.disabled = true;
                btnSavePrompt.style.display = 'none';
                versionInfo.style.display = 'none';
            } else {
                promptTitleInput.disabled = false;
                promptContentInput.disabled = false;
                btnSavePrompt.style.display = 'block';
            }
        } else {
            panelTitle.textContent = 'New Prompt';
            
            promptTitleInput.value = '';
            promptContentInput.value = '';
            
            promptTitleInput.disabled = false;
            promptContentInput.disabled = false;
            versionInfo.style.display = 'none';
            btnSavePrompt.style.display = 'block';
        }
        
        updateTokenCount();
        rightPanel.style.display = 'flex';
        editorPlaceholder.style.display = 'none';
        editorContainer.style.display = 'flex';
    }

    function closeEditor() {
        editorPlaceholder.style.display = 'flex';
        editorContainer.style.display = 'none';
        rightPanel.style.display = 'none';
        selectedPromptForEdit = null;
    }

    async function savePrompt() {
        const title = promptTitleInput.value.trim();
        const content = promptContentInput.value.trim();

        if (!title || !content) {
            alert('Please fill in both title and content.');
            return;
        }

        const method = selectedPromptForEdit ? 'PUT' : 'POST';
        const url = selectedPromptForEdit ? `/api/prompts/${selectedPromptForEdit.id}` : '/api/prompts';
        const body = { title, content };

        closeEditor();
 
        try {
            const response = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
 
            if (response.ok) {
                updateSyncStatus('live');
                loadPrompts();
            } else {
                console.error('Failed to save prompt to server.');
                updateSyncStatus('offline');
                alert('Failed to save prompt. Please try again.');
            }
        } catch (error) {
            console.error('Error saving prompt:', error);
            updateSyncStatus('offline');
            alert('Error saving prompt. Please check your connection.');
        }
    }

    async function deletePrompt(id, skipConfirm = false) {
        const message = currentTab === 'trash' 
            ? 'Are you sure you want to permanently delete this prompt? This cannot be undone.' 
            : 'Are you sure you want to move this prompt to Trash?';
        if (!skipConfirm && !confirm(message)) return;

        const url = `/api/prompts/${id}`;
        try {
            const response = await fetch(url, { method: 'DELETE' });
            if (response.ok) {
                updateSyncStatus('live');
                window.location.reload();
            } else {
                console.error('Failed to delete prompt from server.');
                updateSyncStatus('offline');
                alert('Failed to delete prompt. Please try again.');
            }
        } catch (error) {
            console.error('Error deleting prompt:', error);
            updateSyncStatus('offline');
            alert('Error deleting prompt. Please check your connection.');
        }
    }

    async function restorePrompt(id) {
        const url = `/api/prompts/${id}/restore`;
        try {
            const response = await fetch(url, { 
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            if (response.ok) {
                updateSyncStatus('live');
                loadPrompts();
            } else {
                console.error('Failed to restore prompt from server.');
                updateSyncStatus('offline');
                alert('Failed to restore prompt. Please try again.');
            }
        } catch (error) {
            console.error('Error restoring prompt:', error);
            updateSyncStatus('offline');
            alert('Error restoring prompt. Please check your connection.');
        }
    }

    function updateDeleteSelectedButton() {
        const selected = document.querySelectorAll('.prompt-select:checked');
        const hasSelection = selected.length > 0;
        btnDeleteSelected.style.display = hasSelection ? 'block' : 'none';
    }

    // History & Version Control
    async function openHistory(promptId) {
        currentHistoryPromptId = promptId;
        lastLoadedVersion = null;
        
        historyOverlay.classList.add('active');
        historyModal.classList.add('active');
        
        versionList.innerHTML = 'Loading versions...';
        versionDiff.innerHTML = '<div class="diff-placeholder">Select two versions to compare</div>';
        selectedVersionsForCompare = [];
        btnCompare.disabled = true;

        await loadMoreVersions();
    }

    async function loadMoreVersions() {
        if (!currentHistoryPromptId) return;

        const isFirstLoad = lastLoadedVersion === null;
        let url = `/api/prompts/${currentHistoryPromptId}/versions?limit=${historyLimit}`;
        if (!isFirstLoad) {
            url += `&startAfter=${lastLoadedVersion}`;
        }

        try {
            // Remove existing load more button if any
            const existingBtn = document.getElementById('btn-load-more-versions');
            if (existingBtn) existingBtn.remove();

            const response = await fetch(url);
            let versions = [];
            if (response.ok) {
                versions = await response.json();
            } else {
                console.error('Failed to load versions from server.');
                alert('Failed to load version history.');
                return;
            }

            if (isFirstLoad) {
                versionList.innerHTML = '';
            }

            versions.forEach(v => {
                const item = document.createElement('div');
                item.className = 'version-item';
                item.style.display = 'flex';
                item.style.alignItems = 'center';
                item.style.gap = '0.5rem';
                
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.className = 'version-compare-select';
                checkbox.dataset.version = v.version;
                checkbox.addEventListener('change', (e) => {
                    toggleVersionSelectionForCompare(v, e.target.checked, item);
                });
                
                const contentDiv = document.createElement('div');
                contentDiv.style.flex = '1';
                const date = v.createdAt && v.createdAt._seconds ? new Date(v.createdAt._seconds * 1000) : new Date(v.createdAt);
                contentDiv.innerHTML = `
                    <strong>Version ${v.version}</strong>
                    <div style="font-size: 0.8rem; color: var(--text-muted);">
                        ${date.toLocaleString()}
                    </div>
                `;
                
                item.appendChild(checkbox);
                item.appendChild(contentDiv);
                
                contentDiv.addEventListener('click', () => showVersionContent(v));
                
                versionList.appendChild(item);
            });

            if (versions.length > 0) {
                lastLoadedVersion = versions[versions.length - 1].version;
                
                // If we fetched exactly the limit, there might be more
                if (versions.length === historyLimit) {
                    const loadMoreBtn = document.createElement('button');
                    loadMoreBtn.id = 'btn-load-more-versions';
                    loadMoreBtn.className = 'btn btn-secondary btn-sm';
                    loadMoreBtn.textContent = 'Load More';
                    loadMoreBtn.style.margin = '0.5rem auto';
                    loadMoreBtn.style.display = 'block';
                    loadMoreBtn.addEventListener('click', loadMoreVersions);
                    versionList.appendChild(loadMoreBtn);
                }
            }

            // By default, show the latest version content if it's the first load
            if (isFirstLoad && versions.length > 0) {
                showVersionContent(versions[0]);
            }
        } catch (error) {
            console.error('Error loading versions:', error);
        }
    }

    function showVersionContent(version) {
        const currentTitle = selectedPromptForEdit ? selectedPromptForEdit.title : 'Unknown Title';
        versionDiff.innerHTML = `
            <h4>${escapeHtml(currentTitle)} (Version ${version.version})</h4>
            <pre style="white-space: pre-wrap;">${escapeHtml(version.content)}</pre>
        `;
    }

    function toggleVersionSelectionForCompare(version, isChecked, element) {
        const index = selectedVersionsForCompare.findIndex(v => v.version === version.version);
        
        if (isChecked) {
            if (index < 0) {
                if (selectedVersionsForCompare.length < 2) {
                    selectedVersionsForCompare.push(version);
                    element.classList.add('selected');
                } else {
                    alert('You can only select up to 2 versions for comparison.');
                    const checkbox = element.querySelector('input[type="checkbox"]');
                    if (checkbox) checkbox.checked = false;
                }
            }
        } else {
            if (index >= 0) {
                selectedVersionsForCompare.splice(index, 1);
                element.classList.remove('selected');
            }
        }

        btnCompare.disabled = selectedVersionsForCompare.length !== 2;
        btnRestore.disabled = selectedVersionsForCompare.length !== 1;
        
        if (selectedVersionsForCompare.length === 1) {
            showVersionContent(selectedVersionsForCompare[0]);
        }
    }

    function compareVersions() {
        if (selectedVersionsForCompare.length !== 2) return;

        // Sort by version number
        selectedVersionsForCompare.sort((a, b) => a.version - b.version);
        
        const vOld = selectedVersionsForCompare[0];
        const vNew = selectedVersionsForCompare[1];

        // Use jsdiff to compute line differences
        let diff;
        try {
            diff = Diff.diffLines(vOld.content, vNew.content);
        } catch (error) {
            console.error('Error computing diff:', error);
            versionDiff.innerHTML = `
                <div class="alert alert-danger" style="color: var(--error-color); background: #f8d7da; padding: 0.5rem; border-radius: var(--radius-sm);">
                    Error computing diff. One of the versions might be corrupted.
                </div>
            `;
            return;
        }
        
        let diffHtml = '';
        diff.forEach(part => {
            const className = part.added ? 'diff-added' :
                              part.removed ? 'diff-removed' : '';
            const textDecoration = part.removed ? 'line-through' : 'none';
            const prefix = part.added ? '+ ' : part.removed ? '- ' : '  ';
            
            // Split value into lines to add prefix to each line if needed
            const lines = part.value.split('\n');
            lines.forEach(line => {
                // Avoid empty lines at the end unless they are real
                if (line !== '' || part.value.endsWith('\n')) {
                    diffHtml += `<div class="${className}" style="text-decoration: ${textDecoration}; white-space: pre-wrap;">${prefix}${escapeHtml(line)}</div>`;
                }
            });
        });

        versionDiff.innerHTML = `
            <h4>Comparison: Version ${vOld.version} vs Version ${vNew.version}</h4>
            <div style="border: 1px solid var(--border-color); padding: 0.5rem; font-family: monospace;">
                ${diffHtml}
            </div>
        `;
    }

    function restoreVersion() {
        if (selectedVersionsForCompare.length !== 1) return;
        
        const versionToRestore = selectedVersionsForCompare[0];
        
        if (confirm(`Are you sure you want to restore Version ${versionToRestore.version}? This will create a new version.`)) {
            promptContentInput.value = versionToRestore.content;
            savePrompt();
            closeHistory();
        }
    }

    function closeHistory() {
        historyOverlay.classList.remove('active');
        historyModal.classList.remove('active');
    }





    // DOM-based escape utility. Needed for contexts where we inject HTML strings,
    // such as the diff view and template literals where using textContent is impractical.
    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function updateTokenCount() {
        const text = promptContentInput.value;
        const tokenCount = Math.ceil(text.length / 3);
        tokenCountSpan.textContent = `±${tokenCount}`;
    }



    function exportPrompt(format) {
        if (!selectedPromptForEdit) return;
        
        const prompt = selectedPromptForEdit;
        let content = '';
        let filename = `${prompt.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.${format}`;
        let mimeType = 'text/plain';

        if (format === 'json') {
            content = JSON.stringify(prompt, null, 2);
            mimeType = 'application/json';
        } else if (format === 'md') {
            content = `# ${prompt.title}\n\n**Version:** ${prompt.version}\n**Owner:** ${prompt.owner}\n\n${prompt.content}`;
            mimeType = 'text/markdown';
        } else if (format === 'csv') {
            const headers = ['id', 'title', 'content', 'version', 'owner'];
            const row = [
                prompt.id,
                prompt.title.replace(/"/g, '""'),
                prompt.content.replace(/"/g, '""'),
                prompt.version,
                prompt.owner
            ];
            content = `${headers.join(',')}\n"${row.join('","')}"`;
            mimeType = 'text/csv';
        }

        downloadFile(content, filename, mimeType);
    }



    function exportToDisk() {
        const selectedCheckboxes = document.querySelectorAll('.prompt-select:checked');
        if (selectedCheckboxes.length === 0) {
            alert('Please select at least one prompt to export.');
            return;
        }
        
        const idsToExport = Array.from(selectedCheckboxes).map(cb => {
            const card = cb.closest('.prompt-card');
            return card.dataset.id;
        });
        
        const promptsToExport = prompts.filter(p => idsToExport.includes(p.id));
        const content = JSON.stringify(promptsToExport, null, 2);
        
        downloadFile(content, 'prompts.json', 'application/json');
    }

    function handleImportFile(event) {
        const file = event.target.files[0];
        if (!file) return;

        event.target.value = '';

        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const importedPrompts = JSON.parse(e.target.result);
                
                if (!Array.isArray(importedPrompts)) {
                    alert('Invalid file format. Expected an array of prompts.');
                    return;
                }

                if (!confirm(`Do you want to import ${importedPrompts.length} prompts?`)) {
                    return;
                }

                importedPrompts.forEach(prompt => {
                    if (!prompt.title) {
                        console.warn('Skipping invalid prompt (no title):', prompt);
                        return;
                    }
                    
                    let finalTitle = prompt.title;
                    const titleExists = prompts.some(p => p.title === prompt.title && !p.deleted);
                    
                    if (titleExists) {
                        const date = new Date();
                        const shortDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                        finalTitle = `${prompt.title} (${shortDate})`;
                    }

                    const newPrompt = {
                        title: finalTitle,
                        content: prompt.content
                    };
                    
                    const url = '/api/prompts';
                    fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(newPrompt)
                    }).then(response => {
                        if (!response.ok) {
                            console.error(`Failed to import prompt: ${finalTitle}`);
                        }
                    }).catch(error => {
                        console.error(`Error importing prompt: ${finalTitle}`, error);
                    });
                });

                alert('Prompts import initiated! They will appear after server confirmation.');
                setTimeout(loadPrompts, 2000);
                
            } catch (error) {
                console.error('Error parsing import file:', error);
                alert('Failed to parse JSON file.');
            }
        };
        reader.readAsText(file);
    }



    function downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // Sharing
    function openShare(prompt) {
        selectedPromptForEdit = prompt;
        shareOverlay.classList.add('active');
        shareModal.classList.add('active');
        
        renderSharedUsers();
    }

    function renderSharedUsers() {
        sharedUsersList.innerHTML = '';
        if (selectedPromptForEdit && selectedPromptForEdit.sharedWith) {
            selectedPromptForEdit.sharedWith.forEach(email => {
                const li = document.createElement('li');
                li.textContent = email;
                sharedUsersList.appendChild(li);
            });
        }
    }

    async function confirmShare() {
        const email = shareEmailInput.value.trim();
        if (!email) return;

        try {
            const response = await fetch(`/api/prompts/${selectedPromptForEdit.id}/share`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ emailToShare: email })
            });

            if (response.ok) {
                if (!selectedPromptForEdit.sharedWith) selectedPromptForEdit.sharedWith = [];
                selectedPromptForEdit.sharedWith.push(email);
                renderSharedUsers();
                shareEmailInput.value = '';
            } else {
                alert('Failed to share prompt.');
            }
        } catch (error) {
            console.error('Error sharing prompt:', error);
            // Fallback
            if (!selectedPromptForEdit.sharedWith) selectedPromptForEdit.sharedWith = [];
            selectedPromptForEdit.sharedWith.push(email);
            renderSharedUsers();
            shareEmailInput.value = '';
        }
    }

    async function unshareAll() {
        if (!selectedPromptForEdit) return;
        if (!confirm('Are you sure you want to unshare this prompt from all users?')) return;

        try {
            const response = await fetch(`/api/prompts/${selectedPromptForEdit.id}/unshare-all`, {
                method: 'POST'
            });

            if (response.ok) {
                selectedPromptForEdit.sharedWith = [];
                renderSharedUsers();
                alert('Prompt unshared from all users.');
                closeShare();
                loadPrompts(); // Refresh to update gallery/team views
            } else {
                alert('Failed to unshare prompt.');
            }
        } catch (error) {
            console.error('Error unsharing prompt:', error);
            alert('Error unsharing prompt.');
        }
    }

    function closeShare() {
        shareOverlay.classList.remove('active');
        shareModal.classList.remove('active');
    }


});
