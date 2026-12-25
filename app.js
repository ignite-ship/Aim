/* ==========================================================================
   AIM — Learn • Live • Lift
   Main Application Script (Zero Dependencies)
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEYS = {
    contentCache: 'aim_content_cache_v1',
    userPrayers: 'aim_user_prayers_v1',
    prayedIds: 'aim_prayed_ids_v1',
    savedDevs: 'aim_saved_devotionals_v1',
    mastered: 'aim_mastered_verses_v1',
    reminderTime: 'aim_reminder_time_v1',
    rsvps: 'aim_rsvps_v1'
  };

  const state = {
    data: {
      siteSettings: {},
      devotionals: [],
      sermons: [],
      quotes: [],
      scriptures: [],
      groups: [],
      events: [],
      prayers: []
    },
    filters: {
      devotional: 'All',
      sermonFormat: 'All',
      sermonCategory: 'All',
      prayer: 'All',
      scripture: 'All',
      quote: 'All',
      communityTab: 'groups'
    },
    memory: {
      index: 0,
      mode: 'flashcard', // 'flashcard' | 'blanks' | 'initials'
      revealed: false
    },
    activeDevotional: null,
    activeCommunityItem: '',
    deferredInstallPrompt: null
  };

  // Safe localStorage helpers
  const readStore = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  const writeStore = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors gracefully
    }
  };

  // XSS-safe escaping
  const esc = (str = '') =>
    String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  // Ensure Pages CMS /uploads/... paths work on both root domains and subpath hosts
  const resolvePath = (p) => {
    if (!p) return '';
    const trimmed = String(p).trim();
    if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
    return trimmed.startsWith('/') ? `.${trimmed}` : trimmed;
  };

  // Lightweight, safe Markdown renderer for Pages CMS rich-text devotionals
  const renderMarkdown = (text = '') => {
    const blocks = String(text)
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((b) => b.trim())
      .filter(Boolean);

    return blocks
      .map((block) => {
        const safe = esc(block)
          .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.+?)\*/g, '<em>$1</em>')
          .replace(/\n/g, '<br>');
        return `<p>${safe}</p>`;
      })
      .join('');
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  // Toast feedback
  let toastTimer = null;
  const showToast = (message) => {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 3200);
  };

  // Copy text helper
  const copyText = async (text, label = 'Copied to clipboard!') => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(label);
    }
  };

  // =========================================================================
  // Initialization & Content Loading
  // =========================================================================

  async function init() {
    document.getElementById('currentYear').textContent = new Date().getFullYear();
    bindUIEvents();
    updateOnlineStatus();
    registerServiceWorker();
    await loadContent();
    renderAll();
    checkLocalReminder();
  }

  async function loadContent() {
    try {
      const res = await fetch('./content.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('Unable to load content.json');
      const json = await res.json();
      state.data = normalizeContent(json);
      writeStore(STORAGE_KEYS.contentCache, state.data);
    } catch {
      const cached = readStore(STORAGE_KEYS.contentCache, null);
      if (cached) {
        state.data = normalizeContent(cached);
        showToast('Showing saved offline content.');
      } else {
        showToast('Could not load content.json. Check that it is uploaded.');
      }
    }
  }

  function normalizeContent(raw = {}) {
    return {
      siteSettings: raw.siteSettings || {},
      devotionals: Array.isArray(raw.devotionals) ? raw.devotionals : [],
      sermons: Array.isArray(raw.sermons) ? raw.sermons : [],
      quotes: Array.isArray(raw.quotes) ? raw.quotes : [],
      scriptures: Array.isArray(raw.scriptures) ? raw.scriptures : [],
      groups: Array.isArray(raw.groups) ? raw.groups : [],
      events: Array.isArray(raw.events) ? raw.events : [],
      prayers: Array.isArray(raw.prayers) ? raw.prayers : []
    };
  }

  function renderAll() {
    renderSiteSettings();
    renderDevotionals();
    renderSermons();
    renderPrayers();
    renderScriptureStudio();
    renderQuotes();
    renderCommunity();
  }

  // =========================================================================
  // Site Settings & Spotlight
  // =========================================================================

  function renderSiteSettings() {
    const s = state.data.siteSettings;
    if (s.siteName) {
      document.getElementById('siteTitle').textContent = s.siteName;
      document.title = `${s.siteName} — ${s.tagline || 'Learn • Live • Lift'}`;
    }
    if (s.tagline) {
      document.getElementById('siteTagline').textContent = s.tagline;
    }

    const ann = document.getElementById('announcementBar');
    if (s.announcement && s.announcement.trim()) {
      ann.textContent = s.announcement;
      ann.hidden = false;
    } else {
      ann.hidden = true;
    }

    if (s.dailyVerseText) {
      document.getElementById('dailyVerseText').textContent = `“${s.dailyVerseText}”`;
    }
    if (s.dailyVerseRef) {
      document.getElementById('dailyVerseRef').textContent = s.dailyVerseRef;
    }
    if (s.dailyQuote) {
      document.getElementById('dailyQuoteText').textContent = `“${s.dailyQuote}”`;
    }
    if (s.dailyQuoteAuthor) {
      document.getElementById('dailyQuoteAuthor').textContent = `— ${s.dailyQuoteAuthor}`;
    }
  }

  // Helper to render category filter pills
  function renderFilterBar(containerId, items, activeValue, onSelect) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = items
      .map(
        (cat) =>
          `<button type="button" class="filter-pill ${cat === activeValue ? 'active' : ''}" data-value="${esc(cat)}">${esc(cat)}</button>`
      )
      .join('');

    el.querySelectorAll('.filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => onSelect(btn.dataset.value));
    });
  }

  // =========================================================================
  // 1. Daily Devotionals
  // =========================================================================

  function renderDevotionals() {
    const list = state.data.devotionals;
    const savedIds = readStore(STORAGE_KEYS.savedDevs, []);
    const categories = ['All', ...new Set(list.map((d) => d.category).filter(Boolean))];
    if (savedIds.length) categories.push('Saved');

    renderFilterBar('devotionalFilters', categories, state.filters.devotional, (val) => {
      state.filters.devotional = val;
      renderDevotionals();
    });

    const filtered = list.filter((item) => {
      if (state.filters.devotional === 'All') return true;
      if (state.filters.devotional === 'Saved') return savedIds.includes(item.id);
      return item.category === state.filters.devotional;
    });

    const grid = document.getElementById('devotionalsGrid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state">No devotionals found in this category yet.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((d) => {
        const img = resolvePath(d.image);
        const pillarClass = (d.pillar || 'live').toLowerCase();
        const isSaved = savedIds.includes(d.id);
        return `
          <article class="card">
            <div class="card-media">
              ${img ? `<img src="${esc(img)}" alt="${esc(d.title)}" loading="lazy" />` : `<span class="card-media-label">${esc(d.scripture || 'Daily Word')}</span>`}
            </div>
            <div class="card-body">
              <div class="card-meta">
                <span class="card-badge">${esc(d.category || 'Devotional')}</span>
                <span class="pillar-mini ${esc(pillarClass)}">${esc(d.pillar || 'Live')}</span>
                <span>${esc(formatDate(d.date))}</span>
              </div>
              <h3 class="card-title">${esc(d.title)}</h3>
              <p class="card-scripture">${esc(d.scripture || '')}</p>
              <p class="card-text">${esc(d.summary || '')}</p>
              <div class="card-footer">
                <button type="button" class="btn btn-primary btn-sm" data-open-dev="${esc(d.id)}">Read Devotional</button>
                <span style="font-size:0.8rem;color:var(--text-muted);">${isSaved ? 'Saved Offline' : esc(d.author || '')}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-open-dev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dev = list.find((item) => item.id === btn.dataset.openDev);
        if (dev) openDevotionalModal(dev);
      });
    });
  }

  function openDevotionalModal(dev) {
    state.activeDevotional = dev;
    const savedIds = readStore(STORAGE_KEYS.savedDevs, []);
    const img = resolvePath(dev.image);

    document.getElementById('devModalCover').innerHTML = img
      ? `<img src="${esc(img)}" alt="${esc(dev.title)}" />`
      : `<span class="card-media-label" style="font-size:1.3rem;">${esc(dev.scripture || 'AIM Devotional')}</span>`;
    document.getElementById('devModalCategory').textContent = dev.category || 'Devotional';

    const pillarEl = document.getElementById('devModalPillar');
    pillarEl.textContent = dev.pillar || 'Live';
    pillarEl.className = `pillar-mini ${(dev.pillar || 'live').toLowerCase()}`;

    document.getElementById('devModalDate').textContent = formatDate(dev.date);
    document.getElementById('devModalTitle').textContent = dev.title;
    document.getElementById('devModalScripture').textContent = dev.scripture || '';
    document.getElementById('devModalAuthor').textContent = dev.author ? `By ${dev.author}` : '';
    document.getElementById('devModalContent').innerHTML = renderMarkdown(dev.body || dev.summary || '');

    document.getElementById('saveDevotionalBtn').textContent = savedIds.includes(dev.id)
      ? 'Remove Bookmark'
      : 'Bookmark Offline';

    openModal('devotionalModal');
  }

  // =========================================================================
  // 2. Video & Audio Sermons
  // =========================================================================

  function renderSermons() {
    const list = state.data.sermons;
    const categories = ['All', ...new Set(list.map((s) => s.category).filter(Boolean))];

    renderFilterBar('sermonFilters', categories, state.filters.sermonCategory, (val) => {
      state.filters.sermonCategory = val;
      renderSermons();
    });

    const filtered = list.filter((s) => {
      const formatOk =
        state.filters.sermonFormat === 'All' || s.mediaType === state.filters.sermonFormat;
      const catOk =
        state.filters.sermonCategory === 'All' || s.category === state.filters.sermonCategory;
      return formatOk && catOk;
    });

    const grid = document.getElementById('sermonsGrid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state">No sermons match this filter.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((s) => {
        const thumb = resolvePath(s.thumbnail);
        const typeLabel = s.mediaType === 'audio' ? 'Audio' : 'Video';
        return `
          <article class="card">
            <div class="card-media warm">
              <span class="media-type-chip">${esc(typeLabel)}</span>
              ${thumb ? `<img src="${esc(thumb)}" alt="${esc(s.title)}" loading="lazy" />` : `<span class="card-media-label">${esc(s.speaker || 'AIM Sermon')}</span>`}
            </div>
            <div class="card-body">
              <div class="card-meta">
                <span class="card-badge">${esc(s.category || 'Sermon')}</span>
                <span>${esc(s.duration || '')}</span>
              </div>
              <h3 class="card-title">${esc(s.title)}</h3>
              <p class="card-scripture">${esc(s.speaker || '')}</p>
              <p class="card-text">${esc(s.description || '')}</p>
              <div class="card-footer">
                <button type="button" class="btn btn-primary btn-sm" data-open-sermon="${esc(s.id)}">
                  ${s.mediaType === 'audio' ? 'Listen Now' : 'Watch Sermon'}
                </button>
                <span style="font-size:0.8rem;color:var(--text-muted);">${esc(formatDate(s.date))}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-open-sermon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sermon = list.find((item) => item.id === btn.dataset.openSermon);
        if (sermon) openSermonModal(sermon);
      });
    });
  }

  function buildMediaEmbed(sermon) {
    const uploaded = resolvePath(sermon.mediaFile);
    const ext = (sermon.externalUrl || '').trim();
    const src = uploaded || ext;

    if (!src) {
      return `
        <div class="player-placeholder">
          <strong>Media file not uploaded yet</strong>
          <p style="margin:0.45rem 0 0;font-size:0.88rem;">
            Upload an MP3/MP4 file or paste a YouTube / Vimeo URL in <strong>Pages CMS → Sermons</strong> to play this message right here.
          </p>
        </div>
      `;
    }

    // YouTube embed support
    const ytMatch = src.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (ytMatch) {
      return `<iframe src="https://www.youtube.com/embed/${esc(ytMatch[1])}?rel=0" allowfullscreen title="${esc(sermon.title)}"></iframe>`;
    }

    // Vimeo embed support
    const vimeoMatch = src.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeoMatch) {
      return `<iframe src="https://player.vimeo.com/video/${esc(vimeoMatch[1])}" allowfullscreen title="${esc(sermon.title)}"></iframe>`;
    }

    // Audio playback
    if (sermon.mediaType === 'audio' || /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(src)) {
      return `<audio controls preload="metadata" src="${esc(src)}">Your browser does not support audio playback.</audio>`;
    }

    // Direct video file playback
    return `<video controls preload="metadata" src="${esc(src)}">Your browser does not support video playback.</video>`;
  }

  function openSermonModal(sermon) {
    document.getElementById('sermonModalType').textContent = sermon.mediaType === 'audio' ? 'Audio Sermon' : 'Video Sermon';
    document.getElementById('sermonModalCategory').textContent = sermon.category || '';
    document.getElementById('sermonModalDuration').textContent = sermon.duration || '';
    document.getElementById('sermonModalTitle').textContent = sermon.title;
    document.getElementById('sermonModalSpeaker').textContent = `${sermon.speaker || ''}${sermon.date ? ' • ' + formatDate(sermon.date) : ''}`;
    document.getElementById('sermonModalDescription').textContent = sermon.description || '';
    document.getElementById('sermonPlayerHost').innerHTML = buildMediaEmbed(sermon);
    openModal('sermonModal');
  }

  // =========================================================================
  // 3. Interactive Prayer Wall
  // =========================================================================

  function getAllPrayers() {
    const userPrayers = readStore(STORAGE_KEYS.userPrayers, []);
    return [...userPrayers, ...state.data.prayers];
  }

  function renderPrayers() {
    const list = getAllPrayers();
    const prayedIds = readStore(STORAGE_KEYS.prayedIds, []);
    const categories = ['All', ...new Set(list.map((p) => p.category).filter(Boolean)), 'Answered'];

    renderFilterBar('prayerFilters', categories, state.filters.prayer, (val) => {
      state.filters.prayer = val;
      renderPrayers();
    });

    const filtered = list.filter((p) => {
      if (state.filters.prayer === 'All') return true;
      if (state.filters.prayer === 'Answered') return Boolean(p.isAnswered);
      return p.category === state.filters.prayer;
    });

    const grid = document.getElementById('prayersGrid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state">No prayers in this category yet. Feel free to share one!</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((p) => {
        const hasPrayed = prayedIds.includes(p.id);
        const total = (Number(p.prayerCount) || 0) + (hasPrayed ? 1 : 0);
        return `
          <article class="card prayer-card ${p.isAnswered ? 'answered' : ''}">
            <div class="card-body">
              <div class="card-meta">
                <span class="card-badge">${esc(p.category || 'Prayer')}</span>
                ${p.isAnswered ? `<span class="answered-badge">Answered Prayer</span>` : ''}
                <span>${esc(formatDate(p.date))}</span>
              </div>
              <p class="card-text" style="color:var(--text);font-size:0.97rem;margin:0.25rem 0 0.4rem;">
                ${esc(p.request)}
              </p>
              <div class="card-footer">
                <span style="font-size:0.84rem;font-weight:700;color:var(--blue-deep);">— ${esc(p.authorName || 'Anonymous')}</span>
                <button type="button" class="pray-btn ${hasPrayed ? 'prayed' : ''}" data-pray-id="${esc(p.id)}">
                  ${hasPrayed ? 'Prayed ✓' : 'Pray'} · ${total}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-pray-id]').forEach((btn) => {
      btn.addEventListener('click', () => togglePrayed(btn.dataset.prayId));
    });
  }

  function togglePrayed(id) {
    const prayed = new Set(readStore(STORAGE_KEYS.prayedIds, []));
    if (prayed.has(id)) {
      prayed.delete(id);
    } else {
      prayed.add(id);
      showToast('Thank you for praying with our community.');
    }
    writeStore(STORAGE_KEYS.prayedIds, [...prayed]);
    renderPrayers();
  }

  // =========================================================================
  // 4. Scripture Memory Studio
  // =========================================================================

  function getFilteredScriptures() {
    const list = state.data.scriptures;
    if (state.filters.scripture === 'All') return list;
    return list.filter((v) => v.category === state.filters.scripture);
  }

  function renderScriptureStudio() {
    const allVerses = state.data.scriptures;
    const categories = ['All', ...new Set(allVerses.map((v) => v.category).filter(Boolean))];

    renderFilterBar('scriptureFilters', categories, state.filters.scripture, (val) => {
      state.filters.scripture = val;
      state.memory.index = 0;
      state.memory.revealed = false;
      renderScriptureStudio();
    });

    const filtered = getFilteredScriptures();
    const masteredIds = readStore(STORAGE_KEYS.mastered, []);
    const totalMastered = allVerses.filter((v) => masteredIds.includes(v.id)).length;
    const pct = allVerses.length ? Math.round((totalMastered / allVerses.length) * 100) : 0;

    document.getElementById('memoryProgressBar').style.width = `${pct}%`;
    document.getElementById('masteredCount').textContent = `${totalMastered} / ${allVerses.length} Mastered`;

    if (!filtered.length) {
      document.getElementById('memoryCounter').textContent = '0 verses';
      document.getElementById('memoryReference').textContent = 'No verses available';
      document.getElementById('memoryText').textContent = '';
      document.getElementById('memoryTip').textContent = '';
      return;
    }

    if (state.memory.index >= filtered.length) state.memory.index = 0;
    const verse = filtered[state.memory.index];
    const isMastered = masteredIds.includes(verse.id);

    document.getElementById('memoryCounter').textContent = `Verse ${state.memory.index + 1} of ${filtered.length}`;
    document.getElementById('memoryCategoryBadge').textContent = verse.category || 'Scripture';
    document.getElementById('memoryReference').textContent = `${verse.reference}${verse.version ? ` (${verse.version})` : ''}`;
    document.getElementById('memoryTip').textContent = verse.reflection ? `Memory tip: ${verse.reflection}` : '';
    document.getElementById('markMasteredBtn').textContent = isMastered ? 'Mastered ✓' : 'Mark as Mastered';

    const textEl = document.getElementById('memoryText');
    if (state.memory.revealed) {
      textEl.textContent = verse.text;
    } else if (state.memory.mode === 'flashcard') {
      textEl.innerHTML = `<em style="color:var(--text-muted);">Tap “Reveal / Hide Full Verse” to practice reciting this scripture from memory.</em>`;
    } else if (state.memory.mode === 'initials') {
      textEl.textContent = verse.text
        .split(/\s+/)
        .map((word) => word.replace(/^([A-Za-z])([A-Za-z']+)/, (_, first, rest) => first + '_'.repeat(Math.min(rest.length, 4))))
        .join(' ');
    } else {
      // Fill-in-the-blanks mode: hide every 3rd longer word interactively
      let wordIdx = 0;
      textEl.innerHTML = verse.text
        .split(/\s+/)
        .map((rawWord) => {
          const clean = rawWord.replace(/[^A-Za-z]/g, '');
          const shouldHide = clean.length >= 4 && wordIdx % 3 === 1;
          wordIdx++;
          if (!shouldHide) return esc(rawWord);
          return `<span class="memory-blank" data-answer="${esc(rawWord)}" title="Tap to reveal">_____</span>`;
        })
        .join(' ');

      textEl.querySelectorAll('.memory-blank').forEach((blank) => {
        blank.addEventListener('click', (e) => {
          e.stopPropagation();
          blank.outerHTML = `<strong>${esc(blank.dataset.answer)}</strong>`;
        });
      });
    }
  }

  // =========================================================================
  // 5. Visual Quotes & Content
  // =========================================================================

  function renderQuotes() {
    const list = state.data.quotes;
    const categories = ['All', ...new Set(list.map((q) => q.category).filter(Boolean))];

    renderFilterBar('quoteFilters', categories, state.filters.quote, (val) => {
      state.filters.quote = val;
      renderQuotes();
    });

    const filtered = list.filter(
      (q) => state.filters.quote === 'All' || q.category === state.filters.quote
    );

    const grid = document.getElementById('quotesGrid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-state">No quotes in this category yet.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((q) => {
        const img = resolvePath(q.image);
        return `
          <article class="card">
            <div class="quote-card-media">
              ${img ? `<img src="${esc(img)}" alt="${esc(q.reference || 'Inspirational visual')}" loading="lazy" />` : ''}
              <p class="quote-card-text">“${esc(q.quote)}”</p>
              <p class="quote-card-ref">— ${esc(q.reference || 'AIM')}</p>
            </div>
            <div class="card-body">
              <div class="card-meta">
                <span class="card-badge">${esc(q.category || 'Encouragement')}</span>
              </div>
              <p class="card-text">${esc(q.caption || '')}</p>
              <div class="card-footer">
                <button type="button" class="btn btn-outline btn-sm" data-copy-quote="${esc(q.id)}">Copy Quote</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-copy-quote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = list.find((item) => item.id === btn.dataset.copyQuote);
        if (q) copyText(`“${q.quote}” — ${q.reference || 'AIM'}`, 'Inspirational quote copied!');
      });
    });
  }

  // =========================================================================
  // 6. Community Small Groups & Hosted Events
  // =========================================================================

  function renderCommunity() {
    const grid = document.getElementById('communityGrid');
    const isGroups = state.filters.communityTab === 'groups';
    const list = isGroups ? state.data.groups : state.data.events;

    document.querySelectorAll('[data-community]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.community === state.filters.communityTab);
    });

    if (!list.length) {
      grid.innerHTML = `<div class="empty-state">No ${isGroups ? 'small groups' : 'events'} posted yet.</div>`;
      return;
    }

    grid.innerHTML = list
      .map((item) => {
        const img = resolvePath(item.image);
        const title = isGroups ? item.name : item.title;
        const subtitle = isGroups
          ? `${item.schedule || ''}${item.format ? ' • ' + item.format : ''}`
          : `${formatDate(item.date)}${item.time ? ' • ' + item.time : ''}`;
        const detailLine = isGroups
          ? item.leader ? `Led by ${item.leader}` : ''
          : item.location || '';
        const link = isGroups ? item.joinLink : item.rsvpLink;
        const isExternal = link && /^https?:\/\//i.test(link);

        return `
          <article class="card">
            <div class="card-media ${isGroups ? '' : 'warm'}">
              ${img ? `<img src="${esc(img)}" alt="${esc(title)}" loading="lazy" />` : `<span class="card-media-label">${esc(item.category || (isGroups ? 'Small Group' : 'Event'))}</span>`}
            </div>
            <div class="card-body">
              <div class="card-meta">
                <span class="card-badge">${esc(item.category || (isGroups ? 'Group' : 'Event'))}</span>
              </div>
              <h3 class="card-title">${esc(title)}</h3>
              <p class="card-scripture">${esc(subtitle)}</p>
              <p class="card-text">${esc(item.description || '')}</p>
              <div class="card-footer">
                <span style="font-size:0.8rem;color:var(--text-muted);">${esc(detailLine)}</span>
                ${
                  isExternal
                    ? `<a href="${esc(link)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm">${isGroups ? 'Join Group' : 'RSVP Now'}</a>`
                    : `<button type="button" class="btn btn-primary btn-sm" data-rsvp-title="${esc(title)}" data-rsvp-type="${isGroups ? 'Small Group' : 'Event'}">${isGroups ? 'Join Group' : 'RSVP'}</button>`
                }
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-rsvp-title]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCommunityItem = `${btn.dataset.rsvpType}: ${btn.dataset.rsvpTitle}`;
        document.getElementById('communityModalTitle').textContent = btn.dataset.rsvpTitle;
        document.getElementById('communityModalDesc').textContent = `Leave your details below and the AIM team will follow up about this ${btn.dataset.rsvpType.toLowerCase()}.`;
        openModal('communityModal');
      });
    });
  }

  // =========================================================================
  // Global Instant Search
  // =========================================================================

  function runGlobalSearch(rawQuery) {
    const q = rawQuery.trim().toLowerCase();
    const section = document.getElementById('searchResultsSection');
    const clearBtn = document.getElementById('clearSearchBtn');
    clearBtn.hidden = !q;

    if (!q) {
      section.hidden = true;
      return;
    }

    const hits = [];

    state.data.devotionals.forEach((d) => {
      if (`${d.title} ${d.category} ${d.scripture} ${d.summary} ${d.body}`.toLowerCase().includes(q)) {
        hits.push({ type: 'Devotional', title: d.title, meta: d.scripture || d.category, desc: d.summary, action: () => openDevotionalModal(d) });
      }
    });

    state.data.sermons.forEach((s) => {
      if (`${s.title} ${s.speaker} ${s.category} ${s.mediaType} ${s.description}`.toLowerCase().includes(q)) {
        hits.push({ type: `${s.mediaType === 'audio' ? 'Audio' : 'Video'} Sermon`, title: s.title, meta: s.speaker, desc: s.description, action: () => openSermonModal(s) });
      }
    });

    getAllPrayers().forEach((p) => {
      if (`${p.request} ${p.category} ${p.authorName}`.toLowerCase().includes(q)) {
        hits.push({ type: 'Prayer', title: p.authorName || 'Prayer Request', meta: p.category, desc: p.request, jump: '#prayer-wall' });
      }
    });

    state.data.scriptures.forEach((v) => {
      if (`${v.reference} ${v.text} ${v.category}`.toLowerCase().includes(q)) {
        hits.push({ type: 'Scripture', title: `${v.reference} (${v.version || ''})`, meta: v.category, desc: v.text, jump: '#scripture-memory' });
      }
    });

    state.data.quotes.forEach((qt) => {
      if (`${qt.quote} ${qt.reference} ${qt.category} ${qt.caption}`.toLowerCase().includes(q)) {
        hits.push({ type: 'Quote', title: qt.reference || 'Daily Quote', meta: qt.category, desc: qt.quote, jump: '#quotes' });
      }
    });

    state.data.groups.forEach((g) => {
      if (`${g.name} ${g.category} ${g.description} ${g.leader}`.toLowerCase().includes(q)) {
        hits.push({ type: 'Small Group', title: g.name, meta: g.schedule, desc: g.description, jump: '#groups-events', tab: 'groups' });
      }
    });

    state.data.events.forEach((e) => {
      if (`${e.title} ${e.category} ${e.description} ${e.location}`.toLowerCase().includes(q)) {
        hits.push({ type: 'Event', title: e.title, meta: formatDate(e.date), desc: e.description, jump: '#groups-events', tab: 'events' });
      }
    });

    section.hidden = false;
    document.getElementById('searchResultsMeta').textContent = `${hits.length} matching resource${hits.length === 1 ? '' : 's'} for “${rawQuery.trim()}”`;

    const grid = document.getElementById('searchResultsGrid');
    if (!hits.length) {
      grid.innerHTML = `<div class="empty-state">No matches found for “${esc(rawQuery.trim())}”. Try searching by topic like “peace”, “prayer”, or “faith”.</div>`;
      return;
    }

    grid.innerHTML = hits
      .map(
        (h, i) => `
        <article class="card">
          <div class="card-body">
            <div class="card-meta">
              <span class="card-badge">${esc(h.type)}</span>
              <span>${esc(h.meta || '')}</span>
            </div>
            <h3 class="card-title">${esc(h.title)}</h3>
            <p class="card-text">${esc((h.desc || '').slice(0, 140))}</p>
            <div class="card-footer">
              <button type="button" class="btn btn-outline btn-sm" data-hit-idx="${i}">Open</button>
            </div>
          </div>
        </article>
      `
      )
      .join('');

    grid.querySelectorAll('[data-hit-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hit = hits[Number(btn.dataset.hitIdx)];
        if (hit.action) {
          hit.action();
        } else {
          if (hit.tab) {
            state.filters.communityTab = hit.tab;
            renderCommunity();
          }
          document.querySelector(hit.jump)?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });
  }

  // =========================================================================
  // Modals, Navigation, Sub-Menu & Form Events
  // =========================================================================

  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeAllModals() {
    document.querySelectorAll('.modal').forEach((m) => {
      m.hidden = true;
    });
    // Stop sermon audio/video playback on close
    document.getElementById('sermonPlayerHost').innerHTML = '';
    document.body.style.overflow = '';
  }

  function setSubMenuOpen(isOpen) {
    const btn = document.getElementById('subMenuToggle');
    const panel = document.getElementById('subMenuPanel');
    btn.setAttribute('aria-expanded', String(isOpen));
    panel.hidden = !isOpen;
  }

  function bindUIEvents() {
    // Expandable Categories Sub-Menu
    document.getElementById('subMenuToggle').addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = e.currentTarget.getAttribute('aria-expanded') === 'true';
      setSubMenuOpen(!isOpen);
    });

    // Mobile Menu Toggle
    document.getElementById('mobileMenuToggle').addEventListener('click', (e) => {
      const nav = document.getElementById('mainNav');
      const open = nav.classList.toggle('open');
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });

    // Sub-menu category links jump & filter
    document.querySelectorAll('.submenu-link, .pillar-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.jump;
        const cat = btn.dataset.category;

        if (target === '#devotionals' && cat) {
          state.filters.devotional = cat;
          renderDevotionals();
        } else if (target === '#sermons' && cat) {
          state.filters.sermonCategory = cat;
          renderSermons();
        } else if (target === '#quotes' && cat) {
          state.filters.quote = cat;
          renderQuotes();
        } else if (target === '#groups-events' && cat) {
          state.filters.communityTab = cat === 'Events' ? 'events' : 'groups';
          renderCommunity();
        }

        setSubMenuOpen(false);
        document.getElementById('mainNav').classList.remove('open');
        if (target) {
          document.querySelector(target)?.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Close menus when clicking outside or pressing Escape
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.site-header')) {
        setSubMenuOpen(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        setSubMenuOpen(false);
        closeAllModals();
      }
    });

    // Global Search
    const searchInput = document.getElementById('globalSearch');
    searchInput.addEventListener('input', (e) => runGlobalSearch(e.target.value));
    const resetSearch = () => {
      searchInput.value = '';
      runGlobalSearch('');
    };
    document.getElementById('clearSearchBtn').addEventListener('click', resetSearch);
    document.getElementById('closeSearchResults').addEventListener('click', resetSearch);

    // Sermon format tabs
    document.querySelectorAll('#sermonFormatTabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#sermonFormatTabs .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.filters.sermonFormat = btn.dataset.format;
        renderSermons();
      });
    });

    // Community tab switch
    document.querySelectorAll('[data-community]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.communityTab = btn.dataset.community;
        renderCommunity();
      });
    });

    // Prayer Wall Form
    const prayerForm = document.getElementById('prayerForm');
    document.getElementById('togglePrayerFormBtn').addEventListener('click', () => {
      prayerForm.hidden = !prayerForm.hidden;
      if (!prayerForm.hidden) document.getElementById('prayerRequest').focus();
    });
    document.getElementById('cancelPrayerFormBtn').addEventListener('click', () => {
      prayerForm.hidden = true;
    });
    prayerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const request = document.getElementById('prayerRequest').value.trim();
      if (!request) return;

      const newPrayer = {
        id: `local-${Date.now()}`,
        authorName: document.getElementById('prayerAuthor').value.trim() || 'Anonymous',
        category: document.getElementById('prayerCategory').value,
        request,
        date: new Date().toISOString().slice(0, 10),
        prayerCount: 1,
        isAnswered: document.getElementById('prayerIsAnswered').checked
      };

      const saved = readStore(STORAGE_KEYS.userPrayers, []);
      saved.unshift(newPrayer);
      writeStore(STORAGE_KEYS.userPrayers, saved);
      prayerForm.reset();
      prayerForm.hidden = true;
      state.filters.prayer = 'All';
      renderPrayers();
      showToast('Your prayer request has been added to the wall.');
    });

    // Scripture Memory Controls
    document.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.memory.mode = btn.dataset.mode;
        state.memory.revealed = false;
        renderScriptureStudio();
      });
    });

    document.getElementById('revealMemoryBtn').addEventListener('click', () => {
      state.memory.revealed = !state.memory.revealed;
      renderScriptureStudio();
    });

    document.getElementById('prevVerseBtn').addEventListener('click', () => {
      const list = getFilteredScriptures();
      if (!list.length) return;
      state.memory.index = (state.memory.index - 1 + list.length) % list.length;
      state.memory.revealed = false;
      renderScriptureStudio();
    });

    document.getElementById('nextVerseBtn').addEventListener('click', () => {
      const list = getFilteredScriptures();
      if (!list.length) return;
      state.memory.index = (state.memory.index + 1) % list.length;
      state.memory.revealed = false;
      renderScriptureStudio();
    });

    document.getElementById('markMasteredBtn').addEventListener('click', () => {
      const list = getFilteredScriptures();
      if (!list.length) return;
      const current = list[state.memory.index];
      const set = new Set(readStore(STORAGE_KEYS.mastered, []));
      if (set.has(current.id)) {
        set.delete(current.id);
      } else {
        set.add(current.id);
        showToast('Awesome — verse marked as mastered!');
      }
      writeStore(STORAGE_KEYS.mastered, [...set]);
      renderScriptureStudio();
    });

    // Devotional Modal Actions
    document.getElementById('saveDevotionalBtn').addEventListener('click', () => {
      if (!state.activeDevotional) return;
      const id = state.activeDevotional.id;
      const set = new Set(readStore(STORAGE_KEYS.savedDevs, []));
      if (set.has(id)) {
        set.delete(id);
        document.getElementById('saveDevotionalBtn').textContent = 'Bookmark Offline';
        showToast('Removed from saved devotionals.');
      } else {
        set.add(id);
        document.getElementById('saveDevotionalBtn').textContent = 'Remove Bookmark';
        showToast('Devotional bookmarked for offline reading!');
      }
      writeStore(STORAGE_KEYS.savedDevs, [...set]);
      renderDevotionals();
    });

    document.getElementById('shareDevotionalBtn').addEventListener('click', () => {
      const d = state.activeDevotional;
      if (!d) return;
      copyText(`${d.title} (${d.scripture || ''})\n\n${d.summary || ''}\n— AIM`, 'Devotional reflection copied!');
    });

    // Community RSVP Modal Form
    document.getElementById('rsvpForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const entry = {
        item: state.activeCommunityItem,
        name: document.getElementById('rsvpName').value.trim(),
        contact: document.getElementById('rsvpContact').value.trim(),
        createdAt: new Date().toISOString()
      };
      const list = readStore(STORAGE_KEYS.rsvps, []);
      list.push(entry);
      writeStore(STORAGE_KEYS.rsvps, list);
      e.target.reset();
      closeAllModals();
      showToast('Thank you! Your interest has been recorded.');
    });

    // Close Modals
    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', closeAllModals);
    });

    // Notifications Modal
    const openNotifyModal = () => {
      updateNotificationStatusUI();
      document.getElementById('reminderTime').value = readStore(STORAGE_KEYS.reminderTime, '07:00');
      openModal('reminderModal');
    };
    document.getElementById('notifyBtn').addEventListener('click', openNotifyModal);
    document.getElementById('notifyBtnBottom').addEventListener('click', openNotifyModal);

    document.getElementById('reminderTime').addEventListener('change', (e) => {
      writeStore(STORAGE_KEYS.reminderTime, e.target.value);
      showToast(`Daily reminder time saved: ${e.target.value}`);
    });

    document.getElementById('enableNotificationsBtn').addEventListener('click', async () => {
      if (!('Notification' in window)) {
        showToast('Notifications are not supported on this browser.');
        return;
      }
      const permission = await Notification.requestPermission();
      updateNotificationStatusUI();
      if (permission === 'granted') {
        showToast('Notifications enabled for AIM!');
      }
    });

    document.getElementById('testNotificationBtn').addEventListener('click', () => {
      sendReminderNotification(
        'AIM — Daily Encouragement',
        state.data.siteSettings.dailyVerseText || 'Take a peaceful moment to draw near to Christ today.'
      );
    });

    // PWA Install buttons
    const triggerInstall = async () => {
      if (state.deferredInstallPrompt) {
        state.deferredInstallPrompt.prompt();
        const choice = await state.deferredInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          showToast('Thank you for installing AIM!');
        }
        state.deferredInstallPrompt = null;
        document.getElementById('installBtn').hidden = true;
      } else {
        showToast('To install: open your browser menu and tap “Add to Home Screen” or “Install App”.');
      }
    };
    document.getElementById('installBtn').addEventListener('click', triggerInstall);
    document.getElementById('installBtnBottom').addEventListener('click', triggerInstall);
  }

  // =========================================================================
  // PWA: Service Worker, Install Prompt, Offline Status & Reminders
  // =========================================================================

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Registration requires HTTPS or localhost
        });
      });
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      document.getElementById('installBtn').hidden = false;
    });
  }

  function updateOnlineStatus() {
    const sync = () => {
      document.getElementById('offlineBanner').hidden = navigator.onLine;
    };
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    sync();
  }

  function updateNotificationStatusUI() {
    const pill = document.getElementById('notificationStatus');
    if (!('Notification' in window)) {
      pill.textContent = 'Notifications not supported by this browser';
      return;
    }
    const labels = {
      granted: 'Status: Enabled ✓',
      denied: 'Status: Blocked in browser settings',
      default: 'Status: Not enabled yet'
    };
    pill.textContent = labels[Notification.permission] || 'Status: Unknown';
  }

  async function sendReminderNotification(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') {
      showToast('Please click “Enable Notifications” first.');
      return;
    }
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg.active) {
        reg.active.postMessage({ type: 'SHOW_REMINDER', title, body, url: './#devotionals' });
        showToast('Test notification sent!');
        return;
      }
    }
    new Notification(title, { body, icon: './logo.svg' });
    showToast('Test notification sent!');
  }

  function checkLocalReminder() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const savedTime = readStore(STORAGE_KEYS.reminderTime, '07:00');
    const [hh, mm] = savedTime.split(':').map(Number);
    const now = new Date();
    const todayKey = `aim_reminded_${now.toISOString().slice(0, 10)}`;
    if (localStorage.getItem(todayKey)) return;

    if (now.getHours() > hh || (now.getHours() === hh && now.getMinutes() >= mm)) {
      localStorage.setItem(todayKey, '1');
      sendReminderNotification(
        'AIM — Today’s Devotional',
        state.data.siteSettings.dailyVerseText || 'Spend a quiet moment with God today.'
      );
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
