/* ============================================
   PayPilot AI — JavaScript Controller
   Military Government Payment Processing
   ============================================ */

(function() {
    'use strict';

    // DOM Elements
    const uploadZone = document.getElementById('upload-zone');
    const fileInput = document.getElementById('file-input');
    const uploadedFilesContainer = document.getElementById('uploaded-files');
    const analyzeBtn = document.getElementById('analyze-btn');
    const clearBtn = document.getElementById('clear-btn');
    const aiPlaceholder = document.getElementById('ai-placeholder');
    const aiResults = document.getElementById('ai-results');
    const aiStatus = document.getElementById('ai-status');
    const toastContainer = document.getElementById('toast-container');
    const currentDateEl = document.getElementById('current-date');

    // State
    let uploadedFiles = [];
    let isAnalyzing = false;

    // Initialize
    function init() {
        updateDate();
        setInterval(updateDate, 60000);
        bindEvents();
        showToast('System initialized. Secure connection established.', 'success');
    }

    // Date Display
    function updateDate() {
        const now = new Date();
        const options = { 
            weekday: 'short', 
            year: 'numeric', 
            month: 'short', 
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        };
        currentDateEl.textContent = now.toLocaleDateString('en-US', options).toUpperCase();
    }

    // Event Bindings
    function bindEvents() {
        uploadZone.addEventListener('click', function(e) {
            // The file input already opens the picker by itself, so don't open it twice
            if (e.target !== fileInput) fileInput.click();
        });
        uploadZone.addEventListener('dragover', handleDragOver);
        uploadZone.addEventListener('dragleave', handleDragLeave);
        uploadZone.addEventListener('drop', handleDrop);
        fileInput.addEventListener('change', handleFileSelect);
        analyzeBtn.addEventListener('click', startAnalysis);
        clearBtn.addEventListener('click', clearAllFiles);
    }

    // File Upload Handlers
    function handleDragOver(e) {
        e.preventDefault();
        e.stopPropagation();
        uploadZone.classList.add('dragover');
    }

    function handleDragLeave(e) {
        e.preventDefault();
        e.stopPropagation();
        uploadZone.classList.remove('dragover');
    }

    function handleDrop(e) {
        e.preventDefault();
        e.stopPropagation();
        uploadZone.classList.remove('dragover');
        const files = Array.from(e.dataTransfer.files);
        processFiles(files);
    }

    function handleFileSelect(e) {
        const files = Array.from(e.target.files);
        processFiles(files);
        fileInput.value = '';
    }

    function processFiles(files) {
        const validTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/tiff'];
        const maxSize = 50 * 1024 * 1024;

        files.forEach(file => {
            if (uploadedFiles.some(f => f.name === file.name && f.size === file.size)) {
                showToast('File "' + file.name + '" already uploaded.', 'info');
                return;
            }
            if (!validTypes.includes(file.type)) {
                showToast('File type not supported: ' + file.name, 'error');
                return;
            }
            if (file.size > maxSize) {
                showToast('File too large: ' + file.name + ' (max 50MB)', 'error');
                return;
            }
            uploadedFiles.push(file);
            renderFileItem(file);
        });
        updateAnalyzeButton();
        if (files.length > 0) {
            showToast(files.length + ' file(s) uploaded successfully.', 'success');
        }
    }

    function renderFileItem(file) {
        const fileItem = document.createElement('div');
        fileItem.className = 'file-item';
        fileItem.dataset.filename = file.name;
        const fileSize = formatFileSize(file.size);
        const fileExt = file.name.split('.').pop().toUpperCase();

        fileItem.innerHTML = '<div class="file-icon"><i class="fas ' + getFileIcon(fileExt) + '"></i></div>' +
            '<div class="file-info"><span class="file-name">' + escapeHtml(file.name) + '</span>' +
            '<span class="file-meta">' + fileExt + ' &bull; ' + fileSize + '</span></div>' +
            '<button class="file-remove" title="Remove file"><i class="fas fa-xmark"></i></button>';

        fileItem.querySelector('.file-remove').addEventListener('click', function(e) {
            e.stopPropagation();
            removeFile(file.name);
        });
        uploadedFilesContainer.appendChild(fileItem);
    }

    function getFileIcon(ext) {
        var icons = { 'PDF': 'fa-file-pdf', 'PNG': 'fa-file-image', 'JPG': 'fa-file-image', 'JPEG': 'fa-file-image', 'TIF': 'fa-file-image', 'TIFF': 'fa-file-image' };
        return icons[ext] || 'fa-file';
    }

    function formatFileSize(bytes) {
        if (bytes === 0) return '0 B';
        var k = 1024;
        var sizes = ['B', 'KB', 'MB', 'GB'];
        var i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    function removeFile(filename) {
        uploadedFiles = uploadedFiles.filter(function(f) { return f.name !== filename; });
        var item = uploadedFilesContainer.querySelector('[data-filename="' + escapeHtml(filename) + '"]');
        if (item) {
            item.style.opacity = '0';
            item.style.transform = 'translateX(20px)';
            setTimeout(function() { item.remove(); }, 200);
        }
        updateAnalyzeButton();
    }

    function clearAllFiles() {
        uploadedFiles = [];
        uploadedFilesContainer.innerHTML = '';
        updateAnalyzeButton();
        showToast('All files cleared.', 'info');
    }

    function updateAnalyzeButton() {
        analyzeBtn.disabled = uploadedFiles.length === 0;
    }

    // AI Analysis: send each file to the Python backend and show the results
    async function startAnalysis() {
        if (isAnalyzing || uploadedFiles.length === 0) return;

        isAnalyzing = true;
        analyzeBtn.disabled = true;
        analyzeBtn.classList.add('analyzing');

        aiStatus.innerHTML = '<span class="status-indicator processing"></span><span class="status-text">Processing...</span>';
        showToast('AI analysis initiated. Processing ' + uploadedFiles.length + ' document(s)...', 'info');

        aiPlaceholder.style.display = 'none';
        aiResults.style.display = 'block';
        aiResults.innerHTML = '';

        for (const invoiceFile of uploadedFiles) {
            try {
                const reviewResult = await sendFileForReview(invoiceFile);
                displayAIResults(reviewResult);
            } catch (problem) {
                showToast('Could not review ' + invoiceFile.name + ': ' + problem.message, 'error');
            }
        }

        aiStatus.innerHTML = '<span class="status-indicator complete"></span><span class="status-text">Complete</span>';
        analyzeBtn.classList.remove('analyzing');
        analyzeBtn.disabled = false;
        isAnalyzing = false;

        showToast('AI analysis complete. Review results below.', 'success');
    }

    // Upload one file to /api/review and get the result back
    async function sendFileForReview(invoiceFile) {
        const formData = new FormData();
        formData.append('invoice_file', invoiceFile);

        const response = await fetch('/api/review', { method: 'POST', body: formData });
        const responseData = await response.json();

        if (!response.ok) {
            throw new Error(responseData.error || 'Server error');
        }
        return responseData;
    }

    function formatMoney(amount) {
        return '$' + Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function makeRow(label, value, colorClass) {
        return '<div class="result-row"><span class="result-label">' + escapeHtml(label) + '</span>' +
            '<span class="result-value ' + (colorClass || '') + '">' + escapeHtml(String(value)) + '</span></div>';
    }

    function displayAIResults(reviewResult) {
        const invoice = reviewResult.invoice_details;
        const decision = reviewResult.payment_decision;

        // Document Info Section
        let detailRows = makeRow('File', reviewResult.file_name) +
            makeRow('Vendor', invoice.vendor_name || 'Unknown') +
            makeRow('Invoice Number', invoice.invoice_number || 'Unknown') +
            makeRow('Date', invoice.invoice_date || 'Unknown') +
            makeRow('Amount', formatMoney(invoice.total_amount || 0));

        (invoice.line_items || []).forEach(function(item) {
            detailRows += makeRow('  • ' + item.description, formatMoney(item.amount));
        });

        const infoSection = document.createElement('div');
        infoSection.className = 'result-section';
        infoSection.innerHTML =
            '<div class="result-header"><i class="fas fa-file-invoice" style="color:var(--accent-cyan)"></i><h4>Document Information</h4></div>' +
            '<div class="result-card">' + detailRows + '</div>';
        aiResults.appendChild(infoSection);

        // Checks Section
        const resultColors = { pass: 'success', warning: 'warning', fail: 'danger' };
        let checkRows = '';
        decision.checks.forEach(function(check) {
            checkRows += makeRow(check.name, check.note, resultColors[check.result]);
        });

        const checksSection = document.createElement('div');
        checksSection.className = 'result-section';
        checksSection.innerHTML =
            '<div class="result-header"><i class="fas fa-microchip" style="color:var(--accent-cyan)"></i><h4>AI Analysis</h4></div>' +
            '<div class="result-card">' + checkRows + '</div>';
        aiResults.appendChild(checksSection);

        // Final decision
        const verdictLooks = {
            Approve:  { cssClass: 'approved',  icon: 'fa-check',                title: 'APPROVED FOR PAYMENT' },
            Escalate: { cssClass: 'escalated', icon: 'fa-triangle-exclamation', title: 'ESCALATED FOR REVIEW' },
            Deny:     { cssClass: 'flagged',   icon: 'fa-xmark',                title: 'PAYMENT DENIED' }
        };
        const verdictLook = verdictLooks[decision.decision] || verdictLooks.Escalate;

        const verdictSection = document.createElement('div');
        verdictSection.className = 'result-section';
        verdictSection.innerHTML =
            '<div class="ai-verdict ' + verdictLook.cssClass + '">' +
            '<div class="verdict-icon"><i class="fas ' + verdictLook.icon + '"></i></div>' +
            '<div class="verdict-content"><h4>' + verdictLook.title + '</h4><p>' + escapeHtml(decision.reason) + '</p></div>' +
            '</div>';
        aiResults.appendChild(verdictSection);
    }

    // Toast Notifications
    function showToast(message, type) {
        type = type || 'info';
        var toast = document.createElement('div');
        toast.className = 'toast ' + type;

        var icons = { success: 'fa-check-circle', error: 'fa-circle-xmark', info: 'fa-circle-info' };
        var titles = { success: 'Success', error: 'Error', info: 'Information' };

        toast.innerHTML = '<div class="toast-icon"><i class="fas ' + icons[type] + '"></i></div>' +
            '<div class="toast-content"><div class="toast-title">' + titles[type] + '</div>' +
            '<div class="toast-message">' + escapeHtml(message) + '</div></div>';

        toastContainer.appendChild(toast);
        setTimeout(function() { toast.remove(); }, 5000);
    }

    // Utilities
    function delay(ms) {
        return new Promise(function(resolve) { setTimeout(resolve, ms); });
    }

    function escapeHtml(text) {
        var div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // Start
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();