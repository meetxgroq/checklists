(function () {
  'use strict';

  var THEME_KEY = 'checklists:theme';
  var STORAGE_PREFIX = 'checklists:v1:';

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (e) {
      // Ignore storage errors (private browsing, quota, disabled storage).
    }
  }

  function removeStorage(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (e) {
      // Ignore storage errors.
    }
  }

  function getCurrentTheme() {
    var attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') {
      return attr;
    }
    var saved = readStorage(THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme(theme, button) {
    document.documentElement.setAttribute('data-theme', theme);
    if (button) {
      button.textContent = theme === 'dark' ? '☀️' : '🌙';
      button.setAttribute(
        'aria-label',
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
      );
      button.setAttribute(
        'title',
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
      );
    }
  }

  function initThemeToggle() {
    var button = document.getElementById('themeToggle');
    applyTheme(getCurrentTheme(), button);
    if (!button) return;

    button.addEventListener('click', function () {
      var next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next, button);
      writeStorage(THEME_KEY, next);
    });
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function loadState(storageKey) {
    var empty = {
      checked: [],
      notes: {},
      meta: {},
      generalNotes: '',
    };
    var raw = readStorage(storageKey);
    if (!raw) return empty;

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return empty;
    }
    if (!isPlainObject(parsed)) return empty;

    var checked = [];
    if (Array.isArray(parsed.checked)) {
      for (var i = 0; i < parsed.checked.length; i++) {
        if (typeof parsed.checked[i] === 'string') {
          checked.push(parsed.checked[i]);
        }
      }
    }

    var notes = {};
    if (isPlainObject(parsed.notes)) {
      var noteKeys = Object.keys(parsed.notes);
      for (var n = 0; n < noteKeys.length; n++) {
        var nk = noteKeys[n];
        if (typeof parsed.notes[nk] === 'string') {
          notes[nk] = parsed.notes[nk];
        }
      }
    }

    var meta = {};
    if (isPlainObject(parsed.meta)) {
      var metaKeys = Object.keys(parsed.meta);
      for (var m = 0; m < metaKeys.length; m++) {
        var mk = metaKeys[m];
        if (typeof parsed.meta[mk] === 'string') {
          meta[mk] = parsed.meta[mk];
        }
      }
    }

    var generalNotes = typeof parsed.generalNotes === 'string' ? parsed.generalNotes : '';

    return {
      checked: checked,
      notes: notes,
      meta: meta,
      generalNotes: generalNotes,
    };
  }

  function getItemTitleText(row) {
    var label = row.querySelector('.item-text');
    if (!label) return '';
    var clone = label.cloneNode(true);
    var hints = clone.querySelectorAll('.item-hint, .must-have-badge');
    for (var i = 0; i < hints.length; i++) {
      hints[i].parentNode.removeChild(hints[i]);
    }
    var text = (clone.textContent || '').trim();
    if (text) return text;
    return (label.textContent || '').trim();
  }

  function initChecklist() {
    var app = document.querySelector('.checklist-app');
    if (!app) return;

    var checklistId = app.dataset.checklistId || 'default';
    var shareTitle = app.dataset.shareTitle || document.title;
    var storageKey = STORAGE_PREFIX + checklistId;

    var progressBar = document.getElementById('progressBar');
    var headerProgress = document.getElementById('headerProgress');
    var checkedCountEl = document.getElementById('checkedCount');
    var totalCountEl = document.getElementById('totalCount');
    var filterCountAll = document.getElementById('filter-count-all');
    var filterCountRemaining = document.getElementById('filter-count-remaining');
    var filterCountNotes = document.getElementById('filter-count-notes');
    var toggleAllBtn = document.getElementById('toggleAllBtn');
    var suggestItemBtn = document.getElementById('suggestItemBtn');
    var copySummaryBtn = document.getElementById('copySummaryBtn');
    var printBtn = document.getElementById('printBtn');
    var resetBtn = document.getElementById('resetBtn');
    var shareWhatsappBtn = document.getElementById('shareWhatsappBtn');
    var generalNotesBox = document.getElementById('generalNotesBox');
    var toast = document.getElementById('toast');
    var suggestDialog = document.getElementById('suggestDialog');
    var suggestSection = document.getElementById('suggestSection');
    var suggestText = document.getElementById('suggestText');
    var suggestReason = document.getElementById('suggestReason');
    var suggestDirectBtn = document.getElementById('suggestDirectBtn');
    var suggestGithubBtn = document.getElementById('suggestGithubBtn');
    var suggestCopyBtn = document.getElementById('suggestCopyBtn');
    var suggestCancelBtn = document.getElementById('suggestCancelBtn');
    var suggestStatus = document.getElementById('suggestStatus');

    var filterBtns = Array.prototype.slice.call(app.querySelectorAll('.filter-btn'));
    var metaInputs = Array.prototype.slice.call(app.querySelectorAll('.meta-input'));
    var sections = Array.prototype.slice.call(app.querySelectorAll('.section-card'));
    var itemRows = Array.prototype.slice.call(app.querySelectorAll('.item-row'));
    var checkboxes = Array.prototype.slice.call(app.querySelectorAll('.item-checkbox'));
    var noteInputs = Array.prototype.slice.call(app.querySelectorAll('.item-note'));

    var totalItems = itemRows.length;
    var activeFilter = 'all';
    var toastTimer = null;

    function showToast(message) {
      if (!toast) return;
      toast.textContent = message;
      toast.classList.add('show');
      if (toastTimer) {
        window.clearTimeout(toastTimer);
      }
      toastTimer = window.setTimeout(function () {
        toast.classList.remove('show');
      }, 2400);
    }

    function setNoteBoxOpen(row, open) {
      var box = row.querySelector('.note-box');
      var toggle = row.querySelector('.note-toggle');
      var textarea = row.querySelector('.item-note');
      var hasContent = textarea ? textarea.value.trim().length > 0 : false;

      if (box) {
        box.classList.toggle('open', open);
        box.classList.toggle('has-content', hasContent);
      }
      if (toggle) {
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggle.classList.toggle('has-note', hasContent);
        if (open) {
          toggle.textContent = '− Hide note';
        } else {
          toggle.textContent = hasContent ? 'Edit note' : '+ Add note';
        }
      }
    }

    function updateNoteIndicators(row) {
      var box = row.querySelector('.note-box');
      var toggle = row.querySelector('.note-toggle');
      var textarea = row.querySelector('.item-note');
      var hasContent = textarea ? textarea.value.trim().length > 0 : false;
      var isOpen = box ? box.classList.contains('open') : false;

      if (box) {
        box.classList.toggle('has-content', hasContent);
      }
      if (toggle) {
        toggle.classList.toggle('has-note', hasContent);
        if (isOpen) {
          toggle.textContent = '− Hide note';
        } else {
          toggle.textContent = hasContent ? 'Edit note' : '+ Add note';
        }
      }
    }

    function saveState() {
      var checked = [];
      for (var i = 0; i < checkboxes.length; i++) {
        if (checkboxes[i].checked && checkboxes[i].dataset.itemId) {
          checked.push(checkboxes[i].dataset.itemId);
        }
      }

      var notes = {};
      for (var n = 0; n < noteInputs.length; n++) {
        var noteEl = noteInputs[n];
        var noteId = noteEl.dataset.itemId;
        if (noteId && noteEl.value.length > 0) {
          notes[noteId] = noteEl.value;
        }
      }

      var meta = {};
      for (var m = 0; m < metaInputs.length; m++) {
        var metaEl = metaInputs[m];
        var metaId = metaEl.dataset.metaId;
        if (metaId && metaEl.value.length > 0) {
          meta[metaId] = metaEl.value;
        }
      }

      var generalNotes = generalNotesBox ? generalNotesBox.value : '';

      writeStorage(
        storageKey,
        JSON.stringify({
          checked: checked,
          notes: notes,
          meta: meta,
          generalNotes: generalNotes,
        })
      );
    }

    function updateToggleAllLabel() {
      if (!toggleAllBtn) return;
      var anyOpen = false;
      for (var i = 0; i < sections.length; i++) {
        if (!sections[i].classList.contains('collapsed')) {
          anyOpen = true;
          break;
        }
      }
      toggleAllBtn.textContent = anyOpen ? 'Collapse All' : 'Expand All';
    }

    function updateUI(options) {
      var autoOpenNotes = options && options.autoOpenNotes === true;
      var preserveFocusedRow = options && options.preserveFocusedRow === true;
      var focusedEl = document.activeElement;

      var checkedTotal = 0;
      var notesTotal = 0;

      for (var i = 0; i < itemRows.length; i++) {
        var row = itemRows[i];
        var checkbox = row.querySelector('.item-checkbox');
        var noteEl = row.querySelector('.item-note');
        var isChecked = checkbox ? checkbox.checked : false;
        var hasNote = noteEl ? noteEl.value.trim().length > 0 : false;

        row.classList.toggle('checked', isChecked);
        if (isChecked) checkedTotal += 1;
        if (hasNote) notesTotal += 1;

        var isFocusedNote = preserveFocusedRow && noteEl && focusedEl === noteEl;
        var visible = true;
        if (activeFilter === 'must-have') {
          visible = row.dataset.priority === 'must-have';
        } else if (activeFilter === 'remaining') {
          visible = !isChecked;
        } else if (activeFilter === 'notes') {
          visible = hasNote || isFocusedNote;
        }

        row.classList.toggle('filtered-out', !visible);

        if (autoOpenNotes && activeFilter === 'notes' && hasNote) {
          setNoteBoxOpen(row, true);
        } else {
          updateNoteIndicators(row);
        }
      }

      for (var s = 0; s < sections.length; s++) {
        var section = sections[s];
        var secRows = section.querySelectorAll('.item-row');
        var secChecked = 0;
        var secVisible = 0;
        for (var r = 0; r < secRows.length; r++) {
          var cb = secRows[r].querySelector('.item-checkbox');
          if (cb && cb.checked) secChecked += 1;
          if (!secRows[r].classList.contains('filtered-out')) secVisible += 1;
        }
        var countBadge = section.querySelector('.count');
        if (countBadge) {
          countBadge.textContent = secChecked + '/' + secRows.length;
        }
        section.classList.toggle('filtered-empty', secVisible === 0);
      }

      var pct = totalItems > 0 ? Math.round((checkedTotal / totalItems) * 100) : 0;
      var remainingTotal = totalItems - checkedTotal;

      if (progressBar) {
        progressBar.style.width = pct + '%';
      }
      if (headerProgress) {
        headerProgress.textContent =
          checkedTotal + ' of ' + totalItems + ' completed (' + pct + '%)';
      }
      if (checkedCountEl) {
        checkedCountEl.textContent = String(checkedTotal);
      }
      if (totalCountEl) {
        totalCountEl.textContent = String(totalItems);
      }
      if (filterCountAll) {
        filterCountAll.textContent = String(totalItems);
      }
      if (filterCountRemaining) {
        filterCountRemaining.textContent = String(remainingTotal);
      }
      if (filterCountNotes) {
        filterCountNotes.textContent = String(notesTotal);
      }

      updateToggleAllLabel();
    }

    function applyFilter(filterName) {
      activeFilter = filterName;
      for (var i = 0; i < filterBtns.length; i++) {
        var btn = filterBtns[i];
        var isActive = btn.dataset.filter === filterName;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      }
      updateUI({ autoOpenNotes: filterName === 'notes' });
    }

    function buildSummaryText() {
      var lines = ['*' + shareTitle + '*'];

      if (metaInputs.length > 0) {
        lines.push('');
        for (var m = 0; m < metaInputs.length; m++) {
          var metaEl = metaInputs[m];
          var label = metaEl.dataset.metaLabel || metaEl.dataset.metaId || 'Field';
          var value = metaEl.value.trim() || '__________';
          lines.push(label + ': ' + value);
        }
      }

      var checkedTotal = 0;
      var itemNoteLines = [];

      for (var i = 0; i < itemRows.length; i++) {
        var row = itemRows[i];
        var cb = row.querySelector('.item-checkbox');
        if (cb && cb.checked) checkedTotal += 1;

        var noteEl = row.querySelector('.item-note');
        var noteText = noteEl ? noteEl.value.trim() : '';
        if (noteText) {
          itemNoteLines.push('- ' + getItemTitleText(row) + ': ' + noteText);
        }
      }

      lines.push('');
      lines.push('Progress: ' + checkedTotal + '/' + totalItems + ' items completed');

      if (itemNoteLines.length > 0) {
        lines.push('');
        lines.push('*Item Notes:*');
        for (var j = 0; j < itemNoteLines.length; j++) {
          lines.push(itemNoteLines[j]);
        }
      }

      var general = generalNotesBox ? generalNotesBox.value.trim() : '';
      if (general) {
        lines.push('');
        lines.push('*General Notes / Issues to Resolve:*');
        lines.push(general);
      }

      return lines.join('\n');
    }

    function fallbackCopyText(text) {
      var helper = document.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.top = '-9999px';
      helper.style.left = '-9999px';
      document.body.appendChild(helper);
      helper.focus();
      helper.select();

      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      document.body.removeChild(helper);
      return ok;
    }

    // Hydrate saved state
    var state = loadState(storageKey);
    var checkedSet = {};
    for (var c = 0; c < state.checked.length; c++) {
      checkedSet[state.checked[c]] = true;
    }

    for (var i = 0; i < itemRows.length; i++) {
      var row = itemRows[i];
      var cb = row.querySelector('.item-checkbox');
      var noteEl = row.querySelector('.item-note');
      var itemId = row.dataset.itemId || '';

      if (cb && itemId && checkedSet[itemId]) {
        cb.checked = true;
      }
      if (noteEl && itemId && typeof state.notes[itemId] === 'string') {
        noteEl.value = state.notes[itemId];
        if (noteEl.value.trim().length > 0) {
          setNoteBoxOpen(row, true);
        } else {
          setNoteBoxOpen(row, false);
        }
      }
    }

    for (var m = 0; m < metaInputs.length; m++) {
      var metaEl = metaInputs[m];
      var metaId = metaEl.dataset.metaId;
      if (metaId && typeof state.meta[metaId] === 'string') {
        metaEl.value = state.meta[metaId];
      }
    }

    if (generalNotesBox && state.generalNotes) {
      generalNotesBox.value = state.generalNotes;
    }

    // Wire events
    for (var cbIdx = 0; cbIdx < checkboxes.length; cbIdx++) {
      checkboxes[cbIdx].addEventListener('change', function () {
        saveState();
        updateUI();
      });
    }

    for (var rIdx = 0; rIdx < itemRows.length; rIdx++) {
      (function (currentRow) {
        var toggle = currentRow.querySelector('.note-toggle');
        var box = currentRow.querySelector('.note-box');
        var textarea = currentRow.querySelector('.item-note');

        if (toggle && box) {
          toggle.addEventListener('click', function () {
            var nextOpen = !box.classList.contains('open');
            setNoteBoxOpen(currentRow, nextOpen);
            if (nextOpen && textarea) {
              textarea.focus();
            }
          });
        }

        if (textarea) {
          textarea.addEventListener('input', function () {
            saveState();
            updateUI({ preserveFocusedRow: true });
          });
          textarea.addEventListener('blur', function () {
            if (activeFilter === 'notes') {
              updateUI();
            }
          });
        }
      })(itemRows[rIdx]);
    }

    for (var mIdx = 0; mIdx < metaInputs.length; mIdx++) {
      metaInputs[mIdx].addEventListener('input', saveState);
    }

    if (generalNotesBox) {
      generalNotesBox.addEventListener('input', saveState);
    }

    for (var sIdx = 0; sIdx < sections.length; sIdx++) {
      (function (section) {
        var header = section.querySelector('.section-header');
        if (!header) return;
        header.addEventListener('click', function () {
          var collapsed = section.classList.toggle('collapsed');
          header.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
          updateToggleAllLabel();
        });
      })(sections[sIdx]);
    }

    for (var fIdx = 0; fIdx < filterBtns.length; fIdx++) {
      filterBtns[fIdx].addEventListener('click', function () {
        var target = this.dataset.filter || 'all';
        applyFilter(target);
      });
    }

    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', function () {
        var anyOpen = false;
        for (var i = 0; i < sections.length; i++) {
          if (!sections[i].classList.contains('collapsed')) {
            anyOpen = true;
            break;
          }
        }
        var shouldCollapse = anyOpen;
        for (var j = 0; j < sections.length; j++) {
          sections[j].classList.toggle('collapsed', shouldCollapse);
          var header = sections[j].querySelector('.section-header');
          if (header) {
            header.setAttribute('aria-expanded', shouldCollapse ? 'false' : 'true');
          }
        }
        updateToggleAllLabel();
      });
    }

    if (copySummaryBtn) {
      copySummaryBtn.addEventListener('click', function () {
        var summary = buildSummaryText();
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard
            .writeText(summary)
            .then(function () {
              showToast('Summary copied to clipboard');
            })
            .catch(function () {
              if (fallbackCopyText(summary)) {
                showToast('Summary copied to clipboard');
              } else {
                showToast('Could not copy summary');
              }
            });
        } else if (fallbackCopyText(summary)) {
          showToast('Summary copied to clipboard');
        } else {
          showToast('Could not copy summary');
        }
      });
    }

    if (printBtn) {
      printBtn.addEventListener('click', function () {
        window.print();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        var confirmed = window.confirm(
          'Reset this checklist? All checked items, notes, and details will be cleared.'
        );
        if (!confirmed) return;

        removeStorage(storageKey);

        for (var i = 0; i < checkboxes.length; i++) {
          checkboxes[i].checked = false;
        }
        for (var n = 0; n < noteInputs.length; n++) {
          noteInputs[n].value = '';
        }
        for (var r = 0; r < itemRows.length; r++) {
          setNoteBoxOpen(itemRows[r], false);
        }
        for (var m = 0; m < metaInputs.length; m++) {
          metaInputs[m].value = '';
        }
        if (generalNotesBox) {
          generalNotesBox.value = '';
        }
        for (var s = 0; s < sections.length; s++) {
          sections[s].classList.remove('collapsed');
          var header = sections[s].querySelector('.section-header');
          if (header) {
            header.setAttribute('aria-expanded', 'true');
          }
        }

        applyFilter('all');
        showToast('Checklist reset');
      });
    }

    if (shareWhatsappBtn) {
      shareWhatsappBtn.addEventListener('click', function () {
        var url = 'https://api.whatsapp.com/send?text=' + encodeURIComponent(buildSummaryText());
        window.open(url, '_blank', 'noopener,noreferrer');
      });
    }

    function setSuggestStatus(message) {
      if (!suggestStatus) return;
      if (!message) {
        suggestStatus.textContent = '';
        suggestStatus.hidden = true;
      } else {
        suggestStatus.textContent = message;
        suggestStatus.hidden = false;
      }
    }

    function closeSuggestDialog() {
      setSuggestStatus('');
      if (!suggestDialog) return;
      if (typeof suggestDialog.close === 'function' && suggestDialog.open) {
        suggestDialog.close();
      } else {
        suggestDialog.removeAttribute('open');
      }
    }

    function openSuggestDialog() {
      setSuggestStatus('');
      if (!suggestDialog) return;
      if (typeof suggestDialog.showModal === 'function') {
        suggestDialog.showModal();
      } else {
        suggestDialog.setAttribute('open', 'open');
      }
      if (suggestText) suggestText.focus();
    }

    function getSuggestionPayload() {
      var itemText = suggestText ? suggestText.value.trim() : '';
      if (!itemText) {
        setSuggestStatus('Please enter a suggested checklist item.');
        if (suggestText) suggestText.focus();
        return null;
      }
      setSuggestStatus('');
      var sectionName = suggestSection ? suggestSection.value : '';
      var reasonText = suggestReason ? suggestReason.value.trim() : '';
      return {
        checklistId: checklistId,
        checklistTitle: shareTitle,
        section: sectionName,
        item: itemText,
        reason: reasonText,
        url: window.location.href,
      };
    }

    function formatSuggestionText(payload) {
      var lines = [
        'Checklist Suggestion: ' + payload.checklistTitle,
        'Section: ' + payload.section,
        'Suggested Item: ' + payload.item,
      ];
      if (payload.reason) {
        lines.push('Why / Trims: ' + payload.reason);
      }
      lines.push('Page: ' + payload.url);
      return lines.join('\n');
    }

    function resetSuggestionFields() {
      if (suggestText) suggestText.value = '';
      if (suggestReason) suggestReason.value = '';
    }

    if (suggestItemBtn && suggestDialog) {
      suggestItemBtn.addEventListener('click', openSuggestDialog);

      suggestDialog.addEventListener('click', function (e) {
        if (e.target === suggestDialog) {
          closeSuggestDialog();
        }
      });
    }

    if (suggestCancelBtn) {
      suggestCancelBtn.addEventListener('click', closeSuggestDialog);
    }

    if (suggestGithubBtn) {
      suggestGithubBtn.addEventListener('click', function () {
        var payload = getSuggestionPayload();
        if (!payload) return;
        var repo = (app.dataset.githubRepo || '').trim();
        if (!repo) {
          showToast('GitHub repository is not configured');
          return;
        }
        var title = '[Suggestion] ' + payload.checklistTitle + ': ' + payload.item;
        if (title.length > 120) title = title.slice(0, 117) + '...';
        var body =
          '**Checklist:** ' +
          payload.checklistTitle +
          '\n**Section:** ' +
          payload.section +
          '\n**Suggested Check:** ' +
          payload.item +
          (payload.reason ? '\n**Why it matters / Trims:** ' + payload.reason : '') +
          '\n**Page:** ' +
          payload.url;
        var issueUrl =
          'https://github.com/' +
          repo +
          '/issues/new?title=' +
          encodeURIComponent(title) +
          '&body=' +
          encodeURIComponent(body) +
          '&labels=suggestion';
        window.open(issueUrl, '_blank', 'noopener,noreferrer');
        resetSuggestionFields();
        closeSuggestDialog();
      });
    }

    if (suggestCopyBtn) {
      suggestCopyBtn.addEventListener('click', function () {
        var payload = getSuggestionPayload();
        if (!payload) return;
        var text = formatSuggestionText(payload);
        var done = function (ok) {
          showToast(ok ? 'Suggestion copied — paste in comments or message' : 'Could not copy suggestion');
          if (ok) {
            resetSuggestionFields();
            closeSuggestDialog();
          }
        };
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard
            .writeText(text)
            .then(function () { done(true); })
            .catch(function () { done(fallbackCopyText(text)); });
        } else {
          done(fallbackCopyText(text));
        }
      });
    }

    if (suggestDirectBtn) {
      suggestDirectBtn.addEventListener('click', function () {
        var payload = getSuggestionPayload();
        if (!payload) return;
        var endpoint = (app.dataset.suggestionEndpoint || '').trim();
        if (!endpoint) return;
        var accessKey = (app.dataset.suggestionAccessKey || '').trim();
        var bodyPayload = Object.assign({}, payload, {
          subject: '[Checklist Suggestion] ' + payload.checklistTitle,
        });
        if (accessKey) {
          bodyPayload.access_key = accessKey;
        }
        suggestDirectBtn.disabled = true;
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(bodyPayload),
        })
          .then(function (res) {
            return res
              .json()
              .catch(function () {
                return {};
              })
              .then(function (data) {
                if (!res.ok || data.success === false) {
                  throw new Error(data.message || 'HTTP ' + res.status);
                }
                showToast('Suggestion sent — thank you!');
                resetSuggestionFields();
                closeSuggestDialog();
              });
          })
          .catch(function (err) {
            setSuggestStatus(
              'Could not send directly (' +
                (err && err.message ? err.message : 'network error') +
                ') — try Copy Text or Open as GitHub Issue.'
            );
          })
          .finally(function () {
            suggestDirectBtn.disabled = false;
          });
      });
    }

    updateUI();
  }

  initThemeToggle();
  initChecklist();
})();
