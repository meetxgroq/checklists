(function () {
  'use strict';

  var THEME_KEY = 'checklists:theme';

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

  function pluralizeChecklist(count) {
    return count === 1 ? '1 checklist' : count + ' checklists';
  }

  function initHubSearch() {
    var input = document.getElementById('hubSearch');
    if (!input) return;

    var searchCount = document.getElementById('searchCount');
    var emptyState = document.getElementById('emptyState');
    var cards = Array.prototype.slice.call(document.querySelectorAll('.checklist-card'));
    var subcategories = Array.prototype.slice.call(document.querySelectorAll('.subcategory-block'));
    var categories = Array.prototype.slice.call(document.querySelectorAll('.category-block'));
    var total = cards.length;

    function applyFilter() {
      var raw = input.value.trim().toLowerCase();
      var terms = raw ? raw.split(/\s+/).filter(Boolean) : [];
      var visibleCount = 0;

      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        var haystack = (card.dataset.search || '').toLowerCase();
        var match = true;
        for (var j = 0; j < terms.length; j++) {
          if (haystack.indexOf(terms[j]) === -1) {
            match = false;
            break;
          }
        }
        card.hidden = !match;
        if (match) {
          visibleCount += 1;
        }
      }

      for (var s = 0; s < subcategories.length; s++) {
        var sub = subcategories[s];
        var subCards = sub.querySelectorAll('.checklist-card');
        var hasVisibleCard = false;
        for (var sc = 0; sc < subCards.length; sc++) {
          if (!subCards[sc].hidden) {
            hasVisibleCard = true;
            break;
          }
        }
        sub.hidden = !hasVisibleCard;
      }

      for (var c = 0; c < categories.length; c++) {
        var cat = categories[c];
        var catSubs = cat.querySelectorAll('.subcategory-block');
        var hasVisibleSub = false;
        for (var cs = 0; cs < catSubs.length; cs++) {
          if (!catSubs[cs].hidden) {
            hasVisibleSub = true;
            break;
          }
        }
        cat.hidden = !hasVisibleSub;
      }

      if (emptyState) {
        emptyState.hidden = visibleCount > 0;
      }

      if (searchCount) {
        if (terms.length > 0) {
          searchCount.textContent = visibleCount + ' of ' + total + ' checklists';
        } else {
          searchCount.textContent = pluralizeChecklist(total);
        }
      }
    }

    input.addEventListener('input', applyFilter);
    applyFilter();
  }

  function initCascadeFilters() {
    var container = document.querySelector('.cascade-filters');
    if (!container) return;

    var fields = Array.prototype.slice.call(container.querySelectorAll('.cascade-field'));
    var selects = Array.prototype.slice.call(container.querySelectorAll('.cascade-select'));
    var clearBtn = document.getElementById('clearFiltersBtn');
    var resultCount = document.getElementById('filterResultCount');
    var emptyState = document.getElementById('filterEmptyState');
    var cards = Array.prototype.slice.call(document.querySelectorAll('.checklist-card'));
    if (fields.length === 0 || selects.length === 0) return;

    function getCardAttr(card, key) {
      return card.getAttribute('data-attr-' + key) || '';
    }

    function getMatchingCards(upToExclusive) {
      var matched = [];
      for (var c = 0; c < cards.length; c++) {
        var card = cards[c];
        var ok = true;
        for (var i = 0; i < upToExclusive; i++) {
          var selVal = selects[i].value;
          if (selVal) {
            var key = selects[i].dataset.filterKey;
            if (getCardAttr(card, key) !== selVal) {
              ok = false;
              break;
            }
          }
        }
        if (ok) matched.push(card);
      }
      return matched;
    }

    function getUniqueValues(cardList, key) {
      var seen = {};
      var values = [];
      for (var i = 0; i < cardList.length; i++) {
        var val = getCardAttr(cardList[i], key);
        if (val && !Object.prototype.hasOwnProperty.call(seen, val)) {
          seen[val] = true;
          values.push(val);
        }
      }
      values.sort(function (a, b) {
        return a.localeCompare(b);
      });
      return values;
    }

    function populateSelect(select, values, desiredValue) {
      var label = select.dataset.filterLabel || 'Option';
      while (select.firstChild) {
        select.removeChild(select.firstChild);
      }
      var allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = 'All ' + label + 's';
      select.appendChild(allOpt);

      var hasDesired = false;
      for (var i = 0; i < values.length; i++) {
        var opt = document.createElement('option');
        opt.value = values[i];
        opt.textContent = values[i];
        select.appendChild(opt);
        if (values[i] === desiredValue) {
          hasDesired = true;
        }
      }
      select.value = hasDesired ? desiredValue : '';
    }

    function syncUrlParams() {
      if (!window.history || typeof window.history.replaceState !== 'function') return;
      try {
        var params = new URLSearchParams(window.location.search);
        for (var i = 0; i < selects.length; i++) {
          var key = selects[i].dataset.filterKey;
          if (!key) continue;
          if (!selects[i].disabled && selects[i].value) {
            params.set(key, selects[i].value);
          } else {
            params.delete(key);
          }
        }
        var qs = params.toString();
        var nextUrl = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
        window.history.replaceState(null, '', nextUrl);
      } catch (e) {
        // Ignore history errors in restricted contexts.
      }
    }

    function reconcile(changedIndex, preserveChildren) {
      for (var i = 0; i < fields.length; i++) {
        var field = fields[i];
        var select = selects[i];
        var key = select.dataset.filterKey;

        if (i === 0) {
          var rootValues = getUniqueValues(cards, key);
          field.hidden = rootValues.length === 0;
          select.disabled = rootValues.length === 0;
          if (rootValues.length > 0) {
            populateSelect(select, rootValues, select.value);
          }
          continue;
        }

        var parentField = fields[i - 1];
        var parentSelect = selects[i - 1];
        var parentSet = !parentField.hidden && !parentSelect.disabled && parentSelect.value !== '';

        if (!parentSet) {
          field.hidden = true;
          select.disabled = true;
          select.value = '';
          continue;
        }

        var eligibleCards = getMatchingCards(i);
        var childValues = getUniqueValues(eligibleCards, key);

        if (childValues.length === 0) {
          field.hidden = true;
          select.disabled = true;
          select.value = '';
          continue;
        }

        field.hidden = false;
        select.disabled = false;
        var targetValue = !preserveChildren && i > changedIndex ? '' : select.value;
        populateSelect(select, childValues, targetValue);
      }

      var visibleCount = 0;
      var hasActiveFilter = false;
      for (var j = 0; j < selects.length; j++) {
        if (!selects[j].disabled && selects[j].value) {
          hasActiveFilter = true;
          break;
        }
      }

      for (var c = 0; c < cards.length; c++) {
        var card = cards[c];
        var match = true;
        for (var k = 0; k < selects.length; k++) {
          var s = selects[k];
          if (!s.disabled && s.value) {
            if (getCardAttr(card, s.dataset.filterKey) !== s.value) {
              match = false;
              break;
            }
          }
        }
        card.hidden = !match;
        if (match) visibleCount += 1;
      }

      if (resultCount) {
        if (hasActiveFilter) {
          resultCount.textContent = visibleCount + ' of ' + cards.length + ' checklists';
        } else {
          resultCount.textContent = pluralizeChecklist(cards.length);
        }
      }
      if (clearBtn) {
        clearBtn.hidden = !hasActiveFilter;
      }
      if (emptyState) {
        emptyState.hidden = visibleCount > 0;
      }
    }

    // Restore initial selections from URL query parameters if valid
    try {
      var initialParams = new URLSearchParams(window.location.search);
      for (var idx = 0; idx < selects.length; idx++) {
        var k = selects[idx].dataset.filterKey;
        var paramVal = k ? initialParams.get(k) : null;
        reconcile(idx - 1, true);
        if (paramVal && !selects[idx].disabled) {
          selects[idx].value = paramVal;
          if (selects[idx].value !== paramVal) {
            selects[idx].value = '';
            break;
          }
        } else {
          break;
        }
      }
    } catch (e) {
      // Ignore URLSearchParams issues
    }

    reconcile(-1, true);

    for (var s = 0; s < selects.length; s++) {
      (function (index) {
        selects[index].addEventListener('change', function () {
          reconcile(index, false);
          syncUrlParams();
        });
      })(s);
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        for (var i = 0; i < selects.length; i++) {
          selects[i].value = '';
        }
        reconcile(-1, false);
        syncUrlParams();
      });
    }
  }

  initThemeToggle();
  initHubSearch();
  initCascadeFilters();
})();
